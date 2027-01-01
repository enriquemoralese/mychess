import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { Acertijos } from './lib/acertijos.js';
import { Almacen } from './lib/almacen.js';
import { Aperturas } from './lib/aperturas.js';
import { anotarBot, armarBots, Bots, finDe, partidaDeBot, retadorDe } from './lib/bots.js';
import { Cuentas } from './lib/cuenta.js';
import { ErrorSitio } from './lib/descarga.js';
import { anotar, elegirMeta, hechasHoy, METAS, resumirDias, sembrar } from './lib/dias.js';
import { Entrenador } from './lib/entrenador.js';
import { Finales } from './lib/finales.js';
import { Historial } from './lib/historial.js';
import { nivelChesscom } from './lib/humano.js';
import { Juez } from './lib/juez.js';
import { armarMomentos } from './lib/momentos.js';
import { abrirLibro } from './lib/libro.js';
import { COMPLETO, GrupoDeMotores } from './lib/motor.js';
import { armarMision, armarPractica, comenzar, encaminar, superar } from './lib/mision.js';
import { moverUci } from './lib/notacion.js';
import { armarLeccion, conPreludio, ratingActual, resumir } from './lib/panel.js';
import { pendientes, programar } from './lib/repaso.js';
import { Revisor } from './lib/revision.js';
import { esDeLichess, nombreDe, usuarioValido } from './lib/sitios.js';
import { TEMAS } from './lib/temas.js';
import { armarTrayectoria, mejoresRatings } from './lib/trayectoria.js';

const AQUI = fileURLToPath(new URL('.', import.meta.url));
const PUBLICO = join(AQUI, 'publico');
const CHESSJS = join(AQUI, 'node_modules/chess.js/dist/esm/chess.js');
const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const INICIO = new Chess().fen();
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const ID = /^[a-f0-9]{16}$/;
const MINIMO_GUARDAR = 10;
const NIVEL_MINIMO = 100;
const CUERPO_MAXIMO = 6_000_000;
const CABECERAS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache',
};

class ErrorHttp extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

const nivelDe = (usuario, rating) => (esDeLichess(usuario) ? Math.max(NIVEL_MINIMO, nivelChesscom(rating)) : rating);
const esLocal = (anfitrion) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(anfitrion ?? '');

async function leerCuerpo(peticion) {
  if (!peticion.headers['content-type']?.startsWith('application/json')) throw new ErrorHttp(415, 'JSON expected');
  const partes = [];
  let tamano = 0;
  for await (const parte of peticion) {
    tamano += parte.length;
    if (tamano > CUERPO_MAXIMO) throw new ErrorHttp(413, 'That file is too large');
    partes.push(parte);
  }
  try {
    return JSON.parse(Buffer.concat(partes).toString('utf8')) ?? {};
  } catch {
    throw new ErrorHttp(400, 'Invalid JSON');
  }
}

function exigirUsuario(usuario) {
  if (typeof usuario !== 'string' || !usuarioValido(usuario)) throw new ErrorHttp(400, 'Enter a valid username');
  return usuario.toLowerCase();
}

function exigirPosicion(fen) {
  if (typeof fen !== 'string') throw new ErrorHttp(400, 'Invalid position');
  try {
    return new Chess(fen);
  } catch {
    throw new ErrorHttp(400, 'Invalid position');
  }
}

export function crearServidor({ datos, motor = new GrupoDeMotores(), motorHondo = new GrupoDeMotores(undefined, COMPLETO), buscar = fetch, reloj = Date.now, abrir = abrirLibro, azar = Math.random }) {
  const almacen = new Almacen(datos);
  const entrenador = new Entrenador({ almacen, motor, buscar });
  const juez = new Juez(motor);
  const historial = new Historial({ almacen, buscar, reloj });
  const cuentas = new Cuentas({ almacen, buscar, reloj });
  const finales = new Finales({ almacen, motor });
  const acertijos = new Acertijos({ buscar, reloj });
  const aperturas = new Aperturas(abrir);
  const bots = new Bots({ motor, abrir, azar });
  const revisor = new Revisor({ almacen, ligero: motor, hondo: motorHondo });

  const exigirConocido = async (nombre) => {
    const usuario = exigirUsuario(nombre);
    if (!(await almacen.usuarios()).includes(usuario)) throw new ErrorHttp(404, 'I have not read any games by that username yet.');
    return usuario;
  };

  const conHistorial = (armar) => async ([nombre]) => {
    const usuario = await exigirConocido(nombre);
    const ultima = entrenador.estado(usuario);
    historial.actualizar(usuario, { urgente: historial.anterior(usuario, ultima.nuevas ? ultima.terminado : 0) });
    const { avance, partidas } = await historial.consultar(usuario);
    return { avance, ...(await armar(partidas, usuario)) };
  };

  const expediente = async (usuario) => {
    const [analisis, fichas, estado] = await Promise.all([almacen.analisis(usuario), almacen.fichas(usuario), almacen.mision(usuario)]);
    return { analisis, fichas, estado };
  };

  const diasDe = async (usuario) => (await almacen.dias(usuario)) ?? sembrar(await almacen.fichas(usuario));

  const cambiarDias = async (usuario, cambiar) => {
    const previos = await diasDe(usuario);
    return almacen.actualizarDias(usuario, (estado) => cambiar(estado ?? previos));
  };

  const conPartidas = async (nombre) => {
    const usuario = await exigirConocido(nombre);
    const [analisis, estado] = await Promise.all([almacen.analisis(usuario), almacen.aperturas(usuario)]);
    if (!analisis.length) throw new ErrorHttp(404, 'I need a few of your games first.');
    const rating = ratingActual(analisis) ?? 600;
    return { usuario, analisis, estado, rating, nivel: nivelDe(usuario, rating) };
  };

  const catalogo = async (nombre) => {
    const { usuario, analisis, estado, rating, nivel } = await conPartidas(nombre);
    const { lados } = aperturas.resumen(usuario, nivel, analisis, estado);
    const [previos, mision] = await Promise.all([almacen.bots(usuario), almacen.mision(usuario)]);
    const lista = armarBots({ rating, analisis, lados, mision: armarMision(analisis, mision, {})?.tema, estado: previos }).map((bot) => ({ ...bot, nivel: nivelDe(usuario, bot.rating) }));
    return { usuario, analisis, estado, rating, nivel, lista };
  };

  const elegirBot = async (nombre, id) => {
    const datos = await catalogo(nombre);
    const bot = datos.lista.find((otro) => otro.id === id);
    if (!bot) throw new ErrorHttp(404, 'That bot is not here anymore.');
    return { ...datos, bot };
  };

  const exigirPartida = async (nombre, id) => {
    const usuario = await exigirConocido(nombre);
    if (!ID.test(id ?? '') || !(await revisor.partida(usuario, id))) throw new ErrorHttp(404, 'Game not found');
    return usuario;
  };

  const rutas = {
    'GET usuarios': async () => almacen.usuarios(),
    'POST analizar': async (_, cuerpo) => {
      const usuario = exigirUsuario(cuerpo.usuario);
      const limite = Math.min(100, Math.max(5, Number(cuerpo.limite) || 30));
      const pgn = typeof cuerpo.pgn === 'string' && cuerpo.pgn.trim() ? cuerpo.pgn : null;
      if (pgn && ['descargando', 'analizando'].includes(entrenador.estado(usuario).etapa)) throw new ErrorHttp(409, 'An analysis is already running. Import the file when it finishes.');
      entrenador.iniciar(usuario, { limite, pgn, soloNuevas: !pgn && cuerpo.limite === undefined });
      return entrenador.estado(usuario);
    },
    'GET estado': async ([usuario]) => entrenador.estado(exigirUsuario(usuario)),
    'GET panel': async ([nombre]) => {
      const usuario = exigirUsuario(nombre);
      const [{ analisis, fichas, estado }, dias, revisadas, contraBots] = await Promise.all([expediente(usuario), diasDe(usuario), almacen.revisadas(usuario), almacen.partidasDeBots(usuario)]);
      const mision = armarMision(analisis, estado, fichas, hechasHoy(dias, reloj()));
      const ultima = analisis.toSorted((a, b) => b.fecha - a.fecha)[0];
      const camino = encaminar(mision, { ultima, revisadas, contraBots, retador: retadorDe(mision?.tema), desde: estado?.actual?.desde ?? null });
      return { ...resumir(usuario, analisis, fichas, reloj()), mision: camino, dia: resumirDias(dias, reloj()) };
    },
    'GET partida': async ([nombre, id]) => {
      const usuario = exigirUsuario(nombre);
      const partida = ID.test(id ?? '') ? await almacen.partida(usuario, id) : null;
      if (!partida) throw new ErrorHttp(404, 'Game not found');
      return partida;
    },
    'GET recientes': async ([nombre]) => {
      const usuario = await exigirConocido(nombre);
      const [analisis, contraBots, revisadas] = await Promise.all([almacen.analisis(usuario), almacen.partidasDeBots(usuario), almacen.revisadas(usuario)]);
      const resumen = ({ id, bot = null, rival, ratingRival, resultado, apertura, fecha, jugadas }) => ({ id, bot, rival, ratingRival, resultado, apertura, fecha, turnos: Math.ceil(jugadas.length / 2), revisada: revisadas.has(id) });
      const deBots = await Promise.all(contraBots.map(async (partida) => {
        const { precision = null, errores = null } = (revisadas.has(partida.id) && await almacen.revision(usuario, partida.id)) || {};
        return { ...resumen(partida), precision, errores };
      }));
      const deChesscom = analisis.map((partida) => ({ ...resumen(partida), precision: partida.precision, errores: partida.errores.length }));
      return { partidas: [...deChesscom, ...deBots].toSorted((a, b) => b.fecha - a.fecha) };
    },
    'GET revision': async ([nombre, id]) => {
      const usuario = await exigirPartida(nombre, id);
      return { ...(await revisor.ver(usuario, id)), rapida: Boolean(await almacen.partida(usuario, id)) };
    },
    'POST revision': async ([nombre, id]) => revisor.iniciar(await exigirPartida(nombre, id), id),
    'POST sondeo': async (_, { fen, uci }) => {
      if (!UCI.test(uci ?? '')) throw new ErrorHttp(400, 'Invalid move');
      if (!moverUci(exigirPosicion(fen), uci)) throw new ErrorHttp(400, 'Illegal move');
      return revisor.sondear(fen, uci);
    },
    'GET practica': async ([nombre, tema]) => {
      const usuario = exigirUsuario(nombre);
      const [{ analisis, fichas, estado }, dias] = await Promise.all([expediente(usuario), diasDe(usuario)]);
      const practica = armarPractica(analisis, estado, fichas, tema, hechasHoy(dias, reloj()));
      if (!practica?.ejercicios.length) throw new ErrorHttp(404, 'There is nothing to practice yet. Play a few games first.');
      return { ...practica, ejercicios: conPreludio(practica.ejercicios, analisis) };
    },
    'POST mision': async ([nombre], { accion, tema }) => {
      const usuario = exigirUsuario(nombre);
      const { analisis, fichas } = await expediente(usuario);
      if (accion === 'siguiente') await almacen.actualizarMision(usuario, (estado) => superar(estado, analisis, fichas));
      else if (accion === 'practicada' && Object.hasOwn(TEMAS, tema ?? '') && analisis.some(({ errores }) => errores.some((error) => error.tema === tema))) {
        await almacen.actualizarMision(usuario, (estado) => comenzar(estado, tema, reloj()));
      } else throw new ErrorHttp(400, 'Invalid mission');
      return armarMision(analisis, await almacen.mision(usuario), fichas);
    },
    'GET leccion': async ([nombre, tema]) => {
      const usuario = exigirUsuario(nombre);
      const analisis = await almacen.analisis(usuario);
      const leccion = armarLeccion(analisis, await almacen.fichas(usuario), tema);
      if (!leccion?.ejercicios.length) throw new ErrorHttp(404, 'There are no mistakes of that kind to train yet');
      return { ...leccion, ejercicios: conPreludio(leccion.ejercicios, analisis) };
    },
    'GET repaso': async ([nombre]) => {
      const usuario = exigirUsuario(nombre);
      const analisis = await almacen.analisis(usuario);
      const lista = pendientes(analisis.flatMap(({ errores }) => errores), await almacen.fichas(usuario), reloj());
      return { ejercicios: conPreludio(lista, analisis) };
    },
    'POST repaso': async ([nombre], cuerpo) => {
      const usuario = exigirUsuario(nombre);
      const [, partidaId] = /^([a-f0-9]{16})-\d+$/.exec(cuerpo.id ?? '') ?? [];
      const partida = partidaId ? await almacen.partida(usuario, partidaId) : null;
      if (!partida?.errores.some(({ id }) => id === cuerpo.id) || typeof cuerpo.acierto !== 'boolean') throw new ErrorHttp(400, 'Invalid exercise');
      await cambiarDias(usuario, (dias) => anotar(dias, cuerpo.id, reloj()));
      const fichas = await almacen.actualizarFichas(usuario, (previas) => ({ ...previas, [cuerpo.id]: programar(previas[cuerpo.id], cuerpo.acierto, reloj()) }));
      return fichas[cuerpo.id];
    },
    'GET dia': async ([nombre]) => resumirDias(await diasDe(await exigirConocido(nombre)), reloj()),
    'POST dia': async ([nombre], { meta, acertijo }) => {
      const usuario = await exigirConocido(nombre);
      if (meta !== undefined && !METAS.includes(meta)) throw new ErrorHttp(400, 'Invalid daily goal');
      const id = meta === undefined && exigirPosicion(acertijo).fen();
      return resumirDias(await cambiarDias(usuario, (dias) => (id ? anotar(dias, id, reloj()) : elegirMeta(dias, meta, reloj()))), reloj());
    },
    'GET aperturas': async ([nombre]) => {
      const { usuario, analisis, estado, rating, nivel } = await conPartidas(nombre);
      return { ...aperturas.resumen(usuario, nivel, analisis, estado), rating };
    },
    'GET apertura': async ([nombre, lado]) => {
      const { usuario, analisis, estado, nivel } = await conPartidas(nombre);
      const leccion = aperturas.leccion(usuario, nivel, analisis, estado, lado);
      if (!leccion?.lineas.length) throw new ErrorHttp(404, 'There is no opening to learn here yet.');
      return leccion;
    },
    'POST apertura': async ([nombre], { lado, id, linea, acierto }) => {
      const { usuario, analisis, estado, rating, nivel } = await conPartidas(nombre);
      const leccion = aperturas.leccion(usuario, nivel, analisis, estado, lado);
      if (!leccion) throw new ErrorHttp(400, 'Invalid opening');
      if (linea !== undefined) {
        if (!leccion.lineas.some((otra) => otra.id === linea) || typeof acierto !== 'boolean') throw new ErrorHttp(400, 'Invalid line');
        await cambiarDias(usuario, (dias) => anotar(dias, linea, reloj()));
        await almacen.actualizarAperturas(usuario, (previo) => ({ ...previo, lineas: { ...previo?.lineas, [linea]: programar(previo?.lineas?.[linea], acierto, reloj()) } }));
      } else {
        if (![leccion.elegida, ...leccion.otras].some((otra) => otra.id === id)) throw new ErrorHttp(400, 'Invalid opening');
        await almacen.actualizarAperturas(usuario, (previo) => ({ ...previo, elegidas: { ...previo?.elegidas, [lado]: id } }));
      }
      return { ...aperturas.resumen(usuario, nivel, analisis, await almacen.aperturas(usuario)), rating };
    },
    'GET bots': async ([nombre]) => {
      const { lista, rating } = await catalogo(nombre);
      return { rating, bots: lista };
    },
    'GET bot': async ([nombre, id]) => {
      const { bot, usuario, nivel, analisis, estado } = await elegirBot(nombre, id);
      if (bot.tipo !== 'apertura') return bot;
      return { ...bot, plan: aperturas.guia(usuario, nivel, analisis, estado, bot.lado, []) };
    },
    'POST bot': async ([nombre, id], { fen, uci, jugadas = [], repetida = false }) => {
      const { bot, usuario, nivel, analisis, estado } = await elegirBot(nombre, id);
      const tablero = exigirPosicion(fen);
      if (!Array.isArray(jugadas) || jugadas.length > 1000 || jugadas.some((jugada) => !UCI.test(jugada))) throw new ErrorHttp(400, 'Invalid game');
      const desdeInicio = bot.inicio === INICIO;
      const numero = desdeInicio ? jugadas.length : 40 + jugadas.length;
      let actual = tablero.fen();
      let juicio = null;
      if (uci !== undefined) {
        if (!UCI.test(uci)) throw new ErrorHttp(400, 'Invalid move');
        const jugada = moverUci(tablero, uci);
        if (!jugada) throw new ErrorHttp(400, 'Illegal move');
        juicio = bots.juzgar(fen, uci, numero);
        juicio.catch(() => {});
        actual = jugada.after;
      }
      const hechas = uci === undefined ? jugadas : [...jugadas, uci];
      const fin = finDe(actual, repetida === true);
      if (fin) return { juicio: juicio && await juicio, respuesta: null, fin };
      const contexto = { fen: actual, previas: [...bot.previas, ...hechas], numero: desdeInicio ? hechas.length : 40 + hechas.length, analisis };
      const listo = juicio && await juicio;
      const respuesta = await bots.mover(bot, { ...contexto, regalo: Boolean(listo?.aviso) });
      const plan = bot.tipo === 'apertura' ? aperturas.guia(usuario, nivel, analisis, estado, bot.lado, [...hechas, respuesta.uci]) : null;
      return { juicio: listo, respuesta, fin: finDe(respuesta.fen), plan };
    },
    'POST consejo': async (_, { fen }) => {
      if (exigirPosicion(fen).isGameOver()) throw new ErrorHttp(400, 'The game is over');
      return bots.aconsejar(fen);
    },
    'POST resultado': async ([nombre, id], { resultado, jugadas, guiada = false, color, movimientos = [] }) => {
      const { usuario, bot, rating } = await elegirBot(nombre, id);
      if (![0, 0.5, 1].includes(resultado) || !Number.isInteger(jugadas) || jugadas < 0) throw new ErrorHttp(400, 'Invalid result');
      if (!Array.isArray(movimientos) || movimientos.length > 1000 || movimientos.some((uci) => !UCI.test(uci))) throw new ErrorHttp(400, 'Invalid game');
      const partida = movimientos.length >= MINIMO_GUARDAR && ['w', 'b'].includes(color) ? partidaDeBot({ bot, usuario: nombreDe(usuario), rating, color, resultado, movimientos, fecha: reloj(), libro: abrir() }) : null;
      if (partida) await almacen.guardarPartidaDeBot(usuario, partida);
      if (jugadas >= 8) await cambiarDias(usuario, (dias) => anotar(dias, `bot-${id}-${reloj()}`, reloj()));
      const estado = await almacen.actualizarBots(usuario, (previo) => anotarBot(previo, bot, resultado, guiada === true));
      return { ...estado[id], partida: partida?.id ?? null };
    },
    'GET cuenta': async ([nombre]) => cuentas.ver(await exigirConocido(nombre)),
    'GET mejores': conHistorial((partidas) => ({ mejores: mejoresRatings(partidas) })),
    'POST historial': async ([nombre]) => {
      const usuario = await exigirConocido(nombre);
      historial.actualizar(usuario, { urgente: true });
      return (await historial.consultar(usuario)).avance;
    },
    'GET trayectoria': conHistorial(armarTrayectoria),
    'GET momentos': conHistorial(armarMomentos),
    'GET finales': conHistorial((partidas, usuario) => finales.ver(usuario, partidas)),
    'GET acertijo': async ([cual]) => acertijos.traer(cual === 'otro'),
    'POST juzgar': async (_, { fen, uci }) => {
      if (!UCI.test(uci ?? '')) throw new ErrorHttp(400, 'Invalid move');
      if (!moverUci(exigirPosicion(fen), uci)) throw new ErrorHttp(400, 'Illegal move');
      return juez.juzgar(fen, uci);
    },
    'POST preparar': async (_, { fen, esperar }) => {
      exigirPosicion(fen);
      const listas = juez.preparar(fen);
      if (esperar) return { jugadas: await listas };
      listas.catch(console.error);
      return { jugadas: null };
    },
  };

  async function responderApi(peticion, respuesta, ruta) {
    const [accion, ...argumentos] = ruta.split('/').map(decodeURIComponent);
    const manejar = rutas[`${peticion.method} ${accion}`];
    if (!manejar) throw new ErrorHttp(404, 'Unknown route');
    const cuerpo = peticion.method === 'POST' ? await leerCuerpo(peticion) : null;
    const resultado = await manejar(argumentos, cuerpo);
    respuesta.writeHead(200, { ...CABECERAS, 'Content-Type': 'application/json; charset=utf-8' });
    respuesta.end(JSON.stringify(resultado));
  }

  async function responderFoto(respuesta, nombre) {
    const foto = await cuentas.foto(exigirUsuario(decodeURIComponent(nombre)));
    if (!foto) throw new ErrorHttp(404, 'Not found');
    respuesta.writeHead(200, { ...CABECERAS, 'Content-Type': foto.tipo });
    respuesta.end(Buffer.from(foto.base64, 'base64'));
  }

  async function responderArchivo(respuesta, ruta) {
    let archivo = ruta === '/chess.js' ? CHESSJS : normalize(join(PUBLICO, decodeURIComponent(ruta)));
    if (archivo !== CHESSJS && !archivo.startsWith(PUBLICO + sep) && archivo !== PUBLICO) throw new ErrorHttp(404, 'Not found');
    if (!extname(archivo)) archivo = join(PUBLICO, 'index.html');
    const contenido = await readFile(archivo).catch(() => {
      throw new ErrorHttp(404, 'Not found');
    });
    respuesta.writeHead(200, { ...CABECERAS, 'Content-Type': `${TIPOS[extname(archivo)] ?? 'application/octet-stream'}; charset=utf-8` });
    respuesta.end(contenido);
  }

  const servidor = createServer(async (peticion, respuesta) => {
    try {
      if (!esLocal(peticion.headers.host)) throw new ErrorHttp(403, 'Local access only');
      const { pathname } = new URL(peticion.url, 'http://localhost');
      if (pathname.startsWith('/api/')) await responderApi(peticion, respuesta, pathname.slice(5));
      else if (pathname.startsWith('/foto/')) await responderFoto(respuesta, pathname.slice(6));
      else await responderArchivo(respuesta, pathname);
    } catch (error) {
      const estado = error instanceof URIError ? 400 : error instanceof ErrorSitio ? 502 : (error.estado ?? 500);
      if (estado === 500) console.error(error);
      respuesta.writeHead(estado, { ...CABECERAS, 'Content-Type': 'application/json; charset=utf-8' });
      respuesta.end(JSON.stringify({ error: estado === 500 ? 'Internal error' : error.message }));
    }
  });
  servidor.on('close', () => {
    motor.cerrar();
    motorHondo.cerrar();
  });
  return Object.assign(servidor, { entrenador, almacen, historial, revisor });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const puerto = Number(process.env.PUERTO) || 4321;
  const servidor = crearServidor({ datos: process.env.MYCHESS_DATOS ?? join(AQUI, 'datos') });
  for (const usuario of await servidor.almacen.usuarios()) await servidor.entrenador.vigentes(usuario).catch(console.error);
  servidor.listen(puerto, '127.0.0.1', () => console.log(`MyChess is running at http://localhost:${puerto}`));
  for (const senal of ['SIGINT', 'SIGTERM']) {
    process.on(senal, () => {
      servidor.close();
      servidor.closeAllConnections();
      servidor.entrenador.motor.cerrar();
      servidor.revisor.hondo.cerrar();
      process.exit(0);
    });
  }
}
