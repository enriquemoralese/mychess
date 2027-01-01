import { Chess } from 'chess.js';
import { ideaDe } from './explicar.js';
import { bandaDe, claveDe } from './libro.js';
import { moverUci, nombrar } from './notacion.js';
import { dominado } from './repaso.js';

export const LINEAS = 6;
const HONDO = 14;
const MINIMO_RAMA = 30;
const MINIMO_ENTRADA = 300;
const HONDO_ENTRADA = 9;
const PERDON_CP = 50;
const DEUDA_CP = 80;
const RESPALDO_APORTE = 400;
const ALCANCE_MINIMO = 0.05;
const PASOS_RECORDADOS = 50_000;
const MEJOR_DEL_MOTOR = 90;
const REGALO_CP = 100;
const PARTE_TRAMPA = 0.08;
const PARTE_VISIBLE = 0.05;
const AFINIDAD = 0.01;
const AFINES = 2;
const CASI_IGUAL = 0.85;
const SISTEMA = 0.03;
const CAMBIO_MINIMO = 50;
const SIN_IDEA = ' is your move here.';
const GENERICAS = new Set(['King\'s Pawn Game', 'Queen\'s Pawn Game', 'King\'s Knight Opening', 'Indian Defense', 'Zukertort Opening']);
const INICIO = new Chess().fen();
const LADOS = [
  { lado: 'blancas', color: 'w', previas: [], titulo: 'With White' },
  { lado: 'contra-e4', color: 'b', previas: ['e2e4'], titulo: 'With Black, against e4' },
  { lado: 'contra-d4', color: 'b', previas: ['d2d4'], titulo: 'With Black, against d4' },
];

const turnoDe = (fen) => fen.split(' ')[1];
const aFavor = (valor, color) => (color === 'w' ? valor : 1 - valor);
const cpDe = (cp, color) => (color === 'w' ? cp : -cp);
const suma = (lista, valor) => lista.reduce((total, elemento) => total + valor(elemento), 0);

export const separarNombre = (nombre) => {
  const [familia, ...resto] = nombre.split(': ');
  return { familia, variante: resto.join(': ') };
};

export const apodo = (nombre) => {
  const { familia, variante } = separarNombre(nombre);
  const primera = variante.split(', ')[0];
  return /Gambit|Attack|System|Countergambit/.test(primera) ? primera : familia;
};

export const ficha = (nombre) => nombre.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const pasosVistos = new Map();

function avanzar(fen, uci) {
  const clave = `${fen}|${uci}`;
  if (!pasosVistos.has(clave)) {
    if (pasosVistos.size >= PASOS_RECORDADOS) pasosVistos.clear();
    const jugada = moverUci(new Chess(fen), uci);
    pasosVistos.set(clave, jugada && { uci: jugada.lan, san: jugada.san, fen: jugada.after });
  }
  return pasosVistos.get(clave);
}

export class Planeador {
  constructor(libro, rating, color) {
    this.libro = libro;
    this.banda = bandaDe(rating);
    this.color = color;
    this.vistos = new Map();
  }

  medir(fen, partidas, puntos) {
    return aFavor(this.libro.puntaje(partidas, puntos, this.libro.valor(fen), this.banda), this.color);
  }

  hijos(fen) {
    const jugadas = this.libro.jugadas(fen, this.banda).filter(({ uci }) => avanzar(fen, uci));
    const total = suma(jugadas, ({ partidas }) => partidas);
    return { total, hijos: jugadas.map((jugada) => ({ ...jugada, parte: jugada.partidas / total })) };
  }

  llano(fen) {
    const { total, hijos } = this.hijos(fen);
    return this.medir(fen, total, suma(hijos, ({ puntos }) => puntos));
  }

  sanas(fen) {
    const { hijos } = this.hijos(fen);
    const conocidas = hijos.filter(({ partidas }) => partidas >= MINIMO_RAMA).map((hijo) => ({ ...hijo, ...avanzar(fen, hijo.uci) }));
    const [delMotor] = this.libro.linea(fen);
    const propia = cpDe(this.libro.valor(fen) ?? 0, this.color);
    const valuadas = conocidas.map((hijo) => ({ ...hijo, cp: cpDe(this.libro.valor(hijo.fen) ?? 0, this.color) }));
    const tope = Math.max(...valuadas.map(({ cp }) => cp), Number.NEGATIVE_INFINITY);
    if (delMotor && propia - tope >= MEJOR_DEL_MOTOR) return [{ ...avanzar(fen, delMotor), partidas: 0, puntos: 0, cp: propia }];
    return valuadas.filter(({ cp }) => tope - cp <= PERDON_CP);
  }

  preferida(fen, hondo, sistema) {
    const opciones = this.sanas(fen).map(({ uci, fen: siguiente, partidas }) => ({ uci, valor: (partidas ? this.plan(siguiente, hondo + 1).valor : 1) + (sistema.has(uci) ? SISTEMA : 0) }));
    return opciones.toSorted((a, b) => b.valor - a.valor)[0]?.uci ?? null;
  }

  plan(fen, hondo) {
    const clave = `${claveDe(fen)}|${hondo}`;
    if (this.vistos.has(clave)) return this.vistos.get(clave);
    const resultado = this.calcular(fen, hondo);
    this.vistos.set(clave, resultado);
    return resultado;
  }

  calcular(fen, hondo) {
    const { total, hijos } = this.hijos(fen);
    if (hondo >= HONDO || total < MINIMO_RAMA) return { valor: this.llano(fen) };
    if (turnoDe(fen) === this.color) {
      const opciones = this.sanas(fen).map((opcion) => ({ ...opcion, valor: opcion.partidas ? this.plan(opcion.fen, hondo + 1).valor : this.medir(fen, 0, 0) }));
      const [mejor] = opciones.toSorted((a, b) => b.valor - a.valor);
      return mejor ? { valor: mejor.valor, uci: mejor.uci } : { valor: this.llano(fen) };
    }
    const seguidas = hijos.filter(({ partidas }) => partidas >= MINIMO_RAMA);
    const resto = 1 - suma(seguidas, ({ parte }) => parte);
    return { valor: suma(seguidas, ({ parte, uci }) => parte * this.plan(avanzar(fen, uci).fen, hondo + 1).valor) + resto * this.llano(fen) };
  }

  aporte(fen, { partidas, puntos }) {
    const { total, hijos } = this.hijos(fen);
    const promedio = aFavor(suma(hijos, (hijo) => hijo.puntos) / total, this.color);
    return (aFavor(puntos / partidas, this.color) - promedio) * (partidas / (partidas + RESPALDO_APORTE));
  }

  entradas(raiz) {
    const halladas = new Map();
    const visitar = (fen, camino, alcance, ganancia) => {
      if (camino.length > HONDO_ENTRADA) return;
      for (const { uci, partidas, puntos, parte } of this.hijos(fen).hijos) {
        if (partidas < MINIMO_ENTRADA) continue;
        const paso = avanzar(fen, uci);
        const mio = turnoDe(fen) === this.color;
        const llega = mio ? alcance : alcance * parte;
        if (llega < ALCANCE_MINIMO) continue;
        const cp = cpDe(this.libro.valor(paso.fen) ?? 0, this.color);
        if (mio && cp < cpDe(this.libro.valor(fen) ?? 0, this.color) - DEUDA_CP) continue;
        const acumulada = ganancia + (mio ? alcance * this.aporte(fen, { partidas, puntos }) : 0);
        const siguiente = [...camino, uci];
        const nombre = this.libro.nombre(paso.fen);
        if (mio && nombre && (halladas.get(nombre)?.partidas ?? 0) < partidas) halladas.set(nombre, { nombre, fen: paso.fen, camino: siguiente, partidas, puntaje: aFavor(puntos / partidas, this.color), alcance: llega, ganancia: acumulada, cp });
        visitar(paso.fen, siguiente, llega, acumulada);
      }
    };
    visitar(raiz, [], 1, 0);
    return [...halladas.values()];
  }
}

function costumbres(partidas, color, previas) {
  const nodos = new Map();
  const propias = partidas.filter((partida) => partida.color === color && partida.inicio === INICIO && previas.every((uci, i) => partida.jugadas[i]?.uci === uci));
  for (const { jugadas, inicio } of propias) {
    let fen = inicio;
    for (const jugada of jugadas.slice(0, HONDO)) {
      const clave = claveDe(fen);
      const cuentas = nodos.get(clave) ?? new Map();
      cuentas.set(jugada.uci, (cuentas.get(jugada.uci) ?? 0) + 1);
      nodos.set(clave, cuentas);
      fen = jugada.fen;
    }
  }
  const favorita = (fen) => {
    const [mayor] = [...(nodos.get(claveDe(fen)) ?? [])].toSorted((a, b) => b[1] - a[1]);
    return mayor ? { uci: mayor[0], veces: mayor[1] } : null;
  };
  return { propias, favorita };
}

function cambioDe({ raiz, previas, planeador, favorita }, elegida) {
  let fen = raiz;
  for (const [i, uci] of elegida.camino.entries()) {
    const propia = turnoDe(fen) === planeador.color ? favorita(fen) : null;
    if (propia && propia.uci !== uci) {
      const { hijos } = planeador.hijos(fen);
      const [tuya, nueva] = [propia.uci, uci].map((cual) => {
        const dato = hijos.find((hijo) => hijo.uci === cual);
        return dato?.partidas >= CAMBIO_MINIMO ? { ...avanzar(fen, cual), partidas: dato.partidas, puntaje: aFavor(dato.puntos / dato.partidas, planeador.color) } : null;
      });
      return tuya && nueva && nueva.puntaje > tuya.puntaje ? { tuya: { ...tuya, veces: propia.veces }, nueva, antes: [...previas, ...elegida.camino.slice(0, i)] } : null;
    }
    fen = avanzar(fen, uci).fen;
  }
  return null;
}

const nombreCercano = (libro, fen, camino) => {
  let [actual, nombre] = [fen, null];
  for (const uci of camino) {
    actual = avanzar(actual, uci).fen;
    nombre = libro.nombre(actual) ?? nombre;
  }
  return nombre;
};

const enSan = (fen, camino) => {
  let actual = fen;
  return camino.map((uci) => {
    const paso = avanzar(actual, uci);
    actual = paso.fen;
    return paso;
  });
};

export function salidaDe(partidas, color) {
  const llegadas = partidas.map(({ jugadas }) => jugadas[19]?.blancas).filter((blancas) => blancas !== undefined);
  if (llegadas.length < 5) return null;
  const mias = llegadas.map((blancas) => (color === 'w' ? blancas : 100 - blancas));
  return { partidas: mias.length, abajo: mias.filter((probabilidad) => probabilidad < 40).length, arriba: mias.filter((probabilidad) => probabilidad > 60).length };
}

function compararLado({ lado, color, previas, titulo }, { libro, rating, analisis }) {
  const planeador = new Planeador(libro, rating, color);
  const raiz = enSan(INICIO, previas).at(-1)?.fen ?? INICIO;
  const { propias, favorita } = costumbres(analisis, color, previas);
  const todas = planeador.entradas(raiz)
    .filter(({ cp }) => cp >= (color === 'w' ? -10 : -90))
    .map((entrada) => {
      const pasos = enSan(raiz, entrada.camino);
      let fen = raiz;
      let conocidas = 0;
      let mias = 0;
      for (const { uci, fen: siguiente } of pasos) {
        if (turnoDe(fen) === color) {
          mias += 1;
          if (favorita(fen)?.uci === uci) conocidas += 1;
        }
        fen = siguiente;
      }
      return { ...entrada, id: ficha(entrada.nombre), apodo: apodo(entrada.nombre), conocidas, mias, orden: entrada.ganancia + AFINIDAD * Math.min(AFINES, conocidas) };
    });
  const candidatas = [...Map.groupBy(todas.filter((entrada) => !GENERICAS.has(entrada.apodo)), (entrada) => entrada.apodo).values()]
    .map((familia) => {
      const mayor = Math.max(...familia.map(({ orden }) => orden));
      return familia.filter(({ orden }) => orden >= mayor * (mayor > 0 ? CASI_IGUAL : 1)).toSorted((a, b) => b.partidas - a.partidas)[0];
    })
    .toSorted((a, b) => b.orden - a.orden);
  return { lado, color, previas, titulo, raiz, planeador, propias, favorita, revisadas: todas.length, candidatas, salida: salidaDe(propias, color) };
}

export function comparar({ libro, rating, analisis }) {
  return LADOS.map((lado) => compararLado(lado, { libro, rating, analisis }));
}

function ideaDePeones({ uci, fen }) {
  const tablero = new Chess(fen);
  const destino = uci.slice(2, 4);
  const { color } = tablero.get(destino);
  const peones = tablero.board().flat().filter((pieza) => pieza?.type === 'p' && pieza.square !== destino && tablero.attackers(pieza.square, color).includes(destino));
  const [rival] = peones.filter((pieza) => pieza.color !== color).toSorted((a, b) => Math.abs(a.square.charCodeAt(0) - 100.5) - Math.abs(b.square.charCodeAt(0) - 100.5));
  if (rival) return `challenges the pawn on ${rival.square}`;
  const [propio] = peones.filter((pieza) => pieza.color === color && 'de'.includes(pieza.square[0]));
  return propio ? `supports your pawn on ${propio.square}` : null;
}

function ideaTranquila(fen, { uci, san }) {
  if (san.startsWith('O-O')) return 'castles and tucks your king away';
  const tablero = new Chess(fen);
  const { type, color } = tablero.get(uci.slice(0, 2));
  const atacada = tablero.attackers(uci.slice(0, 2), color === 'w' ? 'b' : 'w').some((desde) => tablero.get(desde).type === 'p');
  return type !== 'p' && atacada && !san.includes('x') ? `moves your ${nombrar(type)} away from the pawn` : null;
}

function notaPropia(fen, paso, regalo) {
  const idea = ideaTranquila(fen, paso) ?? ideaDe(fen, paso.uci) ?? ideaDePeones(paso);
  if (regalo) return `${paso.san} makes them pay.${idea ? ` It ${idea}.` : ''}`;
  return idea ? `${paso.san} ${idea}.` : `${paso.san}${SIN_IDEA}`;
}

function notaRival(paso, parte, regalo) {
  const cien = Math.round(parte * 100);
  if (regalo) return `${cien} in 100 play ${paso.san} here. It is a mistake.`;
  return cien >= 5 ? `${cien} in 100 answer ${paso.san}.` : `Some answer ${paso.san}.`;
}

function sistemaDe(planeador, previas, candidata) {
  if (candidata.sistema) return candidata.sistema;
  const { color } = planeador;
  const mias = new Set();
  let fen = INICIO;
  const guia = [...previas, ...candidata.camino];
  for (let i = 0; i < HONDO; i += 1) {
    const mio = turnoDe(fen) === color;
    const uci = guia[i] ?? (mio ? planeador.plan(fen, i).uci : planeador.hijos(fen).hijos[0]?.uci);
    if (!uci) break;
    if (mio) mias.add(uci);
    fen = avanzar(fen, uci).fen;
  }
  candidata.sistema = mias;
  return mias;
}

export function sugerir(fen, uci) {
  const paso = avanzar(fen, uci);
  return paso && { ...paso, nota: notaPropia(fen, paso, false) };
}

export function armarLineas({ planeador, raiz, previas, candidata, cuantas = LINEAS }) {
  const { color } = planeador;
  const lineas = [];
  const pendientes = [{ fen: INICIO, pasos: [], alcance: 1, guia: [...previas, ...candidata.camino] }];
  const enGuia = ({ pasos, guia }) => pasos.length < guia.length && pasos.every(({ uci }, i) => uci === guia[i]);
  while (pendientes.length && lineas.length < cuantas) {
    pendientes.sort((a, b) => b.alcance - a.alcance);
    let rama = pendientes.shift();
    for (;;) {
      const { fen, pasos } = rama;
      if (pasos.length >= HONDO) break;
      const mio = turnoDe(fen) === color;
      const antes = cpDe(planeador.libro.valor(fen) ?? 0, color);
      if (mio) {
        const uci = enGuia(rama) ? rama.guia[pasos.length] : planeador.preferida(fen, pasos.length, sistemaDe(planeador, previas, candidata));
        if (!uci || planeador.hijos(fen).total < MINIMO_RAMA) break;
        const paso = avanzar(fen, uci);
        rama = { ...rama, fen: paso.fen, pasos: [...pasos, { ...paso, mio, nota: notaPropia(fen, paso, pasos.at(-1)?.regalo) }] };
        continue;
      }
      const { hijos, total } = planeador.hijos(fen);
      if (total < MINIMO_RAMA) break;
      const forzada = pasos.length < previas.length ? previas[pasos.length] : null;
      const opciones = hijos.filter(({ uci, partidas, parte }) => (forzada ? uci === forzada : partidas >= MINIMO_RAMA && parte >= PARTE_VISIBLE)).map(({ uci, parte }) => {
        const paso = avanzar(fen, uci);
        const regalo = !forzada && parte >= PARTE_TRAMPA && cpDe(planeador.libro.valor(paso.fen) ?? 0, color) - antes >= REGALO_CP;
        return { ...rama, fen: paso.fen, alcance: rama.alcance * (forzada ? 1 : parte), pasos: [...pasos, { ...paso, mio, parte, regalo, nota: forzada ? `They start with ${paso.san}.` : notaRival(paso, parte, regalo) }] };
      });
      if (!opciones.length) break;
      const siguiente = opciones.find(({ pasos: lista }) => lista.at(-1).uci === rama.guia[lista.length - 1] && enGuia(rama)) ?? opciones[0];
      pendientes.push(...opciones.filter((opcion) => opcion !== siguiente));
      rama = siguiente;
    }
    const ultimo = rama.pasos.findLastIndex(({ mio }) => mio);
    if (ultimo + 1 < Math.max(4, raiz === INICIO ? 5 : 6)) continue;
    const pasos = rama.pasos.slice(0, ultimo + 1).map((paso, i, todos) => {
      const siguiente = todos[i + 2]?.san;
      return paso.mio && siguiente && paso.nota.endsWith(SIN_IDEA) ? { ...paso, nota: `${paso.san} gets you ready for ${siguiente}.` } : paso;
    });
    const cp = cpDe(planeador.libro.valor(pasos.at(-1).fen) ?? 0, color);
    lineas.push({ id: ficha(pasos.map(({ san }) => san).join(' ')), pasos, alcance: rama.alcance, cp, trampa: pasos.some(({ regalo }) => regalo), nombre: nombreCercano(planeador.libro, INICIO, pasos.map(({ uci }) => uci)) });
  }
  return lineas;
}

const pct = (valor) => Math.round(valor * 1000) / 10;

function presentar(comparacion, estado, detalle) {
  const { lado, color, titulo, previas, raiz, planeador, propias, candidatas, salida } = comparacion;
  const elegida = candidatas.find(({ id }) => id === estado?.elegidas?.[lado]) ?? candidatas[0];
  if (!elegida) return null;
  const lineas = armarLineas({ planeador, raiz, previas, candidata: elegida });
  const sabidas = lineas.filter(({ id }) => estado?.lineas?.[id]?.aciertos > 0);
  const cambio = propias.length ? cambioDe(comparacion, elegida) : null;
  const conPorcentaje = ({ san, fen, uci, partidas, puntaje, veces }) => ({ san, fen, uci, partidas, puntaje: pct(puntaje), veces });
  const resumen = ({ id, nombre, apodo: corto, partidas, puntaje, camino, conocidas, mias, fen, ganancia }) => ({
    id, nombre, apodo: corto, partidas, puntaje: pct(puntaje), ganancia: pct(ganancia), conocidas, mias, fen, jugadas: enSan(raiz, camino).map(({ san }) => san),
  });
  return {
    lado, color, titulo, previas: enSan(INICIO, previas),
    tuyas: propias.length,
    salida,
    cambio: cambio && { tuya: conPorcentaje(cambio.tuya), nueva: conPorcentaje(cambio.nueva), antes: enSan(INICIO, cambio.antes).map(({ san }) => san) },
    elegida: resumen(elegida),
    pasos: enSan(raiz, elegida.camino),
    otras: candidatas.filter(({ id }) => id !== elegida.id).slice(0, 12).map(resumen),
    comparadas: comparacion.revisadas,
    avance: { sabidas: sabidas.length, total: lineas.length, cobertura: pct(suma(sabidas, ({ alcance }) => alcance)), posible: pct(suma(lineas, ({ alcance }) => alcance)) },
    ...(detalle && { lineas: lineas.map((linea) => ({ ...linea, alcance: pct(linea.alcance), sabida: estado?.lineas?.[linea.id]?.aciertos > 0, dominada: dominado(estado?.lineas?.[linea.id]) })) }),
    trampas: lineas.filter(({ trampa }) => trampa).length,
  };
}

export class Aperturas {
  constructor(abrir) {
    this.abrir = abrir;
    this.guardadas = new Map();
  }

  comparadas(usuario, rating, analisis) {
    const huella = `${rating}|${analisis.length}|${Math.max(0, ...analisis.map(({ fecha }) => fecha))}`;
    const previa = this.guardadas.get(usuario);
    if (previa?.huella === huella) return previa.lados;
    const lados = comparar({ libro: this.abrir(), rating, analisis });
    this.guardadas.set(usuario, { huella, lados });
    return lados;
  }

  resumen(usuario, rating, analisis, estado) {
    const libro = this.abrir();
    const lados = this.comparadas(usuario, rating, analisis).map((lado) => presentar(lado, estado, false)).filter(Boolean);
    return { nombres: Object.keys(libro.nombres).length, partidas: libro.partidas, cercanas: libro.bandas[bandaDe(rating)], rating, lados };
  }

  guia(usuario, rating, analisis, estado, lado, jugadas) {
    const comparacion = this.comparadas(usuario, rating, analisis).find((otra) => otra.lado === lado);
    const elegida = comparacion.candidatas.find(({ id }) => id === estado?.elegidas?.[lado]) ?? comparacion.candidatas[0];
    if (jugadas.length >= HONDO) return null;
    const tablero = new Chess();
    for (const uci of jugadas) if (!moverUci(tablero, uci)) return null;
    if (tablero.turn() !== comparacion.color) return null;
    const camino = [...comparacion.previas, ...elegida.camino];
    const enCamino = jugadas.length < camino.length && jugadas.every((uci, i) => uci === camino[i]);
    const uci = enCamino ? camino[jugadas.length] : comparacion.planeador.preferida(tablero.fen(), jugadas.length, sistemaDe(comparacion.planeador, comparacion.previas, elegida));
    return uci ? sugerir(tablero.fen(), uci) : null;
  }

  leccion(usuario, rating, analisis, estado, lado) {
    const elegido = this.comparadas(usuario, rating, analisis).find((comparacion) => comparacion.lado === lado);
    return elegido ? presentar(elegido, estado, true) : null;
  }
}
