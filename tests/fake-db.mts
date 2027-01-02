// قاعدة صغيرة في الذاكرة تفهم استعلامات PostgREST التي يرسلها عميل Supabase، مع Pi
// مزيّف. المسارات المختبَرة هي المنشورة نفسها، والشبكة وحدها مستبدلة.
import { NextRequest } from "next/server"
export type Row = Record<string, any>
export const db: Record<string, Row[]> = {}
export const UNIQUE: Record<string, (r: Row) => string | null> = {
  push_subscriptions: (r) => r.endpoint,
  payment_intents: (r) => r.pi_payment_id, orders: (r) => r.pi_payment_id ?? null, pi_payments_in: (r) => r.pi_payment_id,
  product_offers: (r) => (["pending", "countered", "accepted"].includes(r.status) ? `${r.product_id}/${r.buyer_id}` : null),
  seller_coupons: (r) => `${r.seller_id}/${r.code}`, store_settings: (r) => String(r.seller_id), brand_applications: (r) => String(r.user_id),
  saved_searches: (r) => `${r.user_id}/${String(r.query).toLowerCase()}`, seller_payouts: (r) => String(r.order_id),
}
const DEFAULTS: Record<string, Row> = { payment_intents: { status: "open", discount: 0, details: {} }, product_offers: { status: "pending" }, seller_coupons: { active: true }, store_settings: { offers_on: true, paused_until: null } }
export const pi: { pays: Record<string, any>; approved: string[]; completed: string[]; cancelled: string[]; down: boolean } = { pays: {}, approved: [], completed: [], cancelled: [], down: false }
export const broken = new Set<string>()       // جداول يفشل الإدراج فيها
export const users: Record<string, string> = { buyer: "b", seller: "s", boss: "x" }

const cmp = (a: any, b: string) => { const x = Number(a), y = Number(b); return a != null && Number.isFinite(x) && Number.isFinite(y) && b !== "" ? x - y : String(a) < b ? -1 : String(a) > b ? 1 : 0 }
function test(v: any, cond: string): boolean {
  const not = cond.startsWith("not."); if (not) return !test(v, cond.slice(4))
  const i = cond.indexOf("."), op = cond.slice(0, i), x = cond.slice(i + 1)
  if (op === "is") return x === "null" ? v == null : String(v) === x
  if (op === "in") return x.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(v))
  if (v == null) return false
  if (op === "eq") return cmp(v, x) === 0; if (op === "neq") return cmp(v, x) !== 0
  if (op === "gt") return cmp(v, x) > 0; if (op === "gte") return cmp(v, x) >= 0; if (op === "lt") return cmp(v, x) < 0; if (op === "lte") return cmp(v, x) <= 0
  throw new Error(`unsupported filter ${cond}`)
}
const split = (s: string) => { const out: string[] = []; let d = 0, cur = ""; for (const c of s) { if (c === "(") d++; if (c === ")") d--; if (c === "," && !d) { out.push(cur); cur = "" } else cur += c } return [...out, cur] }
function group(r: Row, s: string, any: boolean): boolean {
  const res = split(s).map((p) => p.startsWith("and(") ? group(r, p.slice(4, -1), false) : p.startsWith("or(") ? group(r, p.slice(3, -1), true) : test(r[p.slice(0, p.indexOf("."))], p.slice(p.indexOf(".") + 1)))
  return any ? res.some(Boolean) : res.every(Boolean)
}
const META = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"])
let seq = 1000
const json = (v: unknown, status = 200, h: Record<string, string> = {}) => new Response(v === undefined ? null : JSON.stringify(v), { status, headers: { "content-type": "application/json", ...h } })

globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = new URL(String(input?.url ?? input)), m = (init.method ?? "GET").toUpperCase(), h = new Headers(init.headers ?? {}), body = init.body ? JSON.parse(init.body) : null
  if (url.hostname.includes("minepi")) {
    if (pi.down) return json({}, 500)
    if (url.pathname.endsWith("/me")) { const uid = (h.get("authorization") ?? "").replace("Bearer ", ""); return users[uid] || uid in users ? json({ uid, username: uid }) : json({}, 401) }
    const [, id, act] = url.pathname.match(/payments\/([^/]+)(?:\/(\w+))?/) ?? []
    const p = pi.pays[id]; if (!p) return json({}, 404)
    if (act === "approve") { pi.approved.push(id); p.status.developer_approved = true }
    if (act === "complete") { if (p.status.developer_completed) return json({}, 400); pi.completed.push(id); p.status.developer_completed = true }
    if (act === "cancel") { pi.cancelled.push(id); p.status.cancelled = true }
    return json(p)
  }
  const path = url.pathname.split("/rest/v1/")[1]
  if (!path) return json({}, 404)
  if (path === "rpc/apply_subscription") {
    const i = db.payment_intents.find((x) => x.pi_payment_id === body.p_payment)!
    if (broken.has("apply_subscription")) return json({ message: "down" }, 500)
    if (i.status !== "fulfilled") { i.status = "fulfilled"; i.period_end = new Date(Date.now() + i.months * 30 * 864e5).toISOString(); (db.subscriptions ??= []).push({ user_id: i.user_id, tier: i.tier, expires_at: i.period_end }) }
    return json(i.period_end)
  }
  if (path.startsWith("rpc/")) return json({ code: "PGRST202", message: "no function" }, 404)
  const t = (db[path] ??= [])
  const match = (r: Row) => [...url.searchParams].every(([k, v]) => META.has(k) || (k === "or" ? group(r, v.slice(1, -1), true) : test(r[k], v)))
  const one = /pgrst\.object/.test(h.get("accept") ?? ""), back = /return=representation/.test(h.get("prefer") ?? "")
  const reply = (rows: Row[], status = 200) => one ? (rows.length === 1 ? json(rows[0], status) : json({ code: "PGRST116", details: `The result contains ${rows.length} rows`, message: "no single row" }, 406)) : json(rows, status, { "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` })
  if (m === "HEAD") return new Response(null, { status: 200, headers: { "content-range": `*/${t.filter(match).length}` } })
  if (m === "GET") {
    let rows = t.filter(match); const o = url.searchParams.get("order")
    if (o) { const [k, dir] = o.split("."); rows = [...rows].sort((a, b) => cmp(a[k], String(b[k])) * (dir === "desc" ? -1 : 1)) }
    return reply(rows.slice(0, Number(url.searchParams.get("limit") ?? 1000)))
  }
  if (m === "POST") {
    if (broken.has(path)) return json({ code: "XX000", message: "table is down" }, 500)
    const merge = /merge-duplicates/.test(h.get("prefer") ?? ""), made: Row[] = []
    for (const b of Array.isArray(body) ? body : [body]) {
      const r: Row = { id: ++seq, created_at: new Date().toISOString(), ...DEFAULTS[path], ...b }, key = UNIQUE[path]?.(r)
      const same = key != null ? t.find((x) => UNIQUE[path](x) === key) : undefined
      if (same && !merge) return json({ code: "23505", message: "duplicate key" }, 409)
      if (same) { Object.assign(same, b); made.push(same) } else { t.push(r); made.push(r) }
    }
    return back ? reply(made, 201) : json(undefined, 201)
  }
  const hit = t.filter(match)
  if (m === "PATCH") hit.forEach((r) => Object.assign(r, body))
  if (m === "DELETE") db[path] = t.filter((r) => !hit.includes(r))
  return back ? reply(hit) : new Response(null, { status: 204 })
}) as any

export const call = async (fn: any, body: any, as = "buyer") => {
  const r = await fn(new NextRequest("http://x/api", { method: "POST", headers: { "X-Pi-Token": as, "x-forwarded-for": `${++seq}` }, body: JSON.stringify(body) }))
  return { s: r.status as number, b: await r.json() }
}
let ok = 0, bad = 0
export const t = (n: string, c: unknown, x: unknown = "") => { c ? ok++ : bad++; console.log(c ? "✅" : "❌", n, c ? "" : JSON.stringify(x)) }
export const finish = () => { console.log(`نجح ${ok} · فشل ${bad}`); process.exit(bad ? 1 : 0) }
