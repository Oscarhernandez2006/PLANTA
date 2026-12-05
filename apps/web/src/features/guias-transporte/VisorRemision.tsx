import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, LoaderCircle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDC } from '../registrar/despacho-canales-api';
import { descargarGuiaDespacho, urlGuiaDespacho, type DocumentoDespacho, type VistaRemision } from './api';

const VISTAS: { id: VistaRemision; label: string; ayuda: string }[] = [
  { id: 'cliente', label: 'Vista cliente', ayuda: 'Consolidado por producto y lote' },
  { id: 'interna', label: 'Vista interna', ayuda: 'Código de barras por código de barras' },
];

const DOCUMENTOS: { id: DocumentoDespacho; label: string; ayuda: string }[] = [
  { id: 'remision', label: 'Remisión de despacho', ayuda: 'Documento comercial del despacho' },
  { id: 'guia', label: 'Guía de movilización', ayuda: 'Guía de transporte nacional de carne (con INVIMA)' },
];

/** URL (blob) del PDF del documento y vista pedidos; se libera al cambiar o desmontar. */
export function useUrlRemision(
  dcId: string,
  operario: string,
  vista: VistaRemision,
  pickingId?: string | null,
  documento: DocumentoDespacho = 'remision',
) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    let creada: string | null = null;
    setUrl(null);
    setError(false);
    if (!dcId) return;
    urlGuiaDespacho(dcId, operario, vista, pickingId, documento)
      .then((u) => {
        creada = u;
        if (vivo) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => vivo && setError(true));
    return () => {
      vivo = false;
      if (creada) URL.revokeObjectURL(creada);
    };
  }, [dcId, operario, vista, pickingId, documento]);

  return { url, error };
}

function Pestanas<T extends string>({
  opciones,
  valor,
  onChange,
}: {
  opciones: { id: T; label: string; ayuda: string }[];
  valor: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex w-fit rounded-lg border bg-muted/40 p-0.5" role="tablist">
      {opciones.map((v) => (
        <button
          key={v.id}
          type="button"
          role="tab"
          aria-selected={valor === v.id}
          title={v.ayuda}
          className={cn(
            'rounded-md px-3 py-2 text-xs font-medium transition-colors sm:py-1',
            valor === v.id ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={() => onChange(v.id)}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

/** Pestañas para alternar entre la vista cliente y la vista interna de la remisión. */
export function PestanasVista({ vista, onChange }: { vista: VistaRemision; onChange: (v: VistaRemision) => void }) {
  return <Pestanas opciones={VISTAS} valor={vista} onChange={onChange} />;
}

/** Pestañas para alternar entre la remisión de despacho y la guía de movilización. */
export function PestanasDocumento({
  documento,
  onChange,
}: {
  documento: DocumentoDespacho;
  onChange: (d: DocumentoDespacho) => void;
}) {
  return <Pestanas opciones={DOCUMENTOS} valor={documento} onChange={onChange} />;
}

/** Visor embebido del PDF (con carga y error). */
export function MarcoPdf({ url, error, className }: { url: string | null; error: boolean; className?: string }) {
  return (
    <div className={cn('flex items-center justify-center bg-muted', className)}>
      {url ? (
        <iframe key={url} title="Remisión" src={`${url}#view=FitH`} className="h-full w-full" />
      ) : error ? (
        <p className="text-sm text-destructive">No se pudo generar la remisión.</p>
      ) : (
        <LoaderCircle className="h-6 w-6 animate-spin text-muted-foreground" />
      )}
    </div>
  );
}

/** Botón que descarga los dos PDF separados: primero la remisión y luego la guía de movilización. */
export function DescargarRemision({
  dcId,
  operario,
  vista,
  pickingId,
  disabled,
}: {
  dcId: string;
  operario: string;
  vista: VistaRemision;
  pickingId?: string | null;
  disabled?: boolean;
}) {
  const [descargando, setDescargando] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex h-10 items-center gap-1.5 rounded-md border px-3 sm:h-9 text-sm font-medium hover:bg-muted disabled:opacity-50"
      disabled={disabled || descargando}
      title="Descarga la remisión de despacho y la guía de movilización (dos PDF)"
      onClick={() => {
        setDescargando(true);
        void descargarGuiaDespacho(dcId, operario, vista, pickingId).finally(() => setDescargando(false));
      }}
    >
      {descargando ? <LoaderCircle className="size-4 animate-spin" /> : <FileDown className="size-4 text-red-700" />}
      PDFs
    </button>
  );
}

/**
 * Visor a pantalla completa de la remisión (guía de transporte) de una orden DC, con
 * pestañas vista cliente / vista interna. En portal para quedar encima de otros modales.
 */
export function VisorRemision({
  dcId,
  dcNumber,
  pickingId,
  titulo,
  operario,
  vistaInicial = 'cliente',
  onClose,
}: {
  dcId: string;
  dcNumber?: number;
  /** Remisión de una tienda (despacho con remisiones por tienda). */
  pickingId?: string | null;
  /** Código a mostrar en el título (p. ej. DC3-GM1-T01). */
  titulo?: string | null;
  operario: string;
  vistaInicial?: VistaRemision;
  onClose: () => void;
}) {
  const [vista, setVista] = useState<VistaRemision>(vistaInicial);
  const [documento, setDocumento] = useState<DocumentoDespacho>('remision');
  const { url, error } = useUrlRemision(dcId, operario, vista, pickingId, documento);

  useEffect(() => {
    // Captura en document para que Esc cierre solo el visor y no el modal de abajo.
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-950/70 p-2 backdrop-blur-sm sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-semibold">
              {titulo ? titulo : dcNumber != null && formatDC(dcNumber)}
            </h3>
            <PestanasDocumento documento={documento} onChange={setDocumento} />
            {documento === 'remision' && <PestanasVista vista={vista} onChange={setVista} />}
          </div>
          <div className="flex items-center gap-2">
            <DescargarRemision dcId={dcId} operario={operario} vista={vista} pickingId={pickingId} disabled={!url} />
            <button type="button" title="Cerrar (Esc)" className="rounded-md p-2.5 hover:bg-muted sm:p-1" onClick={onClose}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <MarcoPdf url={url} error={error} className="min-h-0 flex-1" />
      </div>
    </div>,
    document.body,
  );
}
