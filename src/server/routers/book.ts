import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { isCurrentMonth } from "@/server/ledger";
import { createTRPCRouter, privateProcedure } from "@/server/trpc";
import { Books, Needs, Wants, books, needs, wants } from "@/db/schema";

// Needs and wants are read separately: joining both to a book returns
// needs x wants rows.
async function withEntries(userBooks: Books[]) {
  if (userBooks.length === 0) return [];

  const ids = userBooks.map((book) => book.id);
  const [allNeeds, allWants] = await Promise.all([
    db.select().from(needs).where(inArray(needs.bookId, ids)),
    db.select().from(wants).where(inArray(wants.bookId, ids)),
  ]);

  return userBooks.map((book) => ({
    books: [book],
    needs: allNeeds.filter((need) => need.bookId === book.id),
    wants: allWants.filter((want) => want.bookId === book.id),
  }));
}

export const bookRouter = createTRPCRouter({
  getUserBooks: privateProcedure.query(async ({ ctx }) =>
    withEntries(
      await db
        .select()
        .from(books)
        .where(
          and(
            eq(books.userId, ctx.userId),
            sql`${books.createdAt} >= NOW() - INTERVAL '12 months'`
          )
        )
        .orderBy(asc(books.createdAt))
    )
  ),
  getCurrentMonthBooks: privateProcedure.query(async ({ ctx }) => {
    const [current] = await withEntries(
      await db
        .select()
        .from(books)
        .where(and(eq(books.userId, ctx.userId), isCurrentMonth))
        .limit(1)
    );
    const empty: { books: Books[]; needs: Needs[]; wants: Wants[] } = {
      books: [],
      needs: [],
      wants: [],
    };

    return current ?? empty;
  }),
});
