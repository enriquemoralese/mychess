import { readFile, writeFile } from 'node:fs/promises';
import { evaluarPartida } from '../lib/analisis.js';
import { GrupoDeMotores } from '../lib/motor.js';
import { leerPartida, separarPgn } from '../lib/partida.js';

const carpeta = new URL('../pruebas/datos/', import.meta.url);
const motor = new GrupoDeMotores();
const partidas = separarPgn(await readFile(new URL('demo.pgn', carpeta), 'utf8')).map((registro) => leerPartida(registro, 'demo'));
const crudos = await Promise.all(partidas.map(async (partida) => ({ partida, evaluaciones: await evaluarPartida(partida, motor) })));
await writeFile(new URL('demo.json', carpeta), `${JSON.stringify(crudos)}\n`);
motor.cerrar();
console.log(crudos.map(({ partida }) => partida.id).join('\n'));
