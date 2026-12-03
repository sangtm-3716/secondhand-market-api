import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AppError } from '../../common/app-error';
import { PG_UNIQUE_VIOLATION } from '../../common/constants/database.constants';
import { ORDER_ACTIONS_PERMISSIONS } from '../../common/constants/order-action-performer.constants';
import {
  ORDER_ACTIONS,
  OrderAction,
} from '../../common/constants/order-actions.constants';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { PostStatus } from '../../common/enums/post-status.enum';
import {
  ORDER_ACTIVE_POST_UNIQUE,
  ORDER_IDEMPOTENCY_KEY_UNIQUE,
  Order,
} from '../../entities/order.entity';
import { OrderStatusHistory } from '../../entities/order-status-history.entity';
import { Post } from '../../entities/post.entity';
import { CreateOrderDto } from './dto/create-order.dto';
import { assertOrderParty } from './order-party';

@Injectable()
export class OrdersService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
  ) {}

  async create(
    dto: CreateOrderDto,
    buyerId: string,
    idempotencyKey?: string,
  ): Promise<Order> {
    if (idempotencyKey) {
      const existing = await this.findByIdempotencyKey(idempotencyKey, buyerId);
      if (existing) return existing;
    }
    try {
      return await this.placeOrder(dto, buyerId, idempotencyKey ?? null);
    } catch (error) {
      return this.handleUniqueViolation(error, buyerId, idempotencyKey);
    }
  }

  private placeOrder(
    dto: CreateOrderDto,
    buyerId: string,
    idempotencyKey: string | null,
  ): Promise<Order> {
    return this.dataSource.transaction(async (manager) => {
      const post = await manager.findOne(Post, {
        where: { id: dto.postId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!post) {
        throw new AppError(
          ErrorCode.PostNotFound,
          'Post not found',
          HttpStatus.BAD_REQUEST,
        );
      }
      if (post.sellerId === buyerId) {
        throw new AppError(
          ErrorCode.SelfPurchase,
          'You cannot purchase your own post',
          HttpStatus.BAD_REQUEST,
        );
      }
      if (post.status !== PostStatus.Available) {
        throw new AppError(
          ErrorCode.PostNotAvailable,
          'Post is not available',
          HttpStatus.CONFLICT,
        );
      }
      const hasActiveOrder = await manager.existsBy(Order, {
        postId: post.id,
        status: In([OrderStatus.Pending, OrderStatus.Confirmed]),
      });
      if (hasActiveOrder) {
        throw this.activeOrderExistsError();
      }

      const order = await manager.save(
        manager.create(Order, {
          postId: post.id,
          buyerId,
          amount: post.price,
          status: OrderStatus.Pending,
          idempotencyKey,
        }),
      );

      await manager.update(Post, post.id, { status: PostStatus.Reserved });
      return order;
    });
  }

  private async handleUniqueViolation(
    error: unknown,
    buyerId: string,
    idempotencyKey?: string,
  ): Promise<Order> {
    const driverError = (error as QueryFailedError).driverError as
      { code?: string; constraint?: string } | undefined;
    if (
      !(error instanceof QueryFailedError) ||
      driverError?.code !== PG_UNIQUE_VIOLATION
    ) {
      throw error;
    }
    if (idempotencyKey) {
      const existing = await this.findByIdempotencyKey(idempotencyKey, buyerId);
      if (existing) return existing;
      if (driverError.constraint === ORDER_IDEMPOTENCY_KEY_UNIQUE) {
        throw new AppError(
          ErrorCode.IdempotencyKeyConflict,
          'Idempotency key already used by another request',
          HttpStatus.CONFLICT,
        );
      }
    }
    if (driverError.constraint === ORDER_ACTIVE_POST_UNIQUE) {
      throw this.activeOrderExistsError();
    }
    throw error;
  }

  private findByIdempotencyKey(
    idempotencyKey: string,
    buyerId: string,
  ): Promise<Order | null> {
    return this.orders.findOneBy({ idempotencyKey, buyerId });
  }

  private activeOrderExistsError(): AppError {
    return new AppError(
      ErrorCode.OrderExists,
      'Post already has an active order',
      HttpStatus.CONFLICT,
    );
  }

  async findBuyerOrders(buyerId: string, { page, limit }: PaginationQueryDto) {
    const [items, total] = await this.orders.findAndCount({
      where: { buyerId },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async performOrderAction(
    orderId: string,
    action: OrderAction,
    userId: string,
  ): Promise<Order> {
    return this.dataSource.transaction(async (manager) => {
      const order = await this.findOrderWithPost(manager, orderId, true);
      assertOrderParty(
        order,
        userId,
        ORDER_ACTIONS_PERMISSIONS[action],
        `You are not allowed to ${action} this order`,
      );

      const { from, to, postStatus } = ORDER_ACTIONS[action];
      if (!from.includes(order.status)) {
        throw new AppError(
          ErrorCode.InvalidTransition,
          `Cannot ${action} an order in status ${order.status}`,
          HttpStatus.CONFLICT,
        );
      }

      const fromStatus = order.status;
      order.status = to;
      const saved = await manager.save(order);
      await manager.insert(OrderStatusHistory, {
        orderId: order.id,
        fromStatus,
        toStatus: to,
        changedBy: userId,
      });
      if (postStatus) {
        await manager.update(Post, order.postId, { status: postStatus });
        saved.post.status = postStatus;
      }
      return saved;
    });
  }

  async findOneForParty(orderId: string, userId: string): Promise<Order> {
    const order = await this.findOrderWithPost(this.dataSource.manager, orderId);
    assertOrderParty(
      order,
      userId,
      ['buyer', 'seller'],
      'You are not a party of this order',
    );
    return order;
  }

  async findHistoryForParty(
    orderId: string,
    userId: string,
  ): Promise<OrderStatusHistory[]> {
    await this.findOneForParty(orderId, userId);
    return this.dataSource.manager.find(OrderStatusHistory, {
      where: { orderId },
      order: { createdAt: 'ASC' },
    });
  }

  private async findOrderWithPost(
    manager: EntityManager,
    orderId: string,
    lock = false,
  ): Promise<Order> {
    const order = await manager.findOne(Order, {
      where: { id: orderId },
      relations: { post: true },
      ...(lock && { lock: { mode: 'pessimistic_write', tables: ['orders'] } }),
    });
    if (!order) {
      throw new AppError(
        ErrorCode.OrderNotFound,
        'Order not found',
        HttpStatus.BAD_REQUEST,
      );
    }
    return order;
  }
}
