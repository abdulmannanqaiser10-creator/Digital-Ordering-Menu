/** Guest rewards. Points come only from these transactions — never from a fixed balance. */

export const ORDER_REWARD_POINTS = 10;

export const COUNTRY_CODES = [
  { id: "+92", label: "Pakistan" },
  { id: "+971", label: "UAE" },
  { id: "+966", label: "Saudi Arabia" },
  { id: "+44", label: "United Kingdom" },
  { id: "+1", label: "United States" },
] as const;

export type CountryCode = (typeof COUNTRY_CODES)[number]["id"];

const q = "auto=format&fit=crop&q=60&w=600";

export const REWARD_CATALOG = [
  {
    id: "free-drink",
    name: "Free Drink",
    description: "Any iced tea, coffee, or mojito.",
    points: 100,
    category: "Drinks",
    image: `https://images.unsplash.com/photo-1556679343-c7306c1976bc?${q}`,
  },
  {
    id: "ten-off",
    name: "10% Off on Next Order",
    description: "A welcome saving on your next order.",
    points: 50,
    category: "Discount",
    image: `https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?${q}`,
  },
  {
    id: "free-dessert",
    name: "Free Dessert",
    description: "A sweet finish, on the house.",
    points: 150,
    category: "Food",
    image: `https://images.unsplash.com/photo-1551024601-bec78aea704b?${q}`,
  },
] as const;

export type RewardId = (typeof REWARD_CATALOG)[number]["id"];
export type RewardCategory = (typeof REWARD_CATALOG)[number]["category"] | "All";

export type RewardTx = {
  id: string;
  orderId: string | null;
  type: "EARN" | "REDEEM";
  points: number;
  label: string;
  rewardKey: string | null;
  tableNumber: number | null;
  createdAt: string;
  idempotencyKey: string | null;
};

export type RewardLedger = {
  accounts: Record<string, { phone: string; createdAt: string; transactions: RewardTx[] }>;
  /** orderId -> phone that already received the placement points */
  claimedOrders: Record<string, string>;
};

export type ClaimOrder = {
  id: string;
  orderNumber: string;
  tableNumber: number | null;
};

export function emptyLedger(): RewardLedger {
  return { accounts: {}, claimedOrders: {} };
}

export function rewardBalance(transactions: readonly RewardTx[]): number {
  return transactions.reduce((sum, tx) => sum + (tx.type === "EARN" ? tx.points : -tx.points), 0);
}

export function sortTransactions(transactions: readonly RewardTx[]): RewardTx[] {
  return [...transactions].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function rewardById(id: string) {
  return REWARD_CATALOG.find((reward) => reward.id === id) ?? null;
}

export function countryCodeFromPhone(phone: string): CountryCode {
  const trimmed = phone.trim();
  const match = [...COUNTRY_CODES]
    .sort((a, b) => b.id.length - a.id.length)
    .find((entry) => trimmed.startsWith(entry.id));
  return match?.id ?? "+92";
}

export function normalizeRewardPhone(
  input: string,
  countryCode: string = "+92"
): { ok: true; phone: string } | { ok: false; error: string } {
  const dial = countryCode.startsWith("+") ? countryCode : `+${countryCode}`;
  const known = COUNTRY_CODES.some((entry) => entry.id === dial);
  if (!known) return { ok: false, error: "Choose a supported country code." };

  const dialDigits = dial.replace(/\D/g, "");
  let digits = input.replace(/\D/g, "");
  if (!digits) return { ok: false, error: "Enter your contact number to join 4AM Rewards." };
  if (digits.startsWith(dialDigits)) digits = digits.slice(dialDigits.length);

  if (dial === "+92") {
    if (digits.startsWith("0")) digits = digits.slice(1);
    if (!/^3\d{9}$/.test(digits)) {
      return { ok: false, error: "Enter a valid Pakistani mobile number, for example 300 1234567." };
    }
    return { ok: true, phone: `+92${digits}` };
  }

  if (digits.length < 6 || digits.length > 14) {
    return { ok: false, error: "Enter a valid contact number." };
  }
  return { ok: true, phone: `${dial}${digits}` };
}

export function formatRewardPhone(phone: string): string {
  if (phone.startsWith("+92") && phone.length === 13) {
    return `+92 ${phone.slice(3, 6)} ${phone.slice(6)}`;
  }
  return phone;
}

export function claimOrders(
  ledger: RewardLedger,
  phone: string,
  orders: ClaimOrder[],
  now = new Date(),
  createId: () => string = () => `tx_${Math.random().toString(36).slice(2, 10)}`
): { ledger: RewardLedger; created: boolean; awardedOrderIds: string[] } {
  const existing = ledger.accounts[phone];
  const created = !existing;
  let transactions = existing?.transactions ?? [];
  const claimed = { ...ledger.claimedOrders };
  const awardedOrderIds: string[] = [];

  for (const order of orders) {
    if (!order.id || claimed[order.id]) continue;
    if (transactions.some((tx) => tx.type === "EARN" && tx.orderId === order.id)) {
      claimed[order.id] = phone;
      continue;
    }
    const createdAt = new Date(now.getTime() + awardedOrderIds.length).toISOString();
    transactions = [
      ...transactions,
      {
        id: createId(),
        orderId: order.id,
        type: "EARN",
        points: ORDER_REWARD_POINTS,
        label: `Order #${order.orderNumber}`,
        rewardKey: null,
        tableNumber: order.tableNumber,
        createdAt,
        idempotencyKey: `earn:${order.id}`,
      },
    ];
    claimed[order.id] = phone;
    awardedOrderIds.push(order.id);
  }

  return {
    created,
    awardedOrderIds,
    ledger: {
      claimedOrders: claimed,
      accounts: {
        ...ledger.accounts,
        [phone]: {
          phone,
          createdAt: existing?.createdAt ?? now.toISOString(),
          transactions,
        },
      },
    },
  };
}

export function redeemReward(
  ledger: RewardLedger,
  phone: string,
  rewardKey: string,
  idempotencyKey: string,
  tableNumber: number | null = null,
  now = new Date(),
  createId: () => string = () => `tx_${Math.random().toString(36).slice(2, 10)}`
): { ledger: RewardLedger; error?: string; redeemed: boolean } {
  const account = ledger.accounts[phone];
  if (!account) return { ledger, redeemed: false, error: "Join 4AM Rewards before redeeming." };
  if (account.transactions.some((tx) => tx.idempotencyKey === idempotencyKey)) {
    return { ledger, redeemed: false };
  }
  const reward = rewardById(rewardKey);
  if (!reward) return { ledger, redeemed: false, error: "That reward is not available." };
  const balance = rewardBalance(account.transactions);
  if (balance < reward.points) {
    const short = reward.points - balance;
    return {
      ledger,
      redeemed: false,
      error: `You need ${short} more ${short === 1 ? "point" : "points"} to redeem ${reward.name}.`,
    };
  }
  const tx: RewardTx = {
    id: createId(),
    orderId: null,
    type: "REDEEM",
    points: reward.points,
    label: `Redeemed · ${reward.name}`,
    rewardKey: reward.id,
    tableNumber,
    createdAt: now.toISOString(),
    idempotencyKey,
  };
  return {
    redeemed: true,
    ledger: {
      ...ledger,
      accounts: {
        ...ledger.accounts,
        [phone]: { ...account, transactions: [...account.transactions, tx] },
      },
    },
  };
}
