-- Meanwhile 5be9de4 | 用 sqlite3 -readonly 执行，命令见 roadmap.md。
-- 只有 SELECT。两个版本都能使用，勿依赖研究库独有的地名或人口表。

-- 当前 /year 的地区卡按切片匹配，专题还会返回该切片编入的前后文。
WITH years(y) AS (VALUES (1020), (1021), (1022), (1023), (1024))
SELECT y,
       (SELECT count(*) FROM territory
        WHERE layer = 'base' AND y BETWEEN start_year AND end_year) AS shapes,
       (SELECT count(*) FROM region WHERE slice = y) AS cards,
       (SELECT count(*) FROM story
        WHERE slice = y OR y BETWEEN start_year AND end_year) AS story_results,
       (SELECT count(*) FROM story WHERE kind = 'year' AND start_year = y) AS dated_events
FROM years;

-- 时间字段是否存在与空间范围是两个独立问题。接口排除空值。
SELECT precision, count(*) AS rows_in_view, count(value_from) AS non_null_rows,
       sum(value_from = 'P') AS coded_present
FROM valid_evidence
WHERE 1021 BETWEEN context_start AND context_end
GROUP BY precision;

SELECT polity_id, precision, count(value_from) AS api_rows,
       sum(value_from = 'P' AND coalesce(disputed, 0) = 0 AND coalesce(uncertain, 0) = 0) AS unflagged_p
FROM valid_evidence
WHERE 1021 BETWEEN context_start AND context_end
  AND polity_id IN ('tn_fatimid_cal', 'cn_northern_song_dyn')
GROUP BY polity_id, precision;

-- 切换底图行与切换社会样本的边界各自独立。
SELECT t.id, t.name, t.start_year, t.end_year, p.id AS sample,
       p.start_year AS sample_start, p.end_year AS sample_end
FROM territory t
LEFT JOIN crosswalk c ON c.territory_id = t.id
LEFT JOIN polity p ON p.id = c.polity_id
WHERE t.id IN (3882, 4212, 4291, 4087, 4093)
ORDER BY t.name, t.start_year;

-- 两条冲突记录均须可追溯。
SELECT sheet, row_number, variable, value_from, assessment, disputed, precision
FROM valid_evidence
WHERE polity_id = 'cn_northern_song_dyn' AND 1021 BETWEEN context_start AND context_end
  AND variable = 'sling_siege_engine' AND disputed = 1
ORDER BY sheet, row_number;

-- 同一导览中的事件可能在不同地点、不同年份。
SELECT id, slice, kind, start_year, end_year, place, title
FROM story WHERE id IN ('wang', 'hakim', 'office', 'issue', 'notes', 'penny')
ORDER BY start_year, id;
