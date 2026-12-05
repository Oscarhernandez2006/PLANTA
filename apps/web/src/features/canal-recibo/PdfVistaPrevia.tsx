import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { pdfDocumentoRecibo } from './api';

async function cargarPdfjs() {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    // El worker corre en el hilo principal: así funciona igual en el navegador y en Electron (file://).
    import('pdfjs-dist/build/pdf.worker.min.mjs'),
  ]);
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  return pdfjs;
}

/** Vista previa del PDF de un despacho externo, dibujada página por página. */
export function PdfVistaPrevia({ docId }: { docId: string }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');

  useEffect(() => {
    let cancelado = false;
    const caja = contenedor.current;
    if (!caja) return;
    caja.replaceChildren();
    setEstado('cargando');
    (async () => {
      const [pdfjs, data] = await Promise.all([cargarPdfjs(), pdfDocumentoRecibo(docId)]);
      const tarea = pdfjs.getDocument({ data: new Uint8Array(data) });
      const doc = await tarea.promise;
      try {
        for (let n = 1; n <= doc.numPages && !cancelado; n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const escala = Math.min(2, (Math.max(caja.clientWidth, 600) / base.width) * (window.devicePixelRatio || 1));
          const viewport = page.getViewport({ scale: escala });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = 'w-full rounded-md border border-slate-200 bg-white shadow-sm';
          await page.render({ canvas, viewport }).promise;
          if (!cancelado) caja.appendChild(canvas);
        }
      } finally {
        void tarea.destroy();
      }
      if (!cancelado) setEstado('listo');
    })().catch(() => {
      if (!cancelado) setEstado('error');
    });
    return () => {
      cancelado = true;
    };
  }, [docId]);

  return (
    <div className="space-y-2">
      {estado === 'cargando' && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" /> Cargando vista previa del despacho…
        </p>
      )}
      {estado === 'error' && <p className="text-sm font-medium text-red-600">No se pudo mostrar la vista previa del PDF.</p>}
      <div ref={contenedor} className="max-h-[70vh] space-y-3 overflow-auto" />
    </div>
  );
}
