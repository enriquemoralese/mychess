import { Chess } from '/chess.js';
import { h, pausa, quieto } from './dom.js';
import { trazarFlecha } from './flechas.js';
import { insignia } from './insignias.js';
import { leerFen, pieza } from './piezas.js';
import { sonar, sonidoDe } from './sonido.js';

const NOMBRES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COLORES = { w: 'white', b: 'black' };
const FLECHAS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const CORONAS = ['q', 'n', 'r', 'b'];
const LLEGADA_LENTA = 0.3;
const RETRASOS = [0, 70, 140];

export class Tablero {
  constructor({ orientacion = 'w', alJugar = null, anotable = false, sonoro = Boolean(alJugar), etiqueta = 'Board' } = {}) {
    this.orientacion = orientacion;
    this.alJugar = alJugar;
    this.sonoro = sonoro;
    this.activo = false;
    this.piezas = new Map();
    this.fen = null;
    this.turno = 0;
    this.capaCasillas = h('div', { class: 'casillas', role: 'group', 'aria-label': etiqueta });
    this.capaFantasma = h('div', { class: 'capa' });
    this.capaPiezas = h('div', { class: 'capa' });
    this.capaFlechas = h('svg', { class: 'capa', viewBox: '0 0 8 8', 'aria-hidden': 'true' });
    this.capaNotas = h('svg', { class: 'capa', viewBox: '0 0 8 8', 'aria-hidden': 'true' });
    this.capaInsignias = h('div', { class: 'capa' });
    this.nodo = h('div', { class: 'tablero' }, this.capaCasillas, this.capaPiezas, this.capaFantasma, this.capaFlechas, this.capaNotas, this.capaInsignias);
    this.casillas = new Map();
    this.dibujarCasillas();
    if (alJugar) this.escuchar();
    if (anotable || alJugar) this.permitirNotas();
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

  poner(fen, uci = null, { callado = false } = {}) {
    this.quitarCalificacion();
    this.capaFlechas.replaceChildren();
    const deseadas = leerFen(fen);
    if (this.sonoro && !callado && uci && this.fen && this.fen !== fen) sonar(sonidoDe(fen, deseadas.size < this.piezas.size), this.nodo.classList.contains('despacio') ? LLEGADA_LENTA : 0);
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
      if (misma) {
        this.colocar(misma.nodo, casilla);
        siguientes.set(casilla, misma);
      } else pendientes.push([casilla, datos]);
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
        nodo.animate({ opacity: [1, 0] }, { duration: this.alInstante ? 0 : 40, delay: this.alInstante ? 0 : 60, fill: 'both' }).onfinish = () => nodo.remove();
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

  calificar(uci, clase) {
    this.quitarCalificacion();
    const destino = uci.slice(2, 4);
    for (const nombre of [uci.slice(0, 2), destino]) this.casillas.get(nombre).classList.add('tono', `clase-${clase}`);
    const marca = h('div', { class: 'lugar-insignia' }, insignia(clase));
    this.colocar(marca, destino);
    this.capaInsignias.replaceChildren(marca);
  }

  quitarCalificacion() {
    this.capaInsignias.replaceChildren();
    for (const casilla of this.casillas.values()) {
      if (casilla.classList.contains('tono')) casilla.classList.remove('tono', ...[...casilla.classList].filter((clase) => clase.startsWith('clase-')));
    }
  }

  borrarNotas() {
    this.notas?.clear();
    this.capaNotas.replaceChildren();
    for (const casilla of this.casillas.values()) casilla.classList.remove('anotada');
  }

  permitirNotas() {
    this.notas = new Map();
    this.nodo.addEventListener('contextmenu', (evento) => evento.preventDefault());
    this.nodo.addEventListener('mousedown', (evento) => evento.target.closest('.casilla') && evento.preventDefault());
    this.nodo.addEventListener('pointerdown', (evento) => {
      const derecho = evento.button === 2 || (evento.button === 0 && evento.ctrlKey);
      if (!derecho) return this.borrarNotas();
      const desde = this.casillaEn(evento);
      return desde && this.anotar(desde);
    });
  }

  casillaEn({ clientX, clientY }) {
    const marco = this.nodo.getBoundingClientRect();
    const columna = Math.floor(((clientX - marco.left) / marco.width) * 8);
    const fila = Math.floor(((clientY - marco.top) / marco.height) * 8);
    return columna >= 0 && columna < 8 && fila >= 0 && fila < 8 ? this.nombreEn(columna, fila) : null;
  }

  anotar(desde) {
    let previa = null;
    const mover = (evento) => {
      previa?.remove();
      const hasta = this.casillaEn(evento);
      previa = hasta && hasta !== desde ? this.dibujarFlecha(desde + hasta, 'nota') : null;
      if (previa) this.capaNotas.append(previa);
    };
    const terminar = (evento) => {
      removeEventListener('pointermove', mover);
      removeEventListener('pointerup', terminar);
      removeEventListener('pointercancel', terminar);
      previa?.remove();
      const hasta = this.casillaEn(evento);
      if (evento.type === 'pointercancel' || !hasta) return;
      if (hasta === desde) this.casillas.get(desde).classList.toggle('anotada');
      else if (this.notas.has(desde + hasta)) {
        this.notas.get(desde + hasta).remove();
        this.notas.delete(desde + hasta);
      } else {
        const flecha = this.dibujarFlecha(desde + hasta, 'nota');
        this.notas.set(desde + hasta, flecha);
        this.capaNotas.append(flecha);
      }
    };
    addEventListener('pointermove', mover);
    addEventListener('pointerup', terminar);
    addEventListener('pointercancel', terminar);
  }

  limpiar() {
    this.detenerFantasma();
    this.borrarNotas();
    this.quitarCalificacion();
    this.capaFlechas.replaceChildren();
    for (const casilla of this.casillas.values()) casilla.classList.remove('elegida', 'destino', 'captura', 'pista');
  }

  marcar(casilla, clase) {
    this.casillas.get(casilla)?.classList.add(clase);
  }

  dibujarFlecha(uci, clase) {
    const centro = (casilla) => this.lugar(casilla).map((valor) => valor + 0.5);
    const { linea, punta } = trazarFlecha(centro(uci.slice(0, 2)), centro(uci.slice(2, 4)));
    return h('g', { class: `flecha ${clase}` }, h('path', { d: linea, class: 'cuerpo-flecha' }), h('path', { d: punta }));
  }

  flecha(uci, clase) {
    this.capaFlechas.append(this.dibujarFlecha(uci, clase));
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

  despacio(activo) {
    this.nodo.classList.toggle('despacio', activo);
  }

  async reproducir(fen, pasos, { ritmo = 1700, alPaso = () => {} } = {}) {
    const turno = this.interrumpir();
    this.limpiar();
    this.despacio(true);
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

  reclamarJaque() {
    const tablero = new Chess(this.fen);
    if (!tablero.inCheck()) return;
    sonar('zumbido');
    const [rey] = tablero.findPiece({ type: 'k', color: tablero.turn() });
    const casilla = this.casillas.get(rey);
    casilla.classList.remove('en-jaque');
    casilla.getBoundingClientRect();
    casilla.classList.add('en-jaque');
  }

  esPropia(casilla) {
    return this.piezas.get(casilla)?.color === this.fen.split(' ')[1];
  }

  tocar(casilla) {
    if (!this.activo || !casilla) return;
    if (this.elegida && this.elegida !== casilla && this.intentar(this.elegida, casilla)) return;
    const fallida = this.elegida && this.elegida !== casilla && !this.esPropia(casilla);
    if (!this.elegir(casilla) && (fallida || this.esPropia(casilla))) this.reclamarJaque();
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
    this.borrarNotas();
    this.despacio(false);
    this.poner(jugada.after, jugada.lan);
    this.alJugar({ uci: jugada.lan, san: jugada.san, fen: jugada.after });
  }

  pedirCoronacion(opciones) {
    const [{ from: origen, to: destino }] = opciones;
    const [columna, fila] = this.lugar(destino);
    const cerrar = () => {
      document.removeEventListener('pointerdown', fuera, true);
      menu.remove();
    };
    const cancelar = () => {
      cerrar();
      this.devolver(origen);
      this.permitir(true);
    };
    const fuera = ({ target }) => {
      if (!menu.isConnected) cerrar();
      else if (!menu.contains(target)) cancelar();
    };
    const piezas = CORONAS.map((tipo) => opciones.find(({ promotion }) => promotion === tipo)).map((opcion) =>
      h('button', { type: 'button', 'aria-label': NOMBRES[opcion.promotion], onclick: () => { cerrar(); this.jugar(opcion); } }, pieza(opcion.color, opcion.promotion)));
    const menu = h('div', { class: `coronacion${fila ? ' desde-abajo' : ''}`, role: 'dialog', tabindex: -1, 'aria-label': 'Choose a piece', onkeydown: (evento) => evento.key === 'Escape' && cancelar() },
      piezas, h('button', { type: 'button', class: 'cancelar', 'aria-label': 'Cancel', onclick: cancelar }, h('svg', { viewBox: '0 0 10 10', 'aria-hidden': 'true' }, h('path', { d: 'M1.5 1.5l7 7M8.5 1.5l-7 7' }))));
    let propio = false;
    menu.addEventListener('pointerdown', () => { propio = true; });
    menu.addEventListener('click', (evento) => { if (evento.detail && !propio) evento.stopPropagation(); }, true);
    menu.style.left = `${columna * 12.5}%`;
    this.colocar(this.piezas.get(origen).nodo, destino);
    this.nodo.append(menu);
    document.addEventListener('pointerdown', fuera, true);
    menu.focus({ preventScroll: true });
  }

  devolver(casilla) {
    this.colocar(this.piezas.get(casilla).nodo, casilla);
  }

  tomar(evento) {
    const casilla = evento.target.closest('.casilla')?.dataset.casilla;
    if (!this.activo || !casilla || evento.button !== 0 || evento.ctrlKey || this.nodo.classList.contains('arrastrando')) return;
    if (this.elegida && this.elegida !== casilla && this.intentar(this.elegida, casilla)) return;
    const fallida = this.elegida && !this.esPropia(casilla);
    if (!this.elegir(casilla)) {
      if (fallida) this.reclamarJaque();
      if (!this.esPropia(casilla) || !new Chess(this.fen).inCheck()) return;
    }
    this.arrastrar(this.piezas.get(casilla).nodo, evento);
  }

  arrastrar(nodo, inicio) {
    const seguir = ({ clientX, clientY, pointerId }) => {
      if (pointerId !== inicio.pointerId) return;
      const marco = this.nodo.getBoundingClientRect();
      const medio = marco.width / 16;
      nodo.style.transform = `translate(${clientX - marco.left - medio}px, ${clientY - marco.top - medio}px)`;
    };
    const terminar = (final) => {
      if (final.pointerId !== inicio.pointerId) return;
      removeEventListener('pointermove', seguir);
      removeEventListener('pointerup', terminar);
      removeEventListener('pointercancel', terminar);
      this.nodo.classList.remove('arrastrando');
      const origen = this.casillaDe(nodo);
      const destino = final.type === 'pointercancel' ? null : this.casillaEn(final);
      this.alInstante = true;
      const jugada = this.activo && origen && destino && destino !== origen && this.intentar(origen, destino);
      this.alInstante = false;
      const casilla = jugada ? destino : origen;
      const sinSalida = origen && this.elegida !== origen;
      if (!jugada && this.activo && final.type !== 'pointercancel' && (sinSalida || (destino && destino !== origen))) this.reclamarJaque();
      if (casilla) this.colocar(nodo, casilla);
      nodo.getBoundingClientRect();
      nodo.classList.remove('en-mano');
    };
    nodo.classList.add('en-mano');
    this.nodo.classList.add('arrastrando');
    seguir(inicio);
    addEventListener('pointermove', seguir);
    addEventListener('pointerup', terminar);
    addEventListener('pointercancel', terminar);
  }

  casillaDe(nodo) {
    for (const [casilla, pieza] of this.piezas) if (pieza.nodo === nodo) return casilla;
    return null;
  }
}
