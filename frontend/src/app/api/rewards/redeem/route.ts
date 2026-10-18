import { NextResponse } from "next/server";
import { z } from "zod";
import { RewardHttpError, redeemRewardOnServer } from "@/lib/rewards-server";

const redeemSchema = z.object({
  restaurantSlug: z.string().min(1),
  phone: z.string().trim().min(1).max(30),
  rewardKey: z.enum(["free-drink", "ten-off", "free-dessert"]),
  idempotencyKey: z.string().trim().min(8).max(80),
  tableNumber: z.number().int().positive().nullable().optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = redeemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "That reward could not be redeemed." }, { status: 400 });
  }
  try {
    return NextResponse.json(await redeemRewardOnServer(parsed.data));
  } catch (error) {
    if (error instanceof RewardHttpError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("Reward redeem error:", error);
    return NextResponse.json({ error: "Could not redeem that reward." }, { status: 500 });
  }
}
