import { api, enlace, fecha, h, plural } from './dom.js';
import { barra, enlacePartida, lineaRating, signo } from './graficas.js';
import { vigilarPartidas } from './novedades.js';
import { Tablero } from './tablero.js';

const FASES = { apertura: 'Opening', medio: 'Middlegame', final: 'Endgame' };
const RITMOS = { bala: 'bullet', blitz: 'blitz', 'rápida': 'rapid', diaria: 'daily' };
const RESULTADOS = { 1: 'Won', 0.5: 'Draw', 0: 'Lost' };

function resumen(usuario, panel) {
  return h('section', { class: 'cabecera' }, h('div', { class: 'titular' }, h('h1', {}, 'My stats'), h('p', { class: 'de-quien' }, panel.usuario)),
    h('dl', { class: 'cifras' },
      cifra(panel.rating ?? 'No data', `${RITMOS[panel.ritmo]} rating`),
      cifra(`${panel.marca.ganadas}–${panel.marca.tablas}–${panel.marca.perdidas}`, 'won, drawn, lost'),
      cifra(panel.precision, 'MyChess accuracy', 'Our own 0 to 100 scale. It usually runs higher than Chess.com.'),
      cifra(`${panel.repaso.dominados}/${panel.repaso.total}`, 'mistakes mastered')),
    panel.repaso.pendientes > 0 && enlace(`/review/${usuario}`, { class: 'secundario' }, `Review ${plural(panel.repaso.pendientes, 'mistake', 'mistakes')}`));
}

const cifra = (valor, nombre, ayuda) => h('div', { title: ayuda }, h('dd', {}, String(valor)), h('dt', {}, nombre));

const seccion = (titulo, nota, ...hijos) => h('section', { class: 'seccion' }, h('header', {}, h('h2', {}, titulo), nota && h('p', { class: 'tenue' }, nota)), hijos);

function fugas(usuario, panel) {
  const mayor = panel.fugas[0]?.costo || 1;
  return seccion('Your leaks', 'Points lost per game, where a win is worth 1.',
    h('ul', { class: 'fugas' }, panel.fugas.map((fuga) => h('li', {},
      h('div', { class: 'fuga-nombre' }, h('h3', {}, fuga.nombre), h('p', { class: 'tenue' }, fuga.resumen)),
      h('div', { class: 'fuga-dato' }, barra(fuga.costo / mayor), h('strong', {}, fuga.costo.toFixed(2))),
      h('p', { class: 'tenue fuga-cambio' }, `${plural(fuga.veces, 'time', 'times')}${tendencia(fuga.cambio)}`),
      enlace(`/lesson/${usuario}/${fuga.tema}`, { class: 'secundario', 'aria-label': `Train ${fuga.nombre}` }, 'Train')))));
}

function tendencia(cambio) {
  if (cambio === null) return '';
  if (Math.abs(cambio) < 0.02) return ', steady';
  return cambio < 0 ? ', improving' : ', getting worse';
}

function momento(usuario, datos, bueno) {
  const tablero = new Tablero({ orientacion: datos.color, etiqueta: datos.texto });
  tablero.poner(datos.antes);
  if (!bueno) tablero.flecha(datos.uci, 'propia');
  tablero.flecha(datos.mejor.uci, 'ideal');
  return h('article', { class: 'momento' }, enlacePartida(usuario, datos, tablero.nodo, h('span', { class: 'oculto' }, `See the game against ${datos.rival}`)),
    h('h3', {}, bueno ? datos.san : `${datos.san} instead of ${datos.mejor.san}`),
    h('p', {}, datos.texto),
    h('p', { class: 'tenue' }, `Against ${datos.rival}, ${fecha(datos.fecha)}`));
}

function extremos(usuario, panel) {
  return [
    panel.peores.length > 0 && seccion('What cost you most', 'White arrow: your move. Green arrow: the best one.', h('div', { class: 'momentos' }, panel.peores.map((datos) => momento(usuario, datos, false)))),
    panel.mejores.length > 0 && seccion('Your best moves', 'You found them when almost everything else failed.', h('div', { class: 'momentos' }, panel.mejores.map((datos) => momento(usuario, datos, true)))),
  ];
}

const VEREDICTOS = { mejor: 'Better than your level', normal: 'Typical for your level', peor: 'Behind your level', pocas: 'Play 10 games to compare' };

function habilidades({ habilidades: { lista, rangos, partidas: total } }) {
  const nombres = ['You', ...rangos];
  const renglon = (valor, i) => h('div', { class: `renglon serie-${i}` }, h('span', { class: 'oculto' }, nombres[i]), barra(valor / 100), h('span', { class: 'valor' }, `${valor}%`));
  return seccion('Your skills', `Games with at least one slip, out of ${total}. Shorter is better.`,
    rangos.length > 0 && h('p', { class: 'leyenda-series tenue' }, nombres.map((nombre, i) => h('span', { class: `serie-${i}` }, h('i', {}), i ? `Players ${nombre}` : nombre))),
    h('ul', { class: 'habilidades' }, lista.map(({ nombre, resumen: que, porcentaje, otros, veredicto, fallidas, partidas: contadas }) => h('li', {},
      h('div', {}, h('h3', {}, nombre), h('p', { class: 'tenue' }, que)),
      h('div', { class: 'grupo', title: `${fallidas} of ${contadas} games` }, porcentaje === null ? h('p', { class: 'tenue' }, 'No games yet') : [porcentaje, ...otros].map(renglon)),
      h('p', { class: `veredicto ${veredicto ?? ''}` }, veredicto ? VEREDICTOS[veredicto] : 'No comparison')))),
    rangos.length > 0 && h('p', { class: 'tenue nota-pie' }, 'Ranges come from public 10 minute games on Chess.com. Endgame counts only games that got that far. It has no comparison because those slips did not change with rating.'));
}

function cuando({ contexto }) {
  const { fases, reloj, prisa } = contexto;
  const filas = [
    ...fases.map(({ fase, ...datos }) => [FASES[fase], datos]),
    ...(reloj.apuro.jugadas >= 10 ? [['Low on time', reloj.apuro], ['Plenty of time', reloj.tranquilo]] : []),
  ].filter(([, { porCien }]) => porCien !== null);
  const mayor = Math.max(...filas.map(([, { porCien }]) => porCien), 1);
  return seccion('When you slip', 'Mistakes per 100 of your moves.',
    h('ul', { class: 'tasas' }, filas.map(([nombre, { porCien, errores, jugadas }]) => h('li', { title: `${errores} mistakes in ${jugadas} moves` }, h('span', {}, nombre), barra(porCien / mayor), h('strong', {}, porCien.toFixed(1))))),
    prisa.rapidas > 0 && h('p', { class: 'hallazgo' }, `You played ${prisa.rapidas} of your ${prisa.total} mistakes in under ${prisa.segundos} seconds with time still on the clock. You could have stopped to think.`));
}

const tabla = (encabezados, filas) => h('div', { class: 'tabla' }, h('table', {}, h('thead', {}, h('tr', {}, encabezados.map((titulo) => h('th', { scope: 'col' }, titulo)))), h('tbody', {}, filas)));

const aperturas = ({ aperturas: lista }) => seccion('Your openings', null, tabla(['Opening', 'Color', 'Games', 'Score', 'Accuracy'],
  lista.map((apertura) => h('tr', {}, h('td', {}, apertura.nombre), h('td', {}, apertura.color === 'w' ? 'White' : 'Black'), h('td', {}, String(apertura.partidas)), h('td', {}, `${apertura.puntaje}%`), h('td', {}, apertura.precision.toFixed(1))))));

const partidas = (usuario, { partidas: lista }) => seccion('Your games', null, tabla(['Opponent', 'Result', 'Opening', 'Accuracy', 'Mistakes', 'Date'],
  lista.map((partida) => h('tr', {},
    h('td', {}, enlace(`/game/${usuario}/${partida.id}`, {}, partida.rival), h('span', { class: 'tenue' }, ` ${partida.ratingRival ?? ''}`)),
    h('td', {}, signo(partida.resultado), RESULTADOS[partida.resultado]), h('td', {}, partida.apertura), h('td', {}, partida.precision.toFixed(1)), h('td', {}, String(partida.errores)), h('td', {}, fecha(partida.fecha))))));

export async function verPanel(vista, { partes: [usuario], ir, alSalir }) {
  const pintar = async () => {
    const panel = await api(`panel/${usuario}`);
    if (panel.partidas.length) pintarPanel(vista, usuario, panel);
    return panel.partidas.length > 0;
  };
  if (!(await pintar())) await ir(`/panel/${usuario}`);
  else if (vista.isConnected) vigilarPartidas(usuario, { alSalir, alLlegar: pintar });
}

function pintarPanel(vista, usuario, panel) {
  vista.replaceChildren(...[resumen(usuario, panel), habilidades(panel),
    h('div', { class: 'dos' }, seccion('Your progress', `Your ${RITMOS[panel.ritmo]} rating.`, lineaRating(panel.serie, RITMOS[panel.ritmo])), cuando(panel)),
    panel.fugas.length > 0 && fugas(usuario, panel), ...extremos(usuario, panel), aperturas(panel), partidas(usuario, panel)].filter(Boolean));
}
