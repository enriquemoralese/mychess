import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const ESPANOL = /[áéíóúñ¿¡]|\b(el|la|los|las|que|con|una|tu|tus|del|contra|errores)\b/i;
const CLAVES_GUARDADAS = new Set(['rápida']);

test('ningún texto visible queda en español', async () => {
  const raiz = new URL('../', import.meta.url);
  const archivos = ['servidor.js', 'publico/index.html'];
  for (const carpeta of ['lib/', 'publico/js/']) archivos.push(...(await readdir(new URL(carpeta, raiz))).map((nombre) => carpeta + nombre));
  const restos = [];
  for (const archivo of archivos) {
    const codigo = await readFile(new URL(archivo, raiz), 'utf8');
    for (const [, texto] of codigo.matchAll(/(?:'((?:[^'\\\n]|\\.)*)')/g)) if (texto.includes(' ') || /[A-Zá]/.test(texto)) if (ESPANOL.test(texto) && !CLAVES_GUARDADAS.has(texto)) restos.push(`${archivo}: ${texto}`);
    for (const [plantilla] of codigo.matchAll(/`[^`]*`/g)) if (ESPANOL.test(plantilla.replace(/\$\{[^}]*\}/g, ' ').replace(/\/\w+/g, ' ')) && / /.test(plantilla)) restos.push(`${archivo}: ${plantilla}`);
  }
  assert.deepEqual(restos, []);
});

test('Rook no habla', async () => {
  const carpeta = new URL('../publico/js/', import.meta.url);
  for (const nombre of await readdir(carpeta)) assert.doesNotMatch(await readFile(new URL(nombre, carpeta), 'utf8'), /speechSynthesis|\b(voice|Listen)\b/, nombre);
});
