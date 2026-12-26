import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { env } from "@/env.mjs";
import { books, savings } from "@/db/schema";
import { adjustBalance, withUserLock } from "@/server/ledger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Runs on the 2nd of each month (see vercel.json) and moves what was left of
// last month's income to each user's savings. Safe to run more than once.
export async function GET(req: Request) {
  if (
    !env.CRON_SECRET ||
    req.headers.get("authorization") !== `Bearer ${env.CRON_SECRET}`
  ) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const previousMonthBooks = await db
      .select()
      .from(books)
      .where(
        sql`date_trunc('month', ${books.createdAt}) = date_trunc('month', CURRENT_DATE - INTERVAL '1 month')`
      );

    let failed = 0;

    for (const book of previousMonthBooks) {
      try {
        await closeBook(book);
      } catch (error) {
        // One bad account must not stop the others.
        failed++;
        console.error(`Could not close book ${book.id}`, error);
      }
    }

    return Response.json(
      { books: previousMonthBooks.length, failed },
      { status: failed ? 500 : 200 }
    );
  } catch (error) {
    console.error("Monthly savings failed", error);
    return new Response("Something went wrong", { status: 500 });
  }
}

function closeBook(book: typeof books.$inferSelect) {
  const month = book.createdAt.toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const entryName = `Monthly savings for ${month}`;

  return withUserLock(book.userId, async (tx) => {
    const [existing] = await tx
      .select({ id: savings.id })
      .from(savings)
      .where(
        and(eq(savings.userId, book.userId), eq(savings.entryName, entryName))
      );

    if (existing) return;

    const [{ amount }] = await tx
      .select({
        amount: sql<string>`GREATEST(${books.monthIncome} - ${books.totalSpendings}, 0)`,
      })
      .from(books)
      .where(eq(books.id, book.id));

    await adjustBalance(tx, book.userId, "savingsBalance", 1, amount);
    await tx
      .insert(savings)
      .values({ amount, userId: book.userId, entryName, entryType: "in" });
  });
}
