import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { Order } from '../../entities/order.entity';
import { Review } from '../../entities/review.entity';
import { User } from '../../entities/user.entity';
import { CreateReviewDto } from './dto/create-review.dto';

@Injectable()
export class ReviewsService {
  constructor(private readonly dataSource: DataSource) {}

  create(dto: CreateReviewDto, reviewerId: string): Promise<Review> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id: dto.orderId },
        relations: { post: true },
        lock: { mode: 'pessimistic_write', tables: ['orders'] },
      });
      if (!order) {
        throw new AppError(
          ErrorCode.OrderNotFound,
          'Order not found',
          HttpStatus.BAD_REQUEST,
        );
      }
      if (order.buyerId !== reviewerId) {
        throw new AppError(
          ErrorCode.NotOrderBuyer,
          'Only the buyer can review this order',
          HttpStatus.FORBIDDEN,
        );
      }
      if (order.status !== OrderStatus.Completed) {
        throw new AppError(
          ErrorCode.OrderNotCompleted,
          'Only completed orders can be reviewed',
          HttpStatus.CONFLICT,
        );
      }
      if (await manager.existsBy(Review, { orderId: order.id })) {
        throw new AppError(
          ErrorCode.AlreadyReviewed,
          'This order has already been reviewed',
          HttpStatus.CONFLICT,
        );
      }

      const review = await manager.save(
        manager.create(Review, {
          orderId: order.id,
          reviewerId,
          revieweeId: order.post.sellerId,
          stars: dto.stars,
          comment: dto.comment ?? null,
        }),
      );
      await this.refreshRating(manager, review.revieweeId);
      return review;
    });
  }

  findForUser(revieweeId: string): Promise<Review[]> {
    return this.dataSource.manager.find(Review, {
      where: { revieweeId },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  private async refreshRating(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .update(User)
      .set({
        rating: () =>
          '(SELECT COALESCE(AVG(r.stars), 0) FROM reviews r WHERE r.reviewee_id = :userId)',
      })
      .where('id = :userId', { userId })
      .execute();
  }
}
