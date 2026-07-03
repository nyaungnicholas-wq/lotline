import type { Metadata } from "next";
import Link from "next/link";
import { ShieldOff, Mail } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Reveal } from "@/components/motion/Reveal";

export const metadata: Metadata = {
  title: "Data Removal / Takedown",
  description:
    "How a property owner can request removal of owner and public-records data shown on Lotline.",
  robots: { index: false, follow: false },
};

const TAKEDOWN_EMAIL = "admin@lotline.example";

const INCLUDE = [
  "The full property address (street, city, state, ZIP).",
  "The specific information you want removed (e.g. owner name, mailing address, records details).",
  "A brief statement that you are the owner or an authorized representative.",
  "A way to reach you if we need to confirm the request.",
];

export default function TakedownPage() {
  const mailto = `mailto:${TAKEDOWN_EMAIL}?subject=${encodeURIComponent(
    "Data removal request",
  )}&body=${encodeURIComponent(
    "Property address:\nInformation to remove:\nI am the owner / authorized representative:\nContact:\n",
  )}`;

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <Reveal>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-warn/12 text-warn">
            <ShieldOff className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">
              Data removal / takedown
            </h1>
            <p className="mt-1 text-muted">Request removal of owner &amp; public-records data.</p>
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.05}>
        <Card className="mt-8 p-6 sm:p-8">
          <p className="leading-relaxed text-muted">
            Lotline shows some property, ownership, and tax information sourced from public records
            and licensed data providers. If you are a property owner (or an authorized
            representative) and want the owner/records information for your property removed from
            Lotline, email us and we&apos;ll process your request.
          </p>

          <div className="mt-6">
            <a
              href={mailto}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-r from-teal-500 to-azure-500 px-5 py-2.5 text-sm font-semibold text-ink-950 transition-transform hover:-translate-y-0.5"
            >
              <Mail className="h-4 w-4" aria-hidden />
              Email {TAKEDOWN_EMAIL}
            </a>
          </div>

          <div className="mt-8">
            <h2 className="font-display text-lg font-semibold text-paper">
              What to include in your request
            </h2>
            <ul className="mt-3 space-y-2.5">
              {INCLUDE.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-muted">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-300" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-8 text-xs leading-relaxed text-faint">
            Note: removing data from Lotline does not remove it from the original public records or
            from the third-party providers we license. To correct the underlying record, you may
            also need to contact the relevant county office or data provider directly. See our{" "}
            <Link href="/terms" className="text-teal-300 underline underline-offset-2 hover:no-underline">
              Terms &amp; Disclaimers
            </Link>
            .
          </p>
        </Card>
      </Reveal>
    </div>
  );
}
