import { medirHabilidades } from './habilidades.js';
import { dominado, pendientes } from './repaso.js';
import { TEMAS } from './temas.js';

const suma = (lista, valor) => lista.reduce((total, elemento) => total + valor(elemento), 0);
const redondear = (numero, decimales = 2) => Number(numero.toFixed(decimales));
const PRISA_SEGUNDOS = 3;
const MINIMO_TENDENCIA = 10;
const MINIMO_CASOS = 4;

const MISMA_FAMILIA = { 'Giuoco Piano Game': 'Italian Game', 'Closed Sicilian Defense': 'Sicilian Defense' };

export function familiaApertura(nombre) {
  const familia = nombre.match(/^.*?\b(Defense|Opening|Game|Gambit|Attack|System|Variation|Defence)\b/)?.[0] ?? nombre;
  return MISMA_FAMILIA[familia] ?? familia;
}

function fugasDe(partidas) {
  const mitad = Math.floor(partidas.length / 2);
  const recientes = new Set(partidas.slice(0, mitad).map(({ id }) => id));
  const errores = partidas.flatMap((partida) => partida.errores);
  const grupos = Map.groupBy(errores, ({ tema }) => tema);
  return [...grupos]
    .map(([tema, lista]) => {
      const reciente = suma(lista.filter((error) => recientes.has(error.partida)), ({ perdida }) => perdida) / 100;
      const anterior = suma(lista, ({ perdida }) => perdida) / 100 - reciente;
      const cambio = partidas.length >= MINIMO_TENDENCIA && lista.length >= MINIMO_CASOS ? reciente / mitad - anterior / (partidas.length - mitad) : null;
      return {
        tema,
        ...TEMAS[tema],
        costo: redondear(suma(lista, ({ perdida }) => perdida) / 100 / partidas.length),
        veces: lista.length,
        partidas: new Set(lista.map(({ partida }) => partida)).size,
        cambio: cambio === null ? null : redondear(cambio),
        ejemplo: lista.toSorted((a, b) => b.perdida - a.perdida)[0].id,
      };
    })
    .toSorted((a, b) => b.costo - a.costo);
}

const FALLAS = new Set(['error', 'grave', 'omision']);
const fallida = ({ clase }) => FALLAS.has(clase);

const tasa = (jugadas) => ({
  jugadas: jugadas.length,
  errores: jugadas.filter(fallida).length,
  porCien: jugadas.length ? redondear((100 * jugadas.filter(fallida).length) / jugadas.length, 1) : null,
});

function contextoDe(partidas) {
  const propias = partidas.flatMap((partida) => partida.jugadas.filter(({ color }) => color === partida.color));
  const conReloj = propias.filter(({ reloj }) => reloj !== null);
  const errores = partidas.flatMap((partida) => partida.errores).filter(({ gastado }) => gastado !== null);
  const conTiempo = errores.filter(({ apuro }) => !apuro);
  return {
    fases: ['apertura', 'medio', 'final'].map((fase) => ({ fase, ...tasa(propias.filter((jugada) => jugada.fase === fase)) })),
    reloj: {
      apuro: tasa(conReloj.filter(({ apuro }) => apuro)),
      tranquilo: tasa(conReloj.filter(({ apuro }) => !apuro)),
    },
    prisa: { total: conTiempo.length, rapidas: conTiempo.filter(({ gastado }) => gastado < PRISA_SEGUNDOS).length, segundos: PRISA_SEGUNDOS },
  };
}

function aperturasDe(partidas) {
  const grupos = Map.groupBy(partidas, ({ apertura, color }) => `${color}|${familiaApertura(apertura)}`);
  return [...grupos]
    .map(([clave, lista]) => ({
      color: clave[0],
      nombre: clave.slice(2),
      partidas: lista.length,
      puntaje: Math.round((100 * suma(lista, ({ resultado }) => resultado)) / lista.length),
      precision: redondear(suma(lista, ({ precision }) => precision) / lista.length, 1),
    }))
    .toSorted((a, b) => b.partidas - a.partidas || b.puntaje - a.puntaje)
    .slice(0, 8);
}

const tarjeta = ({ id, partida, n, rival, fecha, color, antes, uci, san, tema, perdida, ventaja, falla, texto, ideal }) => ({
  id, partida, n, rival, fecha, color, antes, uci, san, tema, perdida, ventaja, texto: falla ?? texto, mejor: ideal[0],
});

export function resumir(usuario, analisis, fichas, ahora) {
  const partidas = analisis.toSorted((a, b) => b.fecha - a.fecha);
  if (!partidas.length) return { usuario, partidas: [] };
  const errores = partidas.flatMap((partida) => partida.errores);
  const aciertos = partidas.flatMap((partida) => partida.aciertos);
  const ritmos = [...Map.groupBy(partidas, ({ ritmo }) => ritmo)].toSorted((a, b) => b[1].length - a[1].length);
  const [ritmo, delRitmo] = ritmos[0];
  return {
    usuario: partidas[0].usuario,
    ritmo,
    rating: delRitmo[0].rating,
    serie: delRitmo.toReversed().map(({ id, fecha, rating, precision, rival, resultado }) => ({ id, fecha, rating, precision, rival, resultado })),
    marca: {
      ganadas: partidas.filter(({ resultado }) => resultado === 1).length,
      tablas: partidas.filter(({ resultado }) => resultado === 0.5).length,
      perdidas: partidas.filter(({ resultado }) => resultado === 0).length,
    },
    precision: redondear(suma(partidas, ({ precision }) => precision) / partidas.length, 1),
    fugas: fugasDe(partidas),
    contexto: contextoDe(partidas),
    habilidades: medirHabilidades(delRitmo, ritmo, delRitmo[0].rating),
    aperturas: aperturasDe(partidas),
    peores: errores.toSorted((a, b) => b.perdida - a.perdida).slice(0, 3).map(tarjeta),
    mejores: aciertos.toSorted((a, b) => b.ventaja - a.ventaja).slice(0, 3).map(tarjeta),
    repaso: {
      pendientes: pendientes(errores, fichas, ahora).length,
      dominados: errores.filter(({ id }) => dominado(fichas[id])).length,
      total: errores.length,
    },
    partidas: partidas.map(({ id, fecha, rival, ratingRival, color, resultado, ritmo: tipo, apertura, precision, errores: lista }) => ({
      id, fecha, rival, ratingRival, color, resultado, ritmo: tipo, apertura, precision, errores: lista.length,
    })),
  };
}

export function armarLeccion(analisis, fichas, tema, cantidad = 5, prefiere = () => false) {
  const errores = analisis.flatMap((partida) => partida.errores);
  const elegido = TEMAS[tema] ? tema : fugasDe(analisis)[0]?.tema;
  if (!elegido) return null;
  const candidatos = errores
    .filter((error) => error.tema === elegido)
    .toSorted((a, b) => Number(dominado(fichas[a.id])) - Number(dominado(fichas[b.id])) || Number(prefiere(b)) - Number(prefiere(a)) || (fichas[a.id]?.aciertos ?? 0) - (fichas[b.id]?.aciertos ?? 0) || b.perdida - a.perdida);
  const vistos = new Set();
  const variados = [
    ...candidatos.filter(({ partida }) => !vistos.has(partida) && vistos.add(partida)),
    ...candidatos,
  ];
  return {
    tema: elegido,
    ...TEMAS[elegido],
    veces: candidatos.length,
    partidas: new Set(candidatos.map(({ partida }) => partida)).size,
    total: analisis.length,
    ejercicios: [...new Set(variados)].slice(0, cantidad),
  };
}

export function conPreludio(ejercicios, analisis, jugadasPrevias = 4) {
  const porId = new Map(analisis.map((partida) => [partida.id, partida]));
  return ejercicios.map((ejercicio) => {
    const partida = porId.get(ejercicio.partida);
    const desde = Math.max(0, ejercicio.n - jugadasPrevias);
    return {
      ...ejercicio,
      inicio: desde === 0 ? partida.inicio : partida.jugadas[desde - 1].fen,
      preludio: partida.jugadas.slice(desde, ejercicio.n).map(({ uci, san, fen }) => ({ uci, san, fen })),
    };
  });
}
