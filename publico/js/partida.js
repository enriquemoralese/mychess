import { Chess } from '/chess.js';
import { verAnalisis } from './analizador.js';
import { alFlechear, api, enlace, fecha, h, pausa } from './dom.js';
import { barra, lineaVentaja } from './graficas.js';
import { CLASES, FALLAS } from './insignias.js';
import { listaJugadas } from './jugadas.js';
import { entrenador } from './peon.js';
import { Tablero } from './tablero.js';

const RITMOS = { bala: 'bullet', blitz: 'blitz', 'rápida': 'rapid', 'clásica': 'classical', diaria: 'daily' };
const RESULTADOS = { 1: 'You won', 0.5: 'You drew', 0: 'You lost' };

const SONDEO_MS = 500;

async function esperar(vista, ruta) {
  const avance = h('div', { class: 'hueco' });
  const nota = h('span', { class: 'tenue' }, 'Starting');
  vista.replaceChildren(h('section', { class: 'final' }, entrenador('Checking every move. Yours and theirs.', 'pensando').nodo, h('div', { class: 'avance' }, avance, nota)));
  await api(ruta, {});
  for (;;) {
    const estado = await api(ruta);
    if (!vista.isConnected || estado.etapa !== 'analizando') return estado;
    avance.replaceChildren(barra(estado.total ? estado.hechas / estado.total : 0, 'viva'));
    nota.textContent = estado.total ? `${estado.hechas} of ${estado.total} checks` : 'Starting';
    await pausa(SONDEO_MS);
  }
}

export async function verPartida(vista, contexto) {
  const { partes: [usuario, id], consulta, ir } = contexto;
  const ruta = `revision/${usuario}/${id}`;
  let estado = await api(ruta);
  if (['libre', 'analizando'].includes(estado.etapa) && (consulta.has('analyze') || !estado.rapida)) estado = await esperar(vista, ruta);
  if (!vista.isConnected) return;
  if (estado.etapa === 'lista') verAnalisis(vista, estado.revision, contexto);
  else if (estado.etapa === 'error') {
    vista.replaceChildren(h('section', { class: 'final' }, entrenador('The analysis stopped halfway. Try it again.').nodo,
      h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'principal', onclick: async () => {
        await api(ruta, {});
        ir(`/game/${usuario}/${id}?analyze=1`);
      } }, 'Try again'), enlace(`/history/${usuario}`, { class: 'secundario' }, 'Back to History'))));
  } else await verRapida(vista, contexto);
}

async function verRapida(vista, { partes: [usuario, id], consulta, alSalir }) {
  const partida = await api(`partida/${usuario}/${id}`);
  const errores = new Map(partida.errores.map((error) => [error.n, error]));
  const aciertos = new Map(partida.aciertos.map((acierto) => [acierto.n, acierto]));
  const tablero = new Tablero({ orientacion: partida.color, anotable: true, sonoro: true, etiqueta: `Game against ${partida.rival}` });
  const panel = h('div', { class: 'comentario', 'aria-live': 'polite' });
  const lista = listaJugadas(partida.jugadas, (n) => ir(n));
  let actual = -1;

  const ir = (n) => {
    tablero.interrumpir();
    tablero.limpiar();
    tablero.despacio(false);
    actual = Math.min(partida.jugadas.length - 1, Math.max(-1, n));
    const jugada = partida.jugadas[actual];
    tablero.poner(jugada?.fen ?? partida.inicio, jugada?.uci);
    if (jugada) {
      tablero.calificar(jugada.uci, jugada.clase);
      if (FALLAS.has(jugada.clase) && jugada.mejorUci) tablero.flecha(jugada.mejorUci, 'ideal');
    }
    ventaja.mover(actual);
    comentar(jugada);
    lista.mover(actual);
  };
  const ventaja = lineaVentaja(partida, ir);

  const mejorDe = ({ n, clase, mejorUci }) => {
    if (!FALLAS.has(clase) || !mejorUci) return '';
    const { san } = new Chess(partida.jugadas[n - 1]?.fen ?? partida.inicio).move({ from: mejorUci.slice(0, 2), to: mejorUci.slice(2, 4), promotion: mejorUci[4] });
    return ` The best move was ${san}.`;
  };

  function comentar(jugada) {
    const error = errores.get(actual);
    const acierto = aciertos.get(actual);
    if (error) {
      panel.replaceChildren(h('h2', {}, `${error.san} was ${CLASES[jugada.clase].nombre}`), h('p', {}, error.falla), h('p', {}, error.correccion), h('p', { class: 'tenue' }, error.impacto),
        h('div', { class: 'acciones' },
          h('button', { type: 'button', class: 'principal', onclick: () => tablero.reproducir(error.antes, error.ideal.slice(0, 5)) }, 'Show the best move'),
          h('button', { type: 'button', class: 'secundario', onclick: () => tablero.reproducir(error.antes, error.castigo.slice(0, 6), { alPaso: (i, { uci }) => i === 0 && tablero.calificar(uci, jugada.clase) }) }, 'Show mine')));
      return;
    }
    if (acierto) {
      panel.replaceChildren(h('h2', {}, `${acierto.san}, great move`), h('p', {}, acierto.texto), h('p', { class: 'tenue' }, acierto.contraste));
      return;
    }
    panel.replaceChildren(jugada
      ? h('p', {}, `${jugada.san}, ${jugada.color === partida.color ? 'your move' : `played by ${partida.rival}`}: ${CLASES[jugada.clase].nombre}.${mejorDe(jugada)}`)
      : h('p', {}, partida.errores.length ? 'Use the arrow keys to move through the game. Right-click to mark a square, or drag to draw an arrow.' : 'Clean game: MyChess found no mistakes of yours.'));
  }

  const saltar = (sentido) => {
    const orden = [...errores.keys()].toSorted((a, b) => (a - b) * sentido);
    ir(orden.find((n) => (n - actual) * sentido > 0) ?? orden[0]);
  };

  vista.replaceChildren(h('section', { class: 'leccion revision' },
    h('div', { class: 'leccion-tablero' }, tablero.nodo, ventaja.nodo),
    h('div', { class: 'maestro' },
      enlace(`/history/${usuario}`, { class: 'texto' }, 'Back to History'),
      h('h1', {}, `${RESULTADOS[partida.resultado]} against ${partida.rival}`),
      h('p', { class: 'tenue' }, `${partida.apertura}, ${RITMOS[partida.ritmo]}, ${fecha(partida.fecha)}. Accuracy ${partida.precision}.`),
      enlace(`/game/${usuario}/${id}?analyze=1`, { class: 'secundario' }, 'Analyze both sides'),
      panel,
      lista.nodo,
      h('div', { class: 'mandos' },
        h('button', { type: 'button', 'aria-label': 'Previous move', onclick: () => ir(actual - 1) }, '←'),
        h('button', { type: 'button', 'aria-label': 'Next move', onclick: () => ir(actual + 1) }, '→'),
        errores.size > 0 && h('button', { type: 'button', onclick: () => saltar(-1) }, 'Previous mistake'),
        errores.size > 0 && h('button', { type: 'button', onclick: () => saltar(1) }, 'Next mistake')))));

  alSalir(alFlechear((sentido) => ir(actual + sentido)));
  const pedida = Number(consulta.get('n') ?? -1);
  ir(Number.isInteger(pedida) ? pedida : -1);
}
