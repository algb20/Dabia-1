// Pays one person from the app's real wallet (App-to-User), once.
//
// Server only. The order is the one Pi's own SDK uses: create, sign and submit
// to the chain, complete. What is added here is never paying twice. A network
// cut after submitting looks exactly like a failure, so the signed
// transaction's hash is saved BEFORE it is sent, and a retry asks the chain
// what became of that hash before it signs anything new.
import { Account, Asset, Keypair, Memo, Operation, TransactionBuilder } from "@stellar/stellar-base"

if (typeof window !== "undefined") throw new Error("wallet-pay is server-only")

export const MAINNET = "Pi Network"
const API = "https://api.minepi.com/v2"
const HORIZON = "https://api.mainnet.minepi.com"
/** A signed transaction is dead this long after signing. */
const VALID_SECONDS = 120
/** How long to wait before trusting "the chain never saw it". Longer than the above, for clock drift. */
export const SETTLE_MS = 10 * 60_000

/** What an earlier attempt left behind. `at` is when the row was last written. */
export type Earlier = { paymentId: string | null; txid: string | null; at: number }
export type PayOutcome =
  | { state: "paid"; paymentId: string; txid: string }
  /** Nobody can say yet whether money moved. Leave the row and ask again later. */
  | { state: "unknown"; detail: string }
  /** Pi still has another payment open. This one was not started. */
  | { state: "busy"; detail: string }
  /** Certain that no money moved. */
  | { state: "failed"; detail: string }

const key = () => process.env.PI_API_KEY?.trim() ?? ""
function wallet(): Keypair | null {
  try { return Keypair.fromSecret(process.env.PI_WALLET_PRIVATE_SEED?.trim() ?? "") } catch { return null }
}
export const walletReady = () => !!key() && !!wallet()

const TIMEOUT = 20_000
async function platform(path: string, body?: unknown): Promise<{ ok: boolean; data: any }> {
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT),
    headers: { Authorization: `Key ${key()}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { ok: res.ok, data: await res.json().catch(() => null) }
}
const horizon = (path: string) => fetch(`${HORIZON}${path}`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) })

/** landed: in the ledger and paid. rejected: in the ledger, paid nothing. absent: not there. unknown: no answer. */
export async function chainSays(txid: string): Promise<"landed" | "rejected" | "absent" | "unknown"> {
  try {
    const res = await horizon(`/transactions/${txid}`)
    if (res.status === 404) return "absent"
    if (!res.ok) return "unknown"
    const successful = (await res.json())?.successful
    return successful === true ? "landed" : successful === false ? "rejected" : "unknown"
  } catch { return "unknown" }
}

async function complete(paymentId: string, txid: string): Promise<void> {
  // The chain is the proof that the person was paid. If Pi's records lag, the
  // next run's clearUnfinished completes it; paying again is never the answer.
  try { await platform(`/payments/${paymentId}/complete`, { txid }) } catch { /* next run */ }
}

/** Settles what an earlier attempt left. Null means it is safe to pay now. */
export async function resolveEarlier(earlier: Earlier, now = Date.now()): Promise<PayOutcome | null> {
  if (!earlier.txid) return null            // never signed, so never sent
  const said = await chainSays(earlier.txid)
  if (said === "landed") {
    if (earlier.paymentId) await complete(earlier.paymentId, earlier.txid)
    return { state: "paid", paymentId: earlier.paymentId ?? "", txid: earlier.txid }
  }
  if (said === "rejected") return null
  if (said === "unknown") return { state: "unknown", detail: "The Pi network did not say whether the last attempt arrived." }
  if (now - earlier.at < SETTLE_MS) return { state: "unknown", detail: "The last attempt may still arrive. Waiting before trying again." }
  return null
}

/**
 * Pi allows one unfinished app payment at a time. `hashFor` returns the hash we
 * saved for a payment, if it was ever signed. False means one is still in doubt,
 * so nothing new may be created in this run.
 */
export async function clearUnfinished(hashFor: (paymentId: string) => Promise<Earlier | null>, now = Date.now()): Promise<boolean> {
  const { ok, data } = await platform("/payments/incomplete_server_payments")
  if (!ok) return false
  for (const p of (data?.incomplete_server_payments ?? []) as { identifier: string; transaction?: { txid?: string } | null }[]) {
    const ours = await hashFor(p.identifier)
    const txid = ours?.txid ?? p.transaction?.txid
    // Another run may be between creating this payment and signing it.
    if (ours && !txid && now - ours.at < VALID_SECONDS * 1000) return false
    if (!txid) { if (!(await platform(`/payments/${p.identifier}/cancel`, {})).ok) return false; continue }
    const said = await chainSays(txid)
    if (said === "unknown" || (said === "absent" && now - (ours?.at ?? now) < SETTLE_MS)) return false
    const done = said === "landed" ? await platform(`/payments/${p.identifier}/complete`, { txid }) : await platform(`/payments/${p.identifier}/cancel`, {})
    if (!done.ok) return false
  }
  return true
}

export async function payFromWallet(
  order: { uid: string; amount: number; memo: string; metadata: Record<string, unknown> },
  save: (s: { paymentId: string; txid: string | null }) => Promise<boolean>,
): Promise<PayOutcome> {
  const me = wallet()
  if (!key() || !me) return { state: "failed", detail: "The app wallet is not set up." }
  const amount = Number(order.amount)
  if (!Number.isFinite(amount) || amount <= 0) return { state: "failed", detail: "The amount is not valid." }

  const made = await platform("/payments", { payment: { amount, memo: order.memo, metadata: order.metadata, uid: order.uid } })
  const p = made.data as { identifier: string; amount: number; from_address: string; to_address: string; network: string } | null
  if (!made.ok && (made.data as any)?.error === "ongoing_payment_found") return { state: "busy", detail: "Pi is still closing the previous payment." }
  if (!made.ok || !p?.identifier) return { state: "failed", detail: `Pi did not create the payment: ${(made.data as any)?.error ?? "no reason given"}` }
  const stop = async (detail: string): Promise<PayOutcome> => {
    try { await platform(`/payments/${p.identifier}/cancel`, {}) } catch { /* cleared next run */ }
    return { state: "failed", detail }
  }

  let hash: string
  let xdr: string
  try {
    if (p.network !== MAINNET) return stop("This key does not belong to the real Pi network.")
    if (p.from_address !== me.publicKey()) return stop("The wallet seed does not match the app wallet.")
    if (Number(p.amount) !== amount) return stop("Pi returned a different amount.")
    if (!(await save({ paymentId: p.identifier, txid: null }))) return stop("The payment could not be recorded, so it was not sent.")

    const root = await (await horizon("/")).json()
    if (root?.network_passphrase !== MAINNET) return stop("The network is not the real Pi network.")
    const acc = await horizon(`/accounts/${me.publicKey()}`)
    if (!acc.ok) return stop("The app wallet could not be read.")
    const ledger = await (await horizon("/ledgers?order=desc&limit=1")).json()
    const fee = ledger?._embedded?.records?.[0]?.base_fee_in_stroops ?? 100000
    const tx = new TransactionBuilder(new Account(me.publicKey(), (await acc.json()).sequence), { fee: String(fee), networkPassphrase: MAINNET })
      .addOperation(Operation.payment({ destination: p.to_address, asset: Asset.native(), amount: amount.toFixed(7) }))
      .addMemo(Memo.text(p.identifier)).setTimeout(VALID_SECONDS).build()
    tx.sign(me)
    hash = tx.hash().toString("hex")
    xdr = tx.toXDR()
    if (!(await save({ paymentId: p.identifier, txid: hash }))) return stop("The payment could not be recorded, so it was not sent.")
  } catch (e) {
    return stop(e instanceof Error ? e.message : "The payment could not be prepared.")
  }

  // From here money may have moved, so nothing is a failure unless the network
  // itself refused the transaction by name.
  try {
    const sent = await fetch(`${HORIZON}/transactions`, { method: "POST", signal: AbortSignal.timeout(TIMEOUT), body: new URLSearchParams({ tx: xdr }) })
    if (!sent.ok) {
      const codes = (await sent.json().catch(() => null))?.extras?.result_codes
      if (sent.status === 400 && codes?.transaction && (await chainSays(hash)) !== "landed") return stop(`The network refused it: ${JSON.stringify(codes)}`)
    }
  } catch { /* asked below */ }
  if ((await chainSays(hash)) !== "landed") return { state: "unknown", detail: "Sent, but not confirmed by the network yet." }
  await complete(p.identifier, hash)
  return { state: "paid", paymentId: p.identifier, txid: hash }
}
