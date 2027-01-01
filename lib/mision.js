import { armarLeccion } from './panel.js';
import { patronDe } from './patrones.js';
import { TEMAS } from './temas.js';

export const RACHA = 5;
const PRACTICA = 3;
const RECIENTES = 30;
const JUGADAS_MINIMAS = 10;
const SIN_MISION = { actual: null, logros: [] };

const porCosto = (errores) => errores.toSorted((a, b) => b.perdida - a.perdida);
const peorDe = (errores) => porCosto(errores)[0];

const recientes = (analisis) => analisis.toSorted((a, b) => b.fecha - a.fecha).slice(0, RECIENTES);

function personalizar(analisis, { actual, logros }, tema) {
  if (tema !== 'colgada') return null;
  const superada = Math.max(...logros.filter((logro) => logro.tema === tema).map(({ fecha }) => fecha));
  const vigentes = analisis.filter(({ fecha }) => fecha > superada && fecha <= (actual?.desde ?? fecha));
  const errores = recientes(vigentes).flatMap((partida) => partida.errores).filter((error) => error.tema === tema);
  const patron = patronDe(errores);
  return patron && { ...patron, ejemplo: peorDe(errores.filter(patron.cumple)) };
}

function puntuar(analisis, logros) {
  const partidas = recientes(analisis);
  const superado = Object.fromEntries(logros.map(({ tema, fecha }) => [tema, fecha]));
  const temas = new Map();
  for (const { fecha, resultado, errores } of partidas) {
    const peor = resultado === 0 ? peorDe(errores) : null;
    for (const error of errores) {
      if (fecha <= (superado[error.tema] ?? Number.NEGATIVE_INFINITY)) continue;
      const cuenta = temas.get(error.tema) ?? { tema: error.tema, decisivas: 0, costo: 0, ejemplo: error };
      cuenta.costo += error.perdida;
      if (error === peor) cuenta.decisivas += 1;
      if (error.perdida > cuenta.ejemplo.perdida) cuenta.ejemplo = error;
      temas.set(error.tema, cuenta);
    }
  }
  return {
    derrotas: partidas.filter(({ resultado }) => resultado === 0).length,
    revisadas: partidas.length,
    temas: [...temas.values()].toSorted((a, b) => b.decisivas - a.decisivas || b.costo - a.costo),
  };
}

function cuenta(partida, tema) {
  const propias = partida.jugadas.filter(({ color }) => color === partida.color);
  return propias.length >= JUGADAS_MINIMAS && (tema !== 'final' || propias.some(({ fase }) => fase === 'final'));
}

function seguir(analisis, { tema, desde }, fichas) {
  const jugadas = analisis.filter((partida) => partida.fecha > desde && cuenta(partida, tema)).toSorted((a, b) => a.fecha - b.fecha);
  let racha = 0;
  let fallo = null;
  for (const partida of jugadas) {
    const errores = partida.errores.filter((error) => error.tema === tema);
    racha = errores.length ? 0 : racha + 1;
    fallo = errores.length ? { partida: partida.id, rival: partida.rival, errores: porCosto(errores).slice(0, PRACTICA) } : null;
    if (racha === RACHA) return { etapa: 'lograda', racha, jugadas: jugadas.length, fallo: null, fecha: partida.fecha };
  }
  const porCorregir = fallo?.errores.some(({ id }) => !fichas[id]);
  return { etapa: porCorregir ? 'corregir' : 'juego', racha, jugadas: jugadas.length, fallo: porCorregir ? fallo : null };
}

const practicadas = (analisis, tema, hoy) => analisis.flatMap(({ errores }) => errores).filter((error) => error.tema === tema && hoy.includes(error.id));

export function armarMision(analisis, estado, fichas, hoy = []) {
  const { actual, logros } = estado ?? SIN_MISION;
  const { temas, derrotas, revisadas } = puntuar(analisis, actual ? [] : logros);
  const elegido = actual ? temas.find(({ tema }) => tema === actual.tema) : temas[0];
  const tema = actual?.tema ?? elegido?.tema;
  if (!tema) return null;
  const { mision, regla, meta, desliz } = TEMAS[tema];
  const patron = personalizar(analisis, estado ?? SIN_MISION, tema);
  const avance = actual ? seguir(analisis, actual, fichas) : { etapa: 'practica', racha: 0, jugadas: 0, fallo: null };
  return {
    tema, titulo: mision, regla: patron?.regla ?? regla, dato: patron?.dato ?? null, meta, desliz, derrotas, revisadas, total: RACHA, logros: logros.length,
    decisivas: elegido?.decisivas ?? 0,
    faltan: actual ? 0 : PRACTICA - Math.min(PRACTICA - 1, practicadas(analisis, tema, hoy).length),
    practica: PRACTICA,
    ...avance,
    fallo: avance.fallo && { rival: avance.fallo.rival },
    ejemplo: (avance.fallo ? peorDe(avance.fallo.errores) : (patron?.ejemplo ?? elegido?.ejemplo))?.id ?? null,
  };
}

export function encaminar(mision, { ultima, revisadas, contraBots, retador, desde }) {
  if (!mision) return null;
  const derrota = ultima?.resultado === 0 && !revisadas.has(ultima.id) ? { id: ultima.id, rival: ultima.rival } : null;
  const hecho = desde !== null && contraBots.some(({ bot, fecha }) => bot === 'weakness' && fecha >= desde);
  const ensayo = retador && (hecho || mision.etapa !== 'lograda') ? { nombre: retador, hecho } : null;
  const enJuego = derrota ? 'derrota' : ensayo && !ensayo.hecho ? 'ensayo' : 'jugar';
  return { ...mision, derrota, ensayo, nemesis: retador ?? null, paso: mision.etapa === 'juego' ? enJuego : mision.etapa };
}

export function armarPractica(analisis, estado, fichas, tema, hoy = []) {
  const actual = estado?.actual;
  const fallo = actual && seguir(analisis, actual, fichas).fallo;
  const elegido = actual?.tema ?? tema ?? armarMision(analisis, estado, fichas)?.tema;
  const patron = personalizar(analisis, estado ?? SIN_MISION, elegido);
  if (fallo) return { ...TEMAS[elegido], tema: elegido, regla: patron?.regla ?? TEMAS[elegido].regla, ejercicios: fallo.errores, hechas: 0 };
  const vistas = actual ? [] : practicadas(analisis, elegido, hoy).map(({ id }) => id);
  const hechas = Math.min(PRACTICA - 1, vistas.length);
  const completa = armarLeccion(analisis, fichas, elegido, PRACTICA + vistas.length, patron?.cumple);
  const nuevos = completa?.ejercicios.filter(({ id }) => !vistas.includes(id)) ?? [];
  const practica = completa && { ...completa, hechas: nuevos.length ? hechas : 0, ejercicios: (nuevos.length ? nuevos : completa.ejercicios).slice(0, PRACTICA - hechas) };
  return practica && { ...practica, regla: patron?.regla ?? practica.regla };
}

export function comenzar(estado, tema, ahora) {
  const previo = estado ?? SIN_MISION;
  return previo.actual ? previo : { ...previo, actual: { tema, desde: ahora } };
}

export function superar(estado, analisis, fichas) {
  const avance = estado?.actual && seguir(analisis, estado.actual, fichas);
  if (avance?.etapa !== 'lograda') return estado ?? SIN_MISION;
  return { actual: null, logros: [...estado.logros, { tema: estado.actual.tema, fecha: avance.fecha }] };
}
