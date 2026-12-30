# MyChess

Servidor local en Node sin framework (`servidor.js`), lógica en `lib/`, interfaz en `publico/` con módulos nativos y sin compilación.

- `juez.js` evalúa todas las respuestas posibles de un ejercicio antes de que el alumno mueva, para contestar sin espera.
- `chesscom.js` descarga en serie y con cliente identificado. `motor.js` reparte posiciones entre procesos de Stockfish y los cierra tras un minuto sin uso.
- `analisis.js` evalúa y clasifica; `explicar.js` redacta; `panel.js` resume y arma lecciones; `habilidades.js` compara por cantidad de partidas con cada rango; `patrones.js` describe cómo cuelga piezas cada quien; `mision.js` elige la única meta vigente y cuenta la racha; `repaso.js` espacia los ejercicios; `publico/js/novedades.js` trae las partidas nuevas.
- `datos/<usuario>/crudo` guarda la evaluación del motor y `partidas` el análisis derivado. Al cambiar temas, umbrales o textos, sube `VERSION` en `analisis.js`: se reconstruye al arrancar el servidor, sin volver a evaluar.
- La app está en inglés (interfaz, explicaciones y notación); el código, las pruebas y estos documentos, en español.
- Probabilidad de ganar y precisión usan las fórmulas públicas de Lichess. La precisión sale más alta que la de Chess.com.

## Reglas y quién las hace cumplir

| Regla | Quién la hace cumplir |
|---|---|
| Las explicaciones solo afirman hechos comprobables en el tablero o en la línea del motor | `pruebas/explicar.test.js` |
| Solo acceso local y sin salir de `publico/` | `pruebas/servidor.test.js` |
| Una partida guardada no se vuelve a analizar: cada revisión solo lee las nuevas. Training y My stats revisan solas al abrir y al volver a la pestaña, con 2 minutos de descanso | `pruebas/novedades.test.js` |
| Consultas a Chess.com en serie | `pruebas/chesscom.test.js` |
| Ningún texto visible en español | `pruebas/idioma.test.js` |
| Movimientos, selección, pista y destino del fantasma se resaltan en amarillo; el rojo solo marca errores | `pruebas/calificaciones.test.js` |
| El entrenador habla en frases de 12 palabras o menos | `pruebas/mision.test.js` |
| Una sola misión a la vez: el error que más derrotas explica. Un botón principal por pantalla y repeticiones al ritmo del alumno | `pruebas/mision.test.js` y aprobación visual |
| Sin nivel de Elo por habilidad: con 30 partidas el error es de cientos de puntos. Se compara contra el rango propio y solo se afirma una diferencia clara. Los rangos son promedios de 472 partidas públicas de 10 minutos, sin nombres | `pruebas/habilidades.test.js` |
| La misión se elige por lo que más derrotas explica, igual para todos. Elegir «lo que te distingue» se probó con 21 perfiles y no se sostuvo al medirlo en otras partidas; lo personal es el tip, que solo cuenta hechos | `pruebas/patrones.test.js` |
| Lint en cero | `pruebas/calidad.test.js` y el candado |
| Toda jugada tiene calificación con insignia, y la portada solo usa partidas legales evaluadas por el motor | `pruebas/calificaciones.test.js` |
| Flecha verde y fantasma naranja coral: «la jugada que convenía»; flecha blanca, «la tuya»; flecha ámbar, notas del usuario. Piezas y símbolos propios. El tablero verde y crema lo eligió Enrique; sin arte copiado de Chess.com | Aprobación visual |
