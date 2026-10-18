import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const tables: { tablename: string }[] = await prisma.$queryRawUnsafe(
    `SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`
  );
  console.log("TABLES:", tables.map((t) => t.tablename).join(", "));
  for (const t of tables) {
    const r: { n: bigint }[] = await prisma.$queryRawUnsafe(
      `SELECT count(*)::bigint AS n FROM "${t.tablename}"`
    );
    console.log(`${t.tablename}: ${r[0].n}`);
  }
  const rest: unknown[] = await prisma.$queryRawUnsafe(
    `SELECT id, name, slug, "reportsPinHash" IS NOT NULL AS haspin FROM "Restaurant"`
  );
  console.log("RESTAURANTS:", JSON.stringify(rest, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 2));
  const users: unknown[] = await prisma.$queryRawUnsafe(
    `SELECT email, role, "restaurantId" FROM "User"`
  );
  console.log("USERS:", JSON.stringify(users));
  const rewards: unknown[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "LoyaltyReward" LIMIT 20`
  );
  console.log("LOYALTY_REWARDS:", JSON.stringify(rewards, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 2));
  const prog: unknown[] = await prisma.$queryRawUnsafe(`SELECT * FROM "LoyaltyProgram"`);
  console.log("LOYALTY_PROGRAM:", JSON.stringify(prog, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
