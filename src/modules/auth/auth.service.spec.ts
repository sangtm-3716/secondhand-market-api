import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { IsNull, MoreThan, QueryFailedError } from 'typeorm';
import { PG_UNIQUE_VIOLATION } from '../../common/constants/database.constants';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { UserRole } from '../../common/enums/user-role.enum';
import { RefreshToken } from '../../entities/refresh-token.entity';
import { User } from '../../entities/user.entity';
import { AuthService } from './auth.service';
import { expectAppError } from '../../../test/helpers/expect-app-error';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

describe('AuthService', () => {
  let service: AuthService;
  let passwordHash: string;

  const usersRepo = {
    findOneBy: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const refreshTokensRepo = {
    findOneBy: jest.fn(),
    update: jest.fn(),
    insert: jest.fn(),
  };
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

    it('returns a refresh token and stores only its sha256 hash', async () => {
      usersRepo.findOneBy.mockResolvedValue(buildUser());

      const result = await service.login({
        email: 'alice@example.com',
        password: 'correct-password',
      });

      expect(result.refreshToken).toEqual(expect.any(String));
      expect(refreshTokensRepo.insert).toHaveBeenCalledWith({
        userId: 'user-1',
        tokenHash: sha256(result.refreshToken),
        expiresAt: expect.any(Date),
      });
      expect(refreshTokensRepo.insert).not.toHaveBeenCalledWith(
        expect.objectContaining({ tokenHash: result.refreshToken }),
      );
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

    it('throws 409 EMAIL_TAKEN when a concurrent signup hits the unique index', async () => {
      // Both requests pass the findOneBy check; the second insert violates the unique email index.
      usersRepo.findOneBy.mockResolvedValue(null);
      usersRepo.create.mockImplementation((data: Partial<User>) => data);
      usersRepo.save.mockRejectedValue(
        new QueryFailedError('INSERT ...', [], {
          code: PG_UNIQUE_VIOLATION,
        } as unknown as Error),
      );

      await expectAppError(
        service.register(dto),
        ErrorCode.EmailTaken,
        HttpStatus.CONFLICT,
      );
    });

    it('rethrows database errors other than unique violations', async () => {
      const dbError = new QueryFailedError('INSERT ...', [], {
        code: '57014',
      } as unknown as Error);
      usersRepo.findOneBy.mockResolvedValue(null);
      usersRepo.create.mockImplementation((data: Partial<User>) => data);
      usersRepo.save.mockRejectedValue(dbError);

      await expect(service.register(dto)).rejects.toBe(dbError);
    });

    it('stores a bcrypt hash of the password, never the plain text', async () => {
      usersRepo.findOneBy.mockResolvedValue(null);
      usersRepo.create.mockImplementation((data: Partial<User>) => data);
      usersRepo.save.mockImplementation((data: Partial<User>) =>
        Promise.resolve(buildUser({ ...data, id: 'user-2' })),
      );

      await service.register(dto);

      const { passwordHash: storedHash } = usersRepo.create.mock
        .calls[0][0] as Partial<User>;
      expect(storedHash).not.toBe(dto.password);
      await expect(bcrypt.compare(dto.password, storedHash!)).resolves.toBe(
        true,
      );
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

  describe('refresh', () => {
    const NOW = new Date('2026-01-01T00:00:00Z');
    const OLD_TOKEN = 'old-refresh-token';
    const storedToken = { id: 'rt-1', userId: 'user-1' } as RefreshToken;

    beforeEach(() => {
      jest.useFakeTimers({
        now: NOW,
        doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('revokes the used token and issues a new token pair', async () => {
      refreshTokensRepo.findOneBy.mockResolvedValue(storedToken);
      refreshTokensRepo.update.mockResolvedValue({ affected: 1 });
      usersRepo.findOneBy.mockResolvedValue(buildUser());
      jwtService.signAsync.mockResolvedValue('new-access-token');

      const result = await service.refresh({ refreshToken: OLD_TOKEN });

      expect(refreshTokensRepo.update).toHaveBeenCalledWith(
        { id: 'rt-1', revokedAt: IsNull() },
        { revokedAt: NOW },
      );
      expect(usersRepo.findOneBy).toHaveBeenCalledWith({ id: 'user-1' });
      expect(result.accessToken).toBe('new-access-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.refreshToken).not.toBe(OLD_TOKEN);
    });

    it('only looks up unrevoked, unexpired tokens by their sha256 hash', async () => {
      refreshTokensRepo.findOneBy.mockResolvedValue(null);

      await service.refresh({ refreshToken: OLD_TOKEN }).catch(() => {});

      expect(refreshTokensRepo.findOneBy).toHaveBeenCalledWith({
        tokenHash: sha256(OLD_TOKEN),
        revokedAt: IsNull(),
        expiresAt: MoreThan(NOW),
      });
    });

    it('rejects a revoked, expired or unknown token with INVALID_REFRESH_TOKEN', async () => {
      refreshTokensRepo.findOneBy.mockResolvedValue(null);

      await expectAppError(
        service.refresh({ refreshToken: OLD_TOKEN }),
        ErrorCode.InvalidRefreshToken,
        HttpStatus.UNAUTHORIZED,
      );
      expect(refreshTokensRepo.update).not.toHaveBeenCalled();
      expect(refreshTokensRepo.insert).not.toHaveBeenCalled();
    });

    it('rejects a token revoked concurrently (update affects 0 rows) with 401', async () => {
      refreshTokensRepo.findOneBy.mockResolvedValue(storedToken);
      refreshTokensRepo.update.mockResolvedValue({ affected: 0 });

      await expectAppError(
        service.refresh({ refreshToken: OLD_TOKEN }),
        ErrorCode.InvalidRefreshToken,
        HttpStatus.UNAUTHORIZED,
      );
      expect(jwtService.signAsync).not.toHaveBeenCalled();
      expect(refreshTokensRepo.insert).not.toHaveBeenCalled();
    });

    it('rejects a token whose user no longer exists with INVALID_REFRESH_TOKEN', async () => {
      refreshTokensRepo.findOneBy.mockResolvedValue(storedToken);
      refreshTokensRepo.update.mockResolvedValue({ affected: 1 });
      usersRepo.findOneBy.mockResolvedValue(null);

      await expectAppError(
        service.refresh({ refreshToken: OLD_TOKEN }),
        ErrorCode.InvalidRefreshToken,
        HttpStatus.UNAUTHORIZED,
      );
      expect(refreshTokensRepo.insert).not.toHaveBeenCalled();
    });

    it('rejects an empty token without querying the database', async () => {
      await expectAppError(
        service.refresh({ refreshToken: '' }),
        ErrorCode.InvalidRefreshToken,
        HttpStatus.UNAUTHORIZED,
      );
      expect(refreshTokensRepo.findOneBy).not.toHaveBeenCalled();
    });
  });
});
