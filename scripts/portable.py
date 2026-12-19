"""Create an offline distribution from the research DB or unpack it on first launch."""
from pathlib import Path
import lzma
import shutil
import sqlite3
import sys
import tempfile

DATA = Path(__file__).resolve().parents[1] / "data"
FULL = DATA / "meanwhile.sqlite"
WEB = DATA / "atlas.sqlite"
PACK = DATA / "atlas.sqlite.xz"


def pack():
    if not FULL.exists():
        raise FileNotFoundError(FULL)
    with tempfile.TemporaryDirectory(dir=DATA) as temp:
        target = Path(temp) / "atlas.db"
        with sqlite3.connect(FULL.as_uri() + "?mode=ro", uri=True) as src, sqlite3.connect(target) as out:
            src.backup(out)
            # Do not redistribute the third-party city estimates or unused gazetteer.
            out.executescript("DELETE FROM population; DELETE FROM city; DELETE FROM gazetteer; VACUUM;")
            assert out.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        with target.open("rb") as source, lzma.open(str(target)+".xz","wb",preset=3) as dest:
            shutil.copyfileobj(source, dest)
        Path(str(target)+".xz").replace(PACK)


def database():
    if FULL.exists():
        return FULL
    if not WEB.exists() or WEB.stat().st_mtime < PACK.stat().st_mtime:
        with tempfile.NamedTemporaryFile(dir=DATA,delete=False) as out, lzma.open(PACK) as source:
            shutil.copyfileobj(source, out)
        Path(out.name).replace(WEB)
    return WEB


if __name__ == "__main__":
    if sys.argv[1:] == ["pack"]:
        pack()
    else:
        print(database())
