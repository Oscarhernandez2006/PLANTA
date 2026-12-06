import { ConflictException, Injectable } from '@nestjs/common';
import { DispatchOrderStatus, Prisma } from '@prisma/client';
import type { AuthContext } from '../../common/auth/auth-context';
import { barcodeCanal } from '../../common/canal-barcode';
import { PrismaService } from '../../prisma/prisma.service';
import { canalRecibidaEnBodega, etiquetaRecibida } from '../canal-receipt/recibo-despacho';
import { canalDeCliente, clienteCanal } from '../../common/canal-dueno';

const r2 = (n: number) => Math.round(n * 100) / 100;
const productosCanal = {
  canal: { codigo: 'CANAL', nombre: 'CANAL COMPLETA' },
  cizq: { codigo: 'CIZQ', nombre: 'MEDIA CANAL IZQUIERDA' },
  cder: { codigo: 'CDER', nombre: 'MEDIA CANAL DERECHA' },
};

@Injectable()
export class CanalesBodegaService {
  constructor(private readonly prisma: PrismaService) {}

  /** Proyecta beneficio y recibos a la misma interfaz, sin inventar canastillas ni vencimientos. */
  async etiquetas(ctx: AuthContext, clienteId?: string, bodegaId?: string, db: Prisma.TransactionClient = this.prisma, ids?: string[]) {
    const todasBodegas = await db.bodega.findMany({
      select: { id: true, code: true, nombre: true, clienteId: true, cliente: { select: { concepto: true } } },
    });
    const bodegas = todasBodegas.filter((b) => (!clienteId || b.clienteId === clienteId) && (!bodegaId || b.id === bodegaId));
    if (!bodegas.length) return [];
    const conceptos = bodegas.map((b) => b.cliente.concepto);
    const idsBodegas = bodegas.map((b) => b.id);
    const [piezas, recibidas] = await Promise.all([
      db.canalPieza.findMany({
        where: {
          ...(ids ? { id: { in: ids } } : {}),
          bodega: { in: bodegas.map((b) => b.nombre) }, cava: { not: null },
          despacho: { is: null }, despachoCanal: { is: null },
          evento: { ordenBeneficio: { plantId: ctx.plantId, deletedAt: null } },
          AND: [canalDeCliente({ in: conceptos })],
        },
        select: {
          id: true, pieza: true, pesoKg: true, turno: true, weighedAt: true, bodega: true, cliente: true,
          evento: { select: {
            sequence: true, canalTipo: true,
            ordenBeneficio: { select: { id: true, reference: true, date: true, cliente: true } },
          } },
        },
        orderBy: [{ weighedAt: 'asc' }, { id: 'asc' }],
      }),
      db.canalReceiptItem.findMany({
        where: {
          plantId: ctx.plantId, ...(ids ? { id: { in: ids } } : {}),
          dispatchOrderId: null, canalDispatchOrderId: null,
          receiptOrder: {
            plantId: ctx.plantId, deletedAt: null, status: DispatchOrderStatus.facturado,
            bodegaId: { not: null },
          },
          // El dueño es el cliente de la bodega donde está (puede venir de un traslado a otro cliente).
          OR: [{ bodegaId: { in: idsBodegas } }, { bodegaId: null, receiptOrder: { bodegaId: { in: idsBodegas } } }],
        },
        select: {
          id: true, codigo: true, pesoKg: true, createdAt: true, bodegaId: true,
          barcodeExterno: true, productoExterno: true, fechaBeneficio: true,
          receiptOrder: { select: { id: true, receiptNumber: true, processDate: true, clienteId: true, bodegaId: true } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const comunes = (b: (typeof bodegas)[number]) => ({
      bodegaId: b.id, bodegaCode: b.code, bodega: b.nombre, clienteId: b.clienteId, cliente: b.cliente.concepto,
      tiendaCodigo: null, tienda: '', fechaVencimiento: null,
      canastillaId: null, canastillaNumero: null, canastillaCodigo: null,
    });
    return [
      ...piezas.map((p) => {
        const o = p.evento.ordenBeneficio;
        const dueno = clienteCanal(p);
        const candidatas = todasBodegas.filter((b) => b.nombre === p.bodega && b.cliente.concepto === dueno);
        if (candidatas.length !== 1) throw new ConflictException('La bodega de la canal es ambigua entre clientes. Revisa sus nombres antes de trasladar.');
        const producto = productosCanal[p.pieza];
        return {
          ...comunes(candidatas[0]), id: p.id, codigo: barcodeCanal(p), pieza: p.turno ?? p.evento.sequence,
          netoKg: Number(p.pesoKg), createdAt: p.weighedAt,
          fechaSacrificio: o.date.toISOString().slice(0, 10), fechaProduccion: o.date.toISOString().slice(0, 10),
          productionOrderId: o.id, opNumber: o.reference, ordenTipo: 'beneficio' as const,
          productId: p.pieza, productCodigo: producto.codigo, productNombre: producto.nombre,
          canalPiezaId: p.id, canalReceiptItemId: null,
        };
      }),
      ...recibidas.flatMap((p) => {
        const o = p.receiptOrder;
        const b = bodegas.find((b) => b.id === (p.bodegaId ?? o.bodegaId));
        if (!b) return [];
        return [{
          ...comunes(b), id: p.id, codigo: etiquetaRecibida(o.receiptNumber, p), pieza: p.codigo,
          netoKg: Number(p.pesoKg), createdAt: p.createdAt,
          fechaSacrificio: p.fechaBeneficio?.toISOString().slice(0, 10) ?? null, fechaProduccion: o.processDate.toISOString().slice(0, 10),
          productionOrderId: o.id, opNumber: o.receiptNumber, ordenTipo: 'recibo' as const,
          productId: 'recibida', productCodigo: 'RC', productNombre: p.productoExterno ?? 'CANAL RECIBIDA',
          canalPiezaId: null, canalReceiptItemId: p.id,
        }];
      }),
    ];
  }

  async ops(ctx: AuthContext) {
    const filas = await this.etiquetas(ctx);
    const grupos = new Map<string, {
      productionOrderId: string; opNumber: number; processDate: string; status: string;
      clienteId: string; cliente: string; bodegaId: string; bodegaCode: number; bodega: string;
      etiquetas: number; netoKg: number;
    }>();
    for (const e of filas) {
      const key = `${e.productionOrderId}:${e.bodegaId}`;
      const g = grupos.get(key) ?? {
        productionOrderId: e.productionOrderId, opNumber: e.opNumber, processDate: e.fechaProduccion, status: 'disponible',
        clienteId: e.clienteId, cliente: e.cliente, bodegaId: e.bodegaId, bodegaCode: e.bodegaCode, bodega: e.bodega,
        etiquetas: 0, netoKg: 0,
      };
      g.etiquetas++;
      g.netoKg = r2(g.netoKg + e.netoKg);
      grupos.set(key, g);
    }
    return [...grupos.values()];
  }

  async productosCliente(ctx: AuthContext, clienteId: string) {
    const [filas, bodegas] = await Promise.all([
      this.etiquetas(ctx, clienteId),
      this.prisma.bodega.findMany({ where: { clienteId, active: true }, orderBy: { code: 'asc' }, select: { id: true, code: true, nombre: true } }),
    ]);
    const productos = new Map<string, {
      productId: string; codigo: string; nombre: string; piezas: number; kg: number;
      porBodega: { bodegaId: string; piezas: number; kg: number }[];
    }>();
    for (const e of filas) {
      const p = productos.get(e.productId) ?? { productId: e.productId, codigo: e.productCodigo, nombre: e.productNombre, piezas: 0, kg: 0, porBodega: [] };
      p.piezas++;
      p.kg = r2(p.kg + e.netoKg);
      let b = p.porBodega.find((b) => b.bodegaId === e.bodegaId);
      if (!b) { b = { bodegaId: e.bodegaId, piezas: 0, kg: 0 }; p.porBodega.push(b); }
      b.piezas++;
      b.kg = r2(b.kg + e.netoKg);
      productos.set(e.productId, p);
    }
    return { bodegas, productos: [...productos.values()] };
  }

  async seleccionDisponible(ctx: AuthContext, clienteId: string, origenId: string, ids: string[], tx: Prisma.TransactionClient) {
    // Los despachos y la clasificación actualizan estas mismas filas: se relee el stock después del bloqueo.
    await tx.$queryRaw`SELECT p.id FROM canal_pieza p
      JOIN orden_beneficio_evento e ON e.id = p.orden_beneficio_evento_id
      JOIN orden_beneficio o ON o.id = e.orden_beneficio_id
      WHERE p.id = ANY(${ids}::uuid[]) AND o.plant_id = ${ctx.plantId}::uuid ORDER BY p.id FOR UPDATE OF p`;
    await tx.$queryRaw`SELECT id FROM canal_receipt_item
      WHERE id = ANY(${ids}::uuid[]) AND plant_id = ${ctx.plantId}::uuid ORDER BY id FOR UPDATE`;
    const filas = await this.etiquetas(ctx, clienteId, origenId, tx, ids);
    return filas.map((e) => ({
      id: e.id, codigo: e.codigo, pieza: e.pieza, netoKg: e.netoKg, canastillaId: null,
      product: { codigo: e.productCodigo, nombre: e.productNombre }, tienda: { codigo: null, nombre: null },
      canalPiezaId: e.canalPiezaId, canalReceiptItemId: e.canalReceiptItemId,
    }));
  }

  async actualizar(ctx: AuthContext, origen: { id: string; nombre: string }, destino: { id: string; nombre: string; cliente: string }, piezas: { canalPiezaId: string | null; canalReceiptItemId: string | null }[], tx: Prisma.TransactionClient) {
    const propias = piezas.flatMap((p) => p.canalPiezaId ? [p.canalPiezaId] : []);
    const recibidas = piezas.flatMap((p) => p.canalReceiptItemId ? [p.canalReceiptItemId] : []);
    const a = propias.length ? await tx.canalPieza.updateMany({
      where: { id: { in: propias }, bodega: origen.nombre, cava: { not: null }, despacho: { is: null }, despachoCanal: { is: null }, evento: { ordenBeneficio: { plantId: ctx.plantId, deletedAt: null } } },
      data: { bodega: destino.nombre, cliente: destino.cliente },
    }) : { count: 0 };
    const b = recibidas.length ? await tx.canalReceiptItem.updateMany({
      where: { id: { in: recibidas }, plantId: ctx.plantId, dispatchOrderId: null, canalDispatchOrderId: null, AND: [canalRecibidaEnBodega(origen.id)] },
      data: { bodegaId: destino.id },
    }) : { count: 0 };
    if (a.count + b.count !== piezas.length) throw new ConflictException('Otra operación modificó las canales. Actualiza el inventario antes de reintentar.');
  }
}
