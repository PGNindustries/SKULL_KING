---
colors:
  canvas: "#0c1a24"
  panel: "#132a38"
  raised: "#1d3b4c"
  line: "#35576a"
  ink: "#f5ecd9"
  muted: "#b3c5cb"
  brass: "#e0ae45"
  felt: "#0f4d48"
  wood: "#4b2d18"
  good: "#8bd39a"
  bad: "#ff9c86"
typography:
  display: Cinzel 700/900
  text: Alegreya Sans 400/500/700/900
rounded: { control: 8px, panel: 14px }
---

# Sistema visual

## Overview
Una mesa de juego de noche en un camarote: mar oscuro, tapete verde azulado, latón. Lo que más destaca siempre son las cartas.

## Colors
El latón (`{colors.brass}`) señala la acción principal y a quién le toca. Verde y coral solo dicen si vas bien o mal con tu apuesta. Cada carta tiene su propio trío de colores en `styles.css`.

## Typography
Cinzel para títulos y para la frase de estado. Los números van siempre en Alegreya Sans, porque el 1 de Cinzel se confunde con una I.

## Layout
Rivales arriba, mesa en el centro, tu mano abajo y marcador a la derecha desde 1100 px. En móvil el marcador se abre con un botón. En apaisado, los rivales pasan a la izquierda.

## Components
La carta se escala entera con la variable `--w`. La esquina superior izquierda basta para reconocerla cuando se solapan.

## Do's and Don'ts
- La frase de estado dice siempre qué hacer o a quién se espera.
- Dibujos en SVG propio (`art.js`), nunca emojis: cambian en cada dispositivo.
- Los avisos no tapan la mano ni bloquean la jugada.
- Con `prefers-reduced-motion` no hay animaciones.
