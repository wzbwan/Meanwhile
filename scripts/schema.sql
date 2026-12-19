PRAGMA foreign_keys=ON;
CREATE TABLE source(id TEXT PRIMARY KEY,title TEXT,url TEXT,terms TEXT);
CREATE TABLE polity(id TEXT PRIMARY KEY, name TEXT, region TEXT, sample_area TEXT, start_year INT, end_year INT, source_id TEXT DEFAULT 'polaris' REFERENCES source);
CREATE TABLE territory(id INT PRIMARY KEY,name TEXT,name_zh TEXT,start_year INT,end_year INT,layer TEXT,source_type TEXT,area_km2 REAL,wikidata TEXT,seshat_raw TEXT,components TEXT,member_of TEXT,geometry TEXT,source_id TEXT DEFAULT 'clio' REFERENCES source);
CREATE TABLE crosswalk(territory_id INT REFERENCES territory,polity_id TEXT REFERENCES polity,PRIMARY KEY(territory_id,polity_id));
CREATE TABLE observation(sheet TEXT,row_number INT,polity_id TEXT REFERENCES polity,variable TEXT,value_from,value_to,start_year INT,end_year INT,disputed INT,uncertain INT,source_id TEXT DEFAULT 'polaris' REFERENCES source,PRIMARY KEY(sheet,row_number));
CREATE TABLE technology(variable TEXT PRIMARY KEY,domain TEXT,label TEXT);
CREATE VIEW technology_evidence AS
 SELECT o.*,t.domain,t.label,p.name,p.region,
 CASE WHEN o.start_year IS NULL AND o.end_year IS NULL THEN 'polity_context'
 WHEN o.start_year IS NULL OR o.end_year IS NULL THEN 'partial' ELSE 'dated' END AS precision,
 max(p.start_year,coalesce(o.start_year,p.start_year)) AS context_start,
 min(p.end_year,coalesce(o.end_year,p.end_year)) AS context_end,
 CASE value_from WHEN 'P' THEN '有记录' WHEN 'IP' THEN '推断存在' WHEN 'A' THEN '编码为无'
 WHEN 'IA' THEN '推断不存在' WHEN 'SU' THEN '疑似未知' WHEN 'U' THEN '未知' ELSE '待查原值' END AS assessment
 FROM observation o JOIN technology t USING(variable) JOIN polity p ON p.id=o.polity_id;
CREATE TABLE person(id INT PRIMARY KEY,qid TEXT,name TEXT,name_zh TEXT,occupation TEXT,start_year INT,end_year INT,birth_place TEXT,birth_lon REAL,birth_lat REAL,death_place TEXT,death_lon REAL,death_lat REAL,refinement TEXT REFERENCES source,source_id TEXT DEFAULT 'pantheon' REFERENCES source);
CREATE TABLE event(id TEXT PRIMARY KEY,category TEXT,label TEXT,start_year INT,end_year INT,place TEXT,lon REAL,lat REAL,time_basis TEXT,position_basis TEXT,extra TEXT,source_id TEXT REFERENCES source);
CREATE TABLE city(id TEXT PRIMARY KEY,name TEXT,alias TEXT,country_hint TEXT,lon REAL,lat REAL,certainty INT,source_id TEXT REFERENCES source);
CREATE TABLE population(city_id TEXT REFERENCES city,year INT,estimate INT,PRIMARY KEY(city_id,year));
CREATE TABLE gazetteer(id TEXT PRIMARY KEY,name TEXT,types TEXT,lon REAL,lat REAL,precision TEXT,period_keys TEXT,authors TEXT,source_id TEXT DEFAULT 'pleiades' REFERENCES source);
CREATE TABLE region(id TEXT PRIMARY KEY,name TEXT,place TEXT,lon REAL,lat REAL,territory_id INT REFERENCES territory,polity_id TEXT REFERENCES polity,context TEXT,evidence TEXT,slice INT DEFAULT 1021);
CREATE TABLE story(id TEXT PRIMARY KEY,slice INT,kind TEXT,start_year INT,end_year INT,place TEXT,lon REAL,lat REAL,topic TEXT,title TEXT,detail TEXT);
CREATE TABLE story_source(story_id TEXT REFERENCES story,source_id TEXT REFERENCES source,PRIMARY KEY(story_id,source_id));
CREATE TABLE region_source(region_id TEXT REFERENCES region,source_id TEXT REFERENCES source,PRIMARY KEY(region_id,source_id));
CREATE TABLE review(dataset TEXT,record TEXT,reason TEXT);
CREATE INDEX evidence_by_polity ON observation(polity_id,variable);
CREATE INDEX event_time ON event(start_year,lon,lat);
CREATE INDEX territory_time ON territory(start_year,end_year);
CREATE INDEX person_time ON person(start_year,end_year);
CREATE INDEX city_year ON population(year);
CREATE VIEW valid_evidence AS SELECT * FROM technology_evidence WHERE context_start<=context_end AND precision!='partial';
CREATE UNIQUE INDEX person_qid ON person(qid);
CREATE TABLE date_claim(qid TEXT REFERENCES person(qid),field TEXT,year INT,precision TEXT,selected INT,source_id TEXT REFERENCES source,PRIMARY KEY(qid,field,source_id));
CREATE TABLE region_person(region_id TEXT REFERENCES region,qid TEXT REFERENCES person(qid),PRIMARY KEY(region_id,qid));
CREATE TABLE story_person(story_id TEXT REFERENCES story,qid TEXT REFERENCES person(qid),PRIMARY KEY(story_id,qid));
CREATE TABLE region_story(region_id TEXT REFERENCES region,story_id TEXT REFERENCES story,PRIMARY KEY(region_id,story_id));
