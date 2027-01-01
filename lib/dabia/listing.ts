// ═══════════════════════════════════════════════════════════════════════════
// تدقيق بيانات المنتج — دوالّ نقيّة قابلة للاختبار
//
// ── لماذا ─────────────────────────────────────────────────────────────────
// The create and update handlers had a strict field whitelist — seller_user_id
// comes from the session, ratings are server-computed — but nothing checked
// the *values*. The whitelist stops a seller writing a field they shouldn't;
// it says nothing about whether what they wrote makes sense.
//
// So a listing could carry a negative price, a price of zero, negative stock,
// an empty name, or an original_price *below* the price — which renders as a
// discount badge for a price rise. The order route already refuses to sell a
// negatively-priced item, but it refuses at checkout, after the listing has
// been in the catalogue and a buyer has tried to buy it. Validating at the
// source keeps the bad row out instead of making every reader defend itself.
//
// Pure and exported separately from the route so the rules can be tested
// without a database, the same way the escrow deadlines are.
// ═══════════════════════════════════════════════════════════════════════════

import { MAX_PHOTOS } from "./media"
import { ruleProblem } from "./seller-rules"

/** أقصى سعر معقول بـ Pi — يمنع الخطأ المطبعي لا التسعير الجادّ. */
export const MAX_PI_PRICE = 1_000_000
export const MAX_STOCK = 1_000_000
export const MAX_NAME = 140
export const MAX_DESCRIPTION = 4_000

export type ListingProblem = { field: string; message: string }

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : NaN
}

/**
 * يفحص حقول المنتج التي يرسلها البائع.
 *
 * partial=true للتعديل: الحقول الغائبة تُترك كما هي، فلا تُشترط.
 * يُعيد قائمة المشاكل — فارغة تعني أنّ الصفّ صالح.
 */
export function validateListing(
  src: Record<string, unknown>,
  opts: { partial?: boolean } = {},
): ListingProblem[] {
  const problems: ListingProblem[] = []
  const partial = opts.partial === true
  const has = (f: string) => src[f] !== undefined

  // ── الاسم ──
  if (!partial || has("name")) {
    const name = typeof src.name === "string" ? src.name.trim() : ""
    if (!name) problems.push({ field: "name", message: "A listing needs a name." })
    else if (name.length > MAX_NAME)
      problems.push({ field: "name", message: `Keep the name under ${MAX_NAME} characters.` })
  }

  // ── الوصف: اختياري، لكن بحدّ ──
  if (has("description") && typeof src.description === "string" && src.description.length > MAX_DESCRIPTION) {
    problems.push({ field: "description", message: `Keep the description under ${MAX_DESCRIPTION} characters.` })
  }

  // ── شروط Pi: الدفع بـ Pi وحده، بلا روابط خارجية ولا سلع ممنوعة ──
  for (const f of ["name", "description", "deal_label", "seller_name"]) {
    const broken = typeof src[f] === "string" ? ruleProblem(src[f] as string) : null
    if (broken) { problems.push({ field: f, message: broken }); break }
  }

  // ── السعر ──
  let price: number | null = null
  if (!partial || has("price")) {
    price = num(src.price)
    if (price === null || Number.isNaN(price)) {
      problems.push({ field: "price", message: "A listing needs a price in Pi." })
    } else if (price <= 0) {
      problems.push({ field: "price", message: "The price has to be more than zero." })
    } else if (price > MAX_PI_PRICE) {
      problems.push({ field: "price", message: `That price looks like a typo — the most is ${MAX_PI_PRICE}π.` })
    }
  }

  // ── السعر الأصلي: إن وُجد فهو خصم، أي أعلى من السعر ──
  if (has("original_price") && src.original_price !== null) {
    const orig = num(src.original_price)
    if (orig === null || Number.isNaN(orig)) {
      problems.push({ field: "original_price", message: "The original price is not a number." })
    } else if (orig < 0) {
      problems.push({ field: "original_price", message: "The original price cannot be negative." })
    } else if (orig > MAX_PI_PRICE) {
      problems.push({ field: "original_price", message: `The original price is above the ${MAX_PI_PRICE}π limit.` })
    } else if (price !== null && !Number.isNaN(price) && orig > 0 && orig < price) {
      // A badge reading "was 10π, now 20π" is a price rise dressed as a saving.
      problems.push({
        field: "original_price",
        message: "The original price has to be higher than the price — otherwise it is not a discount.",
      })
    }
  }

  // ── المخزون ──
  if (has("stock")) {
    const stock = num(src.stock)
    if (stock === null || Number.isNaN(stock)) {
      problems.push({ field: "stock", message: "Stock is not a number." })
    } else if (!Number.isInteger(stock)) {
      problems.push({ field: "stock", message: "Stock has to be a whole number." })
    } else if (stock < 0) {
      problems.push({ field: "stock", message: "Stock cannot be negative." })
    } else if (stock > MAX_STOCK) {
      problems.push({ field: "stock", message: `Stock is above the ${MAX_STOCK} limit.` })
    }
  }

  // ── نهاية العرض: تاريخ صالح في المستقبل ──
  if (has("deal_ends_at") && src.deal_ends_at !== null && src.deal_ends_at !== "") {
    const t = Date.parse(String(src.deal_ends_at))
    if (!Number.isFinite(t)) {
      problems.push({ field: "deal_ends_at", message: "The deal end time is not a valid date." })
    }
  }

  // ── الصور والفيديو: روابط https فقط، وبعدد محدود ──
  const link = (v: unknown) => typeof v === "string" && v.length <= 2_000 && /^https:\/\//.test(v)
  if (has("images") && src.images !== null) {
    if (!Array.isArray(src.images) || !src.images.every(link)) {
      problems.push({ field: "images", message: "One of the photos is not valid. Upload it again." })
    } else if (src.images.length > MAX_PHOTOS) {
      problems.push({ field: "images", message: `A listing can have up to ${MAX_PHOTOS} photos.` })
    }
  }
  if (has("video_url") && src.video_url !== null && src.video_url !== "" && !link(src.video_url)) {
    problems.push({ field: "video_url", message: "The video is not valid. Upload it again." })
  }

  return problems
}

/** رسالة واحدة مختصرة للعرض، أو null إن كان الصفّ صالحاً. */
export function firstProblem(problems: ListingProblem[]): string | null {
  return problems.length ? problems[0].message : null
}
