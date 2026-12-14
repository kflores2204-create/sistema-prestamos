import { describe, it, expect } from 'vitest'
import { textoReglas, validarGrupo, payloadGrupo, validarOpciones, payloadOpciones, textoAsociado, evaluarEleccion, alternarOpcion, esUnica, claveLinea, textoOpciones, tipoDeRuta, precioOpcion } from './gruposOpciones'

const termino = { id: 'g1', nombre: 'Término', minimo: 1, maximo: 1, opciones: [{ id: 'a', nombre: '3/4', precio: 0, maximo: 1 }, { id: 'b', nombre: 'Bien', precio: 0, maximo: 1 }] }
const extras = { id: 'g2', nombre: 'Adicionales', minimo: 0, maximo: 3, opciones: [{ id: 'q', nombre: 'Queso', precio: 3, maximo: 2 }, { id: 'p', nombre: 'Palta', precio: 5, maximo: 1 }] }

describe('configuración', () => {
  it('reglas en texto', () => {
    expect(textoReglas({ minimo: 0, maximo: 3 })).toBe('Opcional · hasta 3')
    expect(textoReglas({ minimo: 1, maximo: 1 })).toBe('Obligatorio · elige 1')
    expect(textoReglas({ minimo: 1, maximo: 2 })).toBe('Obligatorio · de 1 a 2')
    expect(tipoDeRuta('modificadores')).toBe('modificador')
  })
  it('valida el grupo y sus opciones por separado', () => {
    expect(validarGrupo({ nombre: 'Leche', minimo: 1, maximo: 1 })).toBeNull()
    expect(validarGrupo({ nombre: 'Leche', minimo: 2, maximo: 1 })).toMatch(/mínimo/)
    expect(validarGrupo({ nombre: '', minimo: 0, maximo: 1 })).toMatch(/nombre/)
    expect(validarOpciones([], 'topping', { minimo: 1 })).toBeNull()
    expect(validarOpciones([{ producto_id: 'x', precio: '', maximo: 0 }], 'topping')).toMatch(/máximo/)
    expect(validarOpciones([{ nombre: 'a', precio: '0', maximo: 1 }, { nombre: 'A', precio: '1', maximo: 1 }], 'modificador')).toMatch(/repetidos/)
    expect(validarOpciones([{ producto_id: 'x', precio: '', maximo: 1 }], 'topping', { minimo: 2 })).toMatch(/mínimo de 2/)
  })
  it('payloads y textos', () => {
    expect(payloadGrupo({ nombre: ' A ', minimo: '0', maximo: '2' }, 'topping')).toEqual({ id: null, tipo: 'topping', nombre: 'A', descripcion: null, minimo: 0, maximo: 2, activo: true })
    expect(payloadOpciones('g', [{ producto_id: 'x', precio: '', maximo: '2' }], 'topping').opciones[0]).toEqual({ id: null, producto_id: 'x', precio: null, maximo: 2, activo: true })
    expect(precioOpcion({ producto_id: 'x', precio: null }, [{ id: 'x', precio: 4 }])).toBe(4)
    expect(textoAsociado({ categorias: 1, productos: 3 })).toBe('1 categoría · 3 productos')
    expect(textoAsociado({})).toBe('Sin asociar')
  })
})

describe('elección al vender', () => {
  it('obligatorio y extras', () => {
    let e = {}
    expect(evaluarEleccion([termino, extras], e).errores).toEqual({ g1: 'Elige una opción.' })
    expect(esUnica(termino)).toBe(true); expect(esUnica(extras)).toBe(false)
    e = alternarOpcion(termino, e, 'a'); e = alternarOpcion(termino, e, 'b')
    expect(e).toEqual({ b: 1 })
    e = alternarOpcion(extras, e, 'q'); e = alternarOpcion(extras, e, 'q'); e = alternarOpcion(extras, e, 'q')
    expect(e.q).toBe(2)
    e = alternarOpcion(extras, e, 'p')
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

describe('asociaciones', async () => {
  const { productosAsociados, origenAsociacion, reglasCortas, pagina, totalPaginas } = await import('./gruposOpciones')
  const cats = [{ id: 'C', nombre: 'BEBIDAS' }, { id: 'S', nombre: 'Jugos', padre_id: 'C' }, { id: 'X', nombre: 'POSTRES' }]
  const prods = [{ id: 'a', categoria_id: 'S' }, { id: 'b', categoria_id: 'C' }, { id: 'c', categoria_id: 'X' }, { id: 't', categoria_id: 'S', clase: 'topping' }]
  it('categoría incluye subcategorías; productos sueltos; sin toppings', () => {
    expect(productosAsociados(prods, cats, [], ['C']).sort()).toEqual(['a', 'b'])
    expect(productosAsociados(prods, cats, ['c'], ['S']).sort()).toEqual(['a', 'c'])
    expect(origenAsociacion(prods[0], cats, [], ['C'])).toBe('BEBIDAS')
    expect(origenAsociacion(prods[2], cats, ['c'], [])).toBe('producto')
    expect(reglasCortas({ minimo: 0, maximo: 20 })).toBe('Opcional, Mín. 0 Máx. 20')
    expect(pagina([1, 2, 3], 2, 2)).toEqual([3]); expect(totalPaginas([], 16)).toBe(1)
  })
})
