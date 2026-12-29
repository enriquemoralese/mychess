import { Chess } from 'chess.js';
import { VALOR, defensoresDe, faseDe, gananciaEnLinea, materialDe, piezasAtacadas } from './evaluacion.js';
import { conArticulo, partirUci, recorrerLinea, sanEspanol } from './notacion.js';
import { TEMAS } from './temas.js';

const UMBRAL_MATERIAL = 2;
const RIVAL = { w: 'Las negras', b: 'Las blancas' };

const puntos = (cantidad) => `${cantidad} ${cantidad === 1 ? 'punto' : 'puntos'} de material`;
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
  const jaque = tablero.inCheck() ? ' con jaque' : '';
  if (tablero.isCheckmate()) return 'da mate';
  if (jugada.san.startsWith('O-O')) return 'enroca y conecta las torres';
  if (jugada.promotion) return `corona${jaque}`;
  if (jugada.captured) return `captura ${conArticulo(jugada.captured)} de ${jugada.to}${jaque}`;
  const objetivos = piezasAtacadas(jugada.after, jugada.to, jugada.color)
    .filter(({ type }) => type !== 'k')
    .toSorted((a, b) => VALOR[b.type] - VALOR[a.type]);
  const ataque = objetivos.length ? `ataca ${conArticulo(objetivos[0].type)} de ${objetivos[0].square}` : '';
  if (jaque) return ataque ? `da jaque y ${ataque}` : 'da jaque';
  if (ataque) return ataque;
  if (jugada.piece === 'p' && esPasado(jugada.after, jugada.to, jugada.color)) return 'avanza un peón pasado';
  if (jugada.piece === 'r' && jugada.from[0] !== jugada.to[0] && columnaAbierta(jugada.after, jugada.to[0])) return `ocupa la columna ${jugada.to[0]}, que está abierta`;
  const casa = jugada.color === 'w' ? '1' : '8';
  if ('nb'.includes(jugada.piece) && jugada.from[1] === casa) return `desarrolla ${conArticulo(jugada.piece)}`;
  if (jugada.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(jugada.to)) return 'ocupa el centro';
  return null;
}

function amenazaDe(golpe, color) {
  if (!golpe) return '';
  const objetivos = piezasAtacadas(golpe.fen, golpe.hasta, contrario(color));
  if (objetivos.length < 2) return '';
  const [uno, dos] = objetivos.toSorted((a, b) => 'kqrbn'.indexOf(a.type) - 'kqrbn'.indexOf(b.type));
  return `, que ataca a la vez ${conArticulo(uno.type)} y ${conArticulo(dos.type)}`.replaceAll(' el ', ' al ').replaceAll(' la ', ' a la ').replace('a a la vez', 'a la vez');
}

function balance(probabilidad) {
  if (probabilidad >= 60) return 'conservas ventaja, aunque menor que la que tenías';
  if (probabilidad >= 45) return 'la posición queda pareja';
  return 'tu rival queda mejor';
}

function falla(datos, momento) {
  const { tema, jugada, castigo, propia, posible, golpe, cambiada } = datos;
  const rival = RIVAL[momento.color];
  const san = jugada.san;
  switch (tema) {
    case 'mate_recibido':
      return `${san} permite mate en ${momento.respuesta.mate}${golpe ? `, que empieza con ${golpe.san}` : ''}.`;
    case 'mate_perdido':
      return `Tenías mate en ${momento.mejor.mate} y ${san} lo dejó ir.`;
    case 'colgada': {
      const pieza = conArticulo(golpe.captura);
      if (golpe.hasta === jugada.hasta) return `${san} pone ${pieza} en ${golpe.hasta}, donde ${rival.toLowerCase()} responden ${golpe.san}. Pierdes ${puntos(-cambiada)}.`;
      const defendida = defensoresDe(jugada.fen, golpe.hasta, momento.color) > 0;
      return `${san} deja ${pieza} de ${golpe.hasta} ${defendida ? 'con poca defensa' : 'sin defensa'}. ${rival} responden ${golpe.san} y pierdes ${puntos(-cambiada)}.`;
    }
    case 'tactica_recibida': {
      const amenaza = amenazaDe(golpe, momento.color);
      const secuencia = castigo.slice(1, 6).map((paso) => paso.san).join(' ');
      return `${san} permite ${golpe.san}${amenaza}. La secuencia ${secuencia} te cuesta ${puntos(-propia)}.`;
    }
    case 'tactica_perdida':
      return `Con ${san} dejaste pasar un golpe que terminaba con ${puntos(posible)} a tu favor.`;
    case 'peon':
      return propia < 0
        ? `Después de ${san}, ${rival.toLowerCase()} responden ${golpe.san} y terminas con ${puntos(-propia)} menos.`
        : `Con ${san} dejaste de ganar ${puntos(posible - propia)}.`;
    default: {
      if (!golpe) return `${san} baja tus probabilidades de ganar.`;
      const idea = ideaDe(jugada.fen, golpe.uci);
      return `Después de ${san}, ${rival.toLowerCase()} responden ${golpe.san}${idea ? `, que ${idea}` : ''}, y ${balance(momento.probDespues)}.`;
    }
  }
}

export function explicarError(momento) {
  const datos = descifrar(momento);
  const mejorPaso = datos.ideal[0];
  const idea = ideaDe(momento.antes, mejorPaso.uci);
  const linea = datos.ideal.slice(1, 5).map((paso) => paso.san).join(' ');
  const baja = `Tus probabilidades de ganar pasaron de ${Math.round(momento.probAntes)}% a ${Math.round(momento.probDespues)}%.`;
  return {
    tema: datos.tema,
    falla: falla(datos, momento),
    correccion: `La mejor era ${mejorPaso.san}${idea ? `, que ${idea}` : ''}.${linea ? ` La partida seguiría con ${linea}.` : ''}`,
    impacto: baja,
    habito: TEMAS[datos.tema].habito,
    castigo: datos.castigo.map(({ uci, san, fen }) => ({ uci, san, fen })),
    ideal: datos.ideal.map(({ uci, san, fen }) => ({ uci, san, fen })),
  };
}

export function explicarAcierto(momento) {
  const pasos = recorrerLinea(momento.antes, momento.mejor.pv);
  const ganancia = gananciaEnLinea(momento.antes, pasos, momento.color);
  const san = pasos[0].san;
  let motivo = ideaDe(momento.antes, pasos[0].uci) ?? 'era la jugada precisa';
  if (momento.mejor.mate !== null && momento.mejor.mate > 0) motivo = momento.mejor.mate === 1 ? 'da mate' : `abre un mate forzado en ${momento.mejor.mate}`;
  else if (ganancia >= UMBRAL_MATERIAL) motivo = `gana ${puntos(ganancia)} con la secuencia ${pasos.slice(0, 5).map((paso) => paso.san).join(' ')}`;
  const segunda = momento.segunda?.pv[0];
  const alternativa = segunda ? sanEspanol(new Chess(momento.antes).move(partirUci(segunda)).san) : null;
  return {
    texto: `${san} ${motivo}.`,
    contraste: alternativa ? `Con cualquier otra perdías al menos ${Math.round(momento.ventaja)} puntos de probabilidad de ganar. La segunda opción era ${alternativa}.` : '',
    ideal: pasos.map(({ uci, san: jugada, fen }) => ({ uci, san: jugada, fen })),
  };
}
