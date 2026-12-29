import { api, avisar, enlace, h, plural } from './dom.js';
import { Tablero } from './tablero.js';
import { alternarVoz, callar, conVoz, decir } from './voz.js';

const INTENTOS = 2;

const botonVoz = () => {
  const boton = h('button', { type: 'button', class: 'texto', onclick: () => { alternarVoz(); pintar(); } });
  const pintar = () => {
    boton.textContent = conVoz() ? 'Mute voice' : 'Turn on voice';
  };
  pintar();
  return boton;
};

export async function verLeccion(vista, contexto) {
  const [usuario, tema = ''] = contexto.partes;
  const leccion = await api(`leccion/${usuario}/${tema}`);
  await correr(vista, usuario, leccion.ejercicios, {
    titulo: leccion.nombre,
    apertura: `Today we work on ${leccion.nombre.toLowerCase()}. It happened ${plural(leccion.veces, 'time', 'times')} in ${leccion.partidas} of your ${plural(leccion.total, 'game', 'games')}.`,
    cierre: leccion.habito,
  });
}

export async function verRepaso(vista, { partes: [usuario] }) {
  const { ejercicios } = await api(`repaso/${usuario}`);
  if (!ejercicios.length) {
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'All caught up'), h('p', { class: 'lema' }, 'Your exercises come back on their own when it is time to remember them.'),
      h('div', { class: 'acciones' }, enlace(`/panel/${usuario}`, { class: 'principal' }, 'Back to panel'))));
    return;
  }
  await correr(vista, usuario, ejercicios, {
    titulo: 'Review',
    apertura: `You have ${plural(ejercicios.length, 'position', 'positions')} from your own games.`,
    cierre: 'What you solved comes back in a few days. What you missed returns in your next review.',
  });
}

function correr(vista, usuario, ejercicios, textos) {
  let indice = 0;
  let aciertos = 0;
  const siguiente = () => {
    if (!vista.isConnected) return;
    if (indice < ejercicios.length) {
      const numero = indice;
      indice += 1;
      presentar(vista, usuario, ejercicios[numero], { numero, total: ejercicios.length, textos, siguiente, anotar: (acierto) => { aciertos += acierto ? 1 : 0; } });
      return;
    }
    const resumen = `You solved ${aciertos} of ${ejercicios.length} on the first try.`;
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, resumen), h('p', { class: 'lema' }, textos.cierre),
      h('div', { class: 'acciones' }, enlace(`/panel/${usuario}`, { class: 'principal' }, 'Back to panel'), enlace(`/review/${usuario}`, { class: 'secundario' }, 'Keep reviewing'))));
    decir(`${resumen} ${textos.cierre}`);
  };
  siguiente();
}

function presentar(vista, usuario, ejercicio, { numero, total, textos, siguiente, anotar }) {
  let intentos = 0;
  let ayudado = false;
  let resuelto = false;
  const tablero = new Tablero({ orientacion: ejercicio.color, alJugar: (jugada) => responder(jugada), etiqueta: 'Exercise board' });
  const mensaje = h('p', { class: 'mensaje', role: 'status', 'aria-live': 'polite' });
  const detalle = h('div', { class: 'detalle-leccion' });
  const controles = h('div', { class: 'acciones' });

  const hablar = (texto) => {
    mensaje.textContent = texto;
    return decir(texto);
  };
  const saltarIntro = () => {
    tablero.interrumpir();
    preguntar();
  };
  const pista = h('button', { type: 'button', class: 'secundario', onclick: () => {
    ayudado = true;
    tablero.interrumpir();
    tablero.limpiar();
    tablero.poner(ejercicio.antes);
    tablero.permitir(true);
    tablero.marcar(ejercicio.ideal[0].uci.slice(0, 2), 'pista');
    hablar('Look at the marked piece. Where does it want to go?');
  } }, 'Hint');
  const rendirse = h('button', { type: 'button', class: 'secundario', onclick: () => resolver(false, 'Let\'s look at it together.') }, 'Show answer');

  function preguntar() {
    callar();
    tablero.limpiar();
    tablero.poner(ejercicio.antes);
    tablero.permitir(true);
    controles.replaceChildren(pista, rendirse);
    hablar(`You have the ${ejercicio.color === 'w' ? 'white' : 'black'} pieces. You went wrong in this position. What do you play now?`);
  }

  async function responder({ uci, san }) {
    if (ejercicio.aceptadas.includes(uci)) return resolver(!ayudado && intentos === 0, uci === ejercicio.ideal[0].uci ? 'Exactly, that was it.' : 'Well done, that works too.');
    let aceptada = false;
    if (uci !== ejercicio.uci) {
      mensaje.textContent = 'Let me check that move.';
      pista.disabled = true;
      try {
        aceptada = (await api('juzgar', { fen: ejercicio.antes, uci })).aceptada;
      } catch (fallo) {
        if (resuelto) return undefined;
        avisar(fallo.message);
        tablero.poner(ejercicio.antes);
        tablero.permitir(true);
        return undefined;
      } finally {
        pista.disabled = false;
      }
    }
    if (!tablero.nodo.isConnected || resuelto) return undefined;
    if (aceptada) return resolver(!ayudado && intentos === 0, 'Well done, that works too.');
    intentos += 1;
    if (intentos >= INTENTOS) return resolver(false, 'Not that one either. Let\'s look at it together.');
    tablero.marcar(uci.slice(2, 4), 'falla');
    const turno = tablero.interrumpir();
    await hablar(uci === ejercicio.uci ? 'That is what you played in the game, and it cost you. Look for something else.' : `${san} loses ground. You have one try left.`);
    if (resuelto || turno !== tablero.turno || !tablero.nodo.isConnected) return undefined;
    tablero.limpiar();
    tablero.poner(ejercicio.antes);
    tablero.permitir(true);
    return undefined;
  }

  const verPropia = () => {
    callar();
    mensaje.textContent = ejercicio.falla;
    tablero.reproducir(ejercicio.antes, ejercicio.castigo.slice(0, 6), { ritmo: 1100 });
  };
  const verIdeal = () => {
    callar();
    mensaje.textContent = ejercicio.correccion;
    tablero.reproducir(ejercicio.antes, ejercicio.ideal.slice(0, 5), { fantasma: true, ritmo: 1100 });
  };

  async function resolver(acierto, frase) {
    if (resuelto) return;
    resuelto = true;
    tablero.permitir(false);
    anotar(acierto);
    api(`repaso/${usuario}`, { id: ejercicio.id, acierto }).catch((fallo) => avisar(fallo.message));
    const continuar = h('button', { type: 'button', class: 'principal', onclick: () => { callar(); tablero.interrumpir(); siguiente(); } }, numero + 1 < total ? 'Next' : 'Finish');
    controles.replaceChildren(continuar, h('button', { type: 'button', class: 'secundario', onclick: verPropia }, 'My move'), h('button', { type: 'button', class: 'secundario', onclick: verIdeal }, 'Best move'));
    detalle.replaceChildren(h('dl', {},
      h('dt', {}, 'What happened'), h('dd', {}, ejercicio.falla),
      h('dt', {}, 'What was better'), h('dd', {}, ejercicio.correccion),
      h('dt', {}, 'What it cost'), h('dd', {}, ejercicio.impacto),
      h('dt', {}, 'Next time'), h('dd', {}, ejercicio.habito)),
    enlace(`/game/${usuario}/${ejercicio.partida}?n=${ejercicio.n}`, { class: 'texto' }, 'See the full game'));
    continuar.focus();
    const inicio = tablero.interrumpir();
    await hablar(frase);
    if (inicio !== tablero.turno || !tablero.nodo.isConnected) return;
    const repeticion = tablero.reproducir(ejercicio.antes, ejercicio.castigo.slice(0, 3), { ritmo: 1300 });
    const turno = tablero.turno;
    await Promise.all([hablar(ejercicio.falla), repeticion]);
    if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
    tablero.limpiar();
    tablero.poner(ejercicio.antes);
    tablero.fantasma(ejercicio.ideal[0].uci);
    hablar(ejercicio.correccion);
  }

  vista.replaceChildren(h('section', { class: 'leccion' },
    h('div', { class: 'leccion-tablero' }, tablero.nodo),
    h('div', { class: 'maestro' },
      h('div', { class: 'maestro-cabeza' }, h('h1', {}, textos.titulo), botonVoz()),
      h('div', { class: 'pasos', role: 'img', 'aria-label': `Exercise ${numero + 1} of ${total}` }, Array.from({ length: total }, (_, i) => h('span', { class: i < numero ? 'hecho' : i === numero ? 'actual' : '' }))),
      mensaje, controles, detalle)));

  (async () => {
    tablero.poner(ejercicio.inicio);
    controles.replaceChildren(h('button', { type: 'button', class: 'secundario', onclick: saltarIntro }, 'Skip to the position'));
    const turno = tablero.interrumpir();
    await hablar(`${numero === 0 ? `${textos.apertura} ` : ''}Game against ${ejercicio.rival}. Watch how you got here.`);
    if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
    if (await tablero.reproducir(ejercicio.inicio, ejercicio.preludio, { ritmo: 800 })) preguntar();
  })();
}
