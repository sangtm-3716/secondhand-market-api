import { HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { PostStatus } from '../../common/enums/post-status.enum';
import { Order } from '../../entities/order.entity';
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
  });
});
