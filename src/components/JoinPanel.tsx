"use client";

import Link from "next/link";
import { useState } from "react";
import { signInWithGoogle, signOutUser } from "@/lib/auth-client";

interface JoinPanelProps {
  user: {
    name: string;
    email: string;
    role: "member" | "admin";
  } | null;
}

export function JoinPanel({ user }: JoinPanelProps) {
  const [joinCode, setJoinCode] = useState("");
  const [branchYear, setBranchYear] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [joinedState, setJoinedState] = useState<"none" | "active" | "pending">("none");
  const [showCodeFormAgain, setShowCodeFormAgain] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="max-w-xs text-sm leading-relaxed text-cream/78">
          Sign in with your Google account to join the pool or uncover your
          Secret Santa match.
        </p>
        <button
          type="button"
          onClick={() => {
            void signInWithGoogle("/");
          }}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl bg-cream px-5 py-3 text-sm font-semibold text-night shadow-[0_8px_24px_rgba(246,196,83,0.18)] transition hover:bg-[#fffdf7] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-4.5 w-4.5 shrink-0"
          >
            <path
              fill="#4285F4"
              d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4-3.1z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.1C6.23 6.86 8.88 4.75 12 4.75z"
            />
          </svg>
          Sign in with Google
        </button>
      </div>
    );
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/event/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          join_code: joinCode,
          branch_year: branchYear.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(data.message ?? data.error ?? "Failed to join event.");
      } else if (data.pendingLateJoiner) {
        setJoinedState("pending");
        setShowCodeFormAgain(false);
        setJoinCode("");
        setStatusMessage(
          "Joined as pending late joiner — waiting for organizer to add you to the draw.",
        );
      } else {
        setJoinedState("active");
        setShowCodeFormAgain(false);
        setJoinCode("");
        setStatusMessage(
          data.alreadyJoined
            ? "You are already in the active pool."
            : "Joined the active pool!",
        );
      }
    } catch {
      setStatusMessage("Network error while joining.");
    } finally {
      setBusy(false);
    }
  }

  const hideForm = joinedState !== "none" && !showCodeFormAgain;

  return (
    <div className="flex flex-col gap-4 text-cream">
      <div className="flex flex-col gap-1 border-b border-cream/10 pb-3">
        <p className="text-[11px] uppercase tracking-[0.14em] text-gold/85">
          Signed in
        </p>
        <p className="text-sm text-cream/92">
          <strong className="font-semibold">{user.name}</strong>{" "}
          <span className="break-all text-cream/60">({user.email})</span>
        </p>
        <nav className="mt-2 flex flex-wrap items-center gap-2">
          <Link
            href="/match"
            className="inline-flex min-h-[40px] items-center rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-night transition hover:bg-[#ffd472] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Open My Portal
          </Link>
          {user.role === "admin" && (
            <Link
              href="/admin"
              className="inline-flex min-h-[40px] items-center rounded-lg border border-cream/20 px-4 py-2 text-xs font-medium text-cream/85 transition hover:border-cream/40 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              Admin Console
            </Link>
          )}
          <button
            type="button"
            onClick={async () => {
              await signOutUser();
              window.location.href = "/";
            }}
            className="ml-auto min-h-[36px] text-xs text-cream/65 underline underline-offset-4 transition hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Sign out
          </button>
        </nav>
      </div>

      {statusMessage && (
        <p
          role="status"
          className="rounded-lg border border-gold/28 bg-gold/12 px-3 py-2.5 text-xs leading-relaxed text-cream/95"
        >
          {statusMessage}
        </p>
      )}

      {hideForm ? (
        <div className="flex flex-col items-center gap-3 pt-1 text-center">
          <Link
            href="/match"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-gold px-5 py-3 text-sm font-semibold text-night shadow-md transition hover:bg-[#ffd472] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            {joinedState === "pending"
              ? "Check My Status"
              : "Go to My Secret Santa Portal"}
          </Link>
          <button
            type="button"
            onClick={() => setShowCodeFormAgain(true)}
            className="text-xs text-cream/60 underline underline-offset-4 transition hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Enter a different join code
          </button>
        </div>
      ) : (
        <form onSubmit={handleJoin} className="flex flex-col gap-3">
          <fieldset disabled={busy} className="flex flex-col gap-3">
            <legend className="mb-1 text-xs font-medium uppercase tracking-[0.14em] text-cream/72">
              Join with Club Code
            </legend>
            <label className="flex flex-col gap-1.5 text-xs text-cream/78">
              <span>Club Join Code</span>
              <input
                type="text"
                required
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                autoComplete="off"
                placeholder="Enter club code"
                className="w-full rounded-xl border border-cream/20 bg-night/75 px-3.5 py-2.5 text-sm text-cream placeholder:text-cream/40 focus-visible:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-cream/78">
              <span>Branch / Year (optional)</span>
              <input
                type="text"
                value={branchYear}
                onChange={(e) => setBranchYear(e.target.value)}
                placeholder="e.g. CSE 2nd Year"
                className="w-full rounded-xl border border-cream/20 bg-night/75 px-3.5 py-2.5 text-sm text-cream placeholder:text-cream/40 focus-visible:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
              />
            </label>
            <button
              type="submit"
              className="mt-1 min-h-[46px] w-full rounded-xl bg-seal-red px-4 py-2.5 text-sm font-semibold text-cream shadow-md transition hover:bg-[#d82c48] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {busy ? "Joining…" : "Join Pool"}
            </button>
          </fieldset>
        </form>
      )}
    </div>
  );
}
