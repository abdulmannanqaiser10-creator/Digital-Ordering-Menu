import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@backend/lib/prisma";
import { requireStaff } from "@backend/lib/session";
import { isRewardType, parseEligibleItemIds } from "@/lib/rewards";

type RouteContext = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  points: z.number().int().min(1).max(1_000_000).optional(),
  type: z.enum(["FLAT_DISCOUNT", "PERCENT_DISCOUNT", "FREE_ITEM"]).optional(),
  value: z.number().min(0).max(1_000_000).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  eligibleItemIds: z.array(z.string().trim().min(1)).max(100).optional(),
  minSubtotal: z.number().min(0).max(1_000_000).optional().nullable(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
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

export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await requireStaff();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reward data", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const existing = await prisma.reward.findFirst({
      where: { id, restaurantId: session.user.restaurantId },
      select: { id: true },
    });
    if (!existing) return NextResponse.json({ error: "Reward not found" }, { status: 404 });

    const data = parsed.data;
    const reward = await prisma.reward.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.points !== undefined ? { points: data.points } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.value !== undefined ? { value: data.value } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl } : {}),
        ...(data.eligibleItemIds !== undefined
          ? { eligibleItemIds: data.eligibleItemIds.length ? JSON.stringify(data.eligibleItemIds) : null }
          : {}),
        ...(data.minSubtotal !== undefined ? { minSubtotal: data.minSubtotal } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });
    return NextResponse.json({ reward: serializeReward(reward) });
  } catch (error) {
    console.error("Update reward error:", error);
    return NextResponse.json({ error: "Failed to update reward" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await requireStaff();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const existing = await prisma.reward.findFirst({
      where: { id, restaurantId: session.user.restaurantId },
      select: { id: true },
    });
    if (!existing) return NextResponse.json({ error: "Reward not found" }, { status: 404 });

    // rewardId on past transactions is SetNull; history rows keep rewardKey.
    await prisma.reward.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete reward error:", error);
    return NextResponse.json({ error: "Failed to delete reward" }, { status: 500 });
  }
}
