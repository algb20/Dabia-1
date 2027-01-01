// دفعات App-to-User على شبكة الاختبار: شرط Pi قبل منح محفظة الشبكة الرئيسية
// هو أن يدفع التطبيق التجريبي إلى 5 محافظ مختلفة.
//
// خادم فقط. الترتيب نفسه في مكتبة Pi الرسمية (pi-apps/pi-nodejs): إنشاء ← توقيع
// وإرسال إلى الشبكة ← إكمال. لا تُرسل شيئاً إن لم تقل Pi إن الشبكة هي "Pi Testnet".
import { Account, Asset, Keypair, Memo, Operation, TransactionBuilder } from "@stellar/stellar-base"

if (typeof window !== "undefined") throw new Error("testnet-pay is server-only")

export const TESTNET = "Pi Testnet"
export const NEEDED = 5
const AMOUNT = 0.1
const API = "https://api.minepi.com/v2"
const HORIZON = "https://api.testnet.minepi.com"

type Payment = { identifier: string; amount: number; from_address: string; to_address: string; network: string; transaction?: { txid?: string } | null }
export type PayResult = { ok: true; already: boolean; wallets: number } | { ok: false; error: string }

const key = () => process.env.PI_TESTNET_API_KEY?.trim() ?? ""
function wallet(): Keypair | null {
  try { return Keypair.fromSecret(process.env.PI_TESTNET_WALLET_SEED?.trim() ?? "") } catch { return null }
}
export const testnetReady = () => !!key() && !!wallet()

async function platform(path: string, body?: unknown): Promise<{ ok: boolean; data: any }> {
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST", cache: "no-store",
    headers: { Authorization: `Key ${key()}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { ok: res.ok, data: await res.json().catch(() => null) }
}
const horizon = (path: string) => fetch(`${HORIZON}${path}`, { cache: "no-store" })

/** المحافظ المختلفة التي وصلتها دفعة فعلاً، من سجلّ الشبكة نفسه لا من عدّاد عندنا. */
export async function paidWallets(): Promise<Set<string>> {
  const from = wallet()?.publicKey()
  const out = new Set<string>()
  if (!from) return out
  const res = await horizon(`/accounts/${from}/payments?order=desc&limit=200`)
  if (!res.ok) return out
  for (const r of (await res.json())?._embedded?.records ?? [])
    if (r.type === "payment" && r.from === from && r.to !== from) out.add(r.to)
  return out
}

/** دفعة معلّقة من محاولة سابقة تمنع أي دفعة جديدة، فتُحسم أولاً. */
async function settleIncomplete() {
  const { data } = await platform("/payments/incomplete_server_payments")
  for (const p of (data?.incomplete_server_payments ?? []) as Payment[]) {
    if (p.network !== TESTNET) continue
    const txid = p.transaction?.txid
    await platform(`/payments/${p.identifier}/${txid ? "complete" : "cancel"}`, txid ? { txid } : {})
  }
}

export async function payTestUser(uid: string): Promise<PayResult> {
  const me = wallet()
  if (!key() || !me) return { ok: false, error: "The test wallet is not set up yet." }

  await settleIncomplete()
  const made = await platform("/payments", { payment: { amount: AMOUNT, memo: "Dabia test payment", metadata: { kind: "testnet-check" }, uid } })
  const p = made.data as Payment
  if (!made.ok || !p?.identifier) {
    console.error("[testnet-pay] create:", made.data?.error, made.data?.error_message)
    return { ok: false, error: "Pi could not create the payment. Open this page from the test app, and create a wallet in Pi Wallet first." }
  }
  const cancel = async (error: string): Promise<PayResult> => { await platform(`/payments/${p.identifier}/cancel`, {}); return { ok: false, error } }
  if (p.network !== TESTNET) return cancel("This key belongs to the real network. Use the test app's key.")
  if (p.from_address !== me.publicKey()) return cancel("The wallet seed does not match the test app's wallet.")

  const before = await paidWallets()
  if (before.has(p.to_address)) { await cancel(""); return { ok: true, already: true, wallets: before.size } }

  const acc = await horizon(`/accounts/${me.publicKey()}`)
  if (!acc.ok) return cancel("The test app's wallet has no test Pi yet.")
  const ledger = await (await horizon("/ledgers?order=desc&limit=1")).json().catch(() => null)
  const fee = ledger?._embedded?.records?.[0]?.base_fee_in_stroops ?? 100000
  const tx = new TransactionBuilder(new Account(me.publicKey(), (await acc.json()).sequence), { fee: String(fee), networkPassphrase: TESTNET })
    .addOperation(Operation.payment({ destination: p.to_address, asset: Asset.native(), amount: String(p.amount) }))
    .addMemo(Memo.text(p.identifier)).setTimeout(180).build()
  tx.sign(me)
  const sent = await fetch(`${HORIZON}/transactions`, { method: "POST", body: new URLSearchParams({ tx: tx.toXDR() }) })
  const landed = await sent.json().catch(() => null)
  const txid = landed?.hash
  if (!sent.ok || !txid) {
    const code = landed?.extras?.result_codes
    console.error("[testnet-pay] submit:", JSON.stringify(code ?? landed?.title ?? null))
    return cancel(/underfunded|insufficient/.test(JSON.stringify(code ?? "")) ? "The test app's wallet does not have enough test Pi." : "The test network did not accept the payment. Try again in a minute.")
  }
  const done = await platform(`/payments/${p.identifier}/complete`, { txid })
  if (!done.ok) return { ok: false, error: "The payment was sent, but Pi has not confirmed it yet. Tap again in a minute." }
  return { ok: true, already: false, wallets: before.add(p.to_address).size }
}
