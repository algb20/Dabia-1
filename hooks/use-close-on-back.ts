"use client"
// ─── زر الرجوع داخل التطبيق ──────────────────────────────────────────────────
// المشكلة الجذرية: صفحات المنتج والنوافذ تُفتح كحالة React فقط بدون إدخال في
// سجل المتصفح، فكان زر الرجوع (في الهاتف/المتصفح) يُخرج المستخدم من التطبيق
// كله. الحل — نمط التطبيقات العالمية: كل طبقة مفتوحة تسجّل إدخالاً في history،
// وزر الرجوع يغلق الطبقة العليا فقط. مستمع popstate واحد على مستوى الوحدة +
// مكدس إغلاقات، فلا تتضارب الطبقات المتداخلة (منتج ← مشاركة ← ...).
import { useEffect, useRef } from "react"

type OverlayEntry = { id: number; close: () => void }
const overlayStack: OverlayEntry[] = []
let overlaySeq = 0
let suppressNextPop = false
let overlayListenerInstalled = false
function ensureOverlayListener() {
  if (overlayListenerInstalled || typeof window === "undefined") return
  overlayListenerInstalled = true
  window.addEventListener("popstate", () => {
    if (suppressNextPop) { suppressNextPop = false; return }
    const top = overlayStack.pop()
    if (top) top.close()
  })
}
// Mirror "is any sheet open?" onto the document so plain CSS can react to it.
// Driven off overlayStack rather than a boolean because sheets nest — opening
// checkout over a product page must not clear the flag when checkout closes.
//
// This exists because z-index alone did not hold: the Discover button is a
// root-level fixed element and the product sheet is another, and the button
// kept winning the hit test over the bottom of the sheet — covering the left
// third of "Buy Now with Pi". Rather than keep bidding z-indexes up against
// each other, the button is simply not shown while a sheet is open, which is
// also the right behaviour: an off-platform price-comparison link has no
// business sitting on top of a checkout.
function syncOverlayFlag() {
  if (typeof document === "undefined") return
  const root = document.documentElement
  if (overlayStack.length > 0) root.dataset.overlay = "1"
  else delete root.dataset.overlay
}

export function useCloseOnBack(onClose: () => void) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    ensureOverlayListener()
    const entry: OverlayEntry = { id: ++overlaySeq, close: () => ref.current() }
    overlayStack.push(entry)
    syncOverlayFlag()
    window.history.pushState({ dabiaOverlay: entry.id }, "")
    // The path this overlay was opened on. An overlay can unmount for two very
    // different reasons and the cleanup has to tell them apart.
    const openedAt = window.location.pathname
    return () => {
      const idx = overlayStack.indexOf(entry)
      if (idx !== -1) {
        overlayStack.splice(idx, 1)
        // أُغلقت الطبقة برمجياً (زر X مثلاً) — نستهلك إدخال history الخاص بها
        // بصمت حتى لا يحتاج المستخدم ضغطة رجوع إضافية لاحقاً.
        //
        // But only when we are still on the path the overlay opened on. If the
        // path changed, this unmount was caused by the user following a link
        // out of the sheet, and history.back() would undo that navigation and
        // drop them right back where they started. That is what happened to
        // every link inside a product sheet: the route changed, the sheet
        // unmounted, and the cleanup immediately cancelled the route change.
        if (window.location.pathname === openedAt) {
          suppressNextPop = true
          window.history.back()
        }
      }
      syncOverlayFlag()
    }
  }, [])
}
