import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { configureApp } from '../../configure-app';
import { PostStatus } from '../../common/enums/post-status.enum';
import { UserRole } from '../../common/enums/user-role.enum';
import { Category } from '../../entities/category.entity';
import { Post } from '../../entities/post.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';

const SELLER_ID = '6f1c2a5e-8a7b-4c1d-9e2f-0a1b2c3d4e5f';
const OTHER_USER_ID = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f2a3b4c5d';
const POST_ID = '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';
const UNKNOWN_CATEGORY_ID = '7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b';

const validBody = {
  title: 'Xe đạp cũ',
  description: 'Còn tốt',
  price: 1500000,
  categoryId: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
};

describe('PostsController', () => {
  let app: INestApplication;
  let token: string;
  let adminToken: string;

  // Chainable stand-in for SelectQueryBuilder<Post>
  const queryBuilder = {
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(),
  };

  // Minimal stand-in for Repository<Post>
  const postsRepo = {
    createQueryBuilder: jest.fn(() => queryBuilder),
    findOneBy: jest.fn(),
    create: jest.fn((data: Partial<Post>) => ({ ...data })),
    save: jest.fn((post: Partial<Post>) =>
      Promise.resolve({ id: POST_ID, status: PostStatus.Available, ...post }),
    ),
    merge: jest.fn((post: Post, data: Partial<Post>) =>
      Object.assign(post, data),
    ),
    delete: jest.fn(),
  };

  // Minimal stand-in for Repository<Category>
  const categoriesRepo = { existsBy: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    categoriesRepo.existsBy.mockResolvedValue(true);

    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test-secret' })],
      controllers: [PostsController],
      providers: [
        PostsService,
        { provide: getRepositoryToken(Post), useValue: postsRepo },
        { provide: getRepositoryToken(Category), useValue: categoriesRepo },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const jwt = moduleRef.get(JwtService);
    token = await jwt.signAsync({
      id: SELLER_ID,
      email: 'seller@x.com',
      role: UserRole.Member,
    });
    adminToken = await jwt.signAsync({
      id: OTHER_USER_ID,
      email: 'admin@x.com',
      role: UserRole.Admin,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('GET /v1/posts returns the first page with defaults, without a token', async () => {
    queryBuilder.getManyAndCount.mockResolvedValue([[{ id: POST_ID }], 45]);

    const res = await request(app.getHttpServer()).get('/v1/posts').expect(200);

    // TransformInterceptor wraps every success body as { data, meta }
    expect(Object.keys(res.body).sort()).toEqual(['data', 'meta']);
    expect(res.body.data).toEqual({
      items: [{ id: POST_ID }],
      meta: { page: 1, limit: 20, total: 45, totalPages: 3 },
    });
    expect(new Date(res.body.meta.requestedAt).toISOString()).toBe(
      res.body.meta.requestedAt,
    );
    expect(queryBuilder.andWhere).not.toHaveBeenCalled();
    expect(queryBuilder.orderBy).toHaveBeenCalledWith('post.createdAt', 'DESC');
    expect(queryBuilder.addOrderBy).toHaveBeenCalledWith('post.id', 'DESC');
    expect(queryBuilder.skip).toHaveBeenCalledWith(0);
    expect(queryBuilder.take).toHaveBeenCalledWith(20);
  });

  it('GET /v1/posts?page=3&limit=5 skips (page - 1) * limit records', async () => {
    queryBuilder.getManyAndCount.mockResolvedValue([[], 12]);

    const res = await request(app.getHttpServer())
      .get('/v1/posts?page=3&limit=5')
      .expect(200);

    expect(res.body.data.meta).toEqual({
      page: 3,
      limit: 5,
      total: 12,
      totalPages: 3,
    });
    expect(queryBuilder.skip).toHaveBeenCalledWith(10);
    expect(queryBuilder.take).toHaveBeenCalledWith(5);
  });

  it('GET /v1/posts applies every filter as a bound parameter', async () => {
    queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
    const categoryId = validBody.categoryId;

    await request(app.getHttpServer())
      .get('/v1/posts')
      .query({ categoryId, minPrice: 0, maxPrice: 1100000, keyword: 'Wave' })
      .expect(200);

    expect(queryBuilder.andWhere.mock.calls).toEqual([
      ['post.categoryId = :categoryId', { categoryId }],
      ['post.price >= :minPrice', { minPrice: 0 }],
      ['post.price <= :maxPrice', { maxPrice: 1100000 }],
      ['post.title ILIKE :keyword', { keyword: '%Wave%' }],
    ]);
  });

  it.each([
    ['50%', '%50\\%%'],
    ['a_b', '%a\\_b%'],
    ['abc\\', '%abc\\\\%'],
  ])(
    'GET /v1/posts?keyword=%s escapes LIKE wildcards',
    async (keyword, pattern) => {
      queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

      await request(app.getHttpServer())
        .get('/v1/posts')
        .query({ keyword })
        .expect(200);

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'post.title ILIKE :keyword',
        {
          keyword: pattern,
        },
      );
    },
  );

  it('GET /v1/posts returns 400 INVALID_PRICE_RANGE when minPrice > maxPrice', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/posts?minPrice=2000&maxPrice=1000')
      .expect(400);

    expect(res.body.code).toBe('INVALID_PRICE_RANGE');
    expect(res.body.message).toBe('minPrice must not be greater than maxPrice');
    expect(queryBuilder.getManyAndCount).not.toHaveBeenCalled();
  });

  it('GET /v1/posts allows minPrice equal to maxPrice', async () => {
    queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

    await request(app.getHttpServer())
      .get('/v1/posts?minPrice=1000&maxPrice=1000')
      .expect(200);
  });

  it('GET /v1/posts?sortBy=price&order=ASC sorts by price then id ascending', async () => {
    queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

    await request(app.getHttpServer())
      .get('/v1/posts?sortBy=price&order=ASC')
      .expect(200);

    expect(queryBuilder.orderBy).toHaveBeenCalledWith('post.price', 'ASC');
    expect(queryBuilder.addOrderBy).toHaveBeenCalledWith('post.id', 'ASC');
  });

  it.each([
    ['limit=51', 'limit must not be greater than 50'],
    ['limit=0', 'limit must not be less than 1'],
    ['page=0', 'page must not be less than 1'],
    ['page=abc', 'page must be an integer number'],
    ['page=1.5', 'page must be an integer number'],
    ['categoryId=abc', 'categoryId must be a UUID'],
    ['minPrice=-1', 'minPrice must not be less than 0'],
    ['maxPrice=1.5', 'maxPrice must be an integer number'],
    [
      `keyword=${'a'.repeat(101)}`,
      'keyword must be shorter than or equal to 100 characters',
    ],
    [
      'sortBy=sellerId',
      'sortBy must be one of the following values: createdAt, price',
    ],
    ['order=up', 'order must be one of the following values: ASC, DESC'],
  ])('GET /v1/posts?%s returns 400', async (qs, message) => {
    const res = await request(app.getHttpServer())
      .get(`/v1/posts?${qs}`)
      .expect(400);

    expect(JSON.stringify(res.body)).toContain(message);
    expect(queryBuilder.getManyAndCount).not.toHaveBeenCalled();
  });

  it('GET /v1/posts/:id returns the post without a token', async () => {
    postsRepo.findOneBy.mockResolvedValue({ id: POST_ID });

    const res = await request(app.getHttpServer())
      .get(`/v1/posts/${POST_ID}`)
      .expect(200);

    expect(res.body.data).toEqual({ id: POST_ID });
  });

  it('POST /v1/posts creates an available post for the token user', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth())
      .send(validBody)
      .expect(201);

    expect(res.body.data).toMatchObject({
      ...validBody,
      status: PostStatus.Available,
      sellerId: SELLER_ID,
    });
  });

  it('POST /v1/posts rejects an invalid body', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth())
      .send({ ...validBody, price: -5 })
      .expect(400);

    // Errors are not wrapped: they keep the AllExceptionsFilter shape
    expect(res.body).not.toHaveProperty('data');
    expect(res.body.message).toContain('price must not be less than 1');
    expect(Array.isArray(res.body.details.message)).toBe(true);
  });

  it('PATCH /v1/posts/:id updates and returns the post', async () => {
    postsRepo.findOneBy.mockResolvedValue({
      id: POST_ID,
      sellerId: SELLER_ID,
      ...validBody,
    });

    const res = await request(app.getHttpServer())
      .patch(`/v1/posts/${POST_ID}`)
      .set(auth())
      .send({ price: 900000 })
      .expect(200);

    expect(res.body.data).toMatchObject({ ...validBody, price: 900000 });
    // The guard loads the post once; the service reuses it
    expect(postsRepo.findOneBy).toHaveBeenCalledTimes(1);
  });

  it('DELETE /v1/posts/:id returns 204 with no body', async () => {
    postsRepo.findOneBy.mockResolvedValue({ id: POST_ID, sellerId: SELLER_ID });

    const res = await request(app.getHttpServer())
      .delete(`/v1/posts/${POST_ID}`)
      .set(auth())
      .expect(204);

    expect(res.text).toBe('');
    expect(postsRepo.delete).toHaveBeenCalledWith(POST_ID);
  });

  it('POST /v1/posts returns 401 without a token', async () => {
    await request(app.getHttpServer())
      .post('/v1/posts')
      .send(validBody)
      .expect(401);
  });

  it.each([
    ['patch', { price: 900000 }],
    ['delete', undefined],
  ] as const)('%s /v1/posts/:id returns 401 without a token', async (m, b) => {
    await request(app.getHttpServer())
      [m](`/v1/posts/${POST_ID}`)
      .send(b)
      .expect(401);
  });

  it.each([
    ['get', undefined],
    ['patch', { price: 900000 }],
    ['delete', undefined],
  ] as const)(
    '%s on a missing post returns 404 POST_NOT_FOUND',
    async (m, b) => {
      postsRepo.findOneBy.mockResolvedValue(null);

      const res = await request(app.getHttpServer())
        [m](`/v1/posts/${POST_ID}`)
        .set(auth())
        .send(b)
        .expect(404);

      expect(res.body.code).toBe('POST_NOT_FOUND');
      expect(postsRepo.delete).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['get', undefined],
    ['patch', { price: 900000 }],
    ['delete', undefined],
  ] as const)('%s with a non-UUID id returns 400', async (m, b) => {
    const res = await request(app.getHttpServer())
      [m]('/v1/posts/khong-phai-uuid')
      .set(auth())
      .send(b)
      .expect(400);

    expect(res.body.message).toBe('Validation failed (uuid is expected)');
    expect(postsRepo.findOneBy).not.toHaveBeenCalled();
  });

  it.each([
    ['patch', { price: 900000 }],
    ['delete', undefined],
  ] as const)(
    "%s on someone else's post returns 403 NOT_POST_OWNER",
    async (m, b) => {
      postsRepo.findOneBy.mockResolvedValue({
        id: POST_ID,
        sellerId: OTHER_USER_ID,
      });

      const res = await request(app.getHttpServer())
        [m](`/v1/posts/${POST_ID}`)
        .set(auth())
        .send(b)
        .expect(403);

      expect(res.body.code).toBe('NOT_POST_OWNER');
      expect(postsRepo.save).not.toHaveBeenCalled();
      expect(postsRepo.delete).not.toHaveBeenCalled();
    },
  );

  it('PATCH on a sold post returns 403 POST_SOLD even for the owner', async () => {
    postsRepo.findOneBy.mockResolvedValue({
      id: POST_ID,
      sellerId: SELLER_ID,
      status: PostStatus.Sold,
    });

    const res = await request(app.getHttpServer())
      .patch(`/v1/posts/${POST_ID}`)
      .set(auth())
      .send({ price: 900000 })
      .expect(403);

    expect(res.body.code).toBe('POST_SOLD');
    expect(postsRepo.save).not.toHaveBeenCalled();
  });

  it('PATCH on a sold post by another user returns 403 NOT_POST_OWNER', async () => {
    postsRepo.findOneBy.mockResolvedValue({
      id: POST_ID,
      sellerId: OTHER_USER_ID,
      status: PostStatus.Sold,
    });

    const res = await request(app.getHttpServer())
      .patch(`/v1/posts/${POST_ID}`)
      .set(auth())
      .send({ price: 900000 })
      .expect(403);

    expect(res.body.code).toBe('NOT_POST_OWNER');
  });

  it('POST /v1/posts with an unknown category returns 400 CATEGORY_NOT_FOUND', async () => {
    categoriesRepo.existsBy.mockResolvedValue(false);

    const res = await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth())
      .send(validBody)
      .expect(400);

    expect(res.body.code).toBe('CATEGORY_NOT_FOUND');
    expect(categoriesRepo.existsBy).toHaveBeenCalledWith({
      id: validBody.categoryId,
    });
    expect(postsRepo.save).not.toHaveBeenCalled();
  });

  it('PATCH with an unknown categoryId returns 400 CATEGORY_NOT_FOUND', async () => {
    postsRepo.findOneBy.mockResolvedValue({
      id: POST_ID,
      sellerId: SELLER_ID,
      ...validBody,
    });
    categoriesRepo.existsBy.mockResolvedValue(false);

    const res = await request(app.getHttpServer())
      .patch(`/v1/posts/${POST_ID}`)
      .set(auth())
      .send({ categoryId: UNKNOWN_CATEGORY_ID })
      .expect(400);

    expect(res.body.code).toBe('CATEGORY_NOT_FOUND');
    expect(postsRepo.save).not.toHaveBeenCalled();
  });

  it('PATCH without categoryId skips the category check', async () => {
    postsRepo.findOneBy.mockResolvedValue({
      id: POST_ID,
      sellerId: SELLER_ID,
      ...validBody,
    });

    await request(app.getHttpServer())
      .patch(`/v1/posts/${POST_ID}`)
      .set(auth())
      .send({ price: 900000 })
      .expect(200);

    expect(categoriesRepo.existsBy).not.toHaveBeenCalled();
  });

  it('PATCH by a non-owner with an unknown categoryId returns 403, not 400', async () => {
    postsRepo.findOneBy.mockResolvedValue({
      id: POST_ID,
      sellerId: OTHER_USER_ID,
    });
    categoriesRepo.existsBy.mockResolvedValue(false);

    const res = await request(app.getHttpServer())
      .patch(`/v1/posts/${POST_ID}`)
      .set(auth())
      .send({ categoryId: UNKNOWN_CATEGORY_ID })
      .expect(403);

    expect(res.body.code).toBe('NOT_POST_OWNER');
    expect(categoriesRepo.existsBy).not.toHaveBeenCalled();
  });

  describe('post policy (owner-or-admin on DELETE, owner-only on PATCH)', () => {
    const asAdmin = () => ({ Authorization: `Bearer ${adminToken}` });

    beforeEach(() => {
      // The post belongs to SELLER_ID; the admin is OTHER_USER_ID
      postsRepo.findOneBy.mockResolvedValue({
        id: POST_ID,
        sellerId: SELLER_ID,
        status: PostStatus.Available,
      });
    });

    it("DELETE by an admin on someone else's post returns 204", async () => {
      await request(app.getHttpServer())
        .delete(`/v1/posts/${POST_ID}`)
        .set(asAdmin())
        .expect(204);

      expect(postsRepo.delete).toHaveBeenCalledWith(POST_ID);
    });

    it("PATCH by an admin on someone else's post still returns 403 NOT_POST_OWNER", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/posts/${POST_ID}`)
        .set(asAdmin())
        .send({ price: 900000 })
        .expect(403);

      expect(res.body.code).toBe('NOT_POST_OWNER');
      expect(postsRepo.save).not.toHaveBeenCalled();
    });
  });
});
