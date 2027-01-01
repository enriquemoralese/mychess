import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Chess } from 'chess.js';
import { claveDe } from '../lib/libro.js';
import { GrupoDeMotores } from '../lib/motor.js';

const [origen] = process.argv.slice(2);
const BANDAS = 5;
const MINIMO = 30;
const NODOS = 80_000;
const renglones = async (archivo) => (await readFile(join(origen, archivo), 'utf8')).replaceAll('"', '').trim().split('\n').map((renglon) => renglon.split('\t'));

const caminos = new Map();
for (const [banda, camino, partidas, puntos] of await renglones('caminos.tsv')) {
  const cuentas = caminos.get(camino) ?? new Array(BANDAS * 2).fill(0);
  cuentas[banda * 2] = Number(partidas);
  cuentas[banda * 2 + 1] = Number(puntos);
  caminos.set(camino, cuentas);
}

const libro = {};
const tablero = new Chess();
const fens = new Map([[claveDe(tablero.fen()), tablero.fen()]]);
let previas = [];
for (const [camino, cuentas] of [...caminos].toSorted((a, b) => (a[0] < b[0] ? -1 : 1))) {
  if (!cuentas.some((cuenta, i) => i % 2 === 0 && cuenta >= MINIMO)) continue;
  const jugadas = camino.split(' ');
  let comunes = 0;
  while (comunes < previas.length && comunes < jugadas.length && previas[comunes] === jugadas[comunes]) comunes += 1;
  for (let i = previas.length; i > comunes; i -= 1) tablero.undo();
  for (const san of jugadas.slice(comunes, -1)) tablero.move(san);
  const clave = claveDe(tablero.fen());
  const { lan, after } = tablero.move(jugadas.at(-1));
  previas = jugadas;
  libro[clave] ??= { m: {} };
  const suma = (libro[clave].m[lan] ??= new Array(BANDAS * 2).fill(0));
  for (const [i, cuenta] of cuentas.entries()) suma[i] += cuenta;
  fens.set(claveDe(after), after);
}

const nombres = {};
for (const letra of 'abcde') {
  for (const [, nombre, pgn] of (await renglones(`nombres/${letra}.tsv`)).slice(1)) {
    const linea = new Chess();
    linea.loadPgn(pgn);
    nombres[claveDe(linea.fen())] = nombre;
  }
}

const motor = new GrupoDeMotores(8);
let hechas = 0;
await Promise.all([...fens].map(async ([clave, fen]) => {
  const [linea] = await motor.analizar(fen, { nodos: NODOS, lineas: 1 }).catch(() => motor.analizar(fen, { nodos: NODOS / 2, lineas: 1 }));
  libro[clave] ??= {};
  const lado = fen.split(' ')[1] === 'w' ? 1 : -1;
  if (linea) Object.assign(libro[clave], { v: lado * (linea.mate === null ? linea.cp : Math.sign(linea.mate) * (10_000 - Math.abs(linea.mate))), p: linea.pv.slice(0, 6).join(' ') });
  hechas += 1;
  if (hechas % 5000 === 0) console.log(`${hechas} de ${fens.size}`);
}));
motor.cerrar();

const bandas = (await renglones('bandas.tsv')).map(([, partidas]) => Number(partidas));
await writeFile(new URL('../recursos/libro.json.gz', import.meta.url), gzipSync(JSON.stringify({ bandas, nombres, libro }), { level: 9 }));
console.log({ posiciones: fens.size, nombres: Object.keys(nombres).length, bandas });
