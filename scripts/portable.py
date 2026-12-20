"""Create an offline distribution from the research DB or unpack it on first launch."""

from pathlib import Path
import lzma
import shutil
import sqlite3
import sys
import tempfile
import json
import warnings
from contextlib import closing

if __package__:
    from . import foundation
else:
    import foundation

DATA = Path(__file__).resolve().parents[1] / "data"
FULL = DATA / "meanwhile.sqlite"
WEB = DATA / "atlas.sqlite"
PACK = DATA / "atlas.sqlite.xz"


def pack(rebuild=False):
    """Compile from a research export or refresh only the curated layer from Git."""
    if not rebuild and not FULL.exists():
        raise FileNotFoundError(FULL)
    foundation.check_assets()
    with tempfile.TemporaryDirectory(dir=DATA) as temp:
        target = Path(temp) / "atlas.db"
        if rebuild:
            with lzma.open(PACK) as src, target.open("wb") as dest:
                shutil.copyfileobj(src, dest)
        with closing(sqlite3.connect(target)) as out:
            if not rebuild:
                with closing(sqlite3.connect(FULL.as_uri() + "?mode=ro", uri=True)) as src:
                    src.backup(out)
            out.execute("PRAGMA foreign_keys=ON")
            if rebuild:
                # This operation recompiles sources/atlas only. Never silently
                # relabel a stale region or story table as a fresh import.
                previous = json.loads(
                    out.execute("SELECT manifest_json FROM atlas_release").fetchone()[0]
                )
                for path, digest in json.loads(foundation.manifest()[1]).items():
                    if path.startswith("sources/") and not path.startswith("sources/atlas/"):
                        if previous.get(path) != digest:
                            raise ValueError(f"{path} 需要完整建库，请运行 scripts/build.py")
                foundation.build(out)
            foundation.verify(out)
            if out.execute("SELECT * FROM atlas_release").fetchone() != foundation.manifest():
                raise ValueError("基础资料已变更，请先运行 scripts/build.py")
            out.executescript("DELETE FROM population; DELETE FROM city; DELETE FROM gazetteer; VACUUM;")
            assert out.execute("PRAGMA integrity_check").fetchone() == ("ok",)
            assert not out.execute("PRAGMA foreign_key_check").fetchall()
            report = foundation.report(out)
            out.row_factory = sqlite3.Row
            sources = [dict(row) for row in out.execute("SELECT * FROM source ORDER BY id")]
        with target.open("rb") as source, lzma.open(str(target) + ".xz", "wb", preset=3) as dest:
            shutil.copyfileobj(source, dest)
        Path(str(target) + ".xz").replace(PACK)
        for name, obj in (("foundation.json", report), ("sources.json", sources)):
            (DATA / name).write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n")
        if rebuild:
            sums = DATA / "sha256.txt"
            lines = [line for line in sums.read_text().splitlines() if "  sources/atlas/" not in line]
            lines.extend(
                f"{foundation.digest(p)}  {p.relative_to(foundation.ROOT)}"
                for p in foundation.INPUT.iterdir()
                if p.is_file() and not p.name.startswith(".")
            )
            sums.write_text("\n".join(sorted(lines, key=lambda line: line.split("  ", 1)[1])) + "\n")


def matches(path):
    if not path.is_file():
        return False
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='atlas_release'").fetchone():
            return False
        return db.execute("SELECT * FROM atlas_release").fetchone() == foundation.manifest()


def database():
    if matches(FULL):
        return FULL
    if FULL.exists():
        warnings.warn("本地研究库的地点档案版本较旧，暂用公开库。运行 scripts/build.py 更新研究库。")
    if not matches(WEB) or WEB.stat().st_mtime < PACK.stat().st_mtime:
        with tempfile.NamedTemporaryFile(dir=DATA, delete=False) as out, lzma.open(PACK) as source:
            shutil.copyfileobj(source, out)
        unpacked = Path(out.name)
        if not matches(unpacked):
            unpacked.unlink()
            raise ValueError("公开库与档案版本不一致，请运行 scripts/portable.py rebuild")
        unpacked.replace(WEB)
    return WEB


if __name__ == "__main__":
    if sys.argv[1:] in (["pack"], ["rebuild"]):
        pack(rebuild=sys.argv[1] == "rebuild")
    else:
        print(database())
