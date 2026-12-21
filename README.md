# Skull King

Juego de bazas para 2 a 8 piratas. Se puede jugar contra la máquina o online con amigos.

## Jugar

```
pip install -r requirements.txt
streamlit run app.py
```

El modo contra la máquina funciona sin configurar nada. Hace falta internet, porque las fuentes y Preact se cargan desde fuera.

Si no quieres usar Streamlit, `python regen.py` crea `skull_king.html`: ábrelo con doble clic y juega contra la máquina.

## Activar el modo online (una sola vez)

1. Entra en <https://console.firebase.google.com> y crea un proyecto.
2. En **Authentication > Método de acceso**, activa **Anónimo**.
3. En **Firestore Database**, crea una base de datos y pega estas reglas en la pestaña **Reglas**:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /skull_king_rooms/{room} {
         allow get, create, update: if request.auth != null;
         allow list, delete: if false;
       }
     }
   }
   ```

4. En **Configuración del proyecto > Tus apps**, crea una app web y copia sus claves en `.streamlit/secrets.toml`:

   ```toml
   [firebase]
   apiKey = "..."
   authDomain = "..."
   projectId = "..."
   storageBucket = "..."
   messagingSenderId = "..."
   appId = "..."
   ```

   En Streamlit Cloud, pega lo mismo en **Settings > Secrets**. También valen las variables de entorno `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_ID` y `FIREBASE_APP_ID`.

**Límite conocido:** la sala entera, manos incluidas, se guarda en un documento que leen todos los jugadores. La pantalla no enseña las cartas ajenas, pero alguien con conocimientos técnicos podría verlas. Está pensado para jugar entre amigos.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `app.py` | Página de Streamlit y lectura de las claves de Firebase |
| `build.py` | Une los archivos de `game/` en una sola página |
| `game/engine.js` | Reglas: baraja, quién gana, poderes, puntuación |
| `game/ai.js` | Rivales de la máquina y consejos |
| `game/net.js` | Salas online |
| `game/ui.js`, `art.js`, `styles.css`, `sound.js` | Pantallas, dibujos, estilos y sonido |
| `tests/` | Pruebas de las reglas y partidas completas simuladas |
| `DESIGN.md` | Colores, tipografía y criterios visuales |

Para cambiar una regla, edita `game/engine.js`. Los nombres y textos de los piratas están al principio de ese archivo.

## Pruebas

```
python -m http.server 8765
```

Abre <http://localhost:8765/tests/index.html>. Tarda unos segundos.

## Reglas de la casa

- Un Jolly Roger en la mesa libera a todos de seguir palo.
- La Sirena vence al Skull King solo si se juega después. En las salas online se puede cambiar a «siempre», que es la regla oficial.
- Con 8 jugadores, la ronda 10 se juega con 9 cartas: la baraja tiene 73 y harían falta 80.
