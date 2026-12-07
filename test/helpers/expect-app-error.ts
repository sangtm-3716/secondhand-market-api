import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../src/common/app-error';
import { ErrorCode } from '../../src/common/enums/error-code.enum';

export const expectAppError = async (
  promise: Promise<unknown>,
  code: ErrorCode,
  status: HttpStatus,
) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  expect((error as AppError).getStatus()).toBe(status);
};
