import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Chess } from 'chess.js';
import { construirAnalisis } from '../lib/analisis.js';
import { Aperturas, apodo, ficha, salidaDe } from '../lib/aperturas.js';
import { abrirLibro, bandaDe, claveDe, Libro } from '../lib/libro.js';

const libro = abrirLibro();
const crudos = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
const demo = crudos.map(({ partida, evaluaciones }) => construirAnalisis(partida, evaluaciones));
const RATING = 430;

function partidaDe(texto, color, n) {
  const tablero = new Chess();
  const inicio = tablero.fen();
  const jugadas = texto.split(' ').map((san) => {
    const { lan, after } = tablero.move(san);
    return { uci: lan, san, fen: after, blancas: 50 };
  });
  return { id: `p${n}`, color, inicio, jugadas, fecha: n, resultado: 0, rating: RATING, errores: [] };
}
const vienesas = Array.from({ length: 8 }, (_, n) => partidaDe(n % 2 ? 'e4 e5 Nc3 Nc6 d3 Nf6 Nf3' : 'e4 e5 Nc3 Nf6 d3 Nc6 Nf3', 'w', n));

test('el libro trae posiciones legales, evaluadas y con partidas de todos los niveles', () => {
  assert.equal(libro.bandas.length, 5);
  assert.ok(libro.partidas > 1_000_000);
  const inicio = new Chess();
  assert.ok(libro.valor(inicio.fen()) !== null);
  for (let banda = 0; banda < 5; banda += 1) {
    const [primera] = libro.jugadas(inicio.fen(), banda);
    assert.equal(primera.uci, 'e2e4');
    assert.ok(primera.puntos / primera.partidas > 0.48 && primera.puntos / primera.partidas < 0.56);
  }
  for (const [clave, { m = {} }] of Object.entries(libro.posiciones).filter((_, i) => i % 400 === 0)) {
    const legales = new Set(new Chess(`${clave} - 0 1`).moves({ verbose: true }).map(({ lan }) => lan));
    for (const uci of Object.keys(m)) assert.ok(legales.has(uci) || uci[0] !== uci[2], `${clave} ${uci}`);
  }
});

test('el nivel de Chess.com cae en una franja que crece con el rating', () => {
  const franjas = [300, 430, 700, 1000, 1400, 1800].map(bandaDe);
  assert.deepEqual(franjas, franjas.toSorted((a, b) => a - b));
  assert.equal(bandaDe(430), 0);
  assert.equal(bandaDe(1800), 4);
});

test('una muestra chica no convence: se jala hacia lo que vale la posición', () => {
  const chico = libro.puntaje(10, 10, 0, 0);
  const grande = libro.puntaje(10_000, 6_000, 0, 0);
  assert.ok(chico < 0.56);
  assert.ok(grande > 0.59);
  const vacio = new Libro({ bandas: [1], nombres: {}, libro: {} });
  assert.equal(vacio.puntaje(0, 0, 0, 0), 0.5);
});

test('al que juega e4 y Nc3 le propone algo mejor que su armado, sin cambiarle el arranque', () => {
  const { lados } = new Aperturas(abrirLibro).resumen('ana', RATING, vienesas, null);
  const [blancas] = lados;
  assert.equal(blancas.lado, 'blancas');
  assert.equal(blancas.tuyas, 8);
  assert.equal(blancas.elegida.jugadas[0], 'e4');
  assert.ok(blancas.cambio.nueva.puntaje > blancas.cambio.tuya.puntaje + 5, JSON.stringify(blancas.cambio));
  assert.equal(blancas.cambio.tuya.san, 'd3');
  assert.ok(blancas.elegida.conocidas >= 1);
  assert.ok(blancas.elegida.partidas >= 300);
  assert.deepEqual(lados.map(({ color }) => color), ['w', 'b', 'b']);
});

test('todas las líneas son legales, terminan en jugada propia y no regalan nada', () => {
  for (const [rating, analisis] of [[RATING, vienesas], [900, demo], [1500, []]]) {
    const aperturas = new Aperturas(abrirLibro);
    for (const lado of ['blancas', 'contra-e4', 'contra-d4']) {
      const { lineas, color } = aperturas.leccion('ana', rating, analisis, null, lado);
      assert.ok(lineas.length >= 3, `${rating} ${lado}`);
      assert.equal(new Set(lineas.map(({ id }) => id)).size, lineas.length);
      for (const { pasos, cp } of lineas) {
        const tablero = new Chess();
        for (const { uci, san, fen, mio } of pasos) {
          assert.equal(mio, tablero.turn() === color);
          assert.equal(tablero.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san, san);
          assert.equal(tablero.fen(), fen);
        }
        assert.ok(pasos.at(-1).mio);
        assert.ok(cp >= -120, `${rating} ${lado} ${pasos.map(({ san }) => san).join(' ')} ${cp}`);
      }
    }
  }
});

test('el entrenador de aperturas habla corto y solo llama error a lo que el motor confirma', () => {
  const aperturas = new Aperturas(abrirLibro);
  for (const lado of ['blancas', 'contra-e4', 'contra-d4']) {
    const { lineas, color } = aperturas.leccion('ana', RATING, vienesas, null, lado);
    for (const { pasos } of lineas) {
      for (const [i, { nota, regalo }] of pasos.entries()) {
        assert.ok(nota.split(/\s+/).length <= 14, nota);
        assert.doesNotMatch(nota, /null|undefined/);
        if (!regalo) continue;
        const signo = color === 'w' ? 1 : -1;
        assert.ok(signo * (libro.valor(pasos[i].fen) - libro.valor(pasos[i - 1].fen)) >= 100, nota);
      }
    }
  }
});

test('la apertura elegida se respeta y su guía sigue el camino', () => {
  const aperturas = new Aperturas(abrirLibro);
  const { lados } = aperturas.resumen('ana', RATING, vienesas, null);
  const otra = lados[0].otras[0];
  const estado = { elegidas: { blancas: otra.id }, lineas: {} };
  assert.equal(aperturas.resumen('ana', RATING, vienesas, estado).lados[0].elegida.id, otra.id);
  assert.equal(aperturas.guia('ana', RATING, vienesas, estado, 'blancas', []).san, otra.jugadas[0]);
  assert.equal(aperturas.guia('ana', RATING, vienesas, estado, 'blancas', ['e2e4']), null);
});

test('una línea cuenta como aprendida al jugarla sin ayuda', () => {
  const aperturas = new Aperturas(abrirLibro);
  const { lineas } = aperturas.leccion('ana', RATING, vienesas, null, 'blancas');
  const conAcierto = (aciertos) => aperturas.leccion('ana', RATING, vienesas, { lineas: { [lineas[0].id]: { aciertos, caja: aciertos } } }, 'blancas').avance.sabidas;
  assert.equal(conAcierto(0), 0);
  assert.equal(conAcierto(1), 1);
});

test('nombres cortos, claves estables y salida de la apertura', () => {
  assert.equal(apodo('Vienna Game: Vienna Gambit, Main Line'), 'Vienna Gambit');
  assert.equal(apodo('Italian Game: Two Knights Defense'), 'Italian Game');
  assert.equal(ficha('King\'s Gambit: Schallopp Defense'), 'king-s-gambit-schallopp-defense');
  assert.equal(claveDe('8/8/8/8/8/8/8/8 w - e3 0 1'), '8/8/8/8/8/8/8/8 w -');
  const larga = (blancas) => ({ jugadas: Array.from({ length: 24 }, () => ({ blancas })) });
  assert.equal(salidaDe([larga(20)], 'w'), null);
  assert.deepEqual(salidaDe([20, 20, 50, 70, 80].map(larga), 'w'), { partidas: 5, abajo: 2, arriba: 2 });
});
