"use client";

import { PortalReveal } from "@/components/reveal/PortalReveal";

/** TEMPORARY State 1 preview route — deleted after inspection & approval. */
export default function State1PreviewPage() {
  return (
    <PortalReveal
      onRequestMatch={async () => null}
      onMatchVisible={() => {}}
      onConfirmGiftBought={async () => {}}
    />
  );
}
