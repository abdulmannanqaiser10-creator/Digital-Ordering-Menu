import { prisma } from "./prisma";

/** Generate next order number for a restaurant, e.g. BH-0001 */
export async function generateOrderNumber(restaurantId: string, slug: string): Promise<string> {
  const prefix = slug
    .split("-")
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 3) || "ORD";

  // Use max existing suffix for this prefix — count()+1 collides when numbers
  // were skipped, deleted, or created concurrently / by another app (CRM).
  const existing = await prisma.order.findMany({
    where: {
      restaurantId,
      orderNumber: { startsWith: `${prefix}-` },
    },
    select: { orderNumber: true },
  });

  let max = 0;
  for (const row of existing) {
    const match = row.orderNumber.match(/-(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }

  return `${prefix}-${String(max + 1).padStart(4, "0")}`;
}
