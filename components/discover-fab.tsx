"use client"

// ═══════════════════════════════════════════════════════════════════════════
// DiscoverFab — جسر عائم من التطبيق إلى موقع Dabia Discover.
//
// التصميم: حلقتان تتمدّدان ببطء (تردّدات) خلف زر زجاجي هادئ. لا وميض ولا
// إبهار — نبضة كل 3.2 ثانية بشفافية منخفضة، وتتوقّف تماماً إذا فضّل المستخدم
// تقليل الحركة (prefers-reduced-motion). يظهر على صفحات التطبيق فقط، ويُخفى
// داخل الموقع نفسه ومسارات ملء الشاشة (الفيد/البث) حتى لا يعترض المحتوى.
// ═══════════════════════════════════════════════════════════════════════════
import { useEffect, useState } from "react"
import { BadgeCheck } from "lucide-react"
import { usePiMode } from "@/components/pi-mode"

export default function DiscoverFab({ hidden = false }: { hidden?: boolean }) {
  // يُركّب بعد الترطيب فقط — يمنع أي اختلاف بين الخادم والعميل
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  // Steps aside while you read. A pill pinned above the tab bar sits on top of
  // whatever happens to be at that scroll position — on the Space tab it
  // landed squarely on the group-deals copy. Hiding on the way down and
  // returning on the way up is what a floating action is expected to do, and
  // it costs the user nothing: scrolling back up is how you reach for it.
  const [retracted, setRetracted] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const y = window.scrollY
        // 6px of slack so a jittery finger does not flicker it.
        if (Math.abs(y - last) > 6) {
          setRetracted(y > last && y > 120)
          last = y
        }
      })
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame) }
  }, [])
  // على سطح Pi لا يظهر هذا الجسر إطلاقاً: مسار /discover نفسه مُحوَّل هناك
  // (middleware.ts)، فزرٌّ يقود إلى تحويل ليس ميزة بل عنصر واجهة معطّل.
  const piMode = usePiMode()
  if (!mounted || hidden || piMode !== false) return null

  // z-30, not z-40. At z-40 this tied with the product sheet and the checkout
  // overlay, so it painted on top of them — on a product page it sat directly
  // over "Buy Now with Pi", covering the one button the whole app exists for.
  // Everything that overlays the page here is z-40 or above and everything
  // that is page content is z-30 or below; this is page content, so a sheet
  // now covers it the way it should.
  return (
    <a
      href="/discover"
      aria-label="Dabia Discover — فهرس المنتجات الأصلية ومقارنة الأسعار"
      title="Discover — مقارنة الأسعار من المصادر الرسمية"
      className={`dbf-root group fixed bottom-24 z-30 flex h-11 items-center rounded-full transition-all duration-300 ${
        retracted ? "pointer-events-none translate-y-6 opacity-0" : "translate-y-0 opacity-100"
      }`}
      // Tracks the app shell instead of the window. The shell centres and
      // caps at max-w-7xl (80rem), so on a wide monitor a pill pinned to
      // left-4 floated in the empty margin, visibly detached from the app it
      // belongs to. max() keeps it 1rem from the window edge while the shell
      // still fills it.
      style={{ left: "max(1rem, calc(50vw - 40rem + 1rem))" }}
      aria-hidden={retracted}
      tabIndex={retracted ? -1 : undefined}
    >
      {/* حلقات التردّد — زخرفية بحتة */}
      <span aria-hidden className="dbf-ring dbf-ring-1" />
      <span aria-hidden className="dbf-ring dbf-ring-2" />

      {/* جسم الزر — بعنوان صريح. الأيقونة وحدها في دائرة كانت تُقرأ كعنصر
          شارد فوق البطاقات، ولا تُنبئ المستخدم بوجهتها. شارة التوثيق تميّزه
          عن تبويب Discover داخل التطبيق. */}
      <span className="dbf-core relative flex h-11 items-center gap-2 rounded-full pl-3 pr-4">
        <BadgeCheck className="h-[18px] w-[18px] shrink-0 text-[hsl(var(--primary))] transition-transform duration-300 group-hover:scale-110" />
        {/* Labelled "Compare", not "Discover": the bottom nav already has a
            Discover tab, and two controls with the same word leading to
            different places is a navigation defect, not branding. "Compare"
            also says what the site is for — prices across stores. */}
        <span className="text-[12px] font-bold tracking-tight text-foreground/90">Compare</span>
      </span>

      <style jsx>{`
        .dbf-root {
          -webkit-tap-highlight-color: transparent;
        }
        /* الجسم: زجاجي داكن بحدّ رفيع — يتناسق مع الهيدر والبطاقات */
        .dbf-core {
          background: hsl(var(--card) / 0.92);
          border: 1px solid hsl(var(--primary) / 0.28);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          box-shadow:
            0 4px 16px hsl(20 14% 2% / 0.45),
            inset 0 1px 0 hsl(var(--primary) / 0.1);
          transition: border-color 0.3s ease, transform 0.3s ease;
        }
        .dbf-root:hover .dbf-core {
          border-color: hsl(var(--primary) / 0.55);
          transform: scale(1.06);
        }
        .dbf-root:active .dbf-core {
          transform: scale(0.94);
        }

        /* حلقات التردّد: تتمدّد وتتلاشى — شفافية منخفضة، بلا وهج */
        .dbf-ring {
          position: absolute;
          inset: 0;
          border-radius: 9999px;
          border: 1px solid hsl(var(--primary) / 0.5);
          opacity: 0;
          pointer-events: none;
          animation: dbf-pulse 3.2s cubic-bezier(0.22, 0.61, 0.36, 1) infinite;
        }
        /* الحلقة الثانية تتأخّر — يعطي إحساس الموجة المتتابعة */
        .dbf-ring-2 {
          animation-delay: 1.15s;
        }

        @keyframes dbf-pulse {
          0%   { transform: scale(1);    opacity: 0.42; }
          70%  { transform: scale(1.75); opacity: 0;    }
          100% { transform: scale(1.75); opacity: 0;    }
        }

        /* احترام تفضيل تقليل الحركة — تختفي النبضة تماماً */
        @media (prefers-reduced-motion: reduce) {
          .dbf-ring { animation: none; opacity: 0; }
          .dbf-core { transition: none; }
        }
      `}</style>
    </a>
  )
}
