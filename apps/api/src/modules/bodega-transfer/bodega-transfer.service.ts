import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthContext } from '../../common/auth/auth-context';
import type { CrearMovimientoBodegaDto } from './bodega-transfer.dto';

/** Etiqueta que sigue en bodega: sin traslado a proceso ni despacho (ni ella ni su canastilla). */
const etiquetaDisponible = {
  deletedAt: null,
  bodegaId: { not: null },
  traslado: { is: null },
  despacho: { is: null },
  OR: [{ canastillaId: null }, { canastilla: { traslado: { is: null }, despacho: { is: null } } }],
} satisfies Prisma.RotuladoEtiquetaWhereInput;

const r2 = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class BodegaTransferService {
  constructor(private readonly prisma: PrismaService) {}

  /** OPs con producto disponible, una fila por OP y bodega donde está. */
  async ops(ctx: AuthContext) {
    const grupos = await this.prisma.rotuladoEtiqueta.groupBy({
      by: ['productionOrderId', 'bodegaId'],
      where: { plantId: ctx.plantId, productionOrder: { deletedAt: null }, ...etiquetaDisponible },
      _count: { _all: true },
      _sum: { netoKg: true },
    });
    if (!grupos.length) return [];
    const [ops, bodegas] = await Promise.all([
      this.prisma.productionOrder.findMany({
        where: { id: { in: [...new Set(grupos.map((g) => g.productionOrderId))] } },
        select: {
          id: true, opNumber: true, processDate: true, status: true,
          cliente: { select: { id: true, concepto: true } },
        },
      }),
      this.prisma.bodega.findMany({
        where: { id: { in: [...new Set(grupos.map((g) => g.bodegaId!))] } },
        select: { id: true, code: true, nombre: true },
      }),
    ]);
    const opPor = new Map(ops.map((o) => [o.id, o]));
    const bodegaPor = new Map(bodegas.map((b) => [b.id, b]));
    return grupos
      .map((g) => {
        const op = opPor.get(g.productionOrderId)!;
        const b = bodegaPor.get(g.bodegaId!)!;
        return {
          productionOrderId: op.id,
          opNumber: op.opNumber,
          processDate: op.processDate,
          status: op.status,
          clienteId: op.cliente.id,
          cliente: op.cliente.concepto,
          bodegaId: b.id,
          bodegaCode: b.code,
          bodega: b.nombre,
          etiquetas: g._count._all,
          netoKg: r2(Number(g._sum.netoKg ?? 0)),
        };
      })
      .sort((a, b) => b.opNumber - a.opNumber || a.bodegaCode - b.bodegaCode);
  }

  /** Productos disponibles de un cliente, consolidados y por bodega, más sus bodegas activas. */
  async productosCliente(ctx: AuthContext, clienteId: string) {
    const [grupos, bodegas] = await Promise.all([
      this.prisma.rotuladoEtiqueta.groupBy({
        by: ['productId', 'bodegaId'],
        where: { plantId: ctx.plantId, productionOrder: { clienteId, deletedAt: null }, ...etiquetaDisponible },
        _count: { _all: true },
        _sum: { netoKg: true },
      }),
      this.prisma.bodega.findMany({
        where: { clienteId, active: true },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, nombre: true },
      }),
    ]);
    const productos = await this.prisma.product.findMany({
      where: { id: { in: [...new Set(grupos.map((g) => g.productId))] } },
      select: { id: true, codigo: true, nombre: true },
    });
    const filas = productos.map((p) => {
      const suyos = grupos.filter((g) => g.productId === p.id);
      const porBodega = suyos.map((g) => ({
        bodegaId: g.bodegaId!,
        piezas: g._count._all,
        kg: r2(Number(g._sum.netoKg ?? 0)),
      }));
      return {
        productId: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        piezas: porBodega.reduce((s, b) => s + b.piezas, 0),
        kg: r2(porBodega.reduce((s, b) => s + b.kg, 0)),
        porBodega,
      };
    });
    filas.sort((a, b) => a.codigo.localeCompare(b.codigo, undefined, { numeric: true }));
    return { bodegas, productos: filas };
  }

  /** Etiquetas disponibles de un producto del cliente en una bodega. */
  async etiquetasProducto(ctx: AuthContext, clienteId: string, productId: string, bodegaId: string) {
    const etiquetas = await this.prisma.rotuladoEtiqueta.findMany({
      where: {
        plantId: ctx.plantId, productId, productionOrder: { clienteId, deletedAt: null },
        ...etiquetaDisponible, bodegaId,
      },
      orderBy: [{ productionOrder: { opNumber: 'asc' } }, { pieza: 'asc' }],
      select: {
        id: true, codigo: true, pieza: true, netoKg: true, createdAt: true,
        productionOrder: { select: { id: true, opNumber: true } },
        product: { select: { id: true, codigo: true, nombre: true } },
        tienda: { select: { codigo: true, nombre: true } },
        canastilla: { select: { id: true, numero: true, codigo: true } },
      },
    });
    return etiquetas.map((e) => ({
      id: e.id,
      codigo: e.codigo,
      pieza: e.pieza,
      netoKg: Number(e.netoKg),
      createdAt: e.createdAt,
      productionOrderId: e.productionOrder.id,
      opNumber: e.productionOrder.opNumber,
      productId: e.product.id,
      productCodigo: e.product.codigo,
      productNombre: e.product.nombre,
      tiendaCodigo: e.tienda.codigo,
      tienda: e.tienda.nombre,
      canastillaId: e.canastilla?.id ?? null,
      canastillaNumero: e.canastilla?.numero ?? null,
      canastillaCodigo: e.canastilla?.codigo ?? null,
    }));
  }

  /** Mueve las etiquetas elegidas de la bodega origen a la destino y deja la remisión TBB. */
  async mover(ctx: AuthContext, dto: CrearMovimientoBodegaDto) {
    const ids = [...new Set(dto.etiquetaIds)];
    if (dto.origenBodegaId === dto.destinoBodegaId) {
      throw new BadRequestException('La bodega destino debe ser diferente a la de origen.');
    }
    const [origen, destino] = await Promise.all([
      this.prisma.bodega.findUnique({ where: { id: dto.origenBodegaId }, select: { id: true, clienteId: true, nombre: true } }),
      this.prisma.bodega.findUnique({ where: { id: dto.destinoBodegaId }, select: { id: true, clienteId: true, nombre: true, active: true } }),
    ]);
    if (!origen || !destino) throw new NotFoundException('Bodega no encontrada.');
    if (!destino.active) throw new BadRequestException('La bodega destino está inactiva.');
    if (origen.clienteId !== destino.clienteId) {
      throw new BadRequestException('Solo se puede mover entre bodegas del mismo cliente.');
    }

    for (let intento = 0; ; intento++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const etiquetas = await tx.rotuladoEtiqueta.findMany({
            where: {
              id: { in: ids }, plantId: ctx.plantId, productionOrderId: dto.productionOrderId,
              ...etiquetaDisponible, bodegaId: origen.id,
            },
            select: {
              id: true, codigo: true, pieza: true, netoKg: true, canastillaId: true,
              product: { select: { codigo: true, nombre: true } },
              tienda: { select: { codigo: true, nombre: true } },
            },
          });
          if (etiquetas.length !== ids.length) {
            throw new ConflictException(
              `${ids.length - etiquetas.length} etiqueta(s) ya no están disponibles en ${origen.nombre}. Actualiza la lista e intenta de nuevo.`,
            );
          }
          const canastillas = [...new Set(etiquetas.map((e) => e.canastillaId).filter((c): c is string => !!c))];
          if (canastillas.length) {
            const enCanastillas = await tx.rotuladoEtiqueta.count({
              where: { canastillaId: { in: canastillas }, ...etiquetaDisponible, bodegaId: origen.id },
            });
            const elegidas = etiquetas.filter((e) => e.canastillaId).length;
            if (enCanastillas !== elegidas) {
              throw new BadRequestException('Las canastillas se mueven completas: selecciona todas sus etiquetas.');
            }
          }
          const agg = await tx.bodegaTransfer.aggregate({ where: { plantId: ctx.plantId }, _max: { tbbNumber: true } });
          const tbbNumber = (agg._max.tbbNumber ?? 0) + 1;
          const remision = await tx.bodegaTransfer.create({
            data: {
              plantId: ctx.plantId,
              tbbNumber,
              clienteId: origen.clienteId,
              origenBodegaId: origen.id,
              destinoBodegaId: destino.id,
              observaciones: dto.observaciones?.trim() || null,
              createdById: ctx.userId,
              items: {
                create: etiquetas.map((e) => ({
                  etiquetaId: e.id,
                  codigo: e.codigo,
                  productCodigo: e.product.codigo,
                  productNombre: e.product.nombre,
                  tiendaCodigo: e.tienda.codigo,
                  tienda: e.tienda.nombre,
                  pieza: e.pieza,
                  netoKg: e.netoKg,
                })),
              },
            },
            select: { id: true, tbbNumber: true, createdAt: true },
          });
          const upd = await tx.rotuladoEtiqueta.updateMany({
            where: { id: { in: ids }, bodegaId: origen.id },
            data: { bodegaId: destino.id },
          });
          if (upd.count !== ids.length) throw new ConflictException('Otro usuario movió estas etiquetas. Intenta de nuevo.');
          return {
            ...remision,
            etiquetas: etiquetas.length,
            netoKg: r2(etiquetas.reduce((s, e) => s + Number(e.netoKg), 0)),
            origen: origen.nombre,
            destino: destino.nombre,
          };
        });
      } catch (err) {
        // Consecutivo TBB tomado por otro movimiento simultáneo: se reintenta.
        if (intento < 3 && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        throw err;
      }
    }
  }

  /** Últimos movimientos entre bodegas. */
  async historial(ctx: AuthContext) {
    const rows = await this.prisma.bodegaTransfer.findMany({
      where: { plantId: ctx.plantId },
      orderBy: { tbbNumber: 'desc' },
      take: 200,
      select: {
        id: true, tbbNumber: true, createdAt: true, observaciones: true,
        cliente: { select: { concepto: true } },
        origenBodega: { select: { nombre: true } },
        destinoBodega: { select: { nombre: true } },
        createdBy: { select: { fullName: true } },
        items: { select: { netoKg: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      tbbNumber: r.tbbNumber,
      createdAt: r.createdAt,
      observaciones: r.observaciones,
      cliente: r.cliente.concepto,
      origen: r.origenBodega.nombre,
      destino: r.destinoBodega.nombre,
      usuario: r.createdBy.fullName,
      etiquetas: r.items.length,
      netoKg: r2(r.items.reduce((s, i) => s + Number(i.netoKg), 0)),
    }));
  }
}
