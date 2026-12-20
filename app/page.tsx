'use client'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState, useMemo, useCallback } from 'react'
import {
  Search,
  Globe2,
  Columns2,
  Bookmark,
  CircleHelp,
  Layers3,
  Crosshair,
  Plus,
  Minus,
  X,
  ChevronDown,
  ArrowUpRight,
  RotateCcw,
  Maximize,
  Minimize,
  Check,
  BookOpen,
  List,
  MousePointer2,
} from 'lucide-react'
import { Atlas, Item, epoch, get, itemsFor, yr } from '../lib/atlas'
import type { Flight, Layers } from '../components/Globe'
import Details, { Compare, People, sources } from '../components/Details'
import Timeline from '../components/Timeline'
import Stars from '../components/Stars'
import PlaceArchive from '../components/PlaceArchive'

const Globe = dynamic(() => import('../components/Globe'), { ssr: false })
const home: Flight = { lon: 94, lat: 29, zoom: 1 }
const empty: Atlas = {
  year: 1021,
  regions: [],
  areas: [],
  events: [],
  stories: [],
  people_count: 0,
  profiles: [],
}
type Modal = '同期对比' | '我的收藏' | '探索目录' | '关于同时代' | '跳转年份' | '地方档案'
type Saved = { year: number; key: string; title: string; place: string; placeId?: string }
function Logo() {
  return (
    <div className="logo">
      <svg
        width="46"
        height="46"
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        aria-hidden
      >
        <g transform="rotate(-26 24 24)">
          <circle cx="24" cy="24" r="17" />
          <ellipse cx="24" cy="24" rx="8" ry="17" />
          <ellipse cx="24" cy="24" rx="23" ry="6" />
          <path d="M24 3v42M8 24h32" />
        </g>
        <path
          d="M38 1l1.3 5L44 7.5l-4.7 1.3L38 14l-1.6-5.2L32 7.5 36.4 6z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
      <div>
        同时代<small>MEANWHILE</small>
      </div>
    </div>
  )
}
export default function Page() {
  const [data, setData] = useState<Atlas>(empty)
  const [year, setYear] = useState(1021)
  const [saved, setSaved] = useState<Saved[]>([])
  const [selected, select] = useState('rsong')
  const [flight, fly] = useState<Flight>(home)
  const [full, setFull] = useState(false)
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(false)
  const [modal, open] = useState<Modal>(),
    [search, setSearch] = useState(''),
    [filter, filterBy] = useState('全部')
  const [showTools, toggle] = useState(false)
  const [layers, setLayers] = useState<Layers>({ areas: true, names: true, events: true, grid: true })
  const [yearInput, setYearInput] = useState('1021')
  const zoom = useRef<(n: number) => void>(() => {})
  const [retry, retryLoad] = useState(0)
  const pending = useRef<string>('')
  const tracking = useRef('')
  const view = useMemo(() => itemsFor(data.year === year ? data : empty), [data, year])
  const active = view.items.find((p) => p.key === selected)
  const starred = saved.some((s) => s.year === data.year && s.key === selected)
  function show(dialog?: Modal) {
    open(dialog)
    toggle(false)
    setSearch('')
    filterBy('全部')
    setYearInput(String(year))
  }
  function choose(p: Item) {
    tracking.current = p.region?.place_id || ''
    select(p.key)
    fly({ lon: p.lon, lat: p.lat })
    show()
  }
  const go = useCallback(
    (y: number) => {
      if (y === year) return
      setLoading(true)
      setError(false)
      setYear(y)
    },
    [year],
  )
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        toggle(false)
        open(undefined)
      }
      if (e.key === '/' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        show('探索目录')
      }
    }
    function change() {
      setFull(!!document.fullscreenElement)
    }
    window.addEventListener('keydown', listener)
    document.addEventListener('fullscreenchange', change)
    try {
      setSaved(JSON.parse(localStorage.getItem('meanwhile-stars') || '[]'))
    } catch {}
    return () => {
      window.removeEventListener('keydown', listener)
      document.removeEventListener('fullscreenchange', change)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const pin = tracking.current
    const track = pin && (year < 1000 || year > 1150) ? '?track=' + encodeURIComponent(pin) : ''
    get<Atlas>('year/' + year + track, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result)
        setLoading(false)
        const retained = result.regions.find((r) => r.place_id === pin)
        if (pending.current) {
          const obj = itemsFor(result).items.find((i) => i.key === pending.current)
          pending.current = ''
          if (obj) choose(obj)
        } else if (retained) {
          select('r' + retained.id)
        } else if (year >= 1000 && year <= 1150) {
          select('rsong')
          fly({ ...home })
        } else {
          const story = result.stories.find((s) => s.slice === year) || result.stories[0]
          if (story) {
            select('s' + story.id)
            fly({ lon: story.lon, lat: story.lat, zoom: 1 })
          } else select('')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
          setError(true)
        }
      })
    return () => controller.abort()
  }, [year, retry])
  function star() {
    if (!active || loading || error) return
    const list = starred
      ? saved.filter((s) => s.year !== year || s.key !== selected)
      : [
          {
            title: active.title,
            key: active.key,
            place: active.place,
            placeId: active.region?.place_id,
            year,
          },
          ...saved,
        ]
    setSaved(list)
    try {
      localStorage.setItem('meanwhile-stars', JSON.stringify(list))
    } catch {}
  }
  const group = view.items.filter((p) => p.type === active?.type)
  const idx = group.findIndex((p) => p.key === selected)
  const listed = view.items.filter(
    (p) =>
      (filter === '全部' || p.type === filter) &&
      [
        p.title,
        p.place,
        p.region?.name,
        p.region?.aliases.join(' '),
        p.area?.name,
        p.area?.name_zh,
        p.story?.topic,
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  )
  function reset() {
    tracking.current = ''
    pending.current = ''
    if (year === 1021) {
      select('rsong')
      fly({ ...home })
      show()
    } else {
      go(1021)
      show()
    }
  }
  function visit(key: string, targetYear: number, placeId?: string) {
    const item = targetYear === year && view.items.find((i) => i.key === key)
    if (item) return choose(item)
    pending.current = key
    tracking.current = placeId || ''
    setLoading(true)
    setError(false)
    if (targetYear === year) retryLoad((v) => v + 1)
    else go(targetYear)
    show()
  }
  return (
    <main>
      <Stars />
      <header>
        <button onClick={reset} aria-label="同时代首页">
          <Logo />
        </button>
        <nav>
          <button className={!modal ? 'on' : ''} onClick={() => show()}>
            <Globe2 />
            历史地球
          </button>
          <button className={modal === '同期对比' ? 'on' : ''} onClick={() => show('同期对比')}>
            <Columns2 />
            同期对比
          </button>
          <button className={modal === '地方档案' ? 'on' : ''} onClick={() => show('地方档案')}>
            <BookOpen />
            地方档案
          </button>
          <button className={modal === '我的收藏' ? 'on' : ''} onClick={() => show('我的收藏')}>
            <Bookmark />
            我的收藏
          </button>
        </nav>
        <div className="headEnd">
          <button className="search" title="搜索" onClick={() => show('探索目录')}>
            <Search />
            <span>搜索政权、地区、人物</span>
            <kbd>/</kbd>
          </button>
          <button className="help" title="关于同时代" onClick={() => show('关于同时代')}>
            <CircleHelp />
          </button>
        </div>
      </header>
      <div className={'stage ' + (active ? 'hasDetail' : '')} onPointerDown={() => toggle(false)}>
        <Globe
          flight={flight}
          layers={layers}
          view={view}
          active={active}
          choose={choose}
          zoom={(fn) => (zoom.current = fn)}
        />
      </div>
      <div className="date">
        <button aria-label="跳转年份" title="跳转年份" onClick={() => show('跳转年份')}>
          <span className="era">
            <i />
            公元{year < 0 ? '前' : ''}
            <i />
          </span>
          <div>
            {Math.abs(year)}
            <span>年</span>
            <ChevronDown size={16} />
          </div>
        </button>
        <button className="catalog" onClick={() => show('探索目录')}>
          <List size={16} />
          {data.areas.length} 处疆域
        </button>
      </div>
      <div className="tools">
        <div className="glass">
          <button title="地图图层" aria-expanded={showTools} onClick={() => toggle(!showTools)}>
            <Layers3 />
          </button>
          <button
            title="回到所选地区"
            onClick={() => fly(active ? { lon: active.lon, lat: active.lat, zoom: 1 } : { ...home })}
          >
            <Crosshair />
          </button>
          <button
            title={full ? '退出全屏' : '全屏'}
            onClick={() =>
              full ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
            }
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
        <div className="glass">
          <button title="放大" onClick={() => zoom.current(0.42)}>
            <Plus />
          </button>
          <button title="缩小" onClick={() => zoom.current(-0.42)}>
            <Minus />
          </button>
        </div>
        {showTools && (
          <div className="layers glass">
            <h4>地图图层</h4>
            {Object.entries({
              areas: '历史疆域',
              names: '地名标注',
              events: '事件与专题',
              grid: '经纬网',
            }).map(([k, v]) => (
              <button
                key={k}
                aria-pressed={layers[k as keyof Layers]}
                onClick={() => setLayers({ ...layers, [k]: !layers[k as keyof Layers] })}
              >
                {v}
                {layers[k as keyof Layers] && <Check size={16} />}
              </button>
            ))}
          </div>
        )}
      </div>
      {active && (
        <Details
          key={year + selected}
          data={data}
          item={active}
          close={() => {
            tracking.current = ''
            select('')
          }}
          archive={() => show('地方档案')}
          starred={starred}
          star={star}
          step={(d) => choose(group[(idx + d + group.length) % group.length])}
          index={idx}
          count={group.length}
        />
      )}
      {!active && !loading && (
        <button className="openlist glass" onClick={() => show('探索目录')}>
          <BookOpen size={16} />
          浏览当年资料
        </button>
      )}
      <div className="legend">
        <span>历史地区</span>
        <span>事件与专题</span>
      </div>
      <Timeline year={year} go={go} busy={loading || !!modal || error} />
      {(loading || error) && (
        <div className="notice glass" role="status">
          {error ? (
            <button
              onClick={() => {
                setError(false)
                setLoading(true)
                retryLoad((v) => v + 1)
              }}
            >
              <RotateCcw /> 数据加载失败，点击重试
            </button>
          ) : (
            '正在载入 ' + epoch(year) + '…'
          )}
        </div>
      )}
      {modal && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show()
          }}
        >
          <section
            className={
              'dialog glass ' + (modal === '同期对比' ? 'wide' : modal === '地方档案' ? 'archive' : '')
            }
            role="dialog"
            aria-modal
            aria-label={modal}
          >
            <div className="modalTop">
              <h2>{modal}</h2>
              <button title="关闭" onClick={() => show()}>
                <X />
              </button>
            </div>
            {modal === '同期对比' && <Compare data={data} view={view} current={active} />}
            {modal === '地方档案' && (
              <PlaceArchive
                initial={active?.region?.place_id}
                year={year}
                visit={(region, place, y) => visit('r' + region, y, place)}
              />
            )}
            {modal === '探索目录' && (
              <>
                <div className="filters">
                  {['全部', '地区', '政权', '专题', '战役', '地震', '人物'].map((v) => (
                    <button key={v} aria-pressed={filter === v} onClick={() => filterBy(v)}>
                      {v}
                    </button>
                  ))}
                </div>
                {filter === '人物' ? (
                  <div className="scroll">
                    <People initial={search} data={data} />
                  </div>
                ) : (
                  <>
                    <input
                      autoFocus
                      type="search"
                      placeholder={epoch(year) + ' · 搜索地区、政权或事件'}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    <div className="scroll">
                      {listed.map((p) => (
                        <button key={p.key} className="record" onClick={() => choose(p)}>
                          <span>{p.type}</span>
                          <b>{p.title}</b>
                          <small>{p.title !== p.place ? p.place : ''}</small>
                        </button>
                      ))}
                      {!listed.length && <p>没有匹配的地图条目。</p>}
                      {filter === '全部' && search.trim() && (
                        <button className="link" onClick={() => filterBy('人物')}>
                          在同期人物中查找 <ArrowUpRight size={14} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
            {modal === '我的收藏' && (
              <div className="scroll">
                {!saved.length && <p>还没有收藏。点击地区卡片右上角的书签，即可保存当年的地点。</p>}
                {saved.map((s) => (
                  <button
                    className="record"
                    key={s.year + s.key}
                    onClick={() => visit(s.key, s.year, s.placeId)}
                  >
                    <span>{yr(s.year)} 年</span>
                    <b>{s.title}</b>
                    <small>{s.place}</small>
                  </button>
                ))}
              </div>
            )}
            {modal === '跳转年份' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const y = Number(yearInput)
                  if (y && Number.isInteger(y) && y >= -3400 && y <= 2024) {
                    go(y)
                    show()
                  }
                }}
              >
                <p>输入公元前 3400 年至公元 2024 年间的年份。公元前用负数表示，纪年没有 0 年。</p>
                <input
                  autoFocus
                  type="number"
                  value={yearInput}
                  min={-3400}
                  max={2024}
                  required
                  onChange={(e) => setYearInput(e.target.value)}
                  onFocus={(e) => e.target.select()}
                />
                <button className="primary" disabled={!Number(yearInput)}>
                  前往该年
                </button>
              </form>
            )}
            {modal === '关于同时代' && (
              <div className="scroll guide">
                <h4>
                  <MousePointer2 />
                  探索同一年的世界
                </h4>
                <p>
                  拖动旋转，滚轮或双指缩放。点击地名、疆域或事件查看资料。左上角可输入年份，底部按重点切片分段，刻度间隔非等比例。播放依次展示
                  13 个重点年份。
                </p>
                <p>
                  金色标记为精选地区，青色方点为事件与专题。重建疆域仅供参考，空白区域表示缺少地图数据。科技条目多为时期记录。城市插画为
                  AI 示意图。
                </p>
                <h4>
                  <BookOpen />
                  数据与署名
                </h4>
                <p>NASA 蓝色弹珠为现代地形参考。历史数据经过筛选、关联和中文标注，保留各来源授权。</p>
                {Object.entries({
                  'NASA · Blue Marble':
                    'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/',
                  'Seshat · Cliopatria · CC BY 4.0': sources.territory,
                  'Seshat · Polaris · CC BY-SA 4.0': sources.tech,
                  'Datawheel · Pantheon · CC BY-SA 4.0': sources.people,
                  'Tristan Hotham · Every battle in history · CC BY 4.0': sources.battles,
                  'NOAA · NCEI/WDS': sources.quakes,
                  完整来源与许可: 'https://github.com/wzbwan/Meanwhile#readme',
                }).map(([k, v]) => (
                  <a key={k} className="ref" href={v} target="_blank" rel="noreferrer">
                    {k}
                    <ArrowUpRight size={14} />
                  </a>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
