// ═══════════════════════════════════════════════════════════════════════════════
//  Pi runtime detection — one source of truth
// ═══════════════════════════════════════════════════════════════════════════════
//
//  WHY THIS EXISTS
//  ───────────────
//  Dabia is served from two places out of a single deployment:
//
//    • <app>.pinet.com      → the surface Pi Network reviewers and Pioneers use
//    • dabia-app.vercel.app → the ordinary public web app
//
//  Pi's Mainnet Listing Requirements bind the first surface only. They require
//  that a listed app use Pi Authentication *exclusively* ("Other login methods,
//  such as email or third-party accounts, are prohibited"), settle every
//  transaction in Pi ("no support for non-Pi Tokens or fiat currencies"), and
//  avoid redirecting Pioneers off to external sites.
//
//  Those rules do not apply to the public web build, where email sign-in and
//  card checkout are legitimate and useful. So rather than delete working
//  features to satisfy a rule that only governs one surface, we detect the
//  surface and narrow the app's behaviour there. Nothing is removed; the Pi
//  surface simply offers the Pi-native path only.
//
//  DETECTION
//  ─────────
//  Two independent signals, either of which is sufficient:
//
//    1. Hostname — anything under pinet.com is by definition the Pi surface.
//    2. User agent — a Pioneer may open the .vercel.app URL inside Pi Browser.
//       Host alone would miss that, and we would then show them a card-payment
//       button inside Pi Browser, which is exactly what the rules forbid.
//
//  Both checks fail *open* (non-Pi) only when neither signal is present. The
//  server-side enforcement in middleware.ts and the Stripe route does not rely
//  on the client agreeing: a request that reaches those is re-checked there.

/** Hosts that are, by definition, the Pi surface. */
const PI_HOST_SUFFIXES = [".pinet.com", ".minepi.com"] as const;

/** Pi Browser identifies itself in the UA string. */
const PI_UA_PATTERN = /PiBrowser/i;

/**
 * True when `host` is a Pi-served hostname.
 * Accepts a bare host or a `host:port` pair; the port is ignored.
 */
export function isPiHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const bare = host.split(":")[0].trim().toLowerCase();
  if (!bare) return false;
  return PI_HOST_SUFFIXES.some((s) => bare === s.slice(1) || bare.endsWith(s));
}

/** True when `userAgent` belongs to Pi Browser. */
export function isPiUserAgent(userAgent: string | null | undefined): boolean {
  return !!userAgent && PI_UA_PATTERN.test(userAgent);
}

/**
 * Server-side check. Pass the incoming request's headers.
 * Used by middleware.ts and by any route handler that must refuse a
 * non-Pi payment rail.
 */
export function isPiRequest(headers: Headers): boolean {
  const host = headers.get("x-forwarded-host") || headers.get("host");
  return isPiHost(host) || isPiUserAgent(headers.get("user-agent"));
}

/**
 * Client-side check. Safe to call during SSR, where it returns false —
 * callers that gate UI must therefore resolve it in an effect, not in
 * render, or they will hydrate against a different value than the server
 * produced. `usePiMode()` in components/pi-mode.tsx does this correctly.
 */
export function isPiClient(): boolean {
  if (typeof window === "undefined") return false;
  return (
    isPiHost(window.location?.hostname) ||
    isPiUserAgent(typeof navigator !== "undefined" ? navigator.userAgent : "")
  );
}
