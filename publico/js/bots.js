import { alFlechear, api, avisar, enlace, fecha, h, pausa, plural, presentes } from './dom.js';
import { montarDia } from './dias.js';
import { RETO, fraseReto } from './frases.js';
import { entrenador } from './peon.js';
import { pieza } from './piezas.js';
import { Tablero } from './tablero.js';

const PENSAR_MS = 650;
const boton = (texto, alPulsar, clase = 'secundario') => h('button', { type: 'button', class: clase, onclick: alPulsar }, texto);
const marcaDe = ({ jugadas, ganadas }) => (jugadas ? `You won ${ganadas} of ${jugadas}` : 'New');
const cara = ({ pieza: tipo }) => h('div', { class: 'bot-cara' }, pieza('b', tipo));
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
  h('ul', { class: 'bots' }, bots.filter(({ tipo }) => tipo !== 'apertura').map((bot) => renglon(usuario, bot, bot.tipo === 'debilidad'))),
  h('p', { class: 'tenue nota-pie' }, 'Win and a bot gets 50 points stronger. Lose and it eases off by 50. To practice an opening, go to Openings.'));
}

const posicionDe = (fen) => fen.split(' ', 4).join(' ');
const FINALES = { gano: ['You won. Well played.', 'contento'], perdio: ['Good fight. Want another go?', 'atento'], tablas: ['A draw. Close game.', 'atento'] };

export async function verPartidaBot(vista, { partes: [usuario, id], consulta, alSalir }) {
  const bot = await api(`bot/${usuario}/${id}`);
  let reto = consulta.has('challenge');
  let marca = 0;
  let mover = () => {};
  alSalir(alFlechear((sentido) => mover(sentido)));

  function empezar(actual) {
    const color = actual.color ?? (Math.random() < 0.5 ? 'w' : 'b');
    const contrario = color === 'w' ? 'b' : 'w';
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
    let limpias = 0;

    const tablero = new Tablero({ orientacion: color, alJugar: (jugada) => responder(jugada), etiqueta: `Game against ${actual.nombre}` });
    const maestro = entrenador(reto ? `Make ${RETO} moves without a blunder. Take your time.` : actual.tipo === 'debilidad' ? actual.regla : actual.lema);
    const controles = h('div', { class: 'acciones' });
    const hueco = h('div', { class: 'hueco' });
    const marcador = h('div', { class: 'reto hueco' });
    const lista = h('p', { class: 'apertura-jugadas bot-jugadas' });
    const { antes, origen } = actual;
    const fenEn = (n) => (n > 0 ? jugadas[n - 1].fen : n === 0 ? actual.inicio : (antes[antes.length + n - 1]?.fen ?? origen));
    const uciEn = (n) => (n > 0 ? jugadas[n - 1].uci : n === 0 ? (actual.previas.at(-1) ?? null) : (antes[antes.length + n - 1]?.uci ?? null));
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

    const alEntrenamiento = (clase) => enlace(`/panel/${usuario}`, { class: clase }, 'Go to my training');

    const contar = (caida) => reto && marcador.replaceChildren(
      h('div', { class: 'racha', 'aria-hidden': 'true' }, Array.from({ length: RETO }, (_, i) => h('i', { class: i < limpias ? 'lleno' : caida && i === limpias ? 'caida' : '' }))),
      h('p', { class: caida ? null : 'tenue' }, caida ?? fraseReto({ limpias, marca })));

    const normales = () => (reto ? ofrecer(alEntrenamiento('secundario')) : ofrecer(
      actual.tipo === 'apertura' && boton(guiando ? 'Hide the plan' : 'Show the plan', () => {
        guiando = !guiando;
        situar();
        normales();
        if (!guiando) maestro.decir('You are on your own now.');
      }),
      jugadas.some(({ mia }) => mia) && boton('Take back', deshacer),
      boton('Resign', () => cerrar(contrario)),
    ));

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

    function verEn(n, opciones) {
      vistaEn = n;
      tablero.limpiar();
      tablero.permitir(false);
      tablero.poner(fenEn(n), uciEn(n), opciones);
      if (n === jugadas.length) decision?.marcar();
    }

    const volverAlFinal = () => {
      if (vistaEn !== jugadas.length) verEn(jugadas.length, { callado: true });
    };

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
      volverAlFinal();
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
      const posicion = fenEn(jugadas.length);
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
        [resultado] = await Promise.all([consultar({ fen: posicion, uci, jugadas: previas, repetida: veces(fen) >= 3 }), pausa(PENSAR_MS)]);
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
      volverAlFinal();
      const { juicio } = resultado;
      if (reto) {
        if (juicio?.aviso) return void caer(juicio.aviso);
        if (resultado.fin === contrario) return void caer({ texto: 'Checkmate. This one slipped away slowly.', respuesta: resultado.respuesta });
        limpias += 1;
        marca = Math.max(marca, limpias);
        contar();
        if (limpias === RETO && !resultado.fin) return void superar(resultado);
      }
      const fueraDePlan = esperada && esperada.uci !== uci;
      if (juicio?.aviso || fueraDePlan) {
        preguntar(resultado, { esperada, fueraDePlan });
        return;
      }
      if (esperada) maestro.decir(resultado.plan ? 'That is the plan. Keep going.' : 'Opening done. Now play your game.', 'contento');
      else maestro.decir(juicio?.clase === 'mejor' ? 'Good move.' : juicio?.clase === 'imprecision' ? 'Playable. There was something better.' : actual.lema);
      await pausa(180);
      if (tablero.nodo.isConnected && turnoVisto === tablero.turno) await recibir(resultado);
    }

    function caer({ texto, respuesta, mejor }) {
      const marcar = () => respuesta && tablero.flecha(respuesta.uci, 'propia');
      marcar();
      decision = { marcar };
      contar(`Caught on move ${limpias + 1}.${mejor ? ` ${mejor.san} was the move.` : ''}`);
      maestro.decir(texto);
      ofrecer(boton('Try again', () => empezar(actual), 'principal'), alEntrenamiento('secundario'));
    }

    function superar(resultado) {
      reto = false;
      maestro.decir('You survived. Now do it in your real games.', 'contento');
      ofrecer(alEntrenamiento('principal'), boton('Play it to the end', () => {
        maestro.decir(actual.lema);
        recibir(resultado);
      }));
    }

    function preguntar(resultado, { esperada, fueraDePlan }) {
      const { juicio } = resultado;
      const grave = juicio?.aviso;
      const marcar = () => {
        if (grave?.respuesta) tablero.flecha(grave.respuesta.uci, 'propia');
      };
      marcar();
      if (grave) {
        avisos += 1;
        maestro.decir(grave.texto);
      } else maestro.decir(`Your opening plays ${esperada.san} here.`);
      const retirar = () => {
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
      decision = { marcar };
      ofrecer(boton('Take it back', retirar, 'principal'), boton('Play on', () => {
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
      ofrecer(otra, actual.tipo === 'apertura' ? enlace(`/openings/${usuario}`, { class: 'secundario' }, 'Back to Openings') : enlace(`/panel/${usuario}`, { class: 'secundario' }, 'Back to Training'));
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
      const nueva = Math.max(-antes.length, Math.min(jugadas.length, vistaEn + sentido));
      if (nueva === vistaEn) return;
      if (ocupado) return void verEn(nueva);
      if (nueva === jugadas.length) return void situar();
      tablero.interrumpir();
      verEn(nueva);
    };

    vista.replaceChildren(h('section', { class: 'leccion' },
      h('div', { class: 'leccion-tablero' }, tablero.nodo),
      h('div', { class: 'maestro' },
        h('div', { class: 'bot-ficha' }, cara(actual), h('div', {}, h('h1', {}, actual.nombre), h('p', { class: 'tenue' }, `Plays around ${actual.rating}. ${marcaDe(actual.marca)}.`))),
        h('p', {}, actual.dato),
        maestro.nodo, marcador, controles, lista, hueco,
        actual.partida && h('p', { class: 'tenue' }, enlace(`/game/${usuario}/${actual.partida}`, { class: 'texto' }, `From your game on ${fecha(actual.fecha)}`)))));
    contar();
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
