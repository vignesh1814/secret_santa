"use client";

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

export async function signInWithGoogle(callbackURL = "/") {
  return authClient.signIn.social({
    provider: "google",
    callbackURL,
  });
}

export async function signOutUser() {
  return authClient.signOut();
}
