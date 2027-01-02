"use client"
import { useTranslation as useDabiaTranslation } from "@/hooks/use-translation"
import { useRouter } from "next/navigation"
import { X, Truck, RotateCcw, Scale } from "lucide-react"

const SECTIONS: [string, string][] = [
  ["1. Marketplace Model",
   "Dabia connects buyers with independent sellers. Shipping and refunds are primarily the responsibility of the seller you purchased from. The terms below set the baseline fairness rules that all sellers on Dabia must respect."],
  ["2. Shipping",
   "Sellers must ship orders within a reasonable time after payment is confirmed, mark the order as Shipped, and provide a carrier and tracking number where available. Estimated delivery times, shipping methods and any shipping fees are set by the seller and shown before you pay. Ownership of shipping obligations stays with the seller."],
  ["3. Order Tracking",
   "Every order has a unique order number and a live status timeline (Placed → Confirmed → Preparing → Shipped → Delivered). Buyers can follow their orders in Profile → My Orders and should keep the order number for reference."],
  ["4. Escrow — how your payment is held",
   "Your payment is confirmed with Pi Network before the order is created, and is then held by Dabia rather than passed to the seller. It is released when you confirm you received the item. If you neither confirm nor open a dispute within 7 days of the seller marking the order delivered, it releases to the seller automatically. If the seller has not shipped within 10 days of your order, you are refunded automatically. An open dispute stops both of those clocks, and the money stays held until the dispute is settled. The days remaining are shown on the order."],
  ["5. Returns & Refunds",
   "Each seller sets fair return and refund terms (e.g. for items that are not as described, damaged, or not delivered). A refund request should be raised promptly. Where a seller's stated policy or a mandatory consumer-protection law grants you a refund, the seller must honour it. Digital goods and services may be non-returnable where clearly stated before purchase."],
  ["6. Cancellations",
   "You may cancel before the order is shipped and the held payment is returned to you. Once shipped, cancellation is no longer available and the dispute process applies instead, so that a buyer cannot receive an item and then reclaim the payment."],
  ["7. Disputes",
   "Opening a dispute freezes the payment: it cannot be released to the seller while the dispute is open, whatever deadline would otherwise have passed. The seller can refund you or agree a resolution, both of which close it. If the seller disagrees, the dispute stays open and the money stays held for review — a seller cannot close a dispute about their own order. Dabia is not a party to the sale and does not fund refunds out of its own money, but it does hold the payment, and it may suspend sellers who repeatedly breach these rules."],
  ["8. Fraud & Chargebacks",
   "Payments are processed by Pi Network. Fraudulent claims, abuse of refunds, or attempts to obtain goods without paying may lead to account suspension and reporting."],
  ["9. Contact",
   "Order or refund help: support@dabia.app"],
  ["10. Interrupted Payments & Plans",
   "If a payment is cut off, Dabia checks it with Pi Network the next time you sign in and once a day. If Pi took the payment, your order or plan is completed from what you chose. If Pi did not take it, the payment is closed and nothing is charged. Profile → Payments shows every payment and lets you check one yourself. A plan that was activated is not refunded for the days already used, except where the law requires it. If you paid with a coupon or an accepted offer, a refund returns the amount you actually paid."],
]

export default function RefundPolicyPage() {
  useDabiaTranslation()
  const router = useRouter()
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur">
        <button onClick={() => router.back()} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95"><X className="h-4 w-4" /></button>
        <p className="text-sm font-black">Refund &amp; Shipping Policy</p>
      </header>
      <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-20">
        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-card p-3 text-center">
            <Truck className="h-5 w-5 text-amber-400" /><span className="text-[10px] font-bold">Shipping</span>
          </div>
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-card p-3 text-center">
            <RotateCcw className="h-5 w-5 text-amber-400" /><span className="text-[10px] font-bold">Refunds</span>
          </div>
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-card p-3 text-center">
            <Scale className="h-5 w-5 text-amber-400" /><span className="text-[10px] font-bold">Fair disputes</span>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">Last updated: {new Date().getFullYear()}.</p>
        {SECTIONS.map(([title, text]) => (
          <div key={title} className="rounded-xl border border-border bg-card p-4 space-y-2">
            <p className="text-sm font-bold text-amber-400">{title}</p>
            <p className="text-[12px] text-muted-foreground leading-relaxed">{text}</p>
          </div>
        ))}
        <button onClick={() => router.back()} className="w-full rounded-xl bg-amber-400 py-3 text-sm font-bold text-black active:scale-95">✓ I Understand</button>
      </div>
    </div>
  )
}
