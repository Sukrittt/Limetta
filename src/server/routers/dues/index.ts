import { z } from "zod";
import { asc, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { dues } from "@/db/schema";
import {
  adjustBalance,
  amountSchema,
  badRequest,
  descriptionSchema,
  idSchema,
  withUserLock,
} from "@/server/ledger";
import {
  editSettledDue,
  getOwnDue,
  settleDue,
  totalColumn,
  unsettleDue,
} from "./settle";
import { INFINITE_SCROLLING_PAGINATION_RESULTS } from "@/config";
import { createTRPCRouter, privateProcedure } from "@/server/trpc";

const dueSchema = z.object({
  amount: amountSchema,
  description: descriptionSchema,
  dueDate: z.date(),
  dueType: z.enum(["payable", "receivable"]),
});

export const dueRouter = createTRPCRouter({
  getDueEntries: privateProcedure.query(({ ctx }) =>
    db
      .select()
      .from(dues)
      .where(eq(dues.userId, ctx.userId))
      .limit(INFINITE_SCROLLING_PAGINATION_RESULTS)
      .orderBy(desc(dues.dueStatus), asc(dues.dueDate), asc(dues.id))
  ),
  addDueEntry: privateProcedure.input(dueSchema).mutation(({ ctx, input }) =>
    withUserLock(ctx.userId, async (tx) => {
      await adjustBalance(
        tx,
        ctx.userId,
        totalColumn(input.dueType),
        1,
        input.amount
      );
      await tx.insert(dues).values({
        userId: ctx.userId,
        amount: input.amount.toString(),
        entryName: input.description,
        dueDate: input.dueDate,
        dueType: input.dueType,
      });
    })
  ),
  editDueEntry: privateProcedure
    .input(dueSchema.extend({ dueId: idSchema }))
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const due = await getOwnDue(tx, ctx.userId, input.dueId);
        const next = {
          amount: input.amount.toString(),
          entryName: input.description,
          dueType: input.dueType,
        };

        if (due.dueStatus === "paid") {
          await editSettledDue(tx, due, next);
        } else {
          const before = totalColumn(due.dueType);
          const after = totalColumn(next.dueType);
          await adjustBalance(tx, ctx.userId, before, -1, due.amount);
          await adjustBalance(tx, ctx.userId, after, 1, next.amount);
        }

        await tx
          .update(dues)
          .set({ ...next, dueDate: input.dueDate })
          .where(eq(dues.id, due.id));
      })
    ),
  deleteDueEntry: privateProcedure
    .input(z.object({ dueId: idSchema }))
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx) => {
        const due = await getOwnDue(tx, ctx.userId, input.dueId);

        if (due.dueStatus === "paid") {
          await unsettleDue(tx, due);
        } else {
          const total = totalColumn(due.dueType);
          await adjustBalance(tx, ctx.userId, total, -1, due.amount);
        }

        await tx.delete(dues).where(eq(dues.id, due.id));
      })
    ),
  dueMarkAsPaid: privateProcedure
    .input(
      z.object({
        dueId: idSchema,
        updatedDueStatus: z.enum(["paid", "pending"]),
        accountTransferType: z
          .enum(["want", "need", "savings", "miscellaneous"])
          .nullable(),
      })
    )
    .mutation(({ ctx, input }) =>
      withUserLock(ctx.userId, async (tx, user) => {
        const due = await getOwnDue(tx, ctx.userId, input.dueId);
        const total = totalColumn(due.dueType);

        // Also stops a double click from paying twice.
        if (due.dueStatus === input.updatedDueStatus) {
          throw badRequest(`Due is already ${due.dueStatus}.`);
        }

        let transferAccountId: number | null = null;
        const transferAccountType =
          input.updatedDueStatus === "paid" ? input.accountTransferType : null;

        if (input.updatedDueStatus === "paid") {
          if (!transferAccountType) throw badRequest("Choose an account.");

          transferAccountId = await settleDue(
            tx,
            user,
            due,
            transferAccountType
          );
          await adjustBalance(tx, ctx.userId, total, -1, due.amount);
        } else {
          await unsettleDue(tx, due);
          await adjustBalance(tx, ctx.userId, total, 1, due.amount);
        }

        await tx
          .update(dues)
          .set({
            dueStatus: input.updatedDueStatus,
            transferAccountType,
            transferAccountId,
          })
          .where(eq(dues.id, due.id));
      })
    ),
});
