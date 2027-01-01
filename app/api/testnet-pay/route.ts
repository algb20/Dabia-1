// GET: كم محفظة وصلتها دفعة تجريبية. POST: يدفع لصاحب رمز Pi نفسه، لا لعنوان يُرسَل في الطلب.
import { NextRequest, NextResponse } from "next/server"
import { piMeFromToken } from "@/lib/dabia/pi-platform"
import { callerKey, rateLimit, tooMany } from "@/lib/dabia/rate-limit"
import { NEEDED, paidWallets, payTestUser, testnetReady } from "@/lib/dabia/testnet-pay"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET() {
  const ready = testnetReady()
  return NextResponse.json({ ready, needed: NEEDED, wallets: ready ? (await paidWallets()).size : 0 })
}

export async function POST(req: NextRequest) {
  const gate = rateLimit(`testnet:${callerKey(req)}`, 5, 60_000)
  if (!gate.ok) return tooMany(gate.retryAfter)
  if (!testnetReady()) return NextResponse.json({ error: "The test wallet is not set up yet." }, { status: 503 })
  const me = await piMeFromToken(req.headers.get("X-Pi-Token") ?? "")
  if (!me) return NextResponse.json({ error: "Pi could not confirm who you are. Open this page in Pi Browser and try again." }, { status: 401 })
  try {
    const r = await payTestUser(me.uid)
    return r.ok ? NextResponse.json({ ...r, needed: NEEDED }) : NextResponse.json({ error: r.error }, { status: 502 })
  } catch (e) {
    console.error("[testnet-pay]", e instanceof Error ? e.message : e)
    return NextResponse.json({ error: "The test network did not answer. Try again in a minute." }, { status: 502 })
  }
}
