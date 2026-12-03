import type { Order } from "@/features/orders/types";
import { renderWithRouter } from "@/test/render";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: api.apiFetch,
}));

vi.mock("@/features/auth/auth", async () => {
  const { buildShop } = await import("@/test/factories/shops.factory");
  const shop = buildShop();
  return {
    useAuth: () => ({
      session: null,
      loading: false,
      user: { id: "u1" },
      userId: "userId-1",
    }),
    useShopMemberships: () => ({
      memberships: [{ shopId: "shop-1", role: "owner", shops: shop }],
      activeShopId: "shop-1",
      hasPermission: (permission: string) => permission === "orders.create",
      loading: false,
      error: null,
      setActiveShopId: vi.fn(),
      reload: vi.fn(),
    }),
    useCurrentShop: () => shop,
  };
});

const { OrdersPage } = await import("@/pages/OrdersPage/OrdersPage");

const sampleOrders: Order[] = [
  {
    id: "1048-abcd-1234",
    orderNumber: 1048,
    shopId: "shop-1",
    userId: "u1",
    customerName: "Maya C.",
    orderDate: "2026-09-28T10:00:00.000Z",
    destinationAddress: "123 Main St",
    deliveryDistanceKm: "5.00",
    deliveryFee: "10.00",
    appliedProfitMargin: "30.00",
    totalCost: "40.00",
    totalAmount: "62.12",
    documentUrl: null,
    status: "processing",
    netProfit: 22.12,
    createdAt: "2026-09-28T10:00:00.000Z",
  },
  {
    id: "1047-efgh-5678",
    orderNumber: 1047,
    shopId: "shop-1",
    userId: "u1",
    customerName: "Daniel G.",
    orderDate: "2026-09-27T14:30:00.000Z",
    destinationAddress: "456 Oak Ave",
    deliveryDistanceKm: "2.00",
    deliveryFee: "5.00",
    appliedProfitMargin: "30.00",
    totalCost: "80.00",
    totalAmount: "128.00",
    documentUrl: null,
    status: "delivered",
    netProfit: 48.0,
    createdAt: "2026-09-27T14:30:00.000Z",
  },
  {
    id: "1046-ijkl-9012",
    orderNumber: 1046,
    shopId: "shop-1",
    userId: "u1",
    customerName: "Noa R.",
    orderDate: "2026-09-26T09:00:00.000Z",
    destinationAddress: "789 Pine St",
    deliveryDistanceKm: "1.00",
    deliveryFee: "3.00",
    appliedProfitMargin: "30.00",
    totalCost: "20.00",
    totalAmount: "30.00",
    documentUrl: null,
    status: "cancelled",
    netProfit: 7.0,
    createdAt: "2026-09-26T09:00:00.000Z",
  },
];

describe("OrdersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("places the create link next to the Orders title", () => {
    api.apiFetch.mockResolvedValueOnce({ orders: sampleOrders, total: 2 });
    renderWithRouter(<OrdersPage />);

    expect(screen.getByText("YOUR SALES")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Orders" }),
    ).toBeInTheDocument();
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "New order" })).toHaveAttribute(
      "href",
      "/orders/new",
    );
  });

  it("renders order cards aligned with Brilliant component specifications", async () => {
    api.apiFetch.mockResolvedValueOnce({ orders: sampleOrders, total: 2 });
    renderWithRouter(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText(/Maya C\. · #1048/)).toBeInTheDocument();
    });

    expect(screen.getByText(/Daniel G\. · #1047/)).toBeInTheDocument();
    expect(screen.getByText("Sep 28, 2026")).toBeInTheDocument();
    expect(screen.getByText("Sep 27, 2026")).toBeInTheDocument();
    expect(screen.getByText("$62.12")).toBeInTheDocument();
    expect(screen.getByText("$128.00")).toBeInTheDocument();

    const orderLinks = screen.getAllByRole("link");
    const mayaLink = orderLinks.find((link) =>
      link.getAttribute("href")?.includes("1048-abcd-1234"),
    );
    expect(mayaLink).toBeDefined();
  });

  it("keeps New order separate from the capture link in the bottom nav", () => {
    api.apiFetch.mockResolvedValueOnce({ orders: sampleOrders, total: 2 });
    renderWithRouter(<OrdersPage />);

    const ctaButton = screen.getByRole("link", { name: "New order" });
    expect(ctaButton).toBeInTheDocument();
    expect(ctaButton).toHaveAttribute("href", "/orders/new");

    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(nav).not.toContainElement(ctaButton);
    expect(screen.getByRole("link", { name: "Scan or upload" })).toHaveAttribute(
      "href",
      "/capture",
    );
  });

  it("renders empty state matching Brilliant design when no orders exist", async () => {
    api.apiFetch.mockResolvedValueOnce({ orders: [], total: 0 });
    renderWithRouter(<OrdersPage />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 2, name: "No orders yet" }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        "Log your first sale to start tracking revenue, delivery fees and profit per order.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Tap Add New Order below")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "New order" }),
    ).toBeInTheDocument();
  });

  it("shows a status badge per row", async () => {
    api.apiFetch.mockResolvedValueOnce({ orders: sampleOrders, total: 2 });
    renderWithRouter(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText(/Maya C\. · #1048/)).toBeInTheDocument();
    });

    // The filter tabs reuse the same words, so scope the badge query to the rows.
    const mayaRow = screen.getByText(/Maya C\. · #1048/).closest("a")!;
    const danielRow = screen.getByText(/Daniel G\. · #1047/).closest("a")!;
    const noaRow = screen.getByText(/Noa R\. · #1046/).closest("a")!;
    expect(within(mayaRow).getByText("Processing")).toBeInTheDocument();
    expect(within(danielRow).getByText("Delivered")).toBeInTheDocument();
    expect(within(noaRow).getByText("Canceled")).toBeInTheDocument();
  });

  it("filters by status through the server query, defaulting to all", async () => {
    const user = userEvent.setup();
    api.apiFetch.mockResolvedValue({ orders: sampleOrders, total: 2 });
    renderWithRouter(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText(/Maya C\. · #1048/)).toBeInTheDocument();
    });

    // Default shows all without a status param.
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/orders?limit=100",
      expect.objectContaining({ shopId: "shop-1" }),
    );

    await user.click(screen.getByRole("button", { name: "Delivered" }));

    await waitFor(() => {
      expect(api.apiFetch).toHaveBeenCalledWith(
        "/orders?limit=100&status=delivered",
        expect.objectContaining({ shopId: "shop-1" }),
      );
    });
  });

  it("offers a Canceled filter that queries the voided orders", async () => {
    const user = userEvent.setup();
    api.apiFetch.mockResolvedValue({ orders: sampleOrders, total: 2 });
    renderWithRouter(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText(/Maya C\. · #1048/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Canceled" }));

    await waitFor(() => {
      expect(api.apiFetch).toHaveBeenCalledWith(
        "/orders?limit=100&status=cancelled",
        expect.objectContaining({ shopId: "shop-1" }),
      );
    });
  });
});

// Keep these screen contracts independent of persistence; sync integration is exercised separately.
vi.mock("@/features/sync/documentsApi", async () => ({
  documentFetch: (await import("@/lib/api")).apiFetch,
}));
