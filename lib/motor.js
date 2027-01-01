import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { availableParallelism, setPriority } from 'node:os';
import { dirname, join } from 'node:path';

const RAIZ = dirname(createRequire(import.meta.url).resolve('stockfish/package.json'));
const LIGERO = { binario: 'stockfish-19-lite-single.js', memoria: 32 };
export const COMPLETO = { binario: 'stockfish-19-single.js', memoria: 64 };
const REPOSO_MS = 60_000;
const LIMITE_MS = 60_000;
const CARRIL_RAPIDO = 2;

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
  constructor({ binario, memoria }) {
    this.proceso = spawn(process.execPath, [join(RAIZ, 'bin', binario)], { stdio: ['pipe', 'pipe', 'ignore'] });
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
    this.enviar(`setoption name Hash value ${memoria}`);
  }

  enviar(orden) {
    this.proceso.stdin.write(`${orden}\n`);
  }

  caer() {
    this.vivo = false;
    clearTimeout(this.reloj);
    this.tarea?.rechazar(new Error('The engine stopped'));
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
        if (!info) continue;
        this.tarea.lineas[info.orden - 1] = this.tarea.conHondura ? { ...info.linea, hondura: Number(renglon.match(/ depth (\d+)/)?.[1] ?? 0) } : info.linea;
      } else if (renglon.startsWith('bestmove')) {
        clearTimeout(this.reloj);
        const { resolver, lineas } = this.tarea;
        this.tarea = null;
        resolver(lineas.filter(Boolean));
      }
    }
  }

  analizar(fen, { nodos, lineas, conHondura }) {
    return new Promise((resolver, rechazar) => {
      this.tarea = { resolver, rechazar, conHondura, lineas: [] };
      this.reloj = setTimeout(() => this.cerrar(), LIMITE_MS);
      this.enviar(`setoption name MultiPV value ${lineas}`);
      this.enviar(`position fen ${fen}`);
      this.enviar(`go nodes ${nodos}`);
    });
  }
}

export class GrupoDeMotores {
  constructor(tamano = Math.max(1, Math.min(6, Math.floor(availableParallelism() / 2))), tipo = LIGERO) {
    this.tamano = tamano;
    this.tipo = tipo;
    this.libres = [];
    this.ocupados = new Set();
    this.cola = [];
    this.frente = new Set();
  }

  analizar(fen, { nodos = 120_000, lineas = 2, urgente = false, conHondura = false } = {}) {
    return new Promise((resolver, rechazar) => {
      const pedido = { fen, nodos, lineas, conHondura, resolver, rechazar };
      if (urgente) this.cola.unshift(pedido);
      else this.cola.push(pedido);
      this.repartir();
    });
  }

  adelantar(posiciones) {
    this.frente = new Set(posiciones);
    this.repartir();
  }

  siguiente() {
    const i = this.cola.findIndex(({ fen }) => this.frente.has(fen));
    const cupo = this.tamano + (i < 0 ? 0 : CARRIL_RAPIDO);
    return this.ocupados.size < cupo ? this.cola.splice(Math.max(0, i), 1)[0] : undefined;
  }

  repartir() {
    clearTimeout(this.reposo);
    for (let pedido = this.siguiente(); pedido; pedido = this.siguiente()) {
      this.libres = this.libres.filter((motor) => motor.vivo);
      const motor = this.libres.pop() ?? new Motor(this.tipo);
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
    for (const { rechazar } of this.cola.splice(0)) rechazar(new Error('The engine stopped'));
    for (const motor of [...this.libres, ...this.ocupados]) motor.cerrar();
    this.libres = [];
  }
}
