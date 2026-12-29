import { VERSION, construirAnalisis, evaluarPartida } from './analisis.js';
import { ErrorChesscom, descargarPartidas } from './chesscom.js';
import { leerPartida, separarPgn } from './partida.js';

const PARTIDAS_SIMULTANEAS = 2;

export class Entrenador {
  constructor({ almacen, motor, buscar = fetch }) {
    this.almacen = almacen;
    this.motor = motor;
    this.buscar = buscar;
    this.trabajos = new Map();
  }

  estado(usuario) {
    const trabajo = this.trabajos.get(usuario.toLowerCase());
    if (!trabajo) return { etapa: 'libre' };
    const { promesa, ...publico } = trabajo;
    return publico;
  }

  iniciar(usuario, { limite = 30, pgn = null } = {}) {
    const clave = usuario.toLowerCase();
    const actual = this.trabajos.get(clave);
    if (actual && ['descargando', 'analizando'].includes(actual.etapa)) return actual.promesa;
    const trabajo = { etapa: 'descargando', hechas: 0, total: 0, avance: 0, omitidas: 0, error: null };
    this.trabajos.set(clave, trabajo);
    trabajo.promesa = this.trabajar(usuario, trabajo, { limite, pgn }).catch((error) => {
      trabajo.etapa = 'error';
      trabajo.error = error instanceof ErrorChesscom ? error.message : 'Algo falló durante el análisis. Intenta de nuevo.';
      if (!(error instanceof ErrorChesscom)) console.error(error);
    });
    return trabajo.promesa;
  }

  async vigentes(usuario) {
    const ids = new Set();
    for (const { id, version } of await this.almacen.analisis(usuario)) {
      if (version !== VERSION) {
        const crudo = await this.almacen.crudo(usuario, id);
        if (!crudo) continue;
        await this.almacen.guardarPartida(usuario, construirAnalisis(crudo.partida, crudo.evaluaciones));
      }
      ids.add(id);
    }
    return ids;
  }

  async trabajar(usuario, trabajo, { limite, pgn }) {
    const registros = pgn ? separarPgn(pgn).slice(0, limite) : await descargarPartidas(usuario, limite, this.buscar);
    const partidas = [];
    for (const registro of registros) {
      const partida = intentar(() => leerPartida(registro, usuario));
      if (partida) partidas.push(partida);
      else trabajo.omitidas += 1;
    }
    if (!partidas.length) {
      throw new ErrorChesscom(pgn ? 'El archivo no trae partidas terminadas de ese usuario.' : 'Ese usuario no tiene partidas de ajedrez clásico terminadas.');
    }
    const conocidas = await this.vigentes(usuario);
    const nuevas = partidas.filter(({ id }) => !conocidas.has(id));
    const posiciones = nuevas.reduce((suma, { jugadas }) => suma + jugadas.length + 1, 0);
    let listas = 0;
    Object.assign(trabajo, { etapa: 'analizando', total: partidas.length, hechas: partidas.length - nuevas.length, nuevas: nuevas.length });
    const cola = nuevas.values();
    const trabajador = async () => {
      for (const partida of cola) {
        const evaluaciones = await evaluarPartida(partida, this.motor, () => {
          listas += 1;
          trabajo.avance = Math.round((100 * listas) / posiciones);
        });
        await this.almacen.guardarCrudo(usuario, partida.id, { partida, evaluaciones });
        await this.almacen.guardarPartida(usuario, construirAnalisis(partida, evaluaciones));
        trabajo.hechas += 1;
      }
    };
    await Promise.all(Array.from({ length: PARTIDAS_SIMULTANEAS }, trabajador));
    Object.assign(trabajo, { etapa: 'listo', avance: 100 });
  }
}

function intentar(accion) {
  try {
    return accion();
  } catch {
    return null;
  }
}
