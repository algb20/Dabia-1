"use client"
// معرض المنتج: صور وفيديو بالسحب، وشريط مصغّرات تحته. وسيط واحد = صورة واحدة بلا شريط.
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Play, Volume2, VolumeX } from "lucide-react"

type Item = { kind: "image" | "video"; src: string }

function VideoSlide({ src, active }: { src: string; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [muted, setMuted] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (!active) { v.pause(); return }
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) v.play().catch(() => {})
  }, [active])
  if (failed) return <div className="flex h-full w-full items-center justify-center bg-black px-6 text-center text-[12px] text-white/80">This video cannot be played on this device.</div>
  return (
    <div className="relative h-full w-full bg-black">
      <video ref={ref} src={src} muted={muted} loop playsInline preload="metadata" className="h-full w-full object-contain"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />
      <button type="button" aria-label={playing ? "Pause video" : "Play video"} className="absolute inset-0 flex items-center justify-center"
        onClick={() => { const v = ref.current; if (v) v.paused ? v.play().catch(() => {}) : v.pause() }}>
        {!playing && <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60"><Play className="h-6 w-6 fill-white text-white" aria-hidden /></span>}
      </button>
      <button type="button" aria-label={muted ? "Turn sound on" : "Turn sound off"} onClick={() => setMuted(m => !m)}
        className="absolute end-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white">
        {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  )
}

export default function ProductGallery({ items, name, fallback, children }: {
  items: Item[]; name: string
  /** يُرسم حين لا توجد صورة حقيقية (رمز أو لوحة ملوّنة). */
  fallback: ReactNode
  /** الشارات والسعر فوق الصورة. */
  children?: ReactNode
}) {
  const track = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const key = items.map(i => i.src).join("|")
  useEffect(() => {
    const el = track.current
    setAt(0)
    if (!el || items.length < 2) return
    // المراقب لا scrollLeft: قيمته سالبة في العربية وتختلف بين المتصفّحات.
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setAt(Number((e.target as HTMLElement).dataset.i)) }), { root: el, threshold: 0.6 })
    Array.from(el.children).forEach(c => io.observe(c))
    return () => io.disconnect()
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = (i: number) => {
    const el = track.current, to = el?.children[i] as HTMLElement | undefined
    if (el && to) el.scrollBy({ left: to.getBoundingClientRect().left - el.getBoundingClientRect().left, behavior: "smooth" })
  }
  return (
    <>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-secondary/30">
        {items.length === 0 ? fallback : (
          <div ref={track} className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {items.map((m, i) => (
              <div key={m.src} data-i={i} className="h-full w-full shrink-0 snap-center">
                {m.kind === "video"
                  ? <VideoSlide src={m.src} active={at === i} />
                  : <img src={m.src} alt={items.length > 1 ? `${name} ${i + 1}` : name} loading={i ? "lazy" : "eager"} decoding="async" className="h-full w-full object-cover"
                      onError={e => { (e.target as HTMLImageElement).style.opacity = "0" }} />}
              </div>
            ))}
          </div>
        )}
        {/* فوق الصورة للعرض فقط، فلا تحجب السحب ولا زرّ التشغيل. */}
        <div className="pointer-events-none absolute inset-0">{children}</div>
      </div>
      {items.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pt-3" role="group" aria-label="Product photos and video">
          {items.map((m, i) => (
            <button key={m.src} type="button" onClick={() => go(i)} aria-current={at === i}
              aria-label={m.kind === "video" ? "Show video" : `Show photo ${i + 1}`}
              className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 bg-secondary ${at === i ? "border-amber-400" : "border-transparent opacity-70"}`}>
              {m.kind === "video"
                ? <><video src={`${m.src}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" /><span className="absolute inset-0 flex items-center justify-center bg-black/30"><Play className="h-4 w-4 fill-white text-white" aria-hidden /></span></>
                : <img src={m.src} alt="" loading="lazy" className="h-full w-full object-cover" />}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
