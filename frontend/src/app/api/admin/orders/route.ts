import { NextResponse } from "next/server";
import { prisma } from "@backend/lib/prisma";
import { requireStaff } from "@backend/lib/session";

export async function GET() {
  const session = await requireStaff();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const orders = await prisma.order.findMany({
      where: { restaurantId: session.user.restaurantId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        orderNumber: true,
        customerName: true,
        orderType: true,
        status: true,
        reportedAt: true,
        total: true,
        createdAt: true,
        table: { select: { tableNumber: true } },
        items: {
          select: {
            id: true,
            itemName: true,
            quantity: true,
            subtotal: true,
          },
        },
      },
    });

    return NextResponse.json({ orders });
  } catch (error) {
    console.error("Fetch admin orders error:", error);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}
