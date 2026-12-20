"""Build the place and evidence layer in an unpublished staging database."""

import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "sources/atlas"
SCHEMA = ROOT / "scripts/foundation.sql"
MEDIA = ROOT / "public/images/collection"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def manifest():
    files = [SCHEMA, Path(__file__).resolve(), *sorted(INPUT.glob("*.psv")), INPUT / "assets.json"]
    files += [
        ROOT / "sources" / name
        for name in ("focus.psv", "stories.psv", "references.json", "connections.json")
    ]
    hashes = {str(p.relative_to(ROOT)): digest(p) for p in files}
    encoded = json.dumps(hashes, sort_keys=True, separators=(",", ":"))
    return "places-1-" + hashlib.sha256(encoded.encode()).hexdigest()[:12], encoded


def records(name):
    with (INPUT / (name + ".psv")).open(encoding="utf-8", newline="") as f:
        for n, r in enumerate(csv.DictReader(f, delimiter="|"), 2):
            if None in r or None in r.values():
                raise ValueError(f"{name}:{n} 字段数量不符")
            yield r


def check_assets():
    images = json.loads((INPUT / "assets.json").read_text())
    expected = set()
    for a in images:
        key = str(a["id"])
        image = MEDIA / (key + ".jpg")
        if not (
            key.isdecimal()
            and a["isPublicDomain"] is True
            and a["license"] == "CC0 1.0"
            and a["original"].startswith("https://images.metmuseum.org/")
            and a["rights"] == "https://www.metmuseum.org/policies/image-resources"
            and a["credit"]
            and a["accession"]
            and image.is_file()
            and digest(image) == a["sha256"]
            and image.read_bytes().startswith(b"\xff\xd8\xff")
        ):
            raise ValueError(f"馆藏文件或公开条件不符 {key}")
        expected.add(image)
    if {p for p in MEDIA.rglob("*") if p.is_file() and not p.name.startswith(".")} != expected:
        raise ValueError("公开图片目录与清单不一致")
    return images


def build(db):
    images = check_assets()
    db.executescript(SCHEMA.read_text())
    sql = db.execute
    sql("DELETE FROM source WHERE id GLOB 'atlas.*'")
    added = set()
    for ref in records("references"):
        if not ref["url"].startswith("https://"):
            raise ValueError(ref)
        added.add(ref["id"])
        sql(
            "INSERT INTO source VALUES(?,?,?,?)",
            ("atlas." + ref["id"], ref["title"], ref["url"], "文献索引。配图仅按独立素材清单分发。"),
        )

    def reference(key):
        return "atlas." + key if key in added else key

    for row in records("anchors"):
        rid, pid = row["region"], row["id"]
        name, lon, lat, sample, year = sql(
            "SELECT name,lon,lat,polity_id,slice FROM region WHERE id=?", (rid,)
        ).fetchone()
        parent = "area." + rid
        sql("INSERT INTO place VALUES(?,?,?,NULL,NULL,?,NULL)", (parent, name, "区域", "未划界"))
        sql(
            "INSERT INTO place VALUES(?,?,?,?,?,?,?)",
            (pid, row["label"], row["kind"], lon, lat, "导览锚点，非实测城址", rid),
        )
        sql(
            "INSERT INTO place_relation SELECT ?,?,'focus',source_id,NULL,NULL "
            "FROM region_source WHERE region_id=?",
            (parent, pid, rid),
        )
        for alias in row["aliases"].split(";"):
            sql("INSERT INTO place_name(place_id,name) VALUES(?,?)", (pid, alias))
        if sample:
            # Do not extrapolate other 1021 profiles beyond the original editorial slice.
            start, end = (1000, 1150) if pid in ("kaifeng", "cairo") else (year, year)
            sql("INSERT INTO place_profile VALUES(?,?,?,?,'polaris')", (pid, sample, start, end))
    if sql("SELECT id FROM region EXCEPT SELECT region_id FROM place").fetchone():
        raise ValueError("有导览地区缺少固定地点")
    for r in records("locations"):
        sql(
            "INSERT INTO place VALUES(?,?,?,NULL,NULL,?,NULL)",
            (r["id"], r["label"], r["kind"], "仅有名称或范围"),
        )
        sql(
            "INSERT INTO place_relation VALUES(?,?,?,?,NULL,NULL)",
            (r["anchor"], r["id"], r["relation"], reference(r["source"])),
        )
    for r in records("stories"):
        sql("INSERT INTO place_story VALUES(?,?,?)", (r["place"], r["story"], r["scope"]))

    for a in images:
        key = str(a["id"])
        src = "atlas.met" + key
        title = sql("SELECT title FROM source WHERE id=?", (src,)).fetchone()[0]
        if a["accession"] not in title:
            raise ValueError(f"藏品号不一致 {title}")
        sql(
            "INSERT INTO asset VALUES(?,?,?,?,?,?,?,?,?,?,'public',NULL)",
            (
                "met." + key,
                src,
                "实物照片",
                "/images/collection/" + key + ".jpg",
                a["original"],
                a["sha256"],
                "The Metropolitan Museum of Art · " + a["accession"] + " · " + a["credit"],
                a["license"],
                a["rights"],
                title,
            ),
        )
    for c in records("claims"):
        if not all(v.strip() for k, v in c.items() if k not in ("start", "end", "asset")):
            raise ValueError(c)
        key = c["id"]
        sql("INSERT INTO subject VALUES(?,?,?)", (key, c["topic"], c["title"]))
        sql(
            "INSERT INTO claim VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'indexed')",
            (
                key,
                key,
                c["anchor"],
                c["place"],
                c["scope"],
                c["role"],
                c["audience"],
                c["kind"],
                int(c["start"]) if c["start"] else None,
                int(c["end"]) if c["end"] else None,
                c["date"],
                c["type"],
                c["detail"],
                c["limit"],
            ),
        )
        sql(
            "INSERT INTO claim_source VALUES(?,?,?,'support')",
            (key, reference(c["source"]), c["locator"]),
        )
        if c["source"].startswith("dream"):
            sql(
                "INSERT INTO claim_source VALUES(?,'atlas.dream0',?,'dating')",
                (key, "作者自序，入京与离京时间。年份仅为见闻外框"),
            )
        if c["asset"]:
            sql("INSERT INTO asset_link VALUES(?,?,NULL)", ("met." + c["asset"], key))
    sql("INSERT INTO atlas_release VALUES(?,?)", manifest())
    verify(db)


def verify(db):
    checks = {
        "外键失配": "PRAGMA foreign_key_check",
        "引用缺失": "SELECT id FROM claim EXCEPT SELECT claim_id FROM claim_source",
        "未关联图片": "SELECT id FROM asset EXCEPT SELECT asset_id FROM asset_link",
        "图片出处不符": """SELECT a.id FROM asset a JOIN asset_link l ON l.asset_id=a.id
            WHERE NOT EXISTS (SELECT 1 FROM claim_source cs WHERE cs.claim_id=l.claim_id
                              AND cs.source_id=a.source_id) OR a.status!='public'""",
        "未声明的空间关系": """SELECT id FROM claim c WHERE NOT (
            (anchor_id=place_id AND scope='local') OR EXISTS (
            SELECT 1 FROM place_relation p WHERE p.place_id=c.anchor_id AND p.other_id=c.place_id
            AND p.kind=CASE scope WHEN 'local' THEN 'part' WHEN 'nearby' THEN 'nearby' ELSE 'reference' END))""",
        "切片未定位": "SELECT id FROM story WHERE slice=1021 EXCEPT SELECT story_id FROM place_story",
    }
    for reason, query in checks.items():
        result = db.execute(query).fetchone()
        if result:
            raise ValueError(f"{reason} {tuple(result)}")


def report(db):
    result = {"release": db.execute("SELECT version FROM atlas_release").fetchone()[0]}
    for table in ("place", "place_name", "place_story", "subject", "claim", "asset", "scene"):
        result[table] = db.execute("SELECT count(*) FROM " + table).fetchone()[0]
    result["anchors"] = db.execute("SELECT count(region_id) FROM place").fetchone()[0]
    result["sources"] = db.execute("SELECT count(DISTINCT source_id) FROM claim_source").fetchone()[0]
    result["coverage"] = [
        dict(zip(("place", "topic", "records", "local", "nearby", "context", "images"), row))
        for row in db.execute("""
        SELECT anchor_id,topic,count(*),sum(scope='local'),sum(scope='nearby'),sum(scope='context'),
               sum(EXISTS(SELECT 1 FROM asset_link WHERE claim_id=c.id))
        FROM claim c JOIN subject s ON c.subject_id=s.id WHERE review<>'withdrawn'
        GROUP BY anchor_id,topic ORDER BY anchor_id,topic""")
    ]
    result["jump_years"] = {
        place: [
            r[0]
            for r in db.execute(
                "SELECT DISTINCT year FROM place_changes WHERE place_id=? ORDER BY year", (place,)
            )
        ]
        for place in ("kaifeng", "cairo")
    }
    return result
