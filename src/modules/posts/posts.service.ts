import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { PostStatus } from '../../common/enums/post-status.enum';
import { Post } from '../../entities/post.entity';
import { CreatePostDto } from './dto/create-post.dto';
import { UpdatePostDto } from './dto/update-post.dto';

@Injectable()
export class PostsService {
  constructor(
    @InjectRepository(Post) private readonly posts: Repository<Post>,
  ) {}

  findAll(): Promise<Post[]> {
    return this.posts.find({ order: { createdAt: 'DESC' } });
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

  create(dto: CreatePostDto, sellerId: string): Promise<Post> {
    const post = this.posts.create(dto);
    post.sellerId = sellerId;
    return this.posts.save(post);
  }

  async update(id: string, dto: UpdatePostDto, userId: string): Promise<Post> {
    const post = await this.findOwnedPost(id, userId);

    if (post.status === PostStatus.Sold) {
      throw new AppError(
        ErrorCode.PostSold,
        'A sold post cannot be edited',
        HttpStatus.FORBIDDEN,
      );
    }

    return this.posts.save(this.posts.merge(post, dto));
  }

  async remove(id: string, userId: string): Promise<void> {
    await this.findOwnedPost(id, userId);
    await this.posts.delete(id);
  }

  private async findOwnedPost(id: string, userId: string): Promise<Post> {
    const post = await this.findOne(id);

    if (post.sellerId !== userId) {
      throw new AppError(
        ErrorCode.NotPostOwner,
        'Only the owner of the post can perform this action',
        HttpStatus.FORBIDDEN,
      );
    }
    return post;
  }
}
