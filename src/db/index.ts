import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing");
}

const connectionString = process.env.DATABASE_URL;

export const client = postgres(connectionString, {
  prepare: false, // Supabase's transaction pooler does not support it
  connect_timeout: 8,
  idle_timeout: 20,
  max: 5,
});
export const db = drizzle(client);
