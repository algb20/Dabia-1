// «شاهدته أخيراً» — على جهاز المستخدم وحده، لا يُرسل إلى أي مكان.
export type RecentItem = { id: number; name: string; price: number; image: string }
const KEY = "dabia_recent", MAX = 12

export function recent(): RecentItem[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : [] } catch { return [] }
}
export function remember(item: RecentItem): void {
  // صورة مضمّنة بآلاف الأحرف تملأ التخزين؛ يُحفظ رابطها فقط.
  const slim = { ...item, image: item.image.length > 500 ? "" : item.image }
  try { localStorage.setItem(KEY, JSON.stringify([slim, ...recent().filter((x) => x.id !== item.id)].slice(0, MAX))) } catch {}
}
export function forgetRecent(): void { try { localStorage.removeItem(KEY) } catch {} }
