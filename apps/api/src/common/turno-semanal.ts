import type { Prisma } from '@prisma/client';

const DIA_MS = 86_400_000;

/**
 * Semana ISO (lunes a domingo) de una fecha de calendario (medianoche UTC).
 * `anio` es el año ISO de la semana: los últimos días de diciembre pueden
 * caer en la semana 1 del año siguiente.
 */
export function semanaIso(d: Date) {
  const dia = (d.getUTCDay() + 6) % 7; // 0 = lunes
  const lunes = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - dia * DIA_MS);
  const jueves = new Date(lunes.getTime() + 3 * DIA_MS);
  const anio = jueves.getUTCFullYear();
  const semana = Math.floor((jueves.getTime() - Date.UTC(anio, 0, 1)) / DIA_MS / 7) + 1;
  return { anio, semana, lunes, domingo: new Date(lunes.getTime() + 6 * DIA_MS) };
}

export const claveSemana = (d: Date) => semanaIso(d).lunes.toISOString().slice(0, 10);

/** Marca del animal: año (2 dígitos) + semana ISO (2) + turno semanal (4), ej. 26490046. */
export function codigoAnimal(date: Date, turno: number) {
  const { anio, semana } = semanaIso(date);
  return `${String(anio % 100).padStart(2, '0')}${String(semana).padStart(2, '0')}${String(turno).padStart(4, '0')}`;
}

type Db = Pick<Prisma.TransactionClient, 'ordenBeneficio'>;

/**
 * Base del turno semanal: para cada orden de beneficio devuelve cuántos
 * animales acumulan las órdenes previas de la misma semana (lunes a domingo),
 * ordenadas por fecha y referencia. Turno = base + secuencia del animal; la
 * serie vuelve a 1 cada lunes.
 */
export async function consecutivoBasesSemana(db: Db, plantId: string, dates: Date[]) {
  const base = new Map<string, number>();
  if (!dates.length) return base;
  const semanas = dates.map((d) => semanaIso(d));
  const desde = new Date(Math.min(...semanas.map((s) => s.lunes.getTime())));
  const hasta = new Date(Math.max(...semanas.map((s) => s.domingo.getTime())));
  const all = await db.ordenBeneficio.findMany({
    where: { plantId, deletedAt: null, date: { gte: desde, lte: hasta } },
    orderBy: [{ date: 'asc' }, { reference: 'asc' }],
    select: { id: true, date: true, animalCount: true },
  });
  const acumulado = new Map<string, number>();
  for (const o of all) {
    const k = claveSemana(o.date);
    const acc = acumulado.get(k) ?? 0;
    base.set(o.id, acc);
    acumulado.set(k, acc + o.animalCount);
  }
  return base;
}
