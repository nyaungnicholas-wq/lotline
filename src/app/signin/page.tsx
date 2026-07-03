import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Reveal } from "@/components/motion/Reveal";
import { SignInPanel } from "@/components/auth/SignInPanel";

export const metadata: Metadata = {
  title: "Sign in",
  description:
    "Continue as a guest for a local session on this device, or sign in with Google for a real cross-device account.",
};

/**
 * Whether the Google (real, cross-device) sign-in path is available.
 * Resolved on the server from a public flag the owner sets once Google OAuth is
 * configured. Kept as a simple env check so guest works with zero setup and the
 * Google button never appears half-wired.
 */
function isGoogleAuthEnabled(): boolean {
  return process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
}

export default function SignInPage() {
  const googleEnabled = isGoogleAuthEnabled();

  return (
    <div className="mx-auto flex w-full max-w-md flex-col px-5 pb-24 pt-32 sm:pt-36">
      <Reveal>
        <div className="flex flex-col items-center text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-teal-500/12 text-teal-300">
            <KeyRound className="h-5 w-5" aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-3xl font-semibold text-paper sm:text-4xl">
            Sign in to Lotline
          </h1>
          <p className="mt-2 text-muted">
            Try it instantly as a guest, or set up a real account to sync across devices.
          </p>
        </div>
      </Reveal>

      <Reveal delay={0.05}>
        <Card className="mt-8 p-6 sm:p-8">
          <SignInPanel googleEnabled={googleEnabled} />
        </Card>
      </Reveal>

      <Reveal delay={0.1}>
        <p className="mt-6 text-center text-xs text-faint">
          Guest sessions live only in this browser. Real cross-device sync of your workspace is a
          follow-on that also needs Google sign-in configured.
        </p>
      </Reveal>
    </div>
  );
}
