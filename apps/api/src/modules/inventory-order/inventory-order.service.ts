import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DispatchOrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthContext } from '../../common/auth/auth-context';
import { verificarPinSupervisor } from '../../common/auth/supervisor-pin';
import { tipoCodigoBarras } from '../../common/codigo-barras';
import { PLANT_DAY_CUTOFF_HOUR, plantDateOnly } from '../../common/plant-date';
import {
  AnularInventoryOrderDto,
  CreateInventoryOrderDto,
  QueryInventoryOrderDto,
  QueryOrdenesProduccionDto,
} from './inventory-order.dto';

const formatOI = (n: number) => `OI${n}`;
const formatOP = (n: number) => `OP${n}`;

/** Inicio de la jornada de hoy (5:00 a. m. en Colombia, UTC-5). */
const inicioJornada = () => new Date(plantDateOnly().getTime() + (PLANT_DAY_CUTOFF_HOUR + 5) * 3_600_000);

/** Canastilla cerrada que sigue en inventario: no está en ningún despacho ni traslado. */
const canastillaEnInventario = {
  cerradaAt: { not: null },
  codigo: { not: null },
  despacho: { is: null },
  traslado: { is: null },
} satisfies Prisma.RotuladoCanastillaWhereInput;

const opSelect = {
  select: {
    id: true,
    opNumber: true,
    processDate: true,
    cliente: { select: { id: true, nit: true, concepto: true } },
  },
} as const;

const itemSelect = {
  id: true,
  punteadaAt: true,
  punteadaById: true,
  canastilla: {
    select: {
      id: true,
      codigo: true,
      numero: true,
      productId: true,
      netoKg: true,
      unds: true,
      tienda: { select: { codigo: true, nombre: true } },
      despacho: { select: { canalDispatchOrder: { select: { dcNumber: true } } } },
      traslado: { select: { transferOrder: { select: { otNumber: true } } } },
    },
  },
} as const;

type ItemRow = Prisma.InventoryOrderItemGetPayload<{ select: typeof itemSelect }>;

@Injectable()
export class InventoryOrderService {
  constructor(private readonly prisma: PrismaService) {}

  async nextNumber(ctx: AuthContext) {
    const agg = await this.prisma.inventoryOrder.aggregate({
      _max: { oiNumber: true },
      where: { plantId: ctx.plantId },
    });
    return { next: (agg._max.oiNumber ?? 0) + 1 };
  }

  /** Órdenes de producción con canastillas en inventario (para escoger al crear la O.I.). */
  async ordenesProduccion(ctx: AuthContext, query: QueryOrdenesProduccionDto) {
    const conteo = await this.prisma.rotuladoCanastilla.groupBy({
      by: ['productionOrderId'],
      where: { plantId: ctx.plantId, ...canastillaEnInventario },
      _count: { _all: true },
      _sum: { netoKg: true },
      orderBy: { productionOrderId: 'asc' },
    });
    if (!conteo.length) return [];
    const q = query.search?.trim();
    const numero = q ? Number(q.toUpperCase().replace(/^OP/, '')) : NaN;
    const ops = await this.prisma.productionOrder.findMany({
      where: {
        plantId: ctx.plantId,
        deletedAt: null,
        cerradaAt: { not: null },
        id: { in: conteo.map((c) => c.productionOrderId) },
        ...(q
          ? {
              OR: [
                ...(Number.isInteger(numero) && numero > 0 ? [{ opNumber: numero }] : []),
                { cliente: { concepto: { contains: q, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      },
      orderBy: { opNumber: 'desc' },
      take: 50,
      select: {
        ...opSelect.select,
        ordenesInventario: {
          where: { deletedAt: null, status: { not: DispatchOrderStatus.facturado } },
          select: { oiNumber: true },
        },
      },
    });
    const porOp = new Map(conteo.map((c) => [c.productionOrderId, c]));
    return ops.map(({ ordenesInventario, ...op }) => {
      const c = porOp.get(op.id);
      return {
        ...op,
        canastillas: c?._count._all ?? 0,
        netoKg: Number(c?._sum.netoKg ?? 0),
        oiAbierta: ordenesInventario[0]?.oiNumber ?? null,
      };
    });
  }

  /** Crea la O.I. con la foto de las canastillas de la O.P. que siguen en inventario. */
  async create(ctx: AuthContext, dto: CreateInventoryOrderDto) {
    const op = await this.prisma.productionOrder.findFirst({
      where: { id: dto.productionOrderId, plantId: ctx.plantId, deletedAt: null },
      select: { id: true, opNumber: true, cerradaAt: true },
    });
    if (!op) throw new BadRequestException('La orden de producción no existe.');
    if (!op.cerradaAt) {
      throw new BadRequestException(`La ${formatOP(op.opNumber)} no está cerrada: solo se puntean órdenes de producción cerradas.`);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ctx.plantId}:oi`}))`;
      const abierta = await tx.inventoryOrder.findFirst({
        where: { productionOrderId: op.id, deletedAt: null, status: { not: DispatchOrderStatus.facturado } },
        select: { oiNumber: true },
      });
      if (abierta) {
        throw new ConflictException(
          `La ${formatOP(op.opNumber)} ya tiene la orden de inventario ${formatOI(abierta.oiNumber)} abierta.`,
        );
      }
      const canastillas = await tx.rotuladoCanastilla.findMany({
        where: { productionOrderId: op.id, ...canastillaEnInventario },
        select: { id: true },
      });
      if (!canastillas.length) {
        throw new BadRequestException(`La ${formatOP(op.opNumber)} no tiene canastillas en inventario.`);
      }
      const agg = await tx.inventoryOrder.aggregate({
        _max: { oiNumber: true },
        where: { plantId: ctx.plantId },
      });
      return tx.inventoryOrder.create({
        data: {
          plantId: ctx.plantId,
          oiNumber: (agg._max.oiNumber ?? 0) + 1,
          productionOrderId: op.id,
          createdById: ctx.userId,
          items: { create: canastillas.map((c) => ({ canastillaId: c.id })) },
        },
        select: { id: true, oiNumber: true },
      });
    });
  }

  async findAll(ctx: AuthContext, query: QueryInventoryOrderDto) {
    const q = query.search?.trim();
    const texto = q?.toUpperCase() ?? '';
    const numero = Number(texto.replace(/^O[IP]/, ''));
    const hasta = query.hasta ? new Date(new Date(query.hasta).getTime() + 86_400_000) : null;
    const base: Prisma.InventoryOrderWhereInput = {
      plantId: ctx.plantId,
      ...(query.desde || hasta
        ? {
            createdAt: {
              ...(query.desde ? { gte: new Date(query.desde) } : {}),
              ...(hasta ? { lt: hasta } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              ...(Number.isInteger(numero) && numero > 0
                ? texto.startsWith('OP')
                  ? [{ productionOrder: { opNumber: numero } }]
                  : [{ oiNumber: numero }, { productionOrder: { opNumber: numero } }]
                : []),
              { productionOrder: { cliente: { concepto: { contains: q, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };
    const where: Prisma.InventoryOrderWhereInput =
      query.estado === 'anulada'
        ? { ...base, deletedAt: { not: null } }
        : { ...base, deletedAt: null, ...(query.estado ? { status: query.estado } : {}) };
    const [total, data, porEstado, anuladas, cerradasHoy] = await this.prisma.$transaction([
      this.prisma.inventoryOrder.count({ where }),
      this.prisma.inventoryOrder.findMany({
        where,
        orderBy: { oiNumber: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { productionOrder: opSelect, createdBy: { select: { fullName: true } } },
      }),
      this.prisma.inventoryOrder.groupBy({
        by: ['status'],
        where: { ...base, deletedAt: null },
        orderBy: { status: 'asc' },
        _count: { _all: true },
      }),
      this.prisma.inventoryOrder.count({ where: { ...base, deletedAt: { not: null } } }),
      this.prisma.inventoryOrder.count({
        where: { plantId: ctx.plantId, deletedAt: null, closedAt: { gte: inicioJornada() } },
      }),
    ]);
    const ids = data.map((o) => o.id);
    const [totales, punteadas] = ids.length
      ? await Promise.all([
          this.prisma.inventoryOrderItem.groupBy({
            by: ['inventoryOrderId'],
            where: { inventoryOrderId: { in: ids } },
            _count: { _all: true },
            orderBy: { inventoryOrderId: 'asc' },
          }),
          this.prisma.inventoryOrderItem.groupBy({
            by: ['inventoryOrderId'],
            where: { inventoryOrderId: { in: ids }, punteadaAt: { not: null } },
            _count: { _all: true },
            orderBy: { inventoryOrderId: 'asc' },
          }),
        ])
      : [[], []];
    const cuenta = (rows: typeof totales, id: string) =>
      (rows.find((r) => r.inventoryOrderId === id)?._count as { _all: number } | undefined)?._all ?? 0;
    const conteo = (s: DispatchOrderStatus) =>
      (porEstado.find((p) => p.status === s)?._count as { _all: number } | undefined)?._all ?? 0;
    return {
      data: data.map(({ createdBy, ...o }) => ({
        ...o,
        creadaPor: createdBy.fullName,
        canastillas: cuenta(totales, o.id),
        punteadas: cuenta(punteadas, o.id),
      })),
      resumen: {
        activas: conteo(DispatchOrderStatus.activo),
        inactivas: conteo(DispatchOrderStatus.inactivo),
        cerradas: conteo(DispatchOrderStatus.facturado),
        anuladas,
        cerradasHoy,
      },
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  /** Hoja de la O.I.: encabezado y canastillas esperadas (punteadas, pendientes o que ya salieron). */
  async detalle(ctx: AuthContext, id: string) {
    const o = await this.prisma.inventoryOrder.findFirst({
      where: { id, plantId: ctx.plantId },
      include: { productionOrder: opSelect, items: { select: itemSelect } },
    });
    if (!o) throw new NotFoundException('Orden de inventario no encontrada.');
    const ids = [o.createdById, o.closedById, o.deletedById, ...o.items.map((i) => i.punteadaById)].filter(
      (x): x is string => !!x,
    );
    const [usuarios, productos] = await Promise.all([
      this.prisma.appUser.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, fullName: true } }),
      this.productos(o.items),
    ]);
    const nombre = (uid: string | null) => (uid ? (usuarios.find((u) => u.id === uid)?.fullName ?? '—') : null);
    const { items, ...orden } = o;
    const filas = items
      .map((i) => ({ ...this.itemDto(i, productos), punteadaPor: nombre(i.punteadaById) }))
      .sort(
        (a, b) =>
          a.productoCodigo.localeCompare(b.productoCodigo, 'es', { numeric: true }) ||
          a.canastillaNumero - b.canastillaNumero,
      );
    return {
      ...orden,
      creadaPor: nombre(o.createdById),
      cerradaPor: nombre(o.closedById),
      anuladaPor: nombre(o.deletedById),
      items: filas,
    };
  }

  /** Puntea (pistolea) una canastilla de la O.P. de la orden. */
  async puntear(ctx: AuthContext, id: string, codigo: string) {
    const oi = await this.orden(ctx, id);
    if (oi.status !== DispatchOrderStatus.activo) {
      throw new BadRequestException(`La orden ${formatOI(oi.oiNumber)} no está activa.`);
    }
    const selectCanastilla = {
      id: true,
      codigo: true,
      cerradaAt: true,
      productionOrder: { select: { id: true, opNumber: true } },
      despacho: { select: { id: true } },
      traslado: { select: { id: true } },
    } as const;
    let canastilla = await this.prisma.rotuladoCanastilla.findFirst({
      where: { codigo, plantId: ctx.plantId },
      select: selectCanastilla,
    });
    let desdePaquete = false;
    if (!canastilla) {
      // Paquete al vacío: se puntea su canastilla madre (la etiqueta de cierre).
      const paquete = await this.prisma.rotuladoEtiqueta.findFirst({
        where: { codigo, plantId: ctx.plantId, deletedAt: null },
        select: { canastilla: { select: selectCanastilla } },
      });
      if (paquete?.canastilla) {
        canastilla = paquete.canastilla;
        desdePaquete = true;
      } else if (paquete) {
        throw new BadRequestException('El paquete no está en ninguna canastilla: pistolea la etiqueta de la canastilla.');
      }
    }
    if (!canastilla) {
      const tipo = await tipoCodigoBarras(this.prisma, ctx.plantId, codigo);
      throw new BadRequestException(
        tipo === 'pieza'
          ? 'Es la etiqueta de una pieza borrada: pistolea la etiqueta de la canastilla.'
          : tipo
            ? 'El código no es de una canastilla de desposte.'
            : 'Código de barras no encontrado.',
      );
    }
    if (desdePaquete && !canastilla.cerradaAt) {
      throw new BadRequestException('La canastilla madre de este paquete aún no está cerrada.');
    }
    // Mensajes y punteo con el código de la canastilla (no el del paquete).
    codigo = canastilla.codigo ?? codigo;
    if (canastilla.productionOrder.id !== oi.productionOrderId) {
      throw new BadRequestException(
        `La canastilla es de la ${formatOP(canastilla.productionOrder.opNumber)}, no de la orden que se está punteando.`,
      );
    }
    const ahora = new Date();
    const existente = await this.prisma.inventoryOrderItem.findUnique({
      where: { inventoryOrderId_canastillaId: { inventoryOrderId: oi.id, canastillaId: canastilla.id } },
      select: { id: true, punteadaAt: true },
    });
    let itemId: string;
    if (existente) {
      if (existente.punteadaAt) {
        throw new ConflictException(`La canastilla ${codigo} ya fue punteada.`);
      }
      const { count } = await this.prisma.inventoryOrderItem.updateMany({
        where: { id: existente.id, punteadaAt: null },
        data: { punteadaAt: ahora, punteadaById: ctx.userId },
      });
      if (!count) throw new ConflictException(`La canastilla ${codigo} ya fue punteada.`);
      itemId = existente.id;
    } else {
      // Canastilla cerrada después de crear la O.I.: se agrega si sigue en inventario.
      if (!canastilla.cerradaAt || canastilla.despacho || canastilla.traslado) {
        throw new BadRequestException(`La canastilla ${codigo} no está en inventario (abierta, despachada o trasladada).`);
      }
      const nuevo = await this.prisma.inventoryOrderItem.create({
        data: { inventoryOrderId: oi.id, canastillaId: canastilla.id, punteadaAt: ahora, punteadaById: ctx.userId },
        select: { id: true },
      });
      itemId = nuevo.id;
    }
    const item = await this.prisma.inventoryOrderItem.findUniqueOrThrow({ where: { id: itemId }, select: itemSelect });
    const [total, punteadas, productos] = await Promise.all([
      this.prisma.inventoryOrderItem.count({ where: { inventoryOrderId: oi.id } }),
      this.prisma.inventoryOrderItem.count({ where: { inventoryOrderId: oi.id, punteadaAt: { not: null } } }),
      this.productos([item]),
    ]);
    return { item: this.itemDto(item, productos), total, punteadas };
  }

  /** Quita el punteo de una canastilla (vuelve a pendiente). */
  async quitarPunteo(ctx: AuthContext, id: string, itemId: string) {
    const oi = await this.orden(ctx, id);
    if (oi.status !== DispatchOrderStatus.activo) {
      throw new BadRequestException(`La orden ${formatOI(oi.oiNumber)} no está activa.`);
    }
    const { count } = await this.prisma.inventoryOrderItem.updateMany({
      where: { id: itemId, inventoryOrderId: oi.id },
      data: { punteadaAt: null, punteadaById: null },
    });
    if (!count) throw new NotFoundException('Canastilla no encontrada en la orden.');
    return { ok: true };
  }

  /** Cierra la O.I.; las canastillas sin puntear quedan registradas como faltantes. */
  async cerrar(ctx: AuthContext, id: string) {
    const oi = await this.orden(ctx, id);
    if (oi.status === DispatchOrderStatus.facturado) throw new BadRequestException('La orden ya está cerrada.');
    await this.prisma.inventoryOrder.update({
      where: { id: oi.id },
      data: { status: DispatchOrderStatus.facturado, closedAt: new Date(), closedById: ctx.userId },
    });
    const faltantes = await this.prisma.inventoryOrderItem.count({ where: { inventoryOrderId: oi.id, punteadaAt: null } });
    return { ok: true, faltantes };
  }

  async anular(ctx: AuthContext, id: string, dto: AnularInventoryOrderDto) {
    const oi = await this.orden(ctx, id);
    if (oi.status === DispatchOrderStatus.facturado) {
      throw new BadRequestException('La orden está cerrada: reábrela antes de anularla.');
    }
    const supervisorId = await verificarPinSupervisor(this.prisma, ctx.plantId, dto.pin);
    await this.prisma.inventoryOrder.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        deletedById: supervisorId,
        motivoAnulacion: dto.motivo.trim(),
        status: DispatchOrderStatus.inactivo,
      },
    });
    return { ok: true };
  }

  async reabrir(ctx: AuthContext, id: string, pin: string) {
    const oi = await this.orden(ctx, id);
    if (oi.status !== DispatchOrderStatus.facturado) throw new BadRequestException('La orden no está cerrada.');
    await verificarPinSupervisor(this.prisma, ctx.plantId, pin);
    const otra = await this.prisma.inventoryOrder.findFirst({
      where: {
        productionOrderId: oi.productionOrderId,
        id: { not: oi.id },
        deletedAt: null,
        status: { not: DispatchOrderStatus.facturado },
      },
      select: { oiNumber: true },
    });
    if (otra) {
      throw new ConflictException(`La orden de producción ya tiene la ${formatOI(otra.oiNumber)} abierta.`);
    }
    await this.prisma.inventoryOrder.update({
      where: { id },
      data: { status: DispatchOrderStatus.activo, closedAt: null, closedById: null },
    });
    return { ok: true };
  }

  private async orden(ctx: AuthContext, id: string) {
    const oi = await this.prisma.inventoryOrder.findFirst({
      where: { id, plantId: ctx.plantId, deletedAt: null },
      select: { id: true, oiNumber: true, status: true, productionOrderId: true },
    });
    if (!oi) throw new NotFoundException('Orden de inventario no encontrada.');
    return oi;
  }

  private async productos(items: ItemRow[]) {
    const ids = [...new Set(items.map((i) => i.canastilla.productId))];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, codigo: true, nombre: true },
    });
    return new Map(rows.map((p) => [p.id, p]));
  }

  private itemDto(i: ItemRow, productos: Map<string, { codigo: string; nombre: string }>) {
    const c = i.canastilla;
    const p = productos.get(c.productId);
    const salida = c.despacho
      ? `DC${c.despacho.canalDispatchOrder.dcNumber}`
      : c.traslado
        ? `OT${c.traslado.transferOrder.otNumber}`
        : null;
    return {
      id: i.id,
      canastillaId: c.id,
      codigo: c.codigo ?? '',
      canastillaNumero: c.numero,
      productoCodigo: p?.codigo ?? '',
      productoNombre: p?.nombre ?? '',
      tienda: `${c.tienda.codigo} - ${c.tienda.nombre}`,
      unds: c.unds ?? 0,
      netoKg: Number(c.netoKg ?? 0),
      punteadaAt: i.punteadaAt,
      estado: i.punteadaAt ? ('punteada' as const) : salida ? ('salio' as const) : ('pendiente' as const),
      salida,
    };
  }
}
