import { describe, it, expect } from 'vitest'
import {
  normalizarSerie, validarSerie, formatearComprobante, alternarEnLista, validarZona,
  requisitosProduccion, mensajeError, nombreTipoSerie,
} from './estructuraLocal'

describe('series', () => {
  it('normaliza a mayusculas, 4 caracteres, sin simbolos', () => {
    expect(normalizarSerie('f-011 xyz')).toBe('F011')
    expect(normalizarSerie(null)).toBe('')
  })
  it('exige el prefijo segun el tipo', () => {
    expect(validarSerie('boleta', 'B011')).toBe('')
    expect(validarSerie('factura', 'F012')).toBe('')
    expect(validarSerie('factura', 'B012')).toMatch(/empezar con F/)
    expect(validarSerie('guia_remision', 'T001')).toBe('')
    expect(validarSerie('nota_credito', 'F013')).toBe('')
    expect(validarSerie('nota_credito', 'T013')).toMatch(/B o F/)
  })
  it('rechaza longitud y tipo invalidos', () => {
    expect(validarSerie('boleta', 'B01')).toMatch(/4 caracteres/)
    expect(validarSerie('boleta', '1B01')).toMatch(/4 caracteres/)
    expect(validarSerie('otro', 'B011')).toMatch(/tipo/)
  })
  it('da formato al numero impreso', () => {
    expect(formatearComprobante('F012', 520)).toBe('F012-00000520')
  })
  it('nombra los tipos', () => {
    expect(nombreTipoSerie('nota_credito')).toBe('Nota de crédito')
  })
})

describe('listas y zonas', () => {
  it('alterna sin mutar', () => {
    const a = ['en_mesa']
    expect(alternarEnLista(a, 'recojo')).toEqual(['en_mesa', 'recojo'])
    expect(alternarEnLista(a, 'en_mesa')).toEqual([])
    expect(a).toEqual(['en_mesa'])
  })
  it('valida la zona', () => {
    expect(validarZona({ nombre: ' ', orden: 1, capacidad: 0 })).toMatch(/nombre/)
    expect(validarZona({ nombre: 'Salón', orden: -1, capacidad: 0 })).toMatch(/orden/)
    expect(validarZona({ nombre: 'Salón', orden: 1, capacidad: 2.5 })).toMatch(/capacidad/)
    expect(validarZona({ nombre: 'Salón', orden: 1, capacidad: 40 })).toBe('')
  })
})

describe('produccion', () => {
  const completo = { direccion_fiscal: 'Av. Prueba 123', ubigeo: '150101' }
  it('esta listo solo con todo', () => {
    expect(requisitosProduccion(completo, { cajasActivas: 1, seriesActivas: 1 }).listo).toBe(true)
  })
  it('marca lo que falta', () => {
    const r = requisitosProduccion({ direccion_fiscal: ' ', ubigeo: '15' }, { cajasActivas: 0, seriesActivas: 2 })
    expect(r.listo).toBe(false)
    expect(r.lista.filter((x) => !x.ok).map((x) => x.id)).toEqual(['direccion', 'ubigeo', 'caja'])
  })
  it('tolera datos vacios', () => {
    expect(requisitosProduccion(null, null).listo).toBe(false)
  })
})

describe('mensajeError', () => {
  it('traduce los codigos conocidos', () => {
    expect(mensajeError({ code: '42501' }, 'crear cajas')).toBe('No tienes permiso para crear cajas.')
    expect(mensajeError({ code: '23505' })).toMatch(/Ya existe/)
    expect(mensajeError({ message: 'x' })).toBe('x')
    expect(mensajeError(null)).toBe('')
  })
})
