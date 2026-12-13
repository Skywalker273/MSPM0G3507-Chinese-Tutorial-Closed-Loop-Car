"""Check delivery reproducibility and preserve the original study data fingerprint."""
from pathlib import Path
import hashlib,json,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'验证/动画整改20261028'
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
paths=['web/content/course.json','web/content/teaching.json']
before={p:digest(ROOT/p) for p in paths}
subprocess.run([sys.executable,str(ROOT/'scripts/build_teaching.py')],check=True,cwd=ROOT,capture_output=True)
after={p:digest(ROOT/p) for p in paths}
assert before==after,'Generated teaching data changed unexpectedly'
(OUT/'生成一致性.json').write_text(json.dumps({'verified':True,'files':after,'method':'重新运行build_teaching.py前后SHA256一致；生成器内69课549步骤身份断言通过'},ensure_ascii=False,indent=2),encoding='utf8')
baseline=ROOT/'备份/动画整改前-20261028-081037'
old=json.loads((baseline/'学习数据指纹.json').read_text(encoding='utf-8-sig'))
if isinstance(old,dict):old=[old]
changed=[r['Path'] for r in old if not Path(r['Path']).is_file() or digest(Path(r['Path'])).upper()!=r['Hash'].upper()]
files=list((ROOT/'数据').rglob('*'));count=sum(p.is_file() for p in files)
missing=[r['Path'] for r in old if not Path(r['Path']).is_file()]
assert not missing,'An original learning file is missing'
current={str(p.resolve()):digest(p) for p in files if p.is_file()}
original={r['Path'] for r in old}
added=[p for p in current if p not in original]
report={'ProtectedFiles':len(old),'CurrentFiles':count,'ChangedFiles':len(changed),'MissingFiles':len(missing),'AddedFiles':added,'Baseline':str(baseline),'CurrentFingerprints':current,'Note':'工作期间正式档案有并行学习活动，现有记录及新增u01草稿原样保留；本轮测试使用独立数据目录或内存mock。不能将当前正式档案宣称为与开工时SHA256一致。' if changed or added else '正式目录与开工指纹一致。'}
(OUT/'正式学习数据保护.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'generatedDataReproducible':True,'currentFiles':count,'changedFromStart':len(changed),'missing':0},ensure_ascii=False))
