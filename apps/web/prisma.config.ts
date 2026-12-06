import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma CLI (migrate, studio, db) must talk to the database directly,
// bypassing any connection pooler (e.g. Neon "-pooler" host / PgBouncer).
// The running application uses the pooled DATABASE_URL via src/lib/db.ts.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  },
});
