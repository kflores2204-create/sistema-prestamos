import { describe, it, expect } from 'vitest'
import {
  accionesCita, sumarDias, diaSemana, diasReservables, horarioPorDia, textoHorarioDia, validarRangos,
  textoDuracion, normalizarTelefono, telefonoLegible, enlaceWhatsApp, posicionEnGrilla, rangoAgenda,
  slugValido, mensajeErrorReservas, fechaISOEnZona, horaEnZona, instanteLima, mensajeRecordatorio, limitesRango,
} from './reservas'

describe('reservas', () => {
  it('acciones por estado', () => {
    expect(accionesCita('pendiente')).toContain('confirmada')
    expect(accionesCita('confirmada')).not.toContain('confirmada')
    expect(accionesCita('cancelada')).toEqual([])
  })

  it('fechas sin depender de la zona del navegador', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(diaSemana('2026-12-13')).toBe(0) // domingo
    expect(fechaISOEnZona(new Date('2026-12-11T03:00:00Z'))).toBe('2026-12-10') // 22:00 en Lima
    expect(horaEnZona('2026-12-11T15:30:00Z')).toBe('10:30')
    expect(instanteLima('2026-12-11', '10:30')).toBe('2026-12-11T10:30:00-05:00')
  })

  it('dias reservables marca cerrados', () => {
    const dias = diasReservables('2026-12-12', 2, [{ dia: 6 }, { dia: 1 }]) // sabado, lunes
    expect(dias.map((d) => d.abierto)).toEqual([true, false, true])
  })

  it('horario por dia ordena y describe', () => {
    const m = horarioPorDia([{ dia: 1, abre: '15:00:00', cierra: '20:00:00' }, { dia: 1, abre: '09:00', cierra: '13:00' }])
    expect(textoHorarioDia(m[1])).toBe('09:00 – 13:00 · 15:00 – 20:00')
    expect(textoHorarioDia(m[0])).toBe('Cerrado')
  })

  it('valida rangos', () => {
    expect(validarRangos([{ abre: '09:00', cierra: '13:00' }, { abre: '14:00', cierra: '22:00' }])).toBe('')
    expect(validarRangos([{ abre: '13:00', cierra: '09:00' }])).toMatch(/terminar/)
    expect(validarRangos([{ abre: '09:00', cierra: '14:00' }, { abre: '13:00', cierra: '18:00' }])).toMatch(/cruzan/)
    expect(validarRangos([{ abre: '9', cierra: '18:00' }])).toMatch(/24 h/)
  })

  it('duracion legible', () => {
    expect(textoDuracion(45)).toBe('45 min')
    expect(textoDuracion(90)).toBe('1 h 30 min')
    expect(textoDuracion(120)).toBe('2 h')
  })

  it('telefonos peruanos', () => {
    expect(normalizarTelefono('987 654 321')).toBe('51987654321')
    expect(normalizarTelefono('+51 987-654-321')).toBe('51987654321')
    expect(normalizarTelefono('123')).toBe('')
    expect(telefonoLegible('51987654321')).toBe('987 654 321')
    expect(enlaceWhatsApp('51987654321', 'hola mundo')).toBe('https://wa.me/51987654321?text=hola%20mundo')
  })

  it('grilla de agenda', () => {
    expect(posicionEnGrilla(600, 660, 540, 780)).toEqual({ top: 25, alto: 25 })
    expect(posicionEnGrilla(500, 520, 540, 780)).toBeNull()
    expect(rangoAgenda([{ abre: '09:00', cierra: '22:00' }], [{ inicio: 470, fin: 530 }])).toEqual({ desde: 420, hasta: 1320 })
  })

  it('slug', () => {
    expect(slugValido('ni-lashes')).toBe(true)
    expect(slugValido('-mal')).toBe(false)
    expect(slugValido('Con Espacio')).toBe(false)
  })

  it('errores entendibles', () => {
    expect(mensajeErrorReservas({ message: 'Ese horario ya no esta disponible, elige otro' })).toBe('Ese horario ya no esta disponible, elige otro')
    expect(mensajeErrorReservas({ message: 'new row violates row-level security policy' }, 'guardar')).toBe('No tienes permiso para guardar.')
    expect(mensajeErrorReservas({ message: 'duplicate key value violates unique constraint "reservas_config_slug_key"' })).toMatch(/enlace/)
  })

  it('recordatorio usa el primer nombre y la hora de Lima', () => {
    const t = mensajeRecordatorio({ local: 'NI Lashes', cliente: 'María López', servicio: 'Lifting', inicio: '2026-12-12T15:00:00Z', profesional: 'Nataly' })
    expect(t).toMatch(/^Hola María/)
    expect(t).toMatch(/10:00/)
    expect(t).toMatch(/con Nataly/)
  })

  it('lee rangos de PostgREST', () => {
    const [a, b] = limitesRango('["2026-12-11 13:00:00+00","2026-12-11 14:00:00+00")')
    expect(new Date(a).toISOString()).toBe('2026-12-11T13:00:00.000Z')
    expect(new Date(b).getTime() - new Date(a).getTime()).toBe(3600000)
    expect(limitesRango('basura')).toEqual([null, null])
  })
})
