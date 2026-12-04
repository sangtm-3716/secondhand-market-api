import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { UserRole } from '../../common/enums/user-role.enum';
import { RefreshToken } from '../../entities/refresh-token.entity';
import { User } from '../../entities/user.entity';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let passwordHash: string;

  const usersRepo = {
    findOneBy: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const refreshTokensRepo = { insert: jest.fn() };
  const jwtService = { signAsync: jest.fn() };

  const buildUser = (overrides: Partial<User> = {}): User =>
    ({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      role: UserRole.Member,
      passwordHash,
      lockedAt: null,
      ...overrides,
    }) as User;

  const expectAppError = async (
    promise: Promise<unknown>,
    code: ErrorCode,
    status: HttpStatus,
  ) => {
    const error = await promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    expect((error as AppError).getStatus()).toBe(status);
  };

  beforeAll(async () => {
    passwordHash = await bcrypt.hash('correct-password', 4);
  });

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: usersRepo },
        {
          provide: getRepositoryToken(RefreshToken),
          useValue: refreshTokensRepo,
        },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('login', () => {
    it('returns an access token signed with id, email and role', async () => {
      usersRepo.findOneBy.mockResolvedValue(buildUser());
      jwtService.signAsync.mockResolvedValue('signed-access-token');

      const result = await service.login({
        email: 'alice@example.com',
        password: 'correct-password',
      });

      expect(result.accessToken).toBe('signed-access-token');
      expect(jwtService.signAsync).toHaveBeenCalledWith({
        id: 'user-1',
        email: 'alice@example.com',
        role: UserRole.Member,
      });
    });

    it('rejects a wrong password with INVALID_CREDENTIALS', async () => {
      usersRepo.findOneBy.mockResolvedValue(buildUser());

      await expectAppError(
        service.login({ email: 'alice@example.com', password: 'wrong' }),
        ErrorCode.InvalidCredentials,
        HttpStatus.UNAUTHORIZED,
      );
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('rejects an unknown email with INVALID_CREDENTIALS', async () => {
      usersRepo.findOneBy.mockResolvedValue(null);

      await expectAppError(
        service.login({
          email: 'ghost@example.com',
          password: 'correct-password',
        }),
        ErrorCode.InvalidCredentials,
        HttpStatus.UNAUTHORIZED,
      );
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('rejects a locked account with ACCOUNT_LOCKED', async () => {
      usersRepo.findOneBy.mockResolvedValue(
        buildUser({ lockedAt: new Date() }),
      );

      await expectAppError(
        service.login({
          email: 'alice@example.com',
          password: 'correct-password',
        }),
        ErrorCode.AccountLocked,
        HttpStatus.UNAUTHORIZED,
      );
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('register', () => {
    const dto = {
      name: 'Alice',
      email: 'alice@example.com',
      password: 'secret123',
    };

    it('throws 409 EMAIL_TAKEN when the email is already registered', async () => {
      usersRepo.findOneBy.mockResolvedValue(buildUser());

      await expectAppError(
        service.register(dto),
        ErrorCode.EmailTaken,
        HttpStatus.CONFLICT,
      );
      expect(usersRepo.save).not.toHaveBeenCalled();
    });

    it('returns the created user without passwordHash', async () => {
      usersRepo.findOneBy.mockResolvedValue(null);
      usersRepo.create.mockImplementation((data: Partial<User>) => data);
      usersRepo.save.mockImplementation((data: Partial<User>) =>
        Promise.resolve(buildUser({ ...data, id: 'user-2' })),
      );

      const result = await service.register(dto);

      expect(result).toEqual({
        id: 'user-2',
        name: 'Alice',
        email: 'alice@example.com',
        role: UserRole.Member,
      });
      expect(result).not.toHaveProperty('passwordHash');
    });
  });
});
