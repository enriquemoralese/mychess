import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { availableParallelism, setPriority } from 'node:os';
import { dirname, join } from 'node:path';

const RAIZ = dirname(createRequire(import.meta.url).resolve('stockfish/package.json'));
const BINARIO = join(RAIZ, 'bin', 'stockfish-19-lite-single.js');
const REPOSO_MS = 60_000;
const LIMITE_MS = 60_000;

export function leerInfo(renglon) {
  const puntaje = renglon.match(/ score (cp|mate) (-?\d+)/);
  if (!puntaje || / (upper|lower)bound/.test(renglon)) return null;
  const orden = Number(renglon.match(/ multipv (\d+)/)?.[1] ?? 1);
  const valor = Number(puntaje[2]);
  return {
    orden,
    linea: {
      cp: puntaje[1] === 'cp' ? valor : null,
      mate: puntaje[1] === 'mate' ? valor : null,
      pv: renglon.split(' pv ')[1]?.trim().split(' ').slice(0, 10) ?? [],
    },
  };
}

class Motor {
  constructor() {
    this.proceso = spawn(process.execPath, [BINARIO], { stdio: ['pipe', 'pipe', 'ignore'] });
    try {
      setPriority(this.proceso.pid, 10);
    } catch {
      this.sinPrioridad = true;
    }
    this.resto = '';
    this.tarea = null;
    this.vivo = true;
    this.proceso.stdout.on('data', (datos) => this.recibir(String(datos)));
    this.proceso.stdin.on('error', () => this.caer());
    this.proceso.on('error', () => this.caer());
    this.proceso.on('exit', () => this.caer());
    this.enviar('uci');
    this.enviar('setoption name Hash value 32');
  }

  enviar(orden) {
    this.proceso.stdin.write(`${orden}\n`);
  }

  caer() {
    this.vivo = false;
    clearTimeout(this.reloj);
    this.tarea?.rechazar(new Error('El motor se detuvo'));
    this.tarea = null;
  }

  cerrar() {
    this.proceso.kill();
  }

  recibir(texto) {
    const renglones = (this.resto + texto).split('\n');
    this.resto = renglones.pop();
    for (const renglon of renglones) {
      if (!this.tarea) continue;
      if (renglon.startsWith('info')) {
        const info = leerInfo(renglon);
        if (info) this.tarea.lineas[info.orden - 1] = info.linea;
      } else if (renglon.startsWith('bestmove')) {
        clearTimeout(this.reloj);
        const { resolver, lineas } = this.tarea;
        this.tarea = null;
        resolver(lineas.filter(Boolean));
      }
    }
  }

  analizar(fen, { nodos, lineas }) {
    return new Promise((resolver, rechazar) => {
      this.tarea = { resolver, rechazar, lineas: [] };
      this.reloj = setTimeout(() => this.cerrar(), LIMITE_MS);
      this.enviar(`setoption name MultiPV value ${lineas}`);
      this.enviar(`position fen ${fen}`);
      this.enviar(`go nodes ${nodos}`);
    });
  }
}

export class GrupoDeMotores {
  constructor(tamano = Math.max(1, Math.min(6, Math.floor(availableParallelism() / 2)))) {
    this.tamano = tamano;
    this.libres = [];
    this.ocupados = new Set();
    this.cola = [];
  }

  analizar(fen, { nodos = 120_000, lineas = 2, urgente = false } = {}) {
    return new Promise((resolver, rechazar) => {
      const pedido = { fen, nodos, lineas, resolver, rechazar };
      if (urgente) this.cola.unshift(pedido);
      else this.cola.push(pedido);
      this.repartir();
    });
  }

  repartir() {
    clearTimeout(this.reposo);
    while (this.cola.length && this.ocupados.size < this.tamano) {
      this.libres = this.libres.filter((motor) => motor.vivo);
      const motor = this.libres.pop() ?? new Motor();
      const pedido = this.cola.shift();
      this.ocupados.add(motor);
      motor
        .analizar(pedido.fen, pedido)
        .then(pedido.resolver, pedido.rechazar)
        .finally(() => {
          this.ocupados.delete(motor);
          if (motor.vivo) this.libres.push(motor);
          this.repartir();
        });
    }
    if (!this.cola.length && !this.ocupados.size) {
      this.reposo = setTimeout(() => this.cerrar(), REPOSO_MS);
      this.reposo.unref();
    }
  }

  cerrar() {
    clearTimeout(this.reposo);
    for (const motor of [...this.libres, ...this.ocupados]) motor.cerrar();
    this.libres = [];
  }
}
