import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import {
  DEFAULT_DB_TYPE,
  THROTTLE_LIMIT,
  THROTTLE_TTL_MS,
} from './common/constants/app.constants';
import { env } from './config/env';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from './entities/category.entity';
import { Order } from './entities/order.entity';
import { OrderStatusHistory } from './entities/order-status-history.entity';
import { Post } from './entities/post.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { Review } from './entities/review.entity';
import { User } from './entities/user.entity';
import { CategoriesModule } from './modules/categories/categories.module';
import { HealthModule } from './modules/health/health.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PostsModule } from './modules/posts/posts.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([
      { name: 'short', ttl: THROTTLE_TTL_MS, limit: THROTTLE_LIMIT },
    ]),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: config.get<typeof DEFAULT_DB_TYPE>('DB_TYPE', DEFAULT_DB_TYPE),
        host: config.get<string>('DB_HOST'),
        port: Number(config.get<string>('DB_PORT')),
        username: config.get<string>('DB_USERNAME'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME'),
        entities: [
          User,
          Category,
          Post,
          Order,
          OrderStatusHistory,
          Review,
          RefreshToken,
        ],
        synchronize: false,
      }),
    }),
    CategoriesModule,
    HealthModule,
    AdminModule,
    AuthModule,
    OrdersModule,
    PostsModule,
    ReviewsModule,
    UsersModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: 'CURRENCY', useValue: 'VND' },
    { provide: 'PRICE_LIMIT', useValue: env.MAX_PRICE },
  ],
})
export class AppModule {}
