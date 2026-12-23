import { getServerSession } from "@/lib/auth-guards";
import { JoinPanel } from "@/components/JoinPanel";
import { LandingExperience } from "@/components/reveal/LandingExperience";

export const dynamic = "force-dynamic";

const REQUIRED_ENV_KEYS = [
  "DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
] as const;

export default async function HomePage() {
  const missingEnv = REQUIRED_ENV_KEYS.filter(
    (key) => !process.env[key] || process.env[key]!.trim().length === 0,
  );

  if (missingEnv.length > 0) {
    return (
      <LandingExperience>
        <div className="flex flex-col gap-2.5 text-left text-xs leading-relaxed text-cream/82">
          <p className="font-display text-base font-medium text-cream">
            Sign-in is not configured yet
          </p>
          <p className="text-cream/65">
            Copy <code className="text-gold">.env.example</code> to{" "}
            <code className="text-gold">.env</code> and set these required
            variables before signing in with Google or joining with a club code:
          </p>
          <ul className="list-disc space-y-1 pl-4 text-cream/80">
            {missingEnv.map((key) => (
              <li key={key}>
                <code className="text-gold/90">{key}</code>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-cream/50">
            Optional: <code>ADMIN_EMAILS</code>, <code>BETTER_AUTH_URL</code>,
            and <code>INITIAL_JOIN_CODE</code> (used by{" "}
            <code>npm run db:seed</code>).
          </p>
        </div>
      </LandingExperience>
    );
  }

  const session = await getServerSession();

  return (
    <LandingExperience>
      <JoinPanel
        user={
          session
            ? {
                name: session.user.name,
                email: session.user.email,
                role: session.user.role,
              }
            : null
        }
      />
    </LandingExperience>
  );
}
