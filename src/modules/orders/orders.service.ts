import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { PostStatus } from '../../common/enums/post-status.enum';
import { Order } from '../../entities/order.entity';
import { Post } from '../../entities/post.entity';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService {
  constructor(private readonly dataSource: DataSource) {}

  create(dto: CreateOrderDto, buyerId: string): Promise<Order> {
    return this.dataSource.transaction(async (manager) => {
      const post = await manager.findOneBy(Post, { id: dto.postId });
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
        throw new AppError(
          ErrorCode.OrderExists,
          'Post already has an active order',
          HttpStatus.CONFLICT,
        );
      }

      const order = await manager.save(
        manager.create(Order, {
          postId: post.id,
          buyerId,
          amount: post.price,
          status: OrderStatus.Pending,
        }),
      );

      await manager.update(Post, post.id, { status: PostStatus.Reserved });
      return order;
    });
  }
}
