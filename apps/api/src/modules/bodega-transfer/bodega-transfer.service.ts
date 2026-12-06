import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthContext } from '../../common/auth/auth-context';
import type { CrearMovimientoBodegaDto, TipoInventarioBodega } from './bodega-transfer.dto';
import { CanalesBodegaService } from './canales-bodega.service';

/** Etiqueta que sigue en bodega: sin traslado a proceso ni despacho (ni ella ni su canastilla). */
const etiquetaDisponible = {
  deletedAt: null,
  bodegaId: { not: null },
  traslado: { is: null },
  despacho: { is: null },
  OR: [{ canastillaId: null }, { canastilla: { traslado: { is: null }, despacho: { is: null } } }],
} satisfies Prisma.RotuladoEtiquetaWhereInput;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Etiqueta del cliente dueño: el de la bodega donde está (un traslado puede pasarla a otro cliente). */
const etiquetaDeCliente = (clienteId: string) =>
  ({ productionOrder: { deletedAt: null }, bodega: { clienteId } }) satisfies Prisma.RotuladoEtiquetaWhereInput;

const bodegaConCliente = { select: { nombre: true, cliente: { select: { concepto: true } } } } as const;
const nombreBodega = (b: { nombre: string; cliente: { concepto: string } }) => `${b.cliente.concepto} - ${b.nombre}`;

@Injectable()
export class BodegaTransferService {
  constructor(private readonly prisma: PrismaService, private readonly canales: CanalesBodegaService) {}

  /** OPs con producto disponible, una fila por OP y bodega donde está. */
  async ops(ctx: AuthContext, tipo: TipoInventarioBodega = 'posta') {
    if (tipo === 'canales') return this.canales.ops(ctx);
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
        select: { id: true, code: true, nombre: true, cliente: { select: { id: true, concepto: true } } },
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
          clienteId: b.cliente.id,
          cliente: b.cliente.concepto,
          bodegaId: b.id,
          bodegaCode: b.code,
          bodega: b.nombre,
          etiquetas: g._count._all,
          netoKg: r2(Number(g._sum.netoKg ?? 0)),
        };
      })
      .sort((a, b) => b.opNumber - a.opNumber || a.bodegaCode - b.bodegaCode);
  }

  /** Bodegas activas de todos los clientes: el destino puede ser de otro cliente. */
  private destinos() {
    return this.prisma.bodega.findMany({
      where: { active: true, cliente: { active: true } },
      orderBy: [{ cliente: { concepto: 'asc' } }, { code: 'asc' }],
      select: { id: true, code: true, nombre: true, clienteId: true, cliente: { select: { concepto: true } } },
    }).then((bs) => bs.map((b) => ({ id: b.id, code: b.code, nombre: b.nombre, clienteId: b.clienteId, cliente: b.cliente.concepto })));
  }

  /** Productos disponibles de un cliente, consolidados y por bodega, más sus bodegas y los destinos posibles. */
  async productosCliente(ctx: AuthContext, clienteId: string, tipo: TipoInventarioBodega = 'posta') {
    if (tipo === 'canales') {
      const [r, destinos] = await Promise.all([this.canales.productosCliente(ctx, clienteId), this.destinos()]);
      return { ...r, destinos };
    }
    const [grupos, bodegas, destinos] = await Promise.all([
      this.prisma.rotuladoEtiqueta.groupBy({
        by: ['productId', 'bodegaId'],
        where: { plantId: ctx.plantId, ...etiquetaDisponible, ...etiquetaDeCliente(clienteId) },
        _count: { _all: true },
        _sum: { netoKg: true },
      }),
      this.prisma.bodega.findMany({
        where: { clienteId, active: true },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, nombre: true },
      }),
      this.destinos(),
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
    return { bodegas, destinos, productos: filas };
  }

  /** Etiquetas disponibles del cliente, opcionalmente de un producto o una bodega. */
  async etiquetasProducto(ctx: AuthContext, clienteId: string, productId?: string, bodegaId?: string, tipo: TipoInventarioBodega = 'posta') {
    if (tipo === 'canales') {
      const filas = await this.canales.etiquetas(ctx, clienteId, bodegaId);
      return productId ? filas.filter((e) => e.productId === productId) : filas;
    }
    const etiquetas = await this.prisma.rotuladoEtiqueta.findMany({
      where: {
        plantId: ctx.plantId, productId, ...etiquetaDeCliente(clienteId),
        ...etiquetaDisponible, ...(bodegaId ? { bodegaId } : {}),
      },
      orderBy: [{ productionOrder: { opNumber: 'asc' } }, { pieza: 'asc' }],
      select: {
        id: true, codigo: true, pieza: true, netoKg: true, createdAt: true, bodegaId: true,
        fechaSacrificio: true, fechaEmpaque: true, fechaVencimiento: true,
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
      bodegaId: e.bodegaId!,
      fechaSacrificio: e.fechaSacrificio.toISOString().slice(0, 10),
      fechaProduccion: e.fechaEmpaque.toISOString().slice(0, 10),
      fechaVencimiento: e.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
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

  /** Mueve canastillas completas a la bodega destino y deja la remisión TBB. */
  async mover(ctx: AuthContext, dto: CrearMovimientoBodegaDto) {
    const [resultado] = await this.moverLote(ctx, [dto], dto.tipo);
    return resultado;
  }

  /** Un movimiento por origen; todos se confirman juntos o ninguno se aplica. */
  async moverLote(ctx: AuthContext, movimientos: CrearMovimientoBodegaDto[], tipo: TipoInventarioBodega = 'posta') {
    if (!movimientos.length || movimientos.length > 100) throw new BadRequestException('Selecciona entre 1 y 100 movimientos.');
    const normalizados = movimientos.map((m) => ({ ...m, etiquetaIds: [...new Set(m.etiquetaIds)] }));
    const ids = normalizados.flatMap((m) => m.etiquetaIds);
    if (!ids.length || ids.length > 5000) {
      throw new BadRequestException('Selecciona entre 1 y 5000 etiquetas por movimiento.');
    }
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Una etiqueta no puede estar en más de un movimiento.');
    }
    for (let intento = 0; ; intento++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const resultados = [];
          for (const dto of normalizados) resultados.push(await this.moverEnTransaccion(ctx, dto, tx, tipo));
          return resultados;
        }, { timeout: 30_000 });
      } catch (err) {
        // Consecutivo TBB o conflicto concurrente: se reintenta el lote completo.
        if (intento < 3 && err instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(err.code)) continue;
        throw err;
      }
    }
  }

  private async moverEnTransaccion(ctx: AuthContext, dto: CrearMovimientoBodegaDto, tx: Prisma.TransactionClient, tipo: TipoInventarioBodega) {
    const ids = [...new Set(dto.etiquetaIds)];
    if (dto.origenBodegaId === dto.destinoBodegaId) {
      throw new BadRequestException('La bodega destino debe ser diferente a la de origen.');
    }
    const [origen, destino] = await Promise.all([
      tx.bodega.findUnique({ where: { id: dto.origenBodegaId }, select: { id: true, clienteId: true, nombre: true, cliente: { select: { concepto: true } } } }),
      tx.bodega.findUnique({ where: { id: dto.destinoBodegaId }, select: { id: true, clienteId: true, nombre: true, active: true, cliente: { select: { concepto: true } } } }),
    ]);
    if (!origen || !destino) throw new NotFoundException('Bodega no encontrada.');
    if (!destino.active) throw new BadRequestException('La bodega destino está inactiva.');

    const etiquetas = tipo === 'canales'
      ? await this.canales.seleccionDisponible(ctx, origen.clienteId, origen.id, ids, tx)
      : await tx.rotuladoEtiqueta.findMany({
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
        `${ids.length - etiquetas.length} ${tipo === 'canales' ? 'pieza(s)' : 'etiqueta(s)'} ya no están disponibles en ${origen.nombre}. Actualiza la lista e intenta de nuevo.`,
      );
    }
    if (tipo === 'posta' && etiquetas.some((e) => !e.canastillaId)) {
      throw new BadRequestException('La unidad mínima de traslado es la canastilla completa. No se pueden mover etiquetas sin canastilla.');
    }
    const canastillas = [...new Set(etiquetas.map((e) => e.canastillaId).filter((c): c is string => !!c))];
    if (canastillas.length) {
      const enCanastillas = await tx.rotuladoEtiqueta.count({
        where: { plantId: ctx.plantId, canastillaId: { in: canastillas }, ...etiquetaDisponible, bodegaId: origen.id },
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
        tipo,
        tbbNumber,
        clienteId: origen.clienteId,
        origenBodegaId: origen.id,
        destinoBodegaId: destino.id,
        observaciones: dto.observaciones?.trim() || null,
        createdById: ctx.userId,
        items: {
          create: etiquetas.map((e) => ({
            ...(tipo === 'posta' ? { etiquetaId: e.id } : {
              canalPiezaId: 'canalPiezaId' in e ? e.canalPiezaId : null,
              canalReceiptItemId: 'canalReceiptItemId' in e ? e.canalReceiptItemId : null,
            }),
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
    if (tipo === 'canales') {
      const piezas = etiquetas.map((e) => ({
        canalPiezaId: 'canalPiezaId' in e ? e.canalPiezaId : null,
        canalReceiptItemId: 'canalReceiptItemId' in e ? e.canalReceiptItemId : null,
      }));
      await this.canales.actualizar(ctx, origen, { ...destino, cliente: destino.cliente.concepto }, piezas, tx);
    } else {
      const upd = await tx.rotuladoEtiqueta.updateMany({
        where: { id: { in: ids }, bodegaId: origen.id },
        data: { bodegaId: destino.id },
      });
      if (upd.count !== ids.length) throw new ConflictException('Otro usuario movió estas etiquetas. Intenta de nuevo.');
    }
    return {
      ...remision,
      etiquetas: etiquetas.length,
      netoKg: r2(etiquetas.reduce((s, e) => s + Number(e.netoKg), 0)),
      origen: nombreBodega(origen),
      destino: nombreBodega(destino),
    };
  }

  /** Detalle histórico: usa las copias guardadas, no el inventario actual de las etiquetas. */
  async detalle(ctx: AuthContext, id: string, tipo: TipoInventarioBodega = 'posta') {
    const r = await this.prisma.bodegaTransfer.findFirst({
      where: { id, plantId: ctx.plantId, tipo },
      select: {
        id: true, tbbNumber: true, createdAt: true, observaciones: true,
        cliente: { select: { concepto: true } },
        origenBodega: bodegaConCliente,
        destinoBodega: bodegaConCliente,
        createdBy: { select: { fullName: true } },
        items: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true, codigo: true, productCodigo: true, productNombre: true,
            tiendaCodigo: true, tienda: true, pieza: true, netoKg: true,
          },
        },
      },
    });
    if (!r) throw new NotFoundException('Traslado no encontrado.');
    const items = r.items.map((item) => ({ ...item, netoKg: Number(item.netoKg) }));
    return {
      id: r.id,
      tbbNumber: r.tbbNumber,
      createdAt: r.createdAt,
      observaciones: r.observaciones,
      cliente: r.cliente.concepto,
      origen: nombreBodega(r.origenBodega),
      destino: nombreBodega(r.destinoBodega),
      usuario: r.createdBy.fullName,
      etiquetas: items.length,
      netoKg: r2(items.reduce((s, item) => s + item.netoKg, 0)),
      items,
    };
  }

  /** Últimos movimientos entre bodegas. */
  async historial(ctx: AuthContext, tipo: TipoInventarioBodega = 'posta') {
    const rows = await this.prisma.bodegaTransfer.findMany({
      where: { plantId: ctx.plantId, tipo },
      orderBy: { tbbNumber: 'desc' },
      take: 200,
      select: {
        id: true, tbbNumber: true, createdAt: true, observaciones: true,
        cliente: { select: { concepto: true } },
        origenBodega: bodegaConCliente,
        destinoBodega: bodegaConCliente,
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
      origen: nombreBodega(r.origenBodega),
      destino: nombreBodega(r.destinoBodega),
      usuario: r.createdBy.fullName,
      etiquetas: r.items.length,
      netoKg: r2(r.items.reduce((s, i) => s + Number(i.netoKg), 0)),
    }));
  }
}
