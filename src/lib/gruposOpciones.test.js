import { describe, it, expect } from 'vitest'
import { textoReglas, validarGrupo, payloadGrupo, evaluarEleccion, alternarOpcion, claveLinea, textoOpciones, tipoDeRuta, precioOpcion } from './gruposOpciones'

const termino = { id: 'g1', nombre: 'Término', minimo: 1, maximo: 1, max_por_opcion: 1, opciones: [{ id: 'a', nombre: '3/4', precio: 0 }, { id: 'b', nombre: 'Bien', precio: 0 }] }
const extras = { id: 'g2', nombre: 'Adicionales', minimo: 0, maximo: 3, max_por_opcion: 2, opciones: [{ id: 'q', nombre: 'Queso', precio: 3 }, { id: 'p', nombre: 'Palta', precio: 5 }] }

describe('configuración', () => {
  it('reglas en texto', () => {
    expect(textoReglas({ minimo: 0, maximo: 3 })).toBe('Opcional · hasta 3')
    expect(textoReglas({ minimo: 1, maximo: 1 })).toBe('Obligatorio · elige 1')
    expect(textoReglas({ minimo: 1, maximo: 2 })).toBe('Obligatorio · de 1 a 2')
    expect(tipoDeRuta('modificadores')).toBe('modificador')
  })
  it('valida', () => {
    const ok = { nombre: 'Término', minimo: 1, maximo: 1, max_por_opcion: 1, opciones: [{ nombre: '3/4', precio: '0' }] }
    expect(validarGrupo(ok, 'modificador')).toBeNull()
    expect(validarGrupo({ ...ok, minimo: 2, maximo: 1 }, 'modificador')).toMatch(/mínimo/)
    expect(validarGrupo({ ...ok, minimo: 2, maximo: 2 }, 'modificador')).toMatch(/no se puede llegar/)
    expect(validarGrupo({ ...ok, opciones: [{ nombre: 'a', precio: '0' }, { nombre: 'A', precio: '1' }] }, 'modificador')).toMatch(/repetidos/)
    expect(validarGrupo({ ...ok, opciones: [] }, 'topping')).toMatch(/topping/)
    expect(validarGrupo({ ...ok, opciones: [{ producto_id: 'x', precio: '' }, { producto_id: 'x' }] }, 'topping')).toMatch(/repetidos/)
  })
  it('payload: topping sin precio usa el del producto', () => {
    const p = payloadGrupo({ nombre: ' A ', minimo: '0', maximo: '2', max_por_opcion: '1', opciones: [{ producto_id: 'x', precio: '' }] }, 'topping')
    expect(p).toMatchObject({ nombre: 'A', minimo: 0, maximo: 2, opciones: [{ producto_id: 'x', precio: null }] })
    expect(precioOpcion({ producto_id: 'x', precio: null }, [{ id: 'x', precio: 4 }])).toBe(4)
  })
})

describe('elección al vender', () => {
  it('obligatorio y extras', () => {
    let e = {}
    expect(evaluarEleccion([termino, extras], e).errores).toEqual({ g1: 'Elige una opción.' })
    e = alternarOpcion(termino, e, 'a'); e = alternarOpcion(termino, e, 'b')
    expect(e).toEqual({ b: 1 })
    e = alternarOpcion(extras, e, 'q'); e = alternarOpcion(extras, e, 'q'); e = alternarOpcion(extras, e, 'q')
    expect(e.q).toBe(2)
    e = alternarOpcion(extras, e, 'p'); e = alternarOpcion(extras, e, 'p')
    expect(e.p).toBe(1)
    const r = evaluarEleccion([termino, extras], e)
    expect(r.errores).toEqual({}); expect(r.extra).toBe(11); expect(r.opciones).toHaveLength(3)
    expect(alternarOpcion(extras, e, 'q', -1).q).toBe(1)
  })
  it('clave y texto', () => {
    expect(claveLinea('p', [{ opcion_id: 'b', cantidad: 1 }, { opcion_id: 'a', cantidad: 2 }])).toBe(claveLinea('p', [{ opcion_id: 'a', cantidad: 2 }, { opcion_id: 'b', cantidad: 1 }]))
    expect(claveLinea('p')).toBe('p')
    expect(textoOpciones([{ nombre: '3/4', cantidad: 1 }, { nombre: 'Queso', cantidad: 2 }])).toBe('3/4 · Queso x2')
  })
})
