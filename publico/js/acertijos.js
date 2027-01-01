import { Chess } from '/chess.js';
import { alFlechear, api, avisar, enlace, h, pausa, presentes } from './dom.js';
import { bandaDia } from './dias.js';
import { FRASES } from './frases.js';
import { entrenador } from './peon.js';
import { Tablero } from './tablero.js';

const RESPUESTA_MS = 600;
const REINTENTOS = 3;
const REINTENTO_MS = 5000;
const SIN_NUEVO = 'No new puzzle';
const SIN_JUGAR = 'Today\'s puzzle';
const LADOS = { w: 'White', b: 'Black' };

const boton = (texto, alPulsar, clase = 'secundario') => h('button', { type: 'button', class: clase, onclick: alPulsar }, texto);

async function pedirOtro(vista) {
  for (let intento = 1; ; intento += 1) {
    try {
      return await api('acertijo/otro');
    } catch (fallo) {
      if (intento > REINTENTOS || !fallo.message.startsWith(SIN_NUEVO)) throw fallo;
      await pausa(REINTENTO_MS);
      if (!vista.isConnected) return null;
    }
  }
}

function linea(fen, pasos) {
  const [, turno, , , , inicio] = fen.split(' ');
  const desfase = turno === 'b' ? 1 : 0;
  return pasos.map(({ san }, i) => {
    const medio = i + desfase;
    const numero = Number(inicio) + Math.floor(medio / 2);
    if (medio % 2 === 0) return `${numero}. ${san}`;
    return i === 0 ? `${numero}... ${san}` : san;
  }).join(' ');
}

export async function verAcertijos(vista, contexto) {
  const [usuario] = contexto.partes;
  let mover = () => {};
  contexto.alSalir(alFlechear((sentido) => mover(sentido)));

  async function cargar(azar) {
    vista.replaceChildren(h('section', { class: 'espera' }, h('p', { class: 'lema', role: 'status' }, azar ? 'Finding a new puzzle…' : 'Getting today\'s puzzle…')));
    try {
      const acertijo = azar ? await pedirOtro(vista) : await api('acertijo');
      if (acertijo && vista.isConnected) presentar(acertijo);
    } catch (fallo) {
      if (vista.isConnected) fallar(fallo.message, azar);
    }
  }

  function fallar(mensaje, azar) {
    const sinHoy = !azar && mensaje.startsWith(SIN_JUGAR);
    const otra = boton(sinHoy ? 'Try another puzzle' : 'Try again', () => cargar(azar || sinHoy), 'principal');
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'No puzzle right now'), h('p', { class: 'lema', role: 'alert' }, mensaje),
      h('div', { class: 'acciones' }, otra, enlace(`/panel/${usuario}`, { class: 'secundario' }, 'Back to Training'))));
    otra.focus();
  }

  function presentar(acertijo) {
    const { fen, pasos, color } = acertijo;
    let indice = 0;
    let terminado = false;
    let jugadas = pasos;
    let posicion = 0;
    let fallada = false;
    let esperando = false;
    let cerrarMuestra = null;
    let revelado = false;

    const tablero = new Tablero({ orientacion: color, alJugar: (jugada) => responder(jugada), etiqueta: 'Puzzle board' });
    const maestro = entrenador(`${LADOS[color]} to move. ${pasos.length > 1 ? 'Find the best move.' : 'One move solves it.'}`);
    const controles = h('div', { class: 'acciones' });
    const solucion = h('div', { class: 'acertijo-solucion', hidden: true }, h('p', {}, `Answer: ${linea(fen, pasos)}`),
      acertijo.url && h('a', { class: 'texto', href: acertijo.url, target: '_blank', rel: 'noopener noreferrer' }, 'See it on Chess.com'));
    const dia = h('div', { class: 'hueco' });

    const pista = boton('Hint', () => {
      situar();
      tablero.marcar(pasos[indice].uci.slice(0, 2), 'pista');
      maestro.decir(FRASES.pista, 'pensando');
    });
    const rendirse = boton('Show me', () => mostrar());

    const ofrecer = (...botones) => {
      controles.replaceChildren(...presentes(botones));
      controles.querySelector('.principal')?.focus({ preventScroll: true });
    };

    function colocar(cual) {
      posicion = cual;
      tablero.interrumpir();
      tablero.limpiar();
      tablero.despacio(false);
      tablero.poner(cual ? jugadas[cual - 1].fen : fen, cual ? jugadas[cual - 1].uci : null);
      tablero.permitir(!terminado && cual === indice);
    }

    function situar() {
      fallada = false;
      colocar(indice);
      ofrecer(pista, rendirse);
    }

    function reintentar() {
      situar();
      maestro.decir('Look again. You can do it.');
    }

    function recorrer(sentido) {
      if (esperando) return;
      if (fallada) {
        if (sentido < 0) reintentar();
        return;
      }
      const nueva = Math.min(terminado ? jugadas.length : indice, Math.max(0, posicion + sentido));
      if (nueva === posicion) return;
      colocar(nueva);
      if (nueva % 2 === 1) tablero.calificar(jugadas[nueva - 1].uci, 'mejor');
      cerrarMuestra?.();
    }

    function terminar() {
      terminado = true;
      tablero.permitir(false);
      solucion.hidden = false;
    }

    const otro = () => {
      const siguiente = boton('Another puzzle', async () => {
        cerrarMuestra = null;
        siguiente.disabled = true;
        ofrecer(siguiente);
        tablero.interrumpir();
        maestro.decir('Finding a new puzzle…', 'pensando');
        try {
          const nuevo = await pedirOtro(vista);
          if (nuevo && vista.isConnected) presentar(nuevo);
        } catch (fallo) {
          if (!vista.isConnected) return;
          if (!fallo.message.startsWith(SIN_NUEVO)) avisar(fallo.message);
          maestro.decir('No new puzzle yet. Try again later.');
          siguiente.disabled = false;
          ofrecer(siguiente, repetir());
        }
      }, 'principal');
      return siguiente;
    };

    const repetir = () => boton('Solve it again', () => {
      indice = 0;
      terminado = false;
      jugadas = pasos;
      solucion.hidden = true;
      situar();
      maestro.decir('Your turn. Play it from the start.');
    });

    async function contar() {
      if (revelado) return;
      try {
        dia.replaceChildren(bandaDia(usuario, await api(`dia/${usuario}`, { acertijo: fen }), { festejar: true }));
      } catch (fallo) {
        avisar(fallo.message);
      }
    }

    async function mostrar() {
      revelado = true;
      const desde = indice;
      terminar();
      maestro.decir('Watch the answer.', 'pensando');
      const siguiente = otro();
      ofrecer(siguiente);
      fallada = false;
      posicion = desde;
      cerrarMuestra = () => {
        cerrarMuestra = null;
        maestro.decir('That was the answer. Want to try it?');
        ofrecer(siguiente, repetir());
      };
      const completo = await tablero.reproducir(desde ? pasos[desde - 1].fen : fen, pasos.slice(desde), {
        alPaso: (i, paso) => {
          posicion = desde + i + 1;
          if (i % 2 === 0) tablero.calificar(paso.uci, 'mejor');
        },
      });
      if (completo) cerrarMuestra?.();
    }

    async function responder({ uci, fen: resultante }) {
      const esperada = uci === pasos[indice].uci;
      const mate = new Chess(resultante).isCheckmate();
      if (!esperada && !mate) {
        fallada = true;
        tablero.calificar(uci, 'error');
        maestro.decir('Not quite. Try again.');
        ofrecer(boton('Try again', reintentar, 'principal'), rendirse);
        return;
      }
      tablero.calificar(uci, 'mejor');
      if (mate || indice === pasos.length - 1) {
        jugadas = [...pasos.slice(0, indice), { uci, fen: resultante }];
        posicion = jugadas.length;
        terminar();
        maestro.decir(esperada ? 'Solved! Nice work.' : 'Checkmate! That solves it too.', 'contento');
        ofrecer(otro(), repetir());
        contar();
        return;
      }
      const respuesta = pasos[indice + 1];
      maestro.decir('Yes! Keep going.', 'contento');
      esperando = true;
      pista.disabled = true;
      rendirse.disabled = true;
      const turno = tablero.interrumpir();
      await pausa(RESPUESTA_MS);
      esperando = false;
      pista.disabled = false;
      rendirse.disabled = false;
      if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
      indice += 2;
      posicion = indice;
      tablero.despacio(true);
      tablero.quitarCalificacion();
      tablero.poner(respuesta.fen, respuesta.uci);
      tablero.permitir(true);
      ofrecer(pista, rendirse);
      maestro.decir(`They played ${respuesta.san}. Your move.`);
    }

    vista.replaceChildren(h('section', { class: 'leccion acertijo' },
      h('div', { class: 'leccion-tablero' }, tablero.nodo),
      h('div', { class: 'maestro' }, h('h1', {}, acertijo.titulo), maestro.nodo, controles, solucion, dia)));
    situar();
    mover = recorrer;
  }

  await cargar(false);
}
