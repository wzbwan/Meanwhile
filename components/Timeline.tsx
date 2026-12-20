import { useEffect, useRef, useState } from 'react'
import { Play, Pause, SkipBack, SkipForward, ChevronDown } from 'lucide-react'
import { years, yr, epoch } from '../lib/atlas'

const bounds = [-3400, ...years, 2024]
function position(year: number) {
  const idx = bounds.findIndex((v) => v >= year)
  if (idx <= 0) return 0
  return (idx - 1 + (year - bounds[idx - 1]) / (bounds[idx] - bounds[idx - 1])) / (bounds.length - 1)
}
function at(x: number) {
  const progress = Math.max(0, Math.min(0.9999999, x)) * (bounds.length - 1)
  const i = Math.floor(progress),
    t = progress - i
  if (t < 0.19) return bounds[i]
  if (t > 0.81) return bounds[i + 1]
  return Math.round(bounds[i] + (bounds[i + 1] - bounds[i]) * t) || 1
}
export default function Timeline({
  year,
  go,
  busy,
}: {
  year: number
  go: (n: number) => void
  busy: boolean
}) {
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [preview, setPreview] = useState<number>()
  const scale = useRef<HTMLDivElement>(null)
  const next = years.find((y) => y > year) ?? years[0]
  const prev =
    years
      .slice()
      .reverse()
      .find((y) => y < year) ?? years[years.length - 1]
  const current = preview ?? year
  useEffect(() => {
    if (!playing || busy) return
    const id = setTimeout(() => go(next), 3500 / speed)
    return () => clearTimeout(id)
  }, [playing, speed, go, next, busy])
  function underPointer(e: React.PointerEvent) {
    const rect = scale.current!.getBoundingClientRect()
    return at((e.clientX - rect.left) / rect.width)
  }
  function jump(n: number) {
    setPlaying(false)
    go(n)
  }
  return (
    <footer className="timeline glass">
      <div className="transport">
        <button className="skip" title="上一历史切片" onClick={() => jump(prev)}>
          <SkipBack fill="currentColor" />
        </button>
        <button
          className="play"
          title={playing ? '暂停' : '播放历史切片'}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button className="skip" title="下一历史切片" onClick={() => jump(next)}>
          <SkipForward fill="currentColor" />
        </button>
      </div>
      <div
        className="scale"
        ref={scale}
        role="slider"
        aria-label="历史时间轴"
        tabIndex={0}
        aria-valuemin={-3400}
        aria-valuemax={2024}
        aria-valuenow={current}
        aria-valuetext={epoch(current)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') jump(Math.max(-3400, year - 1 || -1))
          if (e.key === 'ArrowRight') jump(Math.min(2024, year + 1 || 1))
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setPlaying(false)
          setPreview(underPointer(e))
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setPreview(underPointer(e))
        }}
        onPointerCancel={() => setPreview(undefined)}
        onPointerUp={(e) => {
          setPreview(undefined)
          jump(underPointer(e))
        }}
      >
        <div className="rule">
          <div style={{ width: position(current) * 100 + '%' }} />
        </div>
        {years.map((v, i) => (
          <div
            key={v}
            className={'yearTick ' + (i % 2 ? 'minor ' : '') + (v === current ? 'chosen' : '')}
            style={{ left: position(v) * 100 + '%' }}
          >
            <i />
            {yr(v)}
          </div>
        ))}
        <b
          className={'knob' + (preview === undefined ? ' settled' : '')}
          style={{ left: position(current) * 100 + '%' }}
        >
          {preview !== undefined || !years.includes(current) ? <span>{epoch(current)}</span> : null}
        </b>
      </div>
      <button
        className="speed"
        title="切换播放速度"
        onClick={() => setSpeed(speed === 1 ? 2 : speed === 2 ? 0.5 : 1)}
      >
        {speed}× <ChevronDown size={14} />
      </button>
    </footer>
  )
}
