import { and, eq } from "drizzle-orm";

import {
  Dues,
  User,
  dues,
  miscellaneous,
  needs,
  savings,
  wants,
} from "@/db/schema";
import {
  Tx,
  adjustBalance,
  adjustBookSpendings,
  badRequest,
  getOrCreateCurrentBook,
  notFound,
} from "@/server/ledger";

export type SettleAccount = NonNullable<Dues["transferAccountType"]>;
type DueValues = Pick<Dues, "amount" | "entryName" | "dueType">;

export const totalColumn = (dueType: Dues["dueType"]) =>
  dueType === "payable" ? "duePayable" : "dueReceivable";

const isExpense = (account: SettleAccount): account is "need" | "want" =>
  account === "need" || account === "want";
const expenseTable = (account: "need" | "want") =>
  account === "need" ? needs : wants;
const accountTable = (account: "savings" | "miscellaneous") =>
  account === "savings" ? savings : miscellaneous;
const balanceColumn = (account: "savings" | "miscellaneous") =>
  account === "savings" ? "savingsBalance" : "miscellanousBalance";

export async function getOwnDue(tx: Tx, userId: string, id: number) {
  const [due] = await tx
    .select()
    .from(dues)
    .where(and(eq(dues.id, id), eq(dues.userId, userId)));

  if (!due) throw notFound("Due entry not found");
  return due;
}

/** Applies a due to an account balance. Paying out may not overdraw savings. */
async function applyToBalance(
  tx: Tx,
  userId: string,
  account: "savings" | "miscellaneous",
  due: DueValues
) {
  const left = await adjustBalance(
    tx,
    userId,
    balanceColumn(account),
    due.dueType === "payable" ? -1 : 1,
    due.amount
  );

  if (account === "savings" && due.dueType === "payable" && left < 0) {
    throw badRequest("Not enough savings balance");
  }
}

const accountEntry = (due: DueValues) => ({
  amount: due.amount,
  entryName: due.entryName,
  dueType: due.dueType,
  entryType: due.dueType === "payable" ? ("out" as const) : ("in" as const),
});

/** Records a paid due in the chosen account and returns the new entry's id. */
export async function settleDue(
  tx: Tx,
  user: User,
  due: Dues,
  account: SettleAccount
) {
  if (isExpense(account)) {
    if (due.dueType === "receivable") {
      throw badRequest("Cannot transfer to need or want.");
    }

    const book = await getOrCreateCurrentBook(tx, user);
    await adjustBookSpendings(tx, book.id, 1, due.amount);
    const [entry] = await tx
      .insert(expenseTable(account))
      .values({
        amount: due.amount,
        description: due.entryName,
        dueType: "payable",
        bookId: book.id,
        userId: user.id,
      })
      .returning();
    return entry.id;
  }

  await applyToBalance(tx, user.id, account, due);
  const [entry] = await tx
    .insert(accountTable(account))
    .values({ ...accountEntry(due), userId: user.id })
    .returning();
  return entry.id;
}

/** The account entry a paid due created. */
async function getSettlement(tx: Tx, due: Dues) {
  if (!due.transferAccountId || !due.transferAccountType) {
    throw badRequest("Due not paid yet.");
  }

  const account = due.transferAccountType;

  if (isExpense(account)) {
    const table = expenseTable(account);
    const [expense] = await tx
      .select()
      .from(table)
      .where(
        and(eq(table.id, due.transferAccountId), eq(table.userId, due.userId))
      );
    return (
      expense && {
        kind: "expense" as const,
        table,
        id: expense.id,
        bookId: expense.bookId,
      }
    );
  }

  const table = accountTable(account);
  const [entry] = await tx
    .select({ id: table.id })
    .from(table)
    .where(
      and(eq(table.id, due.transferAccountId), eq(table.userId, due.userId))
    );
  return entry && { kind: "account" as const, account, table, id: entry.id };
}

/** Takes a paid due back out of the account it was recorded in. */
export async function unsettleDue(tx: Tx, due: Dues) {
  const settlement = await getSettlement(tx, due);
  if (!settlement) return;

  if (settlement.kind === "expense") {
    const { table } = settlement;
    await adjustBookSpendings(tx, settlement.bookId, -1, due.amount);
    await tx.delete(table).where(eq(table.id, settlement.id));
    return;
  }

  const { table } = settlement;
  await adjustBalance(
    tx,
    due.userId,
    balanceColumn(settlement.account),
    due.dueType === "payable" ? 1 : -1,
    due.amount
  );
  await tx.delete(table).where(eq(table.id, settlement.id));
}

/** Changes a paid due together with the account entry it created. */
export async function editSettledDue(tx: Tx, due: Dues, next: DueValues) {
  const settlement = await getSettlement(tx, due);
  if (!settlement) return;

  if (settlement.kind === "expense") {
    if (next.dueType === "receivable") {
      throw badRequest("Cannot transfer to need or want.");
    }

    const { table } = settlement;
    await adjustBookSpendings(tx, settlement.bookId, -1, due.amount);
    await adjustBookSpendings(tx, settlement.bookId, 1, next.amount);
    await tx
      .update(table)
      .set({ amount: next.amount, description: next.entryName })
      .where(eq(table.id, settlement.id));
    return;
  }

  const { table } = settlement;
  await adjustBalance(
    tx,
    due.userId,
    balanceColumn(settlement.account),
    due.dueType === "payable" ? 1 : -1,
    due.amount
  );
  await applyToBalance(tx, due.userId, settlement.account, next);
  await tx
    .update(table)
    .set(accountEntry(next))
    .where(eq(table.id, settlement.id));
}
