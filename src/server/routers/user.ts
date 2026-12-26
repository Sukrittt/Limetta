import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

import { db } from "@/db";
import { books, users } from "@/db/schema";
import { amountSchema, isCurrentMonth, withUserLock } from "@/server/ledger";
import { createTRPCRouter, privateProcedure } from "@/server/trpc";

const percentageSchema = z.number().min(0).max(100);

export const userRouter = createTRPCRouter({
  getCurrentUser: privateProcedure.query(async ({ ctx }) => {
    const [currentUser] = await db
      .select()
      .from(users)
      .limit(1)
      .where(eq(users.id, ctx.userId));

    // A valid cookie can outlive the account it was issued for.
    if (!currentUser) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "User not found" });
    }

    return currentUser;
  }),
  updateMonthlyIncome: privateProcedure
    .input(
      z
        .object({
          monthlyIncome: amountSchema,
          needsPercentage: percentageSchema,
          wantsPercentage: percentageSchema,
          investmentsPercentage: percentageSchema,
          currency: z.enum(["₹", "$", "€", "£"]),
        })
        .refine(
          (v) =>
            Math.abs(
              v.needsPercentage +
                v.wantsPercentage +
                v.investmentsPercentage -
                100
            ) < 1e-6,
          "Ratio must add up to 100%."
        )
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const ratios = {
          needsPercentage: input.needsPercentage.toString(),
          wantsPercentage: input.wantsPercentage.toString(),
          investmentsPercentage: input.investmentsPercentage.toString(),
        };

        await tx
          .update(books)
          .set({ ...ratios, monthIncome: input.monthlyIncome.toString() })
          .where(and(eq(books.userId, ctx.userId), isCurrentMonth));
        await tx
          .update(users)
          .set({
            ...ratios,
            monthlyIncome: input.monthlyIncome.toString(),
            currency: input.currency,
          })
          .where(eq(users.id, ctx.userId));
      })
    ),
});
