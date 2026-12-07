import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { THROTTLE_LIMIT } from '../src/common/constants/app.constants';
import { PostStatus } from '../src/common/enums/post-status.enum';
import { UserRole } from '../src/common/enums/user-role.enum';
import { Category } from '../src/entities/category.entity';
import { Order } from '../src/entities/order.entity';
import { Post } from '../src/entities/post.entity';
import { User } from '../src/entities/user.entity';
import { prepareE2eDatabase } from './helpers/e2e-database';

// All requests share one IP, so stay within the rate limit to avoid 429s.
const BUYER_COUNT = THROTTLE_LIMIT;

describe('Orders concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let postId: string;
  let buyerTokens: string[];

  const createUser = (name: string) =>
    db.getRepository(User).save({
      name,
      email: `${name}@e2e.test`,
      passwordHash: 'not-used',
    });

  beforeAll(async () => {
    await prepareE2eDatabase();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);

    const seller = await createUser('seller');
    const category = await db
      .getRepository(Category)
      .save({ name: 'E2E', slug: 'e2e' });
    const post = await db.getRepository(Post).save({
      title: 'Used bike',
      description: 'Concurrency target',
      price: 150000,
      sellerId: seller.id,
      categoryId: category.id,
    });
    postId = post.id;

    const jwt = app.get(JwtService);
    buyerTokens = await Promise.all(
      Array.from({ length: BUYER_COUNT }, async (_, i) => {
        const buyer = await createUser(`buyer${i}`);
        return jwt.signAsync({
          id: buyer.id,
          email: buyer.email,
          role: UserRole.Member,
        });
      }),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates exactly one order when several buyers order the same post at once', async () => {
    const responses = await Promise.all(
      buyerTokens.map((token) =>
        request(app.getHttpServer())
          .post('/v1/orders')
          .set('Authorization', `Bearer ${token}`)
          .send({ postId }),
      ),
    );

    const statuses = responses.map((res) => res.status).sort();
    expect(statuses).toEqual([201, ...Array(BUYER_COUNT - 1).fill(409)]);
    expect(await db.getRepository(Order).countBy({ postId })).toBe(1);
    const post = await db.getRepository(Post).findOneByOrFail({ id: postId });
    expect(post.status).toBe(PostStatus.Reserved);
  });
});
