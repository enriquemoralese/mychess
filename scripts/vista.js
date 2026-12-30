import { existsSync, symlinkSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (!existsSync('node_modules')) symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), 'node_modules');

const cargar = (archivo) => import(pathToFileURL(join(process.cwd(), archivo)));
const { crearServidor } = await cargar('servidor.js');
const { construirAnalisis } = await cargar('lib/analisis.js');

const crudos = JSON.parse(await readFile(new URL('../pruebas/datos/demo.json', import.meta.url), 'utf8'));
const servidor = crearServidor({
  datos: await mkdtemp(join(tmpdir(), 'mychess-vista-')),
  reloj: () => Date.parse('2026-12-29T12:00:00Z'),
  buscar: async () => Response.json({}, { status: 503 }),
});
await Promise.all(crudos.map(({ partida, evaluaciones }) => servidor.almacen.guardarPartida('demo', construirAnalisis(partida, evaluaciones))));
servidor.listen(Number(process.env.PUERTO) || 4322, '127.0.0.1');
