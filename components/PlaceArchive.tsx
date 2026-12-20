import { useDeferredValue, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, MapPin } from 'lucide-react'
import { useQuery } from './Details'
import { epoch } from '../lib/atlas'

type Anchor = { id: string; region_id: string; label: string; records: number }
type Reference = { id: string; title: string; url: string; locator?: string }
type Picture = {
  id: string
  path: string
  alt: string
  credit: string
  license: string
  rights_url: string
}
const scopes = { local: '本地', nearby: '周边', context: '时代参照' }
type RecordItem = {
  id: string
  title: string
  location: string
  scope: keyof typeof scopes
  date_label: string
  topic: string
  audience: string
  kind: string
  evidence_kind: string
  place_role: string
  detail: string
  limitation: string
  references: Reference[]
  images: Picture[]
}
type Snapshot = {
  version: string
  warning: string | null
  records: RecordItem[]
  profiles: {
    id: string
    name: string
    start_year: number
    end_year: number
    map_end: number | null
    map_start: number | null
  }[]
  stories: {
    id: string
    title: string
    place: string
    kind: string
    detail: string
    references: Reference[]
  }[]
}
type Collection = { version: string; records: RecordItem[]; changes: { year: number; title: string }[] }
type Props = {
  initial?: string
  year: number
  visit: (region: string, place: string, year: number) => void
}

function Sources({ refs }: { refs: Reference[] }) {
  return (
    <div className="evidenceLinks">
      {refs.map((r) => (
        <a key={r.id + r.locator} target="_blank" rel="noreferrer" href={r.url}>
          {r.title}
          {r.locator && !r.title.endsWith(r.locator) && ' · ' + r.locator} <ArrowUpRight size={12} />
        </a>
      ))}
    </div>
  )
}

function Entry({ record: r }: { record: RecordItem }) {
  return (
    <div className="archiveCard">
      {r.images.map((img) => (
        <figure key={img.id}>
          <a href={img.path} target="_blank" rel="noreferrer" title="查看馆藏图">
            <img src={img.path} loading="lazy" alt={r.title + ' · ' + img.alt} />
          </a>
          <figcaption>
            {img.credit} ·{' '}
            <a href={img.rights_url} target="_blank" rel="noreferrer">
              {img.license}
            </a>
          </figcaption>
        </figure>
      ))}
      <div className="archiveText">
        <div className="provenance">
          {scopes[r.scope]} · {r.location} / {r.place_role}　{r.evidence_kind}
        </div>
        <h3>{r.title}</h3>
        <small>
          {r.date_label} · {r.audience}
        </small>
        <p>{r.detail}</p>
        <p className="limits">{r.limitation}</p>
        <Sources refs={r.references} />
      </div>
    </div>
  )
}

export default function PlaceArchive({ initial, year, visit }: Props) {
  const [place, setPlace] = useState(initial || 'kaifeng')
  const [y, setYear] = useState(year >= 1000 && year <= 1150 ? year : 1021)
  const [topic, setTopic] = useState('')
  const [all, setAll] = useState(false)
  const [retry, setRetry] = useState(0)
  const cursor = useDeferredValue(y)
  const base = 'places/' + encodeURIComponent(place) + '/'
  const request = '?attempt=' + retry
  const places = useQuery<{ places: Anchor[] }>('places' + request)
  const library = useQuery<Collection>(base + 'collection' + request)
  const current = useQuery<Snapshot>(base + cursor + request)
  const anchor = places.data?.places.find((p) => p.id === place)
  const index = library.data
  const state = cursor === y ? current.data : undefined
  const years = Array.from(new Set(index?.changes.map((c) => c.year))).filter(
    (n) => n >= 1000 && n <= 1150,
  )
  const selected = !!topic || all
  const list =
    (selected ? index?.records : state?.records)?.filter((r) => !topic || r.topic === topic) ?? []
  const exact = list.filter((r) => r.kind === 'event' && r.scope !== 'context')
  const other = list.filter((r) => !exact.includes(r))
  const error = [places, library, current].some((q) => !q.loading && !q.data)
  const topics = ['衣着', '居住', '饮食', '出行', '军事', '先进器物', '城市', '人物'].filter((t) =>
    index?.records.some((r) => r.topic === t),
  )
  function seek(value: number) {
    setYear(value)
    setTopic('')
    setAll(false)
  }
  return (
    <>
      <div className="placeTools">
        <select
          aria-label="固定地点"
          value={place}
          onChange={(e) => {
            setPlace(e.target.value)
            seek(y)
          }}
        >
          {places.data?.places.map((p) => (
            <option value={p.id} key={p.id}>
              {p.label}
              {p.records ? ' · ' + p.records + ' 条' : ''}
            </option>
          ))}
        </select>
        <div className="stepYear">
          <button aria-label="上一年" onClick={() => seek(y - 1)} disabled={y <= 1000}>
            <ChevronLeft size={18} />
          </button>
          <strong>{epoch(y)}</strong>
          <button aria-label="下一年" onClick={() => seek(y + 1)} disabled={y >= 1150}>
            <ChevronRight size={18} />
          </button>
        </div>
        <button
          className="goPlace"
          disabled={!anchor}
          onClick={() => anchor && visit(anchor.region_id, place, y)}
        >
          <MapPin size={15} />
          在地球查看
        </button>
      </div>
      <div className="rangeRow">
        <span>1000</span>
        <input
          type="range"
          aria-label="档案年份"
          min={1000}
          max={1150}
          value={y}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <span>1150</span>
      </div>
      {years.length > 0 && (
        <div className="yearNodes">
          {years.map((n) => (
            <button
              key={n}
              aria-pressed={y === n}
              title={index?.changes
                .filter((c) => c.year === n)
                .map((c) => c.title)
                .join(' · ')}
              onClick={() => seek(n)}
            >
              {n}
            </button>
          ))}
        </div>
      )}
      {topics.length > 0 && (
        <div className="archiveTopics">
          <button aria-pressed={!selected} onClick={() => seek(y)}>
            按年
          </button>
          <button
            aria-pressed={all && !topic}
            onClick={() => {
              setAll(true)
              setTopic('')
            }}
          >
            全部年代
          </button>
          {topics.map((t) => (
            <button key={t} aria-pressed={topic === t} onClick={() => setTopic(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {error || (state && index && state.version !== index.version) ? (
        <button onClick={() => setRetry((v) => v + 1)}>资料暂不可用，点击重试</button>
      ) : !index || !state || !anchor ? (
        <p role="status">正在查阅档案…</p>
      ) : (
        <div key={[place, y, topic, all].join('/')} className="archiveList">
          {selected ? (
            <div className="archiveNote">
              {anchor.label} · {topic || '全部主题'} · 跨年代共 {list.length}{' '}
              条，每条材料按其自身断代展示。
            </div>
          ) : (
            <>
              {state.profiles.map((p) => (
                <div className="archiveNote" key={p.id + p.map_start}>
                  社会样本 {p.name}（{p.start_year}–{p.end_year}）
                  {p.map_start && ' · 底图采样 ' + p.map_start + '–' + p.map_end}
                </div>
              ))}
              {state.warning && <p className="warning">{state.warning}</p>}
              <h4>{epoch(y)} · 本地与周边</h4>
              {!exact.length && !state.stories.some((s) => s.kind === 'year') && (
                <p className="archiveNote">本年暂无明确纪事。可切换年份或浏览其他年代的主题。</p>
              )}
              {state.stories
                .filter((s) => s.kind === 'year')
                .map((s) => (
                  <div key={s.id} className="archiveCard">
                    <div className="archiveText">
                      <div className="provenance">{s.place} · 当年纪事</div>
                      <h3>{s.title}</h3>
                      <p>{s.detail}</p>
                      <Sources refs={s.references} />
                    </div>
                  </div>
                ))}
              {exact.map((r) => (
                <Entry key={r.id} record={r} />
              ))}
              {(!!other.length || state.stories.some((s) => s.kind !== 'year')) && (
                <h4>时期与参照 · 无法认定在当地当年发生</h4>
              )}
              {state.stories
                .filter((s) => s.kind !== 'year')
                .map((s) => (
                  <div key={s.id} className="archiveCard">
                    <div className="archiveText">
                      <h3>{s.title}</h3>
                      <p>
                        {s.place} · {s.detail}
                      </p>
                      <Sources refs={s.references} />
                    </div>
                  </div>
                ))}
            </>
          )}
          {(selected ? list : other).map((r) => (
            <Entry key={r.id} record={r} />
          ))}
          <p className="archiveNote">
            试点窗口 1000–1150 年。地点名称用作检索，资料为初编，仍待复核。{index.version}
          </p>
        </div>
      )}
    </>
  )
}
