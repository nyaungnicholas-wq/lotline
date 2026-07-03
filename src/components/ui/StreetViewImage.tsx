"use client";

import { useState } from "react";
import { PropertyImage } from "./PropertyImage";
import { cn } from "@/lib/cn";

/**
 * A REAL exterior photo of the address via Google Street View (proxied through
 * /api/streetview so the key stays server-side). If there's no imagery, the key
 * is unset, or the monthly cap is hit, the proxy 404s and we fall back to the
 * honest generative art cover — so a listing is never shown a fake photo.
 */
export function StreetViewImage({
  address,
  seed,
  alt,
  className,
  rounded = "rounded-2xl",
}: {
  address: string;
  seed: string;
  alt: string;
  className?: string;
  rounded?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!address.trim() || failed) {
    return <PropertyImage seed={seed} alt={alt} className={className} rounded={rounded} />;
  }

  return (
    <div className={cn("relative overflow-hidden bg-ink-850", rounded, className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- proxied Street View bytes; key hidden server-side */}
      <img
        src={`/api/streetview?address=${encodeURIComponent(address)}`}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded bg-ink-950/70 px-1.5 py-0.5 text-[10px] font-medium text-paper/90 backdrop-blur">
        Google Street View
      </span>
    </div>
  );
}
