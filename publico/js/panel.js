import { api, avisar, enlace, fecha, h, pausa, plural } from './dom.js';
import { barra, enlacePartida, lineaRating, signo } from './graficas.js';
import { Tablero } from './tablero.js';

const FASES = { apertura: 'Opening', medio: 'Middlegame', final: 'Endgame' };
const RITMOS = { bala: 'bullet', blitz: 'blitz', 'rápida': 'rapid', diaria: 'daily' };
const RESULTADOS = { 1: 'Won', 0.5: 'Draw', 0: 'Lost' };
const TRABAJANDO = new Set(['descargando', 'analizando']);
const REFRESCO_MS = 6000;

async function animarPortada(tablero, estado, error) {
  while (tablero.nodo.isConnected) {
    tablero.interrumpir();
    tablero.limpiar();
    tablero.poner(error.antes);
    estado.textContent = `Against ${error.rival}. It was your move.`;
    await pausa(1500);
    estado.textContent = `You played ${error.san}.`;
    if (!(await tablero.reproducir(error.antes, error.castigo.slice(0, 2), { ritmo: 1500 }))) return;
    tablero.poner(error.antes);
    estado.textContent = `Best was ${error.ideal[0].san}.`;
    tablero.fantasma(error.ideal[0].uci);
    await pausa(6600);
  }
}

function textoPortada(usuario, panel) {
  const [fuga] = panel.fugas;
  return h('div', { class: 'portada-texto' },
    h('p', { class: 'entradilla' }, `${panel.usuario}, your biggest leak is`),
    h('h1', {}, fuga.nombre),
    h('p', { class: 'lema' }, `It costs you ${fuga.costo.toFixed(2)} points per game. It happened ${plural(fuga.veces, 'time', 'times')} in ${fuga.partidas} of ${plural(panel.partidas.length, 'game', 'games')}.`),
    h('p', { class: 'habito' }, fuga.habito),
    h('div', { class: 'acciones' },
      enlace(`/lesson/${usuario}/${fuga.tema}`, { class: 'principal' }, 'Start lesson'),
      panel.repaso.pendientes > 0 && enlace(`/review/${usuario}`, { class: 'secundario' }, `Review ${plural(panel.repaso.pendientes, 'mistake', 'mistakes')}`)),
    h('dl', { class: 'cifras' },
      cifra(panel.rating ?? 'No data', `${RITMOS[panel.ritmo]} rating`),
      cifra(`${panel.marca.ganadas}–${panel.marca.tablas}–${panel.marca.perdidas}`, 'won, drawn, lost'),
      cifra(panel.precision, 'Rook accuracy', 'Our own 0 to 100 scale. It usually runs higher than Chess.com.'),
      cifra(`${panel.repaso.dominados}/${panel.repaso.total}`, 'mistakes mastered')));
}

async function portada(usuario, panel) {
  const [fuga] = panel.fugas;
  if (!fuga) {
    return h('section', { class: 'portada' }, h('div', { class: 'portada-texto' }, h('h1', {}, 'No serious mistakes'), h('p', { class: 'lema' }, 'Rook found no moves that cost you 10 or more points of winning chances. Analyze more games to sharpen the diagnosis.')));
  }
  const [id] = fuga.ejemplo.split('-');
  const error = (await api(`partida/${usuario}/${id}`)).errores.find((candidato) => candidato.id === fuga.ejemplo);
  const tablero = new Tablero({ orientacion: error.color, etiqueta: 'Example of your biggest leak' });
  const estado = h('p', { class: 'pie-tablero' });
  const nodo = h('section', { class: 'portada' },
    textoPortada(usuario, panel),
    h('div', { class: 'portada-tablero' }, tablero.nodo, estado));
  tablero.poner(error.antes);
  pausa(300).then(() => animarPortada(tablero, estado, error));
  return nodo;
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

export async function verPanel(vista, { partes: [usuario], ir }) {
  const avance = h('div', { class: 'avance', role: 'status' });
  const cabeza = h('div', {});
  const cuerpo = h('div', {});
  vista.replaceChildren(avance, cabeza, cuerpo);

  let mostrado = null;
  const pintar = async () => {
    const panel = await api(`panel/${usuario}`);
    if (!panel.partidas.length) return false;
    const ejemplo = panel.fugas[0]?.ejemplo ?? 'limpio';
    if (ejemplo !== mostrado) {
      cabeza.replaceChildren(await portada(usuario, panel));
      mostrado = ejemplo;
    } else if (panel.fugas.length) cabeza.querySelector('.portada-texto').replaceWith(textoPortada(usuario, panel));
    cuerpo.replaceChildren(...[fugas(usuario, panel), ...extremos(usuario, panel),
      h('div', { class: 'dos' }, cuando(panel), seccion('Your progress', `Your ${RITMOS[panel.ritmo]} rating.`, lineaRating(panel.serie, RITMOS[panel.ritmo]))),
      aperturas(panel), partidas(usuario, panel)].filter(Boolean));
    return true;
  };

  let pintado = 0;
  let hechas = -1;
  while (avance.isConnected) {
    const estado = await api(`estado/${usuario}`);
    const trabajando = TRABAJANDO.has(estado.etapa);
    avance.replaceChildren(...mostrarAvance(estado));
    if (!trabajando || (estado.hechas > Math.max(0, hechas) && Date.now() - pintado > REFRESCO_MS)) {
      const listo = await pintar();
      pintado = Date.now();
      hechas = estado.hechas;
      if (!trabajando) {
        if (estado.etapa === 'error') avisar(estado.error);
        if (!listo) cabeza.replaceChildren(vacio(usuario, estado, ir));
        return;
      }
    } else if (hechas < 0) cabeza.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'Reading your games'), h('p', { class: 'lema' }, 'Your panel appears as soon as the first one is done and fills in on its own.')));
    await pausa(1500);
  }
}

function mostrarAvance({ etapa, hechas, total, avance }) {
  if (!TRABAJANDO.has(etapa)) return [];
  const texto = etapa === 'descargando' ? 'Downloading from Chess.com' : `Analyzing: ${hechas} of ${total} games`;
  return [h('span', {}, texto), barra(avance / 100, 'viva')];
}

function vacio(usuario, { error }, ir) {
  return h('section', { class: 'espera' }, h('h1', {}, 'No games yet'), h('p', { class: 'lema' }, error ?? `Rook hasn\'t analyzed any games by ${usuario} yet.`),
    h('div', { class: 'acciones' }, h('button', { class: 'principal', onclick: () => ir('/') }, 'Choose a username')));
}
