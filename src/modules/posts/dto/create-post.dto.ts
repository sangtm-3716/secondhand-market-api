import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { env } from '../../../config/env';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreatePostDto {
  @ApiProperty({ maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({
    example: 1500000,
    minimum: 1,
    maximum: env.MAX_PRICE,
    description: 'Price in VND',
  })
  @IsInt()
  @Min(1)
  @Max(env.MAX_PRICE)
  price: number;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId: string;
}
