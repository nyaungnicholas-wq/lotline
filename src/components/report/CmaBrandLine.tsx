"use client";

import { useBrand } from "@/lib/workspace";

/**
 * Agent brand line on the printed CMA report — reads the on-device brand
 * profile (My brand in the workspace). Renders nothing until a brand is set,
 * so the report is clean by default. Light-theme colors to match the report.
 */
export function CmaBrandLine() {
  const brand = useBrand();
  if (!brand || (!brand.name && !brand.brokerage)) return null;
  return (
    <p className="mt-2 text-sm font-medium text-[#0f172a]">
      {brand.name}
      {brand.brokerage ? <span className="text-[#64748b]"> · {brand.brokerage}</span> : null}
      {brand.phone ? <span className="text-[#94a3b8]"> · {brand.phone}</span> : null}
    </p>
  );
}
