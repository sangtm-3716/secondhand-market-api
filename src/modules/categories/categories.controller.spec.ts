import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { configureApp } from '../../configure-app';
import { Category } from '../../entities/category.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

describe('CategoriesController', () => {
  let app: INestApplication;
  const categoriesRepo = { find: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test-secret' })],
      controllers: [CategoriesController],
      providers: [
        CategoriesService,
        { provide: getRepositoryToken(Category), useValue: categoriesRepo },
        // Real global guard, to prove the route is public
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /v1/categories returns the list without a token, sorted by name', async () => {
    const categories = [{ id: 'c1', name: 'Sách', slug: 'sach' }];
    categoriesRepo.find.mockResolvedValue(categories);

    const res = await request(app.getHttpServer())
      .get('/v1/categories')
      .expect(200);

    expect(res.body).toEqual({
      data: categories,
      meta: { requestedAt: expect.any(String) },
    });
    expect(categoriesRepo.find).toHaveBeenCalledWith({
      order: { name: 'ASC' },
    });
  });
});
