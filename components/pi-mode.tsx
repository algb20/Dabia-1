"use client";

import { useEffect, useState } from "react";
import { isPiClient } from "@/lib/pi-mode";

/**
 * Resolves whether we are running on the Pi surface.
 *
 * Returns `null` until the first effect runs, because the server cannot know
 * the answer without opting the whole app out of static rendering. Treat
 * `null` as "not yet known" and prefer the conservative branch: callers
 * gating a non-Pi affordance should hide it while the value is null, so a
 * Pioneer never catches a glimpse of a rail the listing rules forbid.
 *
 * For purely visual gating prefer the `pi-only-hide` class (see globals.css),
 * which is applied by an inline script before first paint and so avoids the
 * one-frame flash this hook cannot.
 */
export function usePiMode(): boolean | null {
  const [pi, setPi] = useState<boolean | null>(null);
  useEffect(() => setPi(isPiClient()), []);
  return pi;
}

/**
 * Renders children only when NOT on the Pi surface. Used to wrap email
 * sign-in and card-checkout affordances, which the Mainnet Listing
 * Requirements disallow on a listed Pi app but which remain entirely valid
 * on the public web build.
 *
 * Adds `pi-only-hide` so the element is also hidden by CSS before first
 * paint; the React check then removes it from the tree altogether.
 */
export function NotOnPi({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const pi = usePiMode();
  if (pi !== false) return null;
  return <div className={`pi-only-hide ${className}`.trim()}>{children}</div>;
}
