import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DispatchOrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthContext } from '../../common/auth/auth-context';
import { verificarPinSupervisor } from '../../common/auth/supervisor-pin';
import { CreateCanalReceiptDto } from './dto/create-canal-receipt.dto';
import { CreateCanalReceiptItemDto } from './dto/create-canal-receipt-item.dto';
import { ImportarDespachoExternoDto } from './dto/importar-despacho.dto';
import { QueryCanalReceiptDto } from './dto/query-canal-receipt.dto';
import { bodegaParaCerrar, destinoRecibo } from './recibo-destino';
import { normalizarBarcode } from './recibo-despacho';

const clientSelect = {
  select: { id: true, nit: true, concepto: true },
} as const;
const bodegaSelect = { select: { id: true, code: true, nombre: true } } as const;
const documentoSelect = {
  id: true,
  numeroDespacho: true,
  nombreArchivo: true,
  canales: true,
  pesoKg: true,
  createdAt: true,
} as const;
const MAX_DOCUMENTO_BYTES = 15 * 1024 * 1024;

@Injectable()
export class CanalReceiptService {
  constructor(private readonly prisma: PrismaService) {}

  /** Próximo número de recibo (solo previsualización; el definitivo se asigna al guardar). */
  async nextNumber(ctx: AuthContext) {
    const agg = await this.prisma.canalReceiptOrder.aggregate({
      _max: { receiptNumber: true },
      where: { plantId: ctx.plantId },
    });
    return { next: (agg._max.receiptNumber ?? 0) + 1 };
  }

  async create(ctx: AuthContext, dto: CreateCanalReceiptDto) {
    const cliente = await this.prisma.cliente.findFirst({
      where: { id: dto.clienteId, active: true },
      select: { id: true },
    });
    if (!cliente) throw new BadRequestException('El cliente no existe o está inactivo. Créalo primero en Clientes.');
    return this.prisma.$transaction(async (tx) => {
      // Serializa la numeración por planta.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ctx.plantId}:canal-receipt`}))`;
      const agg = await tx.canalReceiptOrder.aggregate({
        _max: { receiptNumber: true },
        where: { plantId: ctx.plantId },
      });
      const receiptNumber = (agg._max.receiptNumber ?? 0) + 1;

      return tx.canalReceiptOrder.create({
        data: {
          plantId: ctx.plantId,
          receiptNumber,
          registrationDate: new Date(dto.registrationDate),
          processDate: new Date(dto.processDate),
          clienteId: dto.clienteId,
          status: dto.status ?? DispatchOrderStatus.activo,
          createdById: ctx.userId,
        },
        include: { cliente: clientSelect, bodega: bodegaSelect },
      });
    });
  }

  async findAll(ctx: AuthContext, query: QueryCanalReceiptDto) {
    const where: Prisma.CanalReceiptOrderWhereInput = {
      plantId: ctx.plantId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.canalReceiptOrder.count({ where }),
      this.prisma.canalReceiptOrder.findMany({
        where,
        orderBy: { receiptNumber: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { cliente: clientSelect, bodega: bodegaSelect, items: { select: { pesoKg: true } } },
      }),
    ]);
    // Resumen por orden: canales recibidas y kilos.
    const data = rows.map(({ items, ...o }) => ({
      ...o,
      piezas: items.length,
      kg: Math.round(items.reduce((s, i) => s + Number(i.pesoKg), 0) * 100) / 100,
    }));

    return {
      data,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  async findOne(ctx: AuthContext, id: string) {
    const order = await this.prisma.canalReceiptOrder.findFirst({
      where: { id, plantId: ctx.plantId, deletedAt: null },
      include: { cliente: clientSelect, bodega: bodegaSelect },
    });
    if (!order) throw new NotFoundException('Recibo de canal no encontrado.');
    return order;
  }

  // ---- Canales pesados (items) de una orden de recibo ----

  async items(ctx: AuthContext, orderId: string) {
    await this.findOne(ctx, orderId);
    return this.prisma.canalReceiptItem.findMany({
      where: { receiptOrderId: orderId },
      orderBy: { codigo: 'asc' },
    });
  }

  async addItem(
    ctx: AuthContext,
    orderId: string,
    dto: CreateCanalReceiptItemDto,
  ) {
    const order = await this.findOne(ctx, orderId);
    if (order.status !== DispatchOrderStatus.activo) {
      throw new BadRequestException('La orden de recibo está cerrada: no recibe más canales.');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orderId}:canal-item`}))`;
      const agg = await tx.canalReceiptItem.aggregate({
        _max: { codigo: true },
        where: { receiptOrderId: orderId },
      });
      const codigo = (agg._max.codigo ?? 0) + 1;
      return tx.canalReceiptItem.create({
        data: {
          receiptOrderId: orderId,
          plantId: ctx.plantId,
          codigo,
          cava: dto.cava,
          pesoKg: new Prisma.Decimal(dto.pesoKg),
          guia: dto.guia.trim(),
          lote: dto.lote.trim(),
          identificacion: dto.identificacion.trim(),
          createdById: ctx.userId,
        },
      });
    });
  }

  /** Elimina una canal recibida; lo autoriza un supervisor con su PIN. */
  async deleteItem(ctx: AuthContext, itemId: string, pin: string) {
    const item = await this.prisma.canalReceiptItem.findFirst({
      where: { id: itemId, plantId: ctx.plantId },
      select: { id: true, receiptOrder: { select: { status: true } } },
    });
    if (!item) throw new NotFoundException('Registro no encontrado.');
    if (item.receiptOrder.status !== DispatchOrderStatus.activo) {
      throw new BadRequestException('La orden de recibo está cerrada: no se pueden eliminar canales.');
    }
    await verificarPinSupervisor(this.prisma, ctx.plantId, pin);
    await this.prisma.canalReceiptItem.delete({ where: { id: itemId } });
    return { ok: true };
  }

  /** Cliente y bodegas a las que puede entrar lo recibido (o por qué aún no se puede cerrar). */
  async destino(ctx: AuthContext, id: string) {
    const order = await this.findOne(ctx, id);
    return destinoRecibo(this.prisma, order.clienteId);
  }

  /**
   * Cierra la orden con el PIN de un supervisor: lo recibido entra al inventario en la bodega
   * del cliente (queda registrado quién y cuándo).
   */
  async cerrar(ctx: AuthContext, id: string, pin: string, bodegaId?: string) {
    const order = await this.findOne(ctx, id);
    if (order.status !== DispatchOrderStatus.activo) {
      throw new BadRequestException('La orden de recibo ya está cerrada.');
    }
    const piezas = await this.prisma.canalReceiptItem.count({ where: { receiptOrderId: id } });
    if (!piezas) throw new BadRequestException('La orden no tiene canales recibidas; no hay nada que cerrar.');
    const bodega = await bodegaParaCerrar(this.prisma, order.clienteId, bodegaId);
    const supervisorId = await verificarPinSupervisor(this.prisma, ctx.plantId, pin);
    await this.prisma.canalReceiptOrder.update({
      where: { id },
      data: { status: DispatchOrderStatus.facturado, cerradaAt: new Date(), cerradaById: supervisorId, bodegaId: bodega },
    });
    return { ok: true };
  }

  // ---- Despachos externos cargados desde Excel (con su vista previa en PDF) ----

  /**
   * Carga las canales del Excel de un despacho de otro software: entran a la cava y bodega
   * elegidas con su barcode original (se pistolean con él) y se guarda el PDF del documento.
   */
  async importarDespacho(ctx: AuthContext, orderId: string, dto: ImportarDespachoExternoDto) {
    const order = await this.findOne(ctx, orderId);
    if (order.status !== DispatchOrderStatus.activo) {
      throw new BadRequestException('La orden de recibo está cerrada: no recibe más canales.');
    }
    const destino = await destinoRecibo(this.prisma, order.clienteId);
    if (!destino.ok) throw new BadRequestException(destino.mensaje);
    if (!destino.bodegas.some((b) => b.id === dto.bodegaId)) {
      throw new BadRequestException('La bodega elegida no es del cliente o está inactiva.');
    }

    const filas = dto.filas.map((f) => ({ ...f, barcode: normalizarBarcode(f.barcode) }));
    const vistos = new Set<string>();
    const repetidos = new Set<string>();
    for (const f of filas) (vistos.has(f.barcode) ? repetidos : vistos).add(f.barcode);
    if (repetidos.size) {
      throw new BadRequestException(`El Excel trae barcodes repetidos: ${[...repetidos].slice(0, 10).join(', ')}.`);
    }

    const pdf = Buffer.from(dto.pdfBase64, 'base64');
    const excel = dto.excelBase64 ? Buffer.from(dto.excelBase64, 'base64') : null;
    if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new BadRequestException('La vista previa en PDF no es válida.');
    }
    if (pdf.length + (excel?.length ?? 0) > MAX_DOCUMENTO_BYTES) {
      throw new BadRequestException('El documento es demasiado grande.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ctx.plantId}:canal-externa`}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orderId}:canal-item`}))`;

      // Un barcode no puede estar dos veces en planta.
      const enPlanta = await tx.canalReceiptItem.findMany({
        where: {
          plantId: ctx.plantId,
          barcodeExterno: { in: [...vistos] },
          dispatchOrderId: null,
          canalDispatchOrderId: null,
          receiptOrder: { deletedAt: null },
        },
        select: { barcodeExterno: true, receiptOrder: { select: { receiptNumber: true } } },
        take: 10,
      });
      if (enPlanta.length) {
        throw new ConflictException(
          `Estas canales ya están cargadas y siguen en planta: ${enPlanta
            .map((i) => `${i.barcodeExterno} (RC${i.receiptOrder.receiptNumber})`)
            .join(', ')}.`,
        );
      }

      const agg = await tx.canalReceiptItem.aggregate({ _max: { codigo: true }, where: { receiptOrderId: orderId } });
      const inicio = (agg._max.codigo ?? 0) + 1;
      const pesoKg = Math.round(filas.reduce((s, f) => s + f.pesoKg, 0) * 100) / 100;
      const documento = await tx.canalReceiptDocumento.create({
        data: {
          plantId: ctx.plantId,
          receiptOrderId: orderId,
          numeroDespacho: dto.numeroDespacho?.trim() || null,
          nombreArchivo: dto.nombreArchivo.trim(),
          canales: filas.length,
          pesoKg: new Prisma.Decimal(pesoKg),
          pdf,
          excel,
          createdById: ctx.userId,
        },
        select: documentoSelect,
      });
      await tx.canalReceiptItem.createMany({
        data: filas.map((f, n) => ({
          receiptOrderId: orderId,
          plantId: ctx.plantId,
          codigo: inicio + n,
          cava: dto.cava,
          bodegaId: dto.bodegaId,
          pesoKg: new Prisma.Decimal(f.pesoKg),
          guia: f.orden?.trim() || dto.numeroDespacho?.trim() || null,
          lote: f.lote?.trim() || null,
          identificacion: f.identificacion?.trim() || null,
          documentoId: documento.id,
          barcodeExterno: f.barcode,
          productoExterno: f.producto?.trim() || null,
          fechaBeneficio: f.fechaBeneficio ? new Date(f.fechaBeneficio.slice(0, 10)) : null,
          createdById: ctx.userId,
        })),
      });
      return documento;
    });
  }

  async documentos(ctx: AuthContext, orderId: string) {
    await this.findOne(ctx, orderId);
    return this.prisma.canalReceiptDocumento.findMany({
      where: { receiptOrderId: orderId, plantId: ctx.plantId },
      orderBy: { createdAt: 'asc' },
      select: documentoSelect,
    });
  }

  async documentoPdf(ctx: AuthContext, documentoId: string) {
    const d = await this.prisma.canalReceiptDocumento.findFirst({
      where: { id: documentoId, plantId: ctx.plantId },
      select: { pdf: true, nombreArchivo: true, numeroDespacho: true },
    });
    if (!d) throw new NotFoundException('Documento no encontrado.');
    const base = d.numeroDespacho ? `despacho-${d.numeroDespacho}` : d.nombreArchivo.replace(/\.[^.]+$/, '');
    return { pdf: Buffer.from(d.pdf), nombre: `${base.replace(/[^\w.-]+/g, '_')}.pdf` };
  }

  /** Quita un despacho cargado por error (sus canales y el PDF); lo autoriza un supervisor. */
  async eliminarDocumento(ctx: AuthContext, documentoId: string, pin: string) {
    const d = await this.prisma.canalReceiptDocumento.findFirst({
      where: { id: documentoId, plantId: ctx.plantId },
      select: { id: true, receiptOrder: { select: { status: true, deletedAt: true } } },
    });
    if (!d || d.receiptOrder.deletedAt) throw new NotFoundException('Documento no encontrado.');
    if (d.receiptOrder.status !== DispatchOrderStatus.activo) {
      throw new BadRequestException('La orden de recibo está cerrada: no se pueden quitar canales.');
    }
    await verificarPinSupervisor(this.prisma, ctx.plantId, pin);
    await this.prisma.$transaction(async (tx) => {
      const salieron = await tx.canalReceiptItem.count({
        where: { documentoId, OR: [{ dispatchOrderId: { not: null } }, { canalDispatchOrderId: { not: null } }] },
      });
      if (salieron) throw new BadRequestException('Algunas canales de este despacho ya están en una orden de despacho.');
      await tx.canalReceiptItem.deleteMany({ where: { documentoId } });
      await tx.canalReceiptDocumento.delete({ where: { id: documentoId } });
    });
    return { ok: true };
  }

  /** Deja constancia de la reimpresión del rótulo de una canal. */
  async registrarReimpresion(ctx: AuthContext, itemId: string, estacion?: string) {
    const item = await this.prisma.canalReceiptItem.findFirst({
      where: { id: itemId, plantId: ctx.plantId },
      select: { id: true, receiptOrderId: true },
    });
    if (!item) throw new NotFoundException('Registro no encontrado.');
    await this.prisma.canalReceiptReimpresion.create({
      data: {
        plantId: ctx.plantId,
        receiptOrderId: item.receiptOrderId,
        itemId: item.id,
        estacion: estacion ?? null,
        userId: ctx.userId,
      },
    });
    return { ok: true };
  }
}
