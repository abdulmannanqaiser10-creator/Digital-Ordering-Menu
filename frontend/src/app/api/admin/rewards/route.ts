import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@backend/lib/prisma";
import { requireStaff } from "@backend/lib/session";
import { isRewardType, parseEligibleItemIds } from "@/lib/rewards";

const rewardBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).optional().nullable(),
  points: z.number().int().min(1).max(1_000_000),
  type: z.enum(["FLAT_DISCOUNT", "PERCENT_DISCOUNT", "FREE_ITEM"]).optional(),
  value: z.number().min(0).max(1_000_000).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  eligibleItemIds: z.array(z.string().trim().min(1)).max(100).optional(),
  minSubtotal: z.number().min(0).max(1_000_000).optional().nullable(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

const settingsSchema = z.object({
  enabled: z.boolean().optional(),
  welcomeBonusPoints: z.number().int().min(0).max(100_000).optional(),
  pointsPerOrder: z.number().int().min(0).max(100_000).optional(),
});

function serializeReward(row: {
  id: string;
  name: string;
  description: string | null;
  points: number;
  type: string;
  value: number;
  category: string;
  imageUrl: string | null;
  eligibleItemIds: string | null;
  minSubtotal: number | null;
  active: boolean;
  sortOrder: number;
}) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    points: row.points,
    type: isRewardType(row.type) ? row.type : "FLAT_DISCOUNT",
    value: row.value,
    category: row.category,
    imageUrl: row.imageUrl,
    eligibleItemIds: parseEligibleItemIds(row.eligibleItemIds),
    minSubtotal: row.minSubtotal,
    active: row.active,
    sortOrder: row.sortOrder,
  };
}

async function ensureSettings(restaurantId: string) {
  const existing = await prisma.rewardsSettings.findUnique({ where: { restaurantId } });
  if (existing) return existing;
  return prisma.rewardsSettings.upsert({
    where: { restaurantId },
    update: {},
    create: { restaurantId, enabled: true, welcomeBonusPoints: 10, pointsPerOrder: 10 },
  });
}

export async function GET() {
  const session = await requireStaff();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const restaurantId = session.user.restaurantId;
    const [settings, rewards, menuItems] = await Promise.all([
      ensureSettings(restaurantId),
      prisma.reward.findMany({
        where: { restaurantId },
        orderBy: [{ sortOrder: "asc" }, { points: "asc" }, { createdAt: "asc" }],
      }),
      prisma.menuItem.findMany({
        where: { restaurantId, available: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, price: true },
      }),
    ]);

    return NextResponse.json({
      settings: {
        enabled: settings.enabled,
        welcomeBonusPoints: settings.welcomeBonusPoints,
        pointsPerOrder: settings.pointsPerOrder,
      },
      rewards: rewards.map(serializeReward),
      menuItems,
    });
  } catch (error) {
    console.error("Fetch admin rewards error:", error);
    return NextResponse.json({ error: "Failed to fetch rewards" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await requireStaff();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = rewardBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reward data", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const restaurantId = session.user.restaurantId;
    const data = parsed.data;
    const reward = await prisma.reward.create({
      data: {
        restaurantId,
        name: data.name,
        description: data.description ?? null,
        points: data.points,
        type: data.type ?? "FLAT_DISCOUNT",
        value: data.value ?? 0,
        category: data.category ?? "Discount",
        imageUrl: data.imageUrl ?? null,
        eligibleItemIds: data.eligibleItemIds?.length ? JSON.stringify(data.eligibleItemIds) : null,
        minSubtotal: data.minSubtotal ?? null,
        active: data.active ?? true,
        sortOrder: data.sortOrder ?? 0,
      },
    });
    return NextResponse.json({ reward: serializeReward(reward) }, { status: 201 });
  } catch (error) {
    console.error("Create reward error:", error);
    return NextResponse.json({ error: "Failed to create reward" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const session = await requireStaff();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const restaurantId = session.user.restaurantId;
    await ensureSettings(restaurantId);
    const settings = await prisma.rewardsSettings.update({
      where: { restaurantId },
      data: parsed.data,
    });
    return NextResponse.json({
      settings: {
        enabled: settings.enabled,
        welcomeBonusPoints: settings.welcomeBonusPoints,
        pointsPerOrder: settings.pointsPerOrder,
      },
    });
  } catch (error) {
    console.error("Update rewards settings error:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
