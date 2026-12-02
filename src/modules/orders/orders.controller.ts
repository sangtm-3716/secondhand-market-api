import { Body, Controller, Post, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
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
    description: 'Invalid body, or POST_NOT_FOUND: post does not exist',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  create(@Body() dto: CreateOrderDto, @CurrentUser('id') buyerId: string) {
    return this.ordersService.create(dto, buyerId);
  }
}
