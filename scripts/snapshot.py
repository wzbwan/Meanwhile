"""Export a requested historical year, or the 13 editorial snapshots."""
import argparse, json, sqlite3
from pathlib import Path
from portable import database

D=Path(__file__).resolve().parents[1]/'data'
db=sqlite3.connect(database().as_uri()+'?mode=ro',uri=True)
db.row_factory=sqlite3.Row
def rows(query,*args):
    return [dict(r) for r in db.execute(query,args)]
def save(path,obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,indent=None if path.suffix=='.geojson' else 2,allow_nan=False)+'\n')
def ordinal(y):
    return y+int(y<0)
def year(n):
    return n-int(n<=0)
def caption(y):
    return f'公元前{-y}年' if y<0 else f'公元{y}年'
def refs(table,key):
    return rows(f'select id,title,url from source join {table}_source on id=source_id where {table}_id=?',key)
def snapshot(y,radius):
    low,high=year(ordinal(y)-radius),year(ordinal(y)+radius)
    folder=D/'slices'/str(y)
    folder.mkdir(parents=True,exist_ok=True)
    base,links=[],[]
    for t in rows('select * from territory where ? between start_year and end_year order by area_km2 desc',y):
        feature={'type':'Feature','id':t['id'],'geometry':json.loads(t.pop('geometry')),'properties':t}
        t['polity_ids']=[p['id'] for p in rows('''select id from polity join crosswalk on polity.id=polity_id
                    where territory_id=? and ? between start_year and end_year order by id''',t['id'],y)]
        (base if t['layer']=='base' else links).append(feature)
    def geo(name,features,credit):
        save(folder/(name+'.geojson'),dict(type='FeatureCollection',year=y,attribution=credit,features=features))
    credit='Seshat Cliopatria, CC BY 4.0. Filtered, classified and annotated. See README.md.'
    geo('territories',base,credit)
    geo('overlays',links,credit)
    events=rows('select * from event where start_year=? order by category,id',y)
    for event in events: event['extra']=json.loads(event['extra'])
    people=rows('''select id,qid,name,name_zh,occupation,start_year,end_year,birth_place,birth_lon,birth_lat,refinement,source_id
        from person where ? between start_year and end_year order by name_zh is null,id''',y)
    claims=rows('SELECT * FROM date_claim')
    for p in people:
        if p['refinement']: p['date_claims']=[c for c in claims if c['qid']==p['qid']]
    context=rows('select * from polity where ? between start_year and end_year order by region,id',y)
    evidence=rows('''select polity_id,variable,domain,label,value_from,assessment,start_year,end_year,
         precision,disputed,uncertain,sheet,row_number,source_id from valid_evidence
         where ? between context_start and context_end order by polity_id,domain,variable,row_number''',y)
    cities=rows('''select city.*,year,estimate,year=? as same_year from population join city on city.id=city_id
        where year between ? and ? order by year,estimate desc''',y,low,high)
    focus=rows('select * from region where slice=?',y)
    for r in focus:
        r['references']=refs('region',r['id'])
        r['people_qids']=[x['qid'] for x in rows('SELECT qid FROM region_person WHERE region_id=?',r['id'])]
        r['story_ids']=[x['story_id'] for x in rows('SELECT story_id FROM region_story WHERE region_id=?',r['id'])]
    stories=rows('''select * from story where slice=? or ? between start_year and end_year
                or (kind='year' and start_year between ? and ?) order by id''',y,y,low,high)
    for r in stories:
        r['references']=refs('story',r['id'])
        r['people_qids']=[x['qid'] for x in rows('SELECT qid FROM story_person WHERE story_id=?',r['id'])]
        if r['kind']=='year':
            r['display']='当年' if y==r['start_year'] else ('此前' if r['start_year']<y else '此后')
        else: r['display']={'approx':'约期或断代范围','period':'持续时期','context':'时代背景'}[r['kind']]
    points=[]
    for category,items in [('catalogue',events),('story',stories),('region',focus),('population',cities)]:
        for n,r in enumerate(items):
            props={k:v for k,v in r.items() if k not in ('lon','lat','references','extra')}
            props['record_type']=category
            points.append(dict(type='Feature',id=f"{category}-{r['id']}-"+str(r.get('year','')),
                geometry=dict(type='Point',coordinates=[r['lon'],r['lat']]),properties=props))
    geo('points',points,'Multiple sources. Read snapshot.json, sources.json and README.md before reuse.')
    counts={'year':y,'territories':len(base),'overlays':len(links),'profiles':len(context),'technologies':len(evidence),
        'present':sum(r['value_from']=='P' for r in evidence),'people':len(people),'battles':sum(e['category']=='battle' for e in events),
        'earthquakes':sum(e['category']=='earthquake' for e in events),'city_estimates':len(cities),
        'stories':len(stories),'focus':len(focus)}
    info=dict(counts=counts,window=[low,high],notes=['生卒重叠不代表所在位置。','技术编码包含未知、否定和推断，polity_context 只作时代参考。',
         '人口是原年份估算，非切片年插值。','底图边界和编辑点位均为示意。','批量人物的生卒年未经逐人考证。目录年或战役开始年不保证精确，事件与专题可能描述同一史实。'],
         regions=focus,stories=stories,events=events,people=people,polities=context,technology_evidence=evidence,city_estimates=cities)
    save(folder/'snapshot.json',info)
    return counts,info

def links(r):
    return ' '.join(f"[{i}]({s['url']})" for i,s in enumerate(r['references'],1))
def render(counts,focus):
    out=['# 同时代 · 世界历史数据导览','', '## 公元1021年，三个可以定位到这一年的故事','']
    for item in focus['stories']:
        if item['display']=='当年':
            out.append(f"- **{item['place']} · {item['title']}**　{item['detail']} {links(item)}")
    out+=['','[查看这一年的完整切片](slices/1021/snapshot.json) · [基础疆域](slices/1021/territories.geojson) · [地图点位](slices/1021/points.geojson)','',
          '### 从同一年看二十个地区','','人物按同期关联列出，地点是区域参考点，不能用来推定人物当时的行踪。技术列摘自 Seshat 对相应社会的编码，只摘录明确标为存在、未标争议或不确定的例子。个别社会的时间跨度可达数百年。空缺表示本次没有选出合适的记录。','',
          '| 地区与定位点 | 当时的社会与证据 | 技术背景举例 | 参考 |','|---|---|---|---|']
    for r in focus['regions']:
        examples=[e['label'] for e in focus['technology_evidence'] if e['polity_id']==r['polity_id'] and e['value_from']=='P' and e['disputed']==0 and e['uncertain']==0 and e['domain'] in ['交通','农业','工程','天文','计量','信息','通信']]
        names='、'.join(p['name_zh'] for p in focus['people'] if p['qid'] in r['people_qids'])
        people=f' · {names}' if names else ''
        out.append(f"| **{r['name']}** · {r['place']}{people} | {r['context']}{r['evidence']} | {'、'.join(list(dict.fromkeys(examples))[:3]) or '—'} | {links(r)} |")
    out+=['','### 交子的时间顺序','']
    for key in ['notes','office','issue']:
        r=next(x for x in focus['stories'] if x['id']==key)
        out.append(f"- **{r['start_year'] or '时代背景'} · {r['title']}**　{r['detail']} {links(r)}")
    out+=['','## 十三个历史切片','','点击年份可打开 JSON。基础图层按地理记录计数，未叠加组合体和关系层。技术列包括否定和未知。人物按生卒年筛选。战役和地震取目录年份，人口列统计前后十年内的估算条目。','',
          '| 年份 | 基础图层 | 社会样本 | 技术编码 | 同期人物 | 战役 | 地震 | 人口估算 |','|---|---:|---:|---:|---:|---:|---:|---:|']
    for c in counts:
        y=c['year']
        out.append(f"| [{caption(y)}](slices/{y}/snapshot.json) | "+' | '.join(str(c[k]) for k in ('territories','profiles','technologies','people','battles','earthquakes','city_estimates'))+' |')
    out+=['','## 按切片阅读中文专题','','当年、前后事件、约期和背景分开显示。点击每条末尾的编号可回到来源。']
    for c in counts:
        y=c['year']
        out+=['',f'### {caption(y)}','',f'[技术对照](slices/{y}/技术对照.md) · [疆域](slices/{y}/territories.geojson) · [点位](slices/{y}/points.geojson)','']
        for r in json.loads((D/'slices'/str(y)/'snapshot.json').read_text())['stories']:
            if r['slice']!=y: continue
            when=r['display']
            if r['start_year']:
                when+=' · '+caption(r['start_year'])
                if r['start_year']!=r['end_year']: when+='至'+caption(r['end_year'])
            out.append(f"- **{r['place']} · {r['title']}**（{when}）　{r['detail']} {links(r)}")
    out+=['','[来源、署名及数据局限](../README.md) · [来源索引](sources.json)']
    (D/'导览.md').write_text('\n'.join(out)+'\n')
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('year',type=int,nargs='?')
    args=parser.parse_args()
    if args.year is not None:
        if not args.year or not -3400<=args.year<=2024: parser.error('时间范围为公元前3400年至公元2024年，无0年')
        print(snapshot(args.year,10)[0])
    else:
        save(D/'sources.json',rows('select * from source order by id'))
        summary=[]
        for y in [-3000,-500,-221,100,750,1021,1250,1405,1492,1650,1750,1840,1914]:
            count,info=snapshot(y,10)
            summary.append(count)
            if y==1021: focus=info
        save(D/'coverage.json',summary)
        render(summary,focus)
        from compare import generate
        for c in summary: generate(c['year'])
        print('Saved',len(summary),'slices')
