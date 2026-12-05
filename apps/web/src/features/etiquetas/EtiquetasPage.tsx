import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, ScanBarcode, Search, Trash2 } from 'lucide-react';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SupervisorPinDialog } from '@/components/ui/SupervisorPinDialog';
import { usePermiso } from '@/lib/permisos';
import { cn } from '@/lib/utils';
import { formatOP } from '../registrar/orden-produccion-api';
import { formatOC } from '../registrar/orden-acondicionamiento-api';
import { kg } from '../inventarios/BodegasTab';
import { TrazabilidadEtiquetaDialog } from '../inventarios/TrazabilidadEtiquetaDialog';
import { useBuscarEtiqueta, useEliminarCanastilla } from '../inventarios/api';

/**
 * Desposte → Etiquetas: se escribe o pistolea el código de barras/QR de una etiqueta y, con Enter,
 * se abre su trazabilidad completa (desde ahí se puede eliminar). Si el código es de una
 * canastilla, se listan sus piezas para elegir cuál ver.
 */
export function EtiquetasPage() {
  const [texto, setTexto] = useState('');
  const [codigo, setCodigo] = useState<string | null>(null);
  const [trazaId, setTrazaId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { data, isFetching, error } = useBuscarEtiqueta(codigo);
  const esCanastilla = data?.tipo === 'canastilla' && data.codigo === codigo;
  const eliminarCanastilla = useEliminarCanastilla();
  const [pidiendoPin, setPidiendoPin] = useState(false);
  const { exigir } = usePermiso('/etiquetas');
  const activas = data?.piezas.filter((p) => !p.eliminada) ?? [];

  useEffect(() => {
    if (data && data.tipo !== 'canastilla' && data.piezas.length === 1 && data.codigo === codigo) setTrazaId(data.piezas[0].id);
  }, [data, codigo]);

  const enfocar = () => setTimeout(() => inputRef.current?.focus(), 0);

  const nuevoEscaneo = () => {
    setTrazaId(null);
    setCodigo(null);
    setTexto('');
    enfocar();
  };

  const cerrarTrazabilidad = () => {
    if (esCanastilla) {
      setTrazaId(null);
      enfocar();
    } else nuevoEscaneo();
  };

  const buscar = () => {
    const c = texto.replace(/\s/g, '');
    if (!c) return;
    setTrazaId(null);
    setCodigo(c);
  };

  const mensajeError = error
    ? (isAxiosError(error) ? (error.response?.data?.message as string | undefined) : null) ?? 'No se pudo buscar la etiqueta.'
    : null;

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
        <ScanBarcode className="size-8 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold">Etiquetas</h1>
          <p className="text-sm text-muted-foreground">
            Escribe o pistolea el código de barras / QR de la etiqueta y presiona Enter para ver toda su trazabilidad.
          </p>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            buscar();
          }}
        >
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={inputRef}
              autoFocus
              inputMode="numeric"
              aria-label="Código de la etiqueta"
              className="h-14 pl-12 text-xl font-semibold tracking-wider"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onFocus={(e) => e.target.select()}
              placeholder="Código de barras / QR"
            />
          </div>
          <Button type="submit" className="h-14 px-6 text-base" disabled={!texto.trim() || isFetching}>
            {isFetching ? <LoaderCircle className="size-5 animate-spin" /> : <Search className="size-5" />}
            Buscar
          </Button>
        </form>

        {mensajeError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {mensajeError}
          </p>
        )}

        {esCanastilla ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-semibold">Canastilla {data.canastilla?.numero}</span> ·{' '}
                {data.canastilla?.ocNumber != null ? formatOC(data.canastilla.ocNumber) : formatOP(data.canastilla?.opNumber ?? 0)} ·{' '}
                {data.canastilla?.productoCodigo} - {data.canastilla?.productoNombre}
                <p className="text-xs text-muted-foreground">
                  Elige la pieza que quieres ver ({activas.length} activas de {data.piezas.length}).
                </p>
              </div>
              {activas.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800"
                  onClick={() => exigir('eliminar') && setPidiendoPin(true)}
                >
                  <Trash2 className="size-4" />
                  Eliminar canastilla
                </Button>
              )}
            </div>
            {!data.piezas.length ? (
              <p className="py-6 text-center text-sm text-muted-foreground">La canastilla no tiene piezas.</p>
            ) : (
              <div className="scrollbar-app min-h-0 flex-1 overflow-auto rounded-lg border border-border">
                <table className="w-full whitespace-nowrap text-sm">
                  <thead className="sticky top-0 bg-muted text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Pieza</th>
                      <th className="px-3 py-2">Código</th>
                      <th className="px-3 py-2 text-right">Neto</th>
                      <th className="px-3 py-2">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.piezas.map((p) => (
                      <tr
                        key={p.id}
                        onClick={() => setTrazaId(p.id)}
                        className={cn('cursor-pointer border-t border-border hover:bg-muted/60', p.eliminada && 'text-muted-foreground line-through')}
                        title="Ver trazabilidad"
                      >
                        <td className="px-3 py-2 font-semibold">{p.pieza}</td>
                        <td className="px-3 py-2">{p.codigo ?? '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{kg(p.netoKg)} kg</td>
                        <td className="px-3 py-2">
                          {p.eliminada ? (
                            <span className="text-red-600 no-underline">Eliminada{p.eliminadaPor ? ` por ${p.eliminadaPor}` : ''}</span>
                          ) : (
                            'En inventario'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          !mensajeError && (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center text-muted-foreground">
              <ScanBarcode className="size-12 opacity-40" />
              <p className="max-w-sm text-sm">
                {isFetching ? 'Buscando la etiqueta…' : 'Pistolea una etiqueta de pieza, de acondicionamiento o de canastilla.'}
              </p>
            </div>
          )
        )}
      </div>

      {esCanastilla && (
        <SupervisorPinDialog
          open={pidiendoPin}
          title="Eliminar canastilla"
          accion="Eliminar"
          description={
            <>
              Se eliminará del inventario la canastilla <b className="text-foreground">{data.codigo}</b> con sus{' '}
              <b className="text-foreground">{activas.length}</b> paquetes (
              {kg(activas.reduce((s, p) => s + p.netoKg, 0))} kg). Su trazabilidad se conserva y queda registrado quién
              la eliminó. Ingresa el PIN de un supervisor.
            </>
          }
          onClose={() => setPidiendoPin(false)}
          onConfirm={async (pin) => {
            try {
              await eliminarCanastilla.mutateAsync({ codigo: data.codigo, pin });
              setPidiendoPin(false);
              return null;
            } catch (err) {
              const m = isAxiosError(err) ? err.response?.data?.message : null;
              return Array.isArray(m) ? m.join(' ') : typeof m === 'string' ? m : 'No se pudo eliminar la canastilla.';
            }
          }}
        />
      )}

      {trazaId && (
        <TrazabilidadEtiquetaDialog
          id={trazaId}
          eliminable
          onClose={cerrarTrazabilidad}
          volver={
            esCanastilla
              ? { label: 'Volver a la canastilla', onClick: cerrarTrazabilidad }
              : { label: 'Escanear otra etiqueta', onClick: nuevoEscaneo }
          }
        />
      )}
    </div>
  );
}
