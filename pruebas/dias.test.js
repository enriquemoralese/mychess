import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { anotar, claveDia, elegirMeta, resumirDias, sembrar } from '../lib/dias.js';
import { fraseDia, fraseRacha, hito } from '../publico/js/frases.js';
import { crearServidor } from '../servidor.js';

const DIA = 86_400_000;
const HOY = new Date(2026, 11, 31, 12).getTime();
const VACIO = { meta: 1, dias: {} };
const con = (...hace) => hace.reduce((estado, dias) => anotar(estado, `x${dias}`, HOY - dias * DIA), VACIO);
const racha = (...hace) => resumirDias(con(...hace), HOY).racha;

test('la racha cuenta días cumplidos y no castiga antes de que acabe el día', () => {
  assert.equal(racha(), 0);
  assert.equal(racha(0), 1);
  assert.equal(racha(1, 2), 2);
  assert.equal(racha(0, 1, 2), 3);
});

test('perdona un día por semana y nunca dos seguidos', () => {
  assert.equal(racha(0, 2, 3), 3);
  assert.equal(racha(0, 3, 4), 1);
  assert.equal(racha(0, 2, 4, 5), 2);
  assert.equal(racha(0, 2, 3, 4, 5, 6, 7, 9), 8);
  assert.equal(resumirDias(con(0, 2), HOY).semana[5].estado, 'descanso');
});

test('solo avisa de perder la racha cuando de verdad se perdería', () => {
  assert.equal(resumirDias(con(1, 2), HOY).enRiesgo, false);
  assert.equal(resumirDias(con(2, 3), HOY).enRiesgo, true);
  assert.equal(resumirDias(con(1, 3), HOY).enRiesgo, true);
  assert.equal(resumirDias(con(0, 2), HOY).enRiesgo, false);
  for (const hace of [[1, 2], [2, 3], [1, 3], [1, 2, 3, 4, 5, 6, 7, 9], [1, 2, 3, 4, 5, 6, 8]]) {
    const estado = con(...hace);
    const manana = resumirDias(anotar(estado, 'y', HOY + DIA), HOY + DIA).racha;
    assert.equal(resumirDias(estado, HOY).enRiesgo, manana <= resumirDias(estado, HOY).racha, String(hace));
  }
});

test('repetir la misma posición no cuenta dos veces y la meta cumplida no se deshace', () => {
  const uno = anotar({ meta: 3, dias: {} }, 'a', HOY);
  assert.equal(anotar(uno, 'a', HOY), uno);
  const facil = elegirMeta(uno, 1, HOY);
  assert.ok(resumirDias(facil, HOY).listo);
  const dificil = resumirDias(elegirMeta(facil, 5, HOY), HOY);
  assert.deepEqual([dificil.listo, dificil.ritmo, dificil.meta], [true, 5, 1]);
});

test('los ejercicios ya resueltos cuentan en el día en que se hicieron', () => {
  const { dias } = sembrar({ a: { caja: 1, proxima: HOY }, b: { caja: 0, proxima: HOY - DIA }, c: { caja: 2, proxima: HOY } });
  assert.deepEqual(dias, { [claveDia(HOY - DIA)]: { meta: 2, hechas: ['a', 'b'] }, [claveDia(HOY - 3 * DIA)]: { meta: 1, hechas: ['c'] } });
});

test('las frases del día son cortas y las metas quedan cerca', () => {
  const base = { meta: 3, hechas: 0, listo: false, enRiesgo: false };
  assert.equal(fraseDia(base), 'Solve 3 positions today.');
  assert.equal(fraseDia({ ...base, hechas: 2 }), '1 position to go.');
  assert.equal(fraseDia({ ...base, hechas: 2, enRiesgo: true }), '1 position left to keep your streak.');
  assert.equal(fraseDia({ ...base, hechas: 3, listo: true }), 'Done for today. Anything else is extra.');
  assert.deepEqual([fraseRacha({ racha: 0 }), fraseRacha({ racha: 1 })], ['Your streak starts today', '1 day in a row']);
  assert.deepEqual([hito(2, 127), hito(5, 127), hito(110, 127), hito(0, 3)], [5, 10, 127, 3]);
});

test('la API valida la meta y el acertijo, y cuenta cada uno una sola vez', async (t) => {
  const servidor = crearServidor({ datos: await mkdtemp(join(tmpdir(), 'mychess-dias-')), motor: { cerrar() {} }, reloj: () => HOY });
  await servidor.almacen.escribir(servidor.almacen.ruta('ana', 'repaso.json'), {});
  await new Promise((resolver) => { servidor.listen(0, '127.0.0.1', resolver); });
  t.after(() => servidor.close());
  const pedir = async (cuerpo, usuario = 'ana') => {
    const respuesta = await fetch(`http://127.0.0.1:${servidor.address().port}/api/dia/${usuario}`, cuerpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    return { estado: respuesta.status, datos: await respuesta.json() };
  };
  const acertijo = '1b1q1r2/pp3bp1/2p1p1p1/P1Nn2k1/1P6/3R4/2P1B1PP/5RK1 w - - 0 16';
  assert.equal((await pedir(null, 'nadie')).estado, 404);
  for (const malo of [{ meta: 2 }, { meta: '3' }, { meta: null }, { acertijo: 'x' }, {}]) assert.equal((await pedir(malo)).estado, 400);
  assert.equal((await pedir({ acertijo })).datos.hechas, 1);
  assert.equal((await pedir({ acertijo })).datos.hechas, 1);
  assert.ok((await pedir({ meta: 1 })).datos.listo);
  assert.equal((await pedir()).datos.racha, 1);
});

test('la meta diaria va en una sola línea, con la letra dentro del círculo de cada día', async () => {
  const { readFile } = await import('node:fs/promises');
  const estilo = await readFile(new URL('../publico/estilos/dias.css', import.meta.url), 'utf8');
  const codigo = await readFile(new URL('../publico/js/dias.js', import.meta.url), 'utf8');
  for (const nombre of ['dia', 'dia-racha', 'semana']) assert.match(estilo, new RegExp(`^\\.${nombre} \\{[^}]*display: flex`, 'm'));
  assert.match(codigo, /h\('i', \{ 'aria-hidden': 'true' \}, letra\.format\(dia\)\)/);
});

test('en Today la meta diaria queda al pie de la ventana y lo demás se centra en lo que sobra', async () => {
  const { readFile } = await import('node:fs/promises');
  const estilo = await readFile(new URL('../publico/estilos/dias.css', import.meta.url), 'utf8');
  assert.match(estilo, /^\.con-dia \{ display: flex; flex-direction: column; min-height: calc\(100vh - 125px\); \}/m);
  assert.match(estilo, /^\.con-dia \.hoy, \.con-dia \.final \{ flex: 1; align-content: center;/m);
});
