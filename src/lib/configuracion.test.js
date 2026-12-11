import { describe, it, expect } from 'vitest'
import { estadoTurno, duracionTexto, alertaTurno, agruparTurnos, agruparSeries, validarSerie, valorImpuesto, validarImpuesto, filtrarUnidades, seccionConfigValida, validarHorarioAtencion } from './configuracion'

const ahora = new Date('2026-12-11T15:00:00Z')
const h = (n) => new Date(ahora.getTime() + n * 3600e3).toISOString()

describe('turnos', () => {
  it('estado según fechas y cierre', () => {
    expect(estadoTurno({ inicio: h(-1), fin: h(5) }, ahora)).toBe('en_curso')
    expect(estadoTurno({ inicio: h(2), fin: h(5) }, ahora)).toBe('programado')
    expect(estadoTurno({ inicio: h(-5), fin: h(-1) }, ahora)).toBe('cerrado')
    expect(estadoTurno({ inicio: h(-1), fin: h(5), cerrado_en: h(0) }, ahora)).toBe('cerrado')
  })
  it('duración legible y alerta de fin lejano', () => {
    expect(duracionTexto(h(0), h(24 * 153 + 5))).toBe('153 d 5 h')
    expect(duracionTexto(h(0), h(1.5))).toBe('1 h 30 min')
    expect(alertaTurno({ inicio: h(-1), fin: h(30) }, ahora)).toBe('fin_lejano')
    expect(alertaTurno({ inicio: h(-1), fin: h(8) }, ahora)).toBe(null)
  })
  it('agrupa en curso, próximos y anteriores', () => {
    const g = agruparTurnos([{ inicio: h(-1), fin: h(5) }, { inicio: h(10), fin: h(12) }, { inicio: h(-30), fin: h(-6) }], ahora)
    expect([g.en_curso.length, g.programado.length, g.cerrado.length]).toEqual([1, 1, 1])
  })
})

describe('series', () => {
  const cajas = [{ id: 'c1', nombre: 'HOLDING' }]
  const series = [{ tipo: 'factura', serie: 'F014', caja_id: null }, { tipo: 'boleta', serie: 'B014', caja_id: null }, { tipo: 'boleta', serie: 'B013', caja_id: 'c1' }]
  it('agrupa por caja con la tienda primero y boleta antes que factura', () => {
    const g = agruparSeries(series, cajas)
    expect(g.map((x) => x.nombre)).toEqual(['Series de tienda', 'HOLDING'])
    expect(g[0].series.map((s) => s.serie)).toEqual(['B014', 'F014'])
    expect(agruparSeries(series, cajas, { tipo: 'factura' })).toHaveLength(1)
  })
  it('valida el formato SUNAT', () => {
    expect(validarSerie('boleta', 'B001')).toBe('')
    expect(validarSerie('factura', 'B001')).toMatch(/empieza con F/)
    expect(validarSerie('boleta', 'B01')).toMatch(/4 caracteres/)
    expect(validarSerie('nota_credito', 'F001')).toBe('')
  })
})

describe('impuestos y unidades', () => {
  it('muestra porcentaje o monto', () => {
    expect(valorImpuesto({ porcentaje: '10.500' })).toBe('10.5%')
    expect(valorImpuesto({ porcentaje: null, monto: '0.50' })).toBe('S/ 0.50')
  })
  it('ISC personalizado: porcentaje o monto, no ambos', () => {
    expect(validarImpuesto({ tipo: 'isc', nombre: 'ISC 25', porcentaje: '25', monto: '' })).toBe('')
    expect(validarImpuesto({ tipo: 'isc', nombre: 'ISC', porcentaje: '25', monto: '1' })).toMatch(/solo uno/)
    expect(validarImpuesto({ tipo: 'igv', nombre: 'X', porcentaje: '5' })).toMatch(/ISC/)
  })
  it('busca unidades por nombre, símbolo o código', () => {
    const u = [{ nombre: 'Kilogramo', simbolo: 'Kg.', codigo: 'KGM' }, { nombre: 'Litro', simbolo: 'L.', codigo: 'LTR' }]
    expect(filtrarUnidades(u, 'kgm')).toHaveLength(1)
    expect(filtrarUnidades(u, '')).toHaveLength(2)
  })
  it('secciones y horarios', () => {
    expect(seccionConfigValida('impuestos')).toBe('impuestos')
    expect(seccionConfigValida('layout')).toBe('organizacion')
    expect(validarHorarioAtencion('22:00', '09:00')).toMatch(/después/)
  })
})
