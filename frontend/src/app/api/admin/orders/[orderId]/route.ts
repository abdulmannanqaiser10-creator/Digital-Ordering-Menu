import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@backend/lib/prisma";
import { requireStaff } from "@backend/lib/session";

type RouteContext = { params: Promise<{ orderId: string }> };

const updateSchema = z.object({ reported: z.boolean() });

export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await requireStaff();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid order status" }, { status: 400 });
  }

  try {
    const { orderId } = await params;
    const updated = await prisma.order.updateMany({
      where: { id: orderId, restaurantId: session.user.restaurantId },
      data: { reportedAt: parsed.data.reported ? new Date() : null },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, reportedAt: true },
    });
    return NextResponse.json({ order });
  } catch (error) {
    console.error("Update admin order report status error:", error);
    return NextResponse.json({ error: "Failed to update order status" }, { status: 500 });
  }
}
