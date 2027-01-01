// دمج صفحات الكتالوج. المنتج قد يظهر في صفحتين إذا أُضيف منتج جديد أثناء التمرير،
// ونسخ البذور (بلا بائع) تتكرّر بالاسم والسعر عبر الصفحات لا داخل الصفحة فقط.
export function mergePages<T extends { id: number; name: string; price: number; sellerUserId?: string }>(pages: T[][]): T[] {
  const ids = new Set<number>(), seeds = new Set<string>()
  return pages.flat().filter(p => {
    if (ids.has(p.id)) return false
    ids.add(p.id)
    if (p.sellerUserId) return true
    const k = `${p.name}|${p.price}`
    return seeds.has(k) ? false : (seeds.add(k), true)
  })
}

// منتجات البذور الستة: متاجرها أسماء فقط بلا حساب، فلا أحد يشحن ولا أحد يُدفع له.
// تبقى معروضة ولا تُشترى. الشرطان معاً: بائع حقيقي قد يسمّي متجره TechStore، ومنتج
// حقيقي قديم قد يكون بلا حساب مرتبط — ولا يُوقف أيّ منهما.
const DEMO_STORES = new Set(["TechStore", "SportGear", "HomeStore", "FashionHub"])
export function isDemoListing(sellerUserId: string | number | null | undefined, sellerName: string | null | undefined): boolean {
  return !sellerUserId && DEMO_STORES.has((sellerName ?? "").trim())
}
