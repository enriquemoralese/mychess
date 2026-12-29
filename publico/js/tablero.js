import { Chess } from '/chess.js';
import { h, pausa, quieto } from './dom.js';
import { leerFen, pieza } from './piezas.js';

const NOMBRES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COLORES = { w: 'white', b: 'black' };
const FLECHAS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const RETRASOS = [0, 70, 140];

export class Tablero {
  constructor({ orientacion = 'w', alJugar = null, etiqueta = 'Board' } = {}) {
    this.orientacion = orientacion;
    this.alJugar = alJugar;
    this.activo = false;
    this.piezas = new Map();
    this.fen = null;
    this.turno = 0;
    this.capaCasillas = h('div', { class: 'casillas', role: 'group', 'aria-label': etiqueta });
    this.capaFantasma = h('div', { class: 'capa' });
    this.capaPiezas = h('div', { class: 'capa' });
    this.capaFlechas = h('svg', { class: 'capa', viewBox: '0 0 8 8', 'aria-hidden': 'true' });
    this.nodo = h('div', { class: 'tablero' }, this.capaCasillas, this.capaPiezas, this.capaFantasma, this.capaFlechas);
    this.casillas = new Map();
    this.dibujarCasillas();
    if (alJugar) this.escuchar();
  }

  dibujarCasillas() {
    for (let fila = 0; fila < 8; fila += 1) {
      for (let columna = 0; columna < 8; columna += 1) {
        const nombre = this.nombreEn(columna, fila);
        const clases = ['casilla', (columna + fila) % 2 ? 'oscura' : 'clara'];
        const coordenadas = [
          columna === 0 && h('span', { class: 'fila', 'aria-hidden': 'true' }, nombre[1]),
          fila === 7 && h('span', { class: 'columna', 'aria-hidden': 'true' }, nombre[0]),
        ];
        const atributos = this.alJugar ? { type: 'button', tabindex: fila === 7 && columna === 4 ? 0 : -1 } : { 'aria-hidden': 'true' };
        const casilla = h(this.alJugar ? 'button' : 'div', { class: clases.join(' '), 'data-casilla': nombre, ...atributos }, coordenadas);
        this.casillas.set(nombre, casilla);
        this.capaCasillas.append(casilla);
      }
    }
  }

  nombreEn(columna, fila) {
    return this.orientacion === 'w' ? `${'abcdefgh'[columna]}${8 - fila}` : `${'hgfedcba'[columna]}${fila + 1}`;
  }

  lugar(casilla) {
    const columna = 'abcdefgh'.indexOf(casilla[0]);
    const fila = 8 - Number(casilla[1]);
    return this.orientacion === 'w' ? [columna, fila] : [7 - columna, 7 - fila];
  }

  colocar(nodo, casilla) {
    const [columna, fila] = this.lugar(casilla);
    nodo.style.transform = `translate(${columna * 100}%, ${fila * 100}%)`;
  }

  poner(fen, uci = null) {
    const deseadas = leerFen(fen);
    const actuales = this.piezas;
    const siguientes = new Map();
    const libres = new Map(actuales);
    const tomar = (casilla, { tipo, color }) => {
      const actual = libres.get(casilla);
      if (!actual || actual.tipo !== tipo || actual.color !== color) return null;
      libres.delete(casilla);
      return actual;
    };
    const pendientes = [];
    for (const [casilla, datos] of deseadas) {
      const misma = tomar(casilla, datos);
      if (misma) siguientes.set(casilla, misma);
      else pendientes.push([casilla, datos]);
    }
    for (const [casilla, datos] of pendientes) {
      const preferida = uci && uci.slice(2, 4) === casilla ? tomar(uci.slice(0, 2), datos) : null;
      const otra = preferida ?? this.buscarIgual(libres, datos);
      if (otra) {
        this.colocar(otra.nodo, casilla);
        siguientes.set(casilla, otra);
      } else {
        const nodo = h('div', { class: 'pieza' }, pieza(datos.color, datos.tipo));
        this.colocar(nodo, casilla);
        this.capaPiezas.append(nodo);
        siguientes.set(casilla, { ...datos, nodo });
      }
    }
    const ganador = uci && !quieto() ? siguientes.get(uci.slice(2, 4))?.color : null;
    for (const { nodo, color } of libres.values()) {
      if (!ganador || color === ganador) nodo.remove();
      else {
        nodo.classList.add('capturada');
        nodo.animate({ opacity: [1, 0] }, { duration: 120, delay: 240, fill: 'both' }).onfinish = () => nodo.remove();
      }
    }
    this.piezas = siguientes;
    this.fen = fen;
    for (const [nombre, casilla] of this.casillas) {
      casilla.classList.toggle('ultima', Boolean(uci) && (uci.slice(0, 2) === nombre || uci.slice(2, 4) === nombre));
      if (this.alJugar) {
        const datos = siguientes.get(nombre);
        casilla.setAttribute('aria-label', datos ? `${nombre}, ${COLORES[datos.color]} ${NOMBRES[datos.tipo]}` : nombre);
      }
    }
  }

  buscarIgual(libres, { tipo, color }) {
    for (const [casilla, datos] of libres) {
      if (datos.tipo === tipo && datos.color === color) {
        libres.delete(casilla);
        return datos;
      }
    }
    return null;
  }

  limpiar() {
    this.detenerFantasma();
    this.capaFlechas.replaceChildren();
    for (const casilla of this.casillas.values()) casilla.classList.remove('elegida', 'destino', 'captura', 'pista', 'falla');
  }

  marcar(casilla, clase) {
    this.casillas.get(casilla)?.classList.add(clase);
  }

  flecha(uci, clase) {
    const [x1, y1] = this.lugar(uci.slice(0, 2)).map((valor) => valor + 0.5);
    const [x2, y2] = this.lugar(uci.slice(2, 4)).map((valor) => valor + 0.5);
    const largo = Math.hypot(x2 - x1, y2 - y1);
    const [dx, dy] = [(x2 - x1) / largo, (y2 - y1) / largo];
    const [bx, by] = [x2 - dx * 0.38, y2 - dy * 0.38];
    const punta = `M${x2 - dx * 0.08} ${y2 - dy * 0.08}L${bx - dy * 0.2} ${by + dx * 0.2}L${bx + dy * 0.2} ${by - dx * 0.2}Z`;
    this.capaFlechas.append(
      h('g', { class: `flecha ${clase}` }, h('line', { x1: x1 + dx * 0.25, y1: y1 + dy * 0.25, x2: bx, y2: by }), h('path', { d: punta })),
    );
  }

  fantasma(uci) {
    this.detenerFantasma();
    const origen = this.piezas.get(uci.slice(0, 2));
    if (!origen) return;
    this.casillas.get(uci.slice(2, 4)).classList.add('meta');
    this.desvanecer(this.victimaDe(uci, origen));
    const [c1, f1] = this.lugar(uci.slice(0, 2));
    const [c2, f2] = this.lugar(uci.slice(2, 4));
    for (const [i, retraso] of RETRASOS.entries()) {
      const espectro = h('div', { class: 'pieza espectro' }, pieza(origen.color, uci[4] ?? origen.tipo));
      this.capaFantasma.append(espectro);
      const fin = `translate(${c2 * 100}%, ${f2 * 100}%)`;
      const opacidad = [1, 0.45, 0.2][i];
      if (quieto()) {
        espectro.style.transform = fin;
        espectro.style.opacity = i ? 0 : opacidad;
        continue;
      }
      espectro.animate(
        [
          { transform: `translate(${c1 * 100}%, ${f1 * 100}%)`, opacity: 0, offset: 0 },
          { transform: `translate(${c1 * 100}%, ${f1 * 100}%)`, opacity: opacidad, offset: 0.12, easing: 'cubic-bezier(.5,0,.15,1)' },
          { transform: fin, opacity: opacidad, offset: 0.55 },
          { transform: fin, opacity: i ? 0 : opacidad, offset: 0.85 },
          { transform: fin, opacity: 0, offset: 1 },
        ],
        { duration: 2200, delay: retraso, iterations: Infinity, fill: 'backwards' },
      );
    }
  }

  victimaDe(uci, { tipo }) {
    const alPaso = tipo === 'p' && uci[0] !== uci[2] ? this.piezas.get(uci[2] + uci[1]) : null;
    return this.piezas.get(uci.slice(2, 4)) ?? alPaso;
  }

  desvanecer(victima) {
    if (!victima) return;
    const fotogramas = quieto() ? [{ opacity: 0 }, { opacity: 0 }] : [
      { opacity: 1, offset: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0, offset: 0.5 }, { opacity: 0, offset: 0.92 }, { opacity: 1, offset: 1 },
    ];
    this.captura = victima.nodo.animate(fotogramas, { duration: 2200, iterations: Infinity });
  }

  detenerFantasma() {
    this.captura?.cancel();
    this.capaFantasma.replaceChildren();
    for (const casilla of this.casillas.values()) casilla.classList.remove('meta');
  }

  interrumpir() {
    this.turno += 1;
    return this.turno;
  }

  async reproducir(fen, pasos, { fantasma = false, ritmo = 850, alPaso = () => {} } = {}) {
    const turno = this.interrumpir();
    this.limpiar();
    this.nodo.classList.toggle('en-fantasma', fantasma);
    this.poner(fen);
    await pausa(quieto() ? 0 : 450);
    for (const [i, paso] of pasos.entries()) {
      if (turno !== this.turno || !this.nodo.isConnected) return false;
      this.poner(paso.fen, paso.uci);
      alPaso(i, paso);
      await pausa(ritmo);
    }
    return turno === this.turno && this.nodo.isConnected;
  }

  permitir(activo) {
    this.activo = activo;
    this.elegida = null;
    this.nodo.querySelector('.coronacion')?.remove();
    this.nodo.classList.toggle('jugable', activo);
    if (!activo) for (const casilla of this.casillas.values()) casilla.classList.remove('elegida', 'destino', 'captura');
  }

  escuchar() {
    this.capaCasillas.addEventListener('pointerdown', (evento) => this.tomar(evento));
    this.capaCasillas.addEventListener('click', (evento) => {
      if (evento.detail === 0) this.tocar(evento.target.closest('.casilla')?.dataset.casilla);
    });
    this.capaCasillas.addEventListener('keydown', (evento) => this.navegar(evento));
  }

  navegar(evento) {
    const paso = FLECHAS[evento.key];
    const actual = evento.target.closest('.casilla')?.dataset.casilla;
    if (!paso || !actual) return;
    evento.preventDefault();
    evento.stopPropagation();
    const [columna, fila] = this.lugar(actual);
    const siguiente = this.casillas.get(this.nombreEn(Math.min(7, Math.max(0, columna + paso[0])), Math.min(7, Math.max(0, fila + paso[1]))));
    evento.target.tabIndex = -1;
    siguiente.tabIndex = 0;
    siguiente.focus();
  }

  destinos(casilla) {
    return new Chess(this.fen).moves({ square: casilla, verbose: true });
  }

  elegir(casilla) {
    for (const otra of this.casillas.values()) otra.classList.remove('elegida', 'destino', 'captura');
    this.elegida = null;
    const destinos = this.destinos(casilla);
    if (!destinos.length) return false;
    this.elegida = casilla;
    this.marcar(casilla, 'elegida');
    for (const { to, captured } of destinos) this.marcar(to, captured ? 'captura' : 'destino');
    return true;
  }

  tocar(casilla) {
    if (!this.activo || !casilla) return;
    if (this.elegida && this.elegida !== casilla && this.intentar(this.elegida, casilla)) return;
    this.elegir(casilla);
  }

  intentar(desde, hasta) {
    const opciones = this.destinos(desde).filter(({ to }) => to === hasta);
    if (!opciones.length) return false;
    this.permitir(false);
    if (opciones.length > 1) this.pedirCoronacion(opciones);
    else this.jugar(opciones[0]);
    return true;
  }

  jugar(jugada) {
    this.poner(jugada.after, jugada.lan);
    this.alJugar({ uci: jugada.lan, san: jugada.san, fen: jugada.after });
  }

  pedirCoronacion(opciones) {
    const cerrar = () => menu.remove();
    const menu = h('div', { class: 'coronacion', role: 'dialog', 'aria-label': 'Choose a piece' },
      opciones.map((opcion) =>
        h('button', { type: 'button', 'aria-label': NOMBRES[opcion.promotion], onclick: () => { cerrar(); this.jugar(opcion); } }, pieza(opcion.color, opcion.promotion))),
      h('button', { type: 'button', class: 'cancelar', onclick: () => { cerrar(); this.permitir(true); } }, 'Cancel'));
    this.nodo.append(menu);
    menu.querySelector('button').focus();
  }

  tomar(evento) {
    const casilla = evento.target.closest('.casilla')?.dataset.casilla;
    if (!this.activo || !casilla || evento.button !== 0) return;
    if (this.elegida && this.elegida !== casilla && this.intentar(this.elegida, casilla)) return;
    if (!this.elegir(casilla)) return;
    const { nodo } = this.piezas.get(casilla);
    const marco = this.nodo.getBoundingClientRect();
    const lado = marco.width / 8;
    let arrastrando = false;
    const mover = (movimiento) => {
      if (!arrastrando && Math.hypot(movimiento.clientX - evento.clientX, movimiento.clientY - evento.clientY) < 5) return;
      arrastrando = true;
      nodo.classList.add('en-mano');
      nodo.style.transform = `translate(${movimiento.clientX - marco.left - lado / 2}px, ${movimiento.clientY - marco.top - lado / 2}px)`;
    };
    const terminar = (final) => {
      removeEventListener('pointermove', mover);
      removeEventListener('pointerup', terminar);
      removeEventListener('pointercancel', terminar);
      nodo.classList.remove('en-mano');
      if (!arrastrando) return;
      const columna = Math.floor((final.clientX - marco.left) / lado);
      const fila = Math.floor((final.clientY - marco.top) / lado);
      const dentro = columna >= 0 && columna < 8 && fila >= 0 && fila < 8;
      if (final.type === 'pointercancel' || !dentro || !this.activo || !this.intentar(casilla, this.nombreEn(columna, fila))) this.colocar(nodo, casilla);
    };
    addEventListener('pointermove', mover);
    addEventListener('pointerup', terminar);
    addEventListener('pointercancel', terminar);
  }
}
