import { OrderAction } from './order-actions.constants';

export type OrderParty = 'buyer' | 'seller';

/** Which side of the order may perform each action. */
export const ORDER_ACTIONS_PERMISSIONS: Record<OrderAction, OrderParty[]> = {
  confirm: ['seller'],
  complete: ['buyer'],
  cancel: ['buyer', 'seller'],
};
