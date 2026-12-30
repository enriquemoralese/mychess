import { api, enlace, fecha, h, plural } from './dom.js';
import { cabecera } from './cuenta.js';
import { montarFinales } from './finales.js';
import { barra, enlacePartida, signo } from './graficas.js';
import { montarMomentos } from './momentos.js';
import { vigilarPartidas } from './novedades.js';
import { seccion, tabla } from './secciones.js';
import { Tablero } from './tablero.js';
import { montarTrayectoria } from './trayectoria.js';

const FASES = { apertura: 'Opening', medio: 'Middlegame', final: 'Endgame' };
const RESULTADOS = { 1: 'Won', 0.5: 'Draw', 0: 'Lost' };

function fugas(usuario, panel) {
  const mayor = panel.fugas[0]?.costo || 1;
  return seccion('Your leaks', 'Points lost per game, where a win is worth 1.',
    h('ul', { class: 'fugas' }, panel.fugas.map((fuga) => h('li', {},
      h('div', { class: 'fuga-nombre' }, h('h3', {}, fuga.nombre), h('p', { class: 'tenue' }, fuga.resumen)),
      h('div', { class: 'fuga-dato' }, barra(fuga.costo / mayor), h('strong', {}, fuga.costo.toFixed(2))),
      h('p', { class: 'tenue fuga-veces' }, plural(fuga.veces, 'time', 'times')),
      enlace(`/lesson/${usuario}/${fuga.tema}`, { class: 'secundario', 'aria-label': `Train ${fuga.nombre}` }, 'Train')))));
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

const partidas = (usuario, { partidas: lista }) => seccion('Your games', null, tabla(['Opponent', 'Result', 'Opening', 'Accuracy', 'Mistakes', 'Date'],
  lista.map((partida) => h('tr', {},
    h('td', { class: 'de-rival' }, enlace(`/game/${usuario}/${partida.id}`, {}, partida.rival), h('span', { class: 'tenue' }, ` ${partida.ratingRival ?? ''}`)),
    h('td', { class: 'de-resultado' }, signo(partida.resultado), RESULTADOS[partida.resultado]),
    h('td', { class: 'de-apertura' }, partida.apertura),
    h('td', { class: 'de-precision' }, partida.precision.toFixed(1), h('span', { class: 'en-celular' }, ' accuracy')),
    h('td', { class: 'de-errores' }, String(partida.errores), h('span', { class: 'en-celular' }, partida.errores === 1 ? ' mistake' : ' mistakes')),
    h('td', { class: 'de-fecha' }, fecha(partida.fecha)))), 'partidas'));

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
  const hueco = () => h('div', { class: 'hueco' });
  const [progreso, finales, aperturas, momentos] = [hueco(), hueco(), hueco(), hueco()];
  vista.replaceChildren(...[cabecera(usuario, panel), habilidades(panel),
    h('div', { class: 'dos' }, progreso, cuando(panel)),
    panel.fugas.length > 0 && fugas(usuario, panel), finales, ...extremos(usuario, panel), aperturas, momentos, partidas(usuario, panel)].filter(Boolean));
  montarTrayectoria(progreso, aperturas, usuario, panel);
  montarFinales(finales, usuario);
  montarMomentos(momentos, usuario);
}
