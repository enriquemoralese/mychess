# MyChess

Entrenador personal de ajedrez. Lee tus partidas públicas de Chess.com o Lichess, las analiza con Stockfish en tu computadora, encuentra el error que más se repite y arma lecciones con tus propias posiciones.

    npm install
    npm start

Abre http://localhost:4321 y escribe tu usuario de Chess.com o Lichess. También acepta archivos PGN.

- `npm test` corre las pruebas; `npm run lint`, el lint.
- `npm run vista` levanta la app con datos ficticios en el puerto 4322 (usuario `demo`).
- Tus análisis y tu repaso viven en `datos/`, fuera de git.

Solo analiza partidas terminadas. Usa Stockfish (GPL-3.0), así que MyChess lleva la misma licencia. Las estadísticas de aperturas salen de la base pública de partidas de Lichess y sus nombres del catálogo chess-openings, ambos CC0. Las piezas y los símbolos son propios; MyChess no tiene relación con Chess.com.
