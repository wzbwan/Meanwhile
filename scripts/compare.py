"""Read an exported year. Never collapse incompatible codes into a score."""
import json,sys
from pathlib import Path
from snapshot import D, caption
def generate(year):
    folder=D/'slices'/str(year)
    data=json.loads((folder/'snapshot.json').read_text())
    fields=['irrigation_system','food_storage_site','road','bridge','canal','written_record','calendar','scientific_literature','indigenous_coin','paper_currency','courier','crossbow']
    evidence=data['technology_evidence']
    legend={'P':'有','IP':'推有','A':'无','IA':'推无','U':'未知','SU':'疑未知','A~P':'无→有','P~A':'有→无'}
    labels={r['variable']:r['label'] for r in evidence}
    labels.update({k:k for k in fields if k not in labels})
    out=[f'# {caption(year)} · 十二项技术与制度的同期比较','',
    '「有」「无」沿用 Seshat 对样本的判断。「推有」「推无」属于推断。疑未知对应 SU。缺少可用记录以 — 表示。星号表示有争议，问号表示不确定。斜线分隔同一指标的不同记录。','',
    '无年份的单元格只描述该社会样本覆盖的时期。有独立断代时在编码后注明年代。表格不推断首创时间、普及率或文明排名。','',
    '[Seshat Polaris 2026](https://seshatdatabank.info/data) · [编码释义](https://www.seshat-db.com/core/all_datatypes/) · [逐条查看原表行号](snapshot.json) · [署名与使用说明](../../../README.md)','']
    if year==1021:
        out+=['北宋的纸币编码覆盖整个北宋时期。民间交子、官方接管、官交子发行的年代见[中文导览](../../导览.md)。军用抛石器械在原表 Warfare 第4291与4292行分别编码为有和无，两行都标有争议。','']
    names={r['polity_id']:r['name'] for r in data['regions'] if r['polity_id']}
    for cols in (fields[:6],fields[6:]):
        out+=['## '+'、'.join(labels[c] for c in cols),'','| 社会样本 | 时段 | '+' | '.join(labels[c] for c in cols)+' |','|---|---|'+'---|'*len(cols)]
        for p in sorted(data['polities'],key=lambda p:(p['id'] not in names,p['region'],p['name'])):
            cells=[]
            for key in cols:
                terms=[]
                for r in evidence:
                    if p['id']!=r['polity_id'] or r['variable']!=key or not r['value_from']: continue
                    s=legend.get(r['value_from'],r['value_from'])
                    if r['disputed']: s+='＊'
                    if r['uncertain']: s+='？'
                    if r['precision']=='dated': s+=f"（{r['start_year']} 至 {r['end_year']}）"
                    terms.append(s)
                cells.append(' / '.join(dict.fromkeys(terms)) or '—')
            name=(names[p['id']]+' · ' if p['id'] in names else '')+p['name']
            out.append(f"| {name} | {p['start_year']} 至 {p['end_year']} | "+' | '.join(cells)+' |')
        out+=['']
    (folder/'技术对照.md').write_text('\n'.join(out)+'\n')

if __name__=="__main__":
    generate(int(sys.argv[1]) if len(sys.argv)>1 else 1021)
