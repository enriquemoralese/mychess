import { Chess } from 'chess.js';

const NOMBRES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export const nombrar = (tipo) => NOMBRES[tipo];

export const partirUci = (uci) => ({
  from: uci.slice(0, 2),
  to: uci.slice(2, 4),
  promotion: uci[4],
});

export function moverUci(tablero, uci) {
  try {
    return tablero.move(partirUci(uci));
  } catch {
    return null;
  }
}

export function recorrerLinea(fen, linea, maximo = 8) {
  const tablero = new Chess(fen);
  const pasos = [];
  for (const uci of linea.slice(0, maximo)) {
    const jugada = moverUci(tablero, uci);
    if (!jugada) break;
    pasos.push({
      uci,
      san: jugada.san,
      fen: jugada.after,
      color: jugada.color,
      pieza: jugada.piece,
      captura: jugada.captured ?? null,
      desde: jugada.from,
      hasta: jugada.to,
    });
  }
  return pasos;
}
