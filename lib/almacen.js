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

  revision(usuario, id) {
    return this.leer(this.ruta(usuario, 'revisiones', `${id}.json`), null);
  }

  guardarRevision(usuario, id, revision) {
    return this.escribir(this.ruta(usuario, 'revisiones', `${id}.json`), revision);
  }

  async revisadas(usuario) {
    const archivos = await readdir(this.ruta(usuario, 'revisiones')).catch(() => []);
    return new Set(archivos.filter((nombre) => nombre.endsWith('.json')).map((nombre) => nombre.slice(0, -5)));
  }

  partidaDeBot(usuario, id) {
    return this.leer(this.ruta(usuario, 'contra-bots', `${id}.json`), null);
  }

  guardarPartidaDeBot(usuario, partida) {
    return this.escribir(this.ruta(usuario, 'contra-bots', `${partida.id}.json`), partida);
  }

  async partidasDeBots(usuario) {
    const carpeta = this.ruta(usuario, 'contra-bots');
    const archivos = await readdir(carpeta).catch(() => []);
    return Promise.all(archivos.filter((nombre) => nombre.endsWith('.json')).map((nombre) => this.leer(join(carpeta, nombre))));
  }

  fichas(usuario) {
    return this.leer(this.ruta(usuario, 'repaso.json'), {});
  }

  mision(usuario) {
    return this.leer(this.ruta(usuario, 'mision.json'), null);
  }

  dias(usuario) {
    return this.leer(this.ruta(usuario, 'dias.json'), null);
  }

  actualizarDias(usuario, cambiar) {
    return this.actualizar(this.ruta(usuario, 'dias.json'), null, cambiar);
  }

  actualizarFichas(usuario, cambiar) {
    return this.actualizar(this.ruta(usuario, 'repaso.json'), {}, cambiar);
  }

  actualizarMision(usuario, cambiar) {
    return this.actualizar(this.ruta(usuario, 'mision.json'), null, cambiar);
  }

  aperturas(usuario) {
    return this.leer(this.ruta(usuario, 'aperturas.json'), null);
  }

  actualizarAperturas(usuario, cambiar) {
    return this.actualizar(this.ruta(usuario, 'aperturas.json'), null, cambiar);
  }

  bots(usuario) {
    return this.leer(this.ruta(usuario, 'bots.json'), null);
  }

  actualizarBots(usuario, cambiar) {
    return this.actualizar(this.ruta(usuario, 'bots.json'), null, cambiar);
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
