# 同时代 · Meanwhile

转动地球，看看同一年里世界各地发生了什么。

[第一阶段交付与数据说明](docs/places.md) · [实施计划](docs/roadmap.md) · [图鉴采集表](docs/pilot.md) · [双屏对照交互草图](docs/compare-study.html)（下载后用浏览器打开，独立于当前应用）

![公元1021年的北宋、同时期的亚洲与世界地图](docs/preview.png)

首次打开定位到公元 1021 年的北宋。点击地球上的金色标记，或使用「下一处」，可以保持年份不变，在 20 个精选地区之间切换。青色方点对应历史事件和中文专题。点击「同期对比」可以查看两个社会样本的技术记录和证据状态。

## v0.3 地方档案

进入「地方档案」，选择开封或开罗。拖动 1000–1150 年的时间轴，查看当年记录、周边材料和时期参照。也可直接选择衣着、居住、饮食、出行、军事或先进器物，跨年代阅读该主题。点击「在地球查看」后，换年仍保留地点。20 个固定地点都可定位，其中两地有首批专题资料。

![开罗档案中不同来源和年代的衣着资料](docs/places.png)

收录 30 条六主题初编材料、5 条城市沿革及 8 张开放馆藏照片。图像与署名见[素材清单](sources/atlas/assets.json)，逐条时空适用范围与出处见[采集原表](sources/atlas/claims.psv)。[覆盖报告](data/foundation.json)逐地区列出本地、周边、时代参照与图像数量。

## 快速启动

本地验证环境为 Node.js 22.20、npm 10、Python 3.12。需要约 200 MB 可用空间解压运行库，另需容纳依赖与构建文件。首次安装依赖需要联网。

```sh
git clone git@github.com:wzbwan/Meanwhile.git
cd Meanwhile
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm run dev
```

打开 [本地应用](http://127.0.0.1:3000)。开发命令会同时启动 Next.js 与 FastAPI，按 Ctrl+C 停止。浏览器通过同源 /api 访问数据，后端默认仅监听 127.0.0.1:8121。若改用 API_PORT，生产构建与启动时需使用相同端口。前端端口可以用 PORT 配置。

- **转动与缩放**　拖动地球或使用方向键，滚轮、双指或加减按钮可缩放。图层按钮可开关历史疆域、地名、事件和经纬网。
- **穿越时间**　点击左上角年份输入前3400年至2024年间的任一年，负数表示公元前。拖动底部时间轴松开后加载，重点年份附近会吸附。刻度按重点年份分段，长度与实际年数不成比例。播放在 13 个重点切片之间循环。
- **查找资料**　按 / 打开当年目录，支持中英文名称和人物检索。地区卡片含史料链接。点击书签可在当前浏览器保存年份与地点。
- **资料边界**　地图上的名称与主题标记会随缩放、遮挡而变化。空白不表示当地无人活动。历史图形采样、文献记载与现代地形的时间精度不同，早期人物生卒年常为估年。

## 工程

| 路径 | 职责 |
|---|---|
| app、components、lib | Next.js 16、React 19、TypeScript。Three.js 与 WebGL2 正射投影、疆域纹理、标签与拾取，无 WebGL2 环境使用低分辨率 Canvas |
| api/main.py | FastAPI 只读服务，按年份读取 SQLite。接口见 [本地 OpenAPI 文档](http://127.0.0.1:8121/docs) |
| scripts | 数据构建、压缩、导出、核验和服务启动。地点扩展见 [foundation.sql](scripts/foundation.sql) |
| data/atlas.sqlite.xz | 公开版运行库。首次启动解压为 atlas.sqlite。若本机已有 meanwhile.sqlite，优先读取完整研究库 |
| sources | 编辑资料、出处及许可说明。外部原始批量文件保留在本机 |
| tests | 历史边界、同期人物、时间精度、冲突证据和独立运行库检查 |

```sh
npm test
npm run typecheck
npm run build
npm start
```

生产预览与开发服务默认共用端口，请先停止开发服务。页面本身不依赖第三方地图服务、API 密钥或云端账号。外部原文和文献链接需要联网。

## 运行库与研究库

Git 版包含全部年份的基础疆域、同期人物、事件、技术样本及编辑内容。城市人口估计和古地名表只保留在本地完整研究库，原始下载包与派生切片未纳入 Git。运行 `python3 scripts/snapshot.py` 可从当前版本的数据库生成全部切片，并激活[中文导览](data/导览.md)中的本地文件链接。公开版导出的人口栏目为空。仓库所附统计为完整研究库的原始核验结果。

[NASA Earth Observatory · Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/) 提供 [2004 年 8 月地形与海底地貌纹理](public/images/earth.jpg)，仅作现代地理参考。原始影像由 NASA 团队制作，应用另行着色并叠加历史数据。北宋卡片使用[生成式插画与提示词](docs/illustration.md)，王安石的补充生平见[苏州市地方志编纂委员会办公室](https://dfzb.suzhou.gov.cn/dfzb/szdq/202512/9ef47e38b15f4f64856ef0a58e01e0bc.shtml)。

## 原有全球数据集 v0.1

原有导览采用全球基础数据加重点年份编辑的方式。13 个切片各有中文条目，共 45 条。1021 年另有 20 个地区的中文资料。批量条目保留大量英文原名。地点档案独立存储，新增记录与旧版导览分开统计。

## 覆盖与证据

| 内容 | 入库范围 | 使用时要注意 |
|---|---:|---|
| 历史疆域 | 13,246 个时段图形，前3400年至2024年 | 11,504 个基础记录、1,365 个组合记录、377 条关系。基础层有 1,551 个不同名称，名称不等同于独立国家 |
| 社会与政权样本 | 626 个，57,465 条观察 | Polaris 的 General、Social complexity、Warfare、Luxury goods、Religion 五张表。未导入结构不同的危机后果表 |
| 技术与制度 | 82 项，29,564 条相关原始观察 | 29,560 条可进入时段筛选，含空值、否定、推断与未知。只有 10,288 条值为 P，仍需检查争议和时间 |
| 同期人物 | 54,874 人 | 只取 Pantheon 标为已故且生卒年齐全、跨度不超过 122 年的个人，早期含传说人物和估年 |
| 批量事件 | 13,712 条战役、6,637 条地震 | 只取有年份与坐标者。目录收录偏向近现代，一般文化、经济、发明事件尚缺少全球批量覆盖 |
| 城市人口 | 2,044 条城市来源记录、10,350 条正值估算 | 同城可出现多次，不同作者估算并存。例如公元1000年开罗在 Chandler 与 Modelski 古代系列中分别为 13.5 万和 20 万 |
| 古地名 | 34,965 个带代表点的 Pleiades 条目 | 以地中海及相关地区为主，含道路、河流、建筑等。未将最早与最晚提及年份解释为连续居住期 |
| 来源 | [76 条索引](data/sources.json) | 含数据集、研究文献、博物馆藏品与机构网页。编辑条目为中文概述，点位由编辑按地名近似定位，非实测 |

[按年份统计](data/coverage.json) · [完整性检查](data/checks.json) · [原料校验值](data/sha256.txt) · [数据结构](scripts/schema.sql)

## 如何读取一个年份

- 年份用有符号整数，前221年写作 -221，无 0 年，区间两端均包含。原始战役采用天文年号，非正数统一减一。Cliopatria 与 Polaris 的个别区间以 0 为端点，在区间内收至前1年或公元1年，详见 review。其他批量库保留原始年份，不进行统一的日历换算。
- 所有 GeoJSON 使用经度、纬度顺序和 WGS84。territories.geojson 用于基础展示。overlays.geojson 保留关系与组合体，按源类型 RELATION、非空 Components 或括号名称分离。基础层仍可能相交，不能简单求和。地图采样间隔不一，早期空白只说明缺资料，政权名可能是后世统称。1021 年基础层全部附中文参考译名，部分音译待复核。
- points.geojson 的 record_type 区分 region、story、catalogue、population。人口点只收前后十年内有估算的原年份，按 year 和 same_year 展示。专题要读取 kind 和 display，year 为单年，period 为持续期，approx 为约期或断代范围，context 为仅供指定切片参考的背景。目录里 start_year 有时只表示首次记载或战役开始年。不同数据集可能描述同一事件，禁止将条数相加当作历史事件总量。
- snapshot.json 中 people 只表示年级别的生卒重叠，出生地不能当作当年位置。历史人物名号可能来自其后来的身份。people_qids 是编辑关联，不能证明当年在位、相遇或身处当地。date_claim 保存若干异说。郑和卒年默认采用南京市档案馆的 1433 年，另留南京市地方志工作办公室的 1435 年。筛选只用默认年份。
- snapshot.json 的 polities 为研究样本，和地图实体不完全对应。crosswalk 仅按原始 SeshatID 加时间交集建立，查询时还要同时过滤两侧年份。1021 年 138 条基础记录中 42 条可直接对应样本。区域卡另有人工关联，例如英格兰只关联盎格鲁撒克逊英格兰样本，不把它的指标扩大到北海帝国全境。
- 技术用 valid_evidence 视图。polity_context 表示整个样本期的编码，dated 表示原表有起止年，仍不能推定发明或普及时间。1021 年 2,178 条入选编码里只有 13 条自带起止年。disputed、uncertain 与原始 value_from 均保留。军事材料只描述军事用途。没有记录时不填“无”。[Seshat 编码释义](https://www.seshat-db.com/core/all_datatypes/)。
- review 是出处和转换审计表。3,123 个地图编号关联因缺失或时间不合未能匹配，21 条观察的年代在样本期之外。人物库剔除 1,133 条缺年份和 650 条年序、零年或跨度异常的记录。保留原始文件以便回查。机器检查只验证结构与选定事实，未逐条核实历史真伪、地名、几何拓扑或争议边界。

## 离线使用

在项目根目录执行。查询、导出、校验使用 Python 标准库。只有从头建库需要 openpyxl。重新建库和批量导出会替换生成品，编辑内容请改 sources 下的输入文件。

```sh
python3 scripts/snapshot.py 1021
python3 scripts/snapshot.py -221
python3 scripts/compare.py 1021
python3 scripts/check.py
```

不带年份运行 snapshot.py 会重建 13 个切片及其技术对照、覆盖统计和导览。允许导出前3400年至2024年间任意非零整数年份。未专门编辑的年份可能只有批量内容。从原始数据完整重建还要求备齐 data/sha256.txt 中列出的本地原始文件。仅运行应用时跳过以下步骤。

```sh
.venv/bin/python scripts/build.py
python3 scripts/snapshot.py
python3 scripts/compare.py 1021
python3 scripts/check.py
python3 scripts/portable.py pack
```

查询示例可直接用 sqlite3 运行。

```sql
-- 切换地区并锁定时间，取同一时期的记录和出处
SELECT name, label, assessment, precision, disputed, uncertain, sheet, row_number
FROM valid_evidence
WHERE 1021 BETWEEN context_start AND context_end
  AND polity_id IN ('cn_northern_song_dyn','tr_byzantine_emp_2','tn_fatimid_cal')
  AND variable IN ('irrigation_system','paper_currency','calendar','sling_siege_engine');

-- 关联专题和参考资料
SELECT story.title, story.kind, story.start_year, source.url
FROM story JOIN story_source ON story.id=story_id JOIN source ON source.id=source_id
WHERE story.slice=1021;

-- 人物异说和所选版本
SELECT name_zh, field, year, precision, selected, source.url
FROM date_claim JOIN person USING(qid) JOIN source ON source.id=date_claim.source_id
WHERE qid='Q7333';
```

## 数据来源与署名

运行库内 Seshat Polaris、Pantheon 的整理与关联数据沿用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，其余来源保留各自声明。原始快照于 2026-12-19 UTC 整理，Cliopatria 压缩包及同目录 LICENSE.md 和 README.md 为项目已有文件。数据加工包括筛选、字段规范、索引、关联、中文标注与切片拆分。以下按来源保留许可信息，整库未统一授权。公开分发或商业使用前应逐项复核，尤其是人口系列和不同来源混合后的文件。

- [Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria) · Seshat Global History Databank，[论文](https://doi.org/10.1038/s41597-025-04516-9)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。保留原几何，拆分图层，附中文译名。
- [Polaris 2026](https://seshatdatabank.info/data) · [公开工作簿](https://github.com/Seshat-Global-History-Databank/build_polaris_dataset/blob/main/Polaris2026.xlsx) · [数据条款](https://seshat-db.com/terms/current/)。This research used data from the Seshat Databank (https://seshat-db.com) under the Creative Commons Attribution–ShareAlike 4.0 International License (CC BY-SA 4.0): https://creativecommons.org/licenses/by-sa/4.0/. 本项目相应派生表与技术对照沿用该许可。
- [Pantheon 2.0](https://pantheon.world/data/datasets) · [2025 人物文件](https://storage.googleapis.com/pantheon-public-data/person_2025_update.csv.bz2)。Pantheon by Datawheel，[许可说明](https://pantheon.world/data/permissions)，派生数据按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。保留人物 ID、Wikidata QID 和来源，部分生卒年采用额外资料，见 date_claim。
- [Tristan Hotham · Every battle in history](https://github.com/Tristan-Hotham/every-battle) 的 [battles.csv](https://raw.githubusercontent.com/Tristan-Hotham/every-battle/main/data/battles.csv)，基于 Wikidata，整理版 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。按原始 QID 查询，保留年代与坐标来源类别。
- [NOAA NCEI/WDS Global Significant Earthquake Database](https://doi.org/10.7289/V5TD9V7K) · [接口](https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/earthquakes?page=1) 第 1 至 34 页，原始 6,700 条。eq- 后为目录 ID。历史地震时间、震中和震级可能为估算。
- [Pleiades](https://pleiades.stoa.org/downloads) · [地名快照](https://atlantides.org/downloads/pleiades/dumps/pleiades-places-latest.csv.gz)，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。逐条作者见 gazetteer.authors，原条目地址为 https://pleiades.stoa.org/places/ 加 id。
- [Reba、Reitsma 与 Seto，2016](https://doi.org/10.1038/sdata.2016.34) · [Chandler v3](https://doi.org/10.6084/m9.figshare.2059494.v3)、[Modelski 古代 v2](https://doi.org/10.6084/m9.figshare.2059497.v2)、[Modelski 现代 v3](https://doi.org/10.6084/m9.figshare.2059500.v3)。使用三个 V2.csv，Figshare 文件编号依次为 5407640、5356132、5407637。均已对照原站 MD5。certainty 为原始定位代码，人口单位为人。
- [专题文献](sources/references.json) 与 [批量资料目录](sources/catalog.json) 分开维护。focus.psv、stories.psv、claims.psv、connections.json、technology.txt 和 labels.json 是本地可编辑输入。地图编号采用该版 GeoJSON 行号，城市编号为来源系列加 CSV 行号，Polaris 观察用表名和原始行号定位。更新源版本后需重新检查关联。
