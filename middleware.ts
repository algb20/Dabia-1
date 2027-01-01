import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isPiRequest } from "@/lib/pi-mode";

// ═══════════════════════════════════════════════════════════════════════════════
//  Keeping the Pi surface inside the Pi ecosystem
// ═══════════════════════════════════════════════════════════════════════════════
//
//  This used to also gate /login, /register, /forgot-password and
//  /find-account, because those offered email and password authentication,
//  which the Mainnet Listing Requirements prohibit. They are no longer gated
//  because the prohibited mechanism was removed instead: /login and /register
//  now authenticate through Pi and nothing else, and the two recovery routes —
//  which existed only to reset a password — are gone. A compliant route needs
//  no gate, on either surface.
//
//  What remains is the one judgement call rather than a flat rule. Dabia
//  Discover is a price-comparison surface whose offer links lead to Amazon and
//  AliExpress. It is same-origin, so not a redirect in the technical sense,
//  but the listing guide singles out apps "simply acting as funnels to
//  external platforms", and that is a fair reading of a page whose purpose is
//  to hand the visitor to an outside store. Pi's own wording is that
//  redirection is "evaluated on a case-by-case basis, based on their absolute
//  necessity" — Discover is not necessary to the Pi app, so it is excluded
//  there rather than argued over.
//
//  It is excluded whole rather than left half-working: shipping a Discover
//  page whose buy buttons were dead would fail the separate requirement that
//  "All interactive elements should function correctly". Discover stays
//  complete on the public web, which is where its search traffic and
//  affiliate revenue come from in any case.
//
//  Runs in middleware so the pages stay statically prerendered for everyone
//  else; reading headers inside a page would opt the whole route out of
//  static rendering for every visitor, Pi or not.

// نطاق التطبيق التجريبي (Testnet): صفحته الأولى هي صفحة الدفعات التجريبية وحدها.
const TESTNET_HOST = "dabia-testnet.vercel.app";

const OFF_PLATFORM_ROUTES = ["/discover"];

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/" || path === "/validation-key.txt") {
    if (request.headers.get("host") !== TESTNET_HOST) return NextResponse.next();
    const to = request.nextUrl.clone();
    to.pathname = path === "/" ? "/testnet" : "/api/testnet-pay/key";
    return NextResponse.rewrite(to);
  }
  if (!isPiRequest(request.headers)) return NextResponse.next();

  const { pathname } = request.nextUrl;
  const blocked = OFF_PLATFORM_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  if (blocked) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";

    // Verified against a production build: Next emits this as a relative
    // `Location: /`, so the browser resolves it against whatever origin it
    // asked for. A Pioneer on <app>.pinet.com therefore stays on pinet.com
    // and is never handed to the .vercel.app origin — which would itself have
    // been the kind of off-platform redirect this middleware exists to stop.

    // 307: a surface-dependent routing decision, not a permanent move. A 308
    // would be cached by the browser and would then wrongly suppress the same
    // route on the public web build.
    return NextResponse.redirect(url, 307);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/validation-key.txt", "/discover/:path*"],
};
