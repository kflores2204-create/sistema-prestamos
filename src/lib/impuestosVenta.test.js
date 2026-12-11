import { describe, it, expect } from 'vitest'
import { tasasDe, desgloseLinea, impuestosPorDefecto, totalesConImpuestos } from './impuestosVenta'

const imp = [
  { id: 'g18', tipo: 'igv', porcentaje: 18, predeterminado: true, activo: true },
  { id: 'g105', tipo: 'igv', porcentaje: 10.5, predeterminado: false, activo: true },
  { id: 'rc10', tipo: 'rc', porcentaje: 10, predeterminado: true, activo: true },
  { id: 'rc13', tipo: 'rc', porcentaje: 13, predeterminado: false, activo: false },
  { id: 'bolsa', tipo: 'icbper', monto: 0.5, predeterminado: false, activo: true },
  { id: 'isc25', tipo: 'isc', porcentaje: 25, predeterminado: false, activo: true },
]

describe('tasas del producto', () => {
  it('usa su IGV, el predeterminado o 0 si es exonerado', () => {
    expect(tasasDe({ igv_id: 'g105', impuestos: [] }, imp).igv).toBe(10.5)
    expect(tasasDe({ impuestos: [] }, imp).igv).toBe(18)
    expect(tasasDe({ afecto_igv: false }, imp).igv).toBe(0)
  })
  it('ignora impuestos inactivos y suma ICBPER', () => {
    expect(tasasDe({ impuestos: ['rc13', 'bolsa'] }, imp)).toEqual({ igv: 18, isc: 0, rc: 0, icbper: 0.5 })
  })
  it('los nuevos productos traen los adicionales predeterminados', () => {
    expect(impuestosPorDefecto(imp)).toEqual(['rc10'])
  })
})

describe('desglose', () => {
  it('coincide con el cálculo de la base (IGV 10.5 + RC 10)', () => {
    expect(desgloseLinea(118, { igv: 10.5, rc: 10 })).toMatchObject({ valor: 106.79, igv: 11.21, recargo: 10.68 })
  })
  it('ISC dentro del precio', () => {
    const d = desgloseLinea(147.5, { igv: 18, isc: 25 })
    expect(d).toMatchObject({ valor: 100, isc: 25, igv: 22.5 })
  })
  it('totales del pedido con recargo y bolsas', () => {
    const t = totalesConImpuestos([
      { precio: 118, cantidad: 1, tasas: { igv: 10.5, rc: 10 } },
      { precio: 0.1, cantidad: 2, tasas: { igv: 10.5, icbper: 0.5 } },
      { precio: 50, cantidad: 1, tasas: { igv: 0 } },
    ])
    expect(t).toMatchObject({ subtotal: 168.2, recargo: 10.68, icbper: 1, total: 179.88 })
    expect(totalesConImpuestos([{ precio: 10, cantidad: 1 }], { cortesia: true }).total).toBe(0)
  })
})
