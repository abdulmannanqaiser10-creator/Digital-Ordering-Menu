import { NextResponse } from "next/server";
import { prisma } from "@backend/lib/prisma";
import { generateOrderNumber } from "@backend/lib/orders";
import { PricingError, composeSpecialRequest, priceOrderRequest } from "@/lib/order-pricing";
import { customerOrderSchema, normalizeCustomerContact } from "@/lib/order-request";

const orderInclude = {
  items: {
    include: {
      menuItem: { select: { imageUrl: true } },
    },
  },
  table: true,
  payments: { orderBy: { createdAt: "desc" as const }, take: 1 },
  restaurant: { select: { name: true, slug: true } },
};

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const parsed = customerOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid order data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const contact = normalizeCustomerContact(parsed.data);
    if ("error" in contact) {
      return NextResponse.json({ error: contact.error }, { status: 400 });
    }

    const { restaurantSlug, tableNumber, sessionId, items, specialRequest } = parsed.data;

    const restaurant = await prisma.restaurant.findUnique({
      where: { slug: restaurantSlug },
    });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const table = await prisma.table.findUnique({
      where: {
        restaurantId_tableNumber: {
          restaurantId: restaurant.id,
          tableNumber,
        },
      },
    });
    if (!table || !table.active) {
      return NextResponse.json({ error: "Table not found or inactive" }, { status: 404 });
    }

    if (sessionId) {
      const existing = await prisma.order.findFirst({
        where: {
          restaurantId: restaurant.id,
          tableId: table.id,
          sessionId,
        },
        include: orderInclude,
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        return NextResponse.json({ order: existing, idempotent: true });
      }
    }

    const menuItems = await prisma.menuItem.findMany({
      where: {
        id: { in: items.map((item) => item.menuItemId) },
        restaurantId: restaurant.id,
        available: true,
      },
    });

    let priced;
    try {
      priced = priceOrderRequest(menuItems, items);
    } catch (error) {
      if (error instanceof PricingError) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      throw error;
    }

    const note = composeSpecialRequest(specialRequest, priced.lines);
    let order: Awaited<ReturnType<typeof prisma.order.create>> | null = null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const orderNumber = await generateOrderNumber(restaurant.id, restaurant.slug);
      try {
        order = await prisma.order.create({
          data: {
            restaurantId: restaurant.id,
            tableId: table.id,
            orderNumber,
            customerName: contact.name,
            customerPhone: contact.phone,
            customerEmail: contact.email,
            specialRequest: note,
            orderType: contact.orderType,
            sessionId: sessionId || null,
            status: "NEW",
            total: priced.quote.total,
            items: {
              create: priced.lines.map((line) => ({
                menuItemId: line.menuItemId,
                itemName: line.itemName,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                subtotal: line.subtotal,
                selectedOptions: line.selectedOptions,
              })),
            },
            payments: {
              create: {
                restaurantId: restaurant.id,
                amount: priced.quote.total,
                method: contact.paymentMethod,
                status: "PENDING",
                note: "Selected by the customer. Payment is collected at the café.",
              },
            },
          },
          include: orderInclude,
        });
        break;
      } catch (error) {
        const isUnique =
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          (error as { code?: string }).code === "P2002";
        if (sessionId) {
          const existing = await prisma.order.findFirst({
            where: { restaurantId: restaurant.id, tableId: table.id, sessionId },
            include: orderInclude,
          });
          if (existing) {
            return NextResponse.json({ order: existing, idempotent: true });
          }
        }
        if (!isUnique || attempt === 4) throw error;
      }
    }

    if (!order) {
      return NextResponse.json({ error: "Failed to place order" }, { status: 500 });
    }

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error("Place order error:", error);
    return NextResponse.json({ error: "Failed to place order" }, { status: 500 });
  }
}
