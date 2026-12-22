"""Resolve append-only doc conflicts (docs/protocol, docs/data-model): both sides stay, main's first, whether two
branches added a section to the same feature file or a row to the index. Then names every section number used twice:
renumber the branch's (heading, file name, index row) and fix its links with fixlinks.py.
usage: python resolve_docs.py [<worktree>]   (in the worktree being merged; HEAD = branch, theirs = main)"""
import pathlib, re, sys

HUNK = re.compile(r"<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n", re.S)

def both(m):
    ours, theirs = m.group(1), m.group(2)
    if ours.startswith("| ") or theirs.startswith("| "):  # index rows: one per section, in number order
        rows = dict.fromkeys((theirs + ours).splitlines())
        num = lambda r: int(n[1]) if (n := re.match(r"\| (\d+) \|", r)) else 0
        return "\n".join(sorted(rows, key=num)) + "\n"
    sep = "" if theirs.endswith("\n\n") or not ours or not theirs else "\n"
    return theirs + sep + ours

root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
for doc in ("docs/protocol", "docs/data-model"):
    seen = {}
    for p in sorted((root / doc).glob("*.md")):
        s = p.read_bytes().decode("utf-8")
        t = HUNK.sub(both, s)
        if t != s:
            p.write_bytes(t.encode("utf-8"))
            print("both sides:", p)
        heads = r"^\| (\d+) \|" if p.name == "README.md" else r"^## (\d+)\."
        for n in re.findall(heads, t, re.M):
            seen.setdefault((p.name == "README.md", n), []).append(p.name)
    for (_, n), files in seen.items():
        if len(files) > 1:
            print(doc, "DUPLICATE section number:", n, files, "- renumber the branch's and fix links (fixlinks.py)")
