"""Geographic anchors stay fixed. Only dated evidence changes with the year."""

import sqlite3
from fastapi import HTTPException


class Archive:
    def __init__(self, path):
        self.db = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
        self.db.row_factory = sqlite3.Row
        self.version = self.db.execute("SELECT version FROM atlas_release").fetchone()[0]

    def close(self):
        self.db.close()

    def rows(self, sql, *params):
        return [dict(row) for row in self.db.execute(sql, params)]

    def lookup(self, key):
        place = self.rows("SELECT * FROM place WHERE id=?", key)
        if not place:
            raise HTTPException(404, "地点不存在")
        return place[0]

    def index(self, search=""):
        anchors = self.rows("""SELECT p.*, r.name AS region,
            (SELECT count(*) FROM claim WHERE anchor_id=p.id AND review<>'withdrawn') AS records
            FROM place p JOIN region r ON r.id=p.region_id ORDER BY r.rowid""")
        aliases = self.rows("SELECT place_id,name FROM place_name ORDER BY rowid")
        for a in anchors:
            a["aliases"] = [r["name"] for r in aliases if r["place_id"] == a["id"]]
        return [
            a
            for a in anchors
            if any(
                search.strip().casefold() in s.casefold()
                for s in (a["id"], a["region"], a["label"], *a["aliases"])
            )
        ]

    def context(self, key, year):
        # Preserve every matching source, including a map whose sampling interval
        # outlasts the society sample. Never infer a city's ruler from a polygon.
        rows = self.rows(
            """SELECT p.id, p.name, p.start_year, p.end_year,
               t.id AS shape_id, t.name_zh, t.start_year AS map_start, t.end_year AS map_end,
               p.source_id, t.source_id AS map_source
            FROM place_profile pp JOIN polity p ON pp.polity_id=p.id
            LEFT JOIN (crosswalk c JOIN territory t ON c.territory_id=t.id AND t.layer='base')
              ON c.polity_id=p.id AND ? BETWEEN t.start_year AND t.end_year
            WHERE pp.place_id=? AND ? BETWEEN pp.start_year AND pp.end_year
            ORDER BY p.id, t.id""",
            year,
            key,
            year,
        )
        for row in rows:
            row["active"] = row["start_year"] <= year <= row["end_year"]
        return [r for r in rows if r["active"] or r["shape_id"] is not None]

    def changes(self, key, start, end):
        return self.rows(
            """SELECT * FROM place_changes WHERE place_id=? AND year BETWEEN ? AND ?
            ORDER BY year,origin,id""",
            key,
            start,
            end,
        )

    def records(self, key, year=None):
        params = [key, key]
        where = ""
        if year is not None:
            where = "AND ? BETWEEN c.start_year AND c.end_year"
            params.append(year)
        items = self.rows(
            f"""SELECT c.*, s.topic, s.title, p.label AS location
            FROM claim c JOIN subject s ON c.subject_id=s.id JOIN place p ON p.id=c.place_id
            WHERE (c.anchor_id=? OR c.place_id=?) AND c.review<>'withdrawn' {where}
            ORDER BY c.kind='event' DESC, c.start_year, c.id""",
            *params,
        )
        if not items:
            return []
        slots = ",".join("?" for _ in items)
        keys = [r["id"] for r in items]
        refs = self.rows(
            f"""SELECT cs.claim_id,s.id,s.title,s.url,cs.locator,cs.position
            FROM claim_source cs JOIN source s ON s.id=cs.source_id
            WHERE cs.claim_id IN ({slots}) ORDER BY cs.rowid""",
            *keys,
        )
        assets = self.rows(
            f"""SELECT l.claim_id,a.id,a.path,a.alt,a.credit,a.license,a.rights_url
            FROM asset_link l JOIN asset a ON a.id=l.asset_id
            WHERE a.status='public' AND l.claim_id IN ({slots}) ORDER BY a.id""",
            *keys,
        )
        for item in items:
            item["references"] = [r for r in refs if r["claim_id"] == item["id"]]
            item["images"] = [a for a in assets if a["claim_id"] == item["id"]]
        return items

    def snapshot(self, key, year):
        place = self.lookup(key)
        stories = self.rows(
            """SELECT s.*,p.scope FROM place_story p JOIN story s ON s.id=p.story_id
            WHERE p.place_id=? AND ? BETWEEN s.start_year AND s.end_year ORDER BY s.id""",
            key,
            year,
        )
        for story in stories:
            story["references"] = self.rows(
                """SELECT s.id,s.title,s.url FROM source s
                JOIN story_source l ON s.id=l.source_id WHERE l.story_id=? ORDER BY s.id""",
                story["id"],
            )
        records = self.records(key, year)
        profiles = self.context(key, year)
        warning = any(not p["active"] for p in profiles)
        return dict(
            version=self.version,
            place=place,
            year=year,
            profiles=profiles,
            warning="底图采样仍在延续，社会样本已超出适用时段。归属待核。" if warning else None,
            stories=stories,
            records=records,
            changes=self.changes(key, year, year),
        )

    def regions(self, year, tracked):
        """Decorate the original slice or supply neutral, explicitly undated map pins."""
        anchors = self.index()
        if tracked and not any(p["id"] == tracked for p in anchors):
            raise HTTPException(404, "未找到此导览地点")
        existing = {r["id"]: r for r in self.rows("SELECT * FROM region WHERE slice=?", year)}
        result = []
        for a in anchors:
            key, rid = a["id"], a["region_id"]
            if rid in existing:
                r = existing[rid]
            else:
                if not 1000 <= year <= 1150 and key != tracked:
                    continue
                profiles = self.context(key, year)
                active = [p for p in profiles if p["active"]]
                sample = active[0] if len(active) == len(profiles) == 1 else None
                events = self.changes(key, year, year)
                headlines = [("周边 · " if e["scope"] == "nearby" else "") + e["title"] for e in events]
                context = "。".join(headlines) + "。" if headlines else "暂无可定位到这一年的本地纪事。"
                note = "此处为固定地理索引，名称仅用于定位。"
                if profiles and not active:
                    note = "底图与社会样本时段不一致，不能据底图断定当年的统治归属。"
                refs = (
                    self.rows(
                        """SELECT DISTINCT s.id,s.title,s.url FROM place_changes pc
                    JOIN claim_source cs ON pc.origin='claim' AND cs.claim_id=pc.id
                    JOIN source s ON s.id=cs.source_id WHERE pc.place_id=? AND pc.year=?
                    UNION SELECT s.id,s.title,s.url FROM place_changes pc
                    JOIN story_source ss ON pc.origin='story' AND ss.story_id=pc.id
                    JOIN source s ON s.id=ss.source_id WHERE pc.place_id=? AND pc.year=?""",
                        key,
                        year,
                        key,
                        year,
                    )
                    if events
                    else []
                )
                r = dict(
                    id=rid,
                    name=a["region"],
                    place=a["label"],
                    lon=a["lon"],
                    lat=a["lat"],
                    context=context,
                    evidence=note,
                    people=[],
                    stories=[],
                    references=refs,
                    slice=None,
                    territory_id=sample["shape_id"] if sample else None,
                    polity_id=sample["id"] if sample else None,
                )
            local = self.rows(
                "SELECT story_id FROM place_story WHERE place_id=? AND scope<>'context'", key
            )
            r.update(
                place_id=key,
                aliases=a["aliases"],
                record_count=a["records"],
                local_stories=[v["story_id"] for v in local],
            )
            result.append(r)
        return result
