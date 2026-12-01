import { existsSync } from 'node:fs';
import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/app-error';
import { DEFAULT_MAX_PRICE } from '../common/constants/app.constants';
import { ErrorCode } from '../common/enums/error-code.enum';

if (existsSync('.env')) process.loadEnvFile();

const toPositiveInt = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError(
      ErrorCode.InvalidConfig,
      `Invalid env ${name}=${raw}, expected a positive integer`,
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }
  return value;
};

export const env = {
  MAX_PRICE: toPositiveInt('MAX_PRICE', DEFAULT_MAX_PRICE),
} as const;
