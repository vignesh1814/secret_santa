import { betterAuth, type BetterAuthOptions } from "better-auth";
import { getPool } from "./db";
import { isAdminEmail } from "./env";

export const RATE_LIMIT_CONFIG = {
  enabled: true,
  storage: "database" as const,
  window: 60,
  max: 100,
};

/**
 * Pure hook function exported for direct integration/unit testing (A1).
 * Assigns role = 'admin' strictly when email is verified AND listed in ADMIN_EMAILS.
 */
export async function assignRoleOnUserCreate<
  T extends { email?: string | null; emailVerified?: boolean; role?: string },
>(user: T, adminEmailsRaw: string | undefined = process.env.ADMIN_EMAILS) {
  const role = isAdminEmail(user.email, user.emailVerified, adminEmailsRaw)
    ? "admin"
    : "member";
  return {
    data: {
      ...user,
      role,
    },
  };
}

export function buildAuthOptions(database: BetterAuthOptions["database"]): BetterAuthOptions {
  return {
    database,
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    // Google OAuth ONLY — no emailAndPassword, no Resend, no SMTP.
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID ?? "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      },
    },
    rateLimit: RATE_LIMIT_CONFIG,
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "member",
          input: false, // Never allow clients to set/escalate role
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => assignRoleOnUserCreate(user),
        },
      },
    },
  };
}

let authInstance: ReturnType<typeof betterAuth> | null = null;

export function getAuth() {
  if (!authInstance) {
    authInstance = betterAuth(buildAuthOptions(getPool()));
  }
  return authInstance;
}
