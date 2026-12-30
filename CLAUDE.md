# MyChess

Servidor local en Node sin framework (`servidor.js`), lógica en `lib/`, interfaz en `publico/` con módulos nativos y sin compilación.

- `juez.js` evalúa todas las respuestas posibles de un ejercicio antes de que el alumno mueva, para contestar sin espera.
- `chesscom.js` descarga en serie y con cliente identificado. `motor.js` reparte posiciones entre procesos de Stockfish y los cierra tras un minuto sin uso.
- `analisis.js` evalúa y clasifica; `explicar.js` redacta; `panel.js` resume y arma lecciones; `habilidades.js` compara por cantidad de partidas con cada rango; `patrones.js` describe cómo cuelga piezas cada quien; `mision.js` elige la única meta vigente y cuenta la racha; `repaso.js` espacia los ejercicios; `publico/js/novedades.js` trae las partidas nuevas.
- `historial.js` baja todos los meses una sola vez y luego solo el mes en curso; un mes que falla no detiene a los demás. De ahí salen `trayectoria.js` (progreso, mejor rating y aperturas), `finales.js` (cómo terminan las derrotas, con el motor en segundo plano) y `momentos.js` (hora del día y rachas). `cuenta.js` trae foto, liga y antigüedad; `rivales.js`, el reporte de un rival; `acertijos.js`, los acertijos de Chess.com. En la interfaz, `historia.js` sondea cada ruta hasta que termina.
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
| Aperturas, horarios y rachas solo se afirman si superan con claridad lo que predice el rating; si no, se dice que no hay diferencia y el detalle queda plegado | `pruebas/trayectoria.test.js` y `pruebas/momentos.test.js` |
| El mejor rating no cuenta las 10 primeras partidas de cada ritmo: al principio Chess.com ajusta el rating de golpe (en un caso real, de 703 a 257 en siete partidas) | `pruebas/trayectoria.test.js` y `pruebas/cuenta.test.js` |
| «Sin ir perdiendo» es 50% o más según el motor. Con el historial incompleto se dice «so far» | `pruebas/finales.test.js` |
| Las partidas de un rival viven solo en memoria, 10 minutos | `pruebas/rivales.test.js` |
| La foto se baja solo del servidor de imágenes de Chess.com y se sirve desde casa | `pruebas/historial.test.js` |
| Lint en cero | `pruebas/calidad.test.js` y el candado |
| Toda jugada tiene calificación con insignia, y la portada solo usa partidas legales evaluadas por el motor | `pruebas/calificaciones.test.js` |
| Flecha verde y fantasma naranja coral: «la jugada que convenía»; flecha blanca, «la tuya»; flecha ámbar, notas del usuario. Piezas y símbolos propios. El tablero verde y crema lo eligió Enrique; sin arte copiado de Chess.com | Aprobación visual |
