import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OrderStatus } from '../common/enums/order-status.enum';
import { numericStringTransformer } from './numeric-string.transformer';
import { Post } from './post.entity';
import { User } from './user.entity';

export const ORDER_ACTIVE_POST_UNIQUE = 'UQ_orders_one_active_per_post';
export const ORDER_IDEMPOTENCY_KEY_UNIQUE = 'UQ_orders_idempotency_key';

@Entity('orders')
@Index(ORDER_ACTIVE_POST_UNIQUE, ['postId'], {
  unique: true,
  where: `"status" IN ('pending', 'confirmed')`,
})
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'post_id', type: 'uuid' })
  postId: string;

  @ManyToOne(() => Post)
  @JoinColumn({ name: 'post_id' })
  post: Post;

  @Column({ name: 'buyer_id', type: 'uuid' })
  buyerId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'buyer_id' })
  buyer: User;

  @Column({ type: 'bigint', transformer: numericStringTransformer })
  amount: number;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.Pending })
  status: OrderStatus;

  @Index(ORDER_IDEMPOTENCY_KEY_UNIQUE, { unique: true })
  @Column({ name: 'idempotency_key', type: 'text', nullable: true })
  idempotencyKey: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
