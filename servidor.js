import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { Acertijos } from './lib/acertijos.js';
import { Almacen } from './lib/almacen.js';
import { ErrorChesscom, usuarioValido } from './lib/chesscom.js';
import { Cuentas } from './lib/cuenta.js';
import { Entrenador } from './lib/entrenador.js';
import { Finales } from './lib/finales.js';
import { Historial } from './lib/historial.js';
import { Juez } from './lib/juez.js';
import { armarMomentos } from './lib/momentos.js';
import { GrupoDeMotores } from './lib/motor.js';
import { armarMision, armarPractica, comenzar, superar } from './lib/mision.js';
import { moverUci } from './lib/notacion.js';
import { armarLeccion, conPreludio, resumir } from './lib/panel.js';
import { pendientes, programar } from './lib/repaso.js';
import { Rivales } from './lib/rivales.js';
import { TEMAS } from './lib/temas.js';
import { armarTrayectoria, mejoresRatings } from './lib/trayectoria.js';

const AQUI = fileURLToPath(new URL('.', import.meta.url));
const PUBLICO = join(AQUI, 'publico');
const CHESSJS = join(AQUI, 'node_modules/chess.js/dist/esm/chess.js');
const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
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
  if (typeof usuario !== 'string' || !usuarioValido(usuario)) throw new ErrorHttp(400, 'Enter a valid Chess.com username');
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

export function crearServidor({ datos, motor = new GrupoDeMotores(), buscar = fetch, reloj = Date.now }) {
  const almacen = new Almacen(datos);
  const entrenador = new Entrenador({ almacen, motor, buscar });
  const juez = new Juez(motor);
  const historial = new Historial({ almacen, buscar, reloj });
  const cuentas = new Cuentas({ almacen, buscar, reloj });
  const finales = new Finales({ almacen, motor });
  const rivales = new Rivales({ buscar, reloj });
  const acertijos = new Acertijos({ buscar, reloj });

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
      const { analisis, fichas, estado } = await expediente(usuario);
      return { ...resumir(usuario, analisis, fichas, reloj()), mision: armarMision(analisis, estado, fichas) };
    },
    'GET partida': async ([nombre, id]) => {
      const usuario = exigirUsuario(nombre);
      const partida = /^[a-f0-9]{16}$/.test(id ?? '') ? await almacen.partida(usuario, id) : null;
      if (!partida) throw new ErrorHttp(404, 'Game not found');
      return partida;
    },
    'GET practica': async ([nombre, tema]) => {
      const { analisis, fichas, estado } = await expediente(exigirUsuario(nombre));
      const practica = armarPractica(analisis, estado, fichas, tema);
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
      const fichas = await almacen.actualizarFichas(usuario, (previas) => ({ ...previas, [cuerpo.id]: programar(previas[cuerpo.id], cuerpo.acierto, reloj()) }));
      return fichas[cuerpo.id];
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
    'GET rivales': conHistorial((partidas) => rivales.frecuentes(partidas)),
    'GET rival': async ([nombre, rival]) => {
      const usuario = await exigirConocido(nombre);
      const { partidas } = await historial.consultar(usuario);
      return rivales.reporte(exigirUsuario(rival), partidas, usuario);
    },
    'GET acertijo': async ([cual]) => acertijos.traer(cual === 'otro'),
    'POST juzgar': async (_, { fen, uci }) => {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci ?? '')) throw new ErrorHttp(400, 'Invalid move');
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
      const estado = error instanceof URIError ? 400 : error instanceof ErrorChesscom ? 502 : (error.estado ?? 500);
      if (estado === 500) console.error(error);
      respuesta.writeHead(estado, { ...CABECERAS, 'Content-Type': 'application/json; charset=utf-8' });
      respuesta.end(JSON.stringify({ error: estado === 500 ? 'Internal error' : error.message }));
    }
  });
  servidor.on('close', () => motor.cerrar());
  return Object.assign(servidor, { entrenador, almacen, historial });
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
      process.exit(0);
    });
  }
}
