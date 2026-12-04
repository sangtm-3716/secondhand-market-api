import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AppError } from '../../common/app-error';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { Post } from '../../entities/post.entity';
import { RefreshToken } from '../../entities/refresh-token.entity';
import { User } from '../../entities/user.entity';

@Injectable()
export class AdminService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Post) private readonly posts: Repository<Post>,
  ) {}

  async removePost(id: string): Promise<Post> {
    const { affected } = await this.posts.softDelete({ id });
    if (!affected) throw this.postNotFound();
    return this.findPost(id);
  }

  async findPost(id: string): Promise<Post> {
    const post = await this.posts.findOne({ where: { id }, withDeleted: true });
    if (!post) throw this.postNotFound();
    return post;
  }

  private postNotFound(): AppError {
    return new AppError(
      ErrorCode.PostNotFound,
      'Post not found',
      HttpStatus.NOT_FOUND,
    );
  }

  lockUser(id: string): Promise<User> {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.findOneBy(User, { id });
      if (!user) {
        throw new AppError(
          ErrorCode.UserNotFound,
          'User not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (user.lockedAt) return user;

      user.lockedAt = new Date();
      await manager.update(
        RefreshToken,
        { userId: id, revokedAt: IsNull() },
        { revokedAt: user.lockedAt },
      );
      return manager.save(user);
    });
  }
}
