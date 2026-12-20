import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from api import main
from scripts import foundation, portable


class PlaceTests(unittest.TestCase):
    def test_identity_and_aliases(self):
        anchors = main.places()["places"]
        self.assertEqual(len(anchors), 20)
        self.assertEqual(len({p["id"] for p in anchors}), 20)
        self.assertTrue(all(p["aliases"] for p in anchors))
        for term, key in [("汴京", "kaifeng"), ("CAIRO", "cairo"), ("القاهرة", "cairo")]:
            self.assertEqual(main.places(term)["places"][0]["id"], key)
        for year in (1020, 1021, 1022):
            regions = {r["place_id"]: r for r in main.atlas(year)["regions"]}
            self.assertEqual(set(regions), {a["id"] for a in anchors})
            self.assertEqual(regions["kaifeng"]["id"], "song")
            self.assertEqual(regions["cairo"]["id"], "egypt")
            if year != 1021:
                self.assertIsNone(regions["kaifeng"]["slice"])
                self.assertNotIn("天禧五年", regions["kaifeng"]["context"])
        self.assertEqual(main.atlas(-1, "cairo")["regions"][0]["place_id"], "cairo")
        self.assertIsNone(main.atlas(1, "cairo")["regions"][0]["polity_id"])

    def test_location_and_time_semantics(self):
        for year in (1021, 1023, 1024):
            self.assertFalse(main.place_year("kaifeng", year)["stories"])
        self.assertEqual(main.place_year("fuzhou", 1021)["stories"][0]["id"], "wang")
        self.assertEqual([x["id"] for x in main.changes("yizhou")["changes"]], ["office", "issue"])
        self.assertEqual(main.place_year("cairo", 1021)["stories"][0]["scope"], "nearby")
        self.assertFalse(main.place_year("cairo", 1022)["stories"])
        penny = main.place_year("lincoln", 1021)
        self.assertEqual(penny["stories"][0]["kind"], "approx")
        self.assertFalse(penny["changes"])
        self.assertFalse(main.changes("kaifeng", 1092, 1092)["changes"])
        self.assertTrue(
            any(r["scope"] == "context" for r in main.place_year("kaifeng", 1092)["records"])
        )
        self.assertTrue(any(r["kind"] == "approx" for r in main.place_year("kaifeng", 1021)["records"]))
        self.assertEqual(
            [x["year"] for x in main.changes("kaifeng")["changes"]], [1008, 1021, 1049, 1071]
        )
        self.assertFalse(main.place_year("kaifeng", -1)["records"])
        self.assertFalse(main.place_year("kaifeng", 1)["records"])

    def test_independent_geometry_and_sample_boundaries(self):
        for key, year in [("kaifeng", 1039), ("cairo", 1027)]:
            left, right = [main.place_year(key, y) for y in (year, year + 1)]
            self.assertEqual(left["place"], right["place"])
            self.assertNotEqual(left["profiles"][0]["shape_id"], right["profiles"][0]["shape_id"])
            self.assertEqual(left["profiles"][0]["id"], right["profiles"][0]["id"])
            self.assertEqual(right["changes"], [])
        self.assertFalse(main.place_year("kaifeng", 1127)["warning"])
        after = main.place_year("kaifeng", 1128)
        self.assertTrue(after["warning"])
        self.assertEqual(after["profiles"][0]["map_end"], 1138)
        self.assertFalse(after["profiles"][0]["active"])
        region = next(p for p in main.atlas(1128)["regions"] if p["place_id"] == "kaifeng")
        self.assertIsNone(region["polity_id"])
        self.assertIsNone(region["territory_id"])
        self.assertTrue(
            next(p for p in main.atlas(1087)["regions"] if p["place_id"] == "cairo")["references"]
        )

    def test_sources_and_media(self):
        images = foundation.check_assets()
        ids = set()
        for key in ("kaifeng", "cairo"):
            items = main.collection(key)["records"]
            for t in ("衣着", "居住", "饮食", "出行", "军事", "先进器物"):
                self.assertGreaterEqual(sum(r["topic"] == t for r in items), 2)
            for r in items:
                self.assertTrue(r["references"] and r["limitation"])
                for ref in r["references"]:
                    self.assertTrue(ref["locator"] and ref["url"].startswith("https://"))
                for image in r["images"]:
                    ids.add(image["id"])
                    self.assertEqual(image["license"], "CC0 1.0")
        self.assertEqual(ids, {"met." + str(i["id"]) for i in images})
        with closing(sqlite3.connect(main.DB.as_uri() + "?mode=ro", uri=True)) as con:
            foundation.verify(con)
            self.assertEqual(
                foundation.report(con), json.loads((portable.DATA / "foundation.json").read_text())
            )

    def test_bad_requests(self):
        for f, args, code in [
            (main.place_year, ("cairo", 0), 422),
            (main.changes, ("cairo", 1150, 1000), 422),
            (main.changes, ("cairo", 0, 1), 422),
            (main.collection, ("n/a",), 404),
            (main.place_year, ("n/a", 1000), 404),
            (main.atlas, (1021, "n/a"), 404),
        ]:
            with self.assertRaises(HTTPException) as error:
                f(*args)
            self.assertEqual(error.exception.status_code, code)

    def test_rebuild_and_yearly_parity(self):
        # Recompile directly on an unpacked public copy, never the local research DB.
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(portable, "FULL", Path(tmp) / "absent"),
            patch.object(portable, "WEB", Path(tmp) / "public.db"),
        ):
            public = portable.database()
            with closing(sqlite3.connect(public)) as db:
                db.execute("PRAGMA foreign_keys=ON")
                before = foundation.report(db)
                foundation.build(db)
                self.assertEqual(before, foundation.report(db))
                self.assertEqual(
                    foundation.manifest(), db.execute("SELECT * FROM atlas_release").fetchone()
                )
                self.assertEqual(db.execute("SELECT count(*) FROM city").fetchone()[0], 0)
                db.commit()
                for sql in (
                    "UPDATE claim SET start_year=0",
                    "UPDATE claim SET end_year=1",
                    "UPDATE claim_source SET source_id='absent'",
                    "UPDATE claim SET scope='vague'",
                ):
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.execute(sql)
                db.rollback()
            for key in ("kaifeng", "cairo"):
                with patch.object(main, "DB", public):
                    actual = [main.place_year(key, y) for y in range(1000, 1151)]
                    collection = main.collection(key)
                self.assertEqual(main.collection(key), collection)
                for y, snapshot in enumerate(actual, 1000):
                    self.assertEqual(snapshot["place"]["id"], key)
                    self.assertEqual(snapshot["year"], y)
                    self.assertEqual(snapshot, main.place_year(key, y))
                    for item in snapshot["records"]:
                        self.assertLessEqual(item["start_year"], y)
                        self.assertGreaterEqual(item["end_year"], y)
                        if item["kind"] == "event":
                            self.assertEqual(item["start_year"], item["end_year"])
