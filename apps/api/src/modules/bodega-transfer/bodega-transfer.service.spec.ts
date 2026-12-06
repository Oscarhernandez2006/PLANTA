import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BodegaTransferService } from './bodega-transfer.service';
import { CanalesBodegaService } from './canales-bodega.service';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { TipoInventarioBodegaDto } from './bodega-transfer.dto';

describe('fechas de las etiquetas para traslado entre bodegas', () => {
  const db = new PrismaService();
  const service = new BodegaTransferService(db, new CanalesBodegaService(db));

  afterAll(async () => {
    jest.restoreAllMocks();
    await db.$disconnect();
  });

  it('devuelve las fechas del lote sin desplazar el día y conserva vencimientos desconocidos', async () => {
    const base = {
      id: 'etiqueta', codigo: '25683-8045', pieza: 8045, netoKg: 15.6,
      createdAt: new Date('2026-12-02T18:00:00Z'),
      fechaSacrificio: new Date('2026-11-27T00:00:00Z'),
      fechaEmpaque: new Date('2026-12-02T00:00:00Z'),
      productionOrder: { id: 'orden', opNumber: 25683 },
      product: { id: 'producto', codigo: '101', nombre: 'Producto' },
      tienda: { codigo: '01', nombre: 'Tienda' },
      canastilla: null,
    };
    const consultar = jest.spyOn(db.rotuladoEtiqueta, 'findMany').mockImplementation(
      jest.fn().mockResolvedValue([
        { ...base, fechaVencimiento: new Date('2026-12-12T00:00:00Z') },
        { ...base, id: 'sin-fecha', fechaVencimiento: null },
      ]),
    );

    const filas = await service.etiquetasProducto(
      { plantId: 'planta', userId: 'usuario', role: UserRole.admin },
      'cliente', 'producto', 'bodega',
    );

    expect(consultar).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        plantId: 'planta', productId: 'producto', bodegaId: 'bodega',
        productionOrder: { deletedAt: null }, bodega: { clienteId: 'cliente' },
      }),
      select: expect.objectContaining({ fechaSacrificio: true, fechaEmpaque: true, fechaVencimiento: true }),
    }));
    expect(filas).toEqual([
      expect.objectContaining({
        fechaSacrificio: '2026-11-27', fechaProduccion: '2026-12-02',
        fechaVencimiento: '2026-12-12', opNumber: 25683, netoKg: 15.6,
      }),
      expect.objectContaining({ id: 'sin-fecha', fechaVencimiento: null }),
    ]);
  });

  it('permite consultar todo el cliente sin incluir etiquetas sin bodega', async () => {
    const consultar = jest.spyOn(db.rotuladoEtiqueta, 'findMany').mockResolvedValue([]);
    await service.etiquetasProducto(
      { plantId: 'planta', userId: 'usuario', role: UserRole.admin }, 'cliente',
    );
    expect(consultar).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ bodegaId: { not: null }, plantId: 'planta', productId: undefined }),
    }));
  });
});

describe('movimientos de productos de varias bodegas', () => {
  const db = new PrismaService();
  const service = new BodegaTransferService(db, new CanalesBodegaService(db));
  const ctx = { plantId: 'planta', userId: 'usuario', role: UserRole.admin };
  const movimientos = [
    { origenBodegaId: 'b1', destinoBodegaId: 'destino', etiquetaIds: ['e1'] },
    { origenBodegaId: 'b2', destinoBodegaId: 'destino', etiquetaIds: ['e2'] },
  ];

  function preparar() {
    const transaccion = jest.spyOn(db, '$transaction').mockImplementation(jest.fn(
      async (work: (tx: Prisma.TransactionClient) => Promise<unknown>) => work(db),
    ));
    jest.spyOn(db.bodega, 'findUnique').mockImplementation(jest.fn().mockImplementation(async ({ where }: Prisma.BodegaFindUniqueArgs) => ({
      id: where.id, clienteId: 'cliente', nombre: where.id, active: true, cliente: { concepto: 'CLIENTE' },
    })));
    const etiquetas = jest.spyOn(db.rotuladoEtiqueta, 'findMany').mockImplementation(jest.fn().mockImplementation(
      async () => [{
        id: 'etiqueta', codigo: 'etiqueta', pieza: 1, netoKg: new Prisma.Decimal(10),
        canastillaId: 'canastilla', product: { codigo: '101', nombre: 'Producto' }, tienda: { codigo: '01', nombre: 'Tienda' },
      }],
    ));
    jest.spyOn(db.rotuladoEtiqueta, 'count').mockResolvedValue(1);
    let numero = 0;
    jest.spyOn(db.bodegaTransfer, 'aggregate').mockImplementation(jest.fn().mockImplementation(async () => ({ _max: { tbbNumber: numero } })));
    const crear = jest.spyOn(db.bodegaTransfer, 'create').mockImplementation(jest.fn().mockImplementation(async () => ({
      id: `m${++numero}`, tbbNumber: numero, createdAt: new Date(),
    })));
    const actualizar = jest.spyOn(db.rotuladoEtiqueta, 'updateMany').mockResolvedValue({ count: 1 });
    return { transaccion, etiquetas, crear, actualizar };
  }

  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => db.$disconnect());

  it('crea las remisiones por origen dentro de una única transacción', async () => {
    const { transaccion, crear, actualizar } = preparar();
    const resultado = await service.moverLote(ctx, movimientos);
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(crear).toHaveBeenCalledTimes(2);
    expect(actualizar).toHaveBeenCalledTimes(2);
    expect(resultado.map((r) => [r.tbbNumber, r.origen, r.destino, r.etiquetas])).toEqual([
      [1, 'CLIENTE - b1', 'CLIENTE - destino', 1], [2, 'CLIENTE - b2', 'CLIENTE - destino', 1],
    ]);
  });

  describe('inventario y traslados de canales, separados de posta', () => {
    const db = new PrismaService();
    const canales = new CanalesBodegaService(db);
    const service = new BodegaTransferService(db, canales);
    const ctx = { plantId: 'planta', userId: 'usuario', role: UserRole.admin };
    const bodegas = [
      { id: 'b1', code: 1, nombre: 'ORIGEN', clienteId: 'cliente', cliente: { concepto: 'CLIENTE' }, active: true },
      { id: 'b2', code: 2, nombre: 'DESTINO', clienteId: 'cliente', cliente: { concepto: 'CLIENTE' }, active: true },
    ];
    const beneficio = {
      id: 'ob1', reference: 27, date: new Date('2026-12-01T00:00:00Z'), cliente: 'CLIENTE',
    };
    const propias = [
      { id: 'izq', pieza: 'cizq', pesoKg: 100, turno: 1, weighedAt: new Date(), bodega: 'ORIGEN', evento: { sequence: 1, canalTipo: 'media_canal', ordenBeneficio: beneficio } },
      { id: 'der', pieza: 'cder', pesoKg: 90, turno: 1, weighedAt: new Date(), bodega: 'ORIGEN', evento: { sequence: 1, canalTipo: 'media_canal', ordenBeneficio: beneficio } },
    ];
    const recibo = { id: 'rc1', receiptNumber: 9, processDate: new Date('2026-12-02T00:00:00Z'), clienteId: 'cliente', bodegaId: 'b1' };
    const recibidas = [
      { id: 'r1', codigo: 1, pesoKg: 50, createdAt: new Date(), bodegaId: null, receiptOrder: recibo },
      { id: 'r2', codigo: 2, pesoKg: 60, createdAt: new Date(), bodegaId: 'b2', receiptOrder: recibo },
    ];

    function preparar() {
      const transaccion = jest.spyOn(db, '$transaction').mockImplementation(jest.fn(
        async (work: (tx: Prisma.TransactionClient) => Promise<unknown>) => work(db),
      ));
      const bloquear = jest.spyOn(db, '$queryRaw').mockResolvedValue([]);
      jest.spyOn(db.bodega, 'findMany').mockImplementation(jest.fn().mockImplementation(
        async ({ where }: Prisma.BodegaFindManyArgs) => bodegas.filter((b) => !where?.id || where.id === b.id),
      ));
      jest.spyOn(db.bodega, 'findUnique').mockImplementation(jest.fn().mockImplementation(
        async ({ where }: Prisma.BodegaFindUniqueArgs) => bodegas.find((b) => b.id === where.id),
      ));
      const piezas = jest.spyOn(db.canalPieza, 'findMany').mockImplementation(jest.fn().mockImplementation(
        async ({ where }: { where: { id?: { in: string[] }; bodega: { in: string[] } } }) => propias.filter(
          (p) => (!where.id || where.id.in.includes(p.id)) && where.bodega.in.includes(p.bodega),
        ),
      ));
      const recibos = jest.spyOn(db.canalReceiptItem, 'findMany').mockImplementation(jest.fn().mockImplementation(
        async ({ where }: { where: { id?: { in: string[] } } }) => recibidas.filter((p) => !where.id || where.id.in.includes(p.id)),
      ));
      const posta = jest.spyOn(db.rotuladoEtiqueta, 'findMany').mockResolvedValue([]);
      const actualizar = jest.spyOn(db.canalPieza, 'updateMany').mockResolvedValue({ count: 1 });
      const actualizarRecibo = jest.spyOn(db.canalReceiptItem, 'updateMany').mockResolvedValue({ count: 1 });
      const ordenRecibo = jest.spyOn(db.canalReceiptOrder, 'update').mockRejectedValue(new Error('No debe cambiarse el recibo original'));
      jest.spyOn(db.bodegaTransfer, 'aggregate').mockImplementation(jest.fn().mockResolvedValue({ _max: { tbbNumber: 22 } }));
      const crear = jest.spyOn(db.bodegaTransfer, 'create').mockImplementation(jest.fn().mockResolvedValue({ id: 'tbb', tbbNumber: 23, createdAt: new Date() }));
      return { transaccion, bloquear, piezas, recibos, posta, actualizar, actualizarRecibo, ordenRecibo, crear };
    }

    afterEach(() => jest.restoreAllMocks());
    afterAll(async () => db.$disconnect());

    it('lee beneficio y recibos cerrados, usa su bodega actual y nunca consulta etiquetas de posta', async () => {
      const { piezas, recibos, posta } = preparar();
      const ops = await service.ops(ctx, 'canales');
      expect(ops.reduce((s, o) => s + o.etiquetas, 0)).toBe(4);
      expect(ops.reduce((s, o) => s + o.netoKg, 0)).toBe(300);
      expect(ops).toContainEqual(expect.objectContaining({ bodegaId: 'b2', productionOrderId: 'rc1', etiquetas: 1, netoKg: 60 }));
      const etiquetas = await service.etiquetasProducto(ctx, 'cliente', undefined, 'b1', 'canales');
      expect(etiquetas.map((e) => e.codigo)).toEqual(['27-12I', '27-13D', 'RC9-01']);
      expect(etiquetas).toEqual(expect.arrayContaining([expect.objectContaining({ fechaSacrificio: null, fechaVencimiento: null, canastillaId: null })]));
      expect(piezas).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
        despacho: { is: null }, despachoCanal: { is: null }, cava: { not: null },
        evento: { ordenBeneficio: { plantId: ctx.plantId, deletedAt: null } },
        AND: [{ OR: [{ cliente: { in: ['CLIENTE', 'CLIENTE'] } }, { cliente: null, evento: { ordenBeneficio: { cliente: { in: ['CLIENTE', 'CLIENTE'] } } } }] }],
      }) }));
      expect(recibos).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
        plantId: ctx.plantId, dispatchOrderId: null, canalDispatchOrderId: null,
        receiptOrder: expect.objectContaining({ status: 'facturado', deletedAt: null }),
      }) }));
      expect(posta).not.toHaveBeenCalled();
    });

    it('mueve una media canal sin exigir la otra mitad ni canastillas y conserva peso y cava', async () => {
      const { transaccion, bloquear, crear, actualizar, actualizarRecibo, posta } = preparar();
      const resultado = await service.moverLote(ctx, [{ origenBodegaId: 'b1', destinoBodegaId: 'b2', etiquetaIds: ['izq'] }], 'canales');
      expect(resultado).toEqual([expect.objectContaining({ etiquetas: 1, netoKg: 100, origen: 'CLIENTE - ORIGEN', destino: 'CLIENTE - DESTINO' })]);
      expect(transaccion).toHaveBeenCalledTimes(1);
      expect(bloquear).toHaveBeenCalledTimes(2);
      expect(crear).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
        tipo: 'canales', items: { create: [expect.objectContaining({ canalPiezaId: 'izq', canalReceiptItemId: null, codigo: '27-12I' })] },
      }) }));
      expect(actualizar).toHaveBeenCalledWith(expect.objectContaining({ data: { bodega: 'DESTINO', cliente: 'CLIENTE' }, where: expect.objectContaining({ id: { in: ['izq'] } }) }));
      expect(actualizarRecibo).not.toHaveBeenCalled();
      expect(posta).not.toHaveBeenCalled();
    });

    it('mueve solo la pieza recibida elegida, sin alterar la bodega de sus compañeras ni el recibo', async () => {
      const { crear, actualizar, actualizarRecibo, ordenRecibo } = preparar();
      await service.moverLote(ctx, [{ origenBodegaId: 'b1', destinoBodegaId: 'b2', etiquetaIds: ['r1'] }], 'canales');
      expect(crear).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
        items: { create: [expect.objectContaining({ canalPiezaId: null, canalReceiptItemId: 'r1', codigo: 'RC9-01' })] },
      }) }));
      expect(actualizarRecibo).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['r1'] }, AND: [{ OR: [{ bodegaId: 'b1' }, { bodegaId: null, receiptOrder: { bodegaId: 'b1' } }] }] }),
        data: { bodegaId: 'b2' },
      }));
      expect(actualizar).not.toHaveBeenCalled();
      expect(ordenRecibo).not.toHaveBeenCalled();
    });

    it('rechaza mezclar fuentes y piezas que ya no están en el origen, sin remisión parcial', async () => {
      const { crear, actualizar, actualizarRecibo } = preparar();
      for (const [tipo, id] of [['canales', 'etiqueta-posta'], ['posta', 'izq'], ['canales', 'r2']] as const) {
        await expect(service.moverLote(ctx, [{ origenBodegaId: 'b1', destinoBodegaId: 'b2', etiquetaIds: [id] }], tipo)).rejects.toBeInstanceOf(ConflictException);
      }
      expect(crear).not.toHaveBeenCalled();
      expect(actualizar).not.toHaveBeenCalled();
      expect(actualizarRecibo).not.toHaveBeenCalled();
    });

    it('aborta la transacción completa ante cambios concurrentes de una canal', async () => {
      const { actualizar, transaccion } = preparar();
      actualizar.mockResolvedValue({ count: 0 });
      await expect(service.moverLote(ctx, [{ origenBodegaId: 'b1', destinoBodegaId: 'b2', etiquetaIds: ['izq'] }], 'canales')).rejects.toThrow('Otra operación');
      expect(transaccion).toHaveBeenCalledTimes(1);
    });

    it('no atribuye una canal a otro cliente cuando sus nombres y bodegas son ambiguos', async () => {
      const { crear, actualizar } = preparar();
      jest.spyOn(db.bodega, 'findMany').mockImplementation(jest.fn().mockResolvedValue([
        ...bodegas, { ...bodegas[0], id: 'otra-bodega', clienteId: 'otro-cliente' },
      ]));
      await expect(service.moverLote(ctx, [{ origenBodegaId: 'b1', destinoBodegaId: 'b2', etiquetaIds: ['izq'] }], 'canales')).rejects.toThrow('ambigua');
      expect(crear).not.toHaveBeenCalled();
      expect(actualizar).not.toHaveBeenCalled();
    });

    it('filtra historial y detalle por inventario y planta, sin exponer el otro tipo', async () => {
      const historial = jest.spyOn(db.bodegaTransfer, 'findMany').mockResolvedValue([]);
      const detalle = jest.spyOn(db.bodegaTransfer, 'findFirst').mockResolvedValue(null);
      for (const tipo of ['canales', 'posta'] as const) {
        await service.historial(ctx, tipo);
        expect(historial).toHaveBeenLastCalledWith(expect.objectContaining({ where: { plantId: ctx.plantId, tipo } }));
        await expect(service.detalle(ctx, 'remision', tipo)).rejects.toBeInstanceOf(NotFoundException);
        expect(detalle).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'remision', plantId: ctx.plantId, tipo } }));
      }
    });

    it('mantiene posta como valor por defecto y rechaza tipos de inventario desconocidos', () => {
      expect(plainToInstance(TipoInventarioBodegaDto, {}).tipo).toBe('posta');
      expect(validateSync(plainToInstance(TipoInventarioBodegaDto, { tipo: 'otro' }))).toHaveLength(1);
      expect(validateSync(plainToInstance(TipoInventarioBodegaDto, { tipo: 'canales' }))).toHaveLength(0);
    });
  });

  describe('detalle histórico del traslado', () => {
    const db = new PrismaService();
    const service = new BodegaTransferService(db, new CanalesBodegaService(db));
    const ctx = { plantId: 'planta', userId: 'usuario', role: UserRole.admin };

    afterEach(() => jest.restoreAllMocks());
    afterAll(async () => db.$disconnect());

    it('devuelve los datos guardados y totales numéricos, incluso sin etiqueta o tienda actual', async () => {
      const items = [
        { id: 'i1', codigo: '25683-8045', productCodigo: '101', productNombre: 'Producto histórico', tiendaCodigo: '01', tienda: 'Tienda histórica', pieza: 8045, netoKg: new Prisma.Decimal('10.10') },
        { id: 'i2', codigo: null, productCodigo: '102', productNombre: 'Otro producto', tiendaCodigo: null, tienda: null, pieza: 8046, netoKg: new Prisma.Decimal('20.20') },
      ];
      const consultar = jest.spyOn(db.bodegaTransfer, 'findFirst').mockImplementation(jest.fn().mockResolvedValue({
        id: 'traslado', tbbNumber: 123, createdAt: new Date('2026-12-03T17:00:00Z'),
        observaciones: 'Entrega de turno', cliente: { concepto: 'Cliente' },
        origenBodega: { nombre: 'Origen', cliente: { concepto: 'Cliente' } }, destinoBodega: { nombre: 'Destino', cliente: { concepto: 'Otro' } },
        createdBy: { fullName: 'Operador' }, items,
      }));

      const resultado = await service.detalle(ctx, 'traslado');

      expect(consultar).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'traslado', plantId: 'planta', tipo: 'posta' } }));
      expect(resultado).toEqual({
        id: 'traslado', tbbNumber: 123, createdAt: new Date('2026-12-03T17:00:00Z'),
        observaciones: 'Entrega de turno', cliente: 'Cliente', origen: 'Cliente - Origen', destino: 'Otro - Destino',
        usuario: 'Operador', etiquetas: 2, netoKg: 30.3,
        items: [{ ...items[0], netoKg: 10.1 }, { ...items[1], netoKg: 20.2 }],
      });
    });

    it('no devuelve traslados inexistentes o de otra planta', async () => {
      const consultar = jest.spyOn(db.bodegaTransfer, 'findFirst').mockResolvedValue(null);
      await expect(service.detalle(ctx, 'otra-planta')).rejects.toBeInstanceOf(NotFoundException);
      expect(consultar).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'otra-planta', plantId: ctx.plantId, tipo: 'posta' } }));
    });
  });

  it('mantiene la respuesta individual y no duplica una etiqueta repetida en la selección', async () => {
    const { actualizar } = preparar();
    const resultado = await service.mover(ctx, { ...movimientos[0], etiquetaIds: ['e1', 'e1'] });
    expect(resultado).toEqual(expect.objectContaining({ tbbNumber: 1, etiquetas: 1, origen: 'CLIENTE - b1' }));
    expect(actualizar).toHaveBeenCalledWith({
      where: { id: { in: ['e1'] }, bodegaId: 'b1' }, data: { bodegaId: 'destino' },
    });
  });

  it('rechaza todo el lote si una etiqueta ya no está disponible, sin devolver éxitos parciales', async () => {
    const { transaccion, etiquetas } = preparar();
    etiquetas.mockImplementationOnce(jest.fn().mockResolvedValue([{
      id: 'e1', codigo: 'e1', pieza: 1, netoKg: new Prisma.Decimal(10), canastillaId: 'canastilla',
      product: { codigo: '101', nombre: 'Producto' }, tienda: { codigo: '01', nombre: 'Tienda' },
    }])).mockImplementationOnce(jest.fn().mockResolvedValue([]));
    await expect(service.moverLote(ctx, movimientos)).rejects.toBeInstanceOf(ConflictException);
    expect(transaccion).toHaveBeenCalledTimes(1);
  });

  it('permite mover a la bodega de otro cliente y valida la canastilla completa en los lotes', async () => {
    const { etiquetas, crear } = preparar();
    jest.spyOn(db.bodega, 'findUnique').mockImplementation(jest.fn().mockImplementation(async ({ where }: Prisma.BodegaFindUniqueArgs) => ({
      id: where.id, clienteId: where.id === 'destino' ? 'otro-cliente' : 'cliente', nombre: where.id, active: true,
      cliente: { concepto: where.id === 'destino' ? 'OTRO' : 'CLIENTE' },
    })));
    const [r] = await service.moverLote(ctx, [movimientos[0]]);
    expect(r).toEqual(expect.objectContaining({ origen: 'CLIENTE - b1', destino: 'OTRO - destino' }));
    expect(crear).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ clienteId: 'cliente', destinoBodegaId: 'destino' }) }));
    crear.mockClear();

    jest.spyOn(db.bodega, 'findUnique').mockImplementation(jest.fn().mockImplementation(async ({ where }: Prisma.BodegaFindUniqueArgs) => ({
      id: where.id, clienteId: 'cliente', nombre: where.id, active: true, cliente: { concepto: 'CLIENTE' },
    })));
    etiquetas.mockImplementation(jest.fn().mockResolvedValue([{
      id: 'e1', codigo: 'e1', pieza: 1, netoKg: new Prisma.Decimal(10), canastillaId: 'canastilla',
      product: { codigo: '101', nombre: 'Producto' }, tienda: { codigo: '01', nombre: 'Tienda' },
    }]));
    jest.spyOn(db.rotuladoEtiqueta, 'count').mockResolvedValue(2);
    await expect(service.moverLote(ctx, [movimientos[0]])).rejects.toThrow('canastillas se mueven completas');
    expect(crear).not.toHaveBeenCalled();
  });

  it('rechaza etiquetas repetidas entre orígenes antes de abrir una transacción', async () => {
    const { transaccion } = preparar();
    await expect(service.moverLote(ctx, [movimientos[0], { ...movimientos[1], etiquetaIds: ['e1'] }]))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(transaccion).not.toHaveBeenCalled();
  });

  it('rechaza etiquetas sin canastilla antes de crear remisiones o cambiar existencias', async () => {
    const { etiquetas, crear, actualizar } = preparar();
    etiquetas.mockImplementationOnce(jest.fn().mockResolvedValue([{
      id: 'e1', codigo: 'e1', pieza: 1, netoKg: new Prisma.Decimal(10), canastillaId: null,
      product: { codigo: '101', nombre: 'Producto' }, tienda: { codigo: '01', nombre: 'Tienda' },
    }]));
    await expect(service.moverLote(ctx, [movimientos[0]])).rejects.toThrow('unidad mínima de traslado');
    expect(crear).not.toHaveBeenCalled();
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('traslada una canastilla completa con varios productos en la misma remisión', async () => {
    const { etiquetas, actualizar, crear } = preparar();
    const base = {
      pieza: 1, netoKg: new Prisma.Decimal(10), canastillaId: 'canastilla',
      tienda: { codigo: '01', nombre: 'Tienda' },
    };
    etiquetas.mockImplementationOnce(jest.fn().mockResolvedValue([
      { ...base, id: 'e1', codigo: 'e1', product: { codigo: '101', nombre: 'Producto A' } },
      { ...base, id: 'e2', codigo: 'e2', product: { codigo: '102', nombre: 'Producto B' } },
    ]));
    jest.spyOn(db.rotuladoEtiqueta, 'count').mockResolvedValue(2);
    actualizar.mockResolvedValue({ count: 2 });
    const resultado = await service.moverLote(ctx, [{ ...movimientos[0], etiquetaIds: ['e1', 'e2'] }]);
    expect(resultado).toEqual([expect.objectContaining({ etiquetas: 2, netoKg: 20 })]);
    expect(crear).toHaveBeenCalledTimes(1);
    expect(actualizar).toHaveBeenCalledWith({
      where: { id: { in: ['e1', 'e2'] }, bodegaId: 'b1' }, data: { bodegaId: 'destino' },
    });
  });
});
