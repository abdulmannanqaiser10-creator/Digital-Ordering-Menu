import { NextResponse } from "next/server";
import { prisma } from "@backend/lib/prisma";
import { isCustomerEditable } from "@/lib/utils";
import { PricingError, composeSpecialRequest, priceOrderRequest } from "@/lib/order-pricing";
import { customerOrderSchema, normalizeCustomerContact } from "@/lib/order-request";

type RouteContext = { params: Promise<{ orderId: string }> };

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

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { orderId } = await params;
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ order });
  } catch (error) {
    console.error("Fetch order error:", error);
    return NextResponse.json({ error: "Failed to fetch order" }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { orderId } = await params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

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

    const { restaurantSlug, tableNumber, items, specialRequest } = parsed.data;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { restaurant: true, table: true, payments: true },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (!isCustomerEditable(order.status)) {
      return NextResponse.json({ error: "This order can no longer be edited" }, { status: 400 });
    }

    if (order.restaurant.slug !== restaurantSlug) {
      return NextResponse.json({ error: "Order does not belong to this restaurant" }, { status: 400 });
    }

    const table = await prisma.table.findUnique({
      where: {
        restaurantId_tableNumber: {
          restaurantId: order.restaurantId,
          tableNumber,
        },
      },
    });

    if (!table || !table.active) {
      return NextResponse.json({ error: "Table not found or inactive" }, { status: 404 });
    }

    const menuItems = await prisma.menuItem.findMany({
      where: {
        id: { in: items.map((item) => item.menuItemId) },
        restaurantId: order.restaurantId,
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
    const pendingPayment = order.payments.find((payment) => payment.status === "PENDING");

    const updatedOrder = await prisma.$transaction(async (tx) => {
      await tx.orderItem.deleteMany({ where: { orderId: order.id } });
      await tx.orderItem.createMany({
        data: priced.lines.map((line) => ({
          orderId: order.id,
          menuItemId: line.menuItemId,
          itemName: line.itemName,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          subtotal: line.subtotal,
          selectedOptions: line.selectedOptions,
        })),
      });

      if (pendingPayment) {
        await tx.payment.update({
          where: { id: pendingPayment.id },
          data: {
            amount: priced.quote.total,
            method: contact.paymentMethod,
            status: "PENDING",
          },
        });
      } else {
        await tx.payment.create({
          data: {
            restaurantId: order.restaurantId,
            orderId: order.id,
            amount: priced.quote.total,
            method: contact.paymentMethod,
            status: "PENDING",
            note: "Selected by the customer. Payment is collected at the café.",
          },
        });
      }

      return tx.order.update({
        where: { id: order.id },
        data: {
          tableId: table.id,
          customerName: contact.name,
          customerPhone: contact.phone,
          customerEmail: contact.email,
          specialRequest: note,
          orderType: contact.orderType,
          total: priced.quote.total,
        },
        include: orderInclude,
      });
    });

    return NextResponse.json({ order: updatedOrder });
  } catch (error) {
    console.error("Update order error:", error);
    return NextResponse.json({ error: "Failed to update order" }, { status: 500 });
  }
}
