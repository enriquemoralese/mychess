import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';

const MAXIMO = 5;
const ANTERIORES = { 'bots.js': 8, 'ejercicio.js': 6, 'aperturas.js': 6, 'partida.js': 7 };
const ABRE = "h('div', { class: 'maestro' },";
const TRAINING = "h('div', { class: 'hoy-texto' },";

function bloques(codigo, abre = ABRE) {
  let hondo = 0;
  let cuenta = 1;
  let comilla = null;
  for (let i = codigo.indexOf(abre) + abre.length; i < codigo.length; i += 1) {
    const letra = codigo[i];
    if (comilla) {
      if (letra === '\\') i += 1;
      else if (letra === comilla) comilla = null;
    } else if ('\'"`'.includes(letra)) comilla = letra;
    else if ('([{'.includes(letra)) hondo += 1;
    else if (')]}'.includes(letra)) {
      if (hondo === 0) return cuenta;
      hondo -= 1;
    } else if (letra === ',' && hondo === 0) cuenta += 1;
  }
  throw new Error('La columna no cierra');
}

test('la columna junto al tablero no se llena: cinco bloques como máximo', async () => {
  const carpeta = new URL('../publico/js/', import.meta.url);
  let vistas = 0;
  for (const nombre of (await readdir(carpeta)).filter((archivo) => archivo.endsWith('.js'))) {
    const codigo = await readFile(new URL(nombre, carpeta), 'utf8');
    if (!codigo.includes(ABRE)) continue;
    vistas += 1;
    const tope = ANTERIORES[nombre] ?? MAXIMO;
    const hay = bloques(codigo);
    assert.ok(hay <= tope, `${nombre} pone ${hay} bloques junto al tablero y el tope es ${tope}. Deja título, peón y botones; lo demás sale al terminar o se quita, como en acertijos.js`);
  }
  assert.ok(vistas >= 4);
});

test('Training muestra cinco bloques: avance, misión, peón, los tres pasos y el botón', async () => {
  const codigo = await readFile(new URL('../publico/js/hoy.js', import.meta.url), 'utf8');
  assert.equal(bloques(codigo, TRAINING), MAXIMO);
  assert.match(codigo, /^ {4}tareas\(mision\),$/m);
});
