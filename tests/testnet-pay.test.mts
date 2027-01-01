// الدفعات التجريبية: المسار المنشور نفسه، وتوقيع حقيقي يُفكّ ويُفحص، بشبكة مزيّفة
import { Keypair, TransactionBuilder } from "@stellar/stellar-base"
import { NextRequest } from "next/server"
const W = Keypair.random(), user = (n: number) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n)).publicKey()
process.env.PI_TESTNET_WALLET_SEED = W.secret()
const { GET, POST } = await import("../app/api/testnet-pay/route")
let ok = 0, bad = 0; const t = (n: string, c: boolean, x: unknown = "") => { c ? ok++ : bad++; console.log(c ? "✅" : "❌", n, c ? "" : JSON.stringify(x)) }
let net = "Pi Testnet", from = W.publicKey(), who = 1, log: string[] = [], ledger: string[] = [], stuck: any[] = [], tx: any = null, submitFail: any = null, createFail = false, auths = new Set<string>()
globalThis.fetch = (async (u: any, init: any = {}) => {
  const url = String(u), json = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s })
  if (url.endsWith("/me")) return init.headers.Authorization === "Bearer bad" ? json({}, 401) : json({ uid: "u" + who })
  if (url.startsWith("https://api.minepi.com")) {
    auths.add(init.headers.Authorization); const path = url.split("/v2")[1]; if (init.method === "POST") log.push(path)
    if (path.endsWith("incomplete_server_payments")) return json({ incomplete_server_payments: stuck })
    if (path === "/payments") return createFail ? json({ error: "user_not_found" }, 404) : json({ identifier: "payABC", amount: JSON.parse(init.body).payment.amount, from_address: from, to_address: user(who), network: net })
    return json({})
  }
  if (!url.startsWith("https://api.testnet.minepi.com")) throw new Error("شبكة غير متوقّعة " + url)
  if (url.includes("/payments?")) return json({ _embedded: { records: ledger.map(to => ({ type: "payment", from: W.publicKey(), to })) } })
  if (url.includes("/ledgers")) return json({ _embedded: { records: [{ base_fee_in_stroops: 100000 }] } })
  if (url.endsWith("/transactions")) { if (submitFail) return json(submitFail, 400); tx = TransactionBuilder.fromXDR(new URLSearchParams(init.body).get("tx")!, "Pi Testnet"); ledger.push(tx.operations[0].destination); log.push("SUBMIT"); return json({ hash: "h1" }) }
  return json({ sequence: "41" })
}) as any
let ip = 0; const pay = async (token = "t") => { log = []; tx = null; const r = await POST(new NextRequest("http://x/api/testnet-pay", { method: "POST", headers: { "X-Pi-Token": token, "x-forwarded-for": `10.0.0.${++ip}` } })); return { s: r.status, b: await r.json() } }

let r = await pay(); const op = tx?.operations[0]
t("تُدفع بالترتيب: إنشاء ← إرسال ← إكمال", r.s === 200 && log.join() === "/payments,SUBMIT,/payments/payABC/complete", { r, log })
t("المعاملة موقّعة وصحيحة", op?.destination === user(1) && Number(op.amount) === 0.1 && tx.memo.value.toString() === "payABC" && tx.sequence === "42" && W.verify(tx.hash(), tx.signatures[0].signature()), tx?.memo)
r = await pay(); t("المحفظة نفسها لا تُدفع مرّتين", r.b.already && r.b.wallets === 1 && log.join() === "/payments,/payments/payABC/cancel", { r, log })
for (who = 2; who <= 5; who++) r = await pay(); t("خمس محافظ مختلفة = 5/5", r.b.wallets === 5 && r.b.needed === 5, r)
t("العدّاد يقرأ سجلّ الشبكة", (await (await GET()).json()).wallets === 5)
who = 6; net = "Pi Network"; r = await pay(); t("الشبكة الحقيقية تُرفض ولا يُرسل شيء", r.s === 502 && !tx && log.at(-1)!.endsWith("/cancel"), { r, log }); net = "Pi Testnet"
from = user(9); r = await pay(); t("محفظة لا تطابق تُرفض", r.s === 502 && !tx, r); from = W.publicKey()
submitFail = { extras: { result_codes: { operations: ["op_underfunded"] } } }; r = await pay(); t("رصيد غير كافٍ يُقال ويُلغى", /enough test Pi/.test(r.b.error) && log.at(-1)!.endsWith("/cancel"), r); submitFail = null
createFail = true; r = await pay(); t("فشل الإنشاء برسالة مفهومة", r.s === 502 && /test app/.test(r.b.error), r); createFail = false
stuck = [{ identifier: "old1", network: "Pi Testnet", transaction: { txid: "z" } }, { identifier: "old2", network: "Pi Testnet" }, { identifier: "real", network: "Pi Network" }]; r = await pay()
t("المعلّقة تُحسم، والحقيقية لا تُمَسّ", log.slice(0, 2).join() === "/payments/old1/complete,/payments/old2/cancel" && !log.some(x => x.includes("real")), log); stuck = []
r = await pay("bad"); t("غير المعروف يُرفض", r.s === 401 && !log.length, r)
t("مفتاح التطبيق الحقيقي لا يُستعمل أبداً", [...auths].join() === "Key test-key", [...auths])
delete process.env.PI_TESTNET_WALLET_SEED; r = await pay(); t("بلا إعداد: غير جاهزة", r.s === 503)
console.log(`نجح ${ok} · فشل ${bad}`); process.exit(bad ? 1 : 0)
