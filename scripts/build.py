"""Offline rebuild of the Meanwhile research database."""
import bz2, csv, gzip, hashlib, json, sqlite3, zipfile
from pathlib import Path
import openpyxl
from foundation import build as build_foundation

ROOT = Path(__file__).resolve().parents[1]
S, D = ROOT/'sources', ROOT/'data'
D.mkdir(exist_ok=True)
csv.field_size_limit(8000000)
temp = D/'meanwhile.building'
if temp.exists():
    temp.unlink()
db = sqlite3.connect(temp)
db.executescript((ROOT/'scripts/schema.sql').read_text())
sql = db.execute
def put(table,*fields):
    sql(f"INSERT INTO {table} VALUES ({','.join('?' for _ in fields)})",fields)
def read(file):
    return json.loads((S/file).read_text())
def compact(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def coords(x,y):
    if x not in (None,'') and y not in (None,''):
        x,y=float(x),float(y)
        if -180<=x<=180 and -90<=y<=90 and (x or y):
            return x,y
    return None,None
def span(a,b):
    # Source boundary at 0 is clipped to the nearest nonzero year inside the interval.
    return (1 if a==0 else a,-1 if b==0 else b)
labels=read('labels.json')
for k,v in read('catalog.json').items():
    put('source',k,*v)
for k,v in read('references.json').items():
    put('source',k,v['title'],v['url'],'文献索引，中文内容为编辑摘要')
for line in (S/'technology.txt').read_text().splitlines():
    domain,*args=line.split()
    assert len(args)%2==0
    for key,label in zip(args[::2],args[1::2]):
        put('technology',key,domain,label)
w=openpyxl.load_workbook(S/'Polaris2026.xlsx',read_only=True,data_only=True)
polities={}
for n,p,name,region,area,a,b in w['Polities'].iter_rows(min_row=2,values_only=True):
    if 0 in (a,b): put('review','polity',p,'原始端点为0，向区间内收缩')
    polities[p]=span(a,b)
    put('polity',p,name,region,area,*polities[p],'polaris')
for sheet in ['General','Social complexity','Warfare','Luxury goods','Religion']:
    for i,row in enumerate(w[sheet].iter_rows(min_row=2,values_only=True),2):
        _,_,p,_,var,x,y,a,b,d,u=row
        if 0 in (a,b): put('review',sheet,i,'原始端点为0，向区间内收缩')
        put('observation',sheet,i,p,var,x,y,*span(a,b),d,u,'polaris')
w.close()
sql("""insert into review select sheet,row_number,'指标时间在政权区间之外' from observation o join polity p on p.id=o.polity_id where o.start_year>p.end_year or o.end_year<p.start_year""")
print('Imported Polaris',flush=True)
with zipfile.ZipFile(S/'cliopatria.geojson.zip') as z:
    for i,line in enumerate(z.open('cliopatria.geojson'),1):
        if not line.startswith(b'{ "type": "Feature"'): continue
        feature=json.loads(line.strip().rstrip(b','))
        v=feature['properties']
        name=v['Name']
        a,b=span(v['FromYear'],v['ToYear'])
        if v['ToYear']==0: put('review','territory',i,'原结束年为0，显示至公元前1年')
        layer='relation' if v['Type']=='RELATION' else ('aggregate' if v['Components'] or name.startswith('(') else 'base')
        put('territory',i,name,labels.get(name),a,b,layer,v['Type'],v['Area'],v['Wikidata'],v['SeshatID'],v['Components'],v['MemberOf'],compact(feature['geometry']),'clio')
        for p in set(v['SeshatID'].split(';')):
            if not p: continue
            if p in polities and polities[p][0]<=b and polities[p][1]>=a:
                put('crosswalk',i,p)
            else: put('review','territory',i,'Polaris 无匹配编号或年代不重叠 '+p)
assert sql('select count(*) from territory').fetchone()[0]==13246
print('Imported Cliopatria',flush=True)
claims=list(csv.DictReader((S/'claims.psv').open(),delimiter='|'))
for x in csv.DictReader(bz2.open(S/'person_2025_update.csv.bz2','rt')):
    if x['alive']!='FALSE' or x['is_group']!='FALSE': continue
    if not (x['birthyear'] and x['deathyear']):
        put('review','person',x['id'],'生卒年不全')
        continue
    a,b=int(x['birthyear']),int(x['deathyear'])
    if not a or not b or a>b or b-a-int(a<0<b)>122:
        put('review','person',x['id'],f'生卒年需核实 {a}..{b}')
        continue
    q=x['wd_id']
    ref=None
    for c in claims:
        if q!=c['qid'] or c['selected']!='1': continue
        ref=ref or c['source']
        if c['field']=='birth': a=int(c['year'])
        else: b=int(c['year'])
        put('review','person',x['id'],'有独立来源，详见 date_claim 表 '+q)
    put('person',x['id'],q,x['name'],labels.get(q),x['occupation'],a,b,x['bplace_name'],*coords(x['bplace_lon'],x['bplace_lat']),x['dplace_name'],*coords(x['dplace_lon'],x['dplace_lat']),ref,'pantheon')
for x in csv.DictReader((S/'battles.csv').open()):
    pos=coords(x['lon'],x['lat'])
    if not x['year'] or pos[0] is None: continue
    y=int(x['year'])
    if y<=0: y-=1
    assert x['year_text']==(str(y) if y>0 else f'{-y} BCE')
    q=x['qid']
    put('event',q,'battle',labels.get(q,x['label'] or q),y,y,x['location'],*pos,x['year_from'],x['coord_from'],compact(dict(war=x['war'],name=x['label'],kind=x['kind'])),'battle')
ids=set()
for i,path in enumerate(sorted((S/'noaa').glob('*.json')),1):
    page=read(path)
    assert page['page']==i
    for x in page['items']:
        assert x['id'] not in ids
        ids.add(x['id'])
        pos=coords(x.get('longitude'),x.get('latitude'))
        y=x['year']
        if not y or pos[0] is None: continue
        put('event','eq-'+str(x['id']),'earthquake',x['locationName']+' · 地震',y,y,x['locationName'],*pos,'catalogue year','catalogue point',compact({k:x[k] for k in ('month','day','eqMagnitude','intensity') if k in x}),'noaa')
assert len(ids)==page['totalItems']
for src in ['chandler','modelskiAncient','modelskiModern']:
    for i,x in enumerate(csv.DictReader((S/(src+'V2.csv')).open(encoding='latin1')),2):
        cid=f'{src}-{i}'
        pos=coords(x['Longitude'],x['Latitude'])
        put('city',cid,x['City'],x['OtherName'],x['Country'],*pos,x['Certainty'],src)
        for key,value in x.items():
            if key.startswith(('AD_','BC_')) and value.strip():
                y=int(key[3:])*(-1 if key.startswith('BC') else 1)
                if int(value)>0: put('population',cid,y,int(value))
for x in csv.DictReader(gzip.open(S/'pleiades-places.csv.gz','rt')):
    pos=coords(x['reprLong'],x['reprLat'])
    if pos[0] is not None:
        put('gazetteer',x['id'],x['title'],x['featureTypes'],*pos,x['locationPrecision'],x['timePeriodsKeys'],x['authors'],'pleiades')
for x in csv.DictReader((S/'focus.psv').open(),delimiter='|'):
    tid=None
    if x['map_name']:
        rows=sql('select id from territory where name=? and 1021 between start_year and end_year',(x['map_name'],)).fetchall()
        assert len(rows)==1,x
        tid=rows[0][0]
    p=x['seshat'] or None
    if p: assert polities[p][0]<=1021<=polities[p][1]
    put('region',x['id'],x['region'],x['place'],*coords(x['lon'],x['lat']),tid,p,x['context'],x['evidence'],1021)
    for ref in x['refs'].split(): put('region_source',x['id'],ref)
for x in csv.DictReader((S/'stories.psv').open(),delimiter='|'):
    put('story',x['id'],x['slice'],x['kind'],x['start'] or None,x['end'] or None,x['place'],*coords(x['lon'],x['lat']),x['topic'],x['title'],x['detail'])
    for ref in x['refs'].split(): put('story_source',x['id'],ref)
for c in claims:
    put('date_claim',*c.values())
for table,mapping in read('connections.json').items():
    for key,targets in mapping.items():
        for target in targets: put(table,key,target)
build_foundation(db)
assert not sql('pragma foreign_key_check').fetchall()
db.commit()
db.close()
temp.replace(D/'meanwhile.sqlite')
(D/'sha256.txt').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+str(p.relative_to(ROOT))+'\n' for p in sorted(S.rglob('*')) if p.is_file() and not p.name.startswith('.')))
print('Built database')
