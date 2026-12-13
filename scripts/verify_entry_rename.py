"""Verify that the 56 handwrite projects changed only their entry filenames.

Usage:
    python scripts/verify_entry_rename.py --baseline "备份/入口统一命名-.../手敲工程"

The baseline is a copy of 手敲工程 taken before the rename. This script is
read-only: it never regenerates course data or builds firmware.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PROJECTS = ROOT / "手敲工程"
CONTENT = ROOT / "web" / "content"
SOURCE_SUFFIXES = {".c", ".h", ".syscfg"}
PROVENANCE = re.compile(r"原名|原始|原版|改名前|旧文件名|命名映射|TI\s*示例|官方示例|对应的官方", re.I)
ACTIVE_INSTRUCTION = re.compile(r"打开|手敲|新建|编辑|修改|保存|读取|查看|点击|双击|入口|文件路径|源文件|编译|下载|复制")


def relative(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT)).replace("\\", "/")
    except ValueError:
        return str(path).replace("\\", "/")


def project_meta(folder: Path) -> dict:
    return json.loads((folder / "project.json").read_text(encoding="utf-8"))


def source_files(folder: Path) -> dict[str, Path]:
    """Build-relative source inventory; build outputs are deliberately ignored."""
    return {
        p.relative_to(folder).as_posix(): p
        for p in folder.rglob("*")
        if p.is_file() and p.suffix.lower() in SOURCE_SUFFIXES and "build" not in p.relative_to(folder).parts
    }


def report_problem(problems: list[str], message: str) -> None:
    problems.append(message)


def comment_filename_only(original: bytes, current: bytes) -> bool:
    """Allow the stale filename to be fixed in explanatory C comments only."""
    if b"main.c" not in original or current != original.replace(b"main.c", b"empty.c"):
        return False
    old_lines = original.splitlines()
    new_lines = current.splitlines()
    for before, after in zip(old_lines, new_lines):
        if before == after:
            continue
        before_name = before.find(b"main.c")
        prefix = before[:before_name].lstrip()
        if not (prefix.startswith((b"/*", b"*", b"//")) or b"/*" in prefix or b"//" in prefix):
            return False
    return True


def assert_source_equivalence(
    baseline: Path, new: Path, projects: dict[str, str], problems: list[str], notes: list[str]
) -> tuple[int, int]:
    before = source_files(baseline)
    after = source_files(new)
    rename_map = {f"{project}/{old}": f"{project}/empty.c" for project, old in projects.items()}
    expected = {rename_map.get(name, name): path for name, path in before.items()}

    for name in sorted(expected.keys() - after.keys()):
        report_problem(problems, f"缺少源文件：手敲工程/{name}")
    for name in sorted(after.keys() - expected.keys()):
        report_problem(problems, f"出现额外源文件：手敲工程/{name}")

    for name in sorted(expected.keys() & after.keys()):
        original = expected[name].read_bytes()
        current = after[name].read_bytes()
        if current == original:
            continue
        if name in rename_map.values():
            report_problem(problems, f"入口代码内容变化：手敲工程/{name}")
        elif name.endswith(".syscfg") or Path(name).name in {"ti_msp_dl_config.c", "ti_msp_dl_config.h"}:
            report_problem(problems, f"引脚配置内容变化：手敲工程/{name}")
        elif comment_filename_only(original, current):
            notes.append(f"注释中的入口文件名已同步：手敲工程/{name}")
        else:
            report_problem(problems, f"辅助模块内容变化：手敲工程/{name}")

    return len(before), len(after)


def assert_project_manifests(baseline: Path, projects: Path, problems: list[str]) -> dict[str, str]:
    originals = {p.parent.name: p.parent for p in baseline.glob("*/project.json")}
    current = {p.parent.name: p.parent for p in projects.glob("*/project.json")}
    if len(originals) != 56:
        report_problem(problems, f"基线工程数应为 56，实际为 {len(originals)}")
    if originals.keys() != current.keys():
        report_problem(problems, f"工程集合变化：缺少 {sorted(originals.keys()-current.keys())}，新增 {sorted(current.keys()-originals.keys())}")

    mapping: dict[str, str] = {}
    for project in sorted(originals.keys() & current.keys()):
        old_meta = project_meta(originals[project])
        new_meta = project_meta(current[project])
        old_sources = old_meta.get("sources", [])
        new_sources = new_meta.get("sources", [])
        if not old_sources or not new_sources:
            report_problem(problems, f"{project}: project.json 缺少 sources")
            continue
        old_name = old_sources[0]
        mapping[project] = old_name
        if Path(old_name).name != old_name or not old_name.endswith(".c"):
            report_problem(problems, f"{project}: 基线入口不是工程根目录的 .c 文件：{old_name}")
        if (originals[project] / "empty.c").exists():
            report_problem(problems, f"{project}: 基线已存在 empty.c，改名可能覆盖原文件")
        if new_sources[0] != "empty.c":
            report_problem(problems, f"{project}: 新入口不是 empty.c：{new_sources[0]}")
        if new_sources[1:] != old_sources[1:]:
            report_problem(problems, f"{project}: 辅助源文件列表或顺序变化")
        before_without_sources = {k: v for k, v in old_meta.items() if k != "sources"}
        after_without_sources = {k: v for k, v in new_meta.items() if k != "sources"}
        if before_without_sources != after_without_sources:
            report_problem(problems, f"{project}: project.json 除入口路径外的配置变化")
        for source in new_sources:
            target = (current[project] / source).resolve()
            if not target.is_file():
                report_problem(problems, f"{project}: project.json 引用的源文件不存在：{source}")
        if (current[project] / old_name).exists():
            report_problem(problems, f"{project}: 旧入口文件仍在工程中：{old_name}")
    return mapping


def stale_path_matches(text: str, project: str, old_name: str) -> list[tuple[int, str]]:
    # Both slash styles and JSON-escaped Windows paths are covered.
    normalized = text.replace("\\\\", "/").replace("\\", "/")
    pattern = re.compile(rf"(?<![\w.]){re.escape(project)}/{re.escape(old_name)}(?![\w.])")
    return [(i, line.strip()) for i, line in enumerate(normalized.splitlines(), 1) if pattern.search(line)]


def assert_site_data(mapping: dict[str, str], problems: list[str]) -> int:
    practice_file = CONTENT / "practice.json"
    if not practice_file.is_file():
        report_problem(problems, f"缺少 {relative(practice_file)}")
        return 0
    data = json.loads(practice_file.read_text(encoding="utf-8"))
    projects = data.get("projects", {})
    for project, old_name in mapping.items():
        item = projects.get(project)
        if not item:
            report_problem(problems, f"网站练习数据缺少工程：{project}")
            continue
        files = item.get("files", [])
        entries = [f for f in files if f.get("name") == f"{project}/empty.c"]
        if len(entries) != 1:
            report_problem(problems, f"网站练习数据未唯一展示 {project}/empty.c")
        else:
            entry = entries[0]
            if entry.get("url") != f"/practice/{project}/empty.c":
                report_problem(problems, f"网站练习入口链接错误：{project}")
            if entry.get("key") != f"{project}__empty.c":
                report_problem(problems, f"网站练习入口标识错误：{project}")
            current_code = (PROJECTS / project / "empty.c").read_text(encoding="utf-8")
            if entry.get("code") != current_code:
                report_problem(problems, f"网站展示的入口代码与实际文件不一致：{project}")
        old_entry = [f for f in files if f.get("name") == f"{project}/{old_name}" or f.get("url") == f"/practice/{project}/{old_name}"]
        if old_entry:
            report_problem(problems, f"网站练习数据仍指向旧入口：{project}/{old_name}")

    scanned = 0
    for name in ("course.json", "teaching.json", "practice.json"):
        file = CONTENT / name
        if not file.is_file():
            report_problem(problems, f"缺少 {relative(file)}")
            continue
        scanned += 1
        text = file.read_text(encoding="utf-8")
        for project, old_name in mapping.items():
            for line_no, line in stale_path_matches(text, project, old_name):
                if PROVENANCE.search(line):
                    continue
                report_problem(problems, f"网站数据旧入口路径：{relative(file)}:{line_no} {project}/{old_name}")
    return scanned


def assert_active_references(mapping: dict[str, str], problems: list[str], notes: list[str]) -> int:
    targets = [ROOT / "scripts" / "handwrite_plan.py", ROOT / "scripts" / "handwrite_notes.py"]
    for project in mapping:
        targets.extend(p for p in (PROJECTS / project).glob("*.md") if p.is_file())
        targets.extend(p for p in (PROJECTS / project).glob("*.txt") if p.is_file())
        targets.extend(p for p in (PROJECTS / project).glob("*.c") if p.is_file())
        targets.extend(p for p in (PROJECTS / project).glob("*.h") if p.is_file())
    targets.extend(p for folder in (PROJECTS / "小车公共", PROJECTS / "小车公共扩展_v1") for p in folder.glob("*.c"))
    targets.extend(p for folder in (PROJECTS / "小车公共", PROJECTS / "小车公共扩展_v1") for p in folder.glob("*.h"))
    scanned = 0
    for file in sorted(set(targets)):
        if not file.is_file():
            report_problem(problems, f"缺少需核查的文件：{relative(file)}")
            continue
        scanned += 1
        text = file.read_text(encoding="utf-8", errors="replace")
        project_scope = file.parent.name if file.parent.parent == PROJECTS else None
        for project, old_name in mapping.items():
            for line_no, line in stale_path_matches(text, project, old_name):
                if file.parent == ROOT / "scripts":
                    report_problem(problems, f"生成脚本旧入口路径：{relative(file)}:{line_no} {project}/{old_name}")
                elif PROVENANCE.search(line):
                    notes.append(f"保留原名对照：{relative(file)}:{line_no}")
                else:
                    report_problem(problems, f"旧入口路径：{relative(file)}:{line_no} {project}/{old_name}")
            # In a project's own instructions, a bare old filename can also be
            # an invalid instruction. Official example names in provenance stay.
            if project == project_scope and file.suffix in {".md", ".txt"}:
                for line_no, line in enumerate(text.splitlines(), 1):
                    if re.search(rf"(?<![\w.]){re.escape(old_name)}(?![\w.])", line):
                        if PROVENANCE.search(line):
                            notes.append(f"保留原名对照：{relative(file)}:{line_no}")
                        elif ACTIVE_INSTRUCTION.search(line):
                            report_problem(problems, f"说明仍要求使用旧入口：{relative(file)}:{line_no} {old_name}")
        # Once the file was renamed, source comments cannot tell learners to
        # edit main.c unless explicitly marking a historical filename.
        if file.suffix in {".c", ".h"} and "main.c" in text:
            for line_no, line in enumerate(text.splitlines(), 1):
                if "main.c" in line and not PROVENANCE.search(line):
                    report_problem(problems, f"代码注释仍指向 main.c：{relative(file)}:{line_no}")
    return scanned


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", required=True, type=Path, help="改名前备份中的手敲工程目录")
    parser.add_argument("--report", type=Path, help="可选：将只读验收结果写入此 JSON 文件")
    args = parser.parse_args()
    baseline = args.baseline.resolve()
    if not baseline.is_dir():
        parser.error(f"基线目录不存在：{baseline}")
    problems: list[str] = []
    notes: list[str] = []
    mapping = assert_project_manifests(baseline, PROJECTS, problems)
    before_count, after_count = assert_source_equivalence(baseline, PROJECTS, mapping, problems, notes)
    site_count = assert_site_data(mapping, problems)
    reference_count = assert_active_references(mapping, problems, notes)
    problems = list(dict.fromkeys(problems))
    notes = list(dict.fromkeys(notes))
    result = {
        "pass": not problems,
        "projects": len(mapping),
        "sourceFilesBefore": before_count,
        "sourceFilesAfter": after_count,
        "siteFilesChecked": site_count,
        "referenceFilesChecked": reference_count,
        "problemCount": len(problems),
        "noteCount": len(notes),
        "problems": problems,
        "notes": notes,
    }
    console = {**result, "problems": problems[:30], "notes": notes[:10]}
    if len(problems) > 30:
        console["moreProblems"] = len(problems) - 30
    if len(notes) > 10:
        console["moreNotes"] = len(notes) - 10
    print(json.dumps(console, ensure_ascii=False, indent=2))
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
