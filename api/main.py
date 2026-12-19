"""Local, read-only API. Year bounds are inclusive, with no year zero."""
import json
import sqlite3
from contextlib import closing
from functools import lru_cache

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware

from scripts.portable import database

DB = database()
app = FastAPI(title="Meanwhile", version="0.2")
app.add_middleware(GZipMiddleware, minimum_size=2048, compresslevel=3)


def query(sql, *params):
    with closing(sqlite3.connect(DB.as_uri() + "?mode=ro", uri=True)) as conn:
        conn.row_factory = sqlite3.Row
        return [dict(row) for row in conn.execute(sql, params)]


def valid(year):
    if year == 0 or not -3400 <= year <= 2024:
        raise HTTPException(422, "年份须在公元前3400年至公元2024年之间，无0年")


@app.get("/health")
def health():
    return {"app": "meanwhile", "database": DB.name}


@lru_cache(maxsize=64)
def detail(table, key):
    # table is one of two internal constants, never supplied by clients.
    refs = query(f"""SELECT id,title,url FROM source JOIN {table}_source l ON l.source_id=source.id
                     WHERE {table}_id=?""", key)
    people = query(f"""SELECT p.qid, p.name, name_zh, start_year, end_year FROM person p
                       JOIN {table}_person l ON p.qid=l.qid WHERE {table}_id=?""", key)
    return {"references": refs, "people": people}


@app.get("/year/{year}")
@lru_cache(maxsize=12)
def atlas(year: int):
    valid(year)
    areas = query("""SELECT t.id,t.name,t.name_zh,t.area_km2,t.wikidata,t.start_year,t.end_year,
                        geometry, (SELECT p.id FROM crosswalk c JOIN polity p ON c.polity_id=p.id
                        WHERE c.territory_id=t.id AND ? BETWEEN p.start_year AND p.end_year LIMIT 1) polity_id
                   FROM territory t WHERE layer='base' AND ? BETWEEN start_year AND end_year
                   ORDER BY area_km2 DESC""",year,year)
    # Leave geometry as JSON text to avoid decoding and re-encoding every coordinate.
    regions = query("SELECT * FROM region WHERE slice=? ORDER BY rowid",year)
    for r in regions:
        r.update(detail("region",r["id"]))
        r["stories"]=[x["story_id"] for x in query("SELECT story_id FROM region_story WHERE region_id=?",r["id"])]
    stories=query("""SELECT * FROM story WHERE slice=? OR ? BETWEEN start_year AND end_year
                     ORDER BY (kind='year' AND start_year=?) DESC, start_year, id""",year,year,year)
    for story in stories:
        story.update(detail("story",story["id"]))
    events=query("SELECT id,category,label,lon,lat,place,extra FROM event WHERE start_year=? ORDER BY id",year)
    profiles=query("SELECT id, name, region FROM polity WHERE ? BETWEEN start_year AND end_year ORDER BY name",year)
    return dict(year=year, areas=areas, regions=regions, stories=stories,
                events=events, profiles=profiles, people_count=query(
                    "SELECT COUNT(*) n FROM person WHERE ? BETWEEN start_year AND end_year",year)[0]["n"])


@app.get("/tech/{year}/{polity}")
def technologies(year:int,polity:str):
    valid(year)
    return query("""SELECT variable,label,domain,value_from,assessment,precision,disputed,uncertain,
                          sheet,row_number,start_year,end_year,context_start,context_end FROM valid_evidence
                   WHERE polity_id=? AND ? BETWEEN context_start AND context_end
                   AND value_from IS NOT NULL ORDER BY domain,label,row_number""",polity,year)


@app.get("/people/{year}")
def people(year:int, q:str=Query("",max_length=100),offset:int=Query(0,ge=0)):
    valid(year)
    return query("""SELECT qid,name,name_zh,start_year,end_year FROM person
                    WHERE ? BETWEEN start_year AND end_year AND
                    (instr(lower(name),lower(?))>0 OR instr(name_zh,?)>0)
                    ORDER BY name_zh IS NULL,id LIMIT 40 OFFSET ?""",year,q,q,offset)
