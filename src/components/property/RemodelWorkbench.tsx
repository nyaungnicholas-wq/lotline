"use client";

import { useState } from "react";
import type { Property } from "@/lib/types";
import { InspectorPanel } from "./InspectorPanel";
import { RemodelEstimator } from "./RemodelEstimator";

/**
 * Remodel section = Inspector on top, estimator below, sharing state:
 * "Apply to estimator" pushes the Inspector's photo-justified scopes straight
 * into the scope picker (the Phase 1 auto-populate loop).
 */
export function RemodelWorkbench({ property }: { property: Property }) {
  const [inspectorScopes, setInspectorScopes] = useState<string[] | null>(null);

  return (
    <div className="space-y-6">
      <InspectorPanel property={property} onApply={(ids) => setInspectorScopes([...ids])} />
      <RemodelEstimator property={property} inspectorScopes={inspectorScopes} />
    </div>
  );
}
