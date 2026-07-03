import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

/**
 * NextAuth v5 (auth.js) configuration for Lotline.
 *
 * SESSION STRATEGY — JWT, no database.
 * The session lives entirely in a signed cookie (JWT). This means there is NO
 * server-side user store: sign-in works with zero external infrastructure, but
 * it also means the app's *workspace* (saved homes, searches, Concierge prefs,
 * profiles) is still whatever lives in this browser's localStorage.
 *
 * So even a Google (real, cross-device) account does NOT yet sync the workspace
 * across devices — the JWT identifies the user, but the data is still local.
 * TRUE cross-device sync is a FOLLOW-ON: migrate the localStorage workspace to a
 * server store keyed by `user.id` (the same id we thread through the JWT below),
 * then read/write that store instead of localStorage. This file is the auth
 * foundation that unlocks that work; it does not perform the migration.
 *
 * PROVIDERS
 *  - "guest" (Credentials): a device-local session. No password, no external
 *    setup, always succeeds. Use this to try the app immediately.
 *  - Google: a real cross-device account. Only usable once the owner sets
 *    AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET. It is always listed here (NextAuth
 *    only actually exercises it when those envs are present); the sign-in UI
 *    hides / labels the Google button based on NEXT_PUBLIC_GOOGLE_AUTH_ENABLED.
 */

/** Short random suffix so each guest session gets a distinct, stable-per-login id. */
function guestId(): string {
  // crypto.randomUUID is available in the Node/edge runtimes NextAuth runs in.
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `guest-${rand}`;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  providers: [
    Credentials({
      id: "guest",
      name: "Guest (local session)",
      // No password field — a guest login only optionally carries a display name.
      credentials: {
        name: { label: "Name", type: "text" },
      },
      // ALWAYS returns a guest user. This is a device-local identity, not a real
      // account: email is null and the id is random per login.
      authorize: async (credentials) => {
        const name =
          typeof credentials?.name === "string" && credentials.name.trim()
            ? credentials.name.trim()
            : "Guest";
        return {
          id: guestId(),
          name,
          email: null,
          // Marks the session as a local/guest one for any downstream UI/logic.
          isGuest: true,
        };
      },
    }),
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
  ],
  callbacks: {
    // Thread a stable user id (and the guest flag) into the JWT so downstream
    // code — and the eventual server-side workspace store — can key on it.
    jwt: ({ token, user }) => {
      if (user) {
        token.id = user.id;
        token.isGuest = "isGuest" in user ? Boolean(user.isGuest) : false;
      }
      return token;
    },
    session: ({ session, token }) => {
      if (session.user) {
        if (typeof token.id === "string") session.user.id = token.id;
        session.user.isGuest = Boolean(token.isGuest);
      }
      return session;
    },
  },
});
