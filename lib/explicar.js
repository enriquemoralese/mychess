import { Chess } from 'chess.js';
import { VALOR, defensoresDe, faseDe, gananciaEnLinea, materialDe, piezasAtacadas } from './evaluacion.js';
import { nombrar, partirUci, recorrerLinea } from './notacion.js';
import { FRASE_DEL_MODO, modoDeColgar } from './patrones.js';
import { TEMAS } from './temas.js';

const UMBRAL_MATERIAL = 2;
const RIVAL = { w: 'Black', b: 'White' };

export const puntos = (cantidad) => `${cantidad} ${cantidad === 1 ? 'point' : 'points'} of material`;
const contrario = (color) => (color === 'w' ? 'b' : 'w');

function cambioEnCasilla(antes, castigo, color) {
  const golpe = castigo[1];
  if (!golpe?.captura) return 0;
  const fin = castigo.findIndex((paso, i) => i > 1 && !(paso.captura && paso.hasta === golpe.hasta));
  if (fin === -1) return gananciaEnLinea(antes, castigo, color);
  return materialDe(castigo[fin - 1].fen, color) - materialDe(antes, color);
}

export function descifrar(momento) {
  const { antes, uci, color, mejor, respuesta, numero } = momento;
  const jugada = recorrerLinea(antes, [uci])[0];
  const castigo = [jugada, ...recorrerLinea(jugada.fen, respuesta.pv)];
  const ideal = recorrerLinea(antes, mejor.pv);
  const propia = gananciaEnLinea(antes, castigo, color);
  const posible = gananciaEnLinea(antes, ideal, color);
  const golpe = castigo[1] ?? null;
  const cambio = posible - propia;
  const cambiada = cambioEnCasilla(antes, castigo, color);

  let tema = 'plan';
  if (respuesta.mate !== null && respuesta.mate > 0 && !(mejor.mate !== null && mejor.mate < 0)) tema = 'mate_recibido';
  else if (mejor.mate !== null && mejor.mate > 0) tema = 'mate_perdido';
  else if (propia <= -UMBRAL_MATERIAL && cambio >= UMBRAL_MATERIAL) {
    tema = golpe?.captura && golpe.captura !== 'p' && cambiada <= -UMBRAL_MATERIAL ? 'colgada' : 'tactica_recibida';
  } else if (posible >= UMBRAL_MATERIAL && cambio >= UMBRAL_MATERIAL) tema = 'tactica_perdida';
  else if (cambio >= 1 && (propia < 0 || posible > 0)) tema = 'peon';
  else {
    const fase = faseDe(antes, numero);
    if (fase !== 'medio') tema = fase;
  }
  return { tema, jugada, castigo, ideal, propia, posible, golpe, cambiada };
}

function columnaAbierta(fen, columna) {
  const indice = 'abcdefgh'.indexOf(columna);
  return new Chess(fen).board().every((fila) => fila[indice]?.type !== 'p');
}

function esPasado(fen, casilla, color) {
  const columna = 'abcdefgh'.indexOf(casilla[0]);
  const fila = Number(casilla[1]);
  return !new Chess(fen).board().flat().some((pieza) => {
    if (pieza?.type !== 'p' || pieza.color === color) return false;
    const adelante = color === 'w' ? Number(pieza.square[1]) > fila : Number(pieza.square[1]) < fila;
    return adelante && Math.abs('abcdefgh'.indexOf(pieza.square[0]) - columna) <= 1;
  });
}

export function ideaDe(fen, uci) {
  const tablero = new Chess(fen);
  const jugada = tablero.move(partirUci(uci));
  const jaque = tablero.inCheck() ? ' with check' : '';
  if (tablero.isCheckmate()) return 'delivers mate';
  if (jugada.san.startsWith('O-O')) return 'castles and connects the rooks';
  if (jugada.promotion) return `promotes${jaque}`;
  if (jugada.captured) return `captures the ${nombrar(jugada.captured)} on ${jugada.to}${jaque}`;
  const objetivos = piezasAtacadas(jugada.after, jugada.to, jugada.color)
    .filter(({ type }) => type !== 'k')
    .toSorted((a, b) => VALOR[b.type] - VALOR[a.type]);
  const ataque = objetivos.length ? `attacks the ${nombrar(objetivos[0].type)} on ${objetivos[0].square}` : '';
  if (jaque) return ataque ? `gives check and ${ataque}` : 'gives check';
  if (ataque) return ataque;
  if (jugada.piece === 'p' && esPasado(jugada.after, jugada.to, jugada.color)) return 'pushes a passed pawn';
  if (jugada.piece === 'r' && jugada.from[0] !== jugada.to[0] && columnaAbierta(jugada.after, jugada.to[0])) return `takes the open ${jugada.to[0]}-file`;
  const casa = jugada.color === 'w' ? '1' : '8';
  if ('nb'.includes(jugada.piece) && jugada.from[1] === casa) return `develops the ${nombrar(jugada.piece)}`;
  if (jugada.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(jugada.to)) return 'takes space in the center';
  return null;
}

function amenazaDe(golpe, color) {
  if (!golpe) return '';
  const objetivos = piezasAtacadas(golpe.fen, golpe.hasta, contrario(color));
  if (objetivos.length < 2) return '';
  const [uno, dos] = objetivos.toSorted((a, b) => 'kqrbn'.indexOf(a.type) - 'kqrbn'.indexOf(b.type));
  return `, attacking your ${nombrar(uno.type)} and ${nombrar(dos.type)} at once`;
}

function balance(probabilidad) {
  if (probabilidad >= 60) return 'you keep an edge, though a smaller one';
  if (probabilidad >= 45) return 'the position is even';
  return 'your opponent is better';
}

function falla(datos, momento) {
  const { tema, jugada, castigo, propia, posible, golpe, cambiada } = datos;
  const rival = RIVAL[momento.color];
  const san = jugada.san;
  switch (tema) {
    case 'mate_recibido':
      return `${san} allows mate in ${momento.respuesta.mate}${golpe ? `, starting with ${golpe.san}` : ''}.`;
    case 'mate_perdido':
      return `You had mate in ${momento.mejor.mate} and ${san} let it go.`;
    case 'colgada': {
      const pieza = nombrar(golpe.captura);
      if (golpe.hasta === jugada.hasta) return `${san} puts your ${pieza} on ${golpe.hasta}, where ${rival} plays ${golpe.san}. You lose ${puntos(-cambiada)}.`;
      const defendida = defensoresDe(jugada.fen, golpe.hasta, momento.color) > 0;
      return `${san} leaves your ${pieza} on ${golpe.hasta} ${defendida ? 'poorly defended' : 'undefended'}. ${rival} plays ${golpe.san} and you lose ${puntos(-cambiada)}.`;
    }
    case 'tactica_recibida': {
      const amenaza = amenazaDe(golpe, momento.color);
      const secuencia = castigo.slice(1, 6).map((paso) => paso.san).join(' ');
      return `${san} allows ${golpe.san}${amenaza}. The line ${secuencia} costs you ${puntos(-propia)}.`;
    }
    case 'tactica_perdida':
      return `With ${san} you missed a line that wins ${puntos(posible)}.`;
    case 'peon':
      return propia < 0
        ? `After ${san}, ${rival} plays ${golpe.san} and you end up ${puntos(-propia)} down.`
        : `With ${san} you passed up ${puntos(posible - propia)}.`;
    default: {
      if (!golpe) return `${san} lowers your winning chances.`;
      const idea = ideaDe(jugada.fen, golpe.uci);
      return `After ${san}, ${rival} plays ${golpe.san}${idea ? `, which ${idea}` : ''}, and ${balance(momento.probDespues)}.`;
    }
  }
}

const PERDIDAS = new Set(['tactica_recibida', 'peon']);

function saldo(probabilidad) {
  if (probabilidad >= 60) return 'You are still ahead, but by less.';
  if (probabilidad >= 45) return 'Now the game is even.';
  return 'Now they are better.';
}

function consecuencia({ tema, propia, posible, golpe, cambiada, modo }, momento) {
  const rival = RIVAL[momento.color];
  const cuantos = (cantidad) => `${cantidad} ${cantidad === 1 ? 'point' : 'points'}`;
  if (tema === 'mate_perdido') return `You had mate in ${momento.mejor.mate}. It got away.`;
  if (tema === 'tactica_perdida') return `You missed a line that wins ${cuantos(posible)}.`;
  if (tema === 'peon' && propia >= 0) return `You passed up ${cuantos(posible - propia)}.`;
  if (tema === 'mate_recibido') return `Now ${rival} has mate in ${momento.respuesta.mate}.`;
  if (tema === 'colgada') return `${rival} takes your ${nombrar(golpe.captura)}. ${FRASE_DEL_MODO[modo] ?? `You lose ${cuantos(-cambiada)}.`}`;
  if (PERDIDAS.has(tema)) return `${rival} plays ${golpe.san}. That line costs you ${cuantos(-propia)}.`;
  return golpe ? `${rival} plays ${golpe.san}. ${saldo(momento.probDespues)}` : 'That lowers your winning chances.';
}

function motivoDe({ tema, golpe, ideal, posible }, idea) {
  const [salva] = ideal;
  const segura = !salva.captura && !new Chess(salva.fen).moves({ verbose: true }).some(({ to }) => to === salva.hasta);
  if (tema === 'colgada' && posible >= 0 && salva.uci.slice(0, 2) === golpe.hasta && segura) return `moves your ${nombrar(golpe.captura)} to safety`;
  return idea;
}

function guionDe(datos, momento, idea) {
  const { tema, jugada, castigo, ideal } = datos;
  const motivo = motivoDe(datos, idea);
  const sinGolpe = !castigo[1] || ['mate_perdido', 'tactica_perdida'].includes(tema) || (tema === 'peon' && datos.propia >= 0);
  const seguimiento = tema === 'tactica_recibida' ? castigo.slice(2, 4) : [];
  return [
    { linea: 'castigo', paso: 0, texto: `You played ${jugada.san}.` },
    { linea: 'castigo', paso: sinGolpe ? 0 : 1, texto: consecuencia(datos, momento) },
    ...seguimiento.map(({ san }, i) => ({ linea: 'castigo', paso: i + 2, texto: i ? `And then ${san}.` : `Say you answer ${san}.` })),
    { linea: 'ideal', paso: 0, texto: `${ideal[0].san} was better.${motivo ? ` It ${motivo}.` : ''}` },
  ];
}

export function explicarError(momento) {
  const datos = descifrar(momento);
  if (datos.tema === 'colgada') datos.modo = modoDeColgar({ ...datos, antes: momento.antes, color: momento.color });
  const mejorPaso = datos.ideal[0];
  const idea = ideaDe(momento.antes, mejorPaso.uci);
  const linea = datos.ideal.slice(1, 5).map((paso) => paso.san).join(' ');
  const baja = `Your winning chances went from ${Math.round(momento.probAntes)}% to ${Math.round(momento.probDespues)}%.`;
  return {
    tema: datos.tema,
    detalle: datos.tema === 'colgada' ? { modo: datos.modo, pieza: datos.golpe.captura } : null,
    falla: falla(datos, momento),
    correccion: `Best was ${mejorPaso.san}${idea ? `, which ${idea}` : ''}.${linea ? ` Play could continue ${linea}.` : ''}`,
    impacto: baja,
    habito: TEMAS[datos.tema].habito,
    guion: guionDe(datos, momento, idea),
    castigo: datos.castigo.map(({ uci, san, fen }) => ({ uci, san, fen })),
    ideal: datos.ideal.map(({ uci, san, fen }) => ({ uci, san, fen })),
  };
}

export function explicarAcierto(momento) {
  const pasos = recorrerLinea(momento.antes, momento.mejor.pv);
  const ganancia = gananciaEnLinea(momento.antes, pasos, momento.color);
  const san = pasos[0].san;
  let motivo = ideaDe(momento.antes, pasos[0].uci) ?? 'was the precise move';
  if (momento.mejor.mate !== null && momento.mejor.mate > 0) motivo = momento.mejor.mate === 1 ? 'delivers mate' : `forces mate in ${momento.mejor.mate}`;
  else if (ganancia >= UMBRAL_MATERIAL) motivo = `wins ${puntos(ganancia)} with ${pasos.slice(0, 5).map((paso) => paso.san).join(' ')}`;
  const segunda = momento.segunda?.pv[0];
  const alternativa = segunda ? new Chess(momento.antes).move(partirUci(segunda)).san : null;
  return {
    texto: `${san} ${motivo}.`,
    contraste: alternativa ? `Anything else cost at least ${Math.round(momento.ventaja)} points of winning chances. The second choice was ${alternativa}.` : '',
    ideal: pasos.map(({ uci, san: jugada, fen }) => ({ uci, san: jugada, fen })),
  };
}
