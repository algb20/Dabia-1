// لوحة الإدارة — كل قراءة وكل قرار يمرّ من هنا بعد التحقّق من حساب المشرف.
import { NextRequest, NextResponse } from "next/server"
import { adminId } from "@/lib/dabia/admins"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { notify, pi } from "@/lib/dabia/notify"
import { callerKey, rateLimit, tooMany } from "@/lib/dabia/rate-limit"

const ok = (v: object = {}) => NextResponse.json({ ok: true, ...v })
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status })

export async function POST(req: NextRequest) {
  const gate = rateLimit(`admin:${callerKey(req)}`, 60, 60_000)
  if (!gate.ok) return tooMany(gate.retryAfter)
  const admin = getAdminClient()
  if (!admin) return fail(503, "Not configured")
  const me = await adminId(req, admin)
  const b = await req.json().catch(() => ({}) as any)
  if (b?.action === "me") return ok({ admin: !!me })
  if (!me) return fail(403, "Admin access only")
  const now = new Date().toISOString()

  switch (b?.action) {
    case "overview": {
      const [pending, reports, withdrawals, brands, disputes, stuck] = await Promise.all([
        admin.from("users").select("id, username, emall, role, status, created_at, store_name, country, website_url, pi_uid").eq("status", "pending").order("created_at", { ascending: false }).limit(200),
        admin.from("content_reports").select("*").not("status", "in", "(actioned,dismissed)").order("created_at", { ascending: false }).limit(100),
        admin.from("withdrawal_requests").select("*").eq("status", "pending").order("created_at", { ascending: true }).limit(100),
        admin.from("brand_applications").select("*").eq("status", "pending").order("created_at", { ascending: true }).limit(100),
        admin.from("order_disputes").select("id, order_id, reason, description, resolution_note, created_at").eq("status", "open").order("created_at", { ascending: true }).limit(100),
        admin.from("payment_intents").select("pi_payment_id, kind, amount, user_id, failure, created_at").eq("status", "open").not("failure", "is", null).limit(50),
      ])
      const ids = (disputes.data ?? []).map((d) => d.order_id)
      const { data: orders } = ids.length ? await admin.from("orders").select("id, product_name, total_price, status, escrow_status").in("id", ids) : { data: [] as any[] }
      return ok({
        pending: pending.data ?? [], reports: reports.data ?? [], withdrawals: withdrawals.data ?? [], brands: brands.data ?? [], stuck: stuck.data ?? [],
        disputes: (disputes.data ?? []).map((d) => ({ ...d, order: orders?.find((o) => o.id === d.order_id) ?? null })),
      })
    }

    case "userStatus": {
      if (!["active", "suspended"].includes(b.status)) return fail(400, "Unknown status")
      const { data, error } = await admin.from("users").update({ status: b.status }).eq("id", Number(b.userId)).eq("status", "pending").select("id").maybeSingle()
      return error || !data ? fail(409, "This account was already reviewed.") : ok()
    }

    case "brandReview": {
      const status = b.approve === true ? "approved" : "rejected"
      const note = String(b.note ?? "").trim().slice(0, 300) || null
      const { data } = await admin.from("brand_applications").update({ status, review_note: note, reviewed_by: Number(me), reviewed_at: now })
        .eq("user_id", Number(b.userId)).eq("status", "pending").select("user_id, brand_name").maybeSingle()
      if (!data) return fail(409, "This application was already reviewed.")
      await notify(admin, {
        userId: data.user_id, kind: "account", link: "/?tab=business",
        title: status === "approved" ? "Your brand was approved" : "Your brand application was not approved",
        body: status === "approved" ? `${data.brand_name} can now activate the Official Brand plan.` : note || "You can correct the details and apply again.",
      })
      return ok()
    }

    // البائع لا يحكم في نزاع على طلبه، فكان النزاع المختلَف عليه يبقى معلّقاً بلا حَكَم.
    case "disputeSettle": {
      const to = b.outcome === "refund" ? "buyer" : b.outcome === "release" ? "seller" : null
      if (!to) return fail(400, "Unknown outcome")
      const { data: d } = await admin.from("order_disputes").select("id, order_id, status").eq("id", Number(b.disputeId)).maybeSingle()
      if (!d || d.status !== "open") return fail(409, "This dispute is already settled.")
      const { data: o } = await admin.from("orders").select("id, user_id, seller_user_id, total_price, escrow_status, product_name").eq("id", d.order_id).maybeSingle()
      if (!o || o.escrow_status !== "held") return fail(409, "The payment for this order is no longer held.")
      // المستحَقّ يُسجَّل قبل أن يُقال إنّ المال تحرّك — نفس قاعدة بقيّة المسارات.
      const payee = to === "buyer" ? o.user_id : null
      const { error } = await admin.from("seller_payouts").insert({
        order_id: o.id, seller_user_id: o.seller_user_id, payee_user_id: payee, amount: o.total_price,
        status: "pending", reason: to === "buyer" ? "dispute_refund" : "dispute_release",
      })
      if (error?.code === "23505") {
        // محاولة سابقة توقّفت بعد التسجيل: يُقبل الصفّ نفسه فقط إن كان للطرف ذاته.
        const { data: row } = await admin.from("seller_payouts").select("payee_user_id").eq("order_id", o.id).maybeSingle()
        if (String(row?.payee_user_id ?? "") !== String(payee ?? "")) return fail(409, "This order already has a payment queued to the other side.")
      } else if (error) return fail(503, "Could not queue the payment, so it stays held. Try again.")
      const { data: moved } = await admin.from("orders").update({
        escrow_status: to === "buyer" ? "refunded" : "released", status: to === "buyer" ? "cancelled" : "delivered",
        escrow_released_at: now, updated_at: now, tracking_note: to === "buyer" ? "Refunded after review" : "Released to the seller after review",
      }).eq("id", o.id).eq("escrow_status", "held").select("id").maybeSingle()
      if (!moved) return fail(409, "The payment for this order is no longer held.")
      const note = String(b.note ?? "").trim().slice(0, 500)
      await admin.from("order_disputes").update({
        status: to === "buyer" ? "refunded" : "resolved", resolved_at: now,
        resolution_note: `Dabia review: ${note || (to === "buyer" ? "refund to the buyer" : "release to the seller")}`,
      }).eq("id", d.id)
      for (const userId of [o.user_id, o.seller_user_id]) if (userId != null) await notify(admin, {
        userId, kind: to === "buyer" ? "refund" : "payment", link: userId === o.user_id ? "/orders" : "/orders/seller", title: "Dispute settled by Dabia",
        body: `${pi(o.total_price)} for "${o.product_name ?? `order #${o.id}`}" goes ${to === "buyer" ? "back to the buyer" : "to the seller"}.`,
      })
      return ok()
    }

    case "reportResolve": {
      if (!["actioned", "dismissed"].includes(b.status)) return fail(400, "Unknown status")
      const { data: r } = await admin.from("content_reports").select("*").eq("id", Number(b.reportId)).maybeSingle()
      if (!r) return fail(404, "Report not found")
      if (b.remove === true) {
        const id = Number(r.target_id)
        const q = r.target_type === "post" ? admin.from("posts").delete().eq("id", id)
          : r.target_type === "product" ? admin.from("products").update({ active: false }).eq("id", id)   // الطلبات القديمة تشير إليه فلا يُحذف
          : r.target_type === "user" ? admin.from("users").update({ status: "suspended" }).eq("id", id) : null
        const { error } = q ? await q : { error: { message: "unknown target" } }
        if (error) return fail(502, "Could not remove the content.")
      }
      const { error } = await admin.from("content_reports").update({ status: b.status }).eq("id", r.id)
      return error ? fail(502, "Could not save this.") : ok()
    }

    case "withdrawalClose": {
      const paid = b.status === "paid"
      if (!paid && b.status !== "rejected") return fail(400, "Unknown status")
      const txid = String(b.txid ?? "").trim().slice(0, 120)
      if (paid && !txid) return fail(400, "Enter the Pi transaction ID.")
      const { data: w } = await admin.from("withdrawal_requests").update({ status: b.status, pi_tx_id: txid || null, processed_at: now })
        .eq("id", Number(b.requestId)).eq("status", "pending").select("id, user_id, amount").maybeSingle()
      if (!w) return fail(409, "This request was already closed.")
      if (!paid) {
        // الرصيد خُصم عند الطلب، فيُعاد. المقارنة بالقيمة المقروءة تمنع ضياع تعديل متزامن.
        for (let i = 0; i < 5; i++) {
          const { data: u } = await admin.from("users").select("wallet_balance").eq("id", w.user_id).maybeSingle()
          const was = u?.wallet_balance ?? 0
          const { data: done } = await admin.from("users").update({ wallet_balance: Number(was) + Number(w.amount) }).eq("id", w.user_id).eq("wallet_balance", was).select("id").maybeSingle()
          if (done) return ok()
        }
        await admin.from("withdrawal_requests").update({ status: "pending", processed_at: null }).eq("id", w.id)
        return fail(502, "Could not return the amount. Try again.")
      }
      return ok()
    }
  }
  return fail(400, "Unknown action")
}
