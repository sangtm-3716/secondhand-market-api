import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Retrying with the same key returns the original order',
  })
  @ApiResponse({
    status: 201,
    description:
      'Pending order created, or the original order for a repeated Idempotency-Key',
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, POST_NOT_FOUND: post does not exist, or QT1_SELF_PURCHASE: buyer is the seller',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  @ApiResponse({
    status: 409,
    description:
      'QT2_NOT_AVAILABLE: post is not available, QT3_ORDER_EXISTS: post already has a pending/confirmed order, or IDEMPOTENCY_KEY_CONFLICT: key used by another account',
  })
  create(
    @Body() dto: CreateOrderDto,
    @CurrentUser('id') buyerId: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.ordersService.create(dto, buyerId, idempotencyKey);
  }

  @Get()
  @ApiBearerAuth()
  @ApiResponse({ status: 200, description: 'Paginated list of my orders' })
  @ApiResponse({ status: 400, description: 'Invalid query params' })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  get(@CurrentUser('id') userId: string, @Query() query: PaginationQueryDto) {
    return this.ordersService.findBuyerOrders(userId, query);
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiResponse({ status: 200, description: 'Order detail with its post' })
  @ApiResponse({
    status: 400,
    description: 'Invalid order id, or ORDER_NOT_FOUND: order does not exist',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  @ApiResponse({
    status: 403,
    description: 'NOT_ORDER_PARTY: only the buyer or seller can view',
  })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.findOneForParty(orderId, userId);
  }

  @Get(':id/history')
  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: 'Status transitions of the order, oldest first',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid order id, or ORDER_NOT_FOUND: order does not exist',
  })
  @ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
  @ApiResponse({
    status: 403,
    description: 'NOT_ORDER_PARTY: only the buyer or seller can view',
  })
  findHistory(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.findHistoryForParty(orderId, userId);
  }

  @Patch(':id/confirm')
  @ApiOrderActionResponses('Order confirmed (seller only)')
  confirm(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.performOrderAction(orderId, 'confirm', userId);
  }

  @Patch(':id/complete')
  @ApiOrderActionResponses('Order completed, post marked sold (buyer only)')
  complete(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.performOrderAction(orderId, 'complete', userId);
  }

  @Patch(':id/cancel')
  @ApiOrderActionResponses(
    'Order cancelled, post available again (buyer or seller)',
  )
  cancel(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.performOrderAction(orderId, 'cancel', userId);
  }
}

function ApiOrderActionResponses(okDescription: string) {
  return applyDecorators(
    ApiBearerAuth(),
    ApiResponse({ status: 200, description: okDescription }),
    ApiResponse({
      status: 400,
      description: 'Invalid order id, or ORDER_NOT_FOUND: order does not exist',
    }),
    ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' }),
    ApiResponse({
      status: 403,
      description:
        'NOT_ORDER_PARTY: user is not the side allowed to perform this action',
    }),
    ApiResponse({
      status: 409,
      description:
        'QT4_INVALID_TRANSITION: action not allowed from the current status',
    }),
  );
}
