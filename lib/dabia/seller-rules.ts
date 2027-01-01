// شروط البيع في Dabia — دوالّ نقيّة يستعملها الخادم والواجهة معاً.
//
// المصدر: شروط الإدراج في Mainnet (الدفع بـ Pi وحده، بلا تحويل إلى مواقع خارجية)
// https://pi-apps.github.io/community-developer-guide/docs/gettingStarted/mainnetListingRequirements/
// وشروط استخدام Pi (18 سنة فأكثر): https://socialchain.app/tos
//
// الفحص النصّي يلتقط المخالفة الصريحة فقط، ولا يغني عن البلاغات والمراجعة.

export const SELLER_RULES_VERSION = "2027-01"
export const SELLER_ROLES = ["merchant", "company", "factory", "agent", "service_provider", "partner"] as const
export const MAX_STORE_NAME = 40

export const SELLER_RULES = [
  "Sell for Pi only. No cash, bank transfer, card or other coins.",
  "Keep the whole sale inside Dabia. No outside links, phone numbers or chat apps in a listing.",
  "No illegal, controlled or regulated goods, no counterfeits and no gambling.",
  "Do not sell or exchange Pi itself, Pi accounts or identity checks.",
  "Use your own photos and describe the item honestly.",
  "Ship on time. You are paid in Pi after the buyer confirms delivery.",
] as const

export const canSell = (u: { role?: string | null; status?: string | null } | null | undefined): boolean =>
  !!u && u.status === "active" && (SELLER_ROLES as readonly string[]).includes(u.role ?? "")

export type StoreRequest = { storeName?: unknown; adult?: unknown; kyc?: unknown; rules?: unknown }

export function checkStore(b: StoreRequest): { storeName: string } | { error: string } {
  const storeName = typeof b.storeName === "string" ? b.storeName.replace(/\s+/g, " ").trim() : ""
  if (storeName.length < 2) return { error: "Choose a store name." }
  if (storeName.length > MAX_STORE_NAME) return { error: `Keep the store name under ${MAX_STORE_NAME} characters.` }
  // اسم المتجر يظهر بجانب المنتج: لا ينتحل صفة Pi أو التطبيق نفسه.
  if (/\bpi\s*(network|core\s*team|official|browser|wallet)\b|\bdabia\b|[<>]/i.test(storeName))
    return { error: "This name can be mistaken for Pi Network or Dabia. Choose another one." }
  if (ruleProblem(storeName)) return { error: "Choose a store name without links or contact details." }
  if (b.adult !== true) return { error: "You have to be 18 or older to sell." }
  if (b.kyc !== true) return { error: "You need a verified Pi account and a Pi Wallet to get paid." }
  if (b.rules !== true) return { error: "Accept the selling rules to continue." }
  return { storeName }
}

// كل نمط يشترط سياق المخالفة لا الكلمة وحدها: «ولاعة سجائر للسيارة» و«إشعارات WhatsApp»
// و«محفظة تتّسع لبطاقات» منتجات عادية.
const COIN = "(?:paypal|usdt|usdc|bitcoin|btc|ethereum|binance|western\\s+union|baridimob|ccp)"
const CASH = "(?:cash|bank\\s+transfer|(?:credit|debit)\\s+card|dollars?|euros?|usd|eur)"
const NO_CHAT = "Do not add chat apps or phone numbers. Buyers can message you in Dabia."
const PI_ONLY = "Sales on Dabia are paid in Pi only. Remove the other payment method."
const BANNED = "This kind of item is not allowed on Dabia."
const RULES: [RegExp, string][] = [
  [/https?:\/\/|\bwww\.|\b(?:t\.me|wa\.me|bit\.ly)\b|\b[a-z0-9-]{2,}\.(?:com|net|org|shop|store)\b/i, "Listings cannot contain outside links. Keep the sale inside Dabia."],
  [/\b(?:whats\s?app|telegram|viber)\b\s*(?:me\b|us\b|number|[:+@\d])|\b(?:contact|order|chat\s+with|(?:message|text)\s+(?:me|us))\b[^.\n]{0,20}\b(?:whats\s?app|telegram|viber)\b/i, NO_CHAT],
  [/(?:واتس\s?[اأ]?ب?|ت[يل]{1,3}[جغق]رام)\s*[:+\d]|(?:راسل|تواصل|اتصل|للطلب)[^.\n]{0,25}(?:واتس|ت[يل]{1,3}[جغق]رام)/, NO_CHAT],
  [/(?:\+|\b00)[1-9][\d\s().-]{7,}\d/, NO_CHAT],
  [new RegExp(`\\b(?:pay(?:ment|able)?|paid)\\b[^.\\n]{0,25}\\b(?:${COIN}|${CASH})\\b|\\b(?:accept(?:s|ed|ing)?|send)\\b[^.\\n]{0,15}\\b${COIN}\\b|\\b(?:${COIN}|cash)\\s+(?:only|accepted|payment)\\b|\\bcash\\s+on\\s+delivery\\b`, "i"), PI_ONLY],
  [/الدفع\s+(?:نقد|كاش|عند\s+الاستلام|بالدولار|باليورو|بالدينار)|تحويل\s+بنكي/, PI_ONLY],
  [/\b(?:sell|selling|buy|exchange|swap)\s+(?:my\s+|your\s+)?(?:\d+\s*)?pi\s+(?:coins?|tokens?|for|to)\b|\bpi\s+(?:accounts?\s+for\s+sale|to\s+(?:usdt|cash|usd))\b|\bkyc\s+(?:service|slot|bypass|for\s+sale)\b|(?:بيع|شراء)\s+(?:عملة|رصيد|حساب)\s+(?:الباي|باي|pi)/i, "Pi itself, Pi accounts and identity checks cannot be sold here."],
  [/\b(?:passphrase|seed\s+phrase|private\s+key)\b|العبارة\s+السرية/i, "Never ask for a wallet passphrase."],
  [/\b(?:firearms?|handguns?|ammunition|explosives?|cocaine|heroin|cannabis|marijuana|fentanyl|vapes?|e-cigarettes?|prescription\s+(?:drugs?|pills?))\b|\bcigarettes?\b(?!\s*(?:lighter|socket|plug|case))|كوكايين|هيروين|مخدرات|ذخيرة/i, BANNED],
  [/\b(?:fake|forged)\s+(?:passports?|ids?|licen[cs]es?|diplomas?)\b/i, BANNED],
  [/\b(?:casino|betting|lottery|raffle\s+tickets?)\b|قمار|يانصيب/i, "Gambling and lotteries are not allowed on Dabia."],
  [/\b(?:counterfeit|first\s+copy|1:1\s+copy|replica\s+(?:watch(?:es)?|bags?|shoes|sneakers))\b/i, "Copies of branded goods are not allowed on Dabia."],
]

/** سبب رفض النصّ، أو null إن لم يخالف شرطاً صريحاً. */
export function ruleProblem(text: string): string | null {
  for (const [re, message] of RULES) if (re.test(text)) return message
  return null
}
