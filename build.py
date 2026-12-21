"""Une los archivos de game/ en una sola página HTML lista para mostrar."""

import json
import re
from pathlib import Path

GAME_DIR = Path(__file__).parent / "game"
# El orden importa: cada archivo usa lo que definen los anteriores.
MODULES = ["engine.js", "ai.js", "art.js", "sound.js", "net.js", "ui.js"]

LOCAL_IMPORT = re.compile(r"^import\s*\{[^}]*\}\s*from\s*'\./[^']+';[ \t]*\n", re.MULTILINE)
REMOTE_IMPORT = re.compile(r"^import\s*\{([^}]*)\}\s*from\s*'(https://[^']+)';[ \t]*\n", re.MULTILINE)


def _bundle() -> str:
    remote: dict[str, set[str]] = {}
    parts = []
    for name in MODULES:
        code = (GAME_DIR / name).read_text(encoding="utf-8")
        for names, url in REMOTE_IMPORT.findall(code):
            remote.setdefault(url, set()).update(n.strip() for n in names.split(",") if n.strip())
        code = REMOTE_IMPORT.sub("", LOCAL_IMPORT.sub("", code))
        parts.append(re.sub(r"^export ", "", code, flags=re.MULTILINE))
    imports = [f"import {{ {', '.join(sorted(names))} }} from '{url}';" for url, names in remote.items()]
    return "\n".join(imports + parts)


def build_html(firebase: dict | None = None, room: str = "") -> str:
    """Devuelve la página del juego. Sin `firebase` solo se puede jugar contra la máquina."""
    # "<" se escapa para que ningún valor pueda cerrar la etiqueta <script>.
    config = json.dumps({"firebase": firebase, "room": room}).replace("<", "\\u003c")
    page = (GAME_DIR / "index.html").read_text(encoding="utf-8")
    return (
        page.replace("/*__STYLES__*/", (GAME_DIR / "styles.css").read_text(encoding="utf-8"))
        .replace("/*__CONFIG__*/{}", config)
        .replace("/*__SCRIPT__*/", _bundle())
    )
