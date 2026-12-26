// Runs the API against a real, empty Postgres. Never point this at real data:
// it only accepts a database on this machine and it empties the tables.
//   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/limetta_test pnpm test
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";

const url = process.env.TEST_DATABASE_URL;
assert(url, "Set TEST_DATABASE_URL to an empty local Postgres database");
assert(
  ["localhost", "127.0.0.1"].includes(new URL(url).hostname),
  "TEST_DATABASE_URL must be local"
);

Object.assign(process.env, {
  DATABASE_URL: url,
  SKIP_ENV_VALIDATION: "1",
  CRON_SECRET: "test-cron-secret-value",
  GITHUB_CLIENT_ID: "x",
  GITHUB_CLIENT_SECRET: "x",
  GOOGLE_CLIENT_ID: "x",
  GOOGLE_CLIENT_SECRET: "x",
});

async function load() {
  const { db, client } = await import("@/db");
  const schema = await import("@/db/schema");
  const { appRouter } = await import("@/server");
  const cron = await import("@/app/api/cron/route");
  return { db, client, schema, appRouter, cron };
}

let app: Awaited<ReturnType<typeof load>>;
const as = (userId: string) => app.appRouter.createCaller({ userId });
const today = new Date();
const alice = () => as("alice");
const bob = () => as("bob");

async function balances(id = "alice") {
  const user = await as(id).user.getCurrentUser();
  return {
    savings: +user.savingsBalance,
    investments: +user.investmentsBalance,
    misc: +user.miscellanousBalance,
    invested: +user.totalInvested,
    payable: +user.duePayable,
    receivable: +user.dueReceivable,
  };
}
const zero = {
  savings: 0,
  investments: 0,
  misc: 0,
  invested: 0,
  payable: 0,
  receivable: 0,
};
const spent = async () =>
  +(await alice().books.getCurrentMonthBooks()).books[0].totalSpendings;
const misc = (amount: number, entryType: "in" | "out" = "in") =>
  alice().misc.addMiscEntry({
    amount,
    entryType,
    description: "m",
    entryDate: today,
  });
const addDue = async (amount: number, dueType: "payable" | "receivable") => {
  await alice().dues.addDueEntry({
    amount,
    dueType,
    description: "d",
    dueDate: today,
  });
  return Math.max(...(await alice().dues.getDueEntries()).map((d) => d.id));
};

before(async () => {
  app = await load();
  await migrate(app.db, { migrationsFolder: "drizzle" });
});
beforeEach(async () => {
  await app.db.execute(
    sql`truncate "user", account, books, needs, wants, savings, investments, miscellaneous, dues, reports restart identity`
  );
  await app.db.insert(app.schema.users).values(
    ["alice", "bob"].map((id) => ({
      id,
      email: `${id}@example.test`,
      monthlyIncome: "1000",
    }))
  );
});
after(() => app.client.end());

test("sign-in can create a user and link an account with long tokens", async () => {
  const adapter = DrizzleAdapter(app.db);
  const user = await adapter.createUser!({
    id: "",
    email: "new@example.test",
    emailVerified: null,
    image: "https://example.test/" + "i".repeat(400),
  });
  await adapter.linkAccount!({
    userId: user.id,
    type: "oauth",
    provider: "google",
    providerAccountId: "1",
    access_token: "t".repeat(1500),
    scope: "s".repeat(400),
  });
  const found = await adapter.getUserByAccount!({
    provider: "google",
    providerAccountId: "1",
  });
  assert.equal(found?.id, user.id);
  await as(user.id).user.updateMonthlyIncome({
    monthlyIncome: 500,
    needsPercentage: 33.3,
    wantsPercentage: 33.3,
    investmentsPercentage: 33.4,
    currency: "$",
  });
  assert.equal((await as(user.id).user.getCurrentUser()).monthlyIncome, "500");
});

test("expenses: add, edit, switch type and delete keep the total right", async () => {
  const entry = { description: "x".repeat(100), entryDate: today };
  await alice().entries.addEntry({
    ...entry,
    amount: 0.1,
    expenseType: "need",
  });
  await alice().entries.addEntry({
    ...entry,
    amount: 0.2,
    expenseType: "want",
  });
  assert.equal(await spent(), 0.3);

  const { needs } = await alice().books.getCurrentMonthBooks();
  await alice().entries.editEntry({
    ...entry,
    expenseId: needs[0].id,
    initialExpenseType: "need",
    expenseType: "want",
    amount: 5,
  });
  assert.equal(await spent(), 5.2);

  const month = await alice().books.getCurrentMonthBooks();
  assert.deepEqual([month.needs.length, month.wants.length], [0, 2]);
  for (const want of month.wants) {
    await alice().entries.deleteEntry({
      expenseId: want.id,
      expenseType: "want",
    });
  }
  assert.equal(await spent(), 0);
});

test("two requests at once do not lose money", async () => {
  await Promise.all(Array.from({ length: 10 }, () => misc(10)));
  assert.equal((await balances()).misc, 100);

  await Promise.all(
    Array.from({ length: 5 }, () =>
      alice().entries.addEntry({
        amount: 1,
        description: "c",
        expenseType: "need",
        entryDate: today,
      })
    )
  );
  assert.equal((await alice().books.getUserBooks()).length, 1);
  assert.equal(await spent(), 5);

  const due = await addDue(50, "payable");
  const pay = () =>
    alice().dues.dueMarkAsPaid({
      dueId: due,
      updatedDueStatus: "paid",
      accountTransferType: "miscellaneous",
    });
  const results = await Promise.allSettled([pay(), pay()]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await balances()).misc, 50);
});

test("transfers move money and refuse to overdraw", async () => {
  await misc(100);
  await alice().transfer.transferAmount({
    amount: 60,
    from: "miscellaneous",
    to: "savings",
  });
  await alice().transfer.transferAmount({
    amount: 20,
    from: "savings",
    to: "investments",
  });
  const expected = { ...zero, misc: 40, savings: 40, investments: 20 };
  assert.deepEqual(await balances(), expected);
  const [entry] = await alice().investments.getInvestmentEntries();
  assert.equal(entry.entryName, "Transfer from savings");

  await assert.rejects(
    alice().transfer.transferAmount({
      amount: 41,
      from: "savings",
      to: "miscellaneous",
    }),
    /Insufficient funds/
  );
  await assert.rejects(
    alice().transfer.transferAmount({
      amount: 1,
      from: "savings",
      to: "savings",
    })
  );
  assert.deepEqual(await balances(), expected);
});

test("dues: totals add up, and every account settles and undoes", async () => {
  await misc(500);
  await alice().transfer.transferAmount({
    amount: 200,
    from: "miscellaneous",
    to: "savings",
  });
  const start = { ...zero, misc: 300, savings: 200 };

  // Two in a row: these used to be joined as text ("50" + 30 = "05030").
  const first = await addDue(50, "payable");
  await addDue(30, "payable");
  assert.equal((await balances()).payable, 80);
  await alice().dues.deleteDueEntry({ dueId: 2 });

  for (const account of ["savings", "miscellaneous", "need", "want"] as const) {
    await alice().dues.dueMarkAsPaid({
      dueId: first,
      updatedDueStatus: "paid",
      accountTransferType: account,
    });
    const paid = await balances();
    assert.equal(paid.payable, 0);
    if (account === "savings") assert.equal(paid.savings, 150);
    else if (account === "miscellaneous") assert.equal(paid.misc, 250);
    else assert.equal(await spent(), 50);

    await alice().dues.dueMarkAsPaid({
      dueId: first,
      updatedDueStatus: "pending",
      accountTransferType: null,
    });
    assert.deepEqual(await balances(), { ...start, payable: 50 });
  }
  assert.equal(await spent(), 0);

  // Deleting a due paid from expenses used to fail on a date parameter.
  await alice().dues.dueMarkAsPaid({
    dueId: first,
    updatedDueStatus: "paid",
    accountTransferType: "need",
  });
  await alice().dues.editDueEntry({
    dueId: first,
    amount: 70,
    description: "d2",
    dueDate: today,
    dueType: "payable",
  });
  assert.equal(await spent(), 70);
  await alice().dues.deleteDueEntry({ dueId: first });
  assert.equal(await spent(), 0);
  assert.deepEqual(await balances(), start);

  // Paid receivable, switched to payable, then deleted.
  const incoming = await addDue(40, "receivable");
  await alice().dues.dueMarkAsPaid({
    dueId: incoming,
    updatedDueStatus: "paid",
    accountTransferType: "savings",
  });
  assert.equal((await balances()).savings, 240);
  await alice().dues.editDueEntry({
    dueId: incoming,
    amount: 10,
    description: "d3",
    dueDate: today,
    dueType: "payable",
  });
  assert.equal((await balances()).savings, 190);
  await alice().dues.deleteDueEntry({ dueId: incoming });
  assert.deepEqual(await balances(), start);
});

test("savings are compared as numbers, not text, when paying a due", async () => {
  await misc(100);
  await alice().transfer.transferAmount({
    amount: 100,
    from: "miscellaneous",
    to: "savings",
  });
  const pay = (dueId: number) =>
    alice().dues.dueMarkAsPaid({
      dueId,
      updatedDueStatus: "paid",
      accountTransferType: "savings",
    });
  await pay(await addDue(9, "payable")); // "9" > "100" as text
  assert.equal((await balances()).savings, 91);
  await assert.rejects(pay(await addDue(1000, "payable")), /Not enough/);
  assert.deepEqual(await balances(), { ...zero, savings: 91, payable: 1000 });
});

test("investments: invest, book a loss, edit and delete", async () => {
  await misc(1000);
  await alice().transfer.transferAmount({
    amount: 1000,
    from: "miscellaneous",
    to: "investments",
  });
  const invest = (amount: number) =>
    alice().investments.addInvestmentEntry({
      amount,
      description: "ACME",
      entryType: "out",
      entryDate: today,
    });
  await invest(300);
  await invest(200);
  assert.deepEqual(await balances(), {
    ...zero,
    investments: 500,
    invested: 500,
  });
  await assert.rejects(invest(501), /greater than balance/);

  await alice().investments.addInvestmentEntry({
    amount: 50,
    investedAmount: 300,
    tradeBooking: true,
    description: "ACME",
    entryType: "out",
    entryDate: today,
  });
  assert.equal((await balances()).investments, 750);

  const entries = await alice().investments.getInvestmentEntries();
  const loss = entries.find((e) => e.tradeBooks)!;
  await alice().investments.editInvestmentEntry({
    investId: loss.id,
    amount: 100,
    description: "ACME",
    entryType: "in",
    entryDate: today,
  });
  assert.equal((await balances()).investments, 900);

  for (const e of entries.filter((e) => !e.transferingFrom)) {
    await alice().investments.deleteInvestmentEntry({ investId: e.id });
  }
  assert.deepEqual(await balances(), { ...zero, investments: 1000 });
});

test("nobody can read, edit or delete someone else's records", async () => {
  await misc(100);
  await alice().transfer.transferAmount({
    amount: 50,
    from: "miscellaneous",
    to: "investments",
  });
  const entry = { amount: 5, description: "a", entryDate: today };
  await alice().entries.addEntry({ ...entry, expenseType: "need" });
  await alice().investments.addInvestmentEntry({ ...entry, entryType: "out" });
  const dueId = await addDue(5, "payable");
  const [miscEntry] = (await alice().misc.getMiscTransactions()).filter(
    (e) => !e.transferingTo
  );
  const [investEntry] = (
    await alice().investments.getInvestmentEntries()
  ).filter((e) => !e.transferingFrom);
  const month = await alice().books.getCurrentMonthBooks();
  const before = await balances();
  const need = { expenseId: month.needs[0].id };

  const attempts = [
    () =>
      bob().misc.editMiscEntry({
        ...entry,
        miscId: miscEntry.id,
        entryType: "in",
      }),
    () => bob().misc.deleteMiscEntry({ miscId: miscEntry.id }),
    () =>
      bob().investments.editInvestmentEntry({
        ...entry,
        investId: investEntry.id,
        entryType: "in",
      }),
    () => bob().investments.deleteInvestmentEntry({ investId: investEntry.id }),
    () => bob().entries.deleteEntry({ ...need, expenseType: "need" }),
    () =>
      bob().entries.editEntry({
        ...entry,
        ...need,
        initialExpenseType: "need",
        expenseType: "want",
      }),
    () => bob().dues.deleteDueEntry({ dueId }),
    () =>
      bob().dues.editDueEntry({
        dueId,
        amount: 1,
        description: "a",
        dueDate: today,
        dueType: "payable",
      }),
    () =>
      bob().dues.dueMarkAsPaid({
        dueId,
        updatedDueStatus: "paid",
        accountTransferType: "miscellaneous",
      }),
  ];
  for (const attempt of attempts) {
    await assert.rejects(attempt, { code: "NOT_FOUND" });
  }

  assert.deepEqual(await balances(), before);
  assert.deepEqual(await alice().books.getCurrentMonthBooks(), month);
  assert.deepEqual(await balances("bob"), zero);
  const seen = await Promise.all([
    bob().misc.getMiscTransactions(),
    bob().investments.getInvestmentEntries(),
    bob().savings.getSavingsEntries(),
    bob().dues.getDueEntries(),
    bob().books.getUserBooks(),
  ]);
  assert.deepEqual(seen.flat(), []);
  await assert.rejects(as("ghost").user.getCurrentUser(), {
    code: "UNAUTHORIZED",
  });
});

test("cron moves last month's leftovers to savings exactly once", async () => {
  const lastMonth = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 15)
  );
  await app.db.insert(app.schema.books).values(
    [
      { userId: "alice", totalSpendings: "400.5" },
      { userId: "bob", totalSpendings: "2000" },
      { userId: "deleted-user", totalSpendings: "0" },
    ].map((book) => ({
      ...book,
      monthIncome: "1000",
      createdAt: lastMonth,
      needsPercentage: "50",
      wantsPercentage: "30",
      investmentsPercentage: "20",
    }))
  );
  const call = (secret: string) =>
    app.cron.GET(
      new Request("http://localhost/api/cron", {
        headers: { authorization: `Bearer ${secret}` },
      })
    );
  assert.equal((await call("wrong")).status, 401);
  // The orphaned book fails without stopping the other two.
  for (let run = 0; run < 2; run++) {
    const response = await call("test-cron-secret-value");
    assert.deepEqual(await response.json(), { books: 3, failed: 1 });
  }
  assert.equal((await balances()).savings, 599.5);
  assert.equal((await balances("bob")).savings, 0);
  const saved = await app.db
    .select()
    .from(app.schema.savings)
    .where(eq(app.schema.savings.userId, "alice"));
  assert.equal(saved.length, 1);
});
