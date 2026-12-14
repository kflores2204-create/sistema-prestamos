import { describe, it, expect } from 'vitest'
import { HOJAS, filasActuales, leerGrupos, resumenCarga } from './excelGrupos'

const ctx = { toppings: new Set(['LECHE-ALM', 'LECHE-ENTERA']), productos: new Set(['LATTE', 'CAPU']), categorias: new Set(['cafes']), grupos: [{ nombre: 'Hielo', tipo: 'modificador' }] }
const hoja = (k, filas) => [HOJAS[k].columnas, ...filas]

describe('leerGrupos', () => {
  it('lee las tres hojas y deduce el tipo de las opciones', () => {
    const r = leerGrupos({
      grupos: hoja('grupos', [['Selecciona el tipo de leche 250ml', 'Topping', null, 1, 1, 1], [null, null, null, null, null, null]]),
      opciones: hoja('opciones', [['Selecciona el tipo de leche 250ml', null, 'leche-alm', null, 3, 1, 1], ['Hielo', null, null, 'Sin hielo', null, null, null]]),
      asociaciones: hoja('asociaciones', [['Selecciona el tipo de leche 250ml', null, 'latte', null], ['Selecciona el tipo de leche 250ml', null, null, 'CAFES']]),
    }, ctx)
    expect(r.errores).toEqual([])
    expect(r.grupos[0]).toMatchObject({ fila: 2, tipo: 'topping', minimo: 1, maximo: 1, activo: true })
    expect(r.opciones).toEqual([
      { fila: 2, grupo: 'Selecciona el tipo de leche 250ml', tipo: 'topping', sku: 'leche-alm', precio: 3, maximo: 1, activo: true },
      { fila: 3, grupo: 'Hielo', tipo: 'modificador', nombre: 'Sin hielo', precio: null, maximo: 1, activo: true }])
    expect(r.asociaciones.map((x) => x.producto_sku || x.categoria_sku)).toEqual(['latte', 'CAFES'])
    expect(resumenCarga(r)).toEqual({ grupos: 1, opciones: 2, asociaciones: 2, gruposTocados: 2 })
  })
  it('reporta errores por fila', () => {
    const r = leerGrupos({
      grupos: hoja('grupos', [['A', 'cosa', null, 0, 1, 1], ['B', 'topping', null, 2, 1, 1], ['C', 'topping', null, 0, 1, 1], ['c', 'topping', null, 0, 1, 1]]),
      opciones: hoja('opciones', [['C', null, 'NOEXISTE', null, null, 1, 1], ['C', null, 'LECHE-ALM', 'X', null, 1, 1], ['Z', null, 'LECHE-ALM', null, null, 1, 1]]),
      asociaciones: hoja('asociaciones', [['C', null, 'LATTE', 'cafes'], ['C', null, 'TOPPING1', null]]),
    }, ctx)
    const t = r.errores.join(' | ')
    expect(t).toMatch(/Grupos, fila 2: tipo «cosa»/)
    expect(t).toMatch(/Grupos, fila 3: el mínimo es mayor/)
    expect(t).toMatch(/Grupos, fila 5: el grupo «c» está repetido/)
    expect(t).toMatch(/Opciones, fila 2: no existe un topping con SKU NOEXISTE/)
    expect(t).toMatch(/Opciones, fila 3: llena solo/)
    expect(t).toMatch(/Opciones, fila 4: el grupo «Z» no existe/)
    expect(t).toMatch(/Asociaciones, fila 2: llena solo/)
    expect(t).toMatch(/Asociaciones, fila 3: no existe el producto TOPPING1/)
  })
  it('exporta los grupos actuales en el mismo formato', () => {
    const f = filasActuales({
      grupos: [{ id: 'g', nombre: 'Leche', tipo: 'topping', descripcion: null, minimo: 1, maximo: 1, activo: true }],
      opciones: [{ grupo_id: 'g', producto_id: 't', precio: null, maximo: 1, activo: true, orden: 0 }],
      asignaciones: [{ grupo_id: 'g', producto_id: 'p' }], grupoCategorias: [{ grupo_id: 'g', categoria_id: 'c' }],
      productos: [{ id: 't', sku: 'LECHE-ALM' }, { id: 'p', sku: 'LATTE' }], categorias: [{ id: 'c', sku: 'cafes' }],
    })
    expect(f.grupos).toEqual([['Leche', 'topping', null, 1, 1, 1]])
    expect(f.opciones).toEqual([['Leche', 'topping', 'LECHE-ALM', null, null, 1, 1]])
    expect(f.asociaciones).toEqual([['Leche', 'topping', null, 'cafes'], ['Leche', 'topping', 'LATTE', null]])
    const r = leerGrupos({ grupos: [HOJAS.grupos.columnas, ...f.grupos], opciones: [HOJAS.opciones.columnas, ...f.opciones], asociaciones: [HOJAS.asociaciones.columnas, ...f.asociaciones] }, { ...ctx, productos: new Set(['LATTE']) })
    expect(r.errores).toEqual([])
  })
})
