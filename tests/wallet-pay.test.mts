// صرف المستحقات: المسار المنشور نفسه، بقاعدة وشبكة مزيّفتين وتوقيع حقيقي.
// السؤال في كل حالة واحد: كم مرّة خرج المال من المحفظة؟
import { Keypair, TransactionBuilder } from "@stellar/stellar-base"
import { NextRequest } from "next/server"
const W = Keypair.random(), walletOf = (uid: string) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, Number(uid.slice(1)))).publicKey()
process.env.PI_WALLET_PRIVATE_SEED = W.secret()
const { GET } = await import("../app/api/dabia/payouts/route")
let ok = 0, bad = 0; const t = (n: string, c: boolean, x: unknown = "") => { c ? ok++ : bad++; console.log(c ? "✅" : "❌", n, c ? "" : JSON.stringify(x)) }

type Row = Record<string, any>
let db: Record<string, Row[]>, paid: { to: string; amount: string; memo: string; hash: string }[], chain: Map<string, boolean>, open: Row[], calls: string[], n = 0
let net = "Pi Network", passphrase = "Pi Network", from = W.publicKey(), submit: "ok" | "cut" | "lost" | "refuse" = "ok", completeOk = true, lookup = true, saveOk = true, amountBack: number | null = null
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
function reset(payouts: Row[], orders?: Row[]) {
  db = { seller_payouts: payouts.map((p, i) => ({ id: i + 1, order_id: i + 10, seller_user_id: 1, payee_user_id: null, amount: 5, attempts: 0, status: "pending", pi_payment_id: null, pi_tx_id: null, created_at: ago(99), updated_at: ago(60), ...p })), orders: orders ?? payouts.map((_, i) => ({ id: i + 10, escrow_status: "released", pi_payment_id: "in" + i })), payment_intents: [], subscriptions: [], users: [1, 2, 3].map(i => ({ id: i, pi_uid: "u" + i })), order_disputes: [], notifications: [] }
  paid = []; chain = new Map(); open = []; calls = []; net = passphrase = "Pi Network"; from = W.publicKey(); submit = "ok"; completeOk = lookup = saveOk = true; amountBack = null
}
// ما يكفي من PostgREST لهذا المسار. مرشّح غير معروف = خطأ، لا تجاهل.
function rest(table: string, q: URLSearchParams, method: string, body: any) {
  const test = (r: Row, k: string, e: string): boolean => {
    const v = r[k]
    if (e.startsWith("eq.")) return String(v) === e.slice(3)
    if (e.startsWith("lt.")) return v < (isNaN(Number(e.slice(3))) ? e.slice(3) : Number(e.slice(3)))
    if (e.startsWith("in.")) return e.slice(4, -1).split(",").map(x => x.replace(/"/g, "")).includes(String(v))
    if (e === "not.is.null") return v != null
    throw new Error(`مرشّح غير معروف ${k}=${e}`)
  }
  let rows = db[table].filter(r => [...q].every(([k, e]) => {
    if (["select", "order", "limit", "columns"].includes(k)) return true
    if (k === "or") return e.slice(1, -1).split(",").some(c => test(r, c.slice(0, c.indexOf(".")), c.slice(c.indexOf(".") + 1)))
    return test(r, k, e)
  }))
  if (method === "PATCH") { if (body.pi_tx_id && body.status === undefined && !saveOk) rows = []; rows.forEach(r => Object.assign(r, body)) }
  return rows.map(r => ({ ...r }))
}
globalThis.fetch = (async (u: any, init: any = {}) => {
  const url = new URL(String(u?.url ?? u)), method = init.method ?? "GET", json = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json" } })
  if (url.pathname.startsWith("/rest/v1/")) {
    const rows = rest(url.pathname.slice(9), url.searchParams, method, init.body ? JSON.parse(init.body) : null)
    return json(rows)
  }
  if (url.host === "api.minepi.com") {
    const path = url.pathname.slice(3); if (method === "POST") calls.push(path)
    if (path.endsWith("incomplete_server_payments")) return json({ incomplete_server_payments: open })
    if (path === "/payments") {
      if (open.length) return json({ error: "ongoing_payment_found" }, 400)
      const b = JSON.parse(init.body).payment, p = { identifier: "pay" + ++n, amount: amountBack ?? b.amount, from_address: from, to_address: walletOf(b.uid), network: net }
      open = [p]; return json(p)
    }
    const [, , id, act] = path.split("/")
    if (act === "complete" && !completeOk) return json({}, 500)
    open = open.filter(p => p.identifier !== id); return json({})
  }
  if (url.host !== "api.mainnet.minepi.com") throw new Error("شبكة غير متوقّعة " + url)
  if (url.pathname === "/") return json({ network_passphrase: passphrase })
  if (url.pathname === "/ledgers") return json({ _embedded: { records: [{ base_fee_in_stroops: 100000 }] } })
  if (url.pathname.startsWith("/accounts/")) return json({ sequence: "41" })
  if (url.pathname === "/transactions") {
    const tx: any = TransactionBuilder.fromXDR(new URLSearchParams(init.body).get("tx")!, "Pi Network"), hash = tx.hash().toString("hex")
    if (!W.verify(tx.hash(), tx.signatures[0].signature())) throw new Error("توقيع خاطئ")
    if (submit === "refuse") return json({ extras: { result_codes: { transaction: "tx_failed", operations: ["op_underfunded"] } } }, 400)
    if (submit === "lost") throw new Error("socket closed")
    chain.set(hash, true); paid.push({ to: tx.operations[0].destination, amount: tx.operations[0].amount, memo: tx.memo.value.toString(), hash })
    if (submit === "cut") throw new Error("socket closed")
    return json({ hash })
  }
  const h = url.pathname.split("/")[2]
  if (!lookup) return json({}, 503)
  return chain.has(h) ? json({ successful: chain.get(h) }) : json({}, 404)
}) as any
const run = async (auth = "Bearer cron") => { const r = await GET(new NextRequest("http://x/api/dabia/payouts", { headers: { Authorization: auth } })); return { s: r.status, b: await r.json() } }
const row = (i = 1) => db.seller_payouts[i - 1]
const older = (min = 11) => db.seller_payouts.forEach(r => { r.updated_at = ago(min) })

reset([{ amount: 12.5 }]); let r = await run()
t("بائع واحد: دفعة واحدة صحيحة", paid.length === 1 && paid[0].to === walletOf("u1") && Number(paid[0].amount) === 12.5 && row().status === "settled" && row().pi_tx_id === paid[0].hash && paid[0].memo === row().pi_payment_id, { r, row: row() })
await run(); t("تشغيل ثانٍ لا يدفع", paid.length === 1)
reset([{}, { seller_user_id: 2 }, { seller_user_id: 2, payee_user_id: 3 }], [{ id: 10, escrow_status: "released", pi_payment_id: "a" }, { id: 11, escrow_status: "held", pi_payment_id: "b" }, { id: 12, escrow_status: "refunded", pi_payment_id: "c" }]); await run()
t("محجوز لا يُدفع، والاسترداد يذهب للمشتري", paid.map(p => p.to).join() === [walletOf("u1"), walletOf("u3")].join() && row(2).status === "pending", paid)
reset([{}], [{ id: 10, escrow_status: "released", pi_payment_id: null }]); r = await run(); t("طلب لم تصل عنه دفعة لا يُصرف", !paid.length && r.b.results.length === 0, r)

reset([{}]); submit = "cut"; r = await run(); t("انقطاع بعد الوصول: تُحسب مدفوعة", paid.length === 1 && row().status === "settled", row())
reset([{}, { seller_user_id: 2 }]); submit = "cut"; lookup = false; r = await run()
t("انقطاع والشبكة صامتة: شكّ لا فشل، ولا دفعة تالية", paid.length === 1 && row().status === "sent" && !!row().pi_tx_id && row(2).status === "pending", db.seller_payouts)
submit = "ok"; await run(); t("أثناء الشكّ: لا يُرسل شيء", paid.length === 1)
lookup = true; older(); await run(); t("بعد عودة الشبكة: تُسوّى دون دفع ثانٍ، ثم يُدفع التالي", paid.length === 2 && row().status === "settled" && row(2).status === "settled" && paid[1].to === walletOf("u2"), { paid, rows: db.seller_payouts })
reset([{}]); submit = "lost"; await run(); t("ضاعت قبل الوصول: تنتظر", !paid.length && row().status === "sent", row())
submit = "ok"; await run(); t("ولا تُعاد قبل انتهاء صلاحيتها", !paid.length)
older(); await run(); t("ثم تُدفع مرّة واحدة", paid.length === 1 && row().status === "settled", { paid, row: row() })
reset([{}]); await (async () => { completeOk = false; await run() })(); t("فشل الإكمال لدى Pi: مدفوعة ولا تُعاد", paid.length === 1 && row().status === "settled", row())
db.seller_payouts.push({ ...row(), id: 2, order_id: 11, seller_user_id: 2, status: "pending", attempts: 0, pi_payment_id: null, pi_tx_id: null }); db.orders.push({ id: 11, escrow_status: "released", pi_payment_id: "z" })
r = await run(); t("والتالية تنتظر دون أن تخسر محاولة", paid.length === 1 && row(2).attempts === 0 && /not settled/.test(r.b.blocked), { r, row: row(2) })
completeOk = true; await run(); t("ثم تُدفع بعد إغلاق السابقة", paid.length === 2 && row(2).status === "settled", row(2))
reset([{ status: "sent", attempts: 5, pi_payment_id: "old", pi_tx_id: "hh", updated_at: ago(30) }]); chain.set("hh", true); await run(); t("خادم مات بعد الإرسال في آخر محاولة: تُسوّى", !paid.length && row().status === "settled", row())
reset([{ status: "sent", updated_at: ago(1) }]); await run(); t("صفّ يعمل عليه تشغيل آخر لا يُمَسّ", !paid.length && row().status === "sent")

reset([{ attempts: 4 }]); submit = "refuse"; await run(); t("رفض صريح خمس مرّات: يتوقّف وينتظر إنساناً", !paid.length && row().status === "failed" && /underfunded/.test(row().failure_reason), row())
for (const [name, set] of [["شبكة الاختبار", () => { net = "Pi Testnet" }], ["عنوان شبكة آخر", () => { passphrase = "Pi Testnet" }], ["محفظة لا تطابق", () => { from = walletOf("u9") }], ["مبلغ مختلف من Pi", () => { amountBack = 500 }], ["تعذّر حفظ البصمة", () => { saveOk = false }]] as const) {
  reset([{}]); set(); await run(); t(`${name}: لا يُرسل شيء وتُلغى`, !paid.length && calls.at(-1)!.endsWith("/cancel") && row().status === "pending" && row().attempts === 1, { calls, row: row() })
}
reset([{ amount: 0 }]); await run(); t("مبلغ صفر لا يُرسل", !paid.length && !calls.length)
reset([{}]); r = await run("Bearer wrong"); t("بلا رمز الجدولة: 401", r.s === 401 && !calls.length)
process.env.PI_WALLET_PRIVATE_SEED = "Sbad"; r = await run(); t("عبارة غير صالحة: يبلّغ ولا يرسل", /not valid/.test(r.b.blocked) && r.b.owed === 5 && !calls.length, r)
console.log(`نجح ${ok} · فشل ${bad}`); process.exit(bad ? 1 : 0)
