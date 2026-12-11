import { describe, it, expect } from 'vitest'
import { arbolCategorias, ubicacion, filtrarProductos, validarProducto } from './catalogoVentas'

const cats = [
  { id: 'b', nombre: 'Bebidas', padre_id: null, orden: 2 }, { id: 'c', nombre: 'Cocina', padre_id: null, orden: 1 },
  { id: 'b1', nombre: 'Cervezas', padre_id: 'b', orden: 1 }, { id: 'b2', nombre: 'Cócteles', padre_id: 'b', orden: 2 },
]
const prods = [
  { id: 1, nombre: 'Pilsen', sku: 'PIL', categoria_id: 'b1', activo: true },
  { id: 2, nombre: 'Lomo', sku: 'LOMO', categoria_id: 'c', activo: true },
  { id: 3, nombre: 'Pisco sour', sku: 'PS', categoria_id: 'b2', activo: false, codigo_barras: '775000' },
]

describe('categorías', () => {
  it('ordena y anida en dos niveles', () => {
    const a = arbolCategorias(cats)
    expect(a.map((x) => x.cat.nombre)).toEqual(['Cocina', 'Bebidas'])
    expect(a[1].subs.map((s) => s.nombre)).toEqual(['Cervezas', 'Cócteles'])
  })
  it('una subcategoría encontrada trae a su categoría', () => {
    expect(arbolCategorias(cats, 'cerv')).toEqual([{ cat: cats[0], subs: [cats[2]] }])
  })
  it('ubica la categoría y subcategoría del producto', () => {
    expect(ubicacion('b1', cats)).toEqual({ categoria: cats[0], subcategoria: cats[2] })
    expect(ubicacion('c', cats).subcategoria).toBe(null)
  })
})

describe('productos', () => {
  it('la categoría incluye sus subcategorías y se filtra por estado', () => {
    expect(filtrarProductos(prods, cats, { categoria: 'b' }).map((p) => p.id)).toEqual([1])
    expect(filtrarProductos(prods, cats, { categoria: 'b', estado: 'todos' }).map((p) => p.id)).toEqual([1, 3])
    expect(filtrarProductos(prods, cats, { texto: '775', estado: 'todos' }).map((p) => p.id)).toEqual([3])
  })
  it('valida lo mínimo', () => {
    expect(validarProducto({ nombre: 'X', sku: 'X', precio: '10' })).toBe('')
    expect(validarProducto({ nombre: 'X', sku: '', precio: '10' })).toMatch(/SKU/)
    expect(validarProducto({ nombre: 'X', sku: 'X', precio: '10', reservable: true })).toMatch(/duración/)
  })
})
