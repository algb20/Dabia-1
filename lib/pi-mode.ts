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
  if (isPiHost(host) || isPiUserAgent(headers.get("user-agent"))) return true;

  // Defence in depth for the PiNet embed on a desktop browser, where neither
  // of the above fires. Only the document request that PiNet itself initiates
  // carries a pinet referrer — in-app navigation after that is client-side
  // routed and never reaches the server, which the React and CSS gating
  // covers instead.
  const referer = headers.get("referer");
  if (referer) {
    try {
      if (isPiHost(new URL(referer).hostname)) return true;
    } catch {
      /* malformed Referer — ignore */
    }
  }
  return false;
}

/**
 * True when the page is embedded by PiNet.
 *
 * PiNet does not attach <app>.pinet.com to our deployment as a domain and
 * does not forward its own Host — verified against production, where a
 * request to the pinet hostname is answered by PiNet's own shell. It wraps
 * the app instead, so the request that actually reaches us carries the
 * .vercel.app host and whatever user agent the visitor is using.
 *
 * That matters because PiNet's whole purpose is "Browse Pi Network apps in
 * any browser": somebody — a reviewer, for instance — can open the app
 * through PiNet in desktop Chrome, where neither the host nor the UA check
 * fires, and would then be shown the email sign-in and card-checkout
 * controls that a listed Pi app must not offer. The embedding itself is the
 * missing signal.
 */
function isEmbeddedByPi(): boolean {
  if (typeof window === "undefined") return false;
  try {
    // Not framed at all, so there is nothing to inspect.
    if (window.top === window.self) return false;

    // ancestorOrigins is the reliable reading where it exists (Chromium,
    // WebKit) and is unaffected by referrer policy.
    const ancestors = window.location?.ancestorOrigins;
    if (ancestors && ancestors.length > 0) {
      for (let i = 0; i < ancestors.length; i++) {
        try {
          if (isPiHost(new URL(ancestors[i]).hostname)) return true;
        } catch {
          /* not a parseable origin — ignore this entry */
        }
      }
      return false;
    }

    // Firefox has no ancestorOrigins; fall back to the referrer, which the
    // embedder sends on the initial navigation.
    if (document.referrer) {
      return isPiHost(new URL(document.referrer).hostname);
    }
  } catch {
    /* cross-origin access denied — treat as not-Pi and fall through */
  }
  return false;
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
    isPiUserAgent(typeof navigator !== "undefined" ? navigator.userAgent : "") ||
    isEmbeddedByPi()
  );
}
