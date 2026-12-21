"""Genera skull_king.html: el juego en un solo archivo, para jugar contra la máquina sin Streamlit."""

from pathlib import Path

from build import build_html

if __name__ == "__main__":
    target = Path(__file__).parent / "skull_king.html"
    target.write_text(build_html(), encoding="utf-8")
    print(f"Listo: abre {target} en el navegador")
