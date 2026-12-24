import type { ReceiptDetail, ReceiptStatus } from "@/features/receipts/types";
import { buildReceiptDetail } from "@/test/factories/receipts.factory";
import { renderWithRouter } from "@/test/render";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";


const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: api.apiFetch,
}));

const state = vi.hoisted(() => ({
  role: "owner" as "owner" | "admin" | "member",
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
      memberships: [{ shopId: "shop-1", role: state.role, shops: shop }],
      activeShopId: "shop-1",
      hasPermission: (permission: string) => state.role !== "member" &&
        (permission === "receipts.edit_draft" || permission === "receipts.verify"),
      loading: false,
      error: null,
      setActiveShopId: vi.fn(),
      reload: vi.fn(),
    }),
    useCurrentShop: () => shop,
  };
});

const { ReceiptDetailPage } =
  await import("@/pages/ReceiptDetailPage/ReceiptDetailPage");

function makeReceiptDetail(status: ReceiptStatus): ReceiptDetail {
  return buildReceiptDetail({ status });
}

function mockApi() {
  const current = { status: "unverified" as ReceiptStatus };

  api.apiFetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/receipts/") && path.endsWith("/verify")) {
      current.status = "verified";
      return {
        receiptId: "rc-1",
        status: "verified",
        accepted: 1,
        rejected: 0,
      };
    }
    if (path.startsWith("/uploads/")) {
      return { url: "https://cdn.test/rc-1.png", expiresIn: 60 };
    }
    return { receipt: makeReceiptDetail(current.status) };
  });

  return current;
}

beforeEach(() => {
  api.apiFetch.mockReset();
  state.role = "owner";
});

it("saves a merchant correction during review and retains the filename in details", async () => {
  const user = userEvent.setup();
  let detail = buildReceiptDetail({
    status: "unverified",
    merchantName: " ",
    sources: [{ ...buildReceiptDetail().sources[0], originalFilename: "builder.png" }],
  });
  api.apiFetch.mockImplementation(
    async (
      path: string,
      options?: { method?: string; body?: { merchantName: string } },
    ) => {
      if (path.startsWith("/uploads/"))
        return { url: "https://cdn.test/rc-1.png", expiresIn: 60 };
      if (options?.method === "PATCH")
        detail = { ...detail, merchantName: options.body!.merchantName };
      return { receipt: detail };
    },
  );
  renderDetail();
  expect(
    await screen.findByRole("heading", { name: "Unknown merchant" }),
  ).toBeInTheDocument();
  expect(screen.getByText("builder.png")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Expand preview of builder.png" })).toBeVisible();
  await user.type(
    screen.getByRole("textbox", { name: "Merchant name" }),
    "  Market  ",
  );
  await user.click(screen.getByRole("button", { name: "Save merchant" }));
  expect(
    await screen.findByRole("heading", { name: "Market" }),
  ).toBeInTheDocument();
  expect(api.apiFetch).toHaveBeenCalledWith(
    "/receipts/rc-1",
    expect.objectContaining({
      method: "PATCH",
      body: { merchantName: "Market" },
    }),
  );
  expect(screen.getByText("Unverified")).toBeInTheDocument();
});

function renderDetail() {
  return renderWithRouter(
    <Routes>
      <Route path="/catalog" element={<h1>Catalog destination</h1>} />
      <Route path="/catalog/receipts/:id" element={<ReceiptDetailPage />} />
    </Routes>,
    { route: "/catalog/receipts/rc-1" },
  );
}

describe("ReceiptDetailPage verification", () => {
  it("shows the original ambiguous quantity and submits the corrected number", async () => {
    const user = userEvent.setup();
    const draft = makeReceiptDetail("unverified");
    draft.items[0] = { ...draft.items[0]!, quantity: null, ocrQuantityText: "1,234" };
    api.apiFetch.mockImplementation(async (path: string) => {
      if (path.endsWith("/verify")) return { receiptId: draft.id, status: "verified", accepted: 1, rejected: 0 };
      if (path.startsWith("/uploads/")) return { url: "https://cdn.test/rc-1.png", expiresIn: 60 };
      return { receipt: draft };
    });
    renderDetail();
    const item = draft.items[0]!;
    const quantity = await screen.findByRole("textbox", { name: `Quantity for ${item.rawName}` });
    expect(quantity).toHaveValue("1,234");
    const verify = screen.getByRole("button", { name: "Verify Receipt" });
    await user.click(verify);
    expect(screen.getByText(`Enter a valid quantity for ${item.rawName}.`)).toBeVisible();
    await user.clear(quantity);
    await user.type(quantity, "1.234");
    await user.click(verify);
    await waitFor(() => expect(api.apiFetch).toHaveBeenCalledWith("/receipts/rc-1/verify", expect.objectContaining({
      body: { items: [{ id: item.id, accepted: true, quantity: 1.234 }] },
    })));
  });

  it("offers the verify action on an unverified receipt", async () => {
    mockApi();
    renderDetail();

    expect(
      await screen.findByRole("button", { name: "Verify Receipt" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/not been added to inventory/i),
    ).toBeInTheDocument();
  });

  it("hides the verify action once the receipt is verified", async () => {
    const current = mockApi();
    current.status = "verified";
    renderDetail();

    await screen.findByText("Verified");
    expect(screen.queryByRole("button", { name: "Verify Receipt" })).toBeNull();
    expect(screen.queryByText(/not been added to inventory/i)).toBeNull();
  });

  it("hides the verify action from members, who would only get a 403", async () => {
    state.role = "member";
    mockApi();
    renderDetail();

    await screen.findByText("Unverified");
    expect(screen.queryByRole("button", { name: "Verify Receipt" })).toBeNull();
  });

  it("sends every extracted line as accepted and flips the sheet to verified", async () => {
    const user = userEvent.setup();
    mockApi();
    renderDetail();

    await user.click(
      await screen.findByRole("button", { name: "Verify Receipt" }),
    );

    await waitFor(() =>
      expect(api.apiFetch).toHaveBeenCalledWith(
        "/receipts/rc-1/verify",
        expect.objectContaining({
          method: "POST",
          shopId: "shop-1",
          body: { items: [{ id: "li-1", accepted: true }] },
        }),
      ),
    );
    expect(await screen.findByText("Verified")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Verify Receipt" })).toBeNull();
  });

  it("renders a dash, not $0.00, for a line whose total could not be read", async () => {
    const detail = makeReceiptDetail("unverified");
    detail.items = [
      {
        ...detail.items[0]!,
        unitPrice: null,
        totalPrice: null,
      },
    ];
    api.apiFetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/uploads/")) {
        return { url: "https://cdn.test/rc-1.png", expiresIn: 60 };
      }
      return { receipt: detail };
    });
    renderDetail();

    await screen.findByText("Flour");
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("$0.00")).toBeNull();
  });

  it("keeps the button in place and explains a failed verify", async () => {
    const user = userEvent.setup();
    api.apiFetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/receipts/") && path.endsWith("/verify")) {
        throw new Error("Receipt is already verified");
      }
      return { receipt: makeReceiptDetail("unverified") };
    });
    renderDetail();

    await user.click(
      await screen.findByRole("button", { name: "Verify Receipt" }),
    );

    expect(
      await screen.findByText("Receipt is already verified"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Verify Receipt" }),
    ).toBeEnabled();
  });
});

describe("ReceiptDetailPage correction controls", () => {
  it("offers merchant correction without placeholder deletion controls on a draft", async () => {
    mockApi();
    renderDetail();
    expect(await screen.findByRole("textbox", { name: "Merchant name" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();
    expect(screen.getByText("Flour")).toBeInTheDocument();
  });

  it("omits correction and deletion controls on a verified receipt", async () => {
    const current = mockApi();
    current.status = "verified";
    renderDetail();
    await screen.findByText("Verified");
    expect(screen.queryByRole("textbox", { name: "Merchant name" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete|Edit|Save merchant/ })).toBeNull();
  });

  it("keeps management actions hidden from members", async () => {
    state.role = "member";
    mockApi();
    renderDetail();
    await screen.findByText("Corner Market");
    expect(screen.queryByRole("textbox", { name: "Merchant name" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Edit|Delete|Verify/ }),
    ).toBeNull();
  });

  it("disables verification when there are no extracted lines", async () => {
    api.apiFetch.mockResolvedValue({
      receipt: buildReceiptDetail({ items: [], sources: [] }),
    });
    renderDetail();
    expect(
      await screen.findByRole("button", { name: "Verify Receipt" }),
    ).toBeDisabled();
    expect(
      screen.getByText("No line items were extracted."),
    ).toBeInTheDocument();
    expect(screen.getByText("No original scan is available.")).toBeInTheDocument();
  });
});

describe("ReceiptDetailPage when VITE_ENABLE_INVENTORY is false", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("removes inventory wording from the unverified screen-reader description", async () => {
    vi.stubEnv("VITE_ENABLE_INVENTORY", "false");
    mockApi();
    renderDetail();

    expect(
      await screen.findByText(/These numbers have not been confirmed yet\./i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/inventory/i)).toBeNull();
  });
});

vi.mock("@/features/sync/documentsApi", async () => ({
  documentFetch: (await import("@/lib/api")).apiFetch,
}));
