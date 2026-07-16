import Link from "next/link";
import { Logo } from "./Logo";

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/listings", label: "Search properties" },
      { href: "/#pillars", label: "Comps & CMA" },
      { href: "/#pillars", label: "Tax analysis" },
      { href: "/#pillars", label: "Remodel estimator" },
      { href: "/dashboard", label: "Dashboard" },
    ],
  },
  {
    title: "Data sources",
    links: [
      { href: "/#how", label: "MLS (RESO)" },
      { href: "/#how", label: "PropertyRadar" },
      { href: "/#how", label: "ATTOM Data" },
      { href: "/#how", label: "RentCast" },
      { href: "/#how", label: "Google Places" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/#how", label: "How it works" },
      { href: "/#faq", label: "FAQ" },
      { href: "/coverage", label: "Data coverage" },
      { href: "/intel", label: "Live records feed" },
      { href: "/listings", label: "Get started" },
      { href: "/terms", label: "Terms & disclaimers" },
      { href: "/takedown", label: "Data removal" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="no-print relative border-t border-white/10 bg-ink-950">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-muted">
            Property intelligence for real estate agents. Pull comps, taxes, full
            property detail, investment math, and remodel estimates — in one
            cinematic workspace.
          </p>
          <p className="mt-4 text-xs leading-relaxed text-faint">
            Live market data via RentCast, county records, FEMA &amp; U.S. Census.
            Values and scores are automated estimates — not an appraisal, and not
            financial or legal advice. The MLS feed is a labelled sample.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h4 className="font-sans text-sm font-semibold uppercase tracking-wider text-faint">
              {col.title}
            </h4>
            <ul className="mt-4 space-y-3">
              {col.links.map((l, i) => (
                <li key={`${l.label}-${i}`}>
                  <Link href={l.href} className="text-sm text-muted transition-colors hover:text-paper">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-faint sm:flex-row sm:px-8">
          <p>© {new Date().getFullYear()} Lotline. Property intelligence for agents.</p>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="transition-colors hover:text-paper">
              Terms
            </Link>
            <Link href="/takedown" className="transition-colors hover:text-paper">
              Data removal
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
