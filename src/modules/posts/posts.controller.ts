import {
  Body,
  ClassSerializerInterceptor,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  SetMetadata,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { TransformInterceptor } from '../../common/transform.interceptor';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { CreatePostDto } from './dto/create-post.dto';
import { QueryPostsDto } from './dto/query-posts.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { PostsService } from './posts.service';
import { POST_POLICY, PostPolicyGuard } from './guards/post-policy.guard';
import { PostPolicy } from '../../common/enums/post-policy.enum';
import { Post as PostEntity } from '../../entities/post.entity';
import { CurrentPost } from './decorators/current-post.decorator';

@ApiTags('posts')
@UseInterceptors(TransformInterceptor)
@Controller({ version: '1', path: 'posts' })
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Public()
  @Get()
  @ApiResponse({ status: 200, description: 'Paginated list of posts' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid query params, or INVALID_PRICE_RANGE: minPrice is greater than maxPrice',
  })
  findAll(@Query() query: QueryPostsDto) {
    return this.postsService.findAll(query);
  }

  @Public()
  @Get('n-plus-one')
  @UseInterceptors(ClassSerializerInterceptor)
  findAllNPlusOne(@Query() query: QueryPostsDto) {
    return this.postsService.findAllNPlusOne(query);
  }

  @Public()
  @Get('with-seller')
  @UseInterceptors(ClassSerializerInterceptor)
  findAllWithSeller(@Query() query: QueryPostsDto) {
    return this.postsService.findAllWithSeller(query);
  }

  @Public()
  @Get(':id')
  @ApiResponse({ status: 200, description: 'Get single post' })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (uuid expected)',
  })
  @ApiResponse({ status: 404, description: 'POST_NOT_FOUND' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.postsService.findOne(id);
  }

  @Post()
  @ApiBearerAuth()
  @ApiResponse({ status: 201, description: 'Post created' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, or CATEGORY_NOT_FOUND: categoryId does not exist',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  create(@Body() dto: CreatePostDto, @CurrentUser('id') sellerId: string) {
    return this.postsService.create(dto, sellerId);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @ApiResponse({ status: 200, description: 'Updated post' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid id or body, or CATEGORY_NOT_FOUND: categoryId does not exist',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  @ApiResponse({
    status: 403,
    description:
      'NOT_POST_OWNER: not your post, or POST_SOLD: sold posts cannot be edited',
  })
  @ApiResponse({ status: 404, description: 'POST_NOT_FOUND' })
  @UseGuards(PostPolicyGuard)
  @SetMetadata(POST_POLICY, PostPolicy.Owner)
  update(@Body() dto: UpdatePostDto, @CurrentPost() post: PostEntity) {
    return this.postsService.update(post, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiResponse({ status: 204, description: 'Post deleted' })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (uuid is expected)',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  @ApiResponse({
    status: 403,
    description: 'NOT_POST_OWNER: not post owner or admin',
  })
  @ApiResponse({ status: 404, description: 'POST_NOT_FOUND' })
  @UseGuards(PostPolicyGuard)
  @SetMetadata(POST_POLICY, PostPolicy.OwnerOrAdmin)
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.postsService.remove(id);
  }
}
