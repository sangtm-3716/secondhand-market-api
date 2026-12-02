import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../../common/app-error';
import { PostPolicy } from '../../../common/enums/post-policy.enum';
import { UserRole } from '../../../common/enums/user-role.enum';
import { PostsService } from '../posts.service';
import { PostPolicyGuard } from './post-policy.guard';

const OWNER_ID = '6f1c2a5e-8a7b-4c1d-9e2f-0a1b2c3d4e5f';
const OTHER_ID = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f2a3b4c5d';
const POST_ID = '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';

describe('PostPolicyGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const postsService = { findOne: jest.fn() };
  const guard = new PostPolicyGuard(
    reflector as unknown as Reflector,
    postsService as unknown as PostsService,
  );

  const ctxFor = (
    user: { id: string; role: UserRole },
    id: string = POST_ID,
  ): ExecutionContext =>
    ({
      getHandler: () => () => undefined,
      getClass: () => class {},
      switchToHttp: () => ({ getRequest: () => ({ params: { id }, user }) }),
    }) as unknown as ExecutionContext;

  const member = (id: string) => ({ id, role: UserRole.Member });
  const admin = { id: OTHER_ID, role: UserRole.Admin };

  beforeEach(() => {
    jest.clearAllMocks();
    reflector.getAllAndOverride.mockReturnValue(PostPolicy.OwnerOrAdmin);
    postsService.findOne.mockResolvedValue({ id: POST_ID, sellerId: OWNER_ID });
  });

  it('passes routes without postPolicy metadata, without loading the post', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    await expect(guard.canActivate(ctxFor(member(OTHER_ID)))).resolves.toBe(
      true,
    );
    expect(postsService.findOne).not.toHaveBeenCalled();
  });

  it('lets the owner through', async () => {
    await expect(guard.canActivate(ctxFor(member(OWNER_ID)))).resolves.toBe(
      true,
    );
    expect(postsService.findOne).toHaveBeenCalledWith(POST_ID);
  });

  it("lets an admin through on someone else's post", async () => {
    await expect(guard.canActivate(ctxFor(admin))).resolves.toBe(true);
  });

  it('rejects another member with 403 NOT_POST_OWNER', async () => {
    const err = await guard
      .canActivate(ctxFor(member(OTHER_ID)))
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).getStatus()).toBe(403);
    expect((err as AppError).getResponse()).toMatchObject({
      code: 'NOT_POST_OWNER',
    });
  });

  it('propagates 404 when the post does not exist', async () => {
    const notFound = new Error('POST_NOT_FOUND');
    postsService.findOne.mockRejectedValue(notFound);

    await expect(guard.canActivate(ctxFor(admin))).rejects.toBe(notFound);
  });

  it('rejects a non-UUID id with 400 before touching the database', async () => {
    await expect(
      guard.canActivate(ctxFor(admin, 'khong-phai-uuid')),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: 'INVALID_ID' },
    });
    expect(postsService.findOne).not.toHaveBeenCalled();
  });

  it("'owner' policy lets the owner through", async () => {
    reflector.getAllAndOverride.mockReturnValue(PostPolicy.Owner);

    await expect(guard.canActivate(ctxFor(member(OWNER_ID)))).resolves.toBe(
      true,
    );
  });

  it("'owner' policy rejects an admin with 403 NOT_POST_OWNER", async () => {
    reflector.getAllAndOverride.mockReturnValue(PostPolicy.Owner);

    const err = await guard.canActivate(ctxFor(admin)).catch((e: unknown) => e);

    expect((err as AppError).getStatus()).toBe(403);
    expect((err as AppError).getResponse()).toMatchObject({
      code: 'NOT_POST_OWNER',
    });
  });
});
