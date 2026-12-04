import { describe, it, expect } from 'vitest'
import { leerPreferencia, temaEfectivo, aplicarTema, CLAVE } from './tema'

const almacen = (v) => ({ getItem: (k) => (k === CLAVE ? v : null) })

describe('tema', () => {
  it('lee la preferencia guardada y ignora valores raros', () => {
    expect(leerPreferencia(almacen('oscuro'))).toBe('oscuro')
    expect(leerPreferencia(almacen('claro'))).toBe('claro')
    expect(leerPreferencia(almacen('violeta'))).toBe('sistema')
    expect(leerPreferencia(almacen(null))).toBe('sistema')
    expect(leerPreferencia({ getItem() { throw new Error('bloqueado') } })).toBe('sistema')
  })
  it('sistema sigue al dispositivo; claro/oscuro lo ignoran', () => {
    expect(temaEfectivo('sistema', true)).toBe('oscuro')
    expect(temaEfectivo('sistema', false)).toBe('claro')
    expect(temaEfectivo('claro', true)).toBe('claro')
    expect(temaEfectivo('oscuro', false)).toBe('oscuro')
  })
  it('aplica data-theme, color-scheme y la barra del navegador', () => {
    const attrs = {}; const meta = { setAttribute: (k, v) => { attrs.meta = v } }
    const doc = {
      documentElement: { setAttribute: (k, v) => { attrs[k] = v }, style: {} },
      querySelector: () => meta,
    }
    aplicarTema('oscuro', doc)
    expect(attrs['data-theme']).toBe('dark'); expect(doc.documentElement.style.colorScheme).toBe('dark'); expect(attrs.meta).toBe('#0b0f1a')
    aplicarTema('claro', doc)
    expect(attrs['data-theme']).toBe('light'); expect(attrs.meta).toBe('#f8fafc')
  })
})
