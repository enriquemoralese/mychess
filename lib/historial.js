import { Chess } from 'chess.js';
import { ErrorSitio } from './descarga.js';
import { RITMOS, nombreApertura } from './partida.js';
import { abrirMeses, descargarMeses, margenDe, nombreDe } from './sitios.js';

const DESCANSO_MS = 120_000;
const VERSION = 1;

function antesDelFinal(pgn) {
  const tablero = new Chess();
  try {
    tablero.loadPgn(pgn);
  } catch {
    return null;
  }
  tablero.undo();
  return tablero.fen();
}

export function resumirPartida(registro, usuario) {
  const buscado = usuario.toLowerCase();
  const blancas = registro.white?.username?.toLowerCase() === buscado;
  if (!blancas && registro.black?.username?.toLowerCase() !== buscado) return null;
  const [propio, rival] = blancas ? [registro.white, registro.black] : [registro.black, registro.white];
  return {
    url: registro.url,
    fecha: registro.end_time * 1000,
    color: blancas ? 'w' : 'b',
    rival: rival.username,
    rating: propio.rating,
    ratingRival: rival.rating,
    ritmo: RITMOS[registro.time_class] ?? 'diaria',
    oficial: registro.rated !== false,
    resultado: propio.result === 'win' ? 1 : rival.result === 'win' ? 0 : 0.5,
    final: propio.result === 'win' ? rival.result : propio.result,
    apertura: nombreApertura({ Opening: registro.apertura }, registro.eco),
    primera: /\n1\. (\S+)/.exec(registro.pgn)?.[1] ?? null,
    jugadas: registro.medias ?? Math.floor((registro.tcn?.length ?? 0) / 2),
    fen: registro.fen ?? null,
    previa: propio.result === 'stalemate' ? antesDelFinal(registro.pgn) : null,
  };
}

const finDelMes = (mes) => {
  const [anio, numero] = mes.split('/').map(Number);
  return Date.UTC(anio, numero, 1);
};
const cerrado = (mes, guardado, margen) => guardado !== undefined && guardado.bajado > finDelMes(mes) + margen;

export class Historial {
  constructor({ almacen, buscar = fetch, reloj = Date.now }) {
    this.almacen = almacen;
    this.buscar = buscar;
    this.reloj = reloj;
    this.trabajos = new Map();
  }

  ruta(usuario) {
    return this.almacen.ruta(usuario, 'historial.json');
  }

  async leer(usuario) {
    const guardado = await this.almacen.leer(this.ruta(usuario), null);
    return guardado?.version === VERSION ? guardado : { version: VERSION, meses: {} };
  }

  async consultar(usuario) {
    const { activo = false, hechos = 0, total = 0, error = null } = this.trabajos.get(usuario.toLowerCase()) ?? {};
    const { meses, completo = false } = await this.leer(usuario);
    return {
      avance: { activo, hechos, total, error, completo },
      partidas: Object.values(meses).flatMap(({ partidas }) => partidas).toSorted((a, b) => a.fecha - b.fecha),
    };
  }

  anterior(usuario, momento) {
    const trabajo = this.trabajos.get(usuario.toLowerCase());
    return Boolean(trabajo && !trabajo.activo && trabajo.terminado < momento);
  }

  actualizar(usuario, { urgente = false } = {}) {
    const clave = usuario.toLowerCase();
    const actual = this.trabajos.get(clave);
    if (actual?.activo) return actual.promesa;
    if (actual && !urgente && Date.now() - actual.terminado < DESCANSO_MS) return Promise.resolve();
    const trabajo = { activo: true, hechos: 0, total: 0, error: null };
    this.trabajos.set(clave, trabajo);
    trabajo.promesa = this.sincronizar(clave, trabajo).catch((error) => {
      trabajo.error = error instanceof ErrorSitio ? error.message : 'Your full history could not be updated. Try again.';
      if (!(error instanceof ErrorSitio)) console.error(error);
    }).finally(() => Object.assign(trabajo, { activo: false, terminado: Date.now() }));
    return trabajo.promesa;
  }

  async sincronizar(usuario, trabajo) {
    const historial = await this.leer(usuario);
    const meses = await descargarMeses(usuario, this.buscar);
    const pendientes = meses.filter((mes) => !cerrado(mes, historial.meses[mes], margenDe(usuario))).toReversed();
    const traer = abrirMeses(usuario, pendientes, this.buscar);
    let fallo = null;
    trabajo.total = pendientes.length;
    for (const mes of pendientes) {
      const bajado = this.reloj();
      try {
        const registros = await traer(mes);
        historial.meses[mes] = { bajado, partidas: registros.map((registro) => resumirPartida(registro, nombreDe(usuario))).filter(Boolean) };
      } catch (error) {
        if (!(error instanceof ErrorSitio) || error.pasajero) throw error;
        fallo = error;
        continue;
      }
      historial.completo = meses.every((otro) => historial.meses[otro]);
      await this.almacen.escribir(this.ruta(usuario), historial);
      trabajo.hechos += 1;
    }
    if (fallo) throw fallo;
  }
}
