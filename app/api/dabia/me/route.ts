// ═══════════════════════════════════════════════════════════════════════════
// Private data — الرسائل والإشعارات والسحوبات
//
// كل ما هنا يخصّ المستخدم المُستدعي وحده، والهوية تُثبَت على الخادم لا تُؤخذ
// من الجسم.
//
// ── لماذا وُجد هذا المسار ───────────────────────────────────────────────────
// These lived in database functions that took the acting user's id as a
// parameter: dm_list_threads(p_me), get_notifications(p_me), and so on. Pi
// users hold no Supabase session, so auth.uid() is null inside the database
// and the functions had nothing to check p_me against — they simply believed
// it.
//
// Measured against production with nothing but the publishable key, which
// ships in every browser: passing p_me = 1 returned that user's message
// threads, complete with the other party's username and avatar, and their
// notifications, complete with order details. Iterating the id space reads
// the whole app's private correspondence. (The admin_* functions do check,
// and refused — so the gap was per-function, not global.)
//
// Identity here comes from a verified Pi token or a Supabase JWT, and every
// query is scoped to it. The RPCs stay as they are for now because they are
// the only writers of their tables and are reached through this route alone
// once the client is switched over; locking them down in the database is in
// db/lock-down-rpcs.sql, which needs a person to run it.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"
import { rateLimit, sharedRateLimit, callerKey, tooMany, LIMITS } from "@/lib/dabia/rate-limit"

export async function POST(req: NextRequest) {
  const gateKey = `me:${callerKey(req)}`
  const gate = rateLimit(gateKey, LIMITS.orderRead.limit, LIMITS.orderRead.windowMs)
  if (!gate.ok) return tooMany(gate.retryAfter)

  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ error: "Not configured" }, { status: 503 })

  const shared = await sharedRateLimit(admin as any, gateKey, LIMITS.orderRead.limit, LIMITS.orderRead.windowMs)
  if (shared && !shared.ok) return tooMany(shared.retryAfter)

  const meId = await resolveUserId(req, admin)
  if (!meId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const me = Number(meId)

  const body = await req.json().catch(() => ({} as any))

  switch (body?.action as string) {
    // ── الرسائل ────────────────────────────────────────────────────────────
    case "dmThreads": {
      const { data, error } = await admin.rpc("dm_list_threads", { p_me: me })
      return NextResponse.json({ threads: error ? [] : (data ?? []) })
    }

    case "dmUnread": {
      const { data } = await admin.rpc("dm_unread_count", { p_me: me })
      return NextResponse.json({ count: Number(data) || 0 })
    }

    case "dmOpen": {
      const other = Number(body.otherId)
      if (!Number.isFinite(other) || other === me) {
        return NextResponse.json({ error: "Invalid recipient" }, { status: 400 })
      }
      const { data, error } = await admin.rpc("dm_open_thread", { p_me: me, p_other: other })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ thread: data })
    }

    case "dmMessages": {
      // p_me is the caller's own id, established above — not whatever the
      // request body claimed. The function scopes the thread to it, so a
      // caller who is not a party to the thread gets nothing.
      const { data, error } = await admin.rpc("dm_get_messages", {
        p_thread: Number(body.threadId), p_me: me, p_after: body.after ?? null,
      })
      return NextResponse.json({ messages: error ? [] : (data ?? []) })
    }

    case "dmSend": {
      const text = String(body.text ?? "").trim()
      if (!text) return NextResponse.json({ error: "Empty message" }, { status: 400 })
      if (text.length > 4000) return NextResponse.json({ error: "Message too long" }, { status: 400 })
      const writeGate = rateLimit(`dm:${meId}`, LIMITS.write.limit, LIMITS.write.windowMs)
      if (!writeGate.ok) return tooMany(writeGate.retryAfter)

      const { data, error } = await admin.rpc("dm_send", {
        p_thread: Number(body.threadId), p_sender: me, p_text: text,
      })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ message: data })
    }

    case "dmMarkRead": {
      await admin.rpc("dm_mark_read", { p_thread: Number(body.threadId), p_me: me })
      return NextResponse.json({ ok: true })
    }

    // ── الإشعارات ──────────────────────────────────────────────────────────
    case "notifications": {
      const limit = Math.min(Math.max(Number(body.limit ?? 60), 1), 100)
      const { data, error } = await admin.rpc("get_notifications", { p_me: me, p_limit: limit })
      return NextResponse.json({ notifications: error ? [] : (data ?? []) })
    }

    case "notificationsUnread": {
      const { data } = await admin.rpc("notifications_unread", { p_me: me })
      return NextResponse.json({ count: Number(data) || 0 })
    }

    case "markNotificationsRead": {
      await admin.rpc("mark_notifications_read", { p_me: me })
      return NextResponse.json({ ok: true })
    }

    // ── السحوبات ───────────────────────────────────────────────────────────
    case "withdrawals": {
      const { data, error } = await admin.rpc("list_withdrawals", { p_user: me })
      return NextResponse.json({ withdrawals: error ? [] : (data ?? []) })
    }

    case "requestWithdrawal": {
      const amount = Number(body.amount)
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ error: "Invalid amount" }, { status: 400 })
      }
      // Tighter than an ordinary write: this one moves money out.
      const wGate = rateLimit(`withdraw:${meId}`, 3, 60_000)
      if (!wGate.ok) return tooMany(wGate.retryAfter)

      const { data, error } = await admin.rpc("request_withdrawal", { p_user: me, p_amount: amount })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ withdrawal: data })
    }

    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  }
}
