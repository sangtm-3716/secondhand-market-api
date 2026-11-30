import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map } from 'rxjs';

export interface ResponseEnvelope<T> {
  data: T;
  meta: { requestedAt: string };
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ResponseEnvelope<T>
> {
  intercept(_ctx: ExecutionContext, next: CallHandler<T>) {
    const requestedAt = new Date().toISOString();

    return next.handle().pipe(map((data) => ({ data, meta: { requestedAt } })));
  }
}
