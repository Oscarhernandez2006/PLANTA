import { Test } from '@nestjs/testing';
import { CanalDispatchType, DispatchOrderStatus, UserRole } from '@prisma/client';
import type { AuthContext } from '../../common/auth/auth-context';
import { PrismaService } from '../../prisma/prisma.service';
import { CanalDispatchOrderService } from './canal-dispatch-order.service';
import { DespachoPostaService } from './despacho-posta.service';
import { RemisionService } from './remision.service';
import { PickingService } from '../picking/picking.service';
import { TransferOrderService } from '../transfer-order/transfer-order.service';
import { GuiaTransporteService } from '../guia-transporte/guia-transporte.service';

const ctx: AuthContext = { plantId: 'planta', userId: 'usuario', role: UserRole.admin };
const tienda = { id: 'tienda', codigo: '001', nombre: 'CENTRO', direccion: 'CALLE 10', ciudad: 'BOGOTA' };

async function servicios(tiendaId: string | null = tienda.id, tipo: CanalDispatchType = 'posta') {
  const db = {
    cliente: { findFirst: jest.fn().mockResolvedValue({ id: 'cliente' }) },
    clienteTienda: { findFirst: jest.fn().mockResolvedValue(tienda) },
    canalDispatchOrder: {
      aggregate: jest.fn().mockResolvedValue({ _max: { dcNumber: 7 } }),
      create: jest.fn().mockImplementation(async ({ data }) => ({ ...data, tienda: data.tiendaId ? tienda : null })),
      findFirst: jest.fn().mockResolvedValue({
        id: 'dc', dcNumber: 8, clienteId: 'cliente', tiendaId, tipo, status: DispatchOrderStatus.activo,
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    canalDispatchOrderItem: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
    canalReceiptItem: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
    dispatchProductItem: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation(async ({ data }) => ({
        ...data, id: 'item', createdAt: new Date(), product: { codigo: 'P1', nombre: 'CARNE' },
      })),
    },
    picking: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn(), count: jest.fn().mockResolvedValue(0) },
    pickingItem: { count: jest.fn().mockResolvedValue(0), findFirst: jest.fn() },
    postaReceiptItem: { findFirst: jest.fn().mockResolvedValue({
      id: 'rp-item', codigo: 1, barcodeExterno: null, netoKg: 10, taraKg: 1, piezas: 1, lote: 'L1', productId: 'producto',
      product: { codigo: 'P1', nombre: 'CARNE' },
      receiptOrder: { status: DispatchOrderStatus.facturado, bodegaId: 'bodega', clienteId: 'cliente' },
      despacho: null,
    }), findMany: jest.fn().mockResolvedValue([]) },
    arrume: { findFirst: jest.fn().mockResolvedValue(null), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    appUser: { findUnique: jest.fn().mockResolvedValue({ active: true, accesoTotal: true, modulos: [] }) },
    guiaTransporte: { findFirst: jest.fn() },
    $executeRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation(async (callback) => callback(db));
  const module = await Test.createTestingModule({
    providers: [
      CanalDispatchOrderService, DespachoPostaService, PickingService, RemisionService, GuiaTransporteService,
      { provide: PrismaService, useValue: db },
      { provide: TransferOrderService, useValue: {} },
    ],
  }).compile();
  return {
    db,
    ordenes: module.get(CanalDispatchOrderService),
    posta: module.get(DespachoPostaService),
    picking: module.get(PickingService),
    remision: module.get(RemisionService),
    guias: module.get(GuiaTransporteService),
  };
}

describe('Despacho directo por tienda', () => {
  it.each<CanalDispatchType>(['caliente', 'frio', 'posta'])('guarda la tienda en la orden %s', async (tipo) => {
    const { db, ordenes } = await servicios();
    const creada = await ordenes.create(ctx, {
      tipo, clienteId: 'cliente', tiendaId: tienda.id, registrationDate: '2026-12-06', processDate: '2026-12-06',
    });
    expect(db.clienteTienda.findFirst).toHaveBeenCalledWith({
      where: { id: tienda.id, clienteId: 'cliente', active: true }, select: { id: true },
    });
    expect(creada).toMatchObject({ tipo, dcNumber: 8, tiendaId: tienda.id, tienda });
    expect(db.picking.create).not.toHaveBeenCalled();
  });

  it('rechaza una tienda ajena o inactiva sin crear la orden', async () => {
    const { db, ordenes } = await servicios();
    db.clienteTienda.findFirst.mockResolvedValue(null);
    await expect(ordenes.create(ctx, {
      tipo: 'posta', clienteId: 'cliente', tiendaId: 'otra', registrationDate: '2026-12-06', processDate: '2026-12-06',
    })).rejects.toThrow('La tienda no pertenece al cliente o está inactiva.');
    expect(db.canalDispatchOrder.create).not.toHaveBeenCalled();
  });

  it('sin tienda mantiene la orden general', async () => {
    const { db, ordenes } = await servicios(null);
    const creada = await ordenes.create(ctx, {
      tipo: 'posta', clienteId: 'cliente', registrationDate: '2026-12-06', processDate: '2026-12-06',
    });
    expect(creada).toMatchObject({ tiendaId: null, tienda: null });
    expect(db.clienteTienda.findFirst).not.toHaveBeenCalled();
  });

  it('impide crear pre-órdenes para carga directa', async () => {
    const { db, picking } = await servicios();
    await expect(picking.crearPreorden(ctx, 'posta', 'dc', { lineas: [] }))
      .rejects.toThrow('se carga directamente por tienda y no tiene picking');
    expect(db.picking.create).not.toHaveBeenCalled();
  });

  it('registra productos RP sin elegir pre-orden y sin validar picking', async () => {
    const { db, posta } = await servicios();
    await posta.registrarVarios(ctx, 'dc', [{ codigo: 'RP1-01', pesoKg: 11, taraKg: 1 }], { validarPicking: true });
    expect(db.dispatchProductItem.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ canalDispatchOrderId: 'dc', pickingId: null, netoKg: 10 }),
    }));
    expect(db.picking.findMany).not.toHaveBeenCalled();
    expect(db.pickingItem.count).not.toHaveBeenCalled();
  });

  it('reconoce el barcode de la etiqueta externa (25622-2011) y lo registra con ese código', async () => {
    const { db, posta } = await servicios();
    db.postaReceiptItem.findMany.mockResolvedValue([{ codigo: 7, despacho: null, receiptOrder: { receiptNumber: 1 } }]);
    db.postaReceiptItem.findFirst.mockResolvedValue({
      id: 'rp-item', codigo: 7, barcodeExterno: '25622-2011', netoKg: 16.2, taraKg: 0, piezas: 1, lote: '25622', productId: 'producto',
      product: { codigo: '12087', nombre: 'BOLA DE PIERNA' },
      receiptOrder: { status: DispatchOrderStatus.facturado, bodegaId: 'bodega', clienteId: 'cliente' },
      despacho: null,
    });
    const info = await posta.buscar(ctx, 'dc', '25622-2011');
    expect(db.postaReceiptItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ barcodeExterno: '25622-2011' }),
    }));
    expect(db.postaReceiptItem.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ codigo: 7, receiptOrder: expect.objectContaining({ receiptNumber: 1 }) }),
    }));
    expect(info).toMatchObject({ codigo: '25622-2011', postaItemId: 'rp-item', pieza: 7, lote: '25622', netoEtiquetaKg: 16.2 });
    // Pistolear el rótulo RP del mismo producto da el mismo código visible, sin buscar por barcode externo.
    db.postaReceiptItem.findMany.mockClear();
    expect(await posta.buscar(ctx, 'dc', 'RP1-07')).toMatchObject({ codigo: '25622-2011', postaItemId: 'rp-item' });
    expect(db.postaReceiptItem.findMany).not.toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ barcodeExterno: expect.anything() }),
    }));
  });

  it('quita una etiqueta de un arrume ya confirmado sin reabrirlo y avisa', async () => {
    const { db, posta } = await servicios();
    const items = db.dispatchProductItem as typeof db.dispatchProductItem & { findFirst: jest.Mock; delete: jest.Mock };
    const arrume = db.arrume as typeof db.arrume & { count: jest.Mock; update: jest.Mock };
    Object.assign(items, { findFirst: jest.fn().mockResolvedValue({
      id: 'item', codigo: '25622-2011', canalDispatchOrderId: 'dc', canalDispatchOrder: { status: DispatchOrderStatus.activo },
      arrume: { id: 'arrume', terminadoAt: new Date(), createdAt: new Date('2026-12-07T01:00:00Z') },
    }), delete: jest.fn().mockResolvedValue({}) });
    Object.assign(arrume, { count: jest.fn().mockResolvedValue(2), update: jest.fn() });
    const r = await posta.quitar(ctx, 'item');
    expect(r.ok).toBe(true);
    expect(r.advertencia).toContain('arrume N.º 2');
    expect(items.delete).toHaveBeenCalledWith({ where: { id: 'item' } });
    expect(arrume.update).not.toHaveBeenCalled();
  });

  it('quitar una etiqueta del arrume abierto no genera advertencia', async () => {
    const { db, posta } = await servicios();
    Object.assign(db.dispatchProductItem, { findFirst: jest.fn().mockResolvedValue({
      id: 'item', codigo: 'X', canalDispatchOrderId: 'dc', canalDispatchOrder: { status: DispatchOrderStatus.activo },
      arrume: { id: 'arrume', terminadoAt: null, createdAt: new Date() },
    }), delete: jest.fn().mockResolvedValue({}) });
    await expect(posta.quitar(ctx, 'item')).resolves.toEqual({ ok: true, advertencia: null });
  });

  it('un código con forma de presinto que no es de ningún producto recibido sigue rechazándose como canal', async () => {
    const { posta } = await servicios();
    await expect(posta.buscar(ctx, 'dc', '99999-0001')).rejects.toThrow('Las canales no se despachan en Despacho Posta');
    await expect(posta.buscar(ctx, 'dc', 'ABC')).rejects.toThrow('Código de barras no válido.');
  });

  it('cierra aunque haya un arrume abierto sin canastillas: lo descarta', async () => {
    const { db, ordenes } = await servicios();
    db.arrume.findFirst.mockResolvedValue({
      id: 'vacio', canalDispatchOrderId: 'dc', transferOrderId: null, pesoBrutoKg: 572, taraCanastillaKg: 0, taraEstibaKg: 0,
      terminadoAt: null, createdAt: new Date(), despachoItems: [], trasladoItems: [],
    });
    await expect(ordenes.cerrar(ctx, 'dc', {})).resolves.toMatchObject({ ok: true });
    expect(db.arrume.deleteMany).toHaveBeenCalledWith({ where: { id: 'vacio', terminadoAt: null } });
  });

  it('no cierra con un arrume abierto que sí tiene canastillas sin confirmar', async () => {
    const { db, ordenes } = await servicios();
    db.arrume.findFirst.mockResolvedValue({
      id: 'a', canalDispatchOrderId: 'dc', transferOrderId: null, pesoBrutoKg: 100, taraCanastillaKg: 0, taraEstibaKg: 0,
      terminadoAt: null, createdAt: new Date(),
      despachoItems: [{ id: 'i', codigo: 'X', unds: 1, netoEtiquetaKg: 10, taraKg: 0, createdAt: new Date(), product: { codigo: 'P', nombre: 'P' } }],
      trasladoItems: [],
    });
    await expect(ordenes.cerrar(ctx, 'dc', {})).rejects.toThrow('1 canastilla(s) sin confirmar');
    expect(db.arrume.deleteMany).not.toHaveBeenCalled();
    expect(db.canalDispatchOrder.updateMany).not.toHaveBeenCalled();
  });

  it('cierra con una remisión, sin comprobar pre-órdenes ni pedir PIN', async () => {
    const { db, ordenes } = await servicios();
    await expect(ordenes.cerrar(ctx, 'dc', {})).resolves.toMatchObject({ ok: true, remisiones: 1 });
    expect(db.picking.findMany).not.toHaveBeenCalled();
    expect(db.arrume.findFirst).toHaveBeenCalled();
    expect(db.canalDispatchOrder.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: DispatchOrderStatus.facturado, puntoEnvioId: null }),
    }));
  });

  it('sin tienda conserva la validación de pre-órdenes al cerrar', async () => {
    const { db, ordenes } = await servicios(null);
    db.picking.findMany.mockResolvedValue([{
      id: 'preorden', ocNumero: 'OC1', tiendaCodigo: '001', tiendaNombre: 'CENTRO', despachoItems: [],
      lineas: [{ productId: 'P1', kgPedidos: 10 }], items: [],
    }]);
    await expect(ordenes.cerrar(ctx, 'dc', {})).rejects.toThrow('sin alistar al 100 %');
    expect(db.canalDispatchOrder.updateMany).not.toHaveBeenCalled();
  });

  it('no permite cambiar el destino directo al cerrar', async () => {
    const { db, ordenes } = await servicios();
    await expect(ordenes.cerrar(ctx, 'dc', { puntoEnvioId: 'otro-destino' })).rejects.toThrow('no admite otro destino');
    expect(db.canalDispatchOrder.updateMany).not.toHaveBeenCalled();
  });

  it.each<CanalDispatchType>(['caliente', 'frio', 'posta'])('incluye cliente, tienda y dirección en los datos de ambos documentos (%s)', async (tipo) => {
    const { db, remision } = await servicios(tienda.id, tipo);
    db.canalDispatchOrder.findFirst.mockResolvedValue({
      id: 'dc', dcNumber: 8, tipo, status: DispatchOrderStatus.facturado,
      clienteId: 'cliente', tienda, processDate: new Date('2026-12-06'), updatedAt: new Date('2026-12-06'), cerradaAt: null,
      plant: { legalName: 'PLANTA', invimaRegistry: '466BD' },
      cliente: { concepto: 'CLIENTE', nit: '123', direccion: 'SEDE', ciudad: 'SEDE', telefono: '123', celular: null },
      puntoEnvio: null, guiaTransporte: null, createdBy: { fullName: 'OPERARIO' },
    });
    const documento = await remision.remision(ctx, 'dc');
    expect(documento).toMatchObject({
      pickingId: null, cliente: { razonSocial: 'CLIENTE', nit: '123' },
      destino: { razonSocial: 'CLIENTE', direccion: 'CALLE 10', municipio: 'BOGOTA',
        tienda: { codigo: '001', nombre: 'CENTRO', ocNumero: null } },
    });
    const listado = await remision.remisiones(ctx, 'dc');
    expect(listado[0]).toMatchObject({ pickingId: null, destino: 'CLIENTE · 001 - CENTRO', tienda });
  });

  it('la guía asociada y las remisiones pendientes muestran la tienda sin convertirla en picking', async () => {
    const { db, guias } = await servicios();
    const despacho = {
      id: 'dc', dcNumber: 8, tipo: 'posta', status: DispatchOrderStatus.facturado,
      cliente: { concepto: 'CLIENTE' }, tienda, puntoEnvio: null, pickings: [],
      cerradaAt: new Date('2026-12-06'), updatedAt: new Date('2026-12-06'),
    };
    db.guiaTransporte.findFirst.mockResolvedValue({
      id: 'guia', numero: 1, fecha: new Date('2026-12-06'), despachos: [despacho], remisiones: [],
    });
    expect((await guias.uno(ctx, 'guia')).despachos[0]).toMatchObject({
      cliente: 'CLIENTE', tienda, tiendas: [],
    });
    Object.assign(db.canalDispatchOrder, { findMany: jest.fn().mockResolvedValue([despacho]) });
    expect((await guias.remisionesSinGuia(ctx))[0]).toMatchObject({
      cliente: 'CLIENTE', tienda, tiendas: [],
    });
  });
});
