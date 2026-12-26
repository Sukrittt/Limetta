import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { needs, wants } from "@/db/schema";
import {
  Tx,
  adjustBookSpendings,
  amountSchema,
  badRequest,
  descriptionSchema,
  getOrCreateCurrentBook,
  idSchema,
  notFound,
  withUserLock,
} from "@/server/ledger";
import { createTRPCRouter, privateProcedure } from "@/server/trpc";

const expenseTypeSchema = z.enum(["need", "want"]);
const tableFor = (type: z.infer<typeof expenseTypeSchema>) =>
  type === "need" ? needs : wants;

async function getOwnEntry(
  tx: Tx,
  userId: string,
  type: z.infer<typeof expenseTypeSchema>,
  id: number
) {
  const table = tableFor(type);
  const [entry] = await tx
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.userId, userId)));

  if (!entry) throw notFound();
  if (entry.dueType) throw badRequest("Change this entry from the dues page.");

  return entry;
}

export const entryRouter = createTRPCRouter({
  addEntry: privateProcedure
    .input(
      z.object({
        expenseType: expenseTypeSchema,
        amount: amountSchema,
        description: descriptionSchema,
        entryDate: z.date(),
      })
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx, user) => {
        const book = await getOrCreateCurrentBook(tx, user);

        await adjustBookSpendings(tx, book.id, 1, input.amount);
        await tx.insert(tableFor(input.expenseType)).values({
          amount: input.amount.toString(),
          description: input.description,
          bookId: book.id,
          userId: ctx.userId,
          createdAt: input.entryDate,
        });
      })
    ),
  deleteEntry: privateProcedure
    .input(z.object({ expenseId: idSchema, expenseType: expenseTypeSchema }))
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const entry = await getOwnEntry(
          tx,
          ctx.userId,
          input.expenseType,
          input.expenseId
        );
        const table = tableFor(input.expenseType);

        await adjustBookSpendings(tx, entry.bookId, -1, entry.amount);
        await tx.delete(table).where(eq(table.id, entry.id));
      })
    ),
  editEntry: privateProcedure
    .input(
      z.object({
        expenseId: idSchema,
        initialExpenseType: expenseTypeSchema,
        expenseType: expenseTypeSchema,
        amount: amountSchema,
        description: descriptionSchema,
        entryDate: z.date(),
      })
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const entry = await getOwnEntry(
          tx,
          ctx.userId,
          input.initialExpenseType,
          input.expenseId
        );
        const from = tableFor(input.initialExpenseType);
        const values = {
          amount: input.amount.toString(),
          description: input.description,
          createdAt: input.entryDate,
        };

        await adjustBookSpendings(tx, entry.bookId, -1, entry.amount);
        await adjustBookSpendings(tx, entry.bookId, 1, input.amount);

        if (input.expenseType === input.initialExpenseType) {
          await tx.update(from).set(values).where(eq(from.id, entry.id));
        } else {
          await tx.delete(from).where(eq(from.id, entry.id));
          await tx
            .insert(tableFor(input.expenseType))
            .values({ ...values, bookId: entry.bookId, userId: ctx.userId });
        }
      })
    ),
});
