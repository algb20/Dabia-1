import { NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"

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

export async function GET() {
  const database = await checkDatabase()
  const piPayments: Check = process.env.PI_API_KEY
    ? { ok: true }
    : { ok: false, detail: "PI_API_KEY is not set" }

  const ok = database.ok && piPayments.ok

  return NextResponse.json(
    {
      ok,
      checks: { database, piPayments },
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
