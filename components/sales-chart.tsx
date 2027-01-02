"use client"
// مبيعات 30 يوماً: عمود لكل يوم، سلسلة واحدة، مع قيمة اليوم عند اللمس وجدول بديل.
import { useState } from "react"

type Day = { day: string; sales: number; orders: number }
const W = 340, H = 132, L = 34, B = 18, T = 8
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 })
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
function nice(max: number): number {
  if (max <= 0) return 10
  const p = 10 ** Math.floor(Math.log10(max)), m = max / p
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p
}

export function SalesChart({ days }: { days: Day[] }) {
  const [at, setAt] = useState<number | null>(null)
  const top = nice(Math.max(...days.map((d) => d.sales)))
  const slot = (W - L) / days.length, bar = Math.min(slot - 2, 24)
  const y = (v: number) => T + (H - T - B) * (1 - v / top)
  const on = at == null ? null : days[at]
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.floor((((e.clientX - r.left) / r.width) * W - L) / slot)
    setAt(i >= 0 && i < days.length ? i : null)
  }
  return (
    <figure className="space-y-2">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-bold">Sales per day, last 30 days</span>
        <span className="min-h-4 text-[11px] text-muted-foreground" translate="no" dir="ltr" aria-live="polite">{on ? `${short(on.day)} · ${fmt(on.sales)}π · ${on.orders}` : ""}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" role="img" aria-label="Sales per day, last 30 days" direction="ltr"
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
            <text x={L - 5} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground" fontSize={9}>{fmt(v)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = L + i * slot + (slot - bar) / 2, h = y(0) - y(d.sales), r = Math.min(4, h, bar / 2)
          return d.sales > 0 && (
            <path key={d.day} d={`M${x} ${y(0)}V${y(d.sales) + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z`}
              className="fill-[#0d9488] dark:fill-[#27a594]" opacity={at == null || at === i ? 1 : 0.45} />
          )
        })}
        {[0, 14, 29].map((i) => <text key={i} x={L + i * slot + slot / 2} y={H - 4} textAnchor={i === 0 ? "start" : i === 29 ? "end" : "middle"} className="fill-muted-foreground" fontSize={9}>{short(days[i].day)}</text>)}
      </svg>
      <details className="text-[11px]">
        <summary className="min-h-8 cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="w-full" translate="no">
          <tbody>{days.filter((d) => d.orders).map((d) => <tr key={d.day} className="border-t border-border"><td className="py-1">{short(d.day)}</td><td className="text-end">{d.orders}</td><td className="text-end font-bold">{fmt(d.sales)}π</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  )
}
