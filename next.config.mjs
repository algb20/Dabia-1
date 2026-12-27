/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    // لا يوجد إعداد ESLint في المشروع؛ تركه متجاهَلاً يتجنّب إضافة اعتماديات
    // غير ضرورية أثناء البناء دون أي تأثير فعلي.
    ignoreDuringBuilds: true,
  },
  typescript: {
    // فحص الأنواع مُفعَّل في البناء: أي خطأ TypeScript يوقف البناء بدل أن
    // يُشحن بصمت إلى الإنتاج (كان سابقاً true فيخفي أخطاء حقيقية).
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },

  // ── ترويسات الأمان ────────────────────────────────────────────────────
  // The app shipped with none of these. They are cheap, apply to every
  // route, and close off whole classes of attack that no amount of
  // application code can.
  //
  // Deliberately ABSENT: X-Frame-Options and CSP frame-ancestors. PiNet
  // serves a Pi app by embedding it — verified against production, where
  // the pinet hostname is answered by PiNet's own shell rather than
  // proxying to us — so forbidding framing would break the PiNet
  // integration that the hackathon requires. The app's own Pi-surface
  // detection relies on recognising that embed (lib/pi-mode.ts).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Stops a browser second-guessing a declared Content-Type, which
          // is how a user upload served as text becomes executable script.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Full URLs leak product and profile ids to any third party we
          // link out to; send only the origin across origins.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The app asks for geolocation itself; nothing needs the camera,
          // microphone or payment request API, so deny them outright.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), payment=(), usb=(), magnetometer=(), interest-cohort=()",
          },
          // Pi Browser and every modern browser honour this; it removes the
          // first plaintext request an attacker on the network could hijack.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ]
  },
}

export default nextConfig
