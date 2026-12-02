import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import { Post } from '../../../entities/post.entity';

export const CurrentPost = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<Request & { post: Post }>().post,
);
