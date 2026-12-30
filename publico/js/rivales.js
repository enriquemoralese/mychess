import { api, enlace, fecha, h, plural } from './dom.js';
import { barra, signo } from './graficas.js';
import { seguirHistoria } from './historia.js';
import { entrenador } from './peon.js';
import { seccion, tabla } from './secciones.js';
import { Tablero } from './tablero.js';

const RITMOS = { bala: 'bullet', blitz: 'blitz', 'rápida': 'rapid', diaria: 'daily' };
const RESULTADOS = { 1: 'You won', 0.5: 'Draw', 0: 'You lost' };
const FINALES = { checkmated: 'Checkmated', resigned: 'Resigned', timeout: 'Ran out of time', abandoned: 'Left the game' };
const USUARIO = /^[a-z0-9_-]{2,30}$/i;

const enRitmos = (ritmos) => (ritmos.length === 1 ? `all ${RITMOS[ritmos[0].ritmo]}` : ritmos.map(({ ritmo, partidas }) => `${partidas} ${RITMOS[ritmo]}`).join(', '));
const marca = ({ ganadas, tablas, perdidas }) => `${ganadas} won, ${perdidas} lost${tablas ? `, ${tablas} drawn` : ''}`;
const rutaRival = (usuario, rival) => `/rivals/${usuario}/${encodeURIComponent(rival)}`;

function buscador(usuario, ir) {
  const campo = h('input', { id: 'rival', name: 'usuario', type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'search', placeholder: 'Their Chess.com username', 'aria-describedby': 'rival-error' });
  const error = h('p', { id: 'rival-error', class: 'error', role: 'alert' });
  const enviar = (evento) => {
    evento.preventDefault();
    const rival = campo.value.trim().replace(/^@/, '');
    let fallo = '';
    if (!USUARIO.test(rival)) fallo = 'Type a Chess.com username, like hikaru.';
    else if (rival.toLowerCase() === usuario.toLowerCase()) fallo = 'That\'s you! Type your opponent\'s username.';
    error.textContent = fallo;
    campo.setAttribute('aria-invalid', String(Boolean(fallo)));
    if (fallo) campo.focus();
    else ir(rutaRival(usuario, rival));
  };
  return h('form', { class: 'entrada rival-buscador', onsubmit: enviar, novalidate: true },
    h('label', { for: 'rival' }, 'Who are you playing?'),
    h('div', { class: 'rival-campo' }, campo, h('button', { type: 'submit', class: 'principal' }, 'Get ready')),
    error);
}

const listaRivales = (usuario, titulo, rivales) => h('div', {}, h('h3', {}, titulo),
  h('ul', { class: 'rival-lista' }, rivales.map((otro) => h('li', {}, enlace(rutaRival(usuario, otro.rival), {},
    h('strong', {}, otro.rival),
    h('span', { class: 'tenue' }, `${plural(otro.partidas, 'game', 'games')}: ${marca(otro)}`))))));

function conocidos(usuario, { avance, total, repetidos, recientes }) {
  const leyendo = avance.activo && h('p', { class: 'tenue rival-estado', role: 'status' }, avance.total ? `Reading your games: ${avance.hechos} of ${avance.total} months.` : 'Reading your games.');
  if (!total) {
    const vacio = avance.error ?? (!avance.activo && 'No past games yet. Type a username above.');
    return [leyendo, vacio && h('p', { class: 'tenue' }, vacio)];
  }
  return seccion('People you have played', 'Your score against each one.', leyendo, avance.error && h('p', { class: 'tenue rival-estado' }, avance.error),
    h('div', { class: 'rival-columnas' }, repetidos.length > 0 && listaRivales(usuario, 'Most often', repetidos), listaRivales(usuario, 'Most recent', recientes)));
}

async function pintarBusqueda(vista, usuario, ir) {
  const lista = h('div', {}, h('p', { class: 'tenue', role: 'status' }, 'Loading your past opponents.'));
  const formulario = buscador(usuario, ir);
  vista.replaceChildren(h('section', { class: 'rival-inicio' }, h('h1', {}, 'Rivals'), h('p', { class: 'lema' }, 'See how your opponent plays before you start.'), formulario), lista);
  let pintada = false;
  await seguirHistoria(`rivales/${usuario}`, lista, (datos) => {
    pintada = true;
    lista.replaceChildren(...[conocidos(usuario, datos)].flat().filter(Boolean));
  });
  if (!pintada && lista.isConnected) lista.replaceChildren(h('p', { class: 'tenue' }, 'I couldn\'t load your past opponents. You can still search above.'));
}

function contraTi(contigo, avance) {
  const leyendo = avance?.activo;
  if (!contigo.partidas) {
    let texto = 'You haven\'t played them before.';
    if (leyendo) texto = 'Still looking through your old games.';
    else if (!avance || avance.error) texto = 'I couldn\'t check all your old games.';
    return h('p', { class: 'tenue' }, texto);
  }
  return h('div', { class: 'rival-duelo' },
    h('h2', {}, 'You against them'),
    h('dl', { class: 'rival-marcador' }, [['You won', contigo.ganadas], ['Draws', contigo.tablas], ['You lost', contigo.perdidas]]
      .map(([nombre, valor]) => h('div', {}, h('dt', {}, nombre), h('dd', {}, String(valor))))),
    contigo.partidas > contigo.ultimas.length && h('h3', {}, `Your last ${contigo.ultimas.length} games`),
    h('ul', { class: 'rival-ultimas' }, contigo.ultimas.map((partida) => h('li', {}, signo(partida.resultado),
      h('a', { href: partida.url, target: '_blank', rel: 'noreferrer' }, `${RESULTADOS[partida.resultado]} as ${partida.color === 'w' ? 'White' : 'Black'}, ${fecha(partida.fecha)}`)))),
    leyendo && h('p', { class: 'tenue' }, 'Still looking through your old games.'));
}

const frecuencias = (jugadas, total) => h('ul', { class: 'tasas rival-tasas' }, jugadas.map(({ nombre, veces }) => h('li', {},
  h('span', {}, nombre), barra(veces / total), h('span', { class: 'rival-veces' }, `${veces} of ${total}`))));

const tablaAperturas = (lista) => lista.length > 0 && h('details', { class: 'mas rival-aperturas' }, h('summary', {}, 'See their openings'), tabla(['Opening', 'Games', 'They won', 'They lost'],
  lista.map((apertura) => h('tr', {}, h('td', {}, apertura.nombre), h('td', {}, String(apertura.partidas)), h('td', {}, String(apertura.ganadas)), h('td', {}, String(apertura.perdidas))))));

const conBlancas = ({ partidas, primeras, aperturas }) => seccion('When they\'re White', partidas ? `Their first move in ${plural(partidas, 'game', 'games')}.` : null,
  partidas ? [frecuencias(primeras, partidas), tablaAperturas(aperturas)] : h('p', { class: 'tenue' }, 'No recent games with White.'));

const conNegras = ({ partidas, contra, aperturas }) => seccion('When they\'re Black', partidas ? `How they answer you, in ${plural(partidas, 'game', 'games')}.` : null,
  partidas ? [contra.length === 0 && h('p', { class: 'tenue' }, 'Too few games to show their answers.'),
    contra.map((caso) => caso.partidas > 0 && h('div', { class: 'rival-contra' }, h('h3', {}, `If you play ${caso.nombre.toLowerCase()}`), frecuencias(caso.respuestas, caso.partidas))), tablaAperturas(aperturas)]
    : h('p', { class: 'tenue' }, 'No recent games with Black.'));

const comoPierden = ({ total, formas }) => total > 0 && seccion('How they lose', `${plural(total, 'loss', 'losses')} in those games.`,
  h('div', { class: 'rival-derrotas' }, frecuencias(formas.map(({ final, veces }) => ({ nombre: FINALES[final], veces })), total)));

function tableroPrevisto(previsto) {
  if (!previsto) return null;
  const tablero = new Tablero({ orientacion: previsto.orientacion, etiqueta: previsto.texto });
  tablero.poner(previsto.fen, previsto.uci);
  return h('figure', { class: 'rival-tablero' }, tablero.nodo, h('figcaption', { class: 'pie-tablero' }, previsto.texto));
}

const volver = (usuario) => enlace(`/rivals/${usuario}`, { class: 'texto rival-volver' }, 'Look up someone else');

function reporte(usuario, datos, duelo) {
  const { rival, muestra, consejo } = datos;
  const basado = muestra.partidas > 0 && h('p', { class: 'tenue' }, `Based on their last ${plural(muestra.partidas, 'game', 'games')} (${enRitmos(muestra.ritmos)}), ${fecha(muestra.desde)} to ${fecha(muestra.hasta)}.`);
  return [
    h('section', { class: 'rival-resumen' },
      h('div', { class: 'rival-texto' },
        h('div', {}, volver(usuario), h('h1', {}, rival.titulo && h('span', { class: 'rival-titulo' }, `${rival.titulo} `), rival.usuario), rival.nombre && h('p', { class: 'tenue' }, rival.nombre)),
        rival.ritmos.length > 0 && h('dl', { class: 'rival-ratings', 'aria-label': 'Their ratings' }, rival.ritmos.map(({ ritmo, rating }) => h('div', {}, h('dt', {}, RITMOS[ritmo]), h('dd', {}, String(rating))))),
        entrenador(consejo).nodo,
        basado),
      tableroPrevisto(datos.tablero),
      duelo),
    muestra.partidas > 0 && h('div', { class: 'dos' }, conBlancas(datos.blancas), conNegras(datos.negras)),
    comoPierden(datos.derrotas),
  ].filter(Boolean);
}

const aviso = (usuario, frase, ...acciones) => h('section', { class: 'final' }, entrenador(frase, acciones.length ? 'atento' : 'pensando').nodo, h('div', { class: 'acciones' }, acciones, volver(usuario)));

async function pintarReporte(vista, usuario, rival) {
  const pantalla = h('div', {}, aviso(usuario, 'Looking up their games. One moment.'));
  vista.replaceChildren(pantalla);
  const ruta = `rival/${usuario}/${encodeURIComponent(rival)}`;
  let historia;
  let datos;
  try {
    [historia, datos] = await Promise.all([api(`rivales/${usuario}`).catch(() => null), api(ruta)]);
  } catch (fallo) {
    pantalla.replaceChildren(h('section', { class: 'final' }, h('h1', {}, 'I couldn\'t look them up'), h('p', { class: 'lema', role: 'alert' }, fallo.message),
      h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'principal', onclick: () => pintarReporte(vista, usuario, rival) }, 'Try again'), volver(usuario))));
    return;
  }
  const duelo = h('div', { class: 'rival-contra-ti' }, contraTi(datos.contigo, historia?.avance));
  pantalla.replaceChildren(...reporte(usuario, datos, duelo));
  if (!historia?.avance.activo) return;
  await seguirHistoria(`rivales/${usuario}`, duelo, async ({ avance }) => {
    if (avance.activo) return;
    const nuevos = await api(ruta).catch(() => null);
    duelo.replaceChildren(contraTi((nuevos ?? datos).contigo, nuevos ? avance : null));
  });
}

export async function verRivales(vista, { partes: [usuario, rival], ir }) {
  if (rival) await pintarReporte(vista, usuario, rival);
  else await pintarBusqueda(vista, usuario, ir);
}
