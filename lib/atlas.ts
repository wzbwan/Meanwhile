export const years = [-3000, -500, -221, 100, 750, 1021, 1250, 1405, 1492, 1650, 1750, 1840, 1914]
export const yr = (y: number) => (y < 0 ? '前' : '') + Math.abs(y)
export const epoch = (y: number) => (y < 0 ? '公元前' : '公元') + Math.abs(y) + '年'
export type Pos = { lon: number; lat: number }
type Ref = { id: string; title: string; url: string }
export type Person = {
  qid: string
  name: string
  name_zh: string | null
  start_year: number
  end_year: number
}
export type Evidence = {
  domain: string
  label: string
  variable: string
  assessment: string
  value_from: string
  disputed: number
  uncertain: number
  sheet: string
  row_number: number
  precision: string
  context_start: number
  context_end: number
}
export type Area = {
  id: number
  name: string
  name_zh: string | null
  geometry: string
  area_km2: number
  start_year: number
  end_year: number
  polity_id: string | null
  wikidata: string
}
type Entry = Pos & { id: string; place: string; people: Person[]; references: Ref[] }
export type Region = Entry & {
  name: string
  place_id: string
  slice: number | null
  aliases: string[]
  record_count: number
  territory_id: number | null
  polity_id: string | null
  context: string
  evidence: string
  stories: string[]
  local_stories: string[]
}
export type Story = Entry & {
  slice: number
  title: string
  topic: string
  detail: string
  kind: string
  start_year: number | null
  end_year: number | null
}
type Event = Pos & { id: string; category: string; label: string; place: string; extra: string }
export type Profile = { id: string; name: string; region: string }
export type Atlas = {
  year: number
  areas: Area[]
  regions: Region[]
  stories: Story[]
  events: Event[]
  profiles: Profile[]
  people_count: number
}
export type Item = Pos & {
  key: string
  title: string
  label: string
  place: string
  area?: Area
  region?: Region
  story?: Story
  event?: Event
  profile?: string
  type: '政权' | '地区' | '专题' | '战役' | '地震'
}
export type Shape = { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][][] | number[][][] }
export function polygons(shape: Shape) {
  return (shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates) as number[][][][]
}
const shortNames: Record<string, string> = {
  liao: '辽',
  japan: '平安时代',
  chola: '朱罗王朝',
  angkor: '高棉',
  ghazna: '伽色尼',
  iraq: '白益王朝',
  byz: '拜占庭',
  egypt: '法蒂玛王朝',
  ghana: '古加纳',
  england: '英格兰',
  iceland: '冰岛',
  newfoundland: '纽芬兰',
  chaco: '查科峡谷',
  maya: '奇琴伊察',
  andes: '蒂瓦纳库',
  budj: '布吉比姆',
  nubia: '马库里亚',
}
export function itemsFor(data: Atlas) {
  const shapes = new Map<number, number[][][][]>()
  const items: Item[] = []
  const names = new Map<string, string>()
  for (const r of data.regions) {
    const area = data.areas.find((a) => a.id === r.territory_id)
    const title = r.slice === null ? r.place : shortNames[r.id] || area?.name_zh || r.place
    if (r.polity_id && r.slice !== null) names.set(r.polity_id, title)
    items.push({
      key: 'r' + r.id,
      type: '地区',
      title,
      label: title,
      region: r,
      place: r.place,
      area,
      profile: r.polity_id ?? undefined,
      lon: r.lon,
      lat: r.lat,
    })
  }
  for (const story of data.stories) {
    items.push({
      key: 's' + story.id,
      type: '专题',
      title: story.title,
      label: story.place,
      place: story.place,
      story,
      lon: story.lon,
      lat: story.lat,
    })
  }
  for (const area of data.areas) {
    const parts = polygons(JSON.parse(area.geometry))
    shapes.set(area.id, parts)
    if (data.regions.some((r) => r.territory_id === area.id)) continue
    const title = area.name_zh || area.name
    if (area.polity_id && !names.has(area.polity_id)) names.set(area.polity_id, title)
    // Approximate label anchor from the largest outer ring.
    const ring = parts.reduce((big, p) => (p[0].length > big.length ? p[0] : big), parts[0][0])
    const [lon, lat] = ring.reduce(
      ([x, y], [a, b]) => [x + a / ring.length, y + b / ring.length],
      [0, 0],
    )
    items.push({
      key: 'a' + area.id,
      type: '政权',
      title,
      label: title,
      area,
      place: area.name,
      profile: area.polity_id ?? undefined,
      lon,
      lat,
    })
  }
  for (const e of data.events)
    items.push({
      key: 'e' + e.id,
      type: e.category === 'battle' ? '战役' : '地震',
      title: e.label,
      label: e.label,
      event: e,
      place: e.place,
      lon: e.lon,
      lat: e.lat,
    })
  return { items, shapes, names }
}
export type ViewData = ReturnType<typeof itemsFor>
export const storyDate = (story: Story, year: number) => {
  if (!story.start_year) return '时代背景'
  if (story.kind === 'year' && story.start_year === year) return '这一年'
  return (
    (story.kind === 'approx' ? '约 ' : '') +
    yr(story.start_year) +
    (story.end_year && story.end_year !== story.start_year ? '–' + yr(story.end_year) : '') +
    ' 年'
  )
}
export async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api/' + url, { signal })
  if (!res.ok) throw Error('数据加载失败')
  return res.json()
}
