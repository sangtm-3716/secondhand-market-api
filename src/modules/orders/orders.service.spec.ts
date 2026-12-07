import { HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { PG_UNIQUE_VIOLATION } from '../../common/constants/database.constants';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { PostStatus } from '../../common/enums/post-status.enum';
import {
  ORDER_ACTIVE_POST_UNIQUE,
  ORDER_IDEMPOTENCY_KEY_UNIQUE,
  Order,
} from '../../entities/order.entity';
import { Post } from '../../entities/post.entity';
import { OrdersService } from './orders.service';
import { expectAppError } from '../../../test/helpers/expect-app-error';

describe('OrdersService', () => {
  let service: OrdersService;

  const BUYER_ID = 'buyer-1';
  const SELLER_ID = 'seller-1';
  const POST_ID = 'post-1';

  // Fake EntityManager handed straight to the transaction callback.
  const manager = {
    findOne: jest.fn(),
    existsBy: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn((cb: (manager: EntityManager) => unknown) =>
      cb(manager as unknown as EntityManager),
    ),
  };
  const ordersRepo = { findOneBy: jest.fn() };

  const buildPost = (overrides: Partial<Post> = {}): Post =>
    ({
      id: POST_ID,
      sellerId: SELLER_ID,
      price: 150000,
      status: PostStatus.Available,
      ...overrides,
    }) as Post;

  // Lets placeOrder pass every check up to manager.save.
  const arrangeOrderablePost = () => {
    manager.findOne.mockResolvedValue(buildPost());
    manager.existsBy.mockResolvedValue(false);
    manager.create.mockImplementation(
      (_entity: unknown, data: Partial<Order>) => ({ ...data }),
    );
  };

  const uniqueViolation = (constraint: string) =>
    new QueryFailedError('INSERT ...', [], {
      code: PG_UNIQUE_VIOLATION,
      constraint,
    } as unknown as Error);

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(Order), useValue: ordersRepo },
      ],
    }).compile();

    service = moduleRef.get(OrdersService);
  });

  describe('create', () => {
    it('rejects buying your own post with QT1_SELF_PURCHASE and saves nothing', async () => {
      manager.findOne.mockResolvedValue(buildPost({ sellerId: BUYER_ID }));

      await expectAppError(
        service.create({ postId: POST_ID }, BUYER_ID),
        ErrorCode.SelfPurchase,
        HttpStatus.BAD_REQUEST,
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('rejects a post that is not available with QT2_NOT_AVAILABLE', async () => {
      manager.findOne.mockResolvedValue(
        buildPost({ status: PostStatus.Reserved }),
      );

      await expectAppError(
        service.create({ postId: POST_ID }, BUYER_ID),
        ErrorCode.PostNotAvailable,
        HttpStatus.CONFLICT,
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('rejects a post that does not exist with POST_NOT_FOUND', async () => {
      manager.findOne.mockResolvedValue(null);

      await expectAppError(
        service.create({ postId: POST_ID }, BUYER_ID),
        ErrorCode.PostNotFound,
        HttpStatus.BAD_REQUEST,
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('creates a pending order priced at the post price and reserves the post', async () => {
      manager.findOne.mockResolvedValue(buildPost());
      manager.existsBy.mockResolvedValue(false);
      manager.create.mockImplementation(
        (_entity: unknown, data: Partial<Order>) => ({
          ...data,
        }),
      );
      manager.save.mockImplementation((order: Partial<Order>) =>
        Promise.resolve({ id: 'order-1', ...order }),
      );

      const order = await service.create({ postId: POST_ID }, BUYER_ID);

      expect(order).toMatchObject({
        id: 'order-1',
        postId: POST_ID,
        buyerId: BUYER_ID,
        status: OrderStatus.Pending,
        amount: 150000,
      });
      expect(manager.update).toHaveBeenCalledWith(Post, POST_ID, {
        status: PostStatus.Reserved,
      });
    });

    it('loads the post with a pessimistic_write lock', async () => {
      manager.findOne.mockResolvedValue(null);

      await service.create({ postId: POST_ID }, BUYER_ID).catch(() => {});

      expect(manager.findOne).toHaveBeenCalledWith(
        Post,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
    });

    it('rejects a post that already has a pending/confirmed order with ORDER_EXISTS', async () => {
      arrangeOrderablePost();
      manager.existsBy.mockResolvedValue(true);

      await expectAppError(
        service.create({ postId: POST_ID }, BUYER_ID),
        ErrorCode.OrderExists,
        HttpStatus.CONFLICT,
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    describe('with an idempotency key', () => {
      const KEY = 'idem-key-1';
      const existingOrder = { id: 'order-1', buyerId: BUYER_ID } as Order;

      it('returns the earlier order without placing a new one', async () => {
        ordersRepo.findOneBy.mockResolvedValue(existingOrder);

        const order = await service.create({ postId: POST_ID }, BUYER_ID, KEY);

        expect(order).toBe(existingOrder);
        expect(ordersRepo.findOneBy).toHaveBeenCalledWith({
          idempotencyKey: KEY,
          buyerId: BUYER_ID,
        });
        expect(dataSource.transaction).not.toHaveBeenCalled();
      });

      it('returns the order saved by a concurrent request with the same key', async () => {
        arrangeOrderablePost();
        ordersRepo.findOneBy
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(existingOrder);
        manager.save.mockRejectedValue(
          uniqueViolation(ORDER_IDEMPOTENCY_KEY_UNIQUE),
        );

        const order = await service.create({ postId: POST_ID }, BUYER_ID, KEY);

        expect(order).toBe(existingOrder);
      });

      it('rejects a key already used by another buyer with IDEMPOTENCY_KEY_CONFLICT', async () => {
        arrangeOrderablePost();
        ordersRepo.findOneBy.mockResolvedValue(null);
        manager.save.mockRejectedValue(
          uniqueViolation(ORDER_IDEMPOTENCY_KEY_UNIQUE),
        );

        await expectAppError(
          service.create({ postId: POST_ID }, BUYER_ID, KEY),
          ErrorCode.IdempotencyKeyConflict,
          HttpStatus.CONFLICT,
        );
      });
    });

    it('maps a concurrent active-order unique violation to ORDER_EXISTS', async () => {
      arrangeOrderablePost();
      manager.save.mockRejectedValue(uniqueViolation(ORDER_ACTIVE_POST_UNIQUE));

      await expectAppError(
        service.create({ postId: POST_ID }, BUYER_ID),
        ErrorCode.OrderExists,
        HttpStatus.CONFLICT,
      );
    });

    it('rethrows a unique violation on any other constraint', async () => {
      const dbError = uniqueViolation('some_other_unique');
      arrangeOrderablePost();
      manager.save.mockRejectedValue(dbError);

      await expect(service.create({ postId: POST_ID }, BUYER_ID)).rejects.toBe(
        dbError,
      );
    });
  });
});
