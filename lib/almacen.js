import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export class Almacen {
  constructor(raiz) {
    this.raiz = raiz;
    this.turnos = new Map();
  }

  ruta(usuario, ...partes) {
    return join(this.raiz, usuario.toLowerCase(), ...partes);
  }

  async leer(ruta, vacio) {
    try {
      return JSON.parse(await readFile(ruta, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return vacio;
      throw error;
    }
  }

  async escribir(ruta, contenido) {
    await mkdir(join(ruta, '..'), { recursive: true });
    const temporal = `${ruta}.${process.pid}.${Math.random().toString(36).slice(2)}`;
    await writeFile(temporal, JSON.stringify(contenido));
    await rename(temporal, ruta);
  }

  async analisis(usuario) {
    const carpeta = this.ruta(usuario, 'partidas');
    const archivos = await readdir(carpeta).catch(() => []);
    return Promise.all(archivos.filter((nombre) => nombre.endsWith('.json')).map((nombre) => this.leer(join(carpeta, nombre))));
  }

  partida(usuario, id) {
    return this.leer(this.ruta(usuario, 'partidas', `${id}.json`), null);
  }

  guardarPartida(usuario, analisis) {
    return this.escribir(this.ruta(usuario, 'partidas', `${analisis.id}.json`), analisis);
  }

  crudo(usuario, id) {
    return this.leer(this.ruta(usuario, 'crudo', `${id}.json`), null);
  }

  guardarCrudo(usuario, id, crudo) {
    return this.escribir(this.ruta(usuario, 'crudo', `${id}.json`), crudo);
  }

  fichas(usuario) {
    return this.leer(this.ruta(usuario, 'repaso.json'), {});
  }

  mision(usuario) {
    return this.leer(this.ruta(usuario, 'mision.json'), null);
  }

  actualizarFichas(usuario, cambiar) {
    return this.actualizar(this.ruta(usuario, 'repaso.json'), {}, cambiar);
  }

  actualizarMision(usuario, cambiar) {
    return this.actualizar(this.ruta(usuario, 'mision.json'), null, cambiar);
  }

  actualizar(ruta, vacio, cambiar) {
    const previo = this.turnos.get(ruta) ?? Promise.resolve();
    const turno = previo.catch(() => {}).then(async () => {
      const contenido = cambiar(await this.leer(ruta, vacio));
      await this.escribir(ruta, contenido);
      return contenido;
    });
    this.turnos.set(ruta, turno);
    return turno;
  }

  async usuarios() {
    const entradas = await readdir(this.raiz, { withFileTypes: true }).catch(() => []);
    return entradas.filter((entrada) => entrada.isDirectory()).map(({ name }) => name);
  }
}
