import { INTERVALOS } from './repaso.js';

const DIA = 86_400_000;
const DESCANSO_CADA = 7;
export const METAS = [1, 3, 5];
const META = 3;

const dosCifras = (numero) => String(numero).padStart(2, '0');
const enUtc = (clave) => Date.parse(`${clave}T00:00:00Z`);
const mover = (clave, dias) => new Date(enUtc(clave) + dias * DIA).toISOString().slice(0, 10);
const distancia = (antes, despues) => Math.round((enUtc(despues) - enUtc(antes)) / DIA);
const cumplido = (dia) => Boolean(dia) && dia.hechas.length >= dia.meta;

export function claveDia(ahora) {
  const fecha = new Date(ahora);
  return `${fecha.getFullYear()}-${dosCifras(fecha.getMonth() + 1)}-${dosCifras(fecha.getDate())}`;
}

export function sembrar(fichas) {
  const porDia = Map.groupBy(Object.entries(fichas), ([, { caja, proxima }]) => claveDia(caja ? proxima - INTERVALOS[caja - 1] * DIA : proxima));
  const dias = [...porDia].map(([clave, lista]) => [clave, { meta: Math.min(META, lista.length), hechas: lista.map(([id]) => id) }]);
  return { meta: META, dias: Object.fromEntries(dias) };
}

const deHoy = (estado, hoy) => estado.dias[hoy] ?? { meta: estado.meta, hechas: [] };

export function anotar(estado, id, ahora) {
  const hoy = claveDia(ahora);
  const dia = deHoy(estado, hoy);
  if (dia.hechas.includes(id)) return estado;
  return { ...estado, dias: { ...estado.dias, [hoy]: { ...dia, hechas: [...dia.hechas, id] } } };
}

export function elegirMeta(estado, meta, ahora) {
  const hoy = claveDia(ahora);
  const dia = estado.dias[hoy];
  const dias = dia && !cumplido(dia) ? { ...estado.dias, [hoy]: { ...dia, meta } } : estado.dias;
  return { ...estado, meta, dias };
}

function contarRacha(dias, hoy) {
  const descansos = [];
  let racha = 0;
  let falta = null;
  for (let clave = cumplido(dias[hoy]) ? hoy : mover(hoy, -1); ; clave = mover(clave, -1)) {
    if (cumplido(dias[clave])) {
      if (falta) descansos.push(falta);
      falta = null;
      racha += 1;
    } else if (falta || (descansos.length && distancia(clave, descansos.at(-1)) < DESCANSO_CADA)) return { racha, descansos };
    else falta = clave;
  }
}

export function resumirDias(estado, ahora) {
  const hoy = claveDia(ahora);
  const { meta, hechas } = deHoy(estado, hoy);
  const { racha, descansos } = contarRacha(estado.dias, hoy);
  const listo = cumplido(estado.dias[hoy]);
  return {
    ritmo: estado.meta,
    meta,
    hechas: hechas.length,
    listo,
    racha,
    enRiesgo: !listo && racha > 0 && descansos.length > 0 && distancia(descansos[0], hoy) < DESCANSO_CADA,
    semana: Array.from({ length: 7 }, (_, i) => {
      const clave = mover(hoy, i - 6);
      return { clave, estado: cumplido(estado.dias[clave]) ? 'cumplido' : descansos.includes(clave) ? 'descanso' : 'libre' };
    }),
  };
}

export const hechasHoy = (estado, ahora) => deHoy(estado, claveDia(ahora)).hechas;
