import { describe, it, expect } from 'vitest'
import { etiquetaTipo, enPestana, filtrarListado, validarEditor, filaProducto, precioFinal, valorLegible, cuantosAvanzados, FILTROS_AVANZADOS_VACIOS } from './productosIdpos'

const cats = [{ id: 'c1', nombre: 'Cocina' }, { id: 's1', nombre: 'Entradas', padre_id: 'c1' }, { id: 'c2', nombre: 'Bar' }]
const prods = [
  { id: 'p1', nombre: 'Ceviche', sku: 'CEV', tipo: 'simple', clase: 'producto', categoria_id: 's1', activo: true, tags: ['marino'], imagenes: [], politica_inventario: 'continue', precio_editable: false },
  { id: 'p2', nombre: 'Lomo', sku: 'LOMO', tipo: 'receta', clase: 'producto', categoria_id: 'c1', activo: false, imagenes: ['x'], impuestos_personalizados: true, politica_inventario: 'deny' },
  { id: 'p3', nombre: 'Extra queso', sku: 'QUESO', tipo: 'simple', clase: 'topping', categoria_id: 'c2', activo: true, imagenes: [] },
  { id: 'p4', nombre: 'Borrado', sku: 'X', tipo: 'simple', clase: 'producto', activo: true, eliminado_en: '2026-01-01' },
]
const precios = { p1: [{ catalogo_id: 'k1', activo: true }], p2: [{ catalogo_id: 'k2', activo: true }] }

describe('etiquetas y pestañas', () => {
  it('etiqueta según clase y tipo', () => {
    expect(etiquetaTipo(prods[0]).texto).toBe('Producto simple')
    expect(etiquetaTipo(prods[1]).texto).toBe('Producto con receta')
    expect(etiquetaTipo(prods[2]).texto).toBe('Topping')
    expect(etiquetaTipo({ tipo: 'simple', clase: 'servicio' }).texto).toBe('Servicio')
    expect(etiquetaTipo({ tipo: 'combo', clase: 'combo' }).texto).toBe('Combo')
  })
  it('pestañas', () => {
    expect(enPestana(prods[2], 'toppings')).toBe(true)
    expect(enPestana(prods[2], 'simples')).toBe(false)
    expect(enPestana(prods[1], 'recetas')).toBe(true)
  })
})

describe('filtrarListado', () => {
  const base = { texto: '', pestana: 'todos', avanzados: FILTROS_AVANZADOS_VACIOS }
  it('oculta eliminados y busca en tags', () => {
    expect(filtrarListado(prods, cats, precios, base).map((p) => p.id)).toEqual(['p1', 'p2', 'p3'])
    expect(filtrarListado(prods, cats, precios, { ...base, texto: 'marin' }).map((p) => p.id)).toEqual(['p1'])
  })
  it('catálogo, categoría con subcategorías y sin imagen', () => {
    expect(filtrarListado(prods, cats, precios, { ...base, catalogo: 'k2' }).map((p) => p.id)).toEqual(['p2'])
    expect(filtrarListado(prods, cats, precios, { ...base, categoria: 'c1' }).map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(filtrarListado(prods, cats, precios, { ...base, sinImagen: true }).map((p) => p.id)).toEqual(['p1', 'p3'])
  })
  it('avanzados', () => {
    const a = { ...FILTROS_AVANZADOS_VACIOS, disponible: 'no' }
    expect(filtrarListado(prods, cats, precios, { ...base, avanzados: a }).map((p) => p.id)).toEqual(['p2'])
    expect(filtrarListado(prods, cats, precios, { ...base, avanzados: { ...FILTROS_AVANZADOS_VACIOS, sinStock: 'si' } }).map((p) => p.id)).toEqual(['p1'])
    expect(cuantosAvanzados(a)).toBe(1)
  })
})

describe('editor', () => {
  const ok = { nombre: 'Brunch', sku: 'BRUNCH-1', max_por_orden: 100, capacidad: 1, tiempo_preparacion: 10, costo: '', clase: 'producto', precios: [{ nombre: 'PRINCIPAL', activo: true, precio: '45', descuento: '5' }] }
  it('valida campos y catálogo', () => {
    expect(validarEditor(ok)).toBeNull()
    expect(validarEditor({ ...ok, nombre: 'x'.repeat(71) }).paso).toBe('general')
    expect(validarEditor({ ...ok, sku: 'con espacio' }).mensaje).toMatch(/SKU/)
    expect(validarEditor({ ...ok, precios: [{ ...ok.precios[0], activo: false }] }).paso).toBe('precio')
    expect(validarEditor({ ...ok, precios: [{ ...ok.precios[0], descuento: '50' }] }).mensaje).toMatch(/descuento/)
    expect(validarEditor({ ...ok, descripciones_extra: [{ titulo: 'Info', contenido: '' }] }).mensaje).toMatch(/descripción/)
  })
  it('fila: impuestos por defecto si no se personalizan y primera imagen', () => {
    const f = filaProducto({ ...ok, tipo: 'simple', activo: true, impuestos_personalizados: false, afecto_igv: false, igv_id: 'x', impuestos: ['a'], impuestosPorDefecto: ['icb'], unidad_codigo: 'NIU',
      tags: [' a ', 'a', ''], imagenes: ['u1', 'u2'], descripciones_extra: [], politica_inventario: 'continue', subcategoria: 's1', categoria: 'c1' })
    expect(f.afecto_igv).toBe(true); expect(f.igv_id).toBeNull(); expect(f.impuestos).toEqual(['icb'])
    expect(f.tags).toEqual(['a']); expect(f.imagen_url).toBe('u1'); expect(f.categoria_id).toBe('s1'); expect(f.sku).toBe('BRUNCH-1')
  })
  it('precio final y valores legibles', () => {
    expect(precioFinal({ precio: '45', descuento: '5' })).toBe(40)
    expect(valorLegible(true)).toBe('Sí')
    expect(valorLegible({ precio: 50, descuento: 0, activo: true })).toBe('S/ 50.00')
    expect(valorLegible('c1', 'categoria_id', { categoria: () => 'Cocina' })).toBe('Cocina')
  })
})
