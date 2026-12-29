---
name: verificar-rook
description: Levanta Rook con datos ficticios y recorre panel, lección, repaso y revisión de partida. Usar después de cambiar código de Rook.
---

# Verificar Rook

- **Arrancar:** `npm install` y `PUERTO=4322 npm run vista`. Está lista cuando `curl -s localhost:4322/api/panel/demo` devuelve 4 partidas.
- **Diagnóstico:** `curl -s localhost:4322/api/estado/demo` responde `{"etapa":"libre"}`.
- **Recorrer:** `/panel/demo`, `/lesson/demo/tactica_recibida`, `/review/demo`. Cada casilla es un botón `[data-casilla=e4]`; se juega con dos clics, arrastrando o con Enter. Las partidas se abren desde la tabla del panel.
- **Evidencia:** `python3 ~/.claude/calidad/visual.py capturar . --destino <carpeta>`.
- **Limpieza:** detener solo el proceso que se arrancó.

Funciones:
- Panel: la portada nombra la fuga principal y anima un ejemplo.
- Lección: «Skip to the position», jugar la mejor jugada muestra «Exactly, that was it.».
- Repaso: un ejercicio resuelto desaparece de `/api/repaso/demo`.
- Partida: «Next mistake» salta al error y «Show the best move» reproduce la línea en naranja.
- Importar: `POST /api/analizar` con `pgn` termina en etapa `listo`.
