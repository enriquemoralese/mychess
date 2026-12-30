import { api, pausa } from './dom.js';

const CONSULTA_MS = 1200;
const REINTENTOS = 3;

export async function seguirHistoria(ruta, nodo, pintar) {
  let marca = '';
  let fallos = 0;
  for (;;) {
    const datos = await api(ruta).catch(() => null);
    if (marca && !nodo.isConnected) return true;
    if (!datos) {
      fallos += 1;
      if (fallos === REINTENTOS) return false;
    } else {
      fallos = 0;
      const nueva = JSON.stringify(datos);
      if (nueva !== marca) pintar(datos);
      marca = nueva;
      if (!datos.avance.activo && !datos.pendientes) return true;
    }
    await pausa(CONSULTA_MS);
  }
}
