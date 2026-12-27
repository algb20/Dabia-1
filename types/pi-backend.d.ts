// pi-backend is imported at runtime by app/api/dabia/payouts/route.ts and is
// deliberately NOT a dependency of this project: the only published version
// pins stellar-sdk@10, whose tree more than doubles this app's advisory count,
// and the payout queue cannot run at all until PI_WALLET_PRIVATE_SEED is set.
// It is installed in the same step as that secret.
//
// This declaration is what lets the build pass without it. The route's import
// is guarded, so a deployment without the package reports that it needs
// installing rather than failing.
declare module "pi-backend" {
  export type PiPaymentArgs = {
    amount: number
    memo: string
    metadata: Record<string, unknown>
    uid: string
  }
  export type PiPaymentDTO = {
    identifier: string
    user_uid: string
    amount: number
    status?: Record<string, boolean>
    transaction?: { txid: string; verified: boolean } | null
  }
  export default class PiNetwork {
    constructor(apiKey: string, walletPrivateSeed: string)
    createPayment(args: PiPaymentArgs): Promise<string>
    submitPayment(paymentId: string): Promise<string>
    completePayment(paymentId: string, txid: string): Promise<PiPaymentDTO>
    cancelPayment(paymentId: string): Promise<PiPaymentDTO>
    getPayment(paymentId: string): Promise<PiPaymentDTO>
    getIncompleteServerPayments(): Promise<PiPaymentDTO[]>
  }
}
