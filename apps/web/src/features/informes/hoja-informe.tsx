import type { ReactNode } from 'react';
import { FileDown, FileSpreadsheet, LoaderCircle, RefreshCw } from 'lucide-react';
import logoUrl from '@/assets/logo-santacruz.png';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Celda de título (gris, negrilla) y celda normal de las hojas de informe: mismo trazo que los PDF. */
export const HOJA_CAB = 'border border-gray-800 bg-gray-100 px-1.5 py-1 text-center font-bold';
export const HOJA_CEL = 'border border-gray-800 px-1.5 py-1';

function ahora() {
  return new Date().toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Hoja de informe en pantalla con el mismo diseño de los PDF: encabezado de la empresa con logo,
 * barra de título, contenido (tablas con HOJA_CAB / HOJA_CEL) y pie Elaboró / Operario.
 */
export function HojaInforme({
  titulo,
  operario,
  children,
  className,
}: {
  titulo: ReactNode;
  operario: string;
  children: ReactNode;
  /** Ancho mínimo de la hoja (p. ej. min-w-[60rem]); en pantallas angostas se desplaza de lado. */
  className?: string;
}) {
  return (
    <div className="scrollbar-app overflow-x-auto">
      <div className={cn('mx-auto min-w-[48rem] space-y-4 bg-white p-4 text-[13px] text-gray-900 shadow-sm ring-1 ring-border', className)}>
        <div>
          <div className="relative flex min-h-[5.5rem] flex-col items-center justify-center border border-gray-800 py-2 text-center font-bold leading-snug">
            <img src={logoUrl} alt="Agropecuaria Santa Cruz" className="absolute top-1/2 left-4 h-16 -translate-y-1/2 object-contain" />
            <p className="text-base">AGROPECUARIA SANTA CRUZ LTDA</p>
            <p>NIT. 830.505.537-2</p>
            <p>KM 3 VÍA ORIENTAL TEL. 3766701</p>
            <p>MALAMBO - ATLÁNTICO</p>
          </div>
          <div className="border border-t-0 border-gray-800 px-2 py-1.5 text-center text-lg font-bold uppercase">{titulo}</div>
        </div>
        {children}
        <div className="flex flex-wrap justify-between gap-2 pt-2 text-xs font-bold">
          <span>Elaboró: © Grupo Santacruz, 2026</span>
          <span>
            Operario: {operario.toUpperCase()} | {ahora()}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Bloque de totales como en el PDF: fila de título, fila de etiquetas grises y fila de valores. */
export function TotalesHoja({ titulo = 'TOTALES', datos }: { titulo?: string; datos: [string, ReactNode][] }) {
  return (
    <table className="w-full table-fixed border-collapse text-center">
      <tbody>
        <tr>
          <td colSpan={datos.length} className={HOJA_CAB}>{titulo}</td>
        </tr>
        <tr>
          {datos.map(([k]) => (
            <td key={k} className={cn(HOJA_CAB, 'text-xs')}>{k}</td>
          ))}
        </tr>
        <tr className="font-semibold tabular-nums">
          {datos.map(([k, v]) => (
            <td key={k} className={HOJA_CEL}>{v}</td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/** Estado de carga / error del detalle dentro del modal. */
export function EstadoHoja({ cargando, error }: { cargando: boolean; error?: boolean }) {
  return cargando ? (
    <div className="flex min-h-60 items-center justify-center">
      <LoaderCircle className="size-6 animate-spin text-muted-foreground" />
    </div>
  ) : (
    <p role="alert" className={cn('py-10 text-center text-sm', error ? 'text-destructive' : 'text-muted-foreground')}>
      {error ? 'No se pudo cargar el informe.' : 'Sin información.'}
    </p>
  );
}

/** Botones de la barra del modal: Actualizar (opcional), extras, Excel y PDF. */
export function AccionesInforme({
  exportando,
  disabled,
  onExportar,
  actualizar,
  children,
}: {
  /** Exportación en curso; puede ser un tipo extra del informe (p. ej. 'cliente'). */
  exportando: string | null;
  disabled?: boolean;
  onExportar: (tipo: 'pdf' | 'excel') => void;
  actualizar?: { cargando: boolean; onClick: () => void };
  children?: ReactNode;
}) {
  return (
    <>
      {actualizar && (
        <Button variant="outline" className="h-9" onClick={actualizar.onClick} disabled={actualizar.cargando} title="Actualizar">
          <RefreshCw className={cn('size-4', actualizar.cargando && 'animate-spin')} />
          <span className="hidden sm:inline">Actualizar</span>
        </Button>
      )}
      {children}
      <Button variant="outline" className="h-9" onClick={() => onExportar('excel')} disabled={disabled || exportando !== null} title="Exportar a Excel">
        <FileSpreadsheet className="size-4 text-emerald-700" />
        {exportando === 'excel' ? 'Generando…' : 'Excel'}
      </Button>
      <Button variant="outline" className="h-9" onClick={() => onExportar('pdf')} disabled={disabled || exportando !== null} title="Exportar a PDF">
        <FileDown className="size-4 text-red-700" />
        {exportando === 'pdf' ? 'Generando…' : 'PDF'}
      </Button>
    </>
  );
}
