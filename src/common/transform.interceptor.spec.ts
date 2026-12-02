import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { TransformInterceptor } from './transform.interceptor';

describe('TransformInterceptor', () => {
  const interceptor = new TransformInterceptor<unknown>();
  const context = {} as ExecutionContext;
  const handler = (value: unknown): CallHandler => ({
    handle: () => of(value),
  });

  afterEach(() => jest.useRealTimers());

  it('wraps the result as { data, meta.requestedAt }', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T10:00:00.000Z'));

    const result = await lastValueFrom(
      interceptor.intercept(context, handler([{ id: 1 }])),
    );

    expect(result).toEqual({
      data: [{ id: 1 }],
      meta: { requestedAt: '2026-11-30T10:00:00.000Z' },
    });
  });

  it('takes requestedAt before the handler, not after it finishes', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T10:00:00.000Z'));
    const slow: CallHandler = {
      handle: () => {
        jest.setSystemTime(new Date('2026-11-30T10:00:05.000Z'));
        return of('done');
      },
    };

    const result = await lastValueFrom(interceptor.intercept(context, slow));

    expect(result.meta.requestedAt).toBe('2026-11-30T10:00:00.000Z');
  });

  it('lets errors pass through unwrapped', async () => {
    const failing: CallHandler = {
      handle: () => throwError(() => new Error('boom')),
    };

    await expect(
      lastValueFrom(interceptor.intercept(context, failing)),
    ).rejects.toThrow('boom');
  });
});
