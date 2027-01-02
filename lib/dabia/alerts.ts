// تنبيهات المشترين: انخفاض السعر وعودة المخزون لمن حفظ المنتج، ومنتج جديد
// يطابق بحثاً محفوظاً. تُرسل مرّة عند الحدث نفسه، ولا تُسقط حفظ المنتج إن تعثّرت.
import type { SupabaseClient } from "@supabase/supabase-js"
import { notifyMany, type NotifyInput } from "@/lib/dabia/notify"

type Row = { id: number; name: string; price: number | string; stock: number | null; active?: boolean | null; seller_user_id: number | null }
const MAX = 500
const shown = (p: Row) => p.active !== false && (p.stock == null || Number(p.stock) > 0)

/** ما يستحقّ التنبيه بين حالتين، أو null. نقيّة ومختبرة. */
export function productNews(before: Row, after: Row): { kind: "deal" | "new_arrival"; title: string; body: string } | null {
  if (!shown(after)) return null
  const was = Number(before.price), now = Number(after.price)
  if (!shown(before)) return { kind: "new_arrival", title: "Back in stock", body: `"${after.name}" you saved is available again for ${now}π.` }
  // تغيير أقلّ من 1% ليس خبراً.
  if (now < was * 0.99) return { kind: "deal", title: `Price drop · ${Math.round((1 - now / was) * 100) || 1}% off`, body: `"${after.name}" you saved is now ${now}π (was ${was}π).` }
  return null
}

export async function alertSavers(admin: SupabaseClient, before: Row, after: Row): Promise<void> {
  try {
    const news = productNews(before, after)
    if (!news) return
    const { data } = await admin.from("saved_products").select("user_id").eq("product_id", String(after.id)).limit(MAX)
    const ids = new Set((data ?? []).map((r) => Number(r.user_id)).filter((id) => id !== Number(after.seller_user_id)))
    // تخفيض يتبعه رفع ثم تخفيض لا يُغرق المشتري: تنبيه واحد للمنتج في اليوم.
    const { data: recent } = await admin.from("notifications").select("user_id").eq("link", `/p/${after.id}`)
      .in("type", ["deal", "new_arrival"]).gt("created_at", new Date(Date.now() - 864e5).toISOString()).limit(MAX)
    for (const r of recent ?? []) ids.delete(Number(r.user_id))
    await notifyMany(admin, [...ids].map((userId): NotifyInput => ({ userId, ...news, link: `/p/${after.id}` })))
  } catch { /* مقصود */ }
}

export const matchesSearch = (s: { query: string; max_price: number | string | null }, p: { name: string; category?: string | null; price: number | string }): boolean => {
  const text = `${p.name} ${p.category ?? ""}`.toLowerCase()
  return s.query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w)) && (s.max_price == null || Number(p.price) <= Number(s.max_price))
}

export async function alertSearches(admin: SupabaseClient, p: Row & { category?: string | null }): Promise<void> {
  try {
    if (!shown(p)) return
    const { data } = await admin.from("saved_searches").select("id, user_id, query, max_price").neq("user_id", p.seller_user_id ?? 0).limit(2000)
    const hits = (data ?? []).filter((s) => matchesSearch(s, p)).slice(0, MAX)
    if (!hits.length) return
    const byUser = new Map(hits.map((s) => [Number(s.user_id), s]))
    await notifyMany(admin, [...byUser].map(([userId, s]): NotifyInput => ({
      userId, kind: "new_arrival", title: `New listing for "${s.query}"`, body: `"${p.name}" was just listed for ${Number(p.price)}π.`, link: `/p/${p.id}`,
    })))
    await admin.from("saved_searches").update({ notified_at: new Date().toISOString() }).in("id", hits.map((s) => s.id))
  } catch { /* مقصود */ }
}
