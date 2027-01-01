import { descargarFoto } from './chesscom.js';
import { ErrorSitio } from './descarga.js';
import { descargarEstadisticas, descargarPerfil } from './sitios.js';

const VIGENCIA_MS = 30 * 60_000;
const DIA_MS = 86_400_000;
const enMilisegundos = (segundos) => (segundos ? segundos * 1000 : null);

export function resumirCuenta(perfil, estadisticas) {
  const alta = enMilisegundos(perfil.joined);
  const { highest } = estadisticas.tactics ?? {};
  const logrado = highest && (!alta || Math.abs(enMilisegundos(highest.date) - alta) >= DIA_MS);
  return {
    nombre: perfil.username,
    titulo: perfil.title ?? null,
    liga: perfil.league ?? null,
    desde: alta,
    mejorAcertijos: logrado ? highest.rating : null,
  };
}

export class Cuentas {
  constructor({ almacen, buscar = fetch, reloj = Date.now }) {
    this.almacen = almacen;
    this.buscar = buscar;
    this.reloj = reloj;
    this.enCurso = new Map();
  }

  ruta(usuario) {
    return this.almacen.ruta(usuario, 'cuenta.json');
  }

  async consultar(usuario, previa) {
    const perfil = await descargarPerfil(usuario, this.buscar);
    const cuenta = resumirCuenta(perfil, await descargarEstadisticas(usuario, this.buscar));
    const avatar = perfil.avatar ?? null;
    const repetida = previa?.avatar === avatar ? previa.foto : null;
    return { cuenta, avatar, foto: repetida ?? (avatar ? await descargarFoto(avatar, this.buscar)?.catch(() => null) : null) };
  }

  async guardada(usuario) {
    const guardada = await this.almacen.leer(this.ruta(usuario), null);
    if (guardada && this.reloj() - guardada.bajada < VIGENCIA_MS) return guardada;
    try {
      const nueva = { bajada: this.reloj(), ...(await this.consultar(usuario, guardada)) };
      await this.almacen.escribir(this.ruta(usuario), nueva);
      return nueva;
    } catch (error) {
      if (!guardada && !(error instanceof ErrorSitio)) throw error;
      return guardada;
    }
  }

  completa(usuario) {
    const clave = usuario.toLowerCase();
    if (!this.enCurso.has(clave)) this.enCurso.set(clave, this.guardada(clave).finally(() => this.enCurso.delete(clave)));
    return this.enCurso.get(clave);
  }

  async ver(usuario) {
    const guardada = await this.completa(usuario);
    return guardada ? { ...guardada.cuenta, foto: Boolean(guardada.foto) } : null;
  }

  async foto(usuario) {
    return (await this.almacen.leer(this.ruta(usuario), null))?.foto ?? null;
  }
}
