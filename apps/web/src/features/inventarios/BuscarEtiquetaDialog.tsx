import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, ScanBarcode, Search } from 'lucide-react';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { formatOP } from '../registrar/orden-produccion-api';
import { kg } from './BodegasTab';
import { TrazabilidadEtiquetaDialog } from './TrazabilidadEtiquetaDialog';
import { useBuscarEtiqueta } from './api';

/**
 * Escanea (o digita) el código de barras/QR de una etiqueta para abrir su trazabilidad y
 * eliminarla del inventario. Si el código es de una canastilla, lista sus piezas.
 */
export function BuscarEtiquetaDialog({ onClose }: { onClose: () => void }) {
  const [texto, setTexto] = useState('');
  const [codigo, setCodigo] = useState<string | null>(null);
  const [trazaId, setTrazaId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { data, isFetching, error } = useBuscarEtiqueta(codigo);

  // Un código de pieza abre directamente su trazabilidad (con el botón Eliminar etiqueta).
  useEffect(() => {
    if (data && data.tipo !== 'canastilla' && data.piezas.length === 1 && data.codigo === codigo) setTrazaId(data.piezas[0].id);
  }, [data, codigo]);

  const nuevoEscaneo = () => {
    setTrazaId(null);
    setCodigo(null);
    setTexto('');
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  if (trazaId)
    return (
      <TrazabilidadEtiquetaDialog
        id={trazaId}
        onClose={onClose}
        volver={
          data?.tipo === 'canastilla'
            ? { label: 'Volver a la canastilla', onClick: () => setTrazaId(null) }
            : { label: 'Escanear otra etiqueta', onClick: nuevoEscaneo }
        }
      />
    );

  const buscar = () => {
    const c = texto.replace(/\s/g, '');
    if (!c) return;
    setCodigo(c);
  };
  const mensajeError = error
    ? (isAxiosError(error) ? (error.response?.data?.message as string | undefined) : null) ?? 'No se pudo buscar la etiqueta.'
    : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Buscar / eliminar etiqueta"
      description="Escanea el código de barras o el QR de la etiqueta, o digita su código."
      className="max-w-[min(94vw,48rem)]"
    >
      <div className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            buscar();
          }}
        >
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={inputRef}
              autoFocus
              inputMode="numeric"
              className="h-12 pl-10 text-lg font-semibold tracking-wider"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onFocus={(e) => e.target.select()}
              placeholder="Código de barras / QR"
            />
          </div>
          <Button type="submit" className="h-12" disabled={!texto.trim() || isFetching}>
            {isFetching ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}
            Buscar
          </Button>
        </form>

        {mensajeError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{mensajeError}</p>
        )}

        {data?.tipo === 'canastilla' && data.codigo === codigo && (
          <div className="space-y-2">
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
              <span className="font-semibold">Canastilla {data.canastilla?.numero}</span> · {formatOP(data.canastilla?.opNumber ?? 0)} ·{' '}
              {data.canastilla?.productoCodigo} - {data.canastilla?.productoNombre}
              <p className="text-xs text-muted-foreground">
                Elige la pieza que quieres ver o eliminar ({data.piezas.filter((p) => !p.eliminada).length} activas de {data.piezas.length}).
              </p>
            </div>
            {!data.piezas.length ? (
              <p className="py-6 text-center text-sm text-muted-foreground">La canastilla no tiene piezas.</p>
            ) : (
              <div className="scrollbar-app max-h-[50dvh] overflow-auto rounded-lg border border-border">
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
                        title="Ver trazabilidad / eliminar"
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
        )}
      </div>
    </Dialog>
  );
}
