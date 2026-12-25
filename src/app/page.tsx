import { getServerSession } from "@/lib/auth-guards";
import { HomeExperience } from "@/components/reveal/HomeExperience";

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
      <HomeExperience
        user={null}
        configMissing
        missingEnvKeys={[...missingEnv]}
      />
    );
  }

  const session = await getServerSession();

  return (
    <HomeExperience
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
  );
}
