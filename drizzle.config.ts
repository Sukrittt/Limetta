import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";
dotenv.config();

// Migrations need a direct connection; the app itself uses the pooled one.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;

if (!url) {
  throw new Error("DATABASE_URL is missing");
}

export default defineConfig({
  dialect: "postgresql",
  dbCredentials: {
    url,
  },
  schema: ["./src/db/schema.ts"],
  out: "./drizzle",
});
