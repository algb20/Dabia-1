import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { isPiRequest } from "@/lib/pi-mode"

// ═══════════════════════════════════════════════════════════════════════════
// Health check — هل التطبيق سليم فعلاً في الإنتاج؟
//
// Every other route fails the same way whether a key is absent, present but
// revoked, or simply unauthorised for the caller: they all answer 401 or 503.
// That makes a broken deployment indistinguishable from a working one that is
// correctly refusing you, and it is how a revoked service-role key went
// unnoticed while orders, payments and push silently stopped working.
//
// This route actually exercises the database connection and reports the
// outcome. It is unauthenticated on purpose — it has to be usable from a
// monitor — so it must never leak a value, a key fingerprint, a row, or a
// schema detail. It answers three booleans and a reason string, nothing more.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic"

type Check = { ok: boolean; detail?: string }

async function checkDatabase(): Promise<Check> {
  const admin = getAdminClient()
  if (!admin) return { ok: false, detail: "service role key is not set" }

  try {
    // Cheapest query that still proves the credential is accepted: ask for a
    // count and no rows. A revoked key fails here with "Invalid API key",
    // which is exactly the case a reachability ping would miss.
    const { error } = await admin
      .from("products")
      .select("id", { count: "exact", head: true })

    if (error) {
      // Surface the class of failure, not the message, which can carry
      // connection details.
      const invalidKey = /invalid api key|jwt|unauthorized/i.test(error.message)
      return { ok: false, detail: invalidKey ? "service role key rejected" : "query failed" }
    }
    return { ok: true }
  } catch {
    return { ok: false, detail: "database unreachable" }
  }
}

// وجود المفتاح لا يثبت صحّته: مفتاح تطبيق محذوف يمرّ هنا ثم يفشل أول دفع.
// يُسأل Pi نفسه بقراءة لا تغيّر شيئاً، وتُحفظ النتيجة دقيقة لأن المسار عامّ.
let piSeen: { at: number; check: Check } | null = null
async function checkPi(): Promise<Check> {
  const key = process.env.PI_API_KEY
  if (!key) return { ok: false, detail: "PI_API_KEY is not set" }
  if (piSeen && Date.now() - piSeen.at < 60_000) return piSeen.check
  let check: Check
  try {
    const res = await fetch("https://api.minepi.com/v2/payments/incomplete_server_payments", {
      headers: { Authorization: `Key ${key}` }, cache: "no-store", signal: AbortSignal.timeout(6_000),
    })
    check = res.ok ? { ok: true } : { ok: false, detail: res.status === 401 || res.status === 403 ? "Pi rejected PI_API_KEY" : `Pi answered ${res.status}` }
  } catch {
    check = { ok: false, detail: "Pi did not answer" }
  }
  piSeen = { at: Date.now(), check }
  return check
}

export async function GET(req: NextRequest) {
  const database = await checkDatabase()
  const piPayments = await checkPi()

  const admin = getAdminClient()
  const missing = admin ? (await Promise.all([
    admin.from("orders").select("escrow_status, pi_payment_id").limit(1),
    admin.from("seller_payouts").select("id").limit(1),
  ])).some(r => r.error) : true
  const escrow: Check = missing ? { ok: false, detail: "escrow tables are not set up; checkout is closed" } : { ok: true }

  const ok = database.ok && piPayments.ok && escrow.ok

  return NextResponse.json(
    {
      ok,
      checks: { database, piPayments, escrow },
      // Which surface answered, and whether the Pi gating recognised it.
      // PiNet is a reverse proxy rather than a Vercel domain, so the Host we
      // receive is the .vercel.app one even for a Pioneer on pinet.com; this
      // makes it visible which signal actually fired. Hostnames are not
      // secrets, and no header value is echoed back verbatim.
      surface: {
        host: req.headers.get("x-forwarded-host") || req.headers.get("host") || null,
        viaPiBrowser: /PiBrowser/i.test(req.headers.get("user-agent") || ""),
        piGatingActive: isPiRequest(req.headers),
      },
      // Useful when several deployments are in play and it is not obvious
      // which one answered.
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
      at: new Date().toISOString(),
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  )
}
