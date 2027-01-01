import type React from "react";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { APP_CONFIG } from "@/lib/app-config";
import TranslationProvider from "@/components/translation-provider";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

const appName = APP_CONFIG.NAME;
const appDescription = APP_CONFIG.DESCRIPTION;

// The app shipped with no typeface of its own: `font-sans` fell through to
// whatever the device happened to have, so the same screen rendered in Roboto
// on one phone and in a system UI face on another. Inter is self-hosted by
// next/font — no request to Google at runtime, no layout shift, and the
// numerals are the reason to pick it here: `tabular-nums` keeps prices from
// jittering as they change, which is the kind of detail that separates a shop
// that looks finished from one that does not.
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://dabia-app.vercel.app"),
  // The app name carries no "Pi". Pi's trademark policy allows an app name to
  // include "Pi" only under a signed Trademark Licensing Agreement, so the
  // product is simply "Dabia". Describing what it does — that it runs on Pi —
  // is permitted, and the description below does exactly that.
  title: "Dabia — Smart Social Commerce",
  description: appDescription,
  alternates: { canonical: "/" },
  manifest: "/manifest.json",
  // تحقّق ملكية الموقع — محرّكات البحث وشبكات الإحالة
  verification: {
    google: "DJjXUtMLHnsInNQ_E37lpFua6hXuAGDGMXKZTsdXpC4",
  },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/icon-light-32x32.png', sizes: '32x32', type: 'image/png' }],
    apple: '/apple-icon.png',
  },
  other: {
    "verify-admitad": "36227c19ef",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: appName,
  },
  openGraph: {
    type: "website",
    title: appName,
    description: appDescription,
  },
  twitter: {
    card: "summary_large_image",
    title: appName,
    description: appDescription,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html translate="no" lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* يطبَّق فوراً قبل أي رسم — يمنع الوميض ويضمن ثبات الوضع المحفوظ عند كل فتح للتطبيق */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                try {
                  // Light by default. The app opened dark, which suited the
                  // old palette but not a shop: the stores people compare this
                  // to are light, and photography reads better on paper than
                  // on charcoal. Dark stays a first-class choice in Settings.
                  var t = localStorage.getItem("dabia_theme") || "light";
                  var dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
                  document.documentElement.classList.toggle("dark", dark);
                } catch (e) {}
              })();
            `,
          }}
        />
        {/* Marks the document as the Pi surface BEFORE first paint, so the CSS
            rule on `.pi-only-hide` suppresses email sign-in and card checkout
            with no visible frame in between. React gates the same affordances
            a moment later; this only removes the flash. Kept in sync with
            lib/pi-mode.ts — change the host list in both places. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                var isPiHost = function (h) {
                  return /(^|\\.)(pinet|minepi)\\.com$/.test((h || "").toLowerCase());
                };
                try {
                  var pi = isPiHost(location.hostname) ||
                           /PiBrowser/i.test(navigator.userAgent || "");

                  // PiNet embeds the app rather than proxying it, and it is
                  // reachable from any browser, so neither the host nor the
                  // UA fires for someone opening it through PiNet on desktop.
                  if (!pi && window.top !== window.self) {
                    var a = location.ancestorOrigins;
                    if (a && a.length) {
                      for (var i = 0; i < a.length; i++) {
                        try { if (isPiHost(new URL(a[i]).hostname)) { pi = true; break; } } catch (e) {}
                      }
                    } else if (document.referrer) {
                      try { pi = isPiHost(new URL(document.referrer).hostname); } catch (e) {}
                    }
                  }

                  if (pi) document.documentElement.setAttribute("data-pi", "1");
                } catch (e) {}
              })();
            `,
          }}
        />
        {/* Pi Network SDK — ضروري ليتوفّر window.Pi داخل Pi Browser. بدونه لا يعمل
            تسجيل الدخول بمعرّف Pi ولا مدفوعات Pi إطلاقاً. يُحمَّل مبكراً ثم يُهيّأ. */}
        <script src="https://sdk.minepi.com/pi-sdk.js" async />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                function initPi(){ try { if (window.Pi) { window.Pi.init({ version: "2.0", sandbox: false }); } } catch (e) {} }
                if (window.Pi) { initPi(); }
                else { window.addEventListener("load", function(){ setTimeout(initPi, 300); }); }
              })();
            `,
          }}
        />
      </head>
      <body className="font-sans">
        <TranslationProvider>{children}</TranslationProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
