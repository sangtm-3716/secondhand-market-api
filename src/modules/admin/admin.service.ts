import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { Post } from '../../entities/post.entity';
import { User } from '../../entities/user.entity';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Post) private readonly posts: Repository<Post>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async removePost(id: string): Promise<Post> {
    const post = await this.posts.findOneBy({ id });
    if (!post) {
      throw new AppError(
        ErrorCode.PostNotFound,
        'Post not found',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.posts.softRemove(post);
  }

  async lockUser(id: string): Promise<User> {
    const user = await this.users.findOneBy({ id });
    if (!user) {
      throw new AppError(
        ErrorCode.UserNotFound,
        'User not found',
        HttpStatus.NOT_FOUND,
      );
    }
    if (user.lockedAt) return user;
    user.lockedAt = new Date();
    return this.users.save(user);
  }
}
