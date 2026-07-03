import type { DefaultSession } from "next-auth";

/**
 * Module augmentation for the extra fields Lotline threads through the session.
 *
 * - `id`: a stable per-login user id (guest-… for local sessions, the Google
 *   account id once Google is configured). This is the key the eventual
 *   server-side workspace store will use for cross-device sync.
 * - `isGuest`: true for the device-local "Continue as guest" session.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id?: string;
      isGuest?: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    isGuest?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    isGuest?: boolean;
  }
}
