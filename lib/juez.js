import { Chess } from 'chess.js';
import { calificarRespuesta } from './analisis.js';

const POSICIONES = 24;
const FONDO = { nodos: 400_000, lineas: 1, urgente: true };
const VISTAZO = { ...FONDO, nodos: 30_000 };
const CLARAMENTE_MALA = 45;

export class Juez {
  constructor(motor) {
    this.motor = motor;
    this.posiciones = new Map();
  }

  posicion(fen) {
    const guardada = this.posiciones.get(fen) ?? { fen, antes: null, jugadas: new Map() };
    this.posiciones.delete(fen);
    this.posiciones.set(fen, guardada);
    if (this.posiciones.size > POSICIONES) this.posiciones.delete(this.posiciones.keys().next().value);
    return guardada;
  }

  async comparar(posicion, uci, despues) {
    posicion.antes ??= this.motor.analizar(posicion.fen, FONDO);
    const [antes, vistazo] = await Promise.all([posicion.antes, this.motor.analizar(despues, VISTAZO)]);
    const primera = calificarRespuesta(uci, antes, vistazo);
    if (primera.perdida >= CLARAMENTE_MALA || primera.clase === 'mejor') return primera;
    return calificarRespuesta(uci, antes, await this.motor.analizar(despues, FONDO));
  }

  evaluar(posicion, uci, despues) {
    if (!posicion.jugadas.has(uci)) {
      const veredicto = this.comparar(posicion, uci, despues);
      posicion.jugadas.set(uci, veredicto);
      veredicto.catch(() => {
        if (this.posiciones.get(posicion.fen) === posicion) this.posiciones.delete(posicion.fen);
      });
    }
    return posicion.jugadas.get(uci);
  }

  async preparar(fen) {
    const posicion = this.posicion(fen);
    const legales = new Chess(fen).moves({ verbose: true });
    await Promise.all(legales.map(({ lan, after }) => this.evaluar(posicion, lan, after)));
    return legales.length;
  }

  juzgar(fen, uci) {
    const { after } = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const veredicto = this.evaluar(this.posicion(fen), uci, after);
    this.motor.adelantar([after, fen]);
    return veredicto;
  }
}
