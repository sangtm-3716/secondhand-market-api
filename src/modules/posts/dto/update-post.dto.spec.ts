import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { UpdatePostDto } from './update-post.dto';

// Same options as the global pipe in configureApp
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

/** Runs the pipe and returns the validation messages (empty when valid). */
async function validate(body: object): Promise<string[]> {
  try {
    await pipe.transform(body, { type: 'body', metatype: UpdatePostDto });
    return [];
  } catch (err) {
    const res = (err as BadRequestException).getResponse() as {
      message: string[];
    };
    return res.message;
  }
}

describe('UpdatePostDto', () => {
  it('accepts an empty body', async () => {
    expect(await validate({})).toEqual([]);
  });

  it('accepts a single field', async () => {
    expect(await validate({ price: 900000 })).toEqual([]);
  });

  it('still validates fields that are present', async () => {
    expect(await validate({ price: -5 })).toContain(
      'price must not be less than 1',
    );
    expect(await validate({ title: '   ' })).toContain(
      'title should not be empty',
    );
  });

  it.each(['title', 'description', 'price', 'categoryId'])(
    'rejects null %s',
    async (field) => {
      expect(await validate({ [field]: null })).not.toEqual([]);
    },
  );

  it('rejects unknown fields', async () => {
    expect(await validate({ status: 'sold' })).toContain(
      'property status should not exist',
    );
  });
});
