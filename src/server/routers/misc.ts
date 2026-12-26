import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  Tx,
  adjustBalance,
  amountSchema,
  badRequest,
  descriptionSchema,
  idSchema,
  notFound,
  signOf,
  withUserLock,
} from "@/server/ledger";
import { miscellaneous } from "@/db/schema";
import { INFINITE_SCROLLING_PAGINATION_RESULTS } from "@/config";
import { createTRPCRouter, privateProcedure } from "@/server/trpc";

async function getOwnEntry(tx: Tx, userId: string, id: number) {
  const [entry] = await tx
    .select()
    .from(miscellaneous)
    .where(and(eq(miscellaneous.id, id), eq(miscellaneous.userId, userId)));

  if (!entry) throw notFound();
  if (entry.dueType || entry.transferingTo || entry.transferingFrom) {
    throw badRequest("Dues and transfers cannot be changed from here.");
  }

  return entry;
}

export const miscRouter = createTRPCRouter({
  getMiscTransactions: privateProcedure.query(({ ctx }) =>
    db
      .select()
      .from(miscellaneous)
      .where(eq(miscellaneous.userId, ctx.userId))
      .limit(INFINITE_SCROLLING_PAGINATION_RESULTS)
      .orderBy(desc(miscellaneous.createdAt), desc(miscellaneous.id))
  ),
  addMiscEntry: privateProcedure
    .input(
      z.object({
        amount: amountSchema,
        description: descriptionSchema,
        entryType: z.enum(["in", "out"]),
        entryDate: z.date(),
      })
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        await adjustBalance(
          tx,
          ctx.userId,
          "miscellanousBalance",
          signOf(input.entryType),
          input.amount
        );
        await tx.insert(miscellaneous).values({
          userId: ctx.userId,
          amount: input.amount.toString(),
          entryName: input.description,
          entryType: input.entryType,
          createdAt: input.entryDate,
        });
      })
    ),
  editMiscEntry: privateProcedure
    .input(
      z.object({
        miscId: idSchema,
        amount: amountSchema,
        description: descriptionSchema,
        entryType: z.enum(["in", "out"]),
        entryDate: z.date(),
      })
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const entry = await getOwnEntry(tx, ctx.userId, input.miscId);
        const undo = signOf(entry.entryType) === 1 ? -1 : 1;

        await adjustBalance(
          tx,
          ctx.userId,
          "miscellanousBalance",
          undo,
          entry.amount
        );
        await adjustBalance(
          tx,
          ctx.userId,
          "miscellanousBalance",
          signOf(input.entryType),
          input.amount
        );
        await tx
          .update(miscellaneous)
          .set({
            amount: input.amount.toString(),
            entryName: input.description,
            entryType: input.entryType,
            createdAt: input.entryDate,
          })
          .where(eq(miscellaneous.id, entry.id));
      })
    ),
  deleteMiscEntry: privateProcedure
    .input(z.object({ miscId: idSchema }))
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const entry = await getOwnEntry(tx, ctx.userId, input.miscId);

        await adjustBalance(
          tx,
          ctx.userId,
          "miscellanousBalance",
          entry.entryType === "in" ? -1 : 1,
          entry.amount
        );
        await tx.delete(miscellaneous).where(eq(miscellaneous.id, entry.id));
      })
    ),
});
