import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

interface ConversationItem {
  id: string;
  annotations?: { title?: string };
  state?: { runState?: string; updateTime?: string };
}

async function listProjectConversations(): Promise<ConversationItem[] | null> {
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  const projectId = process.env.ANTIGRAVITY_PROJECT_ID;
  if (!lsAddr || !csrf) return null;

  try {
    const res = await fetch(
      `http://${lsAddr}/product.v1.ConversationService/ListConversations`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          "x-antigravity-csrf-token": csrf,
        },
        body: JSON.stringify({
          ...(projectId ? { projectId } : {}),
          pageSize: 20,
          includeArchived: false,
        }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { conversations?: ConversationItem[] };
    return data.conversations ?? [];
  } catch {
    return null;
  }
}

async function main() {
  const selfId = process.env.ANTIGRAVITY_CONVERSATION_ID ?? "(unknown)";
  console.log(`=== Agent Sync Snapshot ===`);
  console.log(`Self conversation: ${selfId}\n`);

  const convos = await listProjectConversations();
  console.log("--- Active Project Conversations ---");
  if (!convos) {
    console.log("(ConversationService unavailable in this shell)");
  } else if (convos.length === 0) {
    console.log("(None found)");
  } else {
    for (const c of convos) {
      const marker = c.id === selfId ? " (you)" : "";
      const title = c.annotations?.title ?? "(untitled)";
      const state = c.state?.runState ?? "UNKNOWN";
      const updated = c.state?.updateTime ?? "";
      console.log(`- ${c.id}${marker} | ${state} | ${title} | ${updated}`);
    }
  }

  console.log("\n--- Uncommitted Files (git status --short) ---");
  try {
    const status = execSync("git status --short", { encoding: "utf8" }).trim();
    console.log(status || "(clean working tree)");
  } catch {
    console.log("(git status unavailable)");
  }

  const boardPath = path.resolve(process.cwd(), ".agents/board.md");
  if (existsSync(boardPath)) {
    console.log("\n--- .agents/board.md ---");
    console.log(readFileSync(boardPath, "utf8").trim());
  } else {
    console.log("\n(.agents/board.md not found)");
  }
}

main().catch((err) => {
  console.error("agent-sync failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
