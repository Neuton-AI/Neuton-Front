import { ErrorState, Skeleton } from "@/components/feedback";
import { getOrderStatusLabel } from "@/features/orders/orderStatus";
import { formatMoney, formatQuantity } from "@/lib/format";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { DashboardPageModel } from "../../DashboardPage.module";

interface IOperationsSection {
  id: string;
  title: string;
  loading: boolean;
  error: boolean;
  retry: () => void;
  children: ReactNode;
}

function OperationsSection({ id, title, loading, error, retry, children }: IOperationsSection) {
  return (
    <section aria-labelledby={id} className="rounded-card border border-hairline bg-surface-card p-4">
      <h2 id={id} className="text-[18px] font-medium text-ink">{title}</h2>
      {loading && <Skeleton className="mt-3 h-10" />}
      {error && <ErrorState message={`Could not load ${title.toLowerCase()}.`} onRetry={retry} />}
      {!loading && !error && children}
    </section>
  );
}

type IDashboardOperations = Pick<DashboardPageModel, "lowStock" | "recentOrders" | "currency">;

export const DashboardOperations: React.FC<IDashboardOperations> = ({ lowStock, recentOrders, currency }) => {
  const stock = lowStock?.data?.lowStock ?? [];
  const orders = recentOrders?.data?.orders ?? [];
  return <>
    {recentOrders && (
      <OperationsSection id="dashboard-recent-orders" title="Recent orders" loading={recentOrders.isPending}
        error={recentOrders.isError} retry={() => void recentOrders.refetch()}>
        {orders.length ? <ul className="mt-1 divide-y divide-hairline">
          {orders.map(order => (
            <li key={order.id}>
              <Link to={`/orders/${order.id}`} className="pressable flex min-h-11 min-w-0 items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words">
                  <span className="block text-body font-medium">#{order.orderNumber} {order.customerName}</span>
                  <span className="block text-label text-ink-muted">{getOrderStatusLabel(order.status)}</span>
                </span>
                <span className="shrink-0 text-label tabular-nums">{formatMoney(order.totalAmount, currency)}</span>
              </Link>
            </li>
          ))}
        </ul> : <p className="mt-2 text-label text-ink-muted">No recent orders.</p>}
      </OperationsSection>
    )}
    {lowStock && (
      <OperationsSection id="dashboard-low-stock" title="Low stock" loading={lowStock.isPending}
        error={lowStock.isError} retry={() => void lowStock.refetch()}>
        {stock.length ? <ul className="mt-1 divide-y divide-hairline">
          {stock.map(item => (
            <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
              <span className="min-w-0 break-words text-body font-medium">{item.name}</span>
              <span className="text-label tabular-nums text-ink-muted">
                {formatQuantity(item.currentQuantity, item.unit)} left · Reorder at {formatQuantity(item.reorderLevel, item.unit)}
              </span>
            </li>
          ))}
        </ul> : <p className="mt-2 text-label text-ink-muted">No items are low on stock.</p>}
      </OperationsSection>
    )}
  </>;
};
