import { api, enlace, fecha, h } from './dom.js';
import { lineaVentaja } from './graficas.js';
import { Tablero } from './tablero.js';
import { callar, decir } from './voz.js';

const MARCAS = { grave: 'error grave', error: 'error', imprecision: 'imprecisión' };
const RESULTADOS = { 1: 'Ganaste', 0.5: 'Tablas', 0: 'Perdiste' };

export async function verPartida(vista, { partes: [usuario, id], consulta, alSalir }) {
  const partida = await api(`partida/${usuario}/${id}`);
  const errores = new Map(partida.errores.map((error) => [error.n, error]));
  const aciertos = new Map(partida.aciertos.map((acierto) => [acierto.n, acierto]));
  const tablero = new Tablero({ orientacion: partida.color, etiqueta: `Partida contra ${partida.rival}` });
  const panel = h('div', { class: 'comentario', 'aria-live': 'polite' });
  const botones = new Map();
  let actual = -1;

  const ir = (n) => {
    callar();
    tablero.interrumpir();
    tablero.limpiar();
    tablero.nodo.classList.remove('en-fantasma');
    actual = Math.min(partida.jugadas.length - 1, Math.max(-1, n));
    const jugada = partida.jugadas[actual];
    tablero.poner(jugada?.fen ?? partida.inicio, jugada?.uci);
    ventaja.mover(actual);
    for (const [numero, boton] of botones) boton.toggleAttribute('aria-current', numero === actual);
    const lista = botones.get(actual)?.closest('ol');
    if (lista) lista.scrollTop = botones.get(actual).offsetTop - lista.offsetTop - lista.clientHeight / 2;
    comentar(jugada);
  };
  const ventaja = lineaVentaja(partida, ir);

  function comentar(jugada) {
    const error = errores.get(actual);
    const acierto = aciertos.get(actual);
    if (error) {
      panel.replaceChildren(h('h2', {}, `${error.san} fue ${jugada.clase === 'grave' ? 'un error grave' : 'un error'}`), h('p', {}, error.falla), h('p', {}, error.correccion), h('p', { class: 'tenue' }, error.impacto),
        h('div', { class: 'acciones' },
          h('button', { type: 'button', class: 'principal', onclick: () => tablero.reproducir(error.antes, error.ideal.slice(0, 5), { fantasma: true, ritmo: 1100 }) }, 'Ver la mejor'),
          h('button', { type: 'button', class: 'secundario', onclick: () => tablero.reproducir(error.antes, error.castigo.slice(0, 6), { ritmo: 1100 }) }, 'Ver la mía'),
          h('button', { type: 'button', class: 'texto', onclick: () => decir(`${error.falla} ${error.correccion}`) }, 'Escuchar')));
      return;
    }
    if (acierto) {
      panel.replaceChildren(h('h2', {}, `${acierto.san}, gran jugada`), h('p', {}, acierto.texto), h('p', { class: 'tenue' }, acierto.contraste));
      return;
    }
    panel.replaceChildren(jugada
      ? h('p', {}, `${jugada.san}, ${jugada.color === partida.color ? 'tuya' : `de ${partida.rival}`}${MARCAS[jugada.clase] ? `: ${MARCAS[jugada.clase]}` : ''}.`)
      : h('p', {}, partida.errores.length ? 'Usa las flechas del teclado o salta directo a un error.' : 'Partida limpia: Rook no encontró errores tuyos.'));
  }

  const saltar = (sentido) => {
    const orden = [...errores.keys()].toSorted((a, b) => (a - b) * sentido);
    ir(orden.find((n) => (n - actual) * sentido > 0) ?? orden[0]);
  };

  const pares = [];
  for (const jugada of partida.jugadas) {
    const boton = h('button', { type: 'button', class: `jugada ${jugada.color === partida.color ? jugada.clase : ''}`, onclick: () => ir(jugada.n) }, jugada.san, errores.has(jugada.n) && h('span', { class: 'oculto' }, ' error'));
    botones.set(jugada.n, boton);
    if (jugada.color === 'w' || !pares.length) pares.push([]);
    pares.at(-1).push(boton);
  }

  vista.replaceChildren(h('section', { class: 'leccion revision' },
    h('div', { class: 'leccion-tablero' }, tablero.nodo, ventaja.nodo),
    h('div', { class: 'maestro' },
      enlace(`/panel/${usuario}`, { class: 'texto' }, 'Volver al panel'),
      h('h1', {}, `${RESULTADOS[partida.resultado]} contra ${partida.rival}`),
      h('p', { class: 'tenue' }, `${partida.apertura}, ${partida.ritmo}, ${fecha(partida.fecha)}. Precisión Rook ${partida.precision}.`),
      panel,
      h('div', { class: 'mandos' },
        h('button', { type: 'button', 'aria-label': 'Jugada anterior', onclick: () => ir(actual - 1) }, '←'),
        h('button', { type: 'button', 'aria-label': 'Jugada siguiente', onclick: () => ir(actual + 1) }, '→'),
        errores.size > 0 && h('button', { type: 'button', onclick: () => saltar(-1) }, 'Error anterior'),
        errores.size > 0 && h('button', { type: 'button', onclick: () => saltar(1) }, 'Error siguiente')),
      h('ol', { class: 'jugadas' }, pares.map((par) => h('li', {}, par))))));

  const teclas = (evento) => {
    if (evento.target.matches('input, select, textarea')) return;
    if (evento.key === 'ArrowLeft') ir(actual - 1);
    else if (evento.key === 'ArrowRight') ir(actual + 1);
    else return;
    evento.preventDefault();
  };
  document.addEventListener('keydown', teclas);
  alSalir(() => document.removeEventListener('keydown', teclas));
  const pedida = Number(consulta.get('n') ?? -1);
  ir(Number.isInteger(pedida) ? pedida : -1);
}
