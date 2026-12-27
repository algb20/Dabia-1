import { ImageResponse } from "next/og"

// ═══════════════════════════════════════════════════════════════════════════
// صورة المعاينة عند مشاركة رابط التطبيق
//
// The metadata declared twitter.card = "summary_large_image" but shipped no
// image, so every share of a Dabia link rendered an empty card. That matters
// more than usual here: the hackathon asks for preview images, and its
// community-engagement half is decided by people passing the link around.
//
// Generated rather than committed as a PNG so the wordmark, palette and
// tagline cannot drift from the app — brass #d3ad57 on the near-black the
// app actually uses, no Pi branding and no Pi colours anywhere in it.
// ═══════════════════════════════════════════════════════════════════════════

export const runtime = "edge"
export const alt = "Dabia — shop and sell in a short-video feed, and pay in Pi"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 90px",
          background: "linear-gradient(135deg, #0b0f0e 0%, #121a18 55%, #0d1413 100%)",
          fontFamily: "sans-serif",
        }}
      >
        {/* Brass seal + wordmark */}
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <div
            style={{
              width: 72,
              height: 72,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 20,
              background: "linear-gradient(145deg, #e9dcb2 0%, #d3ad57 48%, #a87f32 100%)",
              color: "#11100c",
              fontSize: 40,
              fontWeight: 900,
            }}
          >
            D
          </div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 900, color: "#f5f3ee", letterSpacing: -1.5 }}>
            Dabia
          </div>
        </div>

        <div
          style={{
            display: "flex",
            marginTop: 38,
            fontSize: 44,
            lineHeight: 1.25,
            fontWeight: 700,
            color: "#e8e5dd",
            maxWidth: 940,
          }}
        >
          Shop and sell in a short-video feed
        </div>

        <div
          style={{
            display: "flex",
            marginTop: 18,
            fontSize: 28,
            lineHeight: 1.45,
            color: "#9aa5a1",
            maxWidth: 900,
          }}
        >
          Discover products, compare prices across stores, and pay in Pi — with
          every order held in escrow until it arrives.
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 44 }}>
          <div
            style={{
              display: "flex",
              padding: "10px 20px",
              borderRadius: 999,
              background: "rgba(211,173,87,0.12)",
              border: "1px solid rgba(211,173,87,0.35)",
              color: "#d3ad57",
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            Escrow protected
          </div>
          <div
            style={{
              display: "flex",
              padding: "10px 20px",
              borderRadius: 999,
              background: "rgba(45,212,191,0.10)",
              border: "1px solid rgba(45,212,191,0.28)",
              color: "#5eead4",
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            Verified sellers
          </div>
        </div>
      </div>
    ),
    size,
  )
}
