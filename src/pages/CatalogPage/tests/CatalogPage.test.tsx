import type { Receipt, ReceiptStatus } from "@/features/receipts/types";
import type { Recipe } from "@/features/recipes/types";
import { renderWithRouter } from "@/test/render";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The receipts tab is where a user goes to find out what happened to an upload,
 * so every row has to open its detail sheet. The sheet polls while a receipt is
 * `processing` and shows the failure reason in full for a `failed` one - none of
 * which is reachable unless the row itself is a link.
 * These tests pin that link per status, and pin that it is a real anchor so the
 * row stays keyboard- and screen-reader-navigable rather than a click handler.
 */

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: api.apiFetch,
}));

const membership = vi.hoisted(() => ({ role: "owner" as "owner" | "admin" | "member" }));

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
      memberships: [{ shopId: "shop-1", role: membership.role, shops: shop }],
      activeShopId: "shop-1",
      hasPermission: (permission: string) => permission === "recipes.create" || permission === "receipts.upload",
      loading: false,
      error: null,
      setActiveShopId: vi.fn(),
      reload: vi.fn(),
    }),
    useCurrentShop: () => shop,
  };
});

const { CatalogPage } = await import("@/pages/CatalogPage/CatalogPage");

const WhereAmI = () => {
  const { pathname } = useLocation();
  return <output data-testid="where">{pathname}</output>;
};

function makeReceipt(
  status: ReceiptStatus,
  overrides: Partial<Receipt> = {},
): Receipt {
  return {
    id: `rc-${status}`,
    shopId: "shop-1",
    uploadedBy: "u1",
    merchantName: `Merchant ${status}`,
    receiptDate: "2026-02-10",
    totalAmount: "42.50",
    taxAmount: "3.20",
    currency: "USD",
    status,
    errorMessage: null,
    processedAt: null,
    createdAt: "2026-02-10T09:00:00.000Z",
    updatedAt: "2026-02-10T09:00:00.000Z",
    ...overrides,
  };
}

function renderCatalog(receipts: Receipt[]) {
  api.apiFetch.mockImplementation(async (path: string) => {
    // Navigating a row away drops the tab param, so the recipes tab is fetched
    // next; every endpoint answers with its real envelope.
    if (path.startsWith("/receipts")) return { receipts };
    if (path.startsWith("/inventory")) return { items: [] };
    return { recipes: [] };
  });

  return renderWithRouter(
    <>
      <CatalogPage />
      <WhereAmI />
    </>,
    { route: "/catalog?tab=receipts" },
  );
}

beforeEach(() => {
  api.apiFetch.mockReset();
  membership.role = "owner";
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("CatalogPage inventory tab", () => {
  it.each(["member", "admin", "owner"] as const)("shows total base stock without standalone item controls for %s", async (role) => {
    membership.role = role;
    api.apiFetch.mockResolvedValue({
      items: [
        {
          id: "margarine",
          name: "Margarine",
          currentQuantity: "8.000",
          unit: "g",
          baseUnitAmount: "1600.000",
          baseUnit: "g",
        },
        {
          id: "cornflour",
          name: "Cornflour",
          currentQuantity: "2.000",
          unit: "g",
          baseUnitAmount: "1000.000",
          baseUnit: "g",
        },
        {
          id: "lemon",
          name: "Lemon",
          currentQuantity: "0.925",
          unit: "kg",
          baseUnitAmount: "925.000",
          baseUnit: "g",
        },
        {
          id: "empty",
          name: "Empty stock",
          currentQuantity: "8.000",
          unit: "unit",
          baseUnitAmount: "0.000",
          baseUnit: "g",
        },
      ],
    });
    renderWithRouter(<CatalogPage />, { route: "/catalog?tab=inventory" });
    expect(await screen.findByText("1600 g")).toBeInTheDocument();
    expect(screen.getByText("1000 g")).toBeInTheDocument();
    expect(screen.getByText("925 g")).toBeInTheDocument();
    expect(screen.getByText("0 g")).toBeInTheDocument();
    expect(screen.queryByText("8 g")).not.toBeInTheDocument();
    expect(screen.queryByText("2 g")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create item|add item|edit item|deactivate item/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Margarine" })).toBeNull();
  });
});

describe("CatalogPage receipts tab", () => {
  it.each<ReceiptStatus>([
    "pending",
    "processing",
    "failed",
    "unverified",
    "verified",
  ])(
    "renders a %s receipt row as a link to its detail sheet",
    async (status) => {
      // The regression: the link used to be gated on a single "done" status, so
      // every other status was a dead card and the sheet - including its 3s poll
      // - could only be reached by typing the URL by hand.
      renderCatalog([makeReceipt(status)]);

      const row = await screen.findByRole("link", {
        name: new RegExp(`Merchant ${status}`),
      });

      expect(row).toHaveAttribute("href", `/catalog/receipts/rc-${status}`);
      // A real anchor, not a div with an onClick: that is what makes the row
      // keyboard reachable, openable in a new tab, and announced as a link.
      expect(row.tagName).toBe("A");
    },
  );

  it("opens the detail sheet when a queued receipt row is activated", async () => {
    const user = userEvent.setup();
    renderCatalog([makeReceipt("pending")]);

    const row = await screen.findByRole("link", { name: /Merchant pending/ });
    await user.click(row);

    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent(
        "/catalog/receipts/rc-pending",
      ),
    );
  });

  it("lets the keyboard reach a processing row and open it with Enter", async () => {
    const user = userEvent.setup();
    renderCatalog([makeReceipt("processing")]);

    const row = await screen.findByRole("link", {
      name: /Merchant processing/,
    });

    // Roving tabindex: only the selected tab sits in the tab order, so one Tab
    // lands on Receipts and the next moves past the tab list to the row.
    await user.tab();
    expect(screen.getByRole("tab", { name: "Receipts" })).toHaveFocus();
    await user.tab();
    expect(row).toHaveFocus();

    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent(
        "/catalog/receipts/rc-processing",
      ),
    );
  });

  it("moves between catalog tabs with the arrow, Home and End keys", async () => {
    const user = userEvent.setup();
    renderCatalog([makeReceipt("processing")]);

    const receipts = await screen.findByRole("tab", { name: "Receipts" });
    receipts.focus();

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Inventory" })).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Recipes" })).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Inventory" })).toHaveFocus();

    await user.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Recipes" })).toHaveFocus();

    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Inventory" })).toHaveFocus();
  });

  it("keeps the failure reason on the row while making it a link", async () => {
    renderCatalog([
      makeReceipt("failed", {
        errorMessage: "The scan was too blurry to read.",
      }),
    ]);

    const row = await screen.findByRole("link", { name: /Merchant failed/ });

    expect(row).toHaveAttribute("href", "/catalog/receipts/rc-failed");
    // The inline notice is a summary; the sheet carries the full reason and the
    // retry action, so the row must still say what went wrong at a glance.
    expect(row).toHaveTextContent("The scan was too blurry to read.");
  });

  it("keeps every row a link when a receipt is unnamed and has no total", async () => {
    renderCatalog([
      makeReceipt("pending", {
        merchantName: null,
        totalAmount: null,
      }),
    ]);

    const row = await screen.findByRole("link", { name: /Unknown merchant/ });

    expect(row).toHaveAttribute("href", "/catalog/receipts/rc-pending");
  });
});

describe("CatalogPage recipes tab incomplete cost", () => {
  function makeRecipe(): Recipe {
    return {
      id: "rp-1",
      shopId: "shop-1",
      name: "Brownies",
      description: null,
      imageUrl: null,
      categoryId: null,
      prepTimeMinutes: 20,
      yieldQuantity: "4",
      yieldUnit: "servings",
      targetMarginPct: null,
      allergens: null,
      steps: [],
      isActive: true,
      status: "unverified",
      createdAt: "2026-02-10T09:00:00.000Z",
      updatedAt: "2026-02-10T09:00:00.000Z",
      orderPricing: { unitPrice: '0.42', unitCost: '0.4250', costComplete: false },
      orderPricingError: null,
      costing: {
        costComplete: false,
        unresolvedCount: 2,
        ingredientsCost: 1.2,
        laborCost: 0.5,
        batchCost: null,
        unitCost: null,
        yieldQuantity: 4,
        retailPrice: 0,
        appliedMarginPercent: 0,
        inStock: false,
        linkedCount: 2,
        totalCount: 4,
        ingredients: [
          {
            retrievedName: "Sugar",
            quantity: 100,
            rawSrcUnit: "g",
            averageUnitCost: 0.01,
            lineCost: 1,
            currentQuantity: 500,
            inventoryItemId: "inv-1",
            extractedName: "Sugar",
            rawMaterialName: "Sugar",
            generalPriceId: null,
            linked: true,
          },
          {
            retrievedName: "Beet sugar",
            quantity: 50,
            rawSrcUnit: "g",
            averageUnitCost: 0,
            lineCost: 0,
            currentQuantity: 0,
            inventoryItemId: null,
            extractedName: "Beet sugar",
            rawMaterialName: "Beet sugar",
            generalPriceId: null,
            linked: false,
          },
        ],
      },
    };
  }

  it("shows the known partial recipe cost for a recipe with unlinked ingredients", async () => {
    api.apiFetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/recipes")) {
        return { recipes: [makeRecipe(), { ...makeRecipe(), id: "archived", name: "Archived cake", isActive: false }] };
      }
      if (path.startsWith("/inventory")) return { items: [] };
      return { receipts: [] };
    });

    renderWithRouter(<CatalogPage />, { route: "/catalog" });

    expect(await screen.findByText("$1.70 (Partial)")).toBeInTheDocument();
    expect(screen.queryByText("Archived cake")).toBeNull();
    expect(screen.queryByText("No price yet")).toBeNull();
    expect(screen.queryByText(/ingredients linked/)).toBeNull();
    expect(screen.queryByText("$0.00")).toBeNull();
  });
});

// Keep these screen contracts independent of persistence; sync integration is exercised separately.
vi.mock("@/features/sync/documentsApi", async () => ({
  documentFetch: (await import("@/lib/api")).apiFetch,
}));

it.each([
  ["/catalog", "/capture?kind=recipe"],
  ["/catalog?tab=receipts", "/capture"],
  ["/catalog?tab=inventory", "/capture"],
])("opens capture with the matching default from %s", (route, capturePath) => {
  api.apiFetch.mockResolvedValue({ recipes: [], receipts: [], items: [] });
  renderWithRouter(<CatalogPage />, { route });

  expect(screen.getByRole("link", { name: "Scan or upload" })).toHaveAttribute(
    "href",
    capturePath,
  );
});

describe("CatalogPage when VITE_ENABLE_INVENTORY is false", () => {
  it("hides the Inventory tab, wraps keyboard navigation between Recipes and Receipts, and falls back from ?tab=inventory", async () => {
    vi.stubEnv("VITE_ENABLE_INVENTORY", "false");
    const user = userEvent.setup();
    api.apiFetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/receipts")) return { receipts: [] };
      if (path.startsWith("/inventory")) return { items: [] };
      return { recipes: [] };
    });

    renderWithRouter(<CatalogPage />, { route: "/catalog?tab=inventory" });

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Recipes", "Receipts"]);
    expect(screen.queryByRole("tab", { name: "Inventory" })).toBeNull();
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");

    await waitFor(() => expect(api.apiFetch).toHaveBeenCalled());
    expect(
      api.apiFetch.mock.calls.some(([path]) => String(path).startsWith("/inventory")),
    ).toBe(false);

    tabs[0].focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Receipts" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Recipes" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
