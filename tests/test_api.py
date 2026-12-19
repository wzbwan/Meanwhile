import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from api import main
from scripts import portable


class AtlasTests(unittest.TestCase):
    def test_period(self):
        snapshot = main.atlas(1021)
        self.assertEqual(len(snapshot['regions']), 20)
        self.assertEqual(len(snapshot['areas']), 138)
        song = next(r for r in snapshot['regions'] if r['id'] == 'song')
        self.assertIn(song['territory_id'], [a['id'] for a in snapshot['areas']])
        stories = {s['id']:s for s in snapshot['stories']}
        self.assertEqual(stories['office']['start_year'], 1023)
        self.assertEqual(stories['wood']['start_year'], 1021)
        self.assertIn('wang', song['stories'])
        self.assertEqual(main.people(1021, '王安石', 0)[0]['qid'],'Q319618')
        self.assertFalse(main.people(1020, '王安石', 0))

    def test_conflicting_codes(self):
        rows = main.technologies(1021, 'cn_northern_song_dyn')
        codes = {r['value_from'] for r in rows if r['variable']=='sling_siege_engine' and r['disputed']}
        self.assertEqual(codes, {'P','A'})
        self.assertFalse(main.technologies(750, 'cn_northern_song_dyn'))

    def test_bounds(self):
        for year in (0, -3401, 2025):
            with self.assertRaises(HTTPException):
                main.atlas(year)
        for year in (-3400, -221, -1, 1, 1066, 2024):
            snapshot = main.atlas(year)
            self.assertTrue(snapshot['areas'])
            for t in snapshot['areas']:
                self.assertLessEqual(t['start_year'], year)
                self.assertGreaterEqual(t['end_year'], year)

    def test_public_archive_alone(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(portable, 'FULL', Path(tmp)/'missing'), \
                patch.object(portable, 'WEB', Path(tmp)/'web.db'):
            db = portable.database()
            with sqlite3.connect(db) as con:
                self.assertEqual(con.execute("PRAGMA integrity_check").fetchone(), ('ok',))
                self.assertFalse(con.execute("PRAGMA foreign_key_check").fetchall())
                for table in ['population','city','gazetteer']:
                    self.assertEqual(con.execute('select count(*) from '+table).fetchone(), (0,))
            main.atlas.cache_clear()
            main.detail.cache_clear()
            with patch.object(main,'DB',db):
                self.test_period()
                self.test_bounds()
                self.test_conflicting_codes()
            main.atlas.cache_clear()
            main.detail.cache_clear()
