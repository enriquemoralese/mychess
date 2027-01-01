import { alFlechear, api, avisar, enlace, fecha, h, pausa, plural, presentes } from './dom.js';
import { montarDia } from './dias.js';
import { entrenador } from './peon.js';
import { pieza } from './piezas.js';
import { Tablero } from './tablero.js';

const PENSAR_MS = 650;
const boton = (texto, alPulsar, clase = 'secundario') => h('button', { type: 'button', class: clase, onclick: alPulsar }, texto);
const marcaDe = ({ jugadas, ganadas }) => (jugadas ? `You won ${ganadas} of ${jugadas}` : 'New');
const cara = ({ pieza: tipo }) => h('div', { class: 'bot-cara' }, pieza('b', tipo));
const GRUPOS = [
  ['Made from your games', (bot) => bot.tipo !== 'apertura', null],
  ['Opening sparring', (bot) => bot.tipo === 'apertura', 'They answer with the moves people at your level really play.'],
];

const renglon = (usuario, bot, primero) => h('li', { class: 'bot' }, cara(bot),
  h('div', { class: 'bot-texto' }, h('h3', {}, bot.nombre), h('p', {}, bot.lema), h('p', { class: 'tenue' }, bot.dato)),
  h('div', { class: 'bot-nivel' }, h('strong', {}, String(bot.rating)), h('span', { class: 'tenue' }, marcaDe(bot.marca))),
  enlace(`/play/${usuario}/${bot.id}`, { class: primero ? 'principal' : 'secundario', 'aria-label': `Play ${bot.nombre}` }, 'Play'));

export async function verBots(vista, { partes: [usuario] }) {
  vista.replaceChildren(h('section', { class: 'final' }, entrenador('Building your bots from your games.', 'pensando').nodo));
  const { bots, rating } = await api(`bots/${usuario}`);
  if (!vista.isConnected) return;
  vista.replaceChildren(h('section', { class: 'cabecera' }, h('h1', {}, 'Your bots'),
    h('p', { class: 'lema' }, `Made from your own games, around your ${rating}. They slip the way people do.`)),
  ...GRUPOS.map(([titulo, cumple, nota]) => {
    const lista = bots.filter(cumple);
    return lista.length > 0 && h('section', { class: 'seccion' }, h('header', {}, h('h2', {}, titulo), nota && h('p', { class: 'tenue' }, nota)),
      h('ul', { class: 'bots' }, lista.map((bot) => renglon(usuario, bot, bot === bots.find((otro) => otro.tipo === 'debilidad')))));
  }).filter(Boolean),
  h('p', { class: 'tenue nota-pie' }, 'Win and a bot gets 50 points stronger. Lose and it eases off by 50. Games with the plan on past the opening leave it as is.'));
}

const posicionDe = (fen) => fen.split(' ', 4).join(' ');
const FINALES = { gano: ['You won. Well played.', 'contento'], perdio: ['Good fight. Want another go?', 'atento'], tablas: ['A draw. Close game.', 'atento'] };

export async function verPartidaBot(vista, { partes: [usuario, id], alSalir }) {
  const bot = await api(`bot/${usuario}/${id}`);
  let mover = () => {};
  alSalir(alFlechear((sentido) => mover(sentido)));

  function empezar(actual) {
    const color = actual.color ?? (Math.random() < 0.5 ? 'w' : 'b');
    const jugadas = [];
    let vistaEn = 0;
    let ocupado = true;
    let cerrada = false;
    let avisos = 0;
    let corregidas = 0;
    let plan = actual.plan ?? null;
    let decision = null;
    let guiando = false;
    let guiada = false;

    const tablero = new Tablero({ orientacion: color, alJugar: (jugada) => responder(jugada), etiqueta: `Game against ${actual.nombre}` });
    const maestro = entrenador(actual.tipo === 'debilidad' ? actual.regla : actual.lema);
    const controles = h('div', { class: 'acciones' });
    const hueco = h('div', { class: 'hueco' });
    const lista = h('p', { class: 'apertura-jugadas bot-jugadas' });
    const fenEn = (n) => (n ? jugadas[n - 1].fen : actual.inicio);
    const uciEn = (n) => (n ? jugadas[n - 1].uci : (actual.previas.at(-1) ?? null));
    const turno = (fen) => fen.split(' ')[1];
    const veces = (fen) => [actual.inicio, ...jugadas.map((jugada) => jugada.fen)].filter((otro) => posicionDe(otro) === posicionDe(fen)).length;

    const pintar = () => {
      const [, primero, , , , numero] = fenEn(0).split(' ');
      const desfase = primero === 'b' ? 1 : 0;
      lista.textContent = jugadas.map(({ san }, i) => {
        const medio = i + desfase;
        const cuenta = Number(numero) + Math.floor(medio / 2);
        return medio % 2 === 0 ? `${cuenta}. ${san}` : i === 0 ? `${cuenta}... ${san}` : san;
      }).join(' ');
      lista.scrollTop = lista.scrollHeight;
    };

    const ofrecer = (...botones) => {
      controles.replaceChildren(...presentes(botones));
      controles.querySelector('.principal')?.focus({ preventScroll: true });
    };

    const normales = () => ofrecer(
      actual.tipo === 'apertura' && boton(guiando ? 'Hide the plan' : 'Show the plan', () => {
        guiando = !guiando;
        situar();
        normales();
        if (!guiando) maestro.decir('You are on your own now.');
      }),
      jugadas.some(({ mia }) => mia) && boton('Take back', deshacer),
      boton('Resign', () => cerrar(color === 'w' ? 'b' : 'w')),
    );

    async function guiar() {
      if (!guiando || ocupado || cerrada) return;
      const lugar = jugadas.length;
      const fen = fenEn(lugar);
      let consejo = plan;
      if (!consejo) {
        try {
          consejo = await api('consejo', { fen });
        } catch (fallo) {
          avisar(fallo.message);
          return;
        }
        if (!guiando || ocupado || cerrada || vistaEn !== lugar || fenEn(jugadas.length) !== fen || !tablero.nodo.isConnected) return;
        guiada = true;
      }
      tablero.fantasma(consejo.uci);
      maestro.decir(consejo.nota, 'pensando');
    }

    function situar() {
      vistaEn = jugadas.length;
      tablero.interrumpir();
      tablero.limpiar();
      tablero.despacio(false);
      tablero.poner(fenEn(vistaEn), uciEn(vistaEn));
      tablero.permitir(!cerrada && !ocupado);
      guiar();
    }

    function deshacer() {
      const ultima = jugadas.findLastIndex(({ mia }) => mia);
      if (ocupado || ultima < 0) return;
      plan = jugadas[ultima].plan;
      jugadas.length = ultima;
      corregidas += 1;
      maestro.decir('Back you go. Look again.');
      situar();
      pintar();
      normales();
    }

    const consultar = (cuerpo) => api(`bot/${usuario}/${id}`, cuerpo);

    async function recibir({ respuesta, fin, plan: siguiente }) {
      if (respuesta) {
        jugadas.push({ ...respuesta, mia: false });
        tablero.limpiar();
        tablero.despacio(true);
        tablero.poner(respuesta.fen, respuesta.uci);
        vistaEn = jugadas.length;
        pintar();
      }
      const cierre = fin ?? (veces(fenEn(jugadas.length)) >= 3 ? 'tablas' : null);
      if (cierre) return cerrar(cierre);
      plan = siguiente ?? null;
      ocupado = false;
      tablero.permitir(true);
      guiar();
      return normales();
    }

    async function responder({ uci, san, fen }) {
      const antes = fenEn(jugadas.length);
      const esperada = plan;
      tablero.detenerFantasma();
      const previas = jugadas.map((jugada) => jugada.uci);
      ocupado = true;
      jugadas.push({ uci, san, fen, mia: true, plan: esperada });
      vistaEn = jugadas.length;
      pintar();
      controles.replaceChildren();
      const turnoVisto = tablero.interrumpir();
      let resultado;
      try {
        [resultado] = await Promise.all([consultar({ fen: antes, uci, jugadas: previas, repetida: veces(fen) >= 3 }), pausa(PENSAR_MS)]);
      } catch (fallo) {
        if (!tablero.nodo.isConnected) return;
        jugadas.pop();
        plan = esperada;
        ocupado = false;
        avisar(fallo.message);
        situar();
        pintar();
        normales();
        return;
      }
      if (!tablero.nodo.isConnected || turnoVisto !== tablero.turno) return;
      const { juicio } = resultado;
      const fueraDePlan = esperada && esperada.uci !== uci;
      if (juicio?.aviso || fueraDePlan) {
        preguntar(resultado, { uci, esperada, fueraDePlan });
        return;
      }
      if (juicio && ['mejor', 'gran'].includes(juicio.clase) && jugadas.length > 2) tablero.calificar(uci, juicio.clase);
      if (esperada) maestro.decir(resultado.plan ? 'That is the plan. Keep going.' : 'Opening done. Now play your game.', 'contento');
      else maestro.decir(juicio?.clase === 'mejor' ? 'Good move.' : juicio?.clase === 'imprecision' ? 'Playable. There was something better.' : actual.lema);
      await pausa(180);
      if (tablero.nodo.isConnected && turnoVisto === tablero.turno) await recibir(resultado);
    }

    function preguntar(resultado, { uci, esperada, fueraDePlan }) {
      const { juicio } = resultado;
      const grave = juicio?.aviso;
      if (grave) {
        avisos += 1;
        tablero.calificar(uci, juicio.clase);
        if (grave.respuesta) tablero.flecha(grave.respuesta.uci, 'propia');
        maestro.decir(grave.texto);
      } else maestro.decir(`Your opening plays ${esperada.san} here.`);
      decision = () => {
        decision = null;
        ocupado = false;
        corregidas += 1;
        jugadas.pop();
        plan = esperada;
        situar();
        pintar();
        if (fueraDePlan) tablero.fantasma(esperada.uci);
        if (fueraDePlan || !guiando) maestro.decir(fueraDePlan ? `Try ${esperada.san}. It keeps you in the opening.` : 'Look again. What can they take?', 'pensando');
        normales();
      };
      ofrecer(boton('Take it back', () => decision?.(), 'principal'), boton('Play on', () => {
        decision = null;
        maestro.decir('Your call. Let\'s see.');
        recibir(resultado);
      }));
    }

    async function cerrar(fin) {
      cerrada = true;
      ocupado = false;
      tablero.detenerFantasma();
      tablero.permitir(false);
      const como = fin === 'tablas' ? 'tablas' : fin === color ? 'gano' : 'perdio';
      const [frase, gesto] = FINALES[como];
      maestro.decir(frase, gesto);
      const mias = jugadas.filter(({ mia }) => mia).length;
      hueco.replaceChildren(h('p', { class: 'entradilla' }, `${plural(mias, 'move', 'moves')}, ${plural(corregidas, 'move corrected', 'moves corrected')}, ${plural(avisos, 'warning', 'warnings')}.`));
      const otra = boton(como === 'gano' && !guiada ? 'Play a stronger one' : 'Play again', async () => {
        otra.disabled = true;
        try {
          empezar(await api(`bot/${usuario}/${id}`));
        } catch (fallo) {
          avisar(fallo.message);
          otra.disabled = false;
        }
      }, 'principal');
      ofrecer(otra, enlace(`/bots/${usuario}`, { class: 'secundario' }, 'Other bots'));
      try {
        const { partida } = await api(`resultado/${usuario}/${id}`, { resultado: { gano: 1, perdio: 0, tablas: 0.5 }[como], jugadas: mias, guiada, color, movimientos: jugadas.map(({ uci }) => uci) });
        if (partida) controles.querySelector('.principal').after(enlace(`/game/${usuario}/${partida}?analyze=1`, { class: 'secundario' }, 'Analyze this game'));
        const dia = h('div', { class: 'hueco' });
        hueco.append(dia);
        await montarDia(dia, usuario, { festejar: true });
      } catch (fallo) {
        avisar(fallo.message);
      }
    }

    mover = (sentido) => {
      if (decision && sentido < 0) return void decision();
      if (ocupado) return;
      const nueva = Math.max(0, Math.min(jugadas.length, vistaEn + sentido));
      if (nueva === vistaEn) return;
      if (nueva === jugadas.length) return void situar();
      tablero.interrumpir();
      tablero.limpiar();
      tablero.permitir(false);
      vistaEn = nueva;
      tablero.poner(fenEn(nueva), uciEn(nueva));
    };

    vista.replaceChildren(h('section', { class: 'leccion' },
      h('div', { class: 'leccion-tablero' }, tablero.nodo),
      h('div', { class: 'maestro' },
        h('div', { class: 'bot-ficha' }, cara(actual), h('div', {}, h('h1', {}, actual.nombre), h('p', { class: 'tenue' }, `Plays around ${actual.rating}. ${marcaDe(actual.marca)}.`))),
        h('p', {}, actual.dato),
        maestro.nodo, controles, lista, hueco,
        actual.partida && h('p', { class: 'tenue' }, enlace(`/game/${usuario}/${actual.partida}`, { class: 'texto' }, `From your game on ${fecha(actual.fecha)}`)))));
    tablero.poner(actual.inicio, actual.previas.at(-1) ?? null);
    if (turno(actual.inicio) === color) {
      ocupado = false;
      tablero.permitir(true);
      normales();
    } else {
      const visto = tablero.interrumpir();
      Promise.all([consultar({ fen: actual.inicio, jugadas: [] }), pausa(PENSAR_MS)]).then(([resultado]) => {
        if (tablero.nodo.isConnected && visto === tablero.turno) recibir(resultado);
      }, (fallo) => avisar(fallo.message));
    }
  }
  empezar(bot);
}
