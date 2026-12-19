import { useState, useEffect, useMemo } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Landmark,
  MapPin,
  ScrollText,
  X,
  ChevronDown,
  UserRound,
} from 'lucide-react'
import { Atlas, Person, Item, Evidence, Story, storyDate, yr, epoch, get, ViewData } from '../lib/atlas'

export const sources = {
  territory: 'https://github.com/Seshat-Global-History-Databank/cliopatria',
  tech: 'https://seshatdatabank.info/data',
  people: 'https://pantheon.world/data/datasets',
  quakes: 'https://doi.org/10.7289/V5TD9V7K',
  battles: 'https://github.com/Tristan-Hotham/every-battle',
}
function useQuery<T>(path: string) {
  const [result, setResult] = useState<{ url: string; data?: T }>()
  useEffect(() => {
    if (!path) return
    const abort = new AbortController()
    get<T>(path, abort.signal)
      .then((data) => setResult({ url: path, data }))
      .catch(() => {
        if (!abort.signal.aborted) setResult({ url: path })
      })
    return () => abort.abort()
  }, [path])
  return {
    data: result?.url === path ? result.data : undefined,
    loading: !!path && result?.url !== path,
  }
}
export function People({
  data,
  associated = [],
  initial = '',
}: {
  data: Atlas
  associated?: Person[]
  initial?: string
}) {
  const [query, setQuery] = useState(initial)
  const [offset, setOffset] = useState(0)
  const list = useQuery<Person[]>(
    'people/' + data.year + '?q=' + encodeURIComponent(query.trim()) + '&offset=' + offset,
  )
  const related = associated.filter((p) => p.start_year <= data.year && p.end_year >= data.year)
  function person(p: Person) {
    return (
      <a
        className="person"
        key={p.qid}
        href={'https://www.wikidata.org/wiki/' + p.qid}
        target="_blank"
        rel="noreferrer"
      >
        <UserRound size={15} />
        <span>{p.name_zh || p.name}</span>
        <small>
          {yr(p.start_year)} – {yr(p.end_year)}
        </small>
        <ArrowUpRight size={13} />
      </a>
    )
  }
  return (
    <div className="people">
      {!!related.length && (
        <>
          <h4>关联人物</h4>
          {related.map(person)}
        </>
      )}
      <h4>全球同期人物 · {data.people_count.toLocaleString()}</h4>
      <p className="hint">按生卒年筛选，部分为估年。出生地不代表当年所在地。</p>
      <input
        type="search"
        value={query}
        maxLength={90}
        placeholder="搜索同期人物（支持英文原名）"
        onChange={(e) => {
          setQuery(e.target.value)
          setOffset(0)
        }}
      />
      {list.loading
        ? '查询中…'
        : !list.data
          ? '加载失败'
          : list.data.length === 0
            ? '未找到更多同期人物'
            : list.data.map(person)}
      <div className="pager">
        <button disabled={!offset} onClick={() => setOffset(offset - 40)}>
          上一页
        </button>
        <button disabled={list.data?.length !== 40} onClick={() => setOffset(offset + 40)}>
          下一页
        </button>
      </div>
    </div>
  )
}

function EvidenceCell({ entries }: { entries: Evidence[] }) {
  if (!entries.length) return <span className="muted">—</span>
  return (
    <>
      {entries.map((e) => (
        <div
          key={e.sheet + e.row_number}
          className={'code code-' + e.value_from}
          title={e.sheet + ' · ' + e.row_number}
        >
          {e.assessment}
          {e.disputed ? ' · 有争议' : ''}
          {e.uncertain ? ' · 存疑' : ''}
          {e.precision === 'dated' && (
            <small>
              {yr(e.context_start)} 至 {yr(e.context_end)} 年
            </small>
          )}
        </div>
      ))}
    </>
  )
}

export function Technology({ year, ids }: { year: number; ids: string[] }) {
  const first = useQuery<Evidence[]>(ids[0] ? 'tech/' + year + '/' + ids[0] : '')
  const second = useQuery<Evidence[]>(ids[1] ? 'tech/' + year + '/' + ids[1] : '')
  const [domain, setDomain] = useState('')
  const all = [...(first.data || []), ...(second.data || [])]
  const domains = [...new Set(all.map((e) => e.domain))]
  const filter = domains.includes(domain) ? domain : ''
  const keys = [...new Set(all.filter((e) => !filter || filter === e.domain).map((e) => e.label))]
  if (!ids[0])
    return <p className="hint">这里尚未匹配到同期技术样本。可在「同期对比」里查看其他地区。</p>
  if (first.loading || second.loading) return <p>正在读取研究记录…</p>
  if (!first.data || (ids[1] && !second.data)) return <p>加载失败，请重新打开。</p>
  if (!keys.length) return <p className="hint">这一时期没有可用的技术编码。</p>
  return (
    <>
      <div className="techHead">
        <select aria-label="技术领域" value={filter} onChange={(e) => setDomain(e.target.value)}>
          <option value="">全部领域</option>
          {domains.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <a className="link" href={sources.tech} target="_blank" rel="noreferrer">
          Seshat 数据 <ArrowUpRight size={14} />
        </a>
      </div>
      <p className="hint">未单列年份的记录描述整个样本期，无法确定当年的普及程度。空缺表示资料不足。</p>
      <div className={'evidence ' + (ids[1] ? 'double' : '')}>
        {keys.map((k) => (
          <div className="techRow" key={k}>
            <span>{k}</span>
            <div>
              <EvidenceCell entries={first.data!.filter((e) => e.label === k)} />
            </div>
            {ids[1] && (
              <div>
                <EvidenceCell entries={second.data!.filter((e) => e.label === k)} />
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

export function Compare({ data, view, current }: { data: Atlas; view: ViewData; current?: Item }) {
  const options = data.profiles
  const first = current?.profile || options[0]?.id
  const [a, setA] = useState(first)
  const [b, setB] = useState(
    options.find((p) => p.id !== first && p.id === 'tr_byzantine_emp_2')?.id ||
      options.find((p) => p.id !== first)?.id,
  )
  if (options.length < 2 || !a || !b) return <p>当年可比较的社会样本不足两个，请选择其他年份。</p>
  function select(id: string, other: string, update: (v: string) => void, tag: string) {
    return (
      <select aria-label={tag} value={id} onChange={(e) => update(e.target.value)}>
        {options.map((p) => (
          <option key={p.id} value={p.id} disabled={other === p.id}>
            {view.names.get(p.id) || p.name}
          </option>
        ))}
      </select>
    )
  }
  return (
    <>
      <p className="hint">
        {epoch(data.year)} · {options.length} 个社会样本可选
      </p>
      <div className="compare">
        <span>比较对象</span>
        {select(a, b, setA, '第一个地区')}
        {select(b, a, setB, '第二个地区')}
      </div>
      <div className="compareBody">
        <Technology year={data.year} ids={[a, b]} />
      </div>
    </>
  )
}

function Entry({ story, year }: { story: Story; year: number }) {
  return (
    <article>
      <h4>
        <ScrollText />
        {storyDate(story, year)}
      </h4>
      <strong>{story.title}</strong>
      <p>
        {story.id === 'wang'
          ? '临川人王安石生于这一年。四十八年后，他出任参知政事，开始推行熙宁新法。'
          : story.detail}
      </p>
    </article>
  )
}

type Props = {
  item: Item
  data: Atlas
  close: () => void
  starred: boolean
  star: () => void
  step: (d: number) => void
  index: number
  count: number
}
export default function Details({ item, data, close, star, starred, step, index, count }: Props) {
  const [tab, setTab] = useState('概览')
  const { area, region, story, event } = item
  const song = region?.id === 'song'
  const related = useMemo(
    () => data.stories.filter((s) => region?.stories.includes(s.id)),
    [region, data],
  )
  const primary = related.find((s) => s.kind === 'year' && s.start_year === data.year)
  const secondary = related.find((s) => s.kind === 'context')
  const rest = related.filter((s) => s !== primary && s !== secondary)
  const refs = [
    ...(region?.references || []),
    ...(story?.references || []),
    ...related.flatMap((s) => s.references),
  ]
  if (song)
    refs.push({
      id: 'wang-bio',
      title: '苏州市地方志编纂委员会办公室 · 王安石生平',
      url: 'https://dfzb.suzhou.gov.cn/dfzb/szdq/202512/9ef47e38b15f4f64856ef0a58e01e0bc.shtml',
    })
  if (area) refs.push({ url: sources.territory, title: 'Cliopatria · 历史疆域数据', id: 'clio' })
  if (event)
    refs.push({
      url: event.category === 'battle' ? sources.battles : sources.quakes,
      title:
        event.category === 'battle'
          ? 'Every battle in history · ' + event.id
          : 'NOAA 全球显著地震目录 · ' + event.id,
      id: event.id,
    })
  const title = region?.id === 'liao' ? '辽朝' : item.title
  const info = song
    ? '宋真宗 · 天禧五年'
    : region?.name ||
      story?.topic ||
      event?.place ||
      (area ? yr(area.start_year) + ' – ' + yr(area.end_year) + ' 年 · 地图采样期' : '')
  return (
    <aside className="detail glass" aria-label="地区详情">
      <div className={'hero ' + (song ? 'painted' : '')}>
        <div className="actions">
          <button
            className={starred ? 'saved' : ''}
            title={starred ? '取消收藏' : '收藏地点'}
            onClick={star}
          >
            <Bookmark fill={starred ? 'currentColor' : 'none'} />
          </button>
          <button title="收起详情" onClick={close}>
            <X />
          </button>
        </div>
        <div className="titleline">
          <h2 className={title.length > 8 ? 'long' : ''}>{title}</h2>
          {region && (
            <span className="place">
              <MapPin size={14} />
              {region.place}
            </span>
          )}
        </div>
        <div className="subtitle">{info || item.type}</div>
      </div>
      <div className="tabs">
        {['概览', '同期人物', '科技'].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <section className="contents" key={tab}>
        {tab === '同期人物' ? (
          <People data={data} associated={region?.people || story?.people} />
        ) : tab === '科技' ? (
          <Technology ids={item.profile ? [item.profile] : []} year={data.year} />
        ) : (
          <>
            {primary && <Entry story={primary} year={data.year} />}
            {region && (
              <article>
                <h4>
                  <Landmark />
                  时代背景
                </h4>
                {secondary ? (
                  <>
                    <strong>{secondary.title}</strong>
                    <p>{secondary.detail}</p>
                  </>
                ) : (
                  <p>
                    {region.context}
                    {region.evidence}
                  </p>
                )}
              </article>
            )}

            {rest.length > 0 && (
              <details>
                <summary>
                  相关纪事 · {rest.length + (secondary ? 1 : 0)}
                  <ChevronDown size={14} />
                </summary>
                {secondary && region && (
                  <article>
                    <h4>
                      <MapPin />
                      城市一瞥
                    </h4>
                    <p>{region.evidence}</p>
                  </article>
                )}
                {rest.map((s) => (
                  <Entry key={s.id} year={data.year} story={s} />
                ))}
              </details>
            )}
            {story && (
              <article>
                <h4>
                  <MapPin />
                  {story.place} · {storyDate(story, data.year)}
                </h4>
                <p>{story.detail}</p>
              </article>
            )}
            {event && (
              <article>
                <h4>
                  <ScrollText />
                  {item.type} · {epoch(data.year)}
                </h4>
                <p>
                  {event.place || '地点见地图'}　{JSON.parse(event.extra).war || ''}
                </p>
                <p className="hint">取自历史目录。坐标与发生时间可能是近似值。</p>
              </article>
            )}
            {area && !region && (
              <article>
                <h4>
                  <Landmark />
                  历史疆域
                </h4>
                <strong>{area.name}</strong>
                <p>
                  {epoch(data.year)}的地图估算面积约为{' '}
                  {(area.area_km2 / 10000).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}{' '}
                  万平方公里。边界按历史资料重建，仅供参考。
                </p>
                {item.profile && (
                  <p>同期样本 · {data.profiles.find((p) => p.id === item.profile)?.name}</p>
                )}
                {area.wikidata?.match(/^Q\d+$/) && (
                  <a
                    className="link"
                    href={'https://www.wikidata.org/wiki/' + area.wikidata}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Wikidata <ArrowUpRight size={14} />
                  </a>
                )}
              </article>
            )}
            <details>
              <summary>
                <BookOpen size={15} />
                资料来源
                <ChevronDown size={14} />
              </summary>
              {Array.from(new Map(refs.map((r) => [r.id, r])).values()).map((r) => (
                <a key={r.url} href={r.url} target="_blank" rel="noreferrer" className="ref">
                  {r.title}
                  <ArrowUpRight size={14} />
                </a>
              ))}
            </details>
          </>
        )}
      </section>
      <div className="steps">
        <button onClick={() => step(-1)} disabled={count < 2}>
          <ChevronLeft />
          上一处
        </button>
        <span>
          {String(index + 1).padStart(2, '0')} <i>/</i> {String(count).padStart(2, '0')}
        </span>
        <button onClick={() => step(1)} disabled={count < 2}>
          下一处
          <ChevronRight />
        </button>
      </div>
    </aside>
  )
}
