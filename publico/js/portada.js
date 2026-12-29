import { Chess } from '/chess.js';
import { pausa, quieto } from './dom.js';
import { leerJuego, JUEGOS } from './juegos.js';

const RITMO = 1050;
const ESPERA_FANTASMA = 2050;

export async function animarInicio(tablero, pie) {
  for (let turno = 0; tablero.nodo.isConnected; turno = (turno + 1) % JUEGOS.length) {
    const { nombre, inicio, pasos } = leerJuego(JUEGOS[turno], Chess);
    pie.textContent = nombre;
    if (quieto()) {
      const ultimo = pasos.at(-1);
      tablero.poner(ultimo.fen, ultimo.uci);
      tablero.calificar(ultimo.uci, ultimo.clase);
      return;
    }
    tablero.limpiar();
    tablero.poner(inicio);
    await pausa(RITMO);
    for (const { uci, fen, clase } of pasos) {
      if (!tablero.nodo.isConnected) return;
      if (clase === 'gran') {
        tablero.fantasma(uci);
        await pausa(ESPERA_FANTASMA);
        tablero.limpiar();
      }
      tablero.poner(fen, uci);
      tablero.calificar(uci, clase);
      await pausa(RITMO);
    }
    await pausa(RITMO * 2);
  }
}
