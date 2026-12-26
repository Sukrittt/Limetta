import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { User, books, users } from "@/db/schema";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type BalanceColumn =
  | "savingsBalance"
  | "investmentsBalance"
  | "miscellanousBalance"
  | "totalInvested"
  | "duePayable"
  | "dueReceivable";

/** Signs: money coming in adds to a balance, money going out subtracts. */
export type Sign = 1 | -1;
export const signOf = (entryType: "in" | "out"): Sign =>
  entryType === "in" ? 1 : -1;

export const amountSchema = z.number().positive().finite().max(1e12);
export const idSchema = z.number().int().positive();
export const descriptionSchema = z.string().trim().min(1).max(100);

export const notFound = (message = "Entry not found") =>
  new TRPCError({ code: "NOT_FOUND", message });
export const badRequest = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

/**
 * Runs a change to one user's money in a transaction that holds a lock on that
 * user's row, so two requests at once cannot overwrite each other's balance and
 * a failure half way leaves nothing behind.
 */
export function withUserLock<T>(
  userId: string,
  run: (tx: Tx, user: User) => Promise<T>
) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for("update");

    if (!user) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "User not found" });
    }

    return run(tx, user);
  });
}

/** Adds to a balance in SQL (exact decimals) and returns the new value. */
export async function adjustBalance(
  tx: Tx,
  userId: string,
  column: BalanceColumn,
  sign: Sign,
  amount: string | number
) {
  const [row] = await tx
    .update(users)
    .set({ [column]: sql`${users[column]} + ${signed(sign, amount)}::numeric` })
    .where(eq(users.id, userId))
    .returning({ balance: users[column] });

  return parseFloat(row.balance);
}

export async function adjustBookSpendings(
  tx: Tx,
  bookId: number,
  sign: Sign,
  amount: string | number
) {
  await tx
    .update(books)
    .set({
      totalSpendings: sql`${books.totalSpendings} + ${signed(
        sign,
        amount
      )}::numeric`,
    })
    .where(eq(books.id, bookId));
}

const signed = (sign: Sign, amount: string | number) =>
  sign === 1 ? String(amount) : `-${amount}`;

export const isCurrentMonth = sql`date_trunc('month', ${books.createdAt}) = date_trunc('month', CURRENT_DATE)`;

/** This month's book, created on the first expense of the month. */
export async function getOrCreateCurrentBook(tx: Tx, user: User) {
  const [existing] = await tx
    .select()
    .from(books)
    .where(and(eq(books.userId, user.id), isCurrentMonth));

  if (existing) return existing;

  const [created] = await tx
    .insert(books)
    .values({
      userId: user.id,
      monthIncome: user.monthlyIncome ?? "0",
      needsPercentage: user.needsPercentage,
      wantsPercentage: user.wantsPercentage,
      investmentsPercentage: user.investmentsPercentage,
    })
    .returning();

  return created;
}
