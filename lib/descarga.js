const CLIENTE = 'mychess-entrenador/0.1 (personal use)';

export class ErrorSitio extends Error {
  constructor(mensaje, estado = null) {
    super(mensaje);
    this.estado = estado;
  }

  get pasajero() {
    return this.estado === 0 || this.estado === 429;
  }
}

export function abrirSitio({ sitio, base, espera, formato = 'application/json', leer = (respuesta) => respuesta.json() }) {
  let fila = Promise.resolve();

  const enFila = (accion) => {
    const turno = fila.then(accion);
    fila = turno.catch(() => {});
    return turno;
  };

  const traer = (direccion, buscar, opciones = {}) => buscar(direccion, { headers: { 'User-Agent': CLIENTE, Accept: formato }, signal: AbortSignal.timeout(espera), ...opciones });

  async function consultar(ruta, buscar) {
    let respuesta;
    try {
      respuesta = await traer(`${base}/${ruta}`, buscar);
    } catch {
      throw new ErrorSitio(`Can't reach ${sitio}. Check your connection and try again.`, 0);
    }
    if (respuesta.status === 404) throw new ErrorSitio(`${sitio} couldn't find that username.`, 404);
    if (respuesta.status === 429) throw new ErrorSitio(`${sitio} asked us to slow down. Wait a minute.`, 429);
    if (!respuesta.ok) throw new ErrorSitio(`${sitio} answered with error ${respuesta.status}. Try again.`, respuesta.status);
    try {
      return await leer(respuesta);
    } catch {
      throw new ErrorSitio(`I couldn't read what ${sitio} sent. Try again.`, respuesta.status);
    }
  }

  return { enFila, traer, pedir: (ruta, buscar) => enFila(() => consultar(ruta, buscar)) };
}
