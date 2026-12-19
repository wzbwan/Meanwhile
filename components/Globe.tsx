'use client'
import { useEffect, useRef } from 'react'
import { rad, surface, unproject, Camera } from '../lib/surface'
import type { Item, ViewData, Pos } from '../lib/atlas'

export type Flight = Pos & { zoom?: number }
export type Layers = { areas: boolean; names: boolean; events: boolean; grid: boolean }
export type GlobeProps = {
  view: ViewData
  active?: Item
  flight: Flight
  layers: Layers
  choose: (p: Item) => void
  zoom: (step: (n: number) => void) => void
}
const clamped = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const longitude = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180
const font = '"Songti SC", "STSong", "Noto Serif CJK SC", serif'
type Hit = { x: number; y: number; w: number; h: number; item: Item }
const hit = (a: Hit, x: number, y: number) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h
const home = { lon: 94, lat: 29, zoom: 1 }
export default function Globe(props: GlobeProps) {
  const world = useRef<HTMLCanvasElement>(null)
  const labels = useRef<HTMLCanvasElement>(null)
  const sync = useRef<(input: GlobeProps) => void>(() => {})
  useEffect(() => {
    const c = labels.current!,
      ctx = c.getContext('2d')!
    let width = 0,
      height = 0,
      radius = 0,
      raf = 0,
      dirty = true
    let input: GlobeProps,
      cam: Camera = { ...home },
      target = { ...home }
    let hits: Hit[] = [],
      hovered: Item | undefined
    const pointers = new Map<number, number[]>()
    let moved = false,
      start = [0, 0],
      distance = 0
    const render = surface(world.current!, schedule)
    function schedule() {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    function resize() {
      width = c.clientWidth
      height = c.clientHeight
      const d = Math.min(devicePixelRatio, 2)
      c.width = width * d
      c.height = height * d
      ctx.setTransform(d, 0, 0, d, 0, 0)
      schedule()
    }
    function zoom(n: number) {
      target.zoom = clamped(target.zoom * 2 ** n, 0.68, 7)
      schedule()
    }
    sync.current = (next) => {
      if (
        !input ||
        input.active !== next.active ||
        next.view !== input.view ||
        next.layers.areas !== input.layers.areas
      )
        dirty = true
      if (next.flight !== input?.flight)
        target = { ...next.flight, zoom: next.flight.zoom ?? target.zoom }
      input = next
      next.zoom(zoom)
      schedule()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(c)
    function draw() {
      raf = 0
      if (!input || !width || !height) return
      let animating = false
      for (const key of ['lon', 'lat', 'zoom'] as const) {
        let d = target[key] - cam[key]
        if (key === 'lon') d = longitude(d)
        if (Math.abs(d) > 0.001) {
          cam[key] += d * (matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0.145)
          animating = true
        } else cam[key] = target[key]
      }
      if (dirty) {
        render.update(input.view, input.active, input.layers.areas)
        dirty = false
      }
      radius = Math.min(width * 0.445, height * 0.46) * cam.zoom
      render.draw(width, height, radius, cam, input.layers.grid)
      ctx.clearRect(0, 0, width, height)
      hits = []
      const tilt = cam.lat * rad
      function project(p: Pos) {
        const a = (p.lon - cam.lon) * rad,
          b = p.lat * rad,
          cos = Math.cos(b)
        const z = cos * Math.cos(a) * Math.cos(tilt) + Math.sin(b) * Math.sin(tilt)
        const x = width / 2 + radius * cos * Math.sin(a)
        const y =
          height / 2 - radius * (Math.sin(b) * Math.cos(tilt) - cos * Math.cos(a) * Math.sin(tilt))
        return { x, y, z }
      }
      const { active, layers } = input
      const items = input.view.items
      const available = items.filter(
        (p) => p.key !== active?.key && (p.event || p.story ? layers.events : layers.names),
      )
      const small = width < 600
      function marker(p: Item) {
        const { x, y, z } = project(p)
        const selected = p === active
        if (z < 0.14 || x < 5 || x > width - 5 || y < 8 || y > height - 8) return
        if (!selected && p.area && !p.region && p.area.area_km2 < 240000 / (cam.zoom * cam.zoom)) return
        const large = selected || hovered === p
        const size = (selected ? 20 : p.region ? 16 : 14) - (small ? 2 : 0)
        const caption = p.label.length > 17 ? p.label.slice(0, 15) + '…' : p.label
        ctx.font = (p.region || large ? 'bold ' : '500 ') + size + 'px ' + font
        const w = ctx.measureText(caption).width
        const gold = large || !!p.region,
          special = p.story || p.event
        const color = selected ? '#ffd479' : gold ? '#ffe1a3' : special ? '#95e6e3' : '#f0e7d2'
        const padding = large ? 20 : 10
        const box = {
          x: x - w / 2 - 5,
          y: y - padding - size - 6,
          w: w + 10,
          h: padding + size + 13,
          item: p,
        }
        if (box.x < 0 || box.x + box.w > width || box.y < 0) return
        if (small && box.y < 96 && box.x < 125) return
        if (small && box.y < 165 && box.x + box.w > width - 58) return
        if (
          hits.some(
            (a) =>
              box.x < a.x + a.w + 5 &&
              a.x < box.x + box.w + 5 &&
              box.y < a.y + a.h + 4 &&
              a.y < box.y + box.h + 4,
          )
        ) {
          // Keep nearby events discoverable without placing text on top of a label.
          if (
            (special || p.region) &&
            !hits.some((a) => hit(a, x, y) || hit(a, x - 5, y) || hit(a, x + 5, y))
          ) {
            ctx.save()
            ctx.translate(x, y)
            ctx.rotate(Math.PI / 4)
            ctx.shadowColor = '#081220'
            ctx.shadowBlur = 4
            ctx.fillStyle = color
            if (special) ctx.fillRect(-3.4, -3.4, 6.8, 6.8)
            else {
              ctx.beginPath()
              ctx.arc(0, 0, 3, 0, Math.PI * 2)
              ctx.fill()
            }
            ctx.restore()
            hits.push({ item: p, x: x - 6, y: y - 6, w: 12, h: 12 })
          }
          return
        }
        hits.push(box)
        ctx.save()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        ctx.shadowColor = '#030a13'
        ctx.shadowBlur = 5
        ctx.lineJoin = 'round'
        ctx.strokeStyle = 'rgba(5,13,22,.76)'
        ctx.lineWidth = 3
        ctx.strokeText(caption, x, y - padding)
        ctx.fillStyle = color
        ctx.fillText(caption, x, y - padding)
        ctx.translate(x, y)
        if (large) {
          const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 26)
          glow.addColorStop(0, '#ffc660b0')
          glow.addColorStop(1, '#ffc66000')
          ctx.fillStyle = glow
          ctx.fillRect(-26, -26, 52, 52)
        }
        ctx.shadowColor = '#000'
        ctx.shadowBlur = 3
        if (special) ctx.rotate(Math.PI / 4)
        function point(r: number) {
          ctx.beginPath()
          if (special) ctx.rect(-r, -r, 2 * r, 2 * r)
          else ctx.arc(0, 0, r, 0, Math.PI * 2)
        }
        if (large || p.region) {
          point(large ? 12 : 5.7)
          ctx.lineWidth = large ? 1.7 : 1
          ctx.strokeStyle = color
          ctx.stroke()
        }
        ctx.fillStyle = large ? '#fff2b0' : color
        point(large ? 5.5 : p.region ? 3 : 2.4)
        ctx.fill()
        ctx.restore()
      }
      if (active) marker(active)
      for (const p of available) if (p.region) marker(p)
      for (const p of available) if (p.story || p.event) marker(p)
      for (const p of available) if (!p.story && !p.region && !p.event) marker(p)
      if (animating) schedule()
    }
    function find(e: PointerEvent) {
      const { offsetX: x, offsetY: y } = e
      const entry = hits.find((h) => hit(h, x, y))
      if (entry) return entry.item
      const a = (x - width / 2) / radius,
        b = (height / 2 - y) / radius
      if (a * a + b * b >= 1 || !input.layers.areas) return
      const p = unproject(a, b, cam)
      const id = render.pick(p.lon, p.lat)
      if (id) return input.view.items.find((item) => item.area?.id === id)
    }
    function span() {
      const [p, q] = Array.from(pointers.values())
      return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0
    }
    c.onpointerdown = (e) => {
      c.setPointerCapture(e.pointerId)
      start = [e.clientX, e.clientY]
      pointers.set(e.pointerId, start)
      moved = pointers.size > 1
      distance = span()
      target = { ...cam }
      c.style.cursor = 'grabbing'
    }
    c.onpointermove = (e) => {
      const point = pointers.get(e.pointerId)
      if (!point) {
        const obj = find(e)
        c.style.cursor = obj ? 'pointer' : 'grab'
        if (hovered !== obj) {
          hovered = obj
          schedule()
        }
        return
      }
      if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) moved = true
      pointers.set(e.pointerId, [e.clientX, e.clientY])
      if (distance && span()) {
        cam.zoom = clamped((cam.zoom * span()) / distance, 0.68, 7)
        distance = span()
      } else {
        cam.lon = longitude(cam.lon - ((e.clientX - point[0]) * 65) / radius)
        cam.lat = clamped(cam.lat + ((e.clientY - point[1]) * 65) / radius, -89, 89)
      }
      target = { ...cam }
      schedule()
    }
    c.onpointerup = c.onpointercancel = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      distance = 0
      c.style.cursor = 'grab'
      if (!moved && e.type === 'pointerup') {
        const obj = find(e)
        if (obj) input.choose(obj)
      }
    }
    c.onwheel = (e) => {
      e.preventDefault()
      zoom(clamped(-e.deltaY * 0.0025, -0.45, 0.45))
    }
    c.onkeydown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        target.lon = longitude(
          target.lon + (e.key === 'ArrowLeft' ? -12 : e.key === 'ArrowRight' ? 12 : 0),
        )
        target.lat = clamped(
          target.lat + (e.key === 'ArrowUp' ? 12 : e.key === 'ArrowDown' ? -12 : 0),
          -89,
          89,
        )
        schedule()
      }
    }
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
      render.destroy()
      c.onwheel =
        c.onpointerdown =
        c.onpointerup =
        c.onpointermove =
        c.onpointercancel =
        c.onkeydown =
          null
    }
  }, [])
  useEffect(() => sync.current(props), [props])
  return (
    <div className="sphere">
      <canvas ref={world} />
      <canvas
        tabIndex={0}
        aria-label="交互式历史地球，可拖动旋转、滚轮缩放、点击地区或使用方向键"
        ref={labels}
      />
    </div>
  )
}
