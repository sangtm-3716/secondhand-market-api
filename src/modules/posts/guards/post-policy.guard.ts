import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import { Request } from 'express';
import { AppError } from '../../../common/app-error';
import { ErrorCode } from '../../../common/enums/error-code.enum';
import { PostPolicy } from '../../../common/enums/post-policy.enum';
import { UserRole } from '../../../common/enums/user-role.enum';
import { Post } from '../../../entities/post.entity';
import { JwtPayload } from '../../auth/jwt-payload';
import { PostsService } from '../posts.service';

export const POST_POLICY = 'postPolicy';

type PolicyRequest = Request & { user: JwtPayload; post?: Post };

@Injectable()
export class PostPolicyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly posts: PostsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.getAllAndOverride<PostPolicy | undefined>(
      POST_POLICY,
      [ctx.getHandler(), ctx.getClass()],
    );
    if (!policy) return true;

    const req = ctx.switchToHttp().getRequest<PolicyRequest>();

    const id = req.params.id;
    if (typeof id !== 'string' || !isUUID(id)) {
      throw new AppError(
        ErrorCode.InvalidId,
        'Validation failed (uuid is expected)',
        HttpStatus.BAD_REQUEST,
      );
    }

    const post = await this.posts.findOne(id);
    req.post = post;

    const isOwner = post.sellerId === req.user.id;
    const isAdmin = req.user.role === UserRole.Admin;

    let ok: boolean;
    let message: string;
    switch (policy) {
      case PostPolicy.Owner:
        ok = isOwner;
        message = 'Only the owner of the post can perform this action';
        break;
      case PostPolicy.OwnerOrAdmin:
        ok = isOwner || isAdmin;
        message =
          'Only the owner of the post or an admin can perform this action';
        break;
    }

    if (ok) return true;
    throw new AppError(ErrorCode.NotPostOwner, message, HttpStatus.FORBIDDEN);
  }
}
