import { alFlechear, api, avisar, enlace, h, pausa, plural, presentes, quieto } from './dom.js';
import { montarDia } from './dias.js';
import { barra } from './graficas.js';
import { entrenador } from './peon.js';
import { Tablero } from './tablero.js';

const POR_SESION = 3;
const RESPUESTA_MS = 750;
const miles = new Intl.NumberFormat('en-US');
const boton = (texto, alPulsar, clase = 'secundario') => h('button', { type: 'button', class: clase, onclick: alPulsar }, texto);
const redondo = (valor) => Math.round(valor);

export const jugadasDe = (previas, jugadas) => [...previas.map(({ san }) => san), ...jugadas]
  .map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(' ');

async function recorrer(tablero, pasos) {
  const ritmo = quieto() ? 2600 : 1150;
  tablero.despacio(true);
  while (tablero.nodo.isConnected) {
    for (const { fen, uci } of pasos) {
      if (!tablero.nodo.isConnected) return;
      tablero.poner(fen, uci);
      await pausa(ritmo);
    }
    await pausa(3200);
    if (!tablero.nodo.isConnected) return;
    tablero.poner('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    await pausa(ritmo);
  }
}

function frente({ cambio, elegida, tuyas }) {
  if (!cambio) return tuyas > 0 && elegida.conocidas === elegida.mias && h('p', { class: 'entradilla' }, `You already play this. Players near you score ${redondo(elegida.puntaje)}% with it.`);
  const { tuya, nueva, antes } = cambio;
  const fila = (texto, { san, puntaje, partidas }, clase) => h('div', { class: `duelo-fila ${clase}` },
    h('p', {}, h('span', {}, texto), h('strong', {}, san)),
    h('div', { class: 'fuga-dato' }, barra(puntaje / 100), h('strong', {}, `${redondo(puntaje)}%`)), h('span', { class: 'tenue' }, `${miles.format(partidas)} games`));
  return h('div', { class: 'duelo' }, h('p', {}, antes.length ? `Same position, after ${jugadasDe([], antes)}. What players near your level score:` : 'Your first move. What players near your level score:'),
    fila(tuya.veces > 1 ? 'You play' : 'You played', tuya, 'ahora'), fila('Play this', nueva, 'nueva'));
}

function razones({ elegida, trampas, salida, tuyas }) {
  return h('ul', { class: 'razones' }, presentes([
    elegida.conocidas > 0 && elegida.conocidas < elegida.mias && tuyas > 0 && `You already play ${elegida.conocidas} of its ${elegida.mias} first moves.`,
    trampas > 0 && `${plural(trampas, 'line punishes', 'lines punish')} a mistake people at your level really make.`,
    salida && salida.abajo * 4 >= salida.partidas && `You were already worse by move 10 in ${salida.abajo} of ${salida.partidas} games.`,
  ]).map((texto) => h('li', {}, texto)));
}

function otras(usuario, lado, repintar) {
  const elegir = (id) => async (evento) => {
    evento.target.disabled = true;
    try {
      await repintar(await api(`apertura/${usuario}`, { lado: lado.lado, id }));
    } catch (fallo) {
      avisar(fallo.message);
      evento.target.disabled = false;
    }
  };
  return h('details', { class: 'mas' }, h('summary', {}, `Best of ${lado.comparadas} openings I compared. See the others`),
    h('div', { class: 'tabla otras-aperturas' }, h('table', {}, h('thead', {}, h('tr', {}, ['Opening', 'Moves', 'Score', 'Games', ''].map((texto) => h('th', { scope: 'col' }, texto)))),
      h('tbody', {}, lado.otras.map((otra) => h('tr', {}, h('td', {}, otra.nombre), h('td', { class: 'tenue' }, jugadasDe(lado.previas, otra.jugadas)), h('td', {}, `${redondo(otra.puntaje)}%`), h('td', {}, miles.format(otra.partidas)),
        h('td', {}, h('button', { type: 'button', class: 'texto', 'aria-label': `Learn ${otra.nombre} instead`, onclick: elegir(otra.id) }, 'Learn this one'))))))));
}

function bloque(usuario, lado, { primero, repintar }) {
  const { elegida, avance, color, previas } = lado;
  const tablero = new Tablero({ orientacion: color, etiqueta: `${elegida.nombre}, moving on its own` });
  tablero.poner(elegida.fen);
  const completa = avance.sabidas >= avance.total;
  const pasos = [...previas, ...lado.pasos];
  pausa(300).then(() => recorrer(tablero, pasos));
  const estudiar = completa ? 'Practice again' : avance.sabidas ? `Continue, ${plural(avance.total - avance.sabidas, 'line', 'lines')} left` : 'Learn it';
  return h('section', { class: 'apertura' },
    h('div', { class: 'apertura-texto' },
      h('div', {}, h('p', { class: 'entradilla' }, lado.titulo), h(primero ? 'h1' : 'h2', {}, elegida.apodo), h('p', { class: 'apertura-jugadas' }, jugadasDe(previas, elegida.jugadas))),
      frente(lado), razones(lado),
      h('div', { class: 'acciones' }, enlace(`/learn/${usuario}/${lado.lado}`, { class: primero ? 'principal' : 'secundario' }, estudiar), enlace(`/play/${usuario}/opening-${lado.lado}`, { class: 'secundario' }, 'Try it on a bot')),
      avance.sabidas > 0 && h('p', { class: 'tenue' }, `${avance.sabidas} of ${plural(avance.total, 'line', 'lines')} learned.`),
      lado.otras.length > 0 && otras(usuario, lado, repintar)),
    h('div', { class: 'apertura-tablero' }, tablero.nodo));
}

export async function verAperturas(vista, { partes: [usuario] }) {
  vista.replaceChildren(h('section', { class: 'final' }, entrenador('Comparing your games with players near your level.', 'pensando').nodo));
  const pintar = ({ lados, cercanas, partidas, rating, nombres }) => {
    if (!vista.isConnected) return;
    vista.replaceChildren(h('div', { class: 'aperturas' },
      lados.map((lado, i) => bloque(usuario, lado, { primero: i === 0, repintar: pintar })),
      h('p', { class: 'tenue nota-pie' }, `From ${miles.format(partidas)} public Lichess games and ${miles.format(nombres)} named openings. ${miles.format(cercanas)} of those games are by players near your ${rating}; levels are matched approximately. A good opening is a better start. The rest is still yours to play.`)));
  };
  pintar(await api(`aperturas/${usuario}`));
}

const comunes = (una, otra) => {
  let i = 0;
  while (i < una.length && i < otra.length && una[i].uci === otra[i].uci) i += 1;
  return i;
};

export async function verAprender(vista, { partes: [usuario, lado], alSalir }) {
  const leccion = await api(`apertura/${usuario}/${lado}`);
  const nuevas = leccion.lineas.filter(({ sabida }) => !sabida);
  const sesion = (nuevas.length ? nuevas : leccion.lineas).slice(0, POR_SESION);
  let mover = () => {};
  alSalir(alFlechear((sentido) => mover(sentido)));
  const guardados = [];

  function presentar(cual) {
    const linea = sesion[cual];
    if (!linea) return terminar();
    const { pasos } = linea;
    const inicio = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const conocida = cual ? comunes(pasos, sesion[cual - 1].pasos) : 0;
    let guiada = true;
    let i = 0;
    let vista_ = 0;
    let fallos = 0;
    let falladas = 0;
    let ocupado = true;
    const tablero = new Tablero({ orientacion: leccion.color, alJugar: (jugada) => responder(jugada), etiqueta: 'Opening board' });
    const maestro = entrenador(cual ? 'Same opening. Now they try something else.' : 'Follow the orange piece.');
    const controles = h('div', { class: 'acciones' });
    const lista = h('p', { class: 'apertura-jugadas' });
    const etapa = h('p', { class: 'entradilla' });
    const estado = h('div', { class: 'pasos', role: 'img', 'aria-label': `Line ${cual + 1} of ${sesion.length}` }, sesion.map((_, n) => h('span', { class: n < cual ? 'hecho' : n === cual ? 'actual' : '' })));
    const fenEn = (n) => (n ? pasos[n - 1].fen : inicio);
    const uciEn = (n) => (n ? pasos[n - 1].uci : null);

    const pintar = () => {
      lista.textContent = i ? jugadasDe([], pasos.slice(0, i).map(({ san }) => san)) : '';
      etapa.textContent = guiada ? 'Learn the moves' : 'Now from memory';
    };

    function esperar() {
      const paso = pasos[i];
      ocupado = false;
      vista_ = i;
      tablero.permitir(true);
      if (guiada) {
        tablero.fantasma(paso.uci);
        maestro.decir(paso.nota);
        controles.replaceChildren();
      } else {
        controles.replaceChildren(boton('Hint', () => {
          fallos += 1;
          situar();
          tablero.marcar(paso.uci.slice(0, 2), 'pista');
          maestro.decir('Look at the marked piece. Where does it go?', 'pensando');
        }));
      }
    }

    function situar() {
      tablero.interrumpir();
      tablero.limpiar();
      tablero.despacio(false);
      tablero.poner(fenEn(i), uciEn(i));
      vista_ = i;
      tablero.permitir(true);
      if (guiada) tablero.fantasma(pasos[i].uci);
    }

    async function seguir(espera = RESPUESTA_MS) {
      ocupado = true;
      const turno = tablero.interrumpir();
      while (i < pasos.length && (!pasos[i].mio || (guiada && i < conocida))) {
        await pausa(guiada && i < conocida ? 380 : espera);
        if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
        tablero.limpiar();
        tablero.despacio(true);
        tablero.poner(pasos[i].fen, pasos[i].uci);
        if (!pasos[i].mio && (i >= conocida || !guiada)) {
          maestro.decir(pasos[i].nota, pasos[i].regalo ? 'contento' : 'atento');
          if (guiada && pasos[i].parte) {
            i += 1;
            pintar();
            await pausa(2300);
            if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
            continue;
          }
        }
        i += 1;
        pintar();
      }
      if (i < pasos.length) return void esperar();
      tablero.permitir(false);
      if (guiada) {
        maestro.decir('Good. Now play it without help.', 'contento');
        ofrecer(boton('Play it from memory', () => { guiada = false; empezar(); }, 'principal'));
        return;
      }
      cerrarLinea();
    }

    const ofrecer = (...botones) => {
      controles.replaceChildren(...presentes(botones));
      controles.querySelector('.principal')?.focus({ preventScroll: true });
    };

    function cerrarLinea() {
      ocupado = false;
      vista_ = i;
      const limpia = fallos === 0;
      guardados.push(api(`apertura/${usuario}`, { lado, linea: linea.id, acierto: limpia }).catch((fallo) => avisar(fallo.message)));
      const otra = cual + 1 < sesion.length;
      maestro.decir(limpia ? 'Clean. That line is yours now.' : 'Almost. One more time will fix it.', limpia ? 'contento' : 'atento');
      ofrecer(boton(otra ? 'Next line' : 'Finish', () => presentar(cual + 1), 'principal'), boton('Repeat it', () => { fallos = 0; guiada = false; empezar(); }));
    }

    function responder({ uci }) {
      const paso = pasos[i];
      if (uci !== paso.uci) {
        fallos += 1;
        falladas += 1;
        tablero.calificar(uci, 'imprecision');
        maestro.decir(falladas > 1 ? `Here you play ${paso.san}. Watch.` : 'That is not the plan. Try again.');
        ocupado = true;
        const turno = tablero.interrumpir();
        pausa(900).then(() => {
          if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
          ocupado = false;
          situar();
          if (falladas > 1) tablero.fantasma(paso.uci);
        });
        return;
      }
      falladas = 0;
      tablero.limpiar();
      tablero.calificar(uci, 'mejor');
      i += 1;
      pintar();
      seguir(guiada ? RESPUESTA_MS : 450);
    }

    function empezar() {
      i = 0;
      falladas = 0;
      controles.replaceChildren();
      tablero.interrumpir();
      tablero.limpiar();
      tablero.poner(inicio);
      tablero.permitir(false);
      pintar();
      if (!guiada) maestro.decir('Your turn. Play the whole line.');
      seguir();
    }

    mover = (sentido) => {
      if (ocupado) return;
      const nueva = Math.max(0, Math.min(i, vista_ + sentido));
      if (nueva === vista_) return;
      if (nueva === i && i < pasos.length) return void situar();
      tablero.interrumpir();
      tablero.limpiar();
      tablero.permitir(false);
      vista_ = nueva;
      tablero.poner(fenEn(nueva), uciEn(nueva));
    };

    vista.replaceChildren(h('section', { class: 'leccion' },
      h('div', { class: 'leccion-tablero' }, tablero.nodo),
      h('div', { class: 'maestro' }, estado, h('div', {}, h('p', { class: 'tenue' }, leccion.titulo), h('h1', {}, leccion.elegida.apodo)), etapa, maestro.nodo, controles, lista)));
    empezar();
    return undefined;
  }

  function terminar() {
    mover = () => {};
    const hueco = h('div', { class: 'hueco' });
    const quedan = Math.max(0, nuevas.length - sesion.length);
    vista.replaceChildren(h('section', { class: 'final' }, entrenador('Good work. Now use it in a real game.', 'contento').nodo,
      h('div', { class: 'recuerdo' }, h('p', { class: 'entradilla' }, 'You practiced'), h('h1', {}, leccion.elegida.apodo), quedan > 0 && h('p', { class: 'entradilla' }, `${plural(quedan, 'line', 'lines')} left for another day.`)),
      h('div', { class: 'acciones' }, enlace(`/play/${usuario}/opening-${lado}`, { class: 'principal' }, 'Try it on a bot'), enlace(`/openings/${usuario}`, { class: 'secundario' }, 'Back to Openings')), hueco));
    Promise.all(guardados).then(() => montarDia(hueco, usuario, { festejar: true }));
    vista.querySelector('.principal').focus();
  }

  presentar(0);
}
