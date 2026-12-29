import { api, avisar, enlace, fecha, h, pausa, plural } from './dom.js';
import { barra, enlacePartida, lineaRating } from './graficas.js';
import { Tablero } from './tablero.js';

const FASES = { apertura: 'Apertura', medio: 'Medio juego', final: 'Final' };
const RESULTADOS = { 1: 'Ganada', 0.5: 'Tablas', 0: 'Perdida' };
const TRABAJANDO = new Set(['descargando', 'analizando']);
const REFRESCO_MS = 6000;

async function animarPortada(tablero, estado, error) {
  while (tablero.nodo.isConnected) {
    tablero.interrumpir();
    tablero.limpiar();
    tablero.poner(error.antes);
    estado.textContent = `Contra ${error.rival}. Te tocaba jugar.`;
    await pausa(1500);
    estado.textContent = `Jugaste ${error.san}.`;
    if (!(await tablero.reproducir(error.antes, error.castigo.slice(0, 2), { ritmo: 1500 }))) return;
    tablero.poner(error.antes);
    estado.textContent = `La mejor era ${error.ideal[0].san}.`;
    tablero.fantasma(error.ideal[0].uci);
    await pausa(6600);
  }
}

function textoPortada(usuario, panel) {
  const [fuga] = panel.fugas;
  return h('div', { class: 'portada-texto' },
    h('p', { class: 'entradilla' }, `${panel.usuario}, tu fuga principal es`),
    h('h1', {}, fuga.nombre),
    h('p', { class: 'lema' }, `Te cuesta ${fuga.costo.toFixed(2)} puntos por partida. Pasó ${plural(fuga.veces, 'vez', 'veces')} en ${fuga.partidas} de ${plural(panel.partidas.length, 'partida', 'partidas')}.`),
    h('p', { class: 'habito' }, fuga.habito),
    h('div', { class: 'acciones' },
      enlace(`/leccion/${usuario}/${fuga.tema}`, { class: 'principal' }, 'Empezar lección'),
      panel.repaso.pendientes > 0 && enlace(`/repaso/${usuario}`, { class: 'secundario' }, `Repasar ${plural(panel.repaso.pendientes, 'error', 'errores')}`)),
    h('dl', { class: 'cifras' },
      cifra(panel.rating ?? 'Sin dato', `rating de ${panel.ritmo}`),
      cifra(`${panel.marca.ganadas}–${panel.marca.tablas}–${panel.marca.perdidas}`, 'ganadas, tablas, perdidas'),
      cifra(panel.precision, 'precisión Rook', 'Escala propia de 0 a 100. Suele salir más alta que la de Chess.com.'),
      cifra(`${panel.repaso.dominados}/${panel.repaso.total}`, 'errores dominados')));
}

async function portada(usuario, panel) {
  const [fuga] = panel.fugas;
  if (!fuga) {
    return h('section', { class: 'portada' }, h('div', { class: 'portada-texto' }, h('h1', {}, 'Sin errores graves'), h('p', { class: 'lema' }, 'Rook no encontró jugadas que te costaran 10 puntos de probabilidad o más. Analiza más partidas para afinar el diagnóstico.')));
  }
  const [id] = fuga.ejemplo.split('-');
  const error = (await api(`partida/${usuario}/${id}`)).errores.find((candidato) => candidato.id === fuga.ejemplo);
  const tablero = new Tablero({ orientacion: error.color, etiqueta: 'Ejemplo de tu fuga principal' });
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
  return seccion('Tus fugas', 'Puntos que pierdes por partida, donde una victoria vale 1.',
    h('ul', { class: 'fugas' }, panel.fugas.map((fuga) => h('li', {},
      h('div', { class: 'fuga-nombre' }, h('h3', {}, fuga.nombre), h('p', { class: 'tenue' }, fuga.resumen)),
      h('div', { class: 'fuga-dato' }, barra(fuga.costo / mayor), h('strong', {}, fuga.costo.toFixed(2))),
      h('p', { class: 'tenue fuga-cambio' }, `${plural(fuga.veces, 'vez', 'veces')}${tendencia(fuga.cambio)}`),
      enlace(`/leccion/${usuario}/${fuga.tema}`, { class: 'secundario', 'aria-label': `Entrenar ${fuga.nombre}` }, 'Entrenar')))));
}

function tendencia(cambio) {
  if (cambio === null) return '';
  if (Math.abs(cambio) < 0.02) return ', estable';
  return cambio < 0 ? ', mejorando' : ', empeorando';
}

function momento(usuario, datos, bueno) {
  const tablero = new Tablero({ orientacion: datos.color, etiqueta: datos.texto });
  tablero.poner(datos.antes);
  if (!bueno) tablero.flecha(datos.uci, 'propia');
  tablero.flecha(datos.mejor.uci, 'ideal');
  return h('article', { class: 'momento' }, enlacePartida(usuario, datos, tablero.nodo, h('span', { class: 'oculto' }, `Ver la partida contra ${datos.rival}`)),
    h('h3', {}, bueno ? datos.san : `${datos.san}, y era ${datos.mejor.san}`),
    h('p', {}, datos.texto),
    h('p', { class: 'tenue' }, `Contra ${datos.rival}, ${fecha(datos.fecha)}`));
}

function extremos(usuario, panel) {
  return [
    panel.peores.length > 0 && seccion('Lo que más te costó', 'Flecha blanca: tu jugada. Flecha coral: la mejor.', h('div', { class: 'momentos' }, panel.peores.map((datos) => momento(usuario, datos, false)))),
    panel.mejores.length > 0 && seccion('Tus mejores jugadas', 'Las encontraste cuando casi todo lo demás fallaba.', h('div', { class: 'momentos' }, panel.mejores.map((datos) => momento(usuario, datos, true)))),
  ];
}

function cuando({ contexto }) {
  const { fases, reloj, prisa } = contexto;
  const filas = [
    ...fases.map(({ fase, ...datos }) => [FASES[fase], datos]),
    ...(reloj.apuro.jugadas >= 10 ? [['Con poco tiempo', reloj.apuro], ['Con tiempo de sobra', reloj.tranquilo]] : []),
  ].filter(([, { porCien }]) => porCien !== null);
  const mayor = Math.max(...filas.map(([, { porCien }]) => porCien), 1);
  return seccion('Cuándo fallas', 'Errores por cada 100 jugadas tuyas.',
    h('ul', { class: 'tasas' }, filas.map(([nombre, { porCien, errores, jugadas }]) => h('li', { title: `${errores} errores en ${jugadas} jugadas` }, h('span', {}, nombre), barra(porCien / mayor), h('strong', {}, porCien.toFixed(1))))),
    prisa.rapidas > 0 && h('p', { class: 'hallazgo' }, `${prisa.rapidas} de tus ${prisa.total} errores sin apuro de reloj los jugaste en menos de ${prisa.segundos} segundos. Tenías tiempo para pensarlos.`));
}

const tabla = (encabezados, filas) => h('div', { class: 'tabla' }, h('table', {}, h('thead', {}, h('tr', {}, encabezados.map((titulo) => h('th', { scope: 'col' }, titulo)))), h('tbody', {}, filas)));

const aperturas = ({ aperturas: lista }) => seccion('Tus aperturas', null, tabla(['Apertura', 'Color', 'Partidas', 'Puntaje', 'Precisión'],
  lista.map((apertura) => h('tr', {}, h('td', {}, apertura.nombre), h('td', {}, apertura.color === 'w' ? 'Blancas' : 'Negras'), h('td', {}, String(apertura.partidas)), h('td', {}, `${apertura.puntaje}%`), h('td', {}, apertura.precision.toFixed(1))))));

const partidas = (usuario, { partidas: lista }) => seccion('Tus partidas', null, tabla(['Rival', 'Resultado', 'Apertura', 'Precisión', 'Errores', 'Fecha'],
  lista.map((partida) => h('tr', {},
    h('td', {}, enlace(`/partida/${usuario}/${partida.id}`, {}, partida.rival), h('span', { class: 'tenue' }, ` ${partida.ratingRival ?? ''}`)),
    h('td', {}, RESULTADOS[partida.resultado]), h('td', {}, partida.apertura), h('td', {}, partida.precision.toFixed(1)), h('td', {}, String(partida.errores)), h('td', {}, fecha(partida.fecha))))));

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
      h('div', { class: 'dos' }, cuando(panel), seccion('Tu avance', `Rating de ${panel.ritmo}.`, lineaRating(panel.serie, panel.ritmo))),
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
    } else if (hechas < 0) cabeza.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'Leyendo tus partidas'), h('p', { class: 'lema' }, 'El panel aparece en cuanto termine la primera y se completa solo.')));
    await pausa(1500);
  }
}

function mostrarAvance({ etapa, hechas, total, avance }) {
  if (!TRABAJANDO.has(etapa)) return [];
  const texto = etapa === 'descargando' ? 'Descargando de Chess.com' : `Analizando: ${hechas} de ${total} partidas`;
  return [h('span', {}, texto), barra(avance / 100, 'viva')];
}

function vacio(usuario, { error }, ir) {
  return h('section', { class: 'espera' }, h('h1', {}, 'Todavía no hay partidas'), h('p', { class: 'lema' }, error ?? `Rook aún no ha analizado partidas de ${usuario}.`),
    h('div', { class: 'acciones' }, h('button', { class: 'principal', onclick: () => ir('/') }, 'Elegir usuario')));
}
