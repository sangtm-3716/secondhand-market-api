import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { PostStatus } from '../../common/enums/post-status.enum';
import { Category } from '../../entities/category.entity';
import { Post } from '../../entities/post.entity';
import { User } from '../../entities/user.entity';
import { CreatePostDto } from './dto/create-post.dto';
import { QueryPostsDto } from './dto/query-posts.dto';
import { UpdatePostDto } from './dto/update-post.dto';

const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');

@Injectable()
export class PostsService {
  constructor(
    @InjectRepository(Post) private readonly posts: Repository<Post>,
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
  ) {}

  async findAll(query: QueryPostsDto) {
    const { page, limit, categoryId, minPrice, maxPrice, q, sortBy, order } =
      query;
    if (
      minPrice !== undefined &&
      maxPrice !== undefined &&
      minPrice > maxPrice
    ) {
      throw new AppError(
        ErrorCode.InvalidPriceRange,
        'minPrice must not be greater than maxPrice',
        HttpStatus.BAD_REQUEST,
      );
    }
    const qb = this.posts.createQueryBuilder('post');

    if (categoryId !== undefined) {
      qb.andWhere('post.categoryId = :categoryId', { categoryId });
    }
    if (minPrice !== undefined) {
      qb.andWhere('post.price >= :minPrice', { minPrice });
    }
    if (maxPrice !== undefined) {
      qb.andWhere('post.price <= :maxPrice', { maxPrice });
    }
    if (q !== undefined) {
      qb.andWhere('post.title ILIKE :q', { q: `%${escapeLike(q)}%` });
    }

    const [items, total] = await qb
      .orderBy(`post.${sortBy}`, order)
      .addOrderBy('post.id', order)
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findAllNPlusOne({ page, limit }: QueryPostsDto) {
    const items = await this.posts.find({
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    for (const post of items) {
      post.seller = (await this.posts.manager.findOneBy(User, {
        id: post.sellerId,
      }))!;
    }
    return items;
  }

  async findAllWithSeller({ page, limit }: QueryPostsDto) {
    const [items, total] = await this.posts.findAndCount({
      relations: { seller: true },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total };
  }

  async findOne(id: string): Promise<Post> {
    const post = await this.posts.findOneBy({ id });
    if (!post) {
      throw new AppError(
        ErrorCode.PostNotFound,
        'Post not found',
        HttpStatus.NOT_FOUND,
      );
    }
    return post;
  }

  async create(dto: CreatePostDto, sellerId: string): Promise<Post> {
    await this.checkExistingCategory(dto.categoryId);
    const post = this.posts.create(dto);
    post.sellerId = sellerId;
    return this.posts.save(post);
  }

  async update(post: Post, dto: UpdatePostDto): Promise<Post> {
    if (post.status === PostStatus.Sold) {
      throw new AppError(
        ErrorCode.PostSold,
        'A sold post cannot be edited',
        HttpStatus.FORBIDDEN,
      );
    }
    if (dto.categoryId) await this.checkExistingCategory(dto.categoryId);

    return this.posts.save(this.posts.merge(post, dto));
  }

  async remove(id: string): Promise<void> {
    await this.posts.delete(id);
  }

  private async checkExistingCategory(categoryId: string): Promise<void> {
    const categoryExists = await this.categories.existsBy({ id: categoryId });

    if (!categoryExists) {
      throw new AppError(
        ErrorCode.CategoryNotFound,
        'Category not found',
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
