import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  fechaCuota,
  montoConRecargo,
  recargoPorPago,
  diasAtraso,
  atrasadaAlPagar,
  formatFecha,
  fechasDiasSemana,
} from './prestamoUtils'

afterEach(() => {
  vi.useRealTimers()
})

describe('fechaCuota', () => {
  it('no calcula dias_semana con fechaCuota (usar fechasDiasSemana)', () => {
    expect(() => fechaCuota('2026-12-02', 1, 'dias_semana')).toThrow()
  })

  it('semanal suma 7 dias por cuota', () => {
    expect(fechaCuota('2026-11-01', 1, 'semanal')).toBe('2026-11-08')
    expect(fechaCuota('2026-11-01', 3, 'semanal')).toBe('2026-11-22')
  })

  it('quincenal suma 15 dias por cuota', () => {
    expect(fechaCuota('2026-11-01', 1, 'quincenal')).toBe('2026-11-16')
  })

  it('mensual mantiene el dia del mes en meses de 30 dias', () => {
    expect(fechaCuota('2026-11-15', 1, 'mensual')).toBe('2026-12-15')
  })

  it('cruza el cambio de año sin errores', () => {
    expect(fechaCuota('2026-12-10', 1, 'semanal')).toBe('2026-12-17')
    expect(fechaCuota('2026-12-10', 4, 'semanal')).toBe('2027-01-07')
  })

  // Corregido: en meses mas cortos se usa el ultimo dia del mes, no se desborda.
  it('mensual desde el 31 de enero cae el ultimo dia de febrero', () => {
    expect(fechaCuota('2026-01-31', 1, 'mensual')).toBe('2026-02-28')
    expect(fechaCuota('2026-01-31', 2, 'mensual')).toBe('2026-03-31')
    expect(fechaCuota('2026-03-31', 1, 'mensual')).toBe('2026-04-30')
  })

  it('mensual en anio bisiesto usa 29 de febrero', () => {
    expect(fechaCuota('2028-01-31', 1, 'mensual')).toBe('2028-02-29')
  })
})

describe('montoConRecargo y recargoPorPago', () => {
  const cuota = { monto: 100, fecha_vencimiento: '2026-11-20', estado: 'Pendiente' }

  it('sin recargo configurado el monto no cambia', () => {
    expect(recargoPorPago(cuota, null, '2026-11-25')).toBe(0)
    expect(montoConRecargo(cuota, null)).toBe(100)
  })

  it('pago a tiempo (mismo dia del vencimiento) no genera recargo', () => {
    expect(atrasadaAlPagar(cuota, '2026-11-20')).toBe(false)
    expect(recargoPorPago(cuota, 0.05, '2026-11-20')).toBe(0)
  })

  it('pago tarde genera el recargo sobre el monto de la cuota', () => {
    expect(atrasadaAlPagar(cuota, '2026-11-21')).toBe(true)
    expect(recargoPorPago(cuota, 0.05, '2026-11-21')).toBe(5)
  })

  it('la fecha real de pago manda, aunque se registre despues', () => {
    // Pagado el dia que vencio, registrado dos dias despues: sin recargo.
    expect(recargoPorPago(cuota, 0.05, '2026-11-20')).toBe(0)
  })

  it('montoConRecargo suma el recargo cuando la cuota esta atrasada hoy', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 25, 12)) // 25/11/2026, hora local
    expect(montoConRecargo(cuota, 0.05)).toBeCloseTo(105)
  })

  it('una cuota ya pagada no lleva recargo en montoConRecargo', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 25, 12))
    expect(montoConRecargo({ ...cuota, estado: 'Pagado' }, 0.05)).toBe(100)
  })
})

describe('diasAtraso', () => {
  const cuota = { fecha_vencimiento: '2026-11-20' }

  it('cuenta los dias entre vencimiento y pago', () => {
    expect(diasAtraso(cuota, '2026-11-23')).toBe(3)
  })

  it('nunca devuelve negativo si pago antes del vencimiento', () => {
    expect(diasAtraso(cuota, '2026-11-18')).toBe(0)
  })
})

describe('formatFecha', () => {
  it('convierte YYYY-MM-DD a DD/MM/YYYY sin pasar por Date', () => {
    expect(formatFecha('2026-11-21')).toBe('21/11/2026')
    expect(formatFecha('2026-11-21T10:00:00Z')).toBe('21/11/2026')
    expect(formatFecha(null)).toBe('')
  })
})

describe('fechasDiasSemana', () => {
  it('miercoles y domingo durante 4 semanas da 8 cuotas en orden', () => {
    expect(fechasDiasSemana('2026-12-02', [3, 0], 4)).toEqual([
      '2026-12-02', '2026-12-06', '2026-12-09', '2026-12-13',
      '2026-12-16', '2026-12-20', '2026-12-23', '2026-12-27',
    ])
  })

  it('si la fecha base no es un dia elegido, empieza en el siguiente dia elegido', () => {
    // 2026-12-03 es jueves: el primer dia elegido (miercoles o domingo) es el domingo 06/12
    expect(fechasDiasSemana('2026-12-03', [3, 0], 1)).toEqual(['2026-12-06', '2026-12-09'])
  })

  it('ignora dias repetidos', () => {
    expect(fechasDiasSemana('2026-12-02', [3, 3], 2)).toEqual(['2026-12-02', '2026-12-09'])
  })

  it('rechaza dias invalidos o lista vacia', () => {
    expect(() => fechasDiasSemana('2026-12-02', [], 4)).toThrow()
    expect(() => fechasDiasSemana('2026-12-02', [7], 4)).toThrow()
  })

  it('rechaza semanas no validas', () => {
    expect(() => fechasDiasSemana('2026-12-02', [3], 0)).toThrow()
  })
})
