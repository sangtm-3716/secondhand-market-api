import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { OrderParty } from '../../common/constants/order-action-performer.constants';
import { ErrorCode } from '../../common/enums/error-code.enum';
import { Order } from '../../entities/order.entity';

export function getOrderParty(order: Order, userId: string): OrderParty | null {
  if (order.buyerId === userId) return 'buyer';
  if (order.post.sellerId === userId) return 'seller';
  return null;
}

export function assertOrderParty(
  order: Order,
  userId: string,
  allowed: OrderParty[],
  message: string,
): void {
  const party = getOrderParty(order, userId);
  if (!party || !allowed.includes(party)) {
    throw new AppError(ErrorCode.NotOrderParty, message, HttpStatus.FORBIDDEN);
  }
}
