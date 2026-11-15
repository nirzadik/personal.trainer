#!/usr/bin/env python3
"""Sync the coach knowledge between app/knowledge/*.md and the artifact HTML.

The Markdown files are the source of truth. The artifact embeds each one as a
JS template literal (e.g. `var PLAN_RULES = `...`;`). This script:

  build    write the Markdown into app/personal-trainer.html (default)
  extract  write the HTML's embedded texts back to Markdown (one-off import)
  check    exit 1 if the HTML and the Markdown differ

Usage: python3 app/tools/sync_knowledge.py [build|extract|check] [--html PATH]
"""
import argparse
import datetime
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
KNOWLEDGE = ROOT / "knowledge"
HTML = ROOT / "personal-trainer.html"

# JS variable -> Markdown file
FILES = {
    "CHAT_RULES": "chat.md",
    "REVIEW_RULES": "review.md",
    "ONBOARDING_RULES": "onboarding.md",
    "PLAN_RULES": "plan.md",
    "COMMENT_RULES": "comment.md",
}
VERSION_RE = re.compile(r'var KNOWLEDGE_VERSION = "[^"]*";')


def literal_span(html: str, var: str):
    """(start, end) of the template literal body for `var NAME = `...`;`."""
    head = f"var {var} = `"
    start = html.find(head)
    if start < 0:
        raise SystemExit(f"{var} not found in HTML")
    i = start + len(head)
    j = i
    while True:
        j = html.index("`", j)
        if html[j - 1] != "\\" or html[j - 2] == "\\":
            break
        j += 1
    return i, j


def decode(body: str) -> str:
    def rep(m):
        s = m.group(0)
        if s.startswith("\\u"):
            return chr(int(s[2:], 16))
        if s.startswith("\\x"):
            return chr(int(s[2:], 16))
        return s[1]

    return re.sub(r"\\u[0-9a-fA-F]{4}|\\x[0-9a-fA-F]{2}|\\.", rep, body)


def encode(text: str) -> str:
    return text.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")


def read_md(name: str) -> str:
    return (KNOWLEDGE / name).read_text(encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", nargs="?", default="build", choices=["build", "extract", "check"])
    ap.add_argument("--html", type=pathlib.Path, default=HTML)
    a = ap.parse_args()
    html = a.html.read_text(encoding="utf-8")

    if a.cmd == "extract":
        KNOWLEDGE.mkdir(exist_ok=True)
        for var, name in FILES.items():
            i, j = literal_span(html, var)
            (KNOWLEDGE / name).write_text(decode(html[i:j]), encoding="utf-8")
            print(f"extracted {var} -> knowledge/{name}")
        return

    diffs = []
    for var, name in FILES.items():
        i, j = literal_span(html, var)
        if decode(html[i:j]) != read_md(name):
            diffs.append(var)
    if a.cmd == "check":
        print("in sync" if not diffs else f"out of sync: {', '.join(diffs)}")
        sys.exit(1 if diffs else 0)

    for var, name in FILES.items():
        i, j = literal_span(html, var)
        html = html[:i] + encode(read_md(name)) + html[j:]
    if diffs:
        today = datetime.date.today().isoformat()
        html = VERSION_RE.sub(f'var KNOWLEDGE_VERSION = "{today}";', html, count=1)
    a.html.write_text(html, encoding="utf-8")
    print(f"built {a.html.name}: {', '.join(diffs) or 'no changes'}")


if __name__ == "__main__":
    main()
