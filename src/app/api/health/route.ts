import { sql } from "drizzle-orm";

import { db } from "@/db";

export const dynamic = "force-dynamic";

/** Tells the sign-in page, and any uptime check, whether the database answers. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json(
      { database: "up" },
      { headers: { "Cache-Control": "public, s-maxage=30" } }
    );
  } catch (error) {
    console.error("Database unreachable", error);
    return Response.json(
      { database: "down" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
