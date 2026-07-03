/**
 * Global emergency brake for paid API spend.
 *
 * Set LOTLINE_KILL_SWITCH=on to instantly stop ALL paid API traffic
 * (RentCast, ATTOM, NVIDIA/Claude) and serve demo data — the emergency brake
 * if spend runs away.
 *
 * One env var forces the whole app into safe demo mode: the data layer serves
 * the synthetic MockProvider and the AI layer falls back to the demo brain,
 * regardless of DATA_PROVIDER / provider keys.
 */
export function killSwitchOn(): boolean {
  return process.env.LOTLINE_KILL_SWITCH === "on";
}
