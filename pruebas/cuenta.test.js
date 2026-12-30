import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Almacen } from '../lib/almacen.js';
import { Cuentas, resumirCuenta } from '../lib/cuenta.js';
import { fraseMejor, lineaCuenta } from '../publico/js/cuenta.js';
import { crearServidor } from '../servidor.js';
import { chesscomDePrueba } from './apoyo/chesscom.js';

const ALTA = 1_430_970_011;
const carpeta = () => mkdtemp(join(tmpdir(), 'mychess-cuenta-'));
const resumen = (tactics) => resumirCuenta({ username: 'ana', joined: ALTA }, { tactics }).mejorAcertijos;

test('el rating de acertijos fechado el día del alta es de relleno y no se presume', () => {
  assert.equal(resumen({ highest: { rating: 1748, date: ALTA } }), null);
  assert.equal(resumen({ highest: { rating: 1495, date: ALTA + 90 * 86_400 } }), 1495);
  assert.equal(resumen(undefined), null);
});

test('la frase del mejor rating nunca promete ni presume algo falso', () => {
  const mejor = (rating, tope = rating) => ({ rating, tope });
  assert.deepEqual(fraseMejor(mejor(625, 703), 'rápida', 416), { logro: false, texto: 'Your best rapid rating is 625. You can get back there.' });
  assert.deepEqual(fraseMejor(mejor(598), 'bala', 598), { logro: true, texto: '598 is your best bullet rating yet. Great work.' });
  assert.equal(fraseMejor(mejor(625, 703), 'rápida', 650), null);
  assert.equal(fraseMejor(mejor(703), 'rápida', 710).texto, '710 is your best rapid rating yet. Great work.');
  assert.equal(fraseMejor(undefined, 'diaria', 400), null);
  assert.equal(fraseMejor(mejor(703), 'rápida', null), null);
});

test('la línea de la cuenta solo dice lo que Chess.com contó', () => {
  const desde = Date.parse('2020-06-23T12:00:00Z');
  assert.equal(lineaCuenta({ titulo: null, liga: 'Champion', desde }), 'Champion league, on Chess.com since June 2020');
  assert.equal(lineaCuenta({ titulo: 'GM', liga: null, desde }), 'GM, on Chess.com since June 2020');
  assert.equal(lineaCuenta({ titulo: null, liga: 'Wood', desde: null }), 'Wood league, on Chess.com');
  assert.equal(lineaCuenta({ titulo: null, liga: null, desde: null }), '');
});

test('la cuenta se guarda, reusa la foto y sobrevive sin conexión', async () => {
  const falso = chesscomDePrueba();
  const fotos = [];
  let caido = false;
  let ahora = 0;
  const cuentas = new Cuentas({
    almacen: new Almacen(await carpeta()),
    reloj: () => ahora,
    buscar: async (direccion, opciones) => {
      if (caido) throw new Error('sin red');
      if (direccion.startsWith('https://images.')) fotos.push(direccion);
      return falso.buscar(direccion, opciones);
    },
  });
  assert.equal((await cuentas.ver('Ana')).foto, true);
  await cuentas.ver('ana');
  assert.equal(falso.pedidas.length, 2);
  ahora = 3_600_000;
  await cuentas.ver('ana');
  assert.equal(falso.pedidas.length, 4);
  assert.equal(fotos.length, 1);
  caido = true;
  ahora = 7_200_000;
  assert.equal((await cuentas.ver('ana')).liga, 'Champion');
  assert.equal(await cuentas.ver('nadie'), null);
});

test('una respuesta rota o una foto cortada no tiran la cuenta', async () => {
  const falso = chesscomDePrueba();
  let roto = '';
  let ahora = 0;
  const cuentas = new Cuentas({
    almacen: new Almacen(await carpeta()),
    reloj: () => ahora,
    buscar: async (direccion, opciones) => {
      const esFoto = direccion.startsWith('https://images.');
      if (roto === 'pagina' && !esFoto) return new Response('<html>');
      if (roto === 'foto' && esFoto) return { ok: true, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => { throw new TypeError('terminated'); } };
      return falso.buscar(direccion, opciones);
    },
  });
  roto = 'foto';
  assert.deepEqual(await cuentas.ver('beto').then(({ liga, foto }) => ({ liga, foto })), { liga: 'Champion', foto: false });
  roto = 'pagina';
  ahora = 3_600_000;
  assert.equal((await cuentas.ver('beto')).liga, 'Champion');
});

test('la foto se sirve desde casa y sin foto responde 404', async (t) => {
  const servidor = crearServidor({ datos: await carpeta(), motor: { cerrar() {} }, buscar: chesscomDePrueba().buscar });
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo));
  t.after(() => servidor.close());
  const base = `http://127.0.0.1:${servidor.address().port}`;
  await servidor.almacen.escribir(servidor.almacen.ruta('ana', 'repaso.json'), {});
  assert.equal((await fetch(`${base}/foto/ana`)).status, 404);
  assert.equal((await (await fetch(`${base}/api/cuenta/ana`)).json()).liga, 'Champion');
  const foto = await fetch(`${base}/foto/ana`);
  assert.equal(foto.headers.get('content-type'), 'image/png');
});
