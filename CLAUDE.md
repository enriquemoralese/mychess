# MyChess

Servidor local en Node sin framework (`servidor.js`), lógica en `lib/`, interfaz en `publico/` con módulos nativos y sin compilación.

- `juez.js` evalúa todas las respuestas posibles de un ejercicio antes de que el alumno mueva, para contestar sin espera.
- `sitios.js` elige de dónde se baja: `usuario` es Chess.com y `usuario@lichess` es Lichess, y cada uno tiene su carpeta. `chesscom.js` y `lichess.js` descargan en serie con `descarga.js`, con cliente identificado; `lichess.js` convierte cada partida a la forma de Chess.com, así que nada más cambia. `motor.js` reparte posiciones entre procesos de Stockfish y los cierra tras un minuto sin uso.
- `analisis.js` evalúa y clasifica; `explicar.js` redacta; `panel.js` resume y arma lecciones; `habilidades.js` compara por cantidad de partidas con cada rango; `patrones.js` describe cómo cuelga piezas cada quien; `mision.js` elige la única meta vigente y cuenta la racha; `repaso.js` espacia los ejercicios; `dias.js` lleva la meta diaria y la racha; `publico/js/novedades.js` trae las partidas nuevas.
- `historial.js` baja todos los meses una sola vez y luego solo el mes en curso; un mes que falla no detiene a los demás. De ahí salen `trayectoria.js` (progreso, mejor rating y aperturas), `finales.js` (cómo terminan las derrotas, con el motor en segundo plano) y `momentos.js` (hora del día y rachas). `cuenta.js` trae foto, liga y antigüedad; `acertijos.js`, los acertijos de Chess.com. En la interfaz, `historia.js` sondea cada ruta hasta que termina.
- `libro.js` abre `recursos/libro.json.gz`: 32,888 posiciones de apertura con cuántas partidas y puntos tuvo cada jugada en cinco niveles (4.77 millones de partidas públicas de Lichess, junio de 2025, CC0) y la evaluación del motor desde blancas. Se reconstruye con `scripts/aperturas.sql` (DuckDB) y `scripts/aperturas.js`. `aperturas.js` recomienda y arma las líneas; `humano.js` imita cómo elige jugada la gente de cada nivel, con pesos ajustados a 11,490 posiciones reales (`recursos/humano.json`); `bots.js` arma los bots con las partidas del alumno.
- `revision.js` analiza a fondo una partida cuando se pide, para los dos jugadores: barrido con el motor ligero y el motor completo (`COMPLETO` en `motor.js`) en cada jugada que pierde 2 puntos o más. Contra una referencia de 5 millones de nodos, en 12 jugadas dudosas coincidió la calificación en 10; el análisis rápido, en 6. `comentar.js` redacta para «you» y «they». Queda en `datos/<usuario>/revisiones`; al cambiar la evaluación sube `CALIDAD`. Las partidas contra bots viven en `contra-bots` y no cuentan en Profile.
- `publico/js/sonido.js` genera los sonidos, sin archivos. Suenan los tableros donde se juega o se revisa; las demostraciones van en silencio.
- `datos/<usuario>/crudo` guarda la evaluación del motor y `partidas` el análisis derivado. Al cambiar temas, umbrales o textos, sube `VERSION` en `analisis.js`: se reconstruye al arrancar el servidor, sin volver a evaluar.
- La app está en inglés (interfaz, explicaciones y notación); el código, las pruebas y estos documentos, en español.
- Probabilidad de ganar y precisión usan las fórmulas públicas de Lichess. La precisión sale más alta que la de Chess.com.

## Reglas y quién las hace cumplir

| Regla | Quién la hace cumplir |
|---|---|
| Las explicaciones solo afirman hechos comprobables en el tablero o en la línea del motor | `pruebas/explicar.test.js` |
| Solo acceso local y sin salir de `publico/` | `pruebas/servidor.test.js` |
| Una partida guardada no se vuelve a analizar: cada revisión solo lee las nuevas. Training, History y Profile revisan solas al abrir y al volver a la pestaña, con 2 minutos de descanso | `pruebas/novedades.test.js` |
| Consultas en serie a cada sitio. El historial de Lichess se pide en bloques de 500 partidas: mes por mes, Lichess frenó la descarga en el mes 17. Un mes de Lichess se vuelve a pedir durante 60 días, porque cuenta por fecha de inicio y una partida por correspondencia termina después | `pruebas/chesscom.test.js` y `pruebas/lichess.test.js` |
| El rating se muestra en la escala de su sitio. Para elegir jugadas y aperturas, el de Lichess se pasa a la de Chess.com (`nivelChesscom`), que es la de los modelos | `pruebas/lichess.test.js` |
| Ningún texto visible en español | `pruebas/idioma.test.js` |
| Movimientos, selección, pista y destino del fantasma se resaltan en amarillo; el rojo solo marca errores | `pruebas/calificaciones.test.js` |
| El entrenador habla en frases de 12 palabras o menos | `pruebas/mision.test.js` |
| Cuatro pestañas: Training (Today, Bots y Puzzles), Openings, History y Profile. Training lleva un solo hilo: practicar el error, jugar contra el bot que lo castiga y volver a Chess.com; si la última partida fue derrota, primero se analiza | `encaminar` en `pruebas/mision.test.js` y aprobación visual |
| La portada lleva a `/start/<usuario>`: un solo error, el bot que lo castiga y el reto de 15 jugadas sin fallar. Con 8 partidas leídas ya hay una primera versión, y se dice que lo es. Perder el reto no cuenta como derrota contra el bot | `pruebas/entrada.test.js` y aprobación visual |
| Una sola misión a la vez: el error que más derrotas explica. Un botón principal por pantalla y repeticiones al ritmo del alumno | `pruebas/mision.test.js` y aprobación visual |
| Sin nivel de Elo por habilidad: con 30 partidas el error es de cientos de puntos. Se compara contra el rango propio y solo se afirma una diferencia clara. Los rangos son promedios de 472 partidas públicas de 10 minutos, sin nombres | `pruebas/habilidades.test.js` |
| La misión se elige por lo que más derrotas explica, igual para todos. Elegir «lo que te distingue» se probó con 21 perfiles y no se sostuvo al medirlo en otras partidas; lo personal es el tip, que solo cuenta hechos | `pruebas/patrones.test.js` |
| Aperturas, horarios y rachas solo se afirman si superan con claridad lo que predice el rating; si no, se dice que no hay diferencia y el detalle queda plegado | `pruebas/trayectoria.test.js` y `pruebas/momentos.test.js` |
| El mejor rating no cuenta las 10 primeras partidas de cada ritmo: al principio Chess.com ajusta el rating de golpe (en un caso real, de 703 a 257 en siete partidas) | `pruebas/trayectoria.test.js` y `pruebas/cuenta.test.js` |
| «Sin ir perdiendo» es 50% o más según el motor. Con el historial incompleto se dice «so far» | `pruebas/finales.test.js` |
| La foto se baja solo del servidor de imágenes de Chess.com y se sirve desde casa | `pruebas/historial.test.js` |
| La racha nunca presiona con algo falso: perdona un día por semana, solo avisa cuando de verdad se perdería, y al cumplir la meta invita a parar | `pruebas/dias.test.js` |
| La apertura recomendada compara dos jugadas en la misma posición, con partidas de gente cercana al nivel, y solo si la nueva rinde más. Los niveles de Chess.com y Lichess se emparejan de forma aproximada, y la pantalla lo dice | `pruebas/aperturas.test.js` |
| Los bots salen de las partidas del alumno y fallan como gente de su nivel. `FILO` separa los niveles: sin él, el de 1500 solo le ganaba al de 900 dos de cada tres | `pruebas/bots.test.js` |
| Permitir mate en 1 o 2 siempre es grave, aunque la partida ya estuviera perdida. Cada comentario dice de quién es el error y si el otro lo aprovechó | `pruebas/revision.test.js` |
| Las flechas del teclado recorren las jugadas en todos los tableros; en un bot que empieza a media partida llegan hasta la primera jugada de la partida original | `pruebas/bots.test.js` |
| La columna junto al tablero respira: título, peón y botones; lo demás sale al terminar o no va. Cinco bloques como máximo; `bots.js`, `partida.js`, `ejercicio.js` y `aperturas.js` ya tenían más y no pueden crecer | `pruebas/columna.test.js` y aprobación visual |
| Lint en cero | `pruebas/calidad.test.js` y el candado |
| Las insignias de calificación salen en análisis y revisiones; en una partida contra bots el entrenador avisa con texto y flecha | `pruebas/partida-bot.test.js` |
| Sonidos propios de madera: tono fijo que se apaga pronto. Mover, comer y dar jaque suenan distinto; el zumbido solo avisa que el rey sigue en jaque | `pruebas/sonido.test.js` |
| Toda jugada tiene calificación con insignia, y la portada solo usa partidas legales evaluadas por el motor | `pruebas/calificaciones.test.js` |
| Flecha verde y fantasma naranja coral: «la jugada que convenía»; flecha blanca, «la tuya»; flecha ámbar, notas del usuario. Piezas y símbolos propios. El tablero verde y crema lo eligió Enrique; sin arte copiado de Chess.com | Aprobación visual |
