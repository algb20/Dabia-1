// أرقام متجر البائع من طلباته ومنتجاته الحقيقية — حساب نقيّ بلا شبكة.
export type InsightOrder = { user_id: number | null; product_id: number | null; product_name?: string | null; quantity?: number | null; total_price: number | string; escrow_status?: string | null; status?: string | null; created_at: string; ship_country?: string | null }
export type InsightProduct = { id: number; name: string; price: number | string; view_count?: number | null; stock?: number | null; active?: boolean | null }

const counts = (o: InsightOrder) => o.escrow_status === "held" || o.escrow_status === "released"
const sum = (l: InsightOrder[]) => Number(l.reduce((s, o) => s + Number(o.total_price || 0), 0).toFixed(4))

/** الأساسي للجميع: ما يحتاجه كل بائع ليدير متجره. */
export function basics(orders: InsightOrder[], products: InsightProduct[]) {
  const paid = orders.filter(counts)
  return {
    orders: paid.length,
    sales: sum(paid),
    held: sum(paid.filter((o) => o.escrow_status === "held")),
    views: products.reduce((s, p) => s + Number(p.view_count ?? 0), 0),
    toShip: paid.filter((o) => ["pending", "confirmed", "preparing"].includes(o.status ?? "")).length,
    low: products.filter((p) => p.active !== false && p.stock != null && Number(p.stock) <= 2).length,
  }
}

export function details(orders: InsightOrder[], products: InsightProduct[], now = Date.now()) {
  const paid = orders.filter(counts)
  const day = (t: number) => new Date(t).toISOString().slice(0, 10)
  const days = Array.from({ length: 30 }, (_, i) => ({ day: day(now - (29 - i) * 864e5), sales: 0, orders: 0 }))
  const byDay = new Map(days.map((d) => [d.day, d]))
  for (const o of paid) {
    const d = byDay.get(String(o.created_at).slice(0, 10))
    if (d) { d.sales = Number((d.sales + Number(o.total_price || 0)).toFixed(4)); d.orders++ }
  }
  const span = (from: number, to: number) => paid.filter((o) => { const t = Date.parse(o.created_at); return t > now - from * 864e5 && t <= now - to * 864e5 })
  const buyers = new Map<number, number>()
  for (const o of paid) if (o.user_id != null) buyers.set(o.user_id, (buyers.get(o.user_id) ?? 0) + 1)
  const places = new Map<string, number>()
  for (const o of paid) if (o.ship_country) places.set(o.ship_country, (places.get(o.ship_country) ?? 0) + 1)
  return {
    days,
    last30: sum(span(30, 0)), previous30: sum(span(60, 30)),
    average: paid.length ? Number((sum(paid) / paid.length).toFixed(2)) : 0,
    buyers: buyers.size, repeatBuyers: [...buyers.values()].filter((n) => n > 1).length,
    countries: [...places].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, orders]) => ({ name, orders })),
    products: products.map((p) => {
      const mine = paid.filter((o) => Number(o.product_id) === Number(p.id)), views = Number(p.view_count ?? 0)
      return { id: p.id, name: p.name, views, orders: mine.length, sales: sum(mine), rate: views ? Number((Math.min(1, mine.length / views) * 100).toFixed(1)) : null }
    }).sort((a, b) => b.sales - a.sales || b.views - a.views).slice(0, 10),
  }
}
