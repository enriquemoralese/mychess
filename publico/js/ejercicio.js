import { alFlechear, api, avisar, enlace, fecha, h, pausa, presentes } from './dom.js';
import { montarDia } from './dias.js';
import { FRASES, cierre } from './frases.js';
import { entrenador } from './peon.js';
import { Tablero } from './tablero.js';

const INTENTOS = 2;
const LLEGADA_MS = 700;

export async function verLeccion(vista, contexto) {
  const [usuario, tema = ''] = contexto.partes;
  const leccion = await api(`leccion/${usuario}/${tema}`);
  await correr(vista, usuario, leccion.ejercicios, { alSalir: contexto.alSalir, titulo: leccion.nombre, regla: leccion.regla });
}

export async function verMision(vista, contexto) {
  const [usuario, tema = ''] = contexto.partes;
  const practica = await api(`practica/${usuario}/${tema}`);
  await correr(vista, usuario, practica.ejercicios, {
    alSalir: contexto.alSalir,
    titulo: practica.mision,
    regla: practica.regla,
    hechas: practica.hechas,
    alTerminar: async () => {
      await api(`mision/${usuario}`, { accion: 'practicada', tema: practica.tema });
      await contexto.ir(`/panel/${usuario}`);
    },
  });
}

export async function verRepaso(vista, { partes: [usuario], alSalir }) {
  const { ejercicios } = await api(`repaso/${usuario}`);
  if (!ejercicios.length) {
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'All caught up'), h('p', { class: 'lema' }, 'Your exercises come back on their own when it is time to remember them.'),
      h('div', { class: 'acciones' }, enlace(`/panel/${usuario}`, { class: 'principal' }, 'Back to Training'))));
    return;
  }
  await correr(vista, usuario, ejercicios, { alSalir, titulo: 'Review', regla: null });
}

const preparar = (fen, esperar) => api('preparar', { fen, esperar }).catch(() => {});

async function adelantar(vista, ejercicios) {
  for (const { antes } of ejercicios) {
    if (!vista.isConnected) return;
    await preparar(antes, true);
  }
}

const boton = (texto, alPulsar, clase = 'secundario') => h('button', { type: 'button', class: clase, onclick: alPulsar }, texto);

function correr(vista, usuario, ejercicios, textos) {
  let indice = 0;
  let aciertos = 0;
  const { hechas = 0 } = textos;
  const guardados = [];
  let mover = () => {};
  textos.alSalir(alFlechear((sentido) => mover(sentido)));
  const siguiente = () => {
    if (!vista.isConnected) return;
    if (indice < ejercicios.length) {
      const numero = indice;
      indice += 1;
      mover = presentar(vista, usuario, ejercicios[numero], { numero: numero + hechas, total: ejercicios.length + hechas, guardados, textos, siguiente, anotar: (acierto) => { aciertos += acierto ? 1 : 0; } });
      return;
    }
    mover = () => {};
    const hueco = h('div', { class: 'hueco' });
    vista.replaceChildren(terminar(usuario, textos, cierre(aciertos, ejercicios.length), hueco));
    Promise.all(guardados).then(() => montarDia(hueco, usuario, { festejar: true }));
    vista.querySelector('.principal').focus();
  };
  siguiente();
  adelantar(vista, ejercicios);
}

function terminar(usuario, { alTerminar, regla }, frase, hueco) {
  const seguir = alTerminar
    ? boton('Continue', async () => {
      seguir.disabled = true;
      try {
        await alTerminar();
      } catch (fallo) {
        avisar(fallo.message);
        seguir.disabled = false;
      }
    }, 'principal')
    : enlace(`/panel/${usuario}`, { class: 'principal' }, 'Back to Training');
  return h('section', { class: 'final' }, entrenador(frase, 'contento').nodo,
    regla && h('div', { class: 'recuerdo' }, h('p', { class: 'entradilla' }, 'In your next game'), h('h1', {}, regla)),
    h('div', { class: 'acciones' }, seguir), hueco);
}

function presentar(vista, usuario, ejercicio, { numero, total, guardados, textos, siguiente, anotar }) {
  const { antes, castigo, ideal, guion, preludio } = ejercicio;
  const mejor = ideal[0].uci;
  const llegada = preludio.at(-1);
  let intentos = 0;
  let ayudado = false;
  let resuelto = false;
  let juzgando = false;
  let paso = -1;
  let previo = preludio.length - 1;
  preparar(antes, false);

  const tablero = new Tablero({ orientacion: ejercicio.color, alJugar: (jugada) => responder(jugada), etiqueta: 'Exercise board' });
  const maestro = entrenador(numero ? FRASES.otra : FRASES.primera);
  const controles = h('div', { class: 'acciones' });
  const detalle = h('div', {});

  const pista = boton('Hint', () => {
    ayudado = true;
    situar();
    tablero.marcar(mejor.slice(0, 2), 'pista');
    maestro.decir(FRASES.pista, 'pensando');
  });
  const rendirse = boton('Show me', () => {
    registrar(false);
    explicar(0);
  });

  const ofrecer = (principal, ...otros) => {
    controles.replaceChildren(...presentes([principal, ...otros]));
    principal.focus({ preventScroll: true });
  };

  function situar() {
    previo = preludio.length - 1;
    tablero.interrumpir();
    tablero.limpiar();
    tablero.despacio(false);
    tablero.poner(antes, llegada?.uci);
    tablero.permitir(true);
    controles.replaceChildren(pista, rendirse);
  }

  function recordar(sentido) {
    previo = Math.min(preludio.length - 1, Math.max(-1, previo + sentido));
    if (previo === preludio.length - 1) return situar();
    tablero.interrumpir();
    tablero.limpiar();
    tablero.permitir(false);
    return tablero.poner(preludio[previo]?.fen ?? ejercicio.inicio, preludio[previo]?.uci);
  }

  function registrar(acierto) {
    if (resuelto) return;
    resuelto = true;
    tablero.permitir(false);
    anotar(acierto);
    guardados.push(api(`repaso/${usuario}`, { id: ejercicio.id, acierto }).catch((fallo) => avisar(fallo.message)));
  }

  const avanzar = () => boton(numero + 1 < total ? 'Next position' : 'Finish', () => {
    tablero.interrumpir();
    siguiente();
  }, 'principal');

  function explicar(cual) {
    paso = Math.min(guion.length - 1, Math.max(0, cual));
    const { linea, paso: i, texto } = guion[paso];
    const ultimo = paso === guion.length - 1;
    tablero.interrumpir();
    tablero.limpiar();
    tablero.despacio(true);
    if (linea === 'ideal') {
      tablero.poner(antes);
      tablero.fantasma(mejor);
    } else {
      tablero.poner(castigo[i].fen, castigo[i].uci);
      if (i === 0) tablero.calificar(castigo[0].uci, ejercicio.clase);
    }
    maestro.decir(texto);
    ofrecer(ultimo ? avanzar() : boton('Next', () => explicar(paso + 1), 'principal'), paso > 0 && boton('Back', () => explicar(paso - 1)));
    if (ultimo) mostrarDetalle();
  }

  function mostrarDetalle() {
    detalle.replaceChildren(h('details', { class: 'mas' }, h('summary', {}, 'More detail'),
      h('p', {}, ejercicio.falla), h('p', {}, ejercicio.correccion), h('p', {}, ejercicio.impacto),
      enlace(`/game/${usuario}/${ejercicio.partida}?n=${ejercicio.n}`, { class: 'texto' }, 'See the full game')));
  }

  function acertar(uci) {
    const exacta = uci === mejor;
    registrar(!ayudado && intentos === 0);
    maestro.decir(exacta ? FRASES.exacta : FRASES.buena, 'contento');
    ofrecer(avanzar(), boton('Show me why', () => explicar(0)));
  }

  async function juzgar(uci) {
    const espera = setTimeout(() => { if (!resuelto) maestro.decir(FRASES.revisando, 'pensando'); }, 200);
    pista.disabled = true;
    juzgando = true;
    try {
      return await api('juzgar', { fen: antes, uci });
    } finally {
      clearTimeout(espera);
      pista.disabled = false;
      juzgando = false;
    }
  }

  async function responder({ uci }) {
    if (ejercicio.aceptadas.includes(uci)) {
      tablero.calificar(uci, uci === mejor ? 'mejor' : 'buena');
      return acertar(uci);
    }
    let veredicto = { aceptada: false, clase: ejercicio.clase };
    if (uci !== ejercicio.uci) {
      try {
        veredicto = await juzgar(uci);
      } catch (fallo) {
        if (resuelto || !tablero.nodo.isConnected) return undefined;
        avisar(fallo.message);
        maestro.decir(FRASES.primera);
        return situar();
      }
    }
    if (!tablero.nodo.isConnected || resuelto) return undefined;
    tablero.calificar(uci, veredicto.clase);
    if (veredicto.aceptada) return acertar(uci);
    intentos += 1;
    if (intentos >= INTENTOS) {
      registrar(false);
      maestro.decir(FRASES.agotada);
      return ofrecer(boton('Show me', () => explicar(0), 'principal'));
    }
    maestro.decir(uci === ejercicio.uci ? FRASES.repetida : FRASES.casi);
    return ofrecer(boton('Try again', situar, 'principal'), rendirse);
  }

  vista.replaceChildren(h('section', { class: 'leccion' },
    h('div', { class: 'leccion-tablero' }, tablero.nodo),
    h('div', { class: 'maestro' },
      h('div', { class: 'pasos', role: 'img', 'aria-label': `Position ${numero + 1} of ${total}` }, Array.from({ length: total }, (_, i) => h('span', { class: i < numero ? 'hecho' : i === numero ? 'actual' : '' }))),
      h('h1', {}, textos.titulo),
      maestro.nodo, controles, detalle,
      h('p', { class: 'tenue' }, `You have the ${ejercicio.color === 'w' ? 'white' : 'black'} pieces. Your game against ${ejercicio.rival}, ${fecha(ejercicio.fecha)}.`))));

  controles.replaceChildren(pista, rendirse);
  tablero.poner(preludio.at(-2)?.fen ?? ejercicio.inicio);
  const turno = tablero.interrumpir();
  pausa(LLEGADA_MS).then(() => {
    if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
    tablero.despacio(true);
    tablero.poner(antes, llegada?.uci);
    tablero.permitir(true);
  });

  return (sentido) => {
    if (juzgando) return;
    if (!resuelto) recordar(sentido);
    else if (paso >= 0 || sentido > 0) explicar(paso + sentido);
  };
}
