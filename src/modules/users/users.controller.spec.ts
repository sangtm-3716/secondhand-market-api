import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { configureApp } from '../../configure-app';
import { UserRole } from '../../common/enums/user-role.enum';
import { User } from '../../entities/user.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

const USER_ID = '6f1c2a5e-8a7b-4c1d-9e2f-0a1b2c3d4e5f';

// A real User instance, so class-transformer sees the @Exclude metadata
const makeUser = () =>
  Object.assign(new User(), {
    id: USER_ID,
    name: 'A',
    email: 'a@x.com',
    role: UserRole.Member,
    passwordHash: '$2b$10$secret',
    rating: 0,
  });

describe('UsersController', () => {
  let app: INestApplication;
  let token: string;
  const usersRepo = { findOneBy: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test-secret' })],
      controllers: [UsersController],
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    token = await moduleRef.get(JwtService).signAsync({
      id: USER_ID,
      email: 'a@x.com',
      role: UserRole.Member,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('GET /v1/users/:id returns the user without passwordHash', async () => {
    usersRepo.findOneBy.mockResolvedValue(makeUser());

    const res = await request(app.getHttpServer())
      .get(`/v1/users/${USER_ID}`)
      .set(auth())
      .expect(200);

    expect(res.body).toMatchObject({ id: USER_ID, email: 'a@x.com' });
    expect(res.body).not.toHaveProperty('passwordHash');
  });

  it('GET /v1/users/:id on a missing user returns 404 USER_NOT_FOUND', async () => {
    usersRepo.findOneBy.mockResolvedValue(null);

    const res = await request(app.getHttpServer())
      .get(`/v1/users/${USER_ID}`)
      .set(auth())
      .expect(404);

    expect(res.body.code).toBe('USER_NOT_FOUND');
  });

  it('GET /v1/users/:id with a non-UUID id returns 400', async () => {
    await request(app.getHttpServer())
      .get('/v1/users/khong-phai-uuid')
      .set(auth())
      .expect(400);
    expect(usersRepo.findOneBy).not.toHaveBeenCalled();
  });

  it('GET /v1/users/:id returns 401 without a token', async () => {
    await request(app.getHttpServer()).get(`/v1/users/${USER_ID}`).expect(401);
  });
});
