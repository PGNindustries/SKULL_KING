import os

import streamlit as st

from build import build_html

st.set_page_config(layout="wide", page_title="Skull King", page_icon="🏴‍☠️")

# Oculta la interfaz de Streamlit y deja el juego a pantalla completa,
# con la altura real de la ventana (antes eran 900 px fijos).
st.markdown(
    """
<style>
    #MainMenu, footer, header, [data-testid="stHeader"], [data-testid="stToolbar"] {display: none !important;}
    .block-container, [data-testid="stMainBlockContainer"] {padding: 0 !important; max-width: 100% !important;}
    [data-testid="stVerticalBlock"] {gap: 0 !important;}
    [data-testid="stMain"], .stApp {overflow: hidden !important; background: #0c1a24;}
    [data-testid="stElementContainer"]:has(style) {display: none;}
    [data-testid="stMainBlockContainer"] {height: 100vh; height: 100dvh; overflow: clip;}
    iframe {display: block; border: 0; width: 100% !important; height: 100vh !important; height: 100dvh !important;}
</style>
""",
    unsafe_allow_html=True,
)

# --- Firebase (solo hace falta para jugar online; ver README.md) ---
FIREBASE_KEYS = {
    "apiKey": "FIREBASE_API_KEY",
    "authDomain": "FIREBASE_AUTH_DOMAIN",
    "projectId": "FIREBASE_PROJECT_ID",
    "storageBucket": "FIREBASE_STORAGE_BUCKET",
    "messagingSenderId": "FIREBASE_MESSAGING_ID",
    "appId": "FIREBASE_APP_ID",
}


def load_firebase() -> dict | None:
    """Lee las claves de .streamlit/secrets.toml o, si no están, de variables de entorno."""
    try:
        secrets = dict(st.secrets["firebase"])
    except (KeyError, FileNotFoundError):
        secrets = {}
    config = {key: secrets.get(key) or os.environ.get(env, "") for key, env in FIREBASE_KEYS.items()}
    ready = all(config[key] for key in ("apiKey", "projectId", "appId")) and config["apiKey"] != "TU_API_KEY"
    return config if ready else None


page = build_html(load_firebase(), room=str(st.query_params.get("sala", "")))

# st.iframe sustituye a components.html en las versiones recientes de Streamlit.
if hasattr(st, "iframe"):
    st.iframe(page, height=900)
else:
    import streamlit.components.v1 as components

    components.html(page, height=900, scrolling=False)