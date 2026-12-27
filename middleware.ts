import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isPiRequest } from "@/lib/pi-mode";

// ═══════════════════════════════════════════════════════════════════════════════
//  Server-side enforcement of the Pi Mainnet Listing Requirements
// ═══════════════════════════════════════════════════════════════════════════════
//
//  "Apps must integrate Pi's Authentication SDK for user logins. Other login
//   methods, such as email or third-party accounts, are prohibited."
//
//  Hiding the sign-in buttons in the UI is not enough: the pages remain
//  addressable, and a reviewer who types /login would find an email form on a
//  listed app. So on the Pi surface these routes do not resolve at all — they
//  redirect to the app root, where Pi authentication runs automatically.
//
//  The same routes stay fully available on the public web build, which the
//  listing rules do not govern. Nothing is deleted; it is reachable at
//  dabia-app.vercel.app exactly as before.
//
//  Runs in middleware rather than in each page so that the pages themselves
//  stay statically prerendered — reading headers inside a page would opt the
//  whole route out of static rendering for every visitor, Pi or not.

/**
 * Routes that must not resolve on the Pi surface.
 *
 *  • Email auth — "Other login methods, such as email or third-party
 *    accounts, are prohibited."
 *
 *  • /discover — Dabia Discover is a price-comparison surface whose offer
 *    links lead to Amazon and AliExpress. Same-origin, so not a redirect in
 *    the technical sense, but the listing guide singles out apps "simply
 *    acting as funnels to external platforms", and that is a fair reading of
 *    a page whose purpose is to hand the visitor off to an outside store. It
 *    is excluded from the Pi surface rather than left half-working: shipping
 *    a Discover page with dead buy buttons would fail the separate
 *    requirement that "All interactive elements should function correctly".
 *    Discover stays whole on the public web, which is where its search
 *    traffic and affiliate revenue come from in any case.
 */
const EMAIL_AUTH_ROUTES = [
  "/login",
  "/register",
  "/forgot-password",
  "/find-account",
];

const OFF_PLATFORM_ROUTES = ["/discover"];

export function middleware(request: NextRequest) {
  if (!isPiRequest(request.headers)) return NextResponse.next();

  const { pathname } = request.nextUrl;
  const blocked = [...EMAIL_AUTH_ROUTES, ...OFF_PLATFORM_ROUTES].some(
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

    // 307: this is a surface-dependent routing decision, not a permanent move.
    // A 308 would be cached by the browser and would then wrongly suppress the
    // same route on the public web build.
    return NextResponse.redirect(url, 307);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/login/:path*",
    "/register/:path*",
    "/forgot-password/:path*",
    "/find-account/:path*",
    "/discover/:path*",
  ],
};
