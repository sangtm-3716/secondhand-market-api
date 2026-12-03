import { OrderStatus } from '../enums/order-status.enum';
import { PostStatus } from '../enums/post-status.enum';

export type OrderAction = 'confirm' | 'complete' | 'cancel';

/** Valid transitions; `postStatus` is applied to the order's post when set. */
export const ORDER_ACTIONS: Record<
  OrderAction,
  {
    from: OrderStatus[];
    to: OrderStatus;
    postStatus?: PostStatus;
  }
> = {
  confirm: { from: [OrderStatus.Pending], to: OrderStatus.Confirmed },
  complete: {
    from: [OrderStatus.Confirmed],
    to: OrderStatus.Completed,
    postStatus: PostStatus.Sold,
  },
  cancel: {
    from: [OrderStatus.Pending, OrderStatus.Confirmed],
    to: OrderStatus.Cancelled,
    postStatus: PostStatus.Available,
  },
};
