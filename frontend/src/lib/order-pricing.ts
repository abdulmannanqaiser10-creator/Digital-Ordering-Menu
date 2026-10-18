/** Guest-facing prices are whole rupees, matching the menu display. */
export const TAX_RATE = 0.1;

export const CUSTOMER_STEPS = [
  "Order Received",
  "Preparing",
  "Ready",
  "Served",
] as const;

export const PAYMENT_METHODS = [
  { id: "PAY_AT_COUNTER", label: "Pay at Counter" },
  { id: "CASH", label: "Cash" },
  { id: "CARD", label: "Card" },
  { id: "DIGITAL", label: "Digital Payment" },
] as const;

export type PaymentMethodId = (typeof PAYMENT_METHODS)[number]["id"];

export type MenuOptionSource = {
  id: string;
  name: string;
  price: number;
  options: string | null;
};

export type RequestedLine = {
  menuItemId: string;
  quantity: number;
  variant?: string | null;
  addOns?: string[] | null;
  specialInstructions?: string | null;
};

export type PricedLine = {
  menuItemId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  selectedOptions: string;
};

export type PriceQuote = {
  subtotal: number;
  tax: number;
  total: number;
  taxRate: number;
};

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingError";
  }
}

type ParsedOptions = {
  variants: { name: string; priceAdj: number }[];
  addOns: { name: string; price: number }[];
};

function asNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function parseOptions(raw: string | null | undefined): ParsedOptions {
  if (!raw) return { variants: [], addOns: [] };
  try {
    const parsed = JSON.parse(raw) as {
      variants?: { name?: unknown; priceAdj?: unknown }[];
      addOns?: { name?: unknown; price?: unknown }[];
    };
    const variants = Array.isArray(parsed.variants)
      ? parsed.variants
          .filter((v) => typeof v?.name === "string" && v.name.trim())
          .map((v) => ({ name: String(v.name).trim(), priceAdj: asNumber(v.priceAdj) }))
      : [];
    const addOns = Array.isArray(parsed.addOns)
      ? parsed.addOns
          .filter((a) => typeof a?.name === "string" && a.name.trim())
          .map((a) => ({ name: String(a.name).trim(), price: asNumber(a.price) }))
      : [];
    return { variants, addOns };
  } catch {
    return { variants: [], addOns: [] };
  }
}

function defaultCustomization(itemName: string): ParsedOptions {
  const label = itemName.toLowerCase();
  if (
    label.includes("tea") ||
    label.includes("coffee") ||
    label.includes("latte") ||
    label.includes("mocha") ||
    label.includes("cappuccino") ||
    label.includes("espresso") ||
    label.includes("mojito") ||
    label.includes("juice") ||
    label.includes("lemonade") ||
    label.includes("coke") ||
    label.includes("drink")
  ) {
    return {
      variants: [
        { name: "Regular", priceAdj: 0 },
        { name: "Large", priceAdj: 100 },
      ],
      addOns: [
        { name: "Extra Ice", price: 50 },
        { name: "Lemon", price: 50 },
        { name: "Mint Leaves", price: 30 },
      ],
    };
  }
  if (label.includes("pizza")) {
    return {
      variants: [
        { name: "Small", priceAdj: 0 },
        { name: "Medium", priceAdj: 300 },
        { name: "Large", priceAdj: 600 },
      ],
      addOns: [
        { name: "Extra Cheese", price: 150 },
        { name: "Olives", price: 100 },
        { name: "Jalapenos", price: 100 },
      ],
    };
  }
  if (label.includes("burger")) {
    return {
      variants: [
        { name: "Regular", priceAdj: 0 },
        { name: "Large", priceAdj: 200 },
      ],
      addOns: [
        { name: "Extra Cheese", price: 100 },
        { name: "Extra Patty", price: 250 },
        { name: "Extra Sauce", price: 50 },
      ],
    };
  }
  if (label.includes("pasta") || label.includes("alfredo")) {
    return {
      variants: [
        { name: "Regular", priceAdj: 0 },
        { name: "Large", priceAdj: 250 },
      ],
      addOns: [
        { name: "Grilled Chicken", price: 200 },
        { name: "Extra Parmesan", price: 100 },
      ],
    };
  }
  if (
    label.includes("cake") ||
    label.includes("dessert") ||
    label.includes("tiramisu") ||
    label.includes("ice cream")
  ) {
    return {
      variants: [
        { name: "Regular", priceAdj: 0 },
        { name: "Large", priceAdj: 150 },
      ],
      addOns: [
        { name: "Extra Scoop", price: 80 },
        { name: "Chocolate Sauce", price: 50 },
      ],
    };
  }
  if (label.includes("biryani")) {
    return {
      variants: [
        { name: "Regular", priceAdj: 0 },
        { name: "Large", priceAdj: 150 },
      ],
      addOns: [
        { name: "Extra Raita", price: 50 },
        { name: "Boiled Egg", price: 40 },
      ],
    };
  }
  return {
    variants: [
      { name: "Regular", priceAdj: 0 },
      { name: "Large", priceAdj: 150 },
    ],
    addOns: [
      { name: "Extra Sauce", price: 50 },
      { name: "Extra Cheese", price: 100 },
      { name: "Side Salad", price: 120 },
    ],
  };
}

/** Every menu item gets Size and Add-ons. Stored options win; missing pieces use item-specific defaults. */
export function resolveItemOptions(item: Pick<MenuOptionSource, "name" | "options">): ParsedOptions {
  const parsed = parseOptions(item.options);
  const defaults = defaultCustomization(item.name);
  return {
    variants: parsed.variants.length > 0 ? parsed.variants : defaults.variants,
    addOns: parsed.addOns.length > 0 ? parsed.addOns : defaults.addOns,
  };
}

export function lineKey(
  menuItemId: string,
  variant: string | null | undefined,
  addOnNames: string[],
  instructions: string | null | undefined
): string {
  return [
    menuItemId,
    (variant ?? "").trim(),
    [...addOnNames].map((name) => name.trim()).filter(Boolean).sort().join(","),
    (instructions ?? "").trim(),
  ].join("|");
}

export function priceRequestedLine(item: MenuOptionSource, line: RequestedLine): PricedLine {
  if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) {
    throw new PricingError("Choose a quantity between 1 and 99.");
  }

  const parsed = resolveItemOptions(item);
  const variantName = line.variant?.trim() || null;
  let unitPrice = item.price;

  if (variantName) {
    const variant = parsed.variants.find((entry) => entry.name === variantName);
    if (!variant) throw new PricingError(`Choose a valid size for ${item.name}.`);
    unitPrice += variant.priceAdj;
  } else if (parsed.variants.length > 0) {
    throw new PricingError(`Choose a size for ${item.name}.`);
  }

  const requestedAddOns = (line.addOns ?? []).map((name) => name.trim()).filter(Boolean);
  if (new Set(requestedAddOns).size !== requestedAddOns.length) {
    throw new PricingError(`Remove duplicate add-ons for ${item.name}.`);
  }

  const addOns = requestedAddOns.map((name) => {
    const addOn = parsed.addOns.find((entry) => entry.name === name);
    if (!addOn) throw new PricingError(`Choose a valid add-on for ${item.name}.`);
    unitPrice += addOn.price;
    return { name: addOn.name, price: addOn.price };
  });

  unitPrice = Math.round(unitPrice);
  if (unitPrice < 0) throw new PricingError(`Invalid price for ${item.name}.`);

  const instructions = line.specialInstructions?.trim() || null;
  const extras = [variantName, ...addOns.map((addOn) => addOn.name)].filter(Boolean);
  const itemName = extras.length ? `${item.name} (${extras.join(", ")})` : item.name;

  return {
    menuItemId: item.id,
    itemName,
    quantity: line.quantity,
    unitPrice,
    subtotal: unitPrice * line.quantity,
    selectedOptions: JSON.stringify({
      variant: variantName,
      addOns,
      specialInstructions: instructions,
    }),
  };
}

export function priceOrderRequest(menuItems: MenuOptionSource[], requested: RequestedLine[]) {
  if (requested.length < 1) throw new PricingError("Your cart is empty.");
  const byId = new Map(menuItems.map((item) => [item.id, item]));
  const lines = requested.map((line) => {
    const item = byId.get(line.menuItemId);
    if (!item) throw new PricingError("One or more items are unavailable or invalid.");
    return priceRequestedLine(item, line);
  });
  const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
  return { lines, quote: quoteTotals(subtotal) };
}

export function quoteTotals(subtotal: number): PriceQuote {
  const roundedSubtotal = Math.round(subtotal);
  const tax = Math.round(roundedSubtotal * TAX_RATE);
  return {
    subtotal: roundedSubtotal,
    tax,
    total: roundedSubtotal + tax,
    taxRate: TAX_RATE,
  };
}

/** Split a stored order total. Older orders have no tax, so tax is whatever remains. */
export function splitStoredTotal(itemSubtotal: number, orderTotal: number): PriceQuote {
  const subtotal = Math.round(itemSubtotal);
  const total = Math.round(orderTotal);
  return {
    subtotal,
    tax: Math.max(0, total - subtotal),
    total,
    taxRate: TAX_RATE,
  };
}

export function composeSpecialRequest(
  note: string | null | undefined,
  lines: { itemName: string; selectedOptions: string }[]
): string | null {
  const parts: string[] = [];
  const trimmed = note?.trim();
  if (trimmed) parts.push(trimmed);
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line.selectedOptions) as { specialInstructions?: string | null };
      if (parsed.specialInstructions?.trim()) {
        parts.push(`${line.itemName}: ${parsed.specialInstructions.trim()}`);
      }
    } catch {
      /* Ignore malformed option snapshots. */
    }
  }
  if (!parts.length) return null;
  return parts.join("\n").slice(0, 500);
}

export function optionSummary(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as {
      variant?: string | null;
      addOns?: { name?: string }[];
      specialInstructions?: string | null;
    };
    const parts: string[] = [];
    if (parsed.variant) parts.push(parsed.variant);
    if (Array.isArray(parsed.addOns)) {
      for (const addOn of parsed.addOns) {
        if (addOn?.name) parts.push(addOn.name);
      }
    }
    if (parsed.specialInstructions) parts.push(parsed.specialInstructions);
    return parts.join(" · ");
  } catch {
    return "";
  }
}

export function customerStepIndex(status: string): number | null {
  switch (status) {
    case "NEW":
    case "ACCEPTED":
      return 0;
    case "PREPARING":
      return 1;
    case "READY":
      return 2;
    case "COMPLETED":
      return 3;
    default:
      return null;
  }
}

export function customerStatusMessage(status: string): string | null {
  switch (status) {
    case "NEW":
    case "ACCEPTED":
      return "Your order has been received";
    case "PREPARING":
      return "Your order is being prepared";
    case "READY":
      return "Your order is ready";
    case "COMPLETED":
      return "Your order has been Served";
    default:
      return null;
  }
}

export function paymentMethodLabel(method: string | null | undefined): string | null {
  return PAYMENT_METHODS.find((entry) => entry.id === method)?.label ?? null;
}

export function orderFlowPaths(slug: string, table: number) {
  const base = `/r/${encodeURIComponent(slug)}/t/${table}`;
  const withOrder = (path: string, orderId?: string) =>
    orderId ? `${path}?orderId=${encodeURIComponent(orderId)}` : path;
  return {
    home: base,
    menu: `${base}?view=menu`,
    cart: `${base}?view=cart`,
    checkout: `${base}?view=checkout`,
    order: (orderId: string, view?: "confirm" | "track" | "live" | "thanks") =>
      `${base}/order/${encodeURIComponent(orderId)}${view ? `?view=${view}` : ""}`,
    rewards: (orderId?: string) => withOrder(`${base}/rewards`, orderId),
    rewardsJoin: (orderId?: string) => withOrder(`${base}/rewards/join`, orderId),
    rewardsHistory: (orderId?: string) => withOrder(`${base}/rewards/history`, orderId),
  };
}

export function mergeCartLine<T extends { key: string; quantity: number }>(lines: T[], line: T): T[] {
  const existing = lines.find((entry) => entry.key === line.key);
  if (!existing) return [...lines, { ...line, quantity: Math.min(99, line.quantity) }];
  return lines.map((entry) =>
    entry.key === line.key
      ? { ...entry, quantity: Math.min(99, entry.quantity + line.quantity) }
      : entry
  );
}

export function changeLineQty<T extends { key: string; quantity: number }>(
  lines: T[],
  key: string,
  quantity: number
): T[] {
  if (quantity <= 0) return lines.filter((entry) => entry.key !== key);
  const next = Math.min(99, Math.floor(quantity));
  return lines.map((entry) => (entry.key === key ? { ...entry, quantity: next } : entry));
}

export function isCartLine(value: unknown): value is {
  key: string;
  menuItemId: string;
  name: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  variant?: string;
  addOns: { name: string; price: number }[];
  specialInstructions?: string;
} {
  if (!value || typeof value !== "object") return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line.key === "string" &&
    typeof line.menuItemId === "string" &&
    typeof line.name === "string" &&
    (line.imageUrl === null || typeof line.imageUrl === "string") &&
    typeof line.unitPrice === "number" &&
    Number.isFinite(line.unitPrice) &&
    typeof line.quantity === "number" &&
    Number.isInteger(line.quantity) &&
    line.quantity >= 1 &&
    line.quantity <= 99 &&
    Array.isArray(line.addOns)
  );
}
