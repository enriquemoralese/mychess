import { Chess } from 'chess.js';

const LETRAS = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };

export const NOMBRES = {
  p: { nombre: 'peón', articulo: 'el' },
  n: { nombre: 'caballo', articulo: 'el' },
  b: { nombre: 'alfil', articulo: 'el' },
  r: { nombre: 'torre', articulo: 'la' },
  q: { nombre: 'dama', articulo: 'la' },
  k: { nombre: 'rey', articulo: 'el' },
};

export const sanEspanol = (san) => san.replace(/[KQRBN]/g, (letra) => LETRAS[letra]);

export const conArticulo = (tipo) => `${NOMBRES[tipo].articulo} ${NOMBRES[tipo].nombre}`;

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
      san: sanEspanol(jugada.san),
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
