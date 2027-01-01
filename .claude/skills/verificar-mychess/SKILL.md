---
name: verificar-mychess
description: Levanta MyChess con datos ficticios y recorre panel, lección, repaso y revisión de partida. Usar después de cambiar código de MyChess.
---

# Verificar MyChess

- **Arrancar:** `npm install` y `PUERTO=4322 npm run vista`. Está lista cuando `curl -s localhost:4322/api/panel/demo` devuelve 4 partidas.
- **Diagnóstico:** `curl -s localhost:4322/api/estado/demo` responde `{"etapa":"libre"}`.
- **Recorrer:** `/panel/demo`, `/mission/demo`, `/profile/demo`, `/lesson/demo/tactica_recibida`, `/review/demo`. Cada casilla es un botón `[data-casilla=e4]`; se juega con dos clics, arrastrando o con Enter. Las partidas se abren desde History.
- **Evidencia:** `python3 ~/.claude/calidad/visual.py capturar . --destino <carpeta>`.
- **Limpieza:** detener solo el proceso que se arrancó.

Funciones:
- Today: nombra una sola misión, anima un ejemplo y tiene un botón principal.
- Misión: al terminar la práctica, «Continue» regresa a Today con el paso 2 activo.
- Profile: cifras, progreso, fugas y meta diaria; el detalle va plegado.
- Lección: jugar la mejor jugada muestra «Yes! That is the best move.»; «Show me why» avanza con «Next».
- Repaso: un ejercicio resuelto desaparece de `/api/repaso/demo`.
- History: «Analyze» termina en el informe de los dos jugadores; «Walk me through it» recorre las jugadas clave y «Find the better move» esconde la respuesta.
- Partida sin analizar a fondo: «Next mistake» salta al error y «Show the best move» reproduce la línea.
- Sonido: en jaque, mover otra pieza zumba y marca al rey.
- Importar: `POST /api/analizar` con `pgn` termina en etapa `listo`.
