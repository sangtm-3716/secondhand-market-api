import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { TransformInterceptor } from '../../common/transform.interceptor';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { CreateReviewDto } from './dto/create-review.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('reviews')
@UseInterceptors(TransformInterceptor)
@Controller({ version: '1', path: 'reviews' })
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post()
  @ApiBearerAuth()
  @ApiResponse({ status: 201, description: 'Review created for the seller' })
  @ApiResponse({
    status: 400,
    description: 'Invalid body, or ORDER_NOT_FOUND: order does not exist',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  @ApiResponse({
    status: 403,
    description: 'NOT_ORDER_BUYER: only the buyer can review the order',
  })
  @ApiResponse({
    status: 409,
    description:
      'QT6_ORDER_NOT_COMPLETED: order is not completed, or QT6_ALREADY_REVIEWED: order already has a review',
  })
  create(@Body() dto: CreateReviewDto, @CurrentUser('id') reviewerId: string) {
    return this.reviewsService.create(dto, reviewerId);
  }

  @Public()
  @Get('user/:id')
  @ApiResponse({
    status: 200,
    description: 'Reviews received by the user, newest first',
  })
  @ApiResponse({ status: 400, description: 'Invalid user id' })
  findForUser(@Param('id', ParseUUIDPipe) userId: string) {
    return this.reviewsService.findForUser(userId);
  }
}
