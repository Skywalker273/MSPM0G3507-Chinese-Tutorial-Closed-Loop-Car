"""把注入到 SysConfig 生成文件里的教学注释搬出去。

生成文件的文件头写着 DO NOT EDIT；任何人真的在 CCS 里改 .syscfg 并重新生成，
注进去的中文注释都会消失，教程和实物就对不上。所以这里做两件事：

1. 把 `/* 生成代码阅读提示：... */` 这类整行注释从 ti_msp_dl_config.c 里删掉，
   让生成文件恢复到 SysConfig 原样（可逐字节和 SDK 快照对照）。
2. 把这些提示连同它下面那一行真实语句，写进同目录的
   `ti_msp_dl_config.阅读对照.md`，行号指向删除后的新文件。

幂等：没有注进去的注释时什么也不做，不会重复生成或重复删除。
"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PROJECTS = ROOT / '手敲工程'
NOTE = re.compile(r'^\s*/\*\s*生成代码阅读提示[：:]\s*(.*?)\s*\*/\s*$')
TARGETS = ('ti_msp_dl_config.c', 'ti_msp_dl_config.h')

HEADER = """# {name} 阅读对照

`{name}` 由 SysConfig 生成，文件头写着 **DO NOT EDIT**。下面这些提示原本整行注释在生成文件里，
任何一次改 `.syscfg` 并重新生成都会把它们冲掉，所以搬到这里单独保存。

读法：左列是新文件里的真实行号，中列是那一行生成语句，右列是阅读要点。
重新生成后语句可能换位，以新的 `{name}` 为准，本文件只当导读书用。

| 行 | 生成语句 | 阅读要点 |
|---|---|---|"""


def extract(path):
    text = path.read_text(encoding='utf8')
    lines = text.split('\n')
    kept, rows, pending = [], [], None
    for line in lines:
        m = NOTE.match(line)
        if m:
            pending = m.group(1)
            continue
        kept.append(line)
        if pending and line.strip() and not line.strip().startswith(('/*', '*', '//')):
            rows.append((len(kept), line.strip(), pending))
            pending = None
        elif pending and line.strip():
            # 注释紧跟注释时保留提示，等真正的语句行
            rows.append((len(kept), line.strip(), pending))
            pending = None
    if pending:
        rows.append((len(kept), '（文件末尾）', pending))
    return kept, rows, (len(lines) != len(kept))


def escape(cell):
    return cell.replace('|', '\\|')


def main():
    touched = 0
    total = 0
    for project in sorted(p for p in PROJECTS.iterdir() if p.is_dir()):
        for name in TARGETS:
            path = project / name
            if not path.is_file():
                continue
            kept, rows, changed = extract(path)
            if not changed:
                continue
            path.write_text('\n'.join(kept), encoding='utf8')
            body = [HEADER.format(name=name)]
            for line, code, note in rows:
                body.append('| %d | `%s` | %s |' % (line, escape(code), escape(note)))
            body.append('')
            (project / (name.rsplit('.', 1)[0] + '.阅读对照.md')).write_text('\n'.join(body), encoding='utf8')
            touched += 1
            total += len(rows)
    print('moved %d notes out of %d generated files' % (total, touched))


if __name__ == '__main__':
    main()
