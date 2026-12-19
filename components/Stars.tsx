'use client'
import { useEffect, useRef } from 'react'
export default function Stars() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!,
      ctx = c.getContext('2d')!
    function resize() {
      const w = innerWidth,
        h = innerHeight,
        d = Math.min(devicePixelRatio, 2)
      c.width = w * d
      c.height = h * d
      ctx.scale(d, d)
      let seed = 565
      const rand = () => {
        seed = (seed * 16807) % 2147483647
        return seed / 2147483647
      }
      for (let i = 0; i < (w * h) / 430; i++) {
        const x = rand() * w,
          y = rand() * h,
          r = 0.25 + 0.9 * rand() ** 5
        ctx.fillStyle = 'rgba(187,213,245,' + (0.12 + 0.62 * rand() ** 3) + ')'
        ctx.beginPath()
        ctx.arc(x, y, r, 0, 2 * Math.PI)
        ctx.fill()
        if (r > 1.12) {
          const g = ctx.createRadialGradient(x, y, 0.2, x, y, 4)
          g.addColorStop(0, 'rgba(127,193,246,.24)')
          g.addColorStop(1, 'rgba(98,176,255,0)')
          ctx.fillStyle = g
          ctx.fillRect(x - 7, y - 7, 14, 14)
        }
      }
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  return <canvas ref={ref} className="stars" aria-hidden />
}
