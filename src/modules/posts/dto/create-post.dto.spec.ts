import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { env } from '../../../config/env';
import { CreatePostDto } from './create-post.dto';

// Same options as the global pipe in configureApp
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const validBody = {
  title: 'Xe đạp cũ',
  description: 'Còn tốt',
  price: 1500000,
  categoryId: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
};

/** Runs the pipe and returns the validation messages (empty when valid). */
async function validate(body: object): Promise<string[]> {
  try {
    await pipe.transform(body, { type: 'body', metatype: CreatePostDto });
    return [];
  } catch (err) {
    const res = (err as BadRequestException).getResponse() as {
      message: string[];
    };
    return res.message;
  }
}

describe('CreatePostDto', () => {
  it('accepts a valid body', async () => {
    expect(await validate(validBody)).toEqual([]);
  });

  it('rejects a price below 1', async () => {
    expect(await validate({ ...validBody, price: -5 })).toContain(
      'price must not be less than 1',
    );
  });

  it('rejects a price above MAX_PRICE', async () => {
    expect(
      await validate({ ...validBody, price: env.MAX_PRICE + 1 }),
    ).toContain(`price must not be greater than ${env.MAX_PRICE}`);
  });

  it('rejects a non-integer price', async () => {
    expect(await validate({ ...validBody, price: 10.5 })).toContain(
      'price must be an integer number',
    );
  });

  it('rejects an empty or whitespace-only title', async () => {
    expect(await validate({ ...validBody, title: '' })).toContain(
      'title should not be empty',
    );
    expect(await validate({ ...validBody, title: '   ' })).toContain(
      'title should not be empty',
    );
  });

  it('rejects a title longer than 200 characters', async () => {
    expect(await validate({ ...validBody, title: 'a'.repeat(201) })).toContain(
      'title must be shorter than or equal to 200 characters',
    );
  });

  it('rejects an empty description', async () => {
    expect(await validate({ ...validBody, description: '' })).toContain(
      'description should not be empty',
    );
  });

  it('rejects a categoryId that is not a UUID', async () => {
    expect(await validate({ ...validBody, categoryId: '1' })).toContain(
      'categoryId must be a UUID',
    );
  });

  it('rejects unknown fields', async () => {
    expect(await validate({ ...validBody, status: 'sold' })).toContain(
      'property status should not exist',
    );
  });
});
