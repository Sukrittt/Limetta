import { z } from "zod";

import {
  adjustBalance,
  amountSchema,
  badRequest,
  withUserLock,
} from "@/server/ledger";
import { createTRPCRouter, privateProcedure } from "@/server/trpc";
import { investments, miscellaneous, savings } from "@/db/schema";

const accountSchema = z.enum(["investments", "savings", "miscellaneous"]);

const accounts = {
  investments: { table: investments, balance: "investmentsBalance" },
  savings: { table: savings, balance: "savingsBalance" },
  miscellaneous: { table: miscellaneous, balance: "miscellanousBalance" },
} as const;

export const TransferRouter = createTRPCRouter({
  transferAmount: privateProcedure
    .input(
      z.object({ amount: amountSchema, from: accountSchema, to: accountSchema })
    )
    .mutation(async ({ ctx, input }) => {
      if (input.from === input.to) {
        throw badRequest("Cannot transfer to the same account");
      }

      await withUserLock(ctx.userId, async (tx) => {
        const from = accounts[input.from];
        const to = accounts[input.to];
        const amount = input.amount.toString();

        const left = await adjustBalance(
          tx,
          ctx.userId,
          from.balance,
          -1,
          amount
        );
        if (left < 0) throw badRequest("Insufficient funds");
        await adjustBalance(tx, ctx.userId, to.balance, 1, amount);

        // `from !== to` is checked above, which the column types cannot see.
        await tx.insert(from.table).values({
          amount,
          entryType: "out",
          transferingTo: input.to as never,
          userId: ctx.userId,
          entryName: `Transfer to ${input.to}`,
        });
        await tx.insert(to.table).values({
          amount,
          entryType: "in",
          transferingFrom: input.from as never,
          userId: ctx.userId,
          entryName: `Transfer from ${input.from}`,
        });
      });
    }),
});
