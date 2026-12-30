const MINIMO = 40;
const CLARO = 2.5;
const PAUSA_MS = 3_600_000;
const PERDIDAS_SEGUIDAS = 2;
const PARTIDAS_DE_CALENTAMIENTO = 5;

const FRANJAS = [
  { clave: 'manana', desde: 6, nombre: 'Morning', horas: '6am to 12pm', cuando: 'in the morning' },
  { clave: 'tarde', desde: 12, nombre: 'Afternoon', horas: '12pm to 6pm', cuando: 'in the afternoon' },
  { clave: 'noche', desde: 18, nombre: 'Evening', horas: '6pm to 12am', cuando: 'in the evening' },
  { clave: 'madrugada', desde: 0, nombre: 'Late night', horas: '12am to 6am', cuando: 'late at night' },
];

const numero = (valor) => valor.toLocaleString('en-US');
const esperado = ({ rating, ratingRival }) => 1 / (1 + 10 ** ((ratingRival - rating) / 400));

function sumar(partidas) {
  const suma = { cuantas: partidas.length, puntos: 0, esperados: 0, varianza: 0 };
  for (const partida of partidas) {
    const probable = esperado(partida);
    suma.puntos += partida.resultado;
    suma.esperados += probable;
    suma.varianza += probable * (1 - probable);
  }
  return suma;
}

function comparar(partidas, pertenece) {
  const dentro = sumar(partidas.filter(pertenece));
  const fuera = sumar(partidas.filter((partida, i) => !pertenece(partida, i)));
  const base = { partidas: dentro.cuantas, puntaje: null, usual: null, diferencia: null, margen: null, estado: 'pocas' };
  if (dentro.cuantas < MINIMO || fuera.cuantas < MINIMO) return base;
  const ajuste = (fuera.puntos - fuera.esperados) / fuera.cuantas;
  const diferencia = (dentro.puntos - dentro.esperados) / dentro.cuantas - ajuste;
  const error = Math.sqrt(dentro.varianza / dentro.cuantas ** 2 + fuera.varianza / fuera.cuantas ** 2);
  const margen = CLARO * error;
  const puntaje = Math.round((dentro.puntos / dentro.cuantas) * 100);
  const usual = Math.min(100, Math.max(0, Math.round((dentro.puntos / dentro.cuantas - diferencia) * 100)));
  const claro = Math.abs(diferencia) >= margen && margen > 0;
  return { ...base, puntaje, usual, diferencia, margen, estado: claro ? (diferencia > 0 ? 'mejor' : 'peor') : 'normal' };
}

function marcarSesiones(partidas) {
  const trasPerder = new Set();
  const alargadas = new Set();
  let anterior = null;
  let perdidas = 0;
  let orden = 0;
  for (const partida of partidas) {
    if (anterior === null || partida.fecha - anterior >= PAUSA_MS) {
      perdidas = 0;
      orden = 0;
    }
    if (perdidas >= PERDIDAS_SEGUIDAS) trasPerder.add(partida);
    if (orden >= PARTIDAS_DE_CALENTAMIENTO) alargadas.add(partida);
    perdidas = partida.resultado === 0 ? perdidas + 1 : 0;
    orden += 1;
    anterior = partida.fecha;
  }
  return { trasPerder, alargadas };
}

const detalle = ({ partidas, puntaje, usual }, cuales) => `${numero(partidas)} games ${cuales}: you scored ${puntaje}%. You usually score ${usual}% against players like these.`;

function contarRachas(partidas) {
  const { trasPerder, alargadas } = marcarSesiones(partidas);
  const perder = comparar(partidas, (partida) => trasPerder.has(partida));
  const seguir = comparar(partidas, (partida) => alargadas.has(partida));
  const claras = [];
  if (perder.estado === 'peor') claras.push({ texto: 'Stop after two losses in a row.', detalle: detalle(perder, 'came right after two losses') });
  if (perder.estado === 'mejor') claras.push({ texto: 'You bounce back well after two losses in a row.', detalle: detalle(perder, 'came right after two losses') });
  if (seguir.estado === 'peor') claras.push({ texto: 'Take a break after five games in one sitting.', detalle: detalle(seguir, 'came after the fifth') });
  if (seguir.estado === 'mejor') claras.push({ texto: 'You get stronger after five games in one sitting.', detalle: detalle(seguir, 'came after the fifth') });
  if (claras.length) return claras;
  const sabePerder = perder.estado === 'normal';
  const sabeSeguir = seguir.estado === 'normal';
  if (sabePerder && sabeSeguir) return [{ texto: 'Losing streaks and long sittings don\'t clearly hurt you.', detalle: `Checked ${numero(perder.partidas)} games after two losses in a row, and ${numero(seguir.partidas)} after five games in one sitting.` }];
  if (sabePerder) return [{ texto: 'Two losses in a row don\'t clearly hurt your next game.', detalle: `Checked ${numero(perder.partidas)} games that came right after two losses.` }];
  if (sabeSeguir) return [{ texto: 'Long sittings don\'t clearly hurt you.', detalle: `Checked ${numero(seguir.partidas)} games that came after your fifth in a row.` }];
  return [{ texto: 'Too few losing streaks or long sittings to judge yet.', detalle: null }];
}

function dictaminar(total, franjas) {
  if (total < MINIMO) {
    const faltan = MINIMO - total;
    return { titular: `Play ${faltan} more ${faltan === 1 ? 'game' : 'games'} to find your best time.`, consejo: 'With only a few games, luck looks like a pattern.' };
  }
  const extrema = (estado) => franjas.filter((franja) => franja.estado === estado).toSorted((a, b) => Math.abs(b.diferencia / b.margen) - Math.abs(a.diferencia / a.margen))[0];
  const cuando = ({ clave }) => FRANJAS.find((franja) => franja.clave === clave).cuando;
  const peor = extrema('peor');
  if (peor) return { titular: `You score less ${cuando(peor)}.`, consejo: 'Play your rated games at other times.' };
  const mejor = extrema('mejor');
  if (mejor) return { titular: `You score more ${cuando(mejor)}.`, consejo: 'Save your rated games for then.' };
  if (franjas.every(({ estado }) => estado === 'pocas')) return { titular: 'Too early to compare times of day.', consejo: 'I need 40 games at one time and 40 at other times.' };
  return { titular: 'No time of day is clearly better or worse for you.', consejo: 'Play when you feel fresh.' };
}

export function armarMomentos(partidas, _usuario, { zona } = {}) {
  const reloj = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: zona });
  const validas = partidas.filter(({ ritmo, rating, ratingRival }) => ritmo !== 'diaria' && rating > 0 && ratingRival > 0).toSorted((a, b) => a.fecha - b.fecha);
  const claves = new Map(validas.map((partida) => {
    const hora = Number(reloj.format(partida.fecha));
    return [partida, FRANJAS.findLast(({ desde }) => desde === Math.floor(hora / 6) * 6).clave];
  }));
  const franjas = FRANJAS.map(({ clave, nombre, horas }) => ({ clave, nombre, horas, ...comparar(validas, (partida) => claves.get(partida) === clave) }));
  return {
    total: validas.length,
    veredicto: dictaminar(validas.length, franjas),
    franjas: validas.length < MINIMO ? [] : franjas,
    rachas: validas.length < MINIMO ? [] : contarRachas(validas),
  };
}
