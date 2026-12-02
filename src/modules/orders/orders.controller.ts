import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { TransformInterceptor } from '../../common/transform.interceptor';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@UseInterceptors(TransformInterceptor)
@Controller({ version: '1', path: 'orders' })
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @ApiBearerAuth()
  @ApiResponse({ status: 201, description: 'Pending order created' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, POST_NOT_FOUND: post does not exist, or QT1_SELF_PURCHASE: buyer is the seller',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  @ApiResponse({
    status: 409,
    description:
      'QT2_NOT_AVAILABLE: post is not available, or QT3_ORDER_EXISTS: post already has a pending/confirmed order',
  })
  create(@Body() dto: CreateOrderDto, @CurrentUser('id') buyerId: string) {
    return this.ordersService.create(dto, buyerId);
  }

  @Get()
  @ApiBearerAuth()
  @ApiResponse({ status: 200, description: 'Paginated list of my orders' })
  @ApiResponse({ status: 400, description: 'Invalid query params' })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  get(@CurrentUser('id') userId: string, @Query() query: PaginationQueryDto) {
    return this.ordersService.get(userId, query);
  }
}
