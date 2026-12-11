import { describe, it, expect } from 'vitest'
import {
  numeroOV, totalPagado, saldoOrden, calcularVuelto, totalCarrito, desgloseIgv,
  categoriasConRuta, skuSugerido, aCsv, nombreMedio, haceTiempo, tituloOrden, filtrarOrdenes, minutosAbierta,
} from './ventas'

describe('ventas', () => {
  it('numera OV', () => {
    expect(numeroOV(12)).toBe('OV-000012')
  })

  it('pagos y saldo sin errores de redondeo', () => {
    const pagos = [{ monto: '0.10' }, { monto: '0.20' }]
    expect(totalPagado(pagos)).toBe(0.3)
    expect(saldoOrden({ total: '25.00' }, [{ monto: '5' }])).toBe(20)
  })

  it('vuelto', () => {
    expect(calcularVuelto(20, 50)).toBe(30)
    expect(calcularVuelto(20, 20)).toBe(0)
    expect(calcularVuelto(20, 10)).toBeNull()
  })

  it('carrito e IGV incluido igual que la base', () => {
    expect(totalCarrito([{ precio: '12.50', cantidad: 2 }, { precio: 3, cantidad: 1 }])).toBe(28)
    expect(desgloseIgv(118)).toEqual({ gravada: 100, igv: 18, exonerada: 0 })
    expect(desgloseIgv(50, false)).toEqual({ gravada: 0, igv: 0, exonerada: 50 })
  })

  it('categorias con ruta', () => {
    const r = categoriasConRuta([{ id: 'a', nombre: 'Bebidas' }, { id: 'b', nombre: 'Calientes', padre_id: 'a' }])
    expect(r.map((c) => c.ruta)).toEqual(['Bebidas', 'Bebidas › Calientes'])
  })

  it('sku sugerido', () => {
    expect(skuSugerido('Café Americano 12oz')).toBe('CAFE-AMERICANO-12OZ')
  })

  it('csv con BOM, punto y coma y comillas', () => {
    const csv = aCsv([{ a: 'x;y', b: 2 }], [{ titulo: 'A', valor: 'a' }, { titulo: 'B', valor: (f) => f.b * 2 }])
    expect(csv).toBe('﻿A;B\n"x;y";4')
  })

  it('nombre de medio', () => {
    expect(nombreMedio('yape')).toBe('Yape')
  })

  it('tiempo relativo', () => {
    const ahora = new Date('2026-12-11T15:00:00Z')
    expect(haceTiempo('2026-12-11T14:55:00Z', ahora)).toBe('hace 5 minutos')
    expect(haceTiempo('2026-12-11T13:00:00Z', ahora)).toBe('hace 2 horas')
    expect(haceTiempo('2026-12-02T15:00:00Z', ahora)).toBe('hace 9 días')
    expect(minutosAbierta('2026-12-11T14:20:00Z', ahora)).toBe(40)
  })

  it('titulo y filtro de ordenes', () => {
    const o = [
      { numero: 1, mesa: 'SP 03', zona_id: 'z1', tipo_orden: 'en_mesa', vendedor_nombre: 'Ana' },
      { numero: 5, cliente_nombre: 'Lucía Ramos', nota: 'Av. Larco 123', zona_id: 'z2', tipo_orden: 'envio', vendedor_nombre: 'Luis' },
    ]
    expect(tituloOrden(o[0])).toBe('SP 03')
    expect(tituloOrden({ numero: 7 })).toBe('OV-000007')
    expect(filtrarOrdenes(o, { texto: 'larco' })).toHaveLength(1)
    expect(filtrarOrdenes(o, { texto: 'sp 03' })[0].numero).toBe(1)
    expect(filtrarOrdenes(o, { tipo: 'envio', vendedor: 'Luis' })).toHaveLength(1)
    expect(filtrarOrdenes(o, { zona: 'z1', tipo: 'envio' })).toHaveLength(0)
  })
})
