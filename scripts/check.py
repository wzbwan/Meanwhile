"""Reconcile exports and source identifiers with the local SQLite database."""
import json, sqlite3, hashlib
from pathlib import Path
from portable import FULL
from foundation import check_assets, manifest, verify, report
from snapshot import D, db, rows, ordinal, year

def count(q,*args):
    return db.execute(q,args).fetchone()[0]

def valid_point(x,y):
    return -180<=x<=180 and -90<=y<=90
def check_shape(g):
    assert g['type'] in ('Polygon','MultiPolygon')
    polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
    assert polys
    for poly in polys:
        assert poly
        for ring in poly:
            assert len(ring)>=4 and ring[0]==ring[-1]
            for x,y in ring:
                assert valid_point(x,y),(x,y)
for line in (D/'sha256.txt').read_text().splitlines():
    digest,path=line.split('  ',1)
    if not FULL.exists() and not (D.parent/path).exists() and path.endswith(('.csv','.xz','.zip','.bz2','.gz','.xlsx','.json')):
        if path.startswith('sources/noaa/') or not path.endswith('.json'):
            continue
    assert hashlib.sha256((D.parent/path).read_bytes()).hexdigest()==digest,path
assert count('pragma integrity_check')=='ok'
assert not rows('pragma foreign_key_check')
verify(db)
check_assets()
assert tuple(db.execute("SELECT * FROM atlas_release").fetchone()) == manifest()
(D/'foundation.json').write_text(json.dumps(report(db),ensure_ascii=False,indent=2)+'\n')
for table in ['territory','polity','person','event','observation','story']:
    assert not count(f'select count(*) from {table} where start_year=0 or end_year=0 or start_year>end_year'),table
for table in ['event','region','city','gazetteer','story']:
    assert count(f'select count(*) from {table} where lon is null or lat is null or abs(lon)>180 or abs(lat)>90')==0
for table in ['region','story']:
    assert not count(f'select count(*) from {table} where id not in (select {table}_id from {table}_source)')
assert count("select count(*) from source where url not like 'https://%'")==0
assert count("select count(*) from population where year=0 or estimate<=0")==0
assert year(ordinal(-1)+1)==1 and year(ordinal(1)-1)==-1
assert count("select start_year from event where label='Battle of Cannae'")==-216
assert count("select end_year from person where qid='Q935'")==1727
assert count("select count(*) from person where qid in ('Q17790','Q935','Q9047','Q7742','Q8479') and 1700 between start_year and end_year")==5
for i,g in db.execute('select id,geometry from territory'):
    try: check_shape(json.loads(g))
    except Exception:
        print('Check geometry',i)
        raise
stats=json.loads((D/'coverage.json').read_text())
assert len(stats)==13
for stat in stats:
    y=stat['year']
    folder=D/'slices'/str(y)
    info=json.loads((folder/'snapshot.json').read_text())
    assert info['counts']==stat
    assert (folder/'技术对照.md').read_text().count(chr(10)+'| ')==2*(len(info['polities'])+1)
    assert all(set(r['people_qids'])<={p['qid'] for p in info['people']} and set(r['story_ids'])<={s['id'] for s in info['stories']} for r in info['regions'])
    assert any(r['slice']==y for r in info['stories'])
    assert all(p['start_year']<=y<=p['end_year'] for p in info['people'])
    assert all(r['start_year']==y for r in info['events'])
    assert all(abs(ordinal(p['year'])-ordinal(y))<=10 for p in info['city_estimates'])
    assert all(t['polity_id'] in {p['id'] for p in info['polities']} for t in info['technology_evidence'])
    assert len(info['technology_evidence'])==count('select count(*) from valid_evidence where ? between context_start and context_end',y)
    for name in ['points','territories','overlays']:
        data=json.loads((folder/(name+'.geojson')).read_text())
        features=data['features']
        assert len(features)==len({f['id'] for f in features})
        if name=='points':
            assert len(features)==sum(len(info[k]) for k in ['events','stories','regions','city_estimates'])
            assert all(valid_point(*p['geometry']['coordinates']) for p in features)
        else:
            assert len(features)==stat[name]
            assert all(p['properties']['start_year']<=y<=p['properties']['end_year'] for p in features)
            if name=='territories':
                assert all(p['properties']['layer']=='base' for p in features)
                if y==1021: assert all(p['properties']['name_zh'] for p in features)
    if y==1021:
        assert len(info['regions'])==20
        assert {s['id'] for s in info['stories'] if s['display']=='当年'}=={'wang','wood','hakim'}
        assert {s['id'] for s in info['stories'] if s['display']=='此后'} >= {'office','issue'}
        assert any(p['qid']=='Q319618' for p in info['people'])
        assert len(info['events'])==2
summary={k:count('select count(*) from '+k) for k in ('source','polity','territory','crosswalk','observation','technology','technology_evidence','valid_evidence','person','event','city','population','gazetteer','story','region','review')}
summary['event_categories']=dict(db.execute('select category,count(*) from event group by category'))
summary['map_layers']=dict(db.execute('select layer,count(*) from territory group by layer'))
summary['review_groups']=dict(db.execute('select dataset,count(*) from review group by dataset'))
summary['verified_slices']=len(stats)
(D/'checks.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(summary)
