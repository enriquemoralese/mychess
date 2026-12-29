import { api, avisar, enlace, h, plural } from './dom.js';
import { Tablero } from './tablero.js';
import { alternarVoz, callar, conVoz, decir } from './voz.js';

const INTENTOS = 2;

const botonVoz = () => {
  const boton = h('button', { type: 'button', class: 'texto', onclick: () => { alternarVoz(); pintar(); } });
  const pintar = () => {
    boton.textContent = conVoz() ? 'Silenciar voz' : 'Activar voz';
  };
  pintar();
  return boton;
};

export async function verLeccion(vista, contexto) {
  const [usuario, tema = ''] = contexto.partes;
  const leccion = await api(`leccion/${usuario}/${tema}`);
  await correr(vista, usuario, leccion.ejercicios, {
    titulo: leccion.nombre,
    apertura: `Hoy trabajamos ${leccion.nombre.toLowerCase()}. Te pasó ${plural(leccion.veces, 'vez', 'veces')} en ${leccion.partidas} de tus ${plural(leccion.total, 'partida', 'partidas')}.`,
    cierre: leccion.habito,
  });
}

export async function verRepaso(vista, { partes: [usuario] }) {
  const { ejercicios } = await api(`repaso/${usuario}`);
  if (!ejercicios.length) {
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'Repaso al día'), h('p', { class: 'lema' }, 'Tus ejercicios regresan solos cuando toca recordarlos.'),
      h('div', { class: 'acciones' }, enlace(`/panel/${usuario}`, { class: 'principal' }, 'Volver al panel'))));
    return;
  }
  await correr(vista, usuario, ejercicios, {
    titulo: 'Repaso',
    apertura: `Tienes ${plural(ejercicios.length, 'posición', 'posiciones')} de tus propias partidas.`,
    cierre: 'Lo que resolviste regresa en unos días. Lo que falló vuelve en tu próximo repaso.',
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
    const resumen = `Resolviste ${aciertos} de ${ejercicios.length} a la primera.`;
    vista.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, resumen), h('p', { class: 'lema' }, textos.cierre),
      h('div', { class: 'acciones' }, enlace(`/panel/${usuario}`, { class: 'principal' }, 'Volver al panel'), enlace(`/repaso/${usuario}`, { class: 'secundario' }, 'Seguir con el repaso'))));
    decir(`${resumen} ${textos.cierre}`);
  };
  siguiente();
}

function presentar(vista, usuario, ejercicio, { numero, total, textos, siguiente, anotar }) {
  let intentos = 0;
  let ayudado = false;
  let resuelto = false;
  const tablero = new Tablero({ orientacion: ejercicio.color, alJugar: (jugada) => responder(jugada), etiqueta: 'Tablero del ejercicio' });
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
    hablar('Mira la pieza marcada. ¿A dónde quiere ir?');
  } }, 'Pista');
  const rendirse = h('button', { type: 'button', class: 'secundario', onclick: () => resolver(false, 'Vamos a verlo juntos.') }, 'Ver respuesta');

  function preguntar() {
    callar();
    tablero.limpiar();
    tablero.poner(ejercicio.antes);
    tablero.permitir(true);
    controles.replaceChildren(pista, rendirse);
    hablar(`Juegas con ${ejercicio.color === 'w' ? 'blancas' : 'negras'}. En esta posición elegiste mal. ¿Qué juegas ahora?`);
  }

  async function responder({ uci, san }) {
    if (ejercicio.aceptadas.includes(uci)) return resolver(!ayudado && intentos === 0, uci === ejercicio.ideal[0].uci ? 'Exacto, esa era.' : 'Muy bien, esa también funciona.');
    let aceptada = false;
    if (uci !== ejercicio.uci) {
      mensaje.textContent = 'Déjame revisar esa jugada.';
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
    if (aceptada) return resolver(!ayudado && intentos === 0, 'Muy bien, esa también funciona.');
    intentos += 1;
    if (intentos >= INTENTOS) return resolver(false, 'Tampoco. Vamos a verlo juntos.');
    tablero.marcar(uci.slice(2, 4), 'falla');
    const turno = tablero.interrumpir();
    await hablar(uci === ejercicio.uci ? `Eso mismo jugaste en la partida, y te costó caro. Busca otra.` : `Con ${notacion(san)} pierdes ventaja. Te queda un intento.`);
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
    const continuar = h('button', { type: 'button', class: 'principal', onclick: () => { callar(); tablero.interrumpir(); siguiente(); } }, numero + 1 < total ? 'Siguiente' : 'Terminar');
    controles.replaceChildren(continuar, h('button', { type: 'button', class: 'secundario', onclick: verPropia }, 'Mi jugada'), h('button', { type: 'button', class: 'secundario', onclick: verIdeal }, 'La mejor'));
    detalle.replaceChildren(h('dl', {},
      h('dt', {}, 'Qué pasó'), h('dd', {}, ejercicio.falla),
      h('dt', {}, 'Qué convenía'), h('dd', {}, ejercicio.correccion),
      h('dt', {}, 'Cuánto costó'), h('dd', {}, ejercicio.impacto),
      h('dt', {}, 'Para la próxima'), h('dd', {}, ejercicio.habito)),
    enlace(`/partida/${usuario}/${ejercicio.partida}?n=${ejercicio.n}`, { class: 'texto' }, 'Ver la partida completa'));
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
      h('div', { class: 'pasos', role: 'img', 'aria-label': `Ejercicio ${numero + 1} de ${total}` }, Array.from({ length: total }, (_, i) => h('span', { class: i < numero ? 'hecho' : i === numero ? 'actual' : '' }))),
      mensaje, controles, detalle)));

  (async () => {
    tablero.poner(ejercicio.inicio);
    controles.replaceChildren(h('button', { type: 'button', class: 'secundario', onclick: saltarIntro }, 'Saltar a la posición'));
    const turno = tablero.interrumpir();
    await hablar(`${numero === 0 ? `${textos.apertura} ` : ''}Partida contra ${ejercicio.rival}. Mira cómo llegaste aquí.`);
    if (turno !== tablero.turno || !tablero.nodo.isConnected) return;
    if (await tablero.reproducir(ejercicio.inicio, ejercicio.preludio, { ritmo: 800 })) preguntar();
  })();
}

const notacion = (san) => san.replace(/[KQRBN]/g, (letra) => ({ K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' })[letra]);
