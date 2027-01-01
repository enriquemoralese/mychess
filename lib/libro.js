import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { nivelLichess } from './humano.js';

const LIMITES = [1050, 1300, 1550, 1800];
const RESPALDO = 200;
const CONFIABLE = 300;
const VALOR_MAXIMO = 600;
const PENDIENTE = 0.0022;
const SUFICIENTES = 250;
const VECINAS = 2;

export const claveDe = (fen) => fen.split(' ', 3).join(' ');
export const bandaDe = (rating) => LIMITES.filter((limite) => nivelLichess(rating) >= limite).length;

const logistica = (x) => 1 / (1 + Math.exp(-x));
const logit = (p) => Math.log(p / (1 - p));
const acotar = (cp) => Math.max(-VALOR_MAXIMO, Math.min(VALOR_MAXIMO, cp));

export class Libro {
  constructor({ bandas, nombres, libro }) {
    this.bandas = bandas;
    this.nombres = nombres;
    this.posiciones = libro;
    this.bases = bandas.map((_, banda) => this.calibrar(banda));
  }

  get partidas() {
    return this.bandas.reduce((total, cuenta) => total + cuenta, 0);
  }

  jugadas(fen, banda) {
    const lista = Object.entries(this.posiciones[claveDe(fen)]?.m ?? {});
    let hasta = banda;
    let total = 0;
    for (let i = banda; i < this.bandas.length && total < SUFICIENTES && i <= banda + VECINAS; i += 1) {
      hasta = i;
      total += lista.reduce((cuenta, [, cuentas]) => cuenta + cuentas[i * 2], 0);
    }
    const sumar = (cuentas, lugar) => {
      let cuenta = 0;
      for (let i = banda; i <= hasta; i += 1) cuenta += cuentas[i * 2 + lugar];
      return cuenta;
    };
    return lista
      .map(([uci, cuentas]) => ({ uci, partidas: sumar(cuentas, 0), puntos: sumar(cuentas, 1) / 2 }))
      .filter(({ partidas }) => partidas > 0)
      .toSorted((a, b) => b.partidas - a.partidas);
  }

  nombre(fen) {
    return this.nombres[claveDe(fen)] ?? null;
  }

  valor(fen) {
    return this.posiciones[claveDe(fen)]?.v ?? null;
  }

  linea(fen) {
    return this.posiciones[claveDe(fen)]?.p?.split(' ').filter(Boolean) ?? [];
  }

  calibrar(banda) {
    let peso = 0;
    let base = 0;
    for (const { m = {}, v } of Object.values(this.posiciones)) {
      if (v === undefined || Math.abs(v) > VALOR_MAXIMO) continue;
      let partidas = 0;
      let puntos = 0;
      for (const cuentas of Object.values(m)) {
        partidas += cuentas[banda * 2];
        puntos += cuentas[banda * 2 + 1] / 2;
      }
      if (partidas < CONFIABLE || puntos <= 0 || puntos >= partidas) continue;
      const w = Math.min(partidas, 5000);
      peso += w;
      base += w * (logit(puntos / partidas) - PENDIENTE * v);
    }
    return peso ? base / peso : 0;
  }

  esperado(cp, banda) {
    return logistica(this.bases[banda] + PENDIENTE * acotar(cp));
  }

  puntaje(partidas, puntos, cp, banda) {
    const previo = this.esperado(cp ?? 0, banda);
    return (puntos + RESPALDO * previo) / (partidas + RESPALDO);
  }
}

let abierto = null;
export function abrirLibro() {
  abierto ??= new Libro(JSON.parse(gunzipSync(readFileSync(new URL('../recursos/libro.json.gz', import.meta.url))).toString('utf8')));
  return abierto;
}
