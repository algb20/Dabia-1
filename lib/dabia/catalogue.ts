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
