import { useEffect, useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'

export interface MonthMark { label: string; offset: number; count: number }

export default function TimeScrubber({ marks, origin, onJump }: {
  marks: MonthMark[]
  origin: React.RefObject<HTMLDivElement | null>
  onJump: (mark: MonthMark) => void
}) {
  const [current, setCurrent] = useState(0)
  const [active, setActive] = useState<number>()
  const [shown, setShown] = useState(false)
  const rail = useRef<HTMLDivElement>(null)
  const last = marks.length - 1
  const value = Math.min(active ?? current, last)
  const percent = value / last * 100

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function track() {
      if (!origin.current) return
      const offset = -origin.current.getBoundingClientRect().top
      const end = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      let index = 0
      while (index + 1 < marks.length && marks[index + 1].offset <= offset + 45) index++
      setCurrent(end ? marks.length - 1 : index)
      setShown(offset > 0)
      clearTimeout(timer)
      timer = setTimeout(() => setShown(false), 2000)
    }
    window.addEventListener('scroll', track, { passive: true })
    return () => { window.removeEventListener('scroll', track); clearTimeout(timer) }
  }, [marks, origin])

  function drag(y: number) {
    const rect = rail.current!.getBoundingClientRect()
    const i = Math.max(0, Math.min(last, Math.round((y - rect.top) / rect.height * last)))
    if (i === active) return
    setActive(i)
    onJump(marks[i])
  }

  return <div ref={rail} className={`pointer-events-none fixed top-[11dvh] z-20 h-[73dvh] w-12 text-xs tabular-nums transition-opacity focus-within:opacity-100 motion-reduce:transition-none ${shown || active != null ? 'opacity-100' : 'opacity-0'}`}
    style={{ right: 'max(4px, (100vw - 72rem) / 2 - 52px)' }}>
    {active != null && <div className="absolute -inset-y-4 inset-x-0 rounded-xl border bg-card/95 shadow">
      {marks.map((m, i) => (i === 0 || marks[i - 1].label.slice(0, 4) !== m.label.slice(0, 4)) &&
        <span key={m.label} className="absolute left-1/2 -translate-x-1/2 text-muted-foreground" style={{ top: `${i * 95 / last}%` }}>{m.label.slice(0, 4)}</span>)}
    </div>}
    <button type="button" role="slider" aria-label="时间轴" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={last}
      aria-valuenow={value} aria-valuetext={marks[value].label}
      className={`absolute right-0 h-9 w-12 -translate-y-1/2 cursor-ns-resize touch-none select-none rounded-l-xl rounded-r-md bg-foreground/90 font-medium text-background shadow-md focus-visible:pointer-events-auto ${shown || active != null ? 'pointer-events-auto' : ''}`}
      style={{ top: percent + '%' }}
      onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag(e.clientY) }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e.clientY) }}
      onLostPointerCapture={() => setActive(undefined)}
      onKeyDown={e => {
        const next = { ArrowUp: value - 1, ArrowDown: value + 1, Home: 0, End: last }[e.key]
        if (next == null) return
        e.preventDefault()
        onJump(marks[Math.max(0, Math.min(last, next))])
      }}>
      {marks[value].label.slice(0, 4)}
      {active != null && <span className="absolute right-14 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-amber-400 px-3 py-2 font-semibold text-stone-950 shadow">
        {marks[value].label}
      </span>}
    </button>
    <button aria-label="回到顶部" onClick={() => window.scrollTo({ top: 0 })}
      className={`absolute -bottom-16 right-1.5 grid size-9 place-items-center rounded-full border bg-card shadow-md focus-visible:pointer-events-auto ${shown ? 'pointer-events-auto' : ''}`}>
      <ArrowUp size={17} />
    </button>
  </div>
}
