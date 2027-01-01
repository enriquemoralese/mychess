import { Chess } from 'chess.js';
import { UMBRAL, aciertoDestacado, calificarRespuesta, construirAnalisis, medir } from './analisis.js';
import { comentar } from './comentar.js';
import { faseDe, precisionDe, probabilidad } from './evaluacion.js';
import { moverUci } from './notacion.js';
import { TEMAS } from './temas.js';

export const CALIDAD = 1;
const BARRIDO = { nodos: 250_000, lineas: 3, conHondura: true };
const LUPA = { nodos: 800_000, lineas: 3, conHondura: true };
const SONDEO = { nodos: 500_000, lineas: 3, conHondura: true, urgente: true };
const DISCUTIBLE = 2;
const EN_PELEA = 45;
const MOMENTOS = 5;
const MATE_CORTO = 2;
const MINIMO_FASE = 3;
const RECORDADAS = 300;

const PROBLEMAS = { ...Object.fromEntries(Object.entries(TEMAS).map(([tema, { nombre }]) => [tema, nombre])), tactica_recibida: 'Allowed tactics' };

const redondear = (valor) => Math.round(valor * 10) / 10;
const media = (valores) => (valores.length ? redondear(valores.reduce((suma, valor) => suma + valor, 0) / valores.length) : null);
const turnoDe = (fen) => fen.split(' ')[1];
const medioTurno = (fen) => (Number(fen.split(' ')[5]) - 1) * 2 + (turnoDe(fen) === 'b' ? 1 : 0);
const opuesta = (valor) => (valor === null ? null : 0 - valor);

export function desdeBlancas(fen, lineas) {
  const blancas = turnoDe(fen) === 'w';
  return lineas.map(({ cp, mate, pv, hondura }) => ({ cp: blancas ? cp : opuesta(cp), mate: blancas ? mate : opuesta(mate), pv, hondura }));
}

export const probBlancas = (fen, [linea]) => redondear(turnoDe(fen) === 'w' ? probabilidad(linea) : 100 - probabilidad(linea));

export async function evaluarAFondo(partida, { ligero, hondo }, avisar = () => {}) {
  const posiciones = [partida.jugadas[0].antes, ...partida.jugadas.map(({ despues }) => despues)];
  let total = posiciones.length;
  let hechas = 0;
  const mirar = async (motor, n, limites) => {
    const lineas = await motor.analizar(posiciones[n], limites);
    hechas += 1;
    avisar(hechas, total);
    return lineas;
  };
  const evaluaciones = await Promise.all(posiciones.map((_, n) => mirar(ligero, n, BARRIDO)));
  const dudosas = new Set(partida.jugadas.flatMap((jugada) => {
    const medida = medir(jugada, evaluaciones[jugada.n], evaluaciones[jugada.n + 1]);
    return medida.perdida >= DISCUTIBLE || aciertoDestacado(partida, jugada, medida, evaluaciones[jugada.n]) !== null ? [jugada.n, jugada.n + 1] : [];
  }));
  total += dudosas.size;
  await Promise.all([...dudosas].map(async (n) => {
    evaluaciones[n] = await mirar(hondo, n, LUPA);
  }));
  return evaluaciones;
}

function ladoDe(color, jugadas) {
  const suyas = jugadas.filter((jugada) => jugada.color === color);
  const chances = jugadas.slice(1).filter((jugada, i) => jugada.color === color && jugadas[i].seria);
  const temas = Object.entries(Object.groupBy(suyas.filter(({ comentario }) => comentario.tema), ({ comentario }) => comentario.tema))
    .map(([tema, lista]) => ({ tema, nombre: PROBLEMAS[tema], veces: lista.length, costo: lista.reduce((suma, { perdida }) => suma + perdida, 0) }))
    .toSorted((a, b) => b.costo - a.costo);
  const enFase = (fase) => suyas.filter((jugada) => jugada.fase === fase).map(({ perdida }) => precisionDe(perdida));
  return {
    precision: media(suyas.map(({ perdida }) => precisionDe(perdida))),
    fases: Object.fromEntries(['apertura', 'medio', 'final'].map((fase) => [fase, enFase(fase).length >= MINIMO_FASE ? media(enFase(fase)) : null])),
    clases: Object.fromEntries(Object.entries(Object.groupBy(suyas, ({ clase }) => clase)).map(([clase, lista]) => [clase, lista.length])),
    oportunidades: { total: chances.length, tomadas: chances.filter(({ perdida, seria }) => !seria && perdida < UMBRAL.imprecision).length },
    segundos: media(suyas.map(({ gastado }) => gastado).filter((gastado) => gastado !== null)),
    problema: temas[0] ?? null,
  };
}

export function decisivaDe({ color, resultado }, jugadas, inicial) {
  if (resultado === 0.5) return null;
  const pierde = (resultado === 1) === (color === 'w') ? 'b' : 'w';
  const suya = (blancas) => (pierde === 'w' ? blancas : 100 - blancas);
  const posiciones = [inicial, ...jugadas.map(({ blancas }) => blancas)].map(suya);
  const cruce = posiciones.findLastIndex((valor) => valor >= EN_PELEA);
  if (cruce === jugadas.length) return { n: null, propia: pierde === color, chance: Math.round(posiciones.at(-1)) };
  const candidatas = jugadas.slice(Math.max(0, cruce)).filter((jugada) => jugada.color === pierde && jugada.perdida >= UMBRAL.imprecision);
  if (!candidatas.length) return null;
  const { n } = candidatas.reduce((mayor, jugada) => (jugada.perdida > mayor.perdida ? jugada : mayor));
  return { n, propia: pierde === color };
}

export function armarRevision(partida, evaluaciones) {
  const { jugadas: base, errores: _, aciertos: __, ...datos } = construirAnalisis(partida, evaluaciones);
  const inicial = probBlancas(partida.jugadas[0].antes, evaluaciones[0]);
  const marcadas = base.map((jugada, n) => {
    const [[mejor], [respuesta]] = [evaluaciones[n], evaluaciones[n + 1]];
    const regalaMate = jugada.clase !== 'mejor' && respuesta.mate > 0 && respuesta.mate <= MATE_CORTO && !(mejor.mate < 0);
    const dejaMate = jugada.perdida >= UMBRAL.imprecision && mejor.mate > 0 && mejor.mate <= MATE_CORTO && !(respuesta.mate <= 0 && respuesta.mate !== null);
    return { ...jugada, clase: regalaMate ? 'grave' : jugada.clase, seria: regalaMate || dejaMate || jugada.perdida >= UMBRAL.error };
  });
  const jugadas = marcadas.map((jugada, n) => {
    const original = partida.jugadas[n];
    const [antes, despues] = [evaluaciones[n], evaluaciones[n + 1]];
    const medida = medir(original, antes, despues);
    const fase = faseDe(original.antes, medioTurno(original.antes));
    const momento = { antes: original.antes, uci: original.uci, san: original.san, color: original.color, numero: medioTurno(original.antes), mejor: antes[0], respuesta: despues[0], segunda: antes[1], ...medida };
    const comentario = comentar(momento, { jugada, siguiente: marcadas[n + 1], propia: jugada.color === partida.color, ventaja: aciertoDestacado(partida, original, medida, antes) });
    return { ...jugada, fase, comentario };
  });
  const momentos = jugadas.filter(({ seria }) => seria).toSorted((a, b) => b.perdida - a.perdida).slice(0, MOMENTOS).map(({ n }) => n).toSorted((a, b) => a - b);
  const honduras = evaluaciones.map(([linea]) => linea?.hondura ?? 0).filter((hondura) => hondura > 0 && hondura < 100).toSorted((a, b) => a - b);
  const lados = { w: ladoDe('w', jugadas), b: ladoDe('b', jugadas) };
  const problema = lados[partida.color].problema?.tema;
  return {
    ...datos,
    precision: lados[partida.color].precision,
    bot: partida.bot ?? null,
    inicial,
    hondura: honduras[Math.floor(honduras.length / 2)] ?? null,
    jugadas,
    lineas: evaluaciones.map((lineas, n) => desdeBlancas(n ? partida.jugadas[n - 1].despues : partida.jugadas[0].antes, lineas)),
    lados,
    momentos,
    decisiva: decisivaDe(partida, jugadas, inicial),
    habito: problema ? { tema: problema, texto: TEMAS[problema].habito } : null,
  };
}

export class Revisor {
  constructor({ almacen, ligero, hondo }) {
    this.almacen = almacen;
    this.ligero = ligero;
    this.hondo = hondo;
    this.trabajos = new Map();
    this.vistas = new Map();
  }

  async partida(usuario, id) {
    return (await this.almacen.crudo(usuario, id))?.partida ?? this.almacen.partidaDeBot(usuario, id);
  }

  async ver(usuario, id) {
    const trabajo = this.trabajos.get(`${usuario}/${id}`);
    if (trabajo) return { ...trabajo };
    const guardada = await this.almacen.revision(usuario, id);
    if (guardada?.calidad !== CALIDAD) return { etapa: 'libre' };
    return { etapa: 'lista', revision: armarRevision(await this.partida(usuario, id), guardada.evaluaciones) };
  }

  async iniciar(usuario, id) {
    const clave = `${usuario}/${id}`;
    const previo = this.trabajos.get(clave);
    if (previo?.etapa === 'analizando') return { ...previo };
    const trabajo = { etapa: 'analizando', hechas: 0, total: 0 };
    this.trabajos.set(clave, trabajo);
    this.trabajar(usuario, id, trabajo).then(() => this.trabajos.delete(clave), (error) => {
      trabajo.etapa = 'error';
      console.error(error);
    });
    return { ...trabajo };
  }

  async trabajar(usuario, id, trabajo) {
    const guardada = await this.almacen.revision(usuario, id);
    if (guardada?.calidad === CALIDAD) return;
    const partida = await this.partida(usuario, id);
    const evaluaciones = await evaluarAFondo(partida, this, (hechas, total) => Object.assign(trabajo, { hechas, total }));
    const { precision, jugadas } = armarRevision(partida, evaluaciones);
    const errores = jugadas.filter(({ color, seria }) => color === partida.color && seria).length;
    await this.almacen.guardarRevision(usuario, id, { calidad: CALIDAD, precision, errores, evaluaciones });
  }

  mirar(fen) {
    if (!this.vistas.has(fen)) {
      const promesa = this.hondo.analizar(fen, SONDEO);
      this.vistas.set(fen, promesa);
      promesa.catch(() => this.vistas.delete(fen));
      if (this.vistas.size > RECORDADAS) this.vistas.delete(this.vistas.keys().next().value);
    }
    return this.vistas.get(fen);
  }

  async sondear(fen, uci) {
    const jugada = moverUci(new Chess(fen), uci);
    const [antes, despues] = await Promise.all([this.mirar(fen), this.mirar(jugada.after)]);
    const mejor = moverUci(new Chess(fen), antes[0].pv[0]);
    return { ...calificarRespuesta(jugada.lan, antes, despues), mejor: mejor.san, lineas: desdeBlancas(jugada.after, despues), blancas: probBlancas(jugada.after, despues) };
  }
}
