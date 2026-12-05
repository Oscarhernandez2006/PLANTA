import { useMemo, useState } from 'react';
import { isAxiosError } from 'axios';
import { ClipboardCheck, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Input, Label } from '@/components/ui/input';
import { useKeyboard } from '@/components/keyboard/keyboard-context';
import { plantToday as today } from '@/lib/utils';
import { formatOP } from './orden-produccion-api';
import {
  formatOI,
  useCreateOrdenInventario,
  useOpsConInventario,
  useOrdenInventarioNextNumber,
} from './orden-inventario-api';

export function OrdenInventarioPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ClipboardCheck className="size-9 text-foreground" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Orden de Inventario</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Registra la orden de producción cuyas canastillas se van a puntear en inventario.
          </p>
        </div>
      </div>
      <RegistrarOrdenInventarioForm />
    </div>
  );
}

function RegistrarOrdenInventarioForm() {
  const hoy = today();
  const keyboard = useKeyboard();
  const next = useOrdenInventarioNextNumber();
  const crear = useCreateOrdenInventario();
  const ops = useOpsConInventario('');

  const [opId, setOpId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  // Una OP con una OI abierta no puede tener otra.
  const opOptions = useMemo(
    () =>
      (ops.data ?? [])
        .filter((o) => o.oiAbierta === null)
        .map((o) => ({
          value: o.id,
          label: `${formatOP(o.opNumber)} - ${o.cliente.concepto} (${o.canastillas} canastillas)`,
        })),
    [ops.data],
  );

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOkMsg(null);
    if (!opId) return setError('Selecciona la orden de producción a puntear.');
    try {
      const created = await crear.mutateAsync(opId);
      setOkMsg(`Orden de inventario ${formatOI(created.oiNumber)} registrada.`);
      void next.refetch();
      void ops.refetch();
      setOpId('');
    } catch (err) {
      const m = isAxiosError(err) ? err.response?.data?.message : null;
      setError(Array.isArray(m) ? m.join(' ') : m || 'No se pudo registrar la orden de inventario.');
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Registrar orden de inventario</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={guardar} className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/30 p-4">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">OI N.º</Label>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-primary sm:text-3xl">
              {next.data ? formatOI(next.data.next) : '—'}
            </p>
            <p className="text-xs text-muted-foreground">Se asigna automáticamente al guardar.</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="oi-fec-registro">Fecha de registro</Label>
              <Input id="oi-fec-registro" type="date" className="h-10 sm:h-9" value={hoy} disabled />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="oi-op">Orden de producción a puntear</Label>
              <Combobox
                id="oi-op"
                className="h-10 sm:h-9"
                options={opOptions}
                value={opId}
                onChange={setOpId}
                placeholder={ops.isLoading ? 'Cargando…' : 'Buscar OP o cliente…'}
                emptyText="Sin órdenes de producción cerradas con canastillas en inventario"
                onKeyboard={keyboard.open}
              />
            </div>
          </div>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}
          {okMsg && (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {okMsg}
            </p>
          )}

          <div className="flex justify-end border-t border-border pt-4">
            <Button
              type="submit"
              size="lg"
              className="h-10 w-full px-8 sm:h-9 sm:w-auto"
              disabled={!opId || crear.isPending}
            >
              <Save className="size-5" />
              {crear.isPending ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}