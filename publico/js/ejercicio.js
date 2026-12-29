import { alFlechear, api, avisar, enlace, h, plural, tiempoDeLectura } from './dom.js';
import { Tablero } from './tablero.js';

const INTENTOS = 2;

export async function verLeccion(vista, contexto) {
  const [usuario, tema = ''] = contexto.partes;
  const leccion = await api(`leccion/${usuario}/${tema}`);
  await correr(vista, usuario, leccion.ejercicios, {
    alSalir: contexto.alSalir,
    titulo: leccion.nombre,
    apertura: `Today we work on ${leccion.nombre.toLowerCase()}. It happened ${plural(leccion.veces, 'time', 'times')} in ${leccion.partidas} of your ${plural(leccion.total, 'game', 'games')}.`,
    cierre: leccion.habito,
  });
}

export async function verRepaso(vista, { partes: [usuario], alSalir }) {
  const { ejercicios } = await api(`repaso/${usuario}`);
  if (!ejercicios.length) {
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'All caught up'), h('p', { class: 'lema' }, 'Your exercises come back on their own when it is time to remember them.'),
      h('div', { class: 'acciones' }, enlace(`/panel/${usuario}`, { class: 'principal' }, 'Back to panel'))));
    return;
  }
  await correr(vista, usuario, ejercicios, {
    alSalir,
    titulo: 'Review',
    apertura: `You have ${plural(ejercicios.length, 'position', 'positions')} from your own games.`,
    cierre: 'What you solved comes back in a few days. What you missed returns in your next review.',
  });
}

const preparar = (fen, esperar) => api('preparar', { fen, esperar }).catch(() => {});

async function adelantar(vista, ejercicios) {
  for (const { antes } of ejercicios) {
    if (!vista.isConnected) return;
    await preparar(antes, true);
  }
}

function correr(vista, usuario, ejercicios, textos) {
  let indice = 0;
  let aciertos = 0;
  let mover = () => {};
  textos.alSalir(alFlechear((sentido) => mover(sentido)));
  const siguiente = () => {
    if (!vista.isConnected) return;
    if (indice < ejercicios.length) {
      const numero = indice;
      indice += 1;
      mover = presentar(vista, usuario, ejercicios[numero], { numero, total: ejercicios.length, textos, siguiente, anotar: (acierto) => { aciertos += acierto ? 1 : 0; } });
      return;
    }
    mover = () => {};
    const resumen = `You solved ${aciertos} of ${ejercicios.length} on the first try.`;
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, resumen), h('p', { class: 'lema' }, textos.cierre),
      h('div', { class: 'acciones' }, enlace(`/panel/${usuario}`, { class: 'principal' }, 'Back to panel'), enlace(`/review/${usuario}`, { class: 'secundario' }, 'Keep reviewing'))));
  };
  siguiente();
  adelantar(vista, ejercicios);
}

function presentar(vista, usuario, ejercicio, { numero, total, textos, siguiente, anotar }) {
  let intentos = 0;
  let ayudado = false;
  let resuelto = false;
  let juzgando = false;
  let preguntada = false;
  let paso = -1;
  const mejor = ejercicio.ideal[0].uci;
  const previa = { fen: ejercicio.inicio, pasos: ejercicio.preludio };
  const castigo = { fen: ejercicio.antes, pasos: ejercicio.castigo.slice(0, 6) };
  const ideal = { fen: ejercicio.antes, pasos: ejercicio.ideal.slice(0, 5) };
  let recorrido = previa;
  preparar(ejercicio.antes, false);
  const tablero = new Tablero({ orientacion: ejercicio.color, alJugar: (jugada) => responder(jugada), etiqueta: 'Exercise board' });
  const mensaje = h('p', { class: 'mensaje', role: 'status', 'aria-live': 'polite' });
  const detalle = h('div', { class: 'detalle-leccion' });
  const controles = h('div', { class: 'acciones' });

  const explicar = (texto) => {
    mensaje.textContent = texto;
    return tiempoDeLectura(texto);
  };
  const senalar = () => {
    if (paso !== 0 || recorrido === previa) return;
    tablero.calificar(recorrido.pasos[0].uci, recorrido === castigo ? ejercicio.clase : 'mejor');
    if (recorrido === castigo) tablero.flecha(mejor, 'ideal');
  };
  const recorrer = (linea, { hasta = linea.pasos.length, ...opciones }) => {
    recorrido = linea;
    paso = -1;
    return tablero.reproducir(linea.fen, linea.pasos.slice(0, hasta), { ...opciones, alPaso: (i) => { paso = i; senalar(); } });
  };
  const mostrarFantasma = () => {
    recorrido = ideal;
    paso = -1;
    tablero.limpiar();
    tablero.poner(ejercicio.antes);
    tablero.fantasma(mejor);
  };
  const mover = (sentido) => {
    if (juzgando) return;
    const ultimo = recorrido.pasos.length - 1;
    tablero.interrumpir();
    tablero.limpiar();
    tablero.permitir(false);
    paso = Math.min(ultimo, Math.max(-1, paso + sentido));
    if (!resuelto && paso === ultimo) {
      if (preguntada) situar();
      else preguntar();
    } else if (recorrido === ideal && paso === -1) mostrarFantasma();
    else {
      tablero.poner(recorrido.pasos[paso]?.fen ?? recorrido.fen, recorrido.pasos[paso]?.uci);
      senalar();
    }
  };
  function situar() {
    paso = previa.pasos.length - 1;
    tablero.limpiar();
    tablero.poner(ejercicio.antes);
    tablero.permitir(true);
  }
  const saltarIntro = () => {
    tablero.interrumpir();
    preguntar();
  };
  const pista = h('button', { type: 'button', class: 'secundario', onclick: () => {
    ayudado = true;
    tablero.interrumpir();
    situar();
    tablero.marcar(mejor.slice(0, 2), 'pista');
    explicar('Look at the marked piece. Where does it want to go?');
  } }, 'Hint');
  const rendirse = h('button', { type: 'button', class: 'secundario', onclick: () => resolver(false, 'Let\'s look at it together.') }, 'Show answer');

  function preguntar() {
    preguntada = true;
    situar();
    controles.replaceChildren(pista, rendirse);
    explicar(`You have the ${ejercicio.color === 'w' ? 'white' : 'black'} pieces. You went wrong in this position. What do you play now?`);
  }

  async function responder({ uci, san }) {
    if (ejercicio.aceptadas.includes(uci)) {
      tablero.calificar(uci, uci === mejor ? 'mejor' : 'buena');
      return resolver(!ayudado && intentos === 0, uci === mejor ? 'Exactly, that was it.' : 'Well done, that works too.');
    }
    let aceptada = false;
    let clase = ejercicio.clase;
    if (uci !== ejercicio.uci) {
      const espera = setTimeout(() => { if (!resuelto) mensaje.textContent = 'Let me check that move.'; }, 200);
      pista.disabled = true;
      juzgando = true;
      try {
        ({ aceptada, clase } = await api('juzgar', { fen: ejercicio.antes, uci }));
      } catch (fallo) {
        if (resuelto) return undefined;
        avisar(fallo.message);
        tablero.poner(ejercicio.antes);
        tablero.permitir(true);
        return undefined;
      } finally {
        clearTimeout(espera);
        pista.disabled = false;
        juzgando = false;
      }
    }
    if (!tablero.nodo.isConnected || resuelto) return undefined;
    tablero.calificar(uci, clase);
    if (aceptada) return resolver(!ayudado && intentos === 0, 'Well done, that works too.');
    intentos += 1;
    if (intentos >= INTENTOS) return resolver(false, 'Not that one either. Let\'s look at it together.');
    const turno = tablero.interrumpir();
    await explicar(uci === ejercicio.uci ? 'That is what you played in the game, and it cost you. Look for something else.' : `${san} loses ground. You have one try left.`);
    if (resuelto || turno !== tablero.turno || !tablero.nodo.isConnected) return undefined;
    situar();
    return undefined;
  }

  const verPropia = () => {
    mensaje.textContent = ejercicio.falla;
    recorrer(castigo, { ritmo: 1100 });
  };
  const verIdeal = () => {
    mensaje.textContent = ejercicio.correccion;
    recorrer(ideal, { ritmo: 1100 });
  };

  async function resolver(acierto, frase) {
    if (resuelto) return;
    resuelto = true;
    juzgando = false;
    recorrido = castigo;
    paso = -1;
    tablero.permitir(false);
    anotar(acierto);
    api(`repaso/${usuario}`, { id: ejercicio.id, acierto }).catch((fallo) => avisar(fallo.message));
    const continuar = h('button', { type: 'button', class: 'principal', onclick: () => { tablero.interrumpir(); siguiente(); } }, numero + 1 < total ? 'Next' : 'Finish');
    controles.replaceChildren(continuar, h('button', { type: 'button', class: 'secundario', onclick: verPropia }, 'My move'), h('button', { type: 'button', class: 'secundario', onclick: verIdeal }, 'Best move'));
    detalle.replaceChildren(h('dl', {},
      h('dt', {}, 'What happened'), h('dd', {}, ejercicio.falla),
      h('dt', {}, 'What was better'), h('dd', {}, ejercicio.correccion),
      h('dt', {}, 'What it cost'), h('dd', {}, ejercicio.impacto),
      h('dt', {}, 'Next time'), h('dd', {}, ejercicio.habito)),
    enlace(`/game/${usuario}/${ejercicio.partida}?n=${ejercicio.n}`, { class: 'texto' }, 'See the full game'));
    continuar.focus();
    const inicio = tablero.interrumpir();
    await explicar(frase);
    if (inicio !== tablero.turno || !tablero.nodo.isConnected) return;
    const repeticion = recorrer(castigo, { hasta: 3, ritmo: 1300 });
    const turno = tablero.turno;
    await Promise.all([explicar(ejercicio.falla), repeticion]);
    if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
    mostrarFantasma();
    explicar(ejercicio.correccion);
  }

  vista.replaceChildren(h('section', { class: 'leccion' },
    h('div', { class: 'leccion-tablero' }, tablero.nodo),
    h('div', { class: 'maestro' },
      h('h1', {}, textos.titulo),
      h('div', { class: 'pasos', role: 'img', 'aria-label': `Exercise ${numero + 1} of ${total}` }, Array.from({ length: total }, (_, i) => h('span', { class: i < numero ? 'hecho' : i === numero ? 'actual' : '' }))),
      mensaje, controles, detalle)));

  (async () => {
    tablero.poner(ejercicio.inicio);
    controles.replaceChildren(h('button', { type: 'button', class: 'secundario', onclick: saltarIntro }, 'Skip to the position'));
    const turno = tablero.interrumpir();
    await explicar(`${numero === 0 ? `${textos.apertura} ` : ''}Game against ${ejercicio.rival}. Watch how you got here.`);
    if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
    if (await recorrer(previa, { ritmo: 800 })) preguntar();
  })();
  return mover;
}
