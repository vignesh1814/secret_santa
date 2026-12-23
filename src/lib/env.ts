import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(16),
  BETTER_AUTH_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  ADMIN_EMAILS: z.string().optional().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  cachedEnv = serverEnvSchema.parse(process.env);
  return cachedEnv;
}

export function parseAdminEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  const emails = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0);
  return new Set(emails);
}

export function isAdminEmail(
  email: string | undefined | null,
  emailVerified: boolean | undefined,
  adminEmailsRaw: string | undefined = process.env.ADMIN_EMAILS,
): boolean {
  if (!email || emailVerified !== true) return false;
  const allowlist = parseAdminEmails(adminEmailsRaw);
  return allowlist.has(email.trim().toLowerCase());
}
