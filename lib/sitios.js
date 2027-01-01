import * as chesscom from './chesscom.js';
import * as lichess from './lichess.js';

const USUARIO = /^([a-z0-9_-]{2,30})(@lichess)?$/i;

export const usuarioValido = (usuario) => USUARIO.test(usuario ?? '');
export const esDeLichess = (usuario) => usuario.toLowerCase().endsWith('@lichess');
export const nombreDe = (usuario) => usuario.split('@')[0];

const DIA_MS = 86_400_000;
export const margenDe = (usuario) => (esDeLichess(usuario) ? 60 : 1) * DIA_MS;

const en = (accion) => (usuario, ...resto) => (esDeLichess(usuario) ? lichess : chesscom)[accion](nombreDe(usuario), ...resto);

export const descargarPartidas = en('descargarPartidas');
export const descargarMeses = en('descargarMeses');
export const abrirMeses = en('abrirMeses');
export const descargarPerfil = en('descargarPerfil');
export const descargarEstadisticas = en('descargarEstadisticas');
