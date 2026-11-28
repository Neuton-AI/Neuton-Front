import type { DocumentSource } from '@/features/uploads/types';

export type OrderStatus = 'processing' | 'delivered' | 'cancelled';

export type OrderPaymentSummary = {
  status: 'unpaid' | 'deposited' | 'paid' | 'pending_refund' | 'refunded';
  totalReceived: string;
  balanceDue: string;
  refundDue: string;
  depositAmount: string;
  depositDate: string | null;
};

export type RecordPaymentBody = {
  kind: 'deposit' | 'payment';
  amount: string;
  occurredAt: string;
};

export type OrderPayment = Omit<RecordPaymentBody, 'kind'> & {
  id: string;
  kind: RecordPaymentBody['kind'] | 'refund';
  recordedAt: string;
  recordedByUserId: string | null;
};

export type CancelOrderBody = {
  madeItems: boolean;
  stockItems: { orderItemId: string; quantity: number }[];
};

export type FinishedStock = {
  id: string;
  recipeId: string;
  sourceOrderItemId: string;
  quantityAdded: number;
  quantityRemaining: number;
  unitCost?: string;
  costComplete: boolean | null;
  createdAt: string;
};

export type Order = {
  id: string;
  /**
   * Per-shop sequential invoice number, issued by the server at creation:
   * unique per shop, never reused, so an order that was cancelled keeps the
   * number it was printed with instead of leaving a hole.
   */
  orderNumber: number;
  shopId: string;
  userId: string | null;
  customerName: string | null;
  orderDate: string;
  /** Missing/null on legacy local snapshots means historically unknown. */
  deliveryDate?: string | null;
  destinationAddress: string | null;
  deliveryDistanceKm: string;
  deliveryFee: string;
  appliedProfitMargin?: string | null;
  totalCost?: string;
  totalAmount: string;
  documentUrl: string | null;
  status: OrderStatus;
  paymentSummary?: OrderPaymentSummary;
  netProfit?: number;
  createdAt: string;
};

export type OrderItem = {
  id: string;
  orderId: string;
  recipeId: string;
  quantity: string;
  costComplete?: boolean | null;
  unitCost: string;
  unitPrice: string;
};

export type OrderDetailItem = {
  id: string;
  recipeId: string;
  name: string;
  quantity: string;
  costComplete?: boolean | null;
  unitCost?: string;
  unitPrice: string;
};

export type OrderDetail = Order & {
  items: OrderDetailItem[];
  sources?: DocumentSource[];
  paymentHistory?: OrderPayment[];
  cancellationMadeItems?: boolean | null;
  cancelledAt?: string | null;
  cancelledByUserId?: string | null;
  stockAdded?: FinishedStock[];
};

export type CancelOrderResult =
  | { outcome: 'deleted'; orderId: string }
  | (OrderEditSnapshot & { outcome: 'cancelled'; stockAdded: FinishedStock[] });

export type StatusFilter = 'all' | OrderStatus;

export type OrderReviewDetails = {
  reasons: ('PRICE_CHANGED' | 'AVAILABILITY_CHANGED')[];
  unavailable: { recipeId: string; reason: 'NOT_FOUND' | 'INACTIVE' | 'UNVERIFIED' }[];
  priceChanges: { recipeId: string; name: string; expectedUnitPrice: string; currentUnitPrice: string }[];
  currentItems: { recipeId: string; name: string; unitPrice: string; costComplete: boolean }[];
};

export type ReviewedCreateOrderBody = {
  customerName: string;
  orderDate: string;
  deliveryDate: string;
  destinationAddress: string;
  deliveryFee: string | number;
  deliveryDistanceKm?: never;
  items: { recipeId: string; quantity: number; expectedUnitPrice: string; unitPrice?: never }[];
  confirmedUnavailableRecipeIds?: string[];
};

export type UpdateOrderBody = Partial<Pick<ReviewedCreateOrderBody,
  'customerName' | 'destinationAddress' | 'orderDate'>> & {
  deliveryDate?: string | null;
  deliveryFee: string;
  items: ({ lineId: string; quantity: number } | ReviewedCreateOrderBody['items'][number])[];
  confirmedUnavailableRecipeIds?: string[];
};

export type OrderEditSnapshot = { order: OrderDetail; syncVersion: number };

export type CreateOrderResult = {
  order: Order;
  totals: { totalAmount: number; deliveryFee: number; totalCost?: number; netProfit?: number; profitMarginPercent?: number };
};
