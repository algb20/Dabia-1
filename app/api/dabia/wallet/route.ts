// ═══════════════════════════════════════════════════════════════════════════
// Wallet API — قراءة رصيد المستخدم لنفسه فقط.
//
// عمود users.wallet_balance لم يعد مقروءاً من العميل (مُنع عن anon/authenticated
// على مستوى الأعمدة) لأنه كان يكشف رصيد Pi لكل مستخدم للعموم. الرصيد يُقرأ الآن
// حصراً من هنا بمصادقة مزدوجة (Supabase JWT أو رمز Pi)، والهوية تُشتقّ من الرمز
// لا من الجسم — فلا يمكن قراءة رصيد شخص آخر.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"

export async function POST(req: NextRequest) {
  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ error: "Not configured" }, { status: 503 })

  const meId = await resolveUserId(req, admin)
  if (!meId) return NextResponse.json({ balance: 0 }, { status: 401 })

  const me = Number(meId)
  const [{ data }, { data: held }, { data: outs }] = await Promise.all([
    admin.from("users").select("wallet_balance").eq("id", me).maybeSingle(),
    admin.from("orders").select("total_price").eq("seller_user_id", me).eq("escrow_status", "held").not("pi_payment_id", "is", null),
    admin.from("seller_payouts").select("amount, status").or(`payee_user_id.eq.${me},and(payee_user_id.is.null,seller_user_id.eq.${me})`),
  ])
  const sum = (rows: any[] | null, k: string) => Math.round((rows ?? []).reduce((n, r) => n + Number(r[k] || 0), 0) * 1e7) / 1e7
  return NextResponse.json({
    balance: (data as any)?.wallet_balance ?? 0,
    // ما يصل إلى محفظة Pi مباشرة: محجوز حتى الاستلام، ثم في الطريق، ثم وصل.
    earnings: { held: sum(held, "total_price"), onTheWay: sum((outs ?? []).filter((o) => o.status !== "settled"), "amount"), sent: sum((outs ?? []).filter((o) => o.status === "settled"), "amount") },
  })
}
