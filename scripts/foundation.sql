-- Extension of the atlas. Rebuilt only in a staging database.
DROP VIEW IF EXISTS place_changes;
DROP TABLE IF EXISTS scene_instance;
DROP TABLE IF EXISTS scene;
DROP TABLE IF EXISTS asset_link;
DROP TABLE IF EXISTS asset;
DROP TABLE IF EXISTS claim_source;
DROP TABLE IF EXISTS claim;
DROP TABLE IF EXISTS subject;
DROP TABLE IF EXISTS place_story;
DROP TABLE IF EXISTS place_profile;
DROP TABLE IF EXISTS place_relation;
DROP TABLE IF EXISTS place_name;
DROP TABLE IF EXISTS place;
DROP TABLE IF EXISTS atlas_release;

CREATE TABLE place (
    id TEXT PRIMARY KEY NOT NULL,
    label TEXT NOT NULL,
    kind TEXT NOT NULL,
    lon REAL CHECK (lon BETWEEN -180 AND 180),
    lat REAL CHECK (lat BETWEEN -90 AND 90),
    accuracy TEXT NOT NULL,
    region_id TEXT UNIQUE REFERENCES region,
    CHECK ((lon IS NULL) = (lat IS NULL))
);
-- An undated alias is a search term, never a historical name assertion.
CREATE TABLE place_name (
    place_id TEXT REFERENCES place NOT NULL, name TEXT NOT NULL,
    start_year INTEGER, end_year INTEGER, source_id TEXT REFERENCES source,
    CHECK ((start_year IS NULL AND end_year IS NULL) OR
           (start_year IS NOT NULL AND end_year IS NOT NULL AND
            start_year<>0 AND end_year<>0 AND start_year<=end_year AND source_id IS NOT NULL)),
    PRIMARY KEY (place_id,name)
);
CREATE INDEX names_by_alias ON place_name(name COLLATE NOCASE);
CREATE TABLE place_relation (
    place_id TEXT NOT NULL REFERENCES place, other_id TEXT NOT NULL REFERENCES place,
    kind TEXT NOT NULL CHECK(kind IN ('focus','nearby','part','reference')),
    source_id TEXT NOT NULL REFERENCES source,
    start_year INTEGER, end_year INTEGER,
    CHECK(place_id<>other_id AND ((start_year IS NULL AND end_year IS NULL) OR
          (start_year IS NOT NULL AND end_year IS NOT NULL AND start_year<>0 AND end_year<>0 AND start_year<=end_year))),
    PRIMARY KEY(place_id,other_id,kind,source_id)
);
-- Sampling context only. Territory rows are independently resolved using crosswalk.
CREATE TABLE place_profile (
    place_id TEXT NOT NULL REFERENCES place, polity_id TEXT NOT NULL REFERENCES polity,
    start_year INTEGER NOT NULL CHECK(start_year<>0), end_year INTEGER NOT NULL CHECK(end_year<>0),
    source_id TEXT NOT NULL REFERENCES source, CHECK(start_year<=end_year),
    PRIMARY KEY(place_id,polity_id,start_year)
);
CREATE TABLE place_story (
    place_id TEXT NOT NULL REFERENCES place, story_id TEXT NOT NULL REFERENCES story,
    scope TEXT NOT NULL CHECK(scope IN ('local','nearby','context')),
    PRIMARY KEY(place_id,story_id)
);
CREATE TABLE subject (
    id TEXT PRIMARY KEY NOT NULL, topic TEXT NOT NULL
      CHECK(topic IN ('衣着','居住','饮食','出行','军事','先进器物','城市','人物')),
    title TEXT NOT NULL
);
CREATE TABLE claim (
    id TEXT PRIMARY KEY NOT NULL, subject_id TEXT NOT NULL REFERENCES subject,
    anchor_id TEXT NOT NULL REFERENCES place, place_id TEXT NOT NULL REFERENCES place,
    scope TEXT NOT NULL CHECK(scope IN ('local','nearby','context')),
    place_role TEXT NOT NULL, audience TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('event','period','approx','unknown')),
    start_year INTEGER, end_year INTEGER, date_label TEXT NOT NULL,
    evidence_kind TEXT NOT NULL, detail TEXT NOT NULL, limitation TEXT NOT NULL,
    conflict_group TEXT, review TEXT NOT NULL CHECK(review IN ('indexed','reviewed','withdrawn')),
    CHECK ((kind='unknown' AND start_year IS NULL AND end_year IS NULL) OR
      (kind<>'unknown' AND start_year IS NOT NULL AND end_year IS NOT NULL AND
       start_year BETWEEN -3400 AND 2024 AND end_year BETWEEN -3400 AND 2024 AND
       start_year<>0 AND end_year<>0 AND start_year<=end_year AND (kind<>'event' OR start_year=end_year)))
);
CREATE INDEX claim_by_anchor ON claim(anchor_id, start_year, end_year);
CREATE INDEX claim_by_place ON claim(place_id, start_year, end_year);
CREATE TABLE claim_source (
    claim_id TEXT NOT NULL REFERENCES claim, source_id TEXT NOT NULL REFERENCES source,
    locator TEXT NOT NULL CHECK(length(locator)>0),
    position TEXT NOT NULL CHECK(position IN ('support','counter','dating')),
    PRIMARY KEY(claim_id,source_id,locator)
);
CREATE TABLE asset (
    id TEXT PRIMARY KEY NOT NULL, source_id TEXT NOT NULL REFERENCES source,
    kind TEXT NOT NULL, path TEXT UNIQUE NOT NULL, original_url TEXT NOT NULL,
    sha256 TEXT NOT NULL CHECK(length(sha256)=64), credit TEXT NOT NULL,
    license TEXT NOT NULL, rights_url TEXT NOT NULL, alt TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('public','restricted')),
    derived_from TEXT REFERENCES asset
);
CREATE TABLE asset_link (
    asset_id TEXT NOT NULL REFERENCES asset, claim_id TEXT NOT NULL REFERENCES claim,
    region_xywh TEXT, PRIMARY KEY(asset_id,claim_id)
);
CREATE TABLE scene (
    id TEXT PRIMARY KEY NOT NULL, place_id TEXT NOT NULL REFERENCES place,
    start_year INTEGER NOT NULL CHECK(start_year<>0), end_year INTEGER NOT NULL CHECK(end_year<>0),
    version TEXT NOT NULL, coordinate_basis TEXT NOT NULL, CHECK(start_year<=end_year)
);
CREATE TABLE scene_instance (
    scene_id TEXT NOT NULL REFERENCES scene, node TEXT NOT NULL,
    claim_id TEXT NOT NULL REFERENCES claim, asset_id TEXT NOT NULL REFERENCES asset,
    basis TEXT NOT NULL CHECK(basis IN ('measured','inferred','illustrative')),
    transform_json TEXT NOT NULL CHECK(json_valid(transform_json)),
    PRIMARY KEY(scene_id,node,claim_id)
);
CREATE TABLE atlas_release (
    version TEXT PRIMARY KEY NOT NULL, manifest_json TEXT NOT NULL CHECK(json_valid(manifest_json))
);
-- Only explicit events may drive a jump. An approximate date is not a transition.
CREATE VIEW place_changes AS
SELECT c.anchor_id AS place_id, c.start_year AS year, 'claim' AS origin, c.id, s.title, c.scope
FROM claim c JOIN subject s ON s.id=c.subject_id
WHERE c.kind='event' AND c.scope<>'context' AND c.review<>'withdrawn' AND c.conflict_group IS NULL
UNION ALL
SELECT p.place_id, s.start_year, 'story', s.id, s.title, p.scope
FROM place_story p JOIN story s ON s.id=p.story_id
WHERE s.kind='year' AND s.start_year=s.end_year AND p.scope<>'context';
