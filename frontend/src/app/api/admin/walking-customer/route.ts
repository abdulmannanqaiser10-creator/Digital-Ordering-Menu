import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@backend/lib/session";
import { generateOrderNumber } from "@backend/lib/orders";
import { prisma } from "@backend/lib/prisma";
import { PricingError, priceOrderRequest } from "@/lib/order-pricing";

const orderItemSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().positive().max(99),
  variant: z.string().trim().max(80).optional().nullable(),
  addOns: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  specialInstructions: z.string().trim().max(240).optional().nullable(),
});

const createOrderSchema = z.object({
  tableNumber: z.number().int().positive(),
  customerName: z.string().trim().max(100).optional(),
  paymentMethod: z.enum(["PAY_AT_COUNTER", "CASH", "CARD", "DIGITAL"]),
  items: z.array(orderItemSchema).min(1).max(40),
});

export async function GET() {
  const session = await requireStaff();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const [tables, categories] = await Promise.all([
      prisma.table.findMany({
        where: { restaurantId: session.user.restaurantId, active: true },
        select: { id: true, tableNumber: true },
        orderBy: { tableNumber: "asc" },
      }),
      prisma.menuCategory.findMany({
        where: { restaurantId: session.user.restaurantId },
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          items: {
            where: { available: true },
            orderBy: { name: "asc" },
            select: { id: true, name: true, price: true, options: true },
          },
        },
      }),
    ]);
    return NextResponse.json({ tables, categories });
  } catch (error) {
    console.error("Fetch walking customer data error:", error);
    return NextResponse.json({ error: "Failed to load menu and tables" }, { status: 500 });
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

  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid order data", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const restaurantId = session.user.restaurantId;
    const [restaurant, table, menuItems] = await Promise.all([
      prisma.restaurant.findUnique({ where: { id: restaurantId } }),
      prisma.table.findFirst({
        where: {
          restaurantId,
          tableNumber: parsed.data.tableNumber,
          active: true,
        },
      }),
      prisma.menuItem.findMany({
        where: {
          restaurantId,
          available: true,
          id: { in: parsed.data.items.map((item) => item.menuItemId) },
        },
      }),
    ]);
    if (!restaurant) return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    if (!table) return NextResponse.json({ error: "Select an active table" }, { status: 400 });

    let priced;
    try {
      priced = priceOrderRequest(menuItems, parsed.data.items);
    } catch (error) {
      if (error instanceof PricingError) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      throw error;
    }

    let order = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        order = await prisma.order.create({
          data: {
            restaurantId,
            tableId: table.id,
            orderNumber: await generateOrderNumber(restaurantId, restaurant.slug),
            customerName: parsed.data.customerName?.trim() || "Walking Customer",
            orderType: "DINE_IN",
            status: "NEW",
            total: priced.quote.total,
            items: {
              create: priced.lines.map((item) => ({
                menuItemId: item.menuItemId,
                itemName: item.itemName,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                subtotal: item.subtotal,
                selectedOptions: item.selectedOptions,
              })),
            },
            payments: {
              create: {
                restaurantId,
                amount: priced.quote.total,
                method: parsed.data.paymentMethod,
                status: "PENDING",
                note: "Walking customer order. Payment is collected at the café.",
              },
            },
          },
          select: { id: true, orderNumber: true, total: true, status: true },
        });
        break;
      } catch (error) {
        const uniqueConflict =
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          (error as { code?: string }).code === "P2002";
        if (!uniqueConflict || attempt === 4) throw error;
      }
    }
    if (!order) return NextResponse.json({ error: "Failed to place order" }, { status: 500 });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error("Create walking customer order error:", error);
    return NextResponse.json({ error: "Failed to place walking customer order" }, { status: 500 });
  }
}
