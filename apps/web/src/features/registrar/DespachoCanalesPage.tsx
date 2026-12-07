import { useMemo, useState } from 'react';
import { Beef, Flame, Save, Snowflake, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Input, Label, Select } from '@/components/ui/input';
import { useKeyboard } from '@/components/keyboard/keyboard-context';
import { cn, plantToday as today } from '@/lib/utils';
import { useClientesActivos, type OrdenDespachoStatus } from './orden-despacho-api';
import { useTiendas } from '../clientes/api';
import {
  formatDC,
  TIPOS_DESPACHO_CANALES,
  useCreateDespachoCanales,
  useDespachoCanalesNextNumber,
  type TipoDespachoCanales,
} from './despacho-canales-api';

export function DespachoCanalesPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Truck className="size-9 text-foreground" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Órdenes de Despacho</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Registra una orden de despacho en caliente, en frío o en posta.
          </p>
        </div>
      </div>
      <RegistrarDespachoCanalesForm />
    </div>
  );
}

function RegistrarDespachoCanalesForm() {
  const hoy = today();
  const keyboard = useKeyboard();
  const next = useDespachoCanalesNextNumber();
  const crear = useCreateDespachoCanales();
  const clientes = useClientesActivos();

  const [tipo, setTipo] = useState<TipoDespachoCanales>('caliente');
  const [processDate, setProcessDate] = useState(hoy);
  const [clienteId, setClienteId] = useState('');
  const [tiendaId, setTiendaId] = useState('');
  const tiendas = useTiendas(clienteId);
  const tiendasActivas = (tiendas.data ?? []).filter((t) => t.active);
  const [status, setStatus] = useState<OrdenDespachoStatus>('activo');
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const clienteOptions = useMemo(
    () =>
      (clientes.data ?? []).map((c) => ({
        value: c.id,
        label: `${c.nit ?? 'SIN NIT'} - ${c.concepto}`,
      })),
    [clientes.data],
  );

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOkMsg(null);
    if (!clienteId) return setError('Selecciona el cliente.');
    if (tiendas.isError) return setError('No se pudieron cargar las tiendas del cliente. Reintenta antes de guardar.');
    if (tiendas.isLoading) return setError('Espera a que se carguen las tiendas del cliente.');
    if (tiendaId && !tiendasActivas.some((t) => t.id === tiendaId)) {
      return setError('Selecciona una tienda activa de este cliente.');
    }
    if (!processDate) return setError('Selecciona la fecha de proceso.');
    try {
      const created = await crear.mutateAsync({
        tipo,
        clienteId,
        tiendaId: tiendaId || undefined,
        registrationDate: hoy,
        processDate,
        status,
      });
      const etiqueta = TIPOS_DESPACHO_CANALES.find((t) => t.value === created.tipo)?.label ?? '';
      setOkMsg(`Orden ${formatDC(created.dcNumber)} registrada (${etiqueta.toLowerCase()})${created.tienda ? ` · ${created.tienda.codigo} - ${created.tienda.nombre} · Sin picking` : ''}.`);
      void next.refetch();
      setProcessDate(hoy);
      setClienteId('');
      setTiendaId('');
      setStatus('activo');
    } catch (err) {
      const detail = (
        err as { response?: { data?: { message?: string | string[] } } }
      ).response?.data?.message;
      setError(
        Array.isArray(detail)
          ? detail.join(' ')
          : detail || 'No se pudo registrar la orden de despacho de canales.',
      );
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Registrar orden de despacho de canales</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={guardar} className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/30 p-4">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              DC N.º
            </Label>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-primary sm:text-3xl">
              {next.data ? formatDC(next.data.next) : '—'}
            </p>
            <p className="text-xs text-muted-foreground">
              Se asigna automáticamente al guardar.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Tipo de despacho</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
              {TIPOS_DESPACHO_CANALES.map((t) => {
                const sel = tipo === t.value;
                const Icono = t.value === 'caliente' ? Flame : t.value === 'frio' ? Snowflake : Beef;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setTipo(t.value)}
                    aria-pressed={sel}
                    className={cn(
                      'flex h-14 items-center justify-center gap-2 rounded-md border-2 text-base font-semibold uppercase transition-colors',
                      sel
                        ? t.value === 'caliente'
                          ? 'border-red-600 bg-red-50 text-red-700'
                          : t.value === 'frio'
                            ? 'border-sky-600 bg-sky-50 text-sky-700'
                            : 'border-amber-600 bg-amber-50 text-amber-800'
                        : 'border-border bg-card text-muted-foreground hover:bg-muted',
                    )}
                  >
                    <Icono className="size-5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dc-fec-registro">Fecha de registro</Label>
              <Input id="dc-fec-registro" type="date" className="h-10 sm:h-9" value={hoy} disabled />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dc-fec-proceso">Fecha de proceso</Label>
              <Input
                id="dc-fec-proceso"
                type="date"
                className="h-10 sm:h-9"
                value={processDate}
                min={hoy}
                onChange={(e) => setProcessDate(e.target.value)}
              />
            </div>
          </div>

          <div className={cn('grid grid-cols-1 gap-3', tiendasActivas.length > 0 && 'sm:grid-cols-2')}>
            <div className="space-y-1.5">
              <Label htmlFor="dc-cliente">Cliente</Label>
              <Combobox
                id="dc-cliente"
                className="h-10 sm:h-9"
                options={clienteOptions}
                value={clienteId}
                onChange={(id) => {
                  setClienteId(id);
                  setTiendaId('');
                }}
                placeholder={clientes.isLoading ? 'Cargando…' : 'Buscar cliente por NIT o nombre…'}
                emptyText="Sin clientes activos"
                onKeyboard={keyboard.open}
              />
            </div>
            {tiendasActivas.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="dc-tienda">Tienda (opcional)</Label>
                <Combobox
                  id="dc-tienda"
                  className="h-10 sm:h-9"
                  options={[
                    { value: '', label: 'Sin tienda · Picking normal' },
                    ...tiendasActivas.map((t) => ({ value: t.id, label: `${t.codigo} - ${t.nombre}` })),
                  ]}
                  value={tiendaId}
                  onChange={setTiendaId}
                  placeholder="Sin tienda · Picking normal"
                  emptyText="Sin tiendas"
                  onKeyboard={keyboard.open}
                />
                <p className="text-xs text-muted-foreground">
                  {tiendaId ? 'Carga directa a esta tienda · Sin picking.' : 'Sin tienda: conserva el picking normal.'}
                </p>
              </div>
            )}
          </div>
          {clienteId && tiendas.isError && (
            <p role="alert" className="text-sm text-red-700">
              No se pudieron cargar las tiendas. <button type="button" className="underline" onClick={() => void tiendas.refetch()}>Reintentar</button>
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="dc-estado">Estado</Label>
            <Select
              id="dc-estado"
              className="h-10 sm:h-9 sm:max-w-xs"
              value={status}
              onChange={(e) => setStatus(e.target.value as OrdenDespachoStatus)}
            >
              <option value="activo">Activo</option>
              <option value="inactivo">Inactivo</option>
              <option value="facturado">Facturado</option>
            </Select>
          </div>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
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
              disabled={!clienteId || !processDate || crear.isPending || tiendas.isLoading || tiendas.isError}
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
