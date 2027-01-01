import { Chess } from '/chess.js';
import { alFlechear, api, avisar, enlace, fecha, h, plural, presentes } from './dom.js';
import { lineaVentaja } from './graficas.js';
import { CLASES, FALLAS, insignia } from './insignias.js';
import { listaJugadas } from './jugadas.js';
import { entrenador } from './peon.js';
import { Tablero } from './tablero.js';

const RESULTADOS = { 1: 'You won', 0.5: 'You drew', 0: 'You lost' };
const FASES = { apertura: 'Opening', medio: 'Middlegame', final: 'Endgame' };
const CONTADAS = { gran: 'Great moves', mejor: 'Best moves', imprecision: 'Inaccuracies', omision: 'Misses', error: 'Mistakes', grave: 'Blunders' };
const EN_LINEA = 6;
const boton = (texto, alPulsar, clase = 'secundario') => h('button', { type: 'button', class: clase, onclick: alPulsar }, texto);
const mayuscula = (texto) => texto[0].toUpperCase() + texto.slice(1);
const turnoDe = (fen) => fen.split(' ')[1];
const reloj = (segundos) => `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`;

export function puntaje({ cp, mate } = {}, fen = '') {
  if (mate === 0) return turnoDe(fen) === 'w' ? '0-1' : '1-0';
  if (mate) return `${mate < 0 ? '−' : ''}M${Math.abs(mate)}`;
  return `${cp < 0 ? '−' : '+'}${(Math.abs(cp ?? 0) / 100).toFixed(1)}`;
}

export function pasosDe(fen, linea, maximo = EN_LINEA) {
  const tablero = new Chess(fen);
  return linea.slice(0, maximo).map((uci) => {
    const { san, after, lan } = tablero.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { san, uci: lan, fen: after };
  });
}

export function numerar(fen, san) {
  const [, turno, , , , numero] = fen.split(' ');
  return `${numero}${turno === 'w' ? '.' : '...'} ${san}`;
}

export function veredicto({ decisiva, resultado, jugadas, rival }) {
  if (!decisiva) return resultado === 0.5 ? 'A draw. Here is where it could have changed.' : 'No single move decided this one.';
  if (decisiva.n === null) return decisiva.propia ? `You still had ${decisiva.chance}% chances when it ended.` : `${rival} still had ${decisiva.chance}% chances when it ended.`;
  const { san } = jugadas[decisiva.n];
  return decisiva.propia ? `Your ${san} decided this game.` : `Their ${san} decided this game.`;
}

function cara(partida) {
  const yo = partida.lados[partida.color];
  const rival = partida.lados[partida.color === 'w' ? 'b' : 'w'];
  const fila = (nombre, mio, suyo, mejor = null) => (mio === null || mio === undefined) && (suyo === null || suyo === undefined) ? null : h('tr', {},
    h('th', { scope: 'row' }, nombre), ...[[mio, mejor === 'yo'], [suyo, mejor === 'rival']].map(([valor, gana]) => h('td', { class: gana ? 'gana' : '' }, valor ?? h('span', { class: 'tenue' }, 'None'))));
  const comparar = (a, b) => (a === null || b === null || Math.abs(a - b) < 1 ? null : a > b ? 'yo' : 'rival');
  const porFase = Object.entries(FASES).filter(([fase]) => yo.fases[fase] !== null || rival.fases[fase] !== null)
    .map(([fase, nombre]) => fila(nombre, yo.fases[fase]?.toFixed(1), rival.fases[fase]?.toFixed(1), comparar(yo.fases[fase], rival.fases[fase])));
  const porClase = Object.entries(CONTADAS).filter(([clase]) => yo.clases[clase] || rival.clases[clase])
    .map(([clase, nombre]) => fila([insignia(clase), nombre], String(yo.clases[clase] ?? 0), String(rival.clases[clase] ?? 0)));
  const chances = ({ oportunidades: { total, tomadas } }) => (total ? `${tomadas} of ${total}` : null);
  const tiempo = ({ segundos }) => (segundos === null ? null : `${Math.round(segundos)} s`);
  return h('table', { class: 'cara-a-cara' }, h('thead', {}, h('tr', {}, h('td'), h('th', { scope: 'col' }, 'You'), h('th', { scope: 'col' }, partida.rival))),
    h('tbody', {}, presentes([
      fila('Accuracy', yo.precision.toFixed(1), rival.precision.toFixed(1), comparar(yo.precision, rival.precision)), porFase, porClase,
      fila('Chances taken', chances(yo), chances(rival)),
      fila('Time per move', tiempo(yo), tiempo(rival)),
      fila('Main problem', yo.problema?.nombre, rival.problema?.nombre),
    ])));
}

export function verAnalisis(vista, partida, { partes: [usuario], consulta, alSalir }) {
  const { jugadas, lineas, color } = partida;
  const otro = color === 'w' ? 'b' : 'w';
  const claves = jugadas.filter(({ seria, clase }) => seria || clase === 'gran').map(({ n }) => n);
  let actual = -1;
  let rama = null;
  let reto = false;

  const fenEn = (n) => (n < 0 ? partida.inicio : jugadas[n].fen);
  const chanceDe = (blancas) => Math.round(color === 'w' ? blancas : 100 - blancas);
  const chanceEn = (n) => chanceDe(n < 0 ? partida.inicial : jugadas[n].blancas);
  const rotulo = (n) => numerar(fenEn(n - 1), jugadas[n].san);
  const base = () => (rama ? rama.pasos.at(-1).fen : fenEn(actual));

  const tablero = new Tablero({ orientacion: color, alJugar: (jugada) => probar([jugada]), etiqueta: `Game against ${partida.rival}` });
  const lado = h('div', { class: 'maestro' });
  const columna = h('i');
  const marcador = h('span');
  const medidor = h('div', { class: 'medidor', role: 'img' }, columna, marcador);
  const relojes = { w: h('span', { class: 'reloj' }), b: h('span', { class: 'reloj' }) };
  const ficha = (cual) => h('div', { class: 'jugador' }, h('strong', {}, cual === color ? partida.usuario : partida.rival), h('span', { class: 'tenue' }, String((cual === color ? partida.rating : partida.ratingRival) ?? '')), relojes[cual]);
  const ventaja = lineaVentaja(partida, (n) => ir(n), {
    marcas: jugadas.filter(({ seria }) => seria).map(({ n, color: suyo }) => ({ n, titulo: rotulo(n), ajena: suyo !== color })),
    pie: 'Your winning chances. Solid dots are your mistakes, hollow ones are theirs.',
  });
  const lista = listaJugadas(jugadas, (n) => ir(n), Number(partida.inicio.split(' ')[5]));

  function medir(blancas, linea, fen) {
    const texto = puntaje(linea, fen);
    columna.style.height = `${Math.min(97, Math.max(3, color === 'w' ? blancas : 100 - blancas))}%`;
    medidor.classList.toggle('de-negras', color === 'b');
    marcador.textContent = texto.replace(/^[+−](?=\d)/, '');
    medidor.setAttribute('aria-label', `Evaluation ${texto}`);
  }

  function marcarRelojes() {
    for (const cual of ['w', 'b']) {
      const proxima = jugadas.find(({ n, color: suyo }) => n > actual && suyo === cual);
      const ultima = jugadas.findLast(({ n, color: suyo }) => n <= actual && suyo === cual);
      const segundos = proxima?.reloj ?? (ultima?.reloj === null || ultima === undefined ? null : ultima.reloj - (ultima.gastado ?? 0));
      relojes[cual].textContent = segundos === null || segundos === undefined ? '' : reloj(Math.max(0, segundos));
    }
  }

  function renglones(fen, opciones) {
    const validas = opciones.filter(({ pv }) => pv.length);
    if (!validas.length) return null;
    const honda = validas[0].hondura;
    return h('div', { class: 'motor' }, h('p', { class: 'tenue' }, `Best from here${honda && honda < 100 ? `, depth ${honda}` : ''}`),
      h('ol', {}, validas.map((linea) => {
        const pasos = pasosDe(fen, linea.pv);
        return h('li', {}, h('strong', {}, puntaje(linea)), h('span', {}, pasos.map((paso, i) => h('button', { type: 'button', onclick: () => probar(pasos.slice(0, i + 1)) }, paso.san))));
      })));
  }

  const mandos = () => {
    const siguiente = claves.find((n) => n > actual);
    const previa = claves.findLast((n) => n < actual);
    return h('div', { class: 'mandos' },
      h('button', { type: 'button', 'aria-label': 'Previous move', onclick: () => mover(-1) }, '←'),
      h('button', { type: 'button', 'aria-label': 'Next move', onclick: () => mover(1) }, '→'),
      previa !== undefined && h('button', { type: 'button', onclick: () => ir(previa) }, 'Previous key move'),
      siguiente !== undefined && h('button', { type: 'button', onclick: () => ir(siguiente) }, 'Next key move'),
      h('button', { type: 'button', onclick: () => ir(-1) }, 'Report'));
  };

  function informe() {
    const momentos = partida.momentos.map((n) => h('li', {}, h('button', { type: 'button', onclick: () => ir(n) }, insignia(jugadas[n].clase),
      h('span', {}, h('strong', {}, rotulo(n)), h('span', { class: 'tenue' }, jugadas[n].color === color ? ' you' : ' them')),
      h('span', { class: 'cambio' }, `${chanceEn(n - 1)}% to ${chanceEn(n)}%`))));
    lado.replaceChildren(...presentes([
      enlace(`/history/${usuario}`, { class: 'texto' }, 'Back to History'),
      h('h1', {}, `${RESULTADOS[partida.resultado]} against ${partida.rival}`),
      h('p', { class: 'tenue' }, [partida.apertura, fecha(partida.fecha)].filter(Boolean).join(', ')),
      entrenador(veredicto(partida), partida.resultado === 1 ? 'contento' : 'atento').nodo,
      h('div', { class: 'acciones' }, boton(claves.length ? 'Walk me through it' : 'Go move by move', () => ir(claves[0] ?? 0), 'principal')),
      cara(partida),
      momentos.length > 0 && h('div', { class: 'giros' }, h('h2', {}, 'What changed the game'), h('p', { class: 'tenue' }, 'Your winning chances before and after.'), h('ol', {}, momentos)),
      partida.habito && h('div', { class: 'giros' }, h('h2', {}, 'Take this with you'), h('p', {}, partida.habito.texto)),
    ]));
  }

  function comentario() {
    const jugada = jugadas[actual];
    const { texto, mejor, notas } = jugada.comentario;
    const propia = jugada.color === color;
    const [antes, despues] = [chanceEn(actual - 1), chanceEn(actual)];
    const falla = FALLAS.has(jugada.clase);
    const [ideal] = lineas[actual];
    return h('div', { class: 'comentario', 'aria-live': 'polite' },
      h('p', { class: 'tenue' }, propia ? 'Your move' : `${partida.rival} played`),
      h('h2', {}, rotulo(actual), h('span', { class: `calificacion clase-${jugada.clase}` }, ` ${mayuscula(CLASES[jugada.clase].nombre.replace(/^an? /, ''))}`)),
      texto && h('p', {}, texto), mejor && h('p', {}, mejor),
      notas.map((nota) => h('p', { class: 'tenue' }, nota)),
      Math.abs(antes - despues) >= 2 && h('p', { class: 'cambio' }, `Your chances: ${antes}% to ${despues}%`),
      falla && h('div', { class: 'acciones' },
        propia && boton('Find the better move', retar, 'principal'),
        boton('Show the best line', () => {
          const n = actual;
          ir(n - 1);
          probar(pasosDe(fenEn(n - 1), ideal.pv));
        })));
  }

  function deRama() {
    const { info, pasos, clase } = rama;
    const ultimo = pasos.at(-1);
    const previo = pasos.at(-2)?.fen ?? fenEn(rama.desde);
    const buena = info?.aceptada;
    const frases = !info ? ['Checking that move.'] : reto
      ? [buena ? 'Yes. That is the move you needed.' : `Not that one. It is ${CLASES[clase].nombre}.`]
      : [clase === 'mejor' ? 'That is the best move.' : `That is ${CLASES[clase].nombre}. Best was ${info.mejor}.`];
    return h('div', { class: 'comentario', 'aria-live': 'polite' },
      h('p', { class: 'tenue' }, reto ? 'Your second try' : 'Off the game, just testing'),
      h('h2', {}, numerar(previo, ultimo.san)), frases.map((frase) => h('p', {}, frase)),
      info && h('p', { class: 'cambio' }, `Your chances here: ${chanceDe(info.blancas)}%`),
      h('div', { class: 'acciones' }, reto && info && !buena && boton('Try again', () => {
        rama = null;
        situar();
      }, 'principal'), boton('Back to the game', volver, reto && (!info || !buena) ? 'secundario' : 'principal')));
  }

  const pregunta = () => h('div', { class: 'comentario' }, entrenador(`Find something better than ${jugadas[actual + 1].san}.`, 'pensando').nodo,
    h('div', { class: 'acciones' }, boton('Back to the game', volver)));

  function pintar() {
    if (actual < 0 && !rama && !reto) return informe();
    const opciones = rama ? rama.info?.lineas : lineas[actual + 1];
    const tapadas = reto && !rama?.info?.aceptada;
    lado.replaceChildren(...presentes([rama ? deRama() : reto ? pregunta() : comentario(), !tapadas && opciones && renglones(base(), opciones), lista.nodo, mandos()]));
    return lista.mover(actual);
  }

  function situar() {
    tablero.interrumpir();
    tablero.limpiar();
    tablero.despacio(false);
    if (rama) {
      const { info, pasos, clase } = rama;
      tablero.poner(pasos.at(-1).fen, pasos.at(-1).uci);
      if (info) {
        tablero.calificar(pasos.at(-1).uci, clase);
        medir(info.blancas, info.lineas[0], pasos.at(-1).fen);
      }
    } else {
      const jugada = jugadas[actual];
      tablero.poner(fenEn(actual), jugada?.uci);
      if (jugada && !reto) {
        tablero.calificar(jugada.uci, jugada.clase);
        if (FALLAS.has(jugada.clase) && jugada.mejorUci) tablero.flecha(jugada.mejorUci, 'ideal');
      }
      medir(jugada?.blancas ?? partida.inicial, lineas[actual + 1][0], fenEn(actual));
      ventaja.mover(actual);
      marcarRelojes();
    }
    tablero.permitir(true);
    pintar();
  }

  function ir(n) {
    rama = null;
    reto = false;
    actual = Math.min(jugadas.length - 1, Math.max(-1, n));
    situar();
  }

  function retar() {
    reto = true;
    actual -= 1;
    situar();
  }

  function volver() {
    ir(reto ? actual + 1 : actual);
  }

  async function probar(pasos) {
    const previos = rama?.pasos ?? [];
    if (!previos.length && !reto && pasos.length === 1 && jugadas[actual + 1]?.uci === pasos[0].uci) return ir(actual + 1);
    const esta = { desde: actual, pasos: [...previos, ...pasos], info: null, clase: null };
    rama = esta;
    situar();
    const antes = esta.pasos.at(-2)?.fen ?? fenEn(esta.desde);
    try {
      const info = await api('sondeo', { fen: antes, uci: esta.pasos.at(-1).uci });
      if (rama !== esta) return null;
      Object.assign(esta, { info, clase: info.clase });
      if (tablero.nodo.isConnected) situar();
    } catch (fallo) {
      avisar(fallo.message);
    }
    return null;
  }

  function mover(sentido) {
    if (!rama) return ir(reto ? actual + (sentido > 0 ? 1 : 0) : actual + sentido);
    if (sentido > 0) return null;
    if (rama.pasos.length === 1) {
      rama = null;
      return situar();
    }
    const pasos = rama.pasos.slice(0, -1);
    rama = null;
    return probar(pasos);
  }

  vista.replaceChildren(h('section', { class: 'leccion revision analisis', 'aria-label': `${plural(jugadas.length, 'move', 'moves')} analyzed` },
    h('div', { class: 'leccion-tablero' }, ficha(otro), h('div', { class: 'con-medidor' }, medidor, tablero.nodo), ficha(color), ventaja.nodo), lado));
  alSalir(alFlechear((sentido) => mover(sentido)));
  const pedida = Number(consulta.get('n') ?? -1);
  ir(Number.isInteger(pedida) ? pedida : -1);
}
