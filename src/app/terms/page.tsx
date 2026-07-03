import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Reveal } from "@/components/motion/Reveal";

export const metadata: Metadata = {
  title: "Terms & Disclaimers",
  description:
    "How to read Lotline's estimates, where its data comes from, and the limits on how the reports may be used.",
};

const SECTIONS: { heading: string; body: React.ReactNode }[] = [
  {
    heading: "1. Estimates, not advice",
    body: (
      <>
        Lotline produces automated property analysis — valuations, comparable sales, tax
        projections, investment math, and remodel estimates. All of it is informational only.
        It is <span className="text-paper">not an appraisal</span>, and it is not legal,
        financial, tax, or investment advice. For a formal opinion of value, consult a licensed
        appraiser; for legal, tax, or financial decisions, consult a qualified professional.
      </>
    ),
  },
  {
    heading: "2. The AVM and Property Score are algorithmic",
    body: (
      <>
        The Automated Valuation Model (AVM), the Property Score, comps adjustments, and every
        derived figure are produced by algorithms working from the data available at the time of
        the request. Algorithms make mistakes. Figures can be stale, incomplete, or simply wrong,
        and estimated ranges are not guarantees. Always verify anything material against the
        primary source before you rely on it.
      </>
    ),
  },
  {
    heading: "3. No guarantee of accuracy or fitness",
    body: (
      <>
        Lotline is provided &ldquo;as is,&rdquo; without warranty of any kind. We do not guarantee
        that any figure, listing, record, or analysis is accurate, current, or complete, and we do
        not guarantee that the service fits any particular purpose. Nothing here should be read as
        a promise about a property&apos;s value, condition, marketability, or future performance.
      </>
    ),
  },
  {
    heading: "4. Fair housing",
    body: (
      <>
        Lotline is not a screening tool and makes no representation about neighborhoods, schools,
        occupants, or the people associated with any property. Users are solely responsible for
        complying with the Fair Housing Act and all applicable federal, state, and local fair
        housing and anti-discrimination laws when using this service.
      </>
    ),
  },
  {
    heading: "5. Where the data comes from",
    body: (
      <>
        Property, listing, tax, and records data is drawn from licensed and public sources — MLS
        feeds (via RESO Web API partners), public county records, and third-party data providers
        such as PropertyRadar, ATTOM, and RentCast. That data is used subject to each
        provider&apos;s own terms and licenses, and its coverage and freshness vary by source and
        region. Demo builds display synthetic sample data, labeled as such in-product.
      </>
    ),
  },
  {
    heading: "6. Owner & public-records data",
    body: (
      <>
        Where ownership or public-record details are shown, they originate from public sources. If
        you are a property owner and want your owner/records information removed from Lotline, see
        our{" "}
        <Link href="/takedown" className="text-teal-300 underline underline-offset-2 hover:no-underline">
          data removal / takedown page
        </Link>
        .
      </>
    ),
  },
  {
    heading: "7. Use at your own risk",
    body: (
      <>
        You are responsible for how you use Lotline&apos;s output. To the fullest extent permitted
        by law, Lotline is not liable for any loss or decision arising from reliance on its
        estimates, scores, or reports. If a report is shared with a client, the person sharing it
        is responsible for its contents and for any advice given alongside it.
      </>
    ),
  },
  {
    heading: "8. Questions or corrections",
    body: (
      <>
        Spotted an inaccurate figure or a record that shouldn&apos;t be shown? Reach us at{" "}
        <a
          href="mailto:admin@lotline.example"
          className="text-teal-300 underline underline-offset-2 hover:no-underline"
        >
          admin@lotline.example
        </a>
        . For removal of owner/records data specifically, use the{" "}
        <Link href="/takedown" className="text-teal-300 underline underline-offset-2 hover:no-underline">
          takedown page
        </Link>
        .
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <Reveal>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-500/12 text-teal-300">
            <ScrollText className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">
              Terms &amp; Disclaimers
            </h1>
            <p className="mt-1 text-muted">How to read Lotline&apos;s estimates, and how they may be used.</p>
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.05}>
        <Card className="mt-8 p-6 sm:p-8">
          <p className="text-[1.05rem] leading-relaxed text-muted">
            Lotline is a property-intelligence tool for real estate professionals. It surfaces
            estimates and automated analysis to speed up your own judgment — it does not replace
            it. Please read the notes below before relying on anything the app produces.
          </p>
        </Card>
      </Reveal>

      <div className="mt-6 space-y-4">
        {SECTIONS.map((section, i) => (
          <Reveal key={section.heading} delay={Math.min(0.05 + i * 0.03, 0.3)}>
            <Card className="p-6 sm:p-7">
              <h2 className="font-display text-xl font-semibold text-paper">{section.heading}</h2>
              <p className="mt-3 leading-relaxed text-muted">{section.body}</p>
            </Card>
          </Reveal>
        ))}
      </div>

      <Reveal delay={0.1}>
        <p className="mt-8 text-center text-xs text-faint">
          These terms describe a demonstration product and may change. Continued use means you
          accept them.
        </p>
      </Reveal>
    </div>
  );
}
