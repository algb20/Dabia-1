// ═══════════════════════════════════════════════════════════════════════════
// Orders API — سلطة الخادم على جدول الطلبات (تتبّع + ضمان escrow حقيقي)
//
// لماذا مسار خادم؟ جدول orders يحوي بيانات حسّاسة (هاتف/عنوان المشتري) ويتحكّم
// بحالة الضمان (تحرير المال للبائع). لا يمكن تأمينه بسياسات RLS على العميل لأن
// مستخدمي Pi أحادي‑النقرة لا يملكون جلسة Supabase (auth.uid() = NULL). لذا كل
// عمليات الطلبات تمرّ من هنا بمصادقة مزدوجة (Supabase JWT أو رمز Pi مُتحقَّق منه
// عبر /me)، ثم تُنفَّذ بـ service_role مع فرض الملكية يدوياً. الجدول نفسه مُغلق
// تماماً أمام anon/authenticated في القاعدة.
//
// ── الثقة بين البائع والمشتري ───────────────────────────────────────────────
// An order is a claim that money changed hands. This route used to take that
// claim from the browser: `pi_tx_id` was a free-text field in the request
// body, written straight to the row and never checked against Pi. Anyone with
// a session could POST an order for any listing, send no Pi at all, and the
// row was created with status "confirmed" — which is what the seller sees
// before they ship.
//
// Now an order cannot exist without a payment that Pi itself confirms is
// real, finished, made by this buyer, for this listing, and covering this
// total — and that no other order has already used. The money path is:
//
//   buyer pays ──► escrow_status 'held'   (we hold it; seller is not paid)
//   seller ships ──► status 'shipped'     (escrow untouched)
//   buyer confirms ──► payout queued, then escrow_status 'released'
//
// The payout row is written BEFORE the release, so there is no ordering in
// which escrow reads as released while nothing records what the seller is
// owed. See app/api/dabia/payouts/route.ts for how the queue drains.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server"
import { pickAccount } from "@/lib/dabia/identity"
import { notify, pi } from "@/lib/dabia/notify"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { piUidFromToken, verifyPaymentForOrder } from "@/lib/dabia/pi-platform"
import { rateLimit, sharedRateLimit, callerKey, tooMany, LIMITS } from "@/lib/dabia/rate-limit"
import type { SupabaseClient } from "@supabase/supabase-js"

type Caller = { userId: string; piUid: string | null }

// ── هوية المُستدعي: تُعاد users.id (bigint كسلسلة) بعد تحقّق حقيقي ──────────
// email users: عبر Supabase JWT → auth.uid() → users.auth_id
// Pi users:   عبر رمز Pi → /me (تحقّق حقيقي من Pi) → uid → users.pi_uid
//
// Returns the Pi uid too. Binding a payment to its owner needs it, and the
// previous version threw it away — which is why nothing could check that the
// payment quoted in an order actually belonged to the person placing it.
async function resolveCaller(req: NextRequest, admin: SupabaseClient): Promise<Caller | null> {
  const authHeader = req.headers.get("Authorization") ?? ""
  const supabaseToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : ""
  const piToken = req.headers.get("X-Pi-Token") ?? ""

  if (supabaseToken) {
    const { data: { user }, error } = await admin.auth.getUser(supabaseToken)
    if (!error && user) {
      const { data } = await admin.from("users").select("id, pi_uid").eq("auth_id", user.id).maybeSingle()
      if (data?.id != null) {
        return { userId: String(data.id), piUid: data.pi_uid ? String(data.pi_uid) : null }
      }
    }
  }

  if (piToken) {
    const uid = await piUidFromToken(piToken)
    if (uid) {
      // Not .maybeSingle(): two rows for one uid made it return null, and a
      // buyer who had just paid was told "Unauthorized".
      const { data } = await admin.from("users").select("id").eq("pi_uid", uid)
      const account = pickAccount(data)
      if (account) return { userId: String(account.id), piUid: uid }
    }
  }

  return null
}

// الحقول التي يُسمح للمشتري بكتابتها عند إنشاء الطلب (قائمة بيضاء صارمة —
// تمنع حقن escrow_status أو status أو seller_user_id مزيّف عبر الجسم).
//
// Deliberately excludes everything that describes *what is being bought*,
// *for how much*, and *whether it was paid for*. Those are read from the
// products row and from Pi. Only the delivery details and the quantity come
// from the buyer.
const CREATE_FIELDS = [
  "product_id", "quantity",
  "recipient_name", "recipient_phone", "ship_country", "ship_city",
  "ship_address", "ship_postal", "shipping_address",
] as const

// الحالات التي يملك البائع ضبطها. لا تشمل أي حالة تمسّ المال: تحرير الضمان
// للمشتري وحده، والاسترداد لمسار النزاع.
//
// `status` used to be written straight from the body, so a seller could set
// any string at all — including one the UI renders as delivered, on an order
// they never posted.
const SELLER_STATUSES = new Set([
  "confirmed", "preparing", "shipped", "in_transit", "out_for_delivery", "delivered",
])

export async function POST(req: NextRequest) {
  // First, before the admin client and before resolveCaller — which calls
  // Pi's /me to check a token. An unauthenticated flood must be cheap to
  // refuse, and must not spend our Pi rate budget.
  const gateKey = `orders:ip:${callerKey(req)}`
  const gate = rateLimit(gateKey, LIMITS.orderRead.limit, LIMITS.orderRead.windowMs)
  if (!gate.ok) return tooMany(gate.retryAfter)

  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ error: "Not configured" }, { status: 503 })

  // The count every lambda instance shares. The map above only sees one.
  const sharedGate = await sharedRateLimit(admin as any, gateKey, LIMITS.orderRead.limit, LIMITS.orderRead.windowMs)
  if (sharedGate && !sharedGate.ok) return tooMany(sharedGate.retryAfter)

  const me = await resolveCaller(req, admin)
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const meId = me.userId

  const body = await req.json().catch(() => ({} as any))
  const action = body?.action as string

  // Keyed on the resolved identity, not the address: an attacker can rotate
  // addresses for nothing, but a Pi account costs them a real sign-up.
  const budget = action === "create" ? LIMITS.orderCreate
    : ["listBuyer", "listSeller", "getById", "getByNumber", "getDispute", "listSellerDisputes"].includes(action)
      ? LIMITS.orderRead : LIMITS.write
  const actionKey = `orders:${action}:${callerKey(req, meId)}`
  const verdict = rateLimit(actionKey, budget.limit, budget.windowMs)
  if (!verdict.ok) return tooMany(verdict.retryAfter)
  const sharedAction = await sharedRateLimit(admin as any, actionKey, budget.limit, budget.windowMs)
  if (sharedAction && !sharedAction.ok) return tooMany(sharedAction.retryAfter)

  switch (action) {
    // ── إنشاء طلب — بعد دفع حقيقي مُتحقَّق منه فقط ───────────────────────────
    case "create": {
      const src = body?.order ?? {}
      const row: Record<string, any> = { user_id: Number(meId) } // الملكية من الهوية لا من الجسم
      for (const f of CREATE_FIELDS) if (src[f] !== undefined) row[f] = src[f]

      if (row.product_id === undefined || row.product_id === null) {
        return NextResponse.json({ error: "Missing product_id" }, { status: 400 })
      }

      // ── السعر والبائع من القاعدة لا من العميل ──────────────────────────
      // The buyer controls the request body, so pricing an order from it means
      // pricing it from the buyer. Read the listing instead: it is the same row
      // the storefront renders and the same one the payment check validates
      // against, so the three agree by construction rather than by trust.
      const { data: product } = await admin
        .from("products")
        .select("id, name, image, price, active, stock, seller_user_id, seller_name")
        .eq("id", row.product_id)
        .maybeSingle()

      if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 })
      if (product.active === false) {
        return NextResponse.json({ error: "This listing is no longer available" }, { status: 409 })
      }

      // A seller buying their own listing is how a fake sales record is built:
      // pay yourself, confirm receipt, collect a completed order and a review.
      if (product.seller_user_id != null && String(product.seller_user_id) === meId) {
        return NextResponse.json({ error: "You cannot buy your own listing" }, { status: 409 })
      }

      const rawQty = Number(row.quantity ?? 1)
      const quantity = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 1
      if (quantity > 999) {
        return NextResponse.json({ error: "Quantity is too large" }, { status: 400 })
      }

      const unitPrice = Number(product.price)
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        return NextResponse.json({ error: "This listing is not priced" }, { status: 409 })
      }
      const totalPrice = Number((unitPrice * quantity).toFixed(4))

      // Stock is tracked but was never checked on order, so a listing with one
      // unit left could be ordered many times over. Only enforced when the
      // seller actually tracks stock — a null means "untracked", not "zero".
      if (product.stock !== null && product.stock !== undefined) {
        const stock = Number(product.stock)
        if (Number.isFinite(stock) && stock < quantity) {
          return NextResponse.json(
            { error: stock <= 0 ? "This item is out of stock" : `Only ${stock} left in stock` },
            { status: 409 },
          )
        }
      }

      // ── الدفع: لا طلب بلا دفعة حقيقية مكتملة ───────────────────────────
      const paymentId = String(src.pi_payment_id ?? "").trim()
      const check = await verifyPaymentForOrder({
        paymentId,
        buyerPiUid: me.piUid,
        productId: product.id,
        requiredAmount: totalPrice,
      })
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: check.status })
      }

      // One payment, one order. Pi settles a payment once; without this, the
      // same settled payment could be quoted on order after order, each one a
      // free item. The unique index in db/trust-and-escrow.sql is what makes
      // this hold under two requests racing — this check is the clear error
      // message, not the guarantee.
      const { data: already } = await admin
        .from("orders").select("id").eq("pi_payment_id", paymentId).maybeSingle()
      if (already) {
        return NextResponse.json(
          { error: "This payment has already been used for another order." },
          { status: 409 },
        )
      }

      row.quantity       = quantity
      row.unit_price     = unitPrice
      row.total_price    = totalPrice
      row.product_name   = product.name
      row.product_image  = product.image
      row.seller_user_id = product.seller_user_id
      row.seller_name    = product.seller_name
      row.pi_payment_id  = paymentId
      row.pi_tx_id       = check.payment.transaction?.txid ?? null
      row.status         = "confirmed"   // القيمة الأولية يفرضها الخادم دائماً
      row.escrow_status  = "held"        // المال محجوز حتى يؤكّد المشتري الاستلام

      const { data, error } = await admin.from("orders").insert(row).select().single()
      if (error) {
        // 23505 is a unique violation: the race the check above cannot close.
        if ((error as any).code === "23505") {
          return NextResponse.json(
            { error: "This payment has already been used for another order." },
            { status: 409 },
          )
        }
        return NextResponse.json({ error: error.message }, { status: 400 })
      }

      // Stock is decremented by a trigger on this insert, not here. Two
      // requests racing for the last unit both read the same count from the
      // select above, so decrementing in application code loses one of them.
      // See orders_decrement_stock in db/trust-and-escrow.sql: a single
      // UPDATE ... SET stock = stock - n inside the inserting transaction is
      // atomic against other writers, and the check above is only there to
      // give the buyer a clear message before they are charged.
      return NextResponse.json({ order: data })
    }

    // ── طلبات المشتري ────────────────────────────────────────────────────
    case "listBuyer": {
      const { data } = await admin.from("orders").select("*")
        .eq("user_id", Number(meId)).order("created_at", { ascending: false }).limit(50)
      return NextResponse.json({ orders: data ?? [] })
    }

    // ── طلبات البائع ─────────────────────────────────────────────────────
    case "listSeller": {
      const { data } = await admin.from("orders").select("*")
        .eq("seller_user_id", Number(meId)).order("created_at", { ascending: false }).limit(100)
      return NextResponse.json({ orders: data ?? [] })
    }

    // ── طلب واحد بالمعرّف — للطرفين فقط ──────────────────────────────────
    case "getById": {
      const { data } = await admin.from("orders").select("*").eq("id", Number(body.id)).maybeSingle()
      if (!data || (String(data.user_id) !== meId && String(data.seller_user_id) !== meId)) {
        return NextResponse.json({ order: null })
      }
      return NextResponse.json({ order: data })
    }

    // ── تتبّع بالرقم — للطرفين فقط ───────────────────────────────────────
    case "getByNumber": {
      const num = String(body.orderNumber ?? "").trim().toUpperCase()
      if (!num) return NextResponse.json({ order: null })
      const { data } = await admin.from("orders").select("*").eq("order_number", num).maybeSingle()
      if (!data || (String(data.user_id) !== meId && String(data.seller_user_id) !== meId)) {
        return NextResponse.json({ order: null })
      }
      return NextResponse.json({ order: data })
    }

    // ── البائع يحدّث حالة الشحن — البائع صاحب الطلب فقط ──────────────────
    case "updateStatus": {
      const next = String(body.status ?? "")
      if (!SELLER_STATUSES.has(next)) {
        return NextResponse.json({ error: "Not a status a seller can set" }, { status: 400 })
      }

      const { data: order } = await admin.from("orders")
        .select("seller_user_id, status").eq("id", Number(body.orderId)).maybeSingle()
      if (!order || String(order.seller_user_id) !== meId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
      // A finished order is finished. Re-opening one is how a seller hides a
      // cancellation or walks a refunded order back to "shipped".
      if (["cancelled", "refunded"].includes(String(order.status))) {
        return NextResponse.json({ error: "This order is closed" }, { status: 409 })
      }

      const payload: Record<string, any> = { status: next, updated_at: new Date().toISOString() }
      if (body.note)            payload.tracking_note   = String(body.note).slice(0, 500)
      if (body.carrier)         payload.carrier         = String(body.carrier).slice(0, 120)
      if (body.tracking_number) payload.tracking_number = String(body.tracking_number).slice(0, 120)
      const { error } = await admin.from("orders").update(payload).eq("id", Number(body.orderId))
      return NextResponse.json({ ok: !error })
    }

    // ── المشتري يؤكّد الاستلام → تحرير الضمان — المشتري صاحب الطلب فقط ────
    case "confirmReceived": {
      const { data: order } = await admin.from("orders")
        .select("id, user_id, seller_user_id, total_price, escrow_status, product_name")
        .eq("id", Number(body.orderId)).maybeSingle()
      if (!order || String(order.user_id) !== meId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }

      // Idempotent, and never releases twice. Without this, repeating the call
      // queued the seller another payout for the same order each time.
      if (order.escrow_status === "released") {
        return NextResponse.json({ ok: true, alreadyReleased: true })
      }
      if (order.escrow_status !== "held") {
        return NextResponse.json(
          { error: `Nothing to release — this order's escrow is ${order.escrow_status ?? "unset"}.` },
          { status: 409 },
        )
      }

      // A live dispute freezes the money. Nothing stopped a release while one
      // was open, so a buyer could raise a dispute and the seller still be
      // paid out — which makes the dispute a form to fill in rather than a
      // hold on the funds.
      const { data: liveDispute } = await admin.from("order_disputes")
        .select("id").eq("order_id", order.id).eq("status", "open").maybeSingle()
      if (liveDispute) {
        return NextResponse.json(
          { error: "This order has an open dispute. The payment stays held until it is settled." },
          { status: 409 },
        )
      }

      // Record what the seller is owed BEFORE marking the money released.
      // The reverse order has a window in which escrow reads as released and
      // no row says who should be paid — money owed to nobody on record.
      const { error: payoutErr } = await admin.from("seller_payouts").insert({
        order_id:  order.id,
        seller_user_id: order.seller_user_id,
        amount:    order.total_price,
        status:    "pending",
        reason:    "escrow_release",
      })
      if (payoutErr) {
        return NextResponse.json(
          { error: "Could not queue the seller's payout, so escrow was left held. Nothing was lost — try again." },
          { status: 503 },
        )
      }

      const { error } = await admin.from("orders").update({
        status: "delivered",
        escrow_status: "released",
        escrow_released_at: new Date().toISOString(),
        tracking_note: "Receipt confirmed by buyer — payment released to seller",
        updated_at: new Date().toISOString(),
      }).eq("id", order.id).eq("escrow_status", "held")   // compare-and-set

      // Only once the order actually moved. Told before the update, a seller
      // would read "released to you" for a release that then failed to
      // record — the compare-and-set can legitimately match nothing if
      // something else released it first.
      if (!error) {
        void notify(admin, {
          userId: order.seller_user_id, kind: "payment",
          title: "The buyer confirmed receipt",
          body: `${pi(order.total_price)} for "${order.product_name ?? "your order"}" has been released to you.`,
        })
      }

      return NextResponse.json({ ok: !error })
    }

    // ── المشتري يطلب الإلغاء/الاسترداد — المشتري صاحب الطلب فقط ──────────
    case "requestCancellation": {
      const { data: order } = await admin.from("orders")
        .select("id, user_id, seller_user_id, total_price, status, escrow_status").eq("id", Number(body.orderId)).maybeSingle()
      if (!order || String(order.user_id) !== meId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
      if (order.escrow_status === "released") {
        return NextResponse.json(
          { error: "This order was already confirmed as received. Open a dispute instead." },
          { status: 409 },
        )
      }
      if (order.escrow_status === "refunded") {
        return NextResponse.json({ ok: true, alreadyRefunded: true })
      }
      // Once it is on its way, cancelling unilaterally would let a buyer take
      // delivery and claw the money back. That is what the dispute path is for.
      if (["shipped", "in_transit", "out_for_delivery", "delivered"].includes(String(order.status))) {
        return NextResponse.json(
          { error: "This order has already shipped. Open a dispute to request a refund." },
          { status: 409 },
        )
      }

      // Queue the money back before the order says it went back. This path
      // only runs before the order ships, so the buyer is owed the full
      // amount — but it still has to be owed to them on a row, not just
      // implied by a status.
      const { error: qErr } = await admin.from("seller_payouts").insert({
        order_id:       order.id,
        seller_user_id: order.seller_user_id,
        payee_user_id:  order.user_id,
        amount:         order.total_price,
        status:         "pending",
        reason:         "buyer_refund",
      })
      if (qErr && (qErr as any).code !== "23505") {
        return NextResponse.json(
          { error: "Could not queue the refund, so the payment stays held. Nothing was lost — try again." },
          { status: 503 },
        )
      }

      const { error } = await admin.from("orders").update({
        status: "cancelled",
        escrow_status: "refunded",
        tracking_note: `Cancelled by buyer: ${String(body.reason ?? "").slice(0, 500)}`,
        updated_at: new Date().toISOString(),
      }).eq("id", order.id).eq("escrow_status", "held")

      if (!error) {
        void notify(admin, {
          userId: order.user_id, kind: "refund",
          title: "Your cancellation is being refunded",
          body: `${pi(order.total_price)} for order #${order.id} is on its way back to you.`,
        })
      }

      return NextResponse.json({ ok: !error })
    }

    // ── نزاع طلب واحد — لطرفَي الطلب فقط ──────────────────────────────────
    case "getDispute": {
      const { data: order } = await admin.from("orders").select("user_id, seller_user_id").eq("id", Number(body.orderId)).maybeSingle()
      if (!order || (String(order.user_id) !== meId && String(order.seller_user_id) !== meId)) {
        return NextResponse.json({ dispute: null })
      }
      const { data } = await admin.from("order_disputes").select("*").eq("order_id", Number(body.orderId)).maybeSingle()
      return NextResponse.json({ dispute: data ?? null })
    }

    // ── المشتري يفتح نزاعاً — المشتري صاحب الطلب فقط ──────────────────────
    //
    // This ran through an RPC that took the buyer's id from the request body.
    // Pi users have no Supabase session, so the database had no auth.uid() to
    // check it against and nothing could tell a real buyer from a claimed
    // one. Identity is established here, the same way it is for every other
    // action on an order.
    case "openDispute": {
      const { data: order } = await admin.from("orders")
        .select("id, user_id, seller_user_id, escrow_status, created_at")
        .eq("id", Number(body.orderId)).maybeSingle()
      if (!order || String(order.user_id) !== meId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
      if (order.escrow_status === "refunded") {
        return NextResponse.json({ error: "This order was already refunded." }, { status: 409 })
      }

      const reason = String(body.reason ?? "").trim().slice(0, 120)
      if (!reason) return NextResponse.json({ error: "A reason is required" }, { status: 400 })

      // One open dispute per order; a second would be a second hold on the
      // same money and a second thread for the seller to answer.
      const { data: existing } = await admin.from("order_disputes")
        .select("id, status").eq("order_id", order.id).maybeSingle()
      if (existing && existing.status === "open") {
        return NextResponse.json({ dispute: existing, alreadyOpen: true })
      }

      const { data, error } = await admin.from("order_disputes").insert({
        order_id:    order.id,
        buyer_id:    Number(meId),
        seller_id:   order.seller_user_id,
        reason,
        description: String(body.description ?? "").slice(0, 2000) || null,
        status:      "open",
      }).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })

      void notify(admin, {
        userId: order.seller_user_id, kind: "dispute",
        title: "A buyer opened a dispute",
        body: `Order #${order.id}: ${reason}. The payment stays held until this is settled.`,
      })

      // Mark the order so the seller's list and the payout queue both see it.
      await admin.from("orders")
        .update({ tracking_note: `Dispute opened by buyer: ${reason}`, updated_at: new Date().toISOString() })
        .eq("id", order.id)

      return NextResponse.json({ dispute: data })
    }

    // ── البائع يردّ على النزاع — ولا يُغلقه ضدّ المشتري وحده ────────────────
    //
    // The seller used to be able to close a dispute about their own order as
    // "rejected", with the actor id coming from the browser. A seller who is
    // the sole judge of their own case is not a dispute process, so the two
    // outcomes that end it are the two they can concede: refund the buyer, or
    // agree a resolution. Rejecting now marks the dispute contested and
    // leaves it open, with the money still held, for a person to settle.
    case "respondToDispute": {
      const { data: dispute } = await admin.from("order_disputes")
        .select("id, order_id, seller_id, status").eq("id", Number(body.disputeId)).maybeSingle()
      if (!dispute || String(dispute.seller_id) !== meId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
      if (dispute.status !== "open") {
        return NextResponse.json({ error: "This dispute is already settled." }, { status: 409 })
      }

      const outcome = String(body.outcome ?? "")
      if (!["refunded", "resolved", "rejected"].includes(outcome)) {
        return NextResponse.json({ error: "Unknown outcome" }, { status: 400 })
      }
      const note = String(body.note ?? "").slice(0, 1000) || null

      if (outcome === "rejected") {
        const { data, error } = await admin.from("order_disputes").update({
          resolution_note: note ? `Seller disagrees: ${note}` : "Seller disagrees — awaiting review",
        }).eq("id", dispute.id).eq("status", "open").select().single()
        if (!error) {
          const { data: cOrder } = await admin.from("orders")
            .select("user_id").eq("id", dispute.order_id).maybeSingle()
          if (cOrder) void notify(admin, {
            userId: cOrder.user_id, kind: "dispute",
            title: "The seller disagrees with your dispute",
            body: `Order #${dispute.order_id} stays open for review, and your payment stays held.`,
          })
        }
        return error
          ? NextResponse.json({ error: error.message }, { status: 400 })
          : NextResponse.json({ dispute: data, contested: true })
      }

      const { data, error } = await admin.from("order_disputes").update({
        status: outcome, resolution_note: note, resolved_at: new Date().toISOString(),
      }).eq("id", dispute.id).eq("status", "open").select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })

      const { data: dOrder } = await admin.from("orders")
        .select("user_id, total_price").eq("id", dispute.order_id).maybeSingle()

      // The refund has to land before the buyer is told it has. The
      // compare-and-set below can legitimately match nothing — something
      // else may have released or refunded the order first — and a buyer
      // reading "being returned to you" for a refund that never recorded
      // is worse than one who reads nothing.
      let refundLanded = false
      if (outcome === "refunded") {
        // Money back, and the stock trigger puts the unit back on the shelf.
        // The refund has to be queued before the order reads refunded, the
        // same way a release is queued before it reads released: otherwise
        // there is a window where the order says the money went back and no
        // row says to whom. Until this commit there was no row at all — the
        // status changed, the buyer was notified, and the Pi never moved.
        if (dOrder) {
          const { error: qErr } = await admin.from("seller_payouts").insert({
            order_id:       dispute.order_id,
            seller_user_id: dispute.seller_id,
            payee_user_id:  dOrder.user_id,
            amount:         dOrder.total_price,
            status:         "pending",
            reason:         "dispute_refund",
          })
          // 23505: already queued by an earlier attempt — owed to the right
          // person either way, so carry on and finish the refund.
          if (qErr && (qErr as any).code !== "23505") {
            return NextResponse.json(
              { error: "Could not queue the refund, so the payment stays held. Nothing was lost — try again." },
              { status: 503 },
            )
          }
        }

        const { error: refundErr } = await admin.from("orders").update({
          status: "cancelled", escrow_status: "refunded",
          tracking_note: "Refunded after dispute", updated_at: new Date().toISOString(),
        }).eq("id", dispute.order_id).eq("escrow_status", "held")
        refundLanded = !refundErr
      }

      if (dOrder && (outcome !== "refunded" || refundLanded)) {
        void notify(admin, {
          userId: dOrder.user_id,
          kind: outcome === "refunded" ? "refund" : "dispute",
          title: outcome === "refunded" ? "Your dispute ended in a refund" : "The seller answered your dispute",
          body: outcome === "refunded"
            ? `${pi(dOrder.total_price)} is being returned to you for order #${dispute.order_id}.`
            : `The seller marked order #${dispute.order_id} resolved.${note ? ` They said: ${note}` : ""}`,
        })
      }

      return NextResponse.json({ dispute: data })
    }

    // ── نزاعات البائع — نزاعات متاجره فقط ─────────────────────────────────
    case "listSellerDisputes": {
      const { data } = await admin.from("order_disputes").select("*")
        .eq("seller_id", Number(meId)).order("created_at", { ascending: false })
      return NextResponse.json({ disputes: data ?? [] })
    }

    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  }
}
