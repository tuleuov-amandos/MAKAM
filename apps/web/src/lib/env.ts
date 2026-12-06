import { z } from "zod";

/**
 * Server-side environment variables. Never import this module from client
 * components: it reads secrets. Validation is lazy so that `next build` works
 * without a database (e.g. a Vercel Preview before the database is connected).
 */
const serverEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .url()
    .refine((v) => v.startsWith("postgres://") || v.startsWith("postgresql://"), {
      message: "DATABASE_URL must be a PostgreSQL connection string",
    })
    .optional(),
  DIRECT_URL: z.string().url().optional(),
  AUTH_SECRET: z.string().min(32).optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  // Treat empty strings as "not set" so that blank values in .env files behave predictably.
  const cleaned = Object.fromEntries(
    Object.entries(source).map(([k, v]) => [k, v === "" ? undefined : v]),
  );
  const result = serverEnvSchema.safeParse(cleaned);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    // Report only variable names, never values: they may contain secrets.
    throw new Error(`Invalid server environment variables: ${fields}`);
  }
  return result.data;
}

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
