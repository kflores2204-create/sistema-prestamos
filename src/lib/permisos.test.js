import { describe, it, expect } from 'vitest'
import { agruparPermisos, alternarPermiso, alternarGrupo, validarRol, normalizarCodigo, textoAlcance } from './permisos'

const permisos = [
  { clave: 'ventas.ver', modulo: 'ventas', descripcion: 'Ver' },
  { clave: 'ventas.crear', modulo: 'ventas', descripcion: 'Crear' },
  { clave: 'caja.ver', modulo: 'caja', descripcion: 'Ver caja' },
]

describe('permisos', () => {
  it('agrupa por modulo en orden', () => {
    const g = agruparPermisos(permisos)
    expect(g.map((x) => x.modulo)).toEqual(['ventas', 'caja'])
    expect(g[0].etiqueta).toBe('Ventas')
    expect(g[0].items).toHaveLength(2)
  })
  it('alterna sin mutar', () => {
    const a = new Set(['ventas.ver'])
    const b = alternarPermiso(a, 'caja.ver')
    expect(a.size).toBe(1)
    expect([...b].sort()).toEqual(['caja.ver', 'ventas.ver'])
    expect(alternarPermiso(b, 'caja.ver').has('caja.ver')).toBe(false)
  })
  it('marca y desmarca un grupo completo', () => {
    const g = agruparPermisos(permisos)[0]
    const todos = alternarGrupo(new Set(), g)
    expect(todos.size).toBe(2)
    expect(alternarGrupo(todos, g).size).toBe(0)
    expect(alternarGrupo(new Set(['ventas.ver']), g).size).toBe(2)
  })
  it('valida el rol', () => {
    const sel = new Set(['ventas.ver'])
    expect(validarRol('', sel)).toMatch(/nombre/)
    expect(validarRol('Cajero', new Set())).toMatch(/permiso/)
    expect(validarRol('cajero', sel, [{ id: '1', nombre: 'Cajero' }])).toMatch(/Ya existe/)
    expect(validarRol('Cajero', sel, [{ id: '1', nombre: 'Cajero' }], '1')).toBe('')
    expect(validarRol('x'.repeat(41), sel)).toMatch(/largo/)
    expect(validarRol('Nuevo', sel)).toBe('')
  })
  it('normaliza el codigo de local', () => {
    expect(normalizarCodigo(' La Molina #2 ')).toBe('LA-MOLINA-2')
    expect(normalizarCodigo('Sede Ñandú')).toBe('SEDE-NANDU')
  })
  it('describe el alcance', () => {
    expect(textoAlcance({ local_id: null }, [])).toBe('Toda la empresa')
    expect(textoAlcance({ local_id: 'l1' }, [{ id: 'l1', nombre: 'Surco' }])).toBe('Surco')
  })
})
