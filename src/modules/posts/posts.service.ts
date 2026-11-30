import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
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

  async update(id: string, dto: UpdatePostDto): Promise<Post> {
    const post = await this.findOne(id);
    return this.posts.save(this.posts.merge(post, dto));
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.posts.delete(id);
  }
}
