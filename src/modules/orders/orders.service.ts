import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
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
