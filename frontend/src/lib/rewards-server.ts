import { Prisma } from "@prisma/client";
import { prisma } from "@backend/lib/prisma";
import {
  ORDER_REWARD_POINTS,
  countryCodeFromPhone,
  normalizeRewardPhone,
  rewardBalance,
  rewardById,
  sortTransactions,
  type RewardTx,
} from "@/lib/rewards";

export class RewardHttpError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function unavailable(error: unknown) {
  if (!(error instanceof Error)) return false;
  const code = "code" in error ? String((error as { code?: string }).code) : "";
  return code === "P2021" || code === "P1001" || code === "P1000" || code === "P1010" || /Can't reach database|does not exist/i.test(error.message);
}

async function restaurantOrThrow(slug: string) {
  const restaurant = await prisma.restaurant.findUnique({ where: { slug } });
  if (!restaurant) throw new RewardHttpError("Restaurant not found.", 404);
  return restaurant;
}

function toTx(row: {
  id: string;
  orderId: string | null;
  type: string;
  points: number;
  label: string;
  rewardKey: string | null;
  tableNumber: number | null;
  createdAt: Date;
  idempotencyKey: string | null;
}): RewardTx {
  return {
    id: row.id,
    orderId: row.orderId,
    type: row.type === "REDEEM" ? "REDEEM" : "EARN",
    points: row.points,
    label: row.label,
    rewardKey: row.rewardKey,
    tableNumber: row.tableNumber,
    createdAt: row.createdAt.toISOString(),
    idempotencyKey: row.idempotencyKey,
  };
}

async function accountSnapshot(accountId: string, phone: string, created: boolean, awardedOrderIds: string[]) {
  const rows = await prisma.rewardTransaction.findMany({
    where: { accountId },
    orderBy: { createdAt: "desc" },
  });
  const transactions = sortTransactions(rows.map(toTx));
  return {
    account: true,
    phone,
    created,
    awardedOrderIds,
    balance: rewardBalance(transactions),
    transactions,
  };
}

async function linkCustomer(restaurantId: string, phone: string, orderIds: string[]) {
  if (!orderIds.length) {
    const existing = await prisma.customer.findFirst({ where: { restaurantId, phone }, orderBy: { createdAt: "asc" } });
    if (existing) return existing;
    return prisma.customer.create({ data: { restaurantId, phone, name: "Rewards member" } });
  }
  let customer = await prisma.customer.findFirst({ where: { restaurantId, phone }, orderBy: { createdAt: "asc" } });
  if (!customer) {
    customer = await prisma.customer.create({ data: { restaurantId, phone, name: "Rewards member" } });
  }
  await prisma.order.updateMany({
    where: { id: { in: orderIds }, restaurantId, customerId: null },
    data: { customerId: customer.id },
  });
  await prisma.order.updateMany({
    where: { id: { in: orderIds }, restaurantId, customerPhone: null },
    data: { customerPhone: phone },
  });
  return customer;
}

export async function readRewardAccount(slug: string, rawPhone: string) {
  try {
    const normalized = normalizeRewardPhone(rawPhone, countryCodeFromPhone(rawPhone));
    if (!normalized.ok) throw new RewardHttpError(normalized.error, 400);
    const phone = normalized.phone;
    const restaurant = await restaurantOrThrow(slug);
    const account = await prisma.rewardAccount.findUnique({
      where: { restaurantId_phone: { restaurantId: restaurant.id, phone } },
    });
    if (!account) return { account: null, phone, balance: 0, transactions: [], created: false, awardedOrderIds: [] };
    return accountSnapshot(account.id, phone, false, []);
  } catch (error) {
    if (error instanceof RewardHttpError) throw error;
    if (unavailable(error)) throw new RewardHttpError("Rewards database is not available.", 503, "REWARDS_STORE_UNAVAILABLE");
    throw error;
  }
}

export async function saveRewardAccountOnServer(input: {
  restaurantSlug: string;
  phone: string;
  countryCode?: string | null;
  orderIds?: string[];
  tableNumber?: number | null;
}) {
  const normalized = normalizeRewardPhone(input.phone, input.countryCode || "+92");
  if (!normalized.ok) throw new RewardHttpError(normalized.error, 400);

  try {
    const restaurant = await restaurantOrThrow(input.restaurantSlug);
    const orderIds = [...new Set((input.orderIds ?? []).filter(Boolean))].slice(0, 20);
    const orders = orderIds.length
      ? await prisma.order.findMany({
          where: { id: { in: orderIds }, restaurantId: restaurant.id },
          include: { table: true },
        })
      : [];

    const saved = await prisma.$transaction(async (tx) => {
      let account = await tx.rewardAccount.findUnique({
        where: { restaurantId_phone: { restaurantId: restaurant.id, phone: normalized.phone } },
      });
      let created = false;
      if (!account) {
        try {
          account = await tx.rewardAccount.create({
            data: { restaurantId: restaurant.id, phone: normalized.phone },
          });
          created = true;
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            account = await tx.rewardAccount.findUnique({
              where: { restaurantId_phone: { restaurantId: restaurant.id, phone: normalized.phone } },
            });
          } else {
            throw error;
          }
        }
      }
      if (!account) throw new RewardHttpError("Could not open the rewards account.", 500);

      const awardedOrderIds: string[] = [];
      for (const order of orders) {
        const existing = await tx.rewardTransaction.findUnique({ where: { orderId: order.id } });
        if (existing) continue;
        try {
          await tx.rewardTransaction.create({
            data: {
              accountId: account.id,
              restaurantId: restaurant.id,
              orderId: order.id,
              type: "EARN",
              points: ORDER_REWARD_POINTS,
              label: `Order #${order.orderNumber}`,
              tableNumber: order.table.tableNumber,
              idempotencyKey: `earn:${order.id}`,
            },
          });
          awardedOrderIds.push(order.id);
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
          throw error;
        }
      }
      return { accountId: account.id, created, awardedOrderIds };
    });

    try {
      await linkCustomer(restaurant.id, normalized.phone, orders.map((order) => order.id));
    } catch (error) {
      console.error("Reward customer link failed:", error);
    }

    return accountSnapshot(saved.accountId, normalized.phone, saved.created, saved.awardedOrderIds);
  } catch (error) {
    if (error instanceof RewardHttpError) throw error;
    if (unavailable(error)) throw new RewardHttpError("Rewards database is not available.", 503, "REWARDS_STORE_UNAVAILABLE");
    throw error;
  }
}

export async function redeemRewardOnServer(input: {
  restaurantSlug: string;
  phone: string;
  rewardKey: string;
  idempotencyKey: string;
  tableNumber?: number | null;
}) {
  const normalized = normalizeRewardPhone(input.phone, countryCodeFromPhone(input.phone));
  if (!normalized.ok) throw new RewardHttpError(normalized.error, 400);
  const phone = normalized.phone;
  const reward = rewardById(input.rewardKey);
  if (!reward) throw new RewardHttpError("That reward is not available.", 400);
  if (!input.idempotencyKey || input.idempotencyKey.length < 8) {
    throw new RewardHttpError("Could not confirm this redemption.", 400);
  }

  try {
    const restaurant = await restaurantOrThrow(input.restaurantSlug);
    const result = await prisma.$transaction(
      async (tx) => {
        const account = await tx.rewardAccount.findUnique({
          where: { restaurantId_phone: { restaurantId: restaurant.id, phone } },
        });
        if (!account) throw new RewardHttpError("Join 4AM Rewards before redeeming.", 400);

        const existing = await tx.rewardTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
        if (existing) {
          if (existing.accountId !== account.id) throw new RewardHttpError("That redemption could not be repeated.", 409);
          return { accountId: account.id };
        }

        const rows = await tx.rewardTransaction.findMany({ where: { accountId: account.id } });
        const balance = rewardBalance(rows.map(toTx));
        if (balance < reward.points) {
          const short = reward.points - balance;
          throw new RewardHttpError(
            `You need ${short} more ${short === 1 ? "point" : "points"} to redeem ${reward.name}.`,
            400
          );
        }

        await tx.rewardTransaction.create({
          data: {
            accountId: account.id,
            restaurantId: restaurant.id,
            type: "REDEEM",
            points: reward.points,
            label: `Redeemed · ${reward.name}`,
            rewardKey: reward.id,
            tableNumber: input.tableNumber ?? null,
            idempotencyKey: input.idempotencyKey,
          },
        });
        return { accountId: account.id };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
    return accountSnapshot(result.accountId, phone, false, []);
  } catch (error) {
    if (error instanceof RewardHttpError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const restaurant = await restaurantOrThrow(input.restaurantSlug);
      const account = await prisma.rewardAccount.findUnique({
        where: { restaurantId_phone: { restaurantId: restaurant.id, phone } },
      });
      if (!account) throw new RewardHttpError("Join 4AM Rewards before redeeming.", 400);
      return accountSnapshot(account.id, phone, false, []);
    }
    if (unavailable(error)) throw new RewardHttpError("Rewards database is not available.", 503, "REWARDS_STORE_UNAVAILABLE");
    throw error;
  }
}
