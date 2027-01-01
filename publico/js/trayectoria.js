import { barra, lineaRating, signo } from './graficas.js';
import { seguirHistoria } from './historia.js';
import { seccion, tabla } from './secciones.js';
import { api, avisar, fecha, h, plural } from './dom.js';

const RITMOS = { bala: 'bullet', blitz: 'blitz', 'rápida': 'rapid', 'clásica': 'classical', diaria: 'daily' };
const DESENLACES = { 1: 'won', 0: 'lost', 0.5: 'drew' };
const COLORES = { w: 'White', b: 'Black' };
const RECIENTES = 30;
const ANCHO = 720;
const ALTO = 200;
const SEPARACION_FECHAS = 0.25;

const numero = (valor) => valor.toLocaleString('en-US');
const mesYAnio = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const listo = ({ avance }) => avance.completo || !avance.activo;

let vistaElegida = 'todas';

function alCambiar(pintar) {
  let previa = '';
  return (datos) => {
    const { completo, error } = datos.avance;
    const marca = JSON.stringify(listo(datos) ? { ...datos, avance: { completo, error } } : datos);
    if (marca !== previa) pintar(datos);
    previa = marca;
  };
}

export function marcasDeTiempo(puntos, ultimo) {
  const marcas = [{ lugar: 0, texto: mesYAnio.format(puntos[0].fecha) }];
  let anio = new Date(puntos[0].fecha).getFullYear();
  for (const { i, fecha: dia } of puntos) {
    const actual = new Date(dia).getFullYear();
    if (actual === anio) continue;
    anio = actual;
    const lugar = i / ultimo;
    if (lugar - marcas.at(-1).lugar >= SEPARACION_FECHAS && 1 - lugar >= SEPARACION_FECHAS) marcas.push({ lugar, texto: String(actual) });
  }
  return [...marcas, { lugar: 1, texto: mesYAnio.format(puntos.at(-1).fecha) }];
}

const anclaje = (lugar) => {
  if (lugar < 0.12) return '0';
  return lugar > 0.88 ? '-100%' : '-50%';
};

function graficaCompleta({ puntos, mejor, partidas }, ritmo, completo) {
  const valores = puntos.map(({ rating }) => rating);
  const menor = Math.min(...valores);
  const mayor = Math.max(...valores);
  const margen = Math.max(10, (mayor - menor) * 0.15);
  const paso = [10, 20, 50, 100, 200, 500].find((candidato) => (mayor - menor + margen * 2) / candidato <= 4) ?? 1000;
  const escala = [Math.floor((menor - margen) / paso) * paso, Math.ceil((mayor + margen) / paso) * paso];
  const ultimo = partidas - 1;
  const x = (punto) => (punto.i / ultimo) * ANCHO;
  const y = (valor) => ALTO - ((valor - escala[0]) / (escala[1] - escala[0])) * ALTO;
  const lugar = (punto) => `left:${(punto.i / ultimo) * 100}%;top:${y(punto.rating)}px`;
  const d = puntos.map((punto, i) => `${i ? 'L' : 'M'}${x(punto).toFixed(1)} ${y(punto.rating).toFixed(1)}`).join('');
  const marcas = [];
  for (let valor = escala[0]; valor <= escala[1]; valor += paso) marcas.push(valor);
  const actual = puntos.at(-1);
  const trasElInicio = mejor.trasElInicio ? ', not counting your first 10 games' : '';
  const resumenReposo = `${completo ? 'Best' : 'Best so far'}: ${mejor.rating} on ${fecha(mejor.fecha)}${trasElInicio}. Now: ${actual.rating}.`;
  const cruz = h('line', { class: 'cruz', y1: 0, y2: ALTO, visibility: 'hidden' });
  const punto = h('div');
  const nota = h('div', { class: 'nota', role: 'status' });
  const ubicar = (elegido) => {
    punto.className = `punto ${DESENLACES[elegido.resultado]}`;
    punto.style.cssText = lugar(elegido);
    punto.replaceChildren(...(elegido.resultado === 0.5 ? [signo(0.5)] : []));
  };
  let foco = puntos.length - 1;
  const mostrar = (indice) => {
    foco = Math.min(puntos.length - 1, Math.max(0, indice));
    const elegido = puntos[foco];
    ubicar(elegido);
    cruz.setAttribute('x1', x(elegido));
    cruz.setAttribute('x2', x(elegido));
    cruz.setAttribute('visibility', 'visible');
    nota.textContent = `${elegido.rating}, ${DESENLACES[elegido.resultado]} against ${elegido.rival}, ${fecha(elegido.fecha)}`;
  };
  const reposo = () => {
    foco = puntos.length - 1;
    ubicar(actual);
    cruz.setAttribute('visibility', 'hidden');
    nota.textContent = resumenReposo;
  };
  const teclas = { ArrowLeft: () => foco - 1, ArrowRight: () => foco + 1, Home: () => 0, End: () => puntos.length - 1 };
  const lienzo = h('div', {
    class: 'lienzo', tabindex: 0, role: 'img',
    'aria-label': `${ritmo} rating over ${numero(partidas)} games. It started at ${valores[0]}. ${resumenReposo} Use the arrow keys to explore.`,
    onpointermove: (evento) => {
      const marco = lienzo.getBoundingClientRect();
      const buscado = ((evento.clientX - marco.left) / marco.width) * ultimo;
      mostrar(puntos.reduce((cerca, { i }, indice) => (Math.abs(i - buscado) < Math.abs(puntos[cerca].i - buscado) ? indice : cerca), 0));
    },
    onpointerleave: reposo,
    onblur: reposo,
    onkeydown: (evento) => {
      if (!teclas[evento.key]) return;
      evento.preventDefault();
      mostrar(teclas[evento.key]());
    },
  },
  h('svg', { viewBox: `0 0 ${ANCHO} ${ALTO}`, preserveAspectRatio: 'none' },
    marcas.map((valor) => h('line', { class: 'guia', x1: 0, x2: ANCHO, y1: y(valor), y2: y(valor) })),
    h('path', { class: 'area', d: `${d}L${ANCHO} ${ALTO}L0 ${ALTO}Z` }),
    h('path', { class: 'trazo', d }), cruz),
  h('div', { class: 'cima', style: lugar(mejor), 'aria-hidden': 'true' }, h('span', { style: `translate:${anclaje(mejor.i / ultimo)}` }, 'Best')),
  punto);
  reposo();
  return h('div', { class: 'grafica' }, nota,
    h('div', { class: 'con-eje' }, h('div', { class: 'eje', 'aria-hidden': 'true' }, marcas.map((valor) => h('span', { style: `top:${y(valor)}px` }, String(valor)))), lienzo),
    h('div', { class: 'fechas', 'aria-hidden': 'true' }, marcasDeTiempo(puntos, ultimo).map(({ lugar: donde, texto }) => h('span', { style: `left:${donde * 100}%;translate:${anclaje(donde)}` }, texto))));
}

function progresoCompleto(serie, ritmo, completo) {
  if (serie.partidas <= RECIENTES) return [lineaRating(serie.ultimas, ritmo)];
  const lienzo = h('div');
  const vistas = { todas: 'All games', recientes: `Last ${RECIENTES}` };
  const botones = Object.entries(vistas).map(([clave, texto]) => h('button', { type: 'button', onclick: () => elegir(clave) }, texto));
  const elegir = (clave) => {
    vistaElegida = clave;
    Object.keys(vistas).forEach((otra, i) => { botones[i].setAttribute('aria-pressed', String(otra === clave)); });
    lienzo.replaceChildren(clave === 'todas' ? graficaCompleta(serie, ritmo, completo) : lineaRating(serie.ultimas, ritmo));
  };
  elegir(vistaElegida);
  return [h('div', { class: 'rango', role: 'group', 'aria-label': 'Games shown' }, botones), lienzo];
}

const avanceDescarga = ({ avance: { hechos, total } }) => h('div', { class: 'avance' },
  barra(total ? hechos / total : 0, 'viva'),
  h('span', { class: 'tenue' }, total ? `Getting older games: ${hechos} of ${total} months` : 'Getting your older games'));

function avisoHistorial(texto, alReintentar) {
  const boton = h('button', { type: 'button', class: 'texto', onclick: () => {
    boton.disabled = true;
    alReintentar();
  } }, 'Try again');
  return h('p', { class: 'tenue aviso-historial', role: 'status' }, `${texto} `, boton);
}

const recientes = ({ aperturas: lista }, nota) => seccion('Your openings', nota, tabla(['Opening', 'Color', 'Games', 'Score', 'Accuracy'],
  lista.map((apertura) => h('tr', {}, h('td', {}, apertura.nombre), h('td', {}, COLORES[apertura.color]), h('td', {}, String(apertura.partidas)), h('td', {}, `${apertura.puntaje}%`), h('td', {}, apertura.precision.toFixed(1))))));

const frase = ({ color, nombre, partidas, puntaje }, comoVa) => h('p', {}, `As ${COLORES[color]}, the ${nombre} ${comoVa}: ${puntaje}% in ${plural(partidas, 'game', 'games')}.`);

const sinDestacadas = ({ juzgables }) => h('p', {}, juzgables ? 'No opening is clearly good or bad for you yet.' : 'Not enough games in one opening to judge it yet.');

function porColor(color, filas) {
  return h('div', {}, h('h3', {}, `As ${COLORES[color]}`), filas.length
    ? tabla(['Opening', 'Games', 'Score'], filas.map(({ nombre, partidas, puntaje }) => h('tr', {}, h('td', {}, nombre), h('td', {}, numero(partidas)), h('td', {}, `${puntaje}%`))))
    : h('p', { class: 'tenue' }, `No games as ${COLORES[color]} yet.`));
}

function aperturasCompletas({ vivo, diaria }, ritmo) {
  const grupo = ritmo === 'diaria' ? (diaria ?? vivo) : (vivo ?? diaria);
  if (!grupo) return null;
  const { mejor, peor } = grupo;
  const destaca = Boolean(mejor || peor);
  const nota = [`From ${numero(grupo.partidas)} ${grupo.partidas === 1 ? 'game' : 'games'}.`,
    grupo === vivo && diaria && 'Daily games are left out.', grupo === diaria && vivo && 'Daily games only.', 'Score: a win is 1 point, a draw half.'].filter(Boolean).join(' ');
  const detalle = h('div', { class: 'aperturas-color' }, porColor('w', grupo.w), porColor('b', grupo.b));
  return seccion('Your openings', nota,
    h('div', { class: 'veredicto-aperturas' }, mejor && frase(mejor, 'works for you'), peor && frase(peor, 'is hard for you'), !destaca && sinDestacadas(grupo)),
    destaca ? detalle : h('details', { class: 'mas' }, h('summary', {}, 'See your openings'), detalle));
}

export function montarTrayectoria(progreso, aperturas, usuario, panel) {
  const ritmo = RITMOS[panel.ritmo];
  const pintar = (...hijos) => progreso.replaceChildren(seccion('Your progress', `Your ${ritmo} rating.`, ...hijos.filter(Boolean)));
  const hoy = () => lineaRating(panel.serie, ritmo);
  const reintentar = async () => {
    await api(`historial/${usuario}`, {}).catch((fallo) => avisar(fallo.message));
    seguir();
  };
  const seguir = async () => {
    const termino = await seguirHistoria(`trayectoria/${usuario}`, progreso, alCambiar((datos) => {
      if (!listo(datos)) {
        pintar(hoy(), avanceDescarga(datos));
        return;
      }
      const { avance, ritmos } = datos;
      const serie = ritmos.find((otra) => otra.ritmo === panel.ritmo);
      pintar(...(serie?.partidas > 1 ? progresoCompleto(serie, ritmo, avance.completo) : [hoy()]), avance.error && avisoHistorial(`Some games are missing. ${avance.error}`, reintentar));
      const completas = aperturasCompletas(datos.aperturas, panel.ritmo);
      if (completas) aperturas.replaceChildren(completas);
    }));
    if (!termino) pintar(hoy(), avisoHistorial('Your older games could not load.', reintentar));
  };
  pintar(hoy());
  aperturas.replaceChildren(recientes(panel, 'From your latest games.'));
  seguir();
}
