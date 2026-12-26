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
import { investments } from "@/db/schema";
import { INFINITE_SCROLLING_PAGINATION_RESULTS } from "@/config";
import { createTRPCRouter, privateProcedure } from "@/server/trpc";

async function getOwnEntry(tx: Tx, userId: string, id: number) {
  const [entry] = await tx
    .select()
    .from(investments)
    .where(and(eq(investments.id, id), eq(investments.userId, userId)));

  if (!entry) throw notFound();
  if (entry.transferingTo || entry.transferingFrom) {
    throw badRequest("Transfers cannot be changed from here.");
  }

  // Money put into an investment also counts towards "Total Invested". Booked
  // profits, losses and returned capital only change the account balance.
  const countsAsInvested = !entry.tradeBooks && entry.entryType === "out";

  return { entry, countsAsInvested };
}

export const investmentRouter = createTRPCRouter({
  getInvestmentEntries: privateProcedure.query(({ ctx }) =>
    db
      .select()
      .from(investments)
      .where(eq(investments.userId, ctx.userId))
      .limit(INFINITE_SCROLLING_PAGINATION_RESULTS)
      .orderBy(desc(investments.createdAt), desc(investments.id))
  ),
  addInvestmentEntry: privateProcedure
    .input(
      z.object({
        amount: amountSchema,
        description: descriptionSchema,
        entryType: z.enum(["in", "out"]),
        tradeBooking: z.boolean().optional().default(false),
        investedAmount: z.number().min(0).max(1e12).optional().default(0),
        entryDate: z.date(),
      })
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const { userId } = ctx;
        const base = {
          userId,
          entryName: input.description,
          createdAt: input.entryDate,
        };

        if (!input.tradeBooking) {
          const left = await adjustBalance(
            tx,
            userId,
            "investmentsBalance",
            -1,
            input.amount
          );
          if (left < 0) throw badRequest("Amount is greater than balance");

          await adjustBalance(tx, userId, "totalInvested", 1, input.amount);
          await tx.insert(investments).values({
            ...base,
            amount: input.amount.toString(),
            entryType: "out",
          });
          return;
        }

        // Booking a trade returns the invested capital, then adds the profit or
        // takes off the loss.
        if (input.investedAmount > 0) {
          await adjustBalance(
            tx,
            userId,
            "investmentsBalance",
            1,
            input.investedAmount
          );
          await tx.insert(investments).values({
            ...base,
            amount: input.investedAmount.toString(),
            entryType: "in",
          });
        }

        await adjustBalance(
          tx,
          userId,
          "investmentsBalance",
          signOf(input.entryType),
          input.amount
        );
        await tx.insert(investments).values({
          ...base,
          amount: input.amount.toString(),
          entryType: input.entryType,
          tradeBooks: true,
        });
      })
    ),
  editInvestmentEntry: privateProcedure
    .input(
      z.object({
        investId: idSchema,
        amount: amountSchema,
        description: descriptionSchema,
        entryType: z.enum(["in", "out"]),
        entryDate: z.date(),
      })
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const { userId } = ctx;
        const { entry, countsAsInvested } = await getOwnEntry(
          tx,
          userId,
          input.investId
        );
        // Only a booked trade can switch between profit and loss.
        const entryType = entry.tradeBooks ? input.entryType : entry.entryType;

        await adjustBalance(
          tx,
          userId,
          "investmentsBalance",
          entry.entryType === "in" ? -1 : 1,
          entry.amount
        );
        const left = await adjustBalance(
          tx,
          userId,
          "investmentsBalance",
          signOf(entryType),
          input.amount
        );

        if (countsAsInvested) {
          if (left < 0) throw badRequest("Amount is greater than balance");

          await adjustBalance(tx, userId, "totalInvested", -1, entry.amount);
          await adjustBalance(tx, userId, "totalInvested", 1, input.amount);
        }

        await tx
          .update(investments)
          .set({
            amount: input.amount.toString(),
            entryName: input.description,
            entryType,
            createdAt: input.entryDate,
          })
          .where(eq(investments.id, entry.id));
      })
    ),
  deleteInvestmentEntry: privateProcedure
    .input(z.object({ investId: idSchema }))
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const { userId } = ctx;
        const { entry, countsAsInvested } = await getOwnEntry(
          tx,
          userId,
          input.investId
        );

        await adjustBalance(
          tx,
          userId,
          "investmentsBalance",
          entry.entryType === "in" ? -1 : 1,
          entry.amount
        );
        if (countsAsInvested) {
          await adjustBalance(tx, userId, "totalInvested", -1, entry.amount);
        }
        await tx.delete(investments).where(eq(investments.id, entry.id));
      })
    ),
});
