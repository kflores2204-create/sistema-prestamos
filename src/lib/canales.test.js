import { describe, it, expect } from 'vitest'
import { armarArbol, opcionesParaCliente, nombreCompleto, validarCanal } from './canales'

const canales = [
  { id: 'a', padre_id: null, nombre: 'Redes', orden: 20, activo: true },
  { id: 'b', padre_id: null, nombre: 'Corporativo', orden: 10, activo: true },
  { id: 'a1', padre_id: 'a', nombre: 'Instagram', orden: 5, activo: true },
  { id: 'a2', padre_id: 'a', nombre: 'TikTok', orden: 1, activo: false },
]

describe('canales', () => {
  it('arma el arbol ordenado', () => {
    const t = armarArbol(canales)
    expect(t.map((c) => c.nombre)).toEqual(['Corporativo', 'Redes'])
    expect(t[1].hijos.map((h) => h.nombre)).toEqual(['TikTok', 'Instagram'])
  })
  it('las opciones para clientes ocultan lo inactivo', () => {
    const o = opcionesParaCliente(canales)
    expect(o[1].subcanales.map((s) => s.nombre)).toEqual(['Instagram'])
  })
  it('nombre completo', () => {
    expect(nombreCompleto('a1', canales)).toBe('Redes › Instagram')
    expect(nombreCompleto('b', canales)).toBe('Corporativo')
    expect(nombreCompleto('zzz', canales)).toBe('')
  })
  it('valida', () => {
    const ok = { nivel: 'canal', nombre: 'Nuevo', orden: 1000 }
    expect(validarCanal(ok, canales)).toBe('')
    expect(validarCanal({ ...ok, nombre: ' ' }, canales)).toMatch(/nombre/)
    expect(validarCanal({ ...ok, nombre: 'redes' }, canales)).toMatch(/Ya existe un canal/)
    expect(validarCanal({ ...ok, nivel: 'subcanal' }, canales)).toMatch(/Elige el canal/)
    expect(validarCanal({ ...ok, nivel: 'subcanal', padreId: 'a', nombre: 'instagram' }, canales)).toMatch(/subcanal/)
    expect(validarCanal({ ...ok, nivel: 'subcanal', padreId: 'b', nombre: 'instagram' }, canales)).toBe('')
    expect(validarCanal({ ...ok, nombre: 'Redes' }, canales, 'a')).toBe('')
    expect(validarCanal({ ...ok, orden: 'x' }, canales)).toMatch(/orden/)
  })
})
