import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { FileSpreadsheet, FileText, LoaderCircle, TriangleAlert, Upload, Warehouse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useAuth } from '../auth/auth-context';
import { destinoCanalReceipt, formatRC, useImportarDespacho, type CanalReceipt, type DestinoRecibo } from './api';
import { aBase64, despachoPdf, leerDespachoExcel, type DespachoExcel } from './despacho-externo';

const CAVAS = [1, 2, 3, 4, 5];

const kg = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Carga a la orden de recibo un despacho de canales hecho en otro software (su Excel): las canales
 * quedan en la cava y bodega elegidas con su barcode original, y se guarda una vista previa en PDF.
 */
export function CargarDespachoDialog({
  open,
  orden,
  onClose,
  onCargado,
}: {
  open: boolean;
  orden: CanalReceipt;
  onClose: () => void;
  onCargado: (mensaje: string) => void;
}) {
  const { user } = useAuth();
  const importar = useImportarDespacho(orden.id);
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<{ nombre: string; buffer: ArrayBuffer } | null>(null);
  const [despacho, setDespacho] = useState<DespachoExcel | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [destino, setDestino] = useState<DestinoRecibo | null>(null);
  const [cava, setCava] = useState<number | null>(null);
  const [bodegaId, setBodegaId] = useState('');

  useEffect(() => {
    if (!open) {
      setArchivo(null);
      setDespacho(null);
      setError(null);
      setDestino(null);
      setCava(null);
      setBodegaId('');
      return;
    }
    let vigente = true;
    destinoCanalReceipt(orden.id)
      .then((d) => {
        if (!vigente) return;
        setDestino(d);
        if (d.ok && d.bodegas.length === 1) setBodegaId(d.bodegas[0].id);
      })
      .catch(() => vigente && setError('No se pudieron cargar las bodegas del cliente.'));
    return () => {
      vigente = false;
    };
  }, [open, orden.id]);

  async function elegirArchivo(file: File | undefined) {
    if (!file) return;
    setError(null);
    setDespacho(null);
    setLeyendo(true);
    try {
      const buffer = await file.arrayBuffer();
      const d = await leerDespachoExcel(buffer);
      setArchivo({ nombre: file.name, buffer });
      setDespacho(d);
    } catch (e) {
      setArchivo(null);
      setError(e instanceof Error ? e.message : 'No se pudo leer el Excel.');
    } finally {
      setLeyendo(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  const bodega = destino?.ok ? destino.bodegas.find((b) => b.id === bodegaId) : undefined;

  function pdf() {
    if (!despacho || !archivo) return null;
    return despachoPdf(despacho, {
      nombreArchivo: archivo.nombre,
      recibo: formatRC(orden.receiptNumber),
      cava: cava ?? 0,
      bodega: bodega ? `${bodega.code} - ${bodega.nombre}` : '—',
      operario: user?.fullName ?? '',
    });
  }

  function verPdf() {
    const doc = pdf();
    if (!doc) return;
    window.open(doc.output('bloburl') as unknown as string, '_blank');
  }

  async function cargar() {
    if (!despacho || !archivo || importar.isPending) return;
    if (!cava) return setError('Elige la cava donde quedan las canales.');
    if (!bodega) return setError('Elige la bodega.');
    setError(null);
    const doc = pdf()!;
    try {
      const r = await importar.mutateAsync({
        cava,
        bodegaId: bodega.id,
        numeroDespacho: despacho.numeroDespacho || undefined,
        nombreArchivo: archivo.nombre.replace(/[\\/:*?"<>|]+/g, '_'),
        pdfBase64: aBase64(doc.output('arraybuffer')),
        excelBase64: aBase64(archivo.buffer),
        filas: despacho.filas,
      });
      onCargado(
        `Despacho ${r.numeroDespacho ?? r.nombreArchivo} cargado: ${r.canales} canales (${kg(Number(r.pesoKg))} kg) en cava ${cava}, bodega ${bodega.nombre}.`,
      );
    } catch (err) {
      const m = isAxiosError(err) ? err.response?.data?.message : null;
      setError(
        Array.isArray(m)
          ? m.join(' ')
          : typeof m === 'string'
            ? m
            : isAxiosError(err) && err.response?.status === 413
              ? 'El archivo es demasiado grande.'
              : 'No se pudo cargar el despacho.',
      );
    }
  }

  if (!open) return null;

  const porProducto = despacho
    ? [...despacho.filas.reduce((m, f) => m.set(f.producto ?? 'SIN PRODUCTO', (m.get(f.producto ?? 'SIN PRODUCTO') ?? 0) + 1), new Map<string, number>())]
    : [];

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cargar despacho a ${formatRC(orden.receiptNumber)}`}
      description="Sube el Excel del despacho de canales; las canales entran con su barcode original para pistolearlas."
      className="max-w-4xl"
      scrollInterno
    >
      <div className="space-y-4">
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => void elegirArchivo(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={leyendo || importar.isPending}
          className="flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-border px-4 py-4 text-left transition-colors hover:border-primary/50 hover:bg-muted/40"
        >
          {leyendo ? (
            <LoaderCircle className="size-8 shrink-0 animate-spin text-muted-foreground" />
          ) : (
            <FileSpreadsheet className="size-8 shrink-0 text-emerald-600" />
          )}
          <div className="min-w-0">
            <div className="truncate font-semibold">{archivo ? archivo.nombre : 'Elegir el Excel del despacho (.xlsx)'}</div>
            <div className="text-sm text-muted-foreground">
              {archivo ? 'Toca para cambiar el archivo' : 'Plantilla de despacho de canales por cliente'}
            </div>
          </div>
        </button>

        {error && (
          <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            <TriangleAlert className="size-4 shrink-0 translate-y-0.5" />
            <span>{error}</span>
          </div>
        )}

        {despacho && (
          <>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-4">
              {[
                ['Despacho No.', despacho.numeroDespacho || '—'],
                ['Cliente (Excel)', despacho.cliente || '—'],
                ['Canales', String(despacho.filas.length)],
                [`Kg (peso ${despacho.pesoUsado})`, kg(despacho.totalKg)],
              ].map(([l, v]) => (
                <div key={l} className="min-w-0">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{l}</div>
                  <div className="truncate text-base font-semibold tabular-nums" title={v}>
                    {v}
                  </div>
                </div>
              ))}
              <div className="col-span-full text-xs text-muted-foreground">
                {porProducto.map(([p, n]) => `${n} ${p}`).join(' · ')}
              </div>
            </div>

            <div className="scrollbar-app max-h-60 overflow-auto rounded-xl border border-border">
              <table className="w-full whitespace-nowrap text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr className="[&>th]:h-9 [&>th]:px-3">
                    <th>Barcode</th>
                    <th>Producto</th>
                    <th>Lote</th>
                    <th>Código</th>
                    <th>Beneficio</th>
                    <th className="text-right">Kg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {despacho.filas.map((f) => (
                    <tr key={f.barcode} className="h-9 [&>td]:px-3">
                      <td className="font-mono font-semibold">{f.barcode}</td>
                      <td>{f.producto ?? '—'}</td>
                      <td className="tabular-nums">{f.lote ?? '—'}</td>
                      <td className="tabular-nums">{f.identificacion ?? '—'}</td>
                      <td className="tabular-nums">{f.fechaBeneficio ?? '—'}</td>
                      <td className="text-right font-semibold tabular-nums">{kg(f.pesoKg)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cava</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {CAVAS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCava(c)}
                    aria-pressed={cava === c}
                    className={cn(
                      'h-12 rounded-xl border-2 text-base font-bold transition-all active:scale-95',
                      cava === c ? 'border-primary bg-primary text-primary-foreground shadow-md' : 'border-border hover:border-primary/40',
                    )}
                  >
                    CAVA {c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Bodega{destino?.ok ? ` de ${destino.cliente.concepto}` : ''}
              </p>
              {!destino ? (
                <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
              ) : !destino.ok ? (
                <p className="text-sm font-medium text-amber-700">{destino.mensaje}</p>
              ) : (
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {destino.bodegas.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBodegaId(b.id)}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold uppercase',
                        bodegaId === b.id ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted',
                      )}
                    >
                      <Warehouse className="size-4 shrink-0" />
                      {b.code} - {b.nombre}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
              <Button variant="outline" className="h-11" onClick={verPdf}>
                <FileText className="size-4" />
                Vista previa PDF
              </Button>
              <Button className="h-11 px-5" onClick={() => void cargar()} disabled={importar.isPending || !cava || !bodega}>
                {importar.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}
                Cargar {despacho.filas.length} canales
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
