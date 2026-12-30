import { probabilidad } from './evaluacion.js';

const VERSION = 1;
const LOTE = 3;
const NODOS = 200_000;
const DESCANSO_MS = 120_000;
const MINIMO_JUGADAS = 10;
export const LIMITE_RENDICIONES = 300;
const LIMITE_AHOGADOS = 100;
const SIN_PERDER = 50;
const GANANDO = 80;
const MUESTRAS = 3;
const DERROTAS = ['resigned', 'checkmated', 'timeout', 'abandoned'];

export function probabilidadPropia(linea, fen, color) {
  const delQueMueve = probabilidad(linea);
  return fen.split(' ')[1] === color ? delQueMueve : 100 - delQueMueve;
}

const seria = ({ jugadas }) => jugadas >= MINIMO_JUGADAS;
const rendicion = (partida) => partida.resultado === 0 && partida.final === 'resigned' && Boolean(partida.fen);
const ahogado = (partida) => partida.final === 'stalemate' && Boolean(partida.previa);

function alAlcance(partidas) {
  const serias = partidas.filter(seria).toSorted((a, b) => b.fecha - a.fecha);
  const rendidas = serias.filter(rendicion);
  return {
    serias,
    totalRendidas: rendidas.length,
    rendidas: rendidas.slice(0, LIMITE_RENDICIONES),
    ahogadas: serias.filter(ahogado).slice(0, LIMITE_AHOGADOS),
  };
}

export function candidatas(partidas) {
  const { rendidas, ahogadas } = alAlcance(partidas);
  return [
    ...rendidas.map(({ url, fen, color }) => ({ url, fen, color })),
    ...ahogadas.map(({ url, previa, color }) => ({ url, fen: previa, color })),
  ];
}

export function resumirFinales(partidas, probabilidades) {
  const { serias, totalRendidas, rendidas, ahogadas } = alAlcance(partidas);
  const derrotas = serias.filter(({ resultado, final }) => resultado === 0 && DERROTAS.includes(final));
  const medidas = (lista) => lista.filter(({ url }) => Object.hasOwn(probabilidades, url))
    .map(({ url, fen, color, rival, fecha }) => ({ url, fen, color, rival, fecha, probabilidad: Math.floor(probabilidades[url]) }));
  const revisadas = medidas(rendidas);
  const sinPerder = revisadas.filter((partida) => partida.probabilidad >= SIN_PERDER).toSorted((a, b) => b.probabilidad - a.probabilidad || b.fecha - a.fecha);
  const escapadas = medidas(ahogadas).filter((partida) => partida.probabilidad >= GANANDO).toSorted((a, b) => b.fecha - a.fecha);
  return {
    hayPartidas: partidas.length > 0,
    derrotas: derrotas.length,
    motivos: Object.fromEntries(DERROTAS.map((motivo) => [motivo, derrotas.filter(({ final }) => final === motivo).length])),
    rendiciones: { total: totalRendidas, alcance: rendidas.length, revisadas: revisadas.length },
    sinPerder: { cuantas: sinPerder.length, muestras: sinPerder.slice(0, MUESTRAS) },
    ahogados: { cuantas: escapadas.length, url: escapadas[0]?.url ?? null },
  };
}

export class Finales {
  constructor({ almacen, motor, reloj = Date.now }) {
    this.almacen = almacen;
    this.motor = motor;
    this.reloj = reloj;
    this.trabajos = new Map();
    this.fallos = new Map();
    this.pausas = new Map();
  }

  async leer(usuario) {
    const guardado = await this.almacen.leer(this.almacen.ruta(usuario, 'finales.json'), null);
    return guardado?.version === VERSION ? guardado.probabilidades : {};
  }

  reciente(momento) {
    return momento !== undefined && this.reloj() - momento < DESCANSO_MS;
  }

  async ver(usuario, partidas) {
    const clave = usuario.toLowerCase();
    const probabilidades = await this.leer(clave);
    const faltan = candidatas(partidas).filter(({ url }) => !Object.hasOwn(probabilidades, url));
    const posibles = this.reciente(this.pausas.get(clave)) ? [] : faltan.filter(({ url }) => !this.reciente(this.fallos.get(url)));
    if (posibles.length && !this.trabajos.has(clave)) {
      this.trabajos.set(clave, this.evaluar(clave, posibles).catch((error) => {
        this.pausas.set(clave, this.reloj());
        console.error(error);
      }).finally(() => this.trabajos.delete(clave)));
    }
    return { ...resumirFinales(partidas, probabilidades), pendientes: posibles.length };
  }

  async evaluar(usuario, posiciones) {
    const probabilidades = await this.leer(usuario);
    const faltan = posiciones.filter(({ url }) => !Object.hasOwn(probabilidades, url));
    for (let i = 0; i < faltan.length; i += LOTE) {
      const lote = faltan.slice(i, i + LOTE);
      const resultados = await Promise.allSettled(lote.map(async ({ fen, color }) => {
        const [linea] = await this.motor.analizar(fen, { nodos: NODOS, lineas: 1 });
        return probabilidadPropia(linea, fen, color);
      }));
      for (const [n, { status, value }] of resultados.entries()) {
        if (status === 'fulfilled') probabilidades[lote[n].url] = value;
        else this.fallos.set(lote[n].url, this.reloj());
      }
      if (resultados.every(({ status }) => status === 'rejected')) {
        this.pausas.set(usuario, this.reloj());
        return;
      }
      await this.almacen.escribir(this.almacen.ruta(usuario, 'finales.json'), { version: VERSION, probabilidades });
    }
  }
}
