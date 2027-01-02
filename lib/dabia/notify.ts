// ═══════════════════════════════════════════════════════════════════════════
// إشعارات الأحداث المالية — server-only
//
// ── لماذا ─────────────────────────────────────────────────────────────────
// Escrow now moves money on its own: an order marked delivered releases to
// the seller after seven days, and an order never shipped refunds the buyer
// after ten. Both were silent. Someone's money changed hands and nobody was
// told, which is the part of an automatic system people are right to
// distrust — and it made the countdown shown on the order the only warning,
// visible only to whoever happened to open the app.
//
// The same was true of the manual events. A buyer confirming receipt paid
// the seller without telling them. A dispute arrived in the seller's list
// with no signal that it was there.
//
// ── قاعدة ─────────────────────────────────────────────────────────────────
// Never let a notification failure break the thing it is reporting. Money
// movement is the operation; telling someone about it is a courtesy that
// must not be able to roll it back. Every call here swallows its errors by
// design, and the callers do not await a result they would act on.
// ═══════════════════════════════════════════════════════════════════════════
import type { SupabaseClient } from "@supabase/supabase-js"
import { pushTo } from "@/lib/dabia/push"

export type NotifyKind = "payment" | "order" | "refund" | "dispute" | "deal" | "new_arrival" | "account"

export interface NotifyInput {
  userId: number | string
  kind: NotifyKind
  title: string
  body: string
  /** صفحة داخل التطبيق تُفتح عند اللمس. */
  link?: string
}

/**
 * يُدرج إشعاراً واحداً. لا يرمي أبداً.
 */
export async function notify(admin: SupabaseClient, n: NotifyInput): Promise<void> {
  try {
    const userId = Number(n.userId)
    if (!Number.isFinite(userId)) return
    await admin.from("notifications").insert({
      user_id: userId,
      type:    n.kind,
      title:   n.title.slice(0, 120),
      body:    n.body.slice(0, 400),
      link:    n.link ?? null,
    })
    await pushTo(admin, userId, n.title, n.body, n.link)
  } catch {
    // مقصود: الإشعار مجاملة، لا يُسقط العملية التي يُبلّغ عنها
  }
}

/** عدّة إشعارات دفعةً واحدة، بنفس الضمانة. */
export async function notifyMany(admin: SupabaseClient, list: NotifyInput[]): Promise<void> {
  if (!list.length) return
  try {
    const rows = list
      .filter((n) => Number.isFinite(Number(n.userId)))
      .map((n) => ({
        user_id: Number(n.userId),
        type:    n.kind,
        title:   n.title.slice(0, 120),
        body:    n.body.slice(0, 400),
        link:    n.link ?? null,
      }))
    if (rows.length) await admin.from("notifications").insert(rows)
    await Promise.allSettled(list.slice(0, 50).map((n) => pushTo(admin, Number(n.userId), n.title, n.body, n.link)))
  } catch {
    /* كما أعلاه */
  }
}

/** صياغة موحّدة لمبلغ Pi في نصّ الإشعار. */
export function pi(amount: number | string | null | undefined): string {
  const n = Number(amount)
  return Number.isFinite(n) ? `${n}π` : "the payment"
}
