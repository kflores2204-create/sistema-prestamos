import { describe, it, expect } from 'vitest'
import { crc32, camposElegibles, columnasPlantilla, filasPlantilla, leerPlantilla, ubicarEncabezado, hojaCategorias, leerCategorias, fechaReporte } from './excelProductos'

const catalogos = [{ nombre: 'PRINCIPAL' }, { nombre: 'RAPPI' }]
const impuestos = [{ id: 'i18', nombre: 'IGV 18', tipo: 'igv', activo: true }, { id: 'rc13', nombre: 'RC 13', tipo: 'rc', activo: true }, { id: 'x', nombre: 'RC 5', tipo: 'rc', activo: false }]
const unidades = [{ codigo: 'NIU', nombre: 'Unidad' }, { codigo: 'KGM', nombre: 'Kilogramo' }]
const cats = [{ id: 'c1', nombre: 'CARTA GENERAL', sku: 'carta' }, { id: 's1', nombre: 'DESAYUNOS', padre_id: 'c1', sku: 'desayunos-67' }]
const prod = { id: 'u-1', nombre: 'Acai bowl', sku: 'ACAI', clase: 'producto', orden: 100, max_por_orden: 10, costo: 0, incrementar_en: 1, tipo_inventario: 'none',
  politica_inventario: 'continue', tiempo_preparacion: 10, activo: true, precio_editable: true, impuestos_personalizados: true, afecto_igv: true, igv_id: 'i18', impuestos: ['rc13'],
  exportacion_servicio: false, categoria_id: 's1', capacidad: 1, unidad_codigo: 'NIU' }
const precios = { 'u-1': [{ catalogo_nombre: 'PRINCIPAL', moneda: 'PEN', precio: 29, descuento: 0, precio_comparar: 0, activo: true }] }
const ctxExport = { cats, unidades, impuestos, precios }
const ctxImport = { catalogos, impuestos, unidades, sunat: new Set(['50192401']) }

describe('crc32', () => {
  it('coincide con el estándar', () => { expect(crc32('123456789')).toBe(0xcbf43926) })
})

describe('columnas', () => {
  it('actualización de precios con la dinámica v2: por moneda y campos elegidos', () => {
    expect(columnasPlantilla('precios', { catalogos, impuestos }).map((c) => c.titulo)).toEqual(['UUID', 'Nombre', 'Sku', 'Tipo', 'Maximo por orden', 'Marca', 'SKU Categoria', 'Moneda',
      'Precio en PRINCIPAL (USD)', 'Precio a comparar en PRINCIPAL (USD)', 'Precio en PRINCIPAL (PEN)', 'Precio a comparar en PRINCIPAL (PEN)',
      'Precio en RAPPI (USD)', 'Precio a comparar en RAPPI (USD)', 'Precio en RAPPI (PEN)', 'Precio a comparar en RAPPI (PEN)', 'CRC32-Precios'])
    const t = columnasPlantilla('precios', { catalogos: [{ nombre: 'PRINCIPAL' }], impuestos, campos: ['marca'] }).map((c) => c.titulo)
    expect(t).toEqual(['UUID', 'Nombre', 'Sku', 'Marca', 'Precio en PRINCIPAL (USD)', 'Precio a comparar en PRINCIPAL (USD)', 'Precio en PRINCIPAL (PEN)', 'Precio a comparar en PRINCIPAL (PEN)', 'CRC32-Precios'])
    expect(camposElegibles('precios').map((c) => c.clave)).toEqual(['tipo', 'max_por_orden', 'marca', 'categoria_sku', 'moneda'])
  })
  it('actualización de productos por moneda, impuestos activos y CRC por grupo', () => {
    const t = columnasPlantilla('productos', { catalogos: [{ nombre: 'PRINCIPAL' }], impuestos }).map((c) => c.titulo)
    expect(t).toContain('Codigo de producto SUNAT')
    expect(t.slice(-9)).toEqual(['Precio en PRINCIPAL (USD)', 'Precio a comparar en PRINCIPAL (USD)', 'Precio en PRINCIPAL (PEN)', 'Precio a comparar en PRINCIPAL (PEN)',
      'Impuesto IGV 18', 'Impuesto RC 13', 'CRC32 Productos', 'CRC32 Precios', 'CRC32 Impuestos'])
    const c = columnasPlantilla('productos', { catalogos: [{ nombre: 'PRINCIPAL' }], impuestos, campos: ['marca', 'precios'] }).map((x) => x.titulo)
    expect(c).toEqual(['UUID', 'Nombre', 'Sku', 'Marca', 'Precio en PRINCIPAL (USD)', 'Precio a comparar en PRINCIPAL (USD)', 'Precio en PRINCIPAL (PEN)', 'Precio a comparar en PRINCIPAL (PEN)', 'CRC32 Productos', 'CRC32 Precios'])
  })
  it('listado con tildes y sin UUID', () => {
    const t = columnasPlantilla('listado', { catalogos, impuestos }).map((c) => c.titulo)
    expect(t[0]).toBe('Nombre'); expect(t).toContain('Número de serie'); expect(t).toContain('SKU Categoría')
  })
})

describe('ida y vuelta', () => {
  const cols = columnasPlantilla('productos', { catalogos, impuestos })
  const matriz = () => [cols.map((c) => c.titulo), ...filasPlantilla([prod], cols, ctxExport).map((f) => f.map((v) => (v === '' ? null : v)))]
  it('exporta valores como IDPOS', () => {
    const [enc, fila] = matriz()
    const v = (t) => fila[enc.indexOf(t)]
    expect(v('Tipo')).toBe('product'); expect(v('SKU Categoria')).toBe('desayunos-67'); expect(v('Tipo de unidad')).toBe('Unidad')
    expect(v('Precio en PRINCIPAL (PEN)')).toBe(29); expect(v('Precio en RAPPI (PEN)')).toBeNull(); expect(v('Impuesto IGV 18')).toBe(1); expect(v('Impuesto RC 13')).toBe(1)
  })
  it('fila sin cambios se salta; con cambios se importa', () => {
    const m = matriz()
    expect(leerPlantilla(m, ctxImport)).toMatchObject({ productos: [], sinCambios: 1, errores: [] })
    m[1][m[0].indexOf('Precio en PRINCIPAL (PEN)')] = 31
    const r = leerPlantilla(m, ctxImport)
    expect(r.sinCambios).toBe(0)
    expect(r.productos[0]).toMatchObject({ fila: 2, id: 'u-1', sku: 'ACAI', clase: 'producto', unidad_codigo: 'NIU', categoria_sku: 'desayunos-67', impuestos: ['IGV 18', 'RC 13'] })
    expect(r.productos[0].precios).toContainEqual({ catalogo: 'PRINCIPAL', moneda: 'PEN', precio: 31, precio_comparar: 0 })
    expect(r.productos[0].precios).toContainEqual({ catalogo: 'RAPPI', moneda: 'USD', precio: null, precio_comparar: 0 })
  })
})

describe('leer archivos de IDPOS', () => {
  const enc = ['Nombre', 'Alias', 'Orden', 'Numero de serie', 'Sku', 'Codigo de producto SUNAT', 'Tipo', 'Tipo de inventario', 'Politica de inventario', 'Disponible',
    'SKU Categoria', 'Tipo de unidad', 'Moneda', 'Precio en PRINCIPAL', 'Impuesto IGV 18', 'Preparar en COCINA']
  it('creación: valores en español, minúsculas y "Preparar en" ignorado', () => {
    const r = leerPlantilla([enc, ['Pan', null, 100, null, 'pan-1', '50192401', 'topping', 'compuesto', 'deny', 1, 'vitrina', 'kilogramo', 'PEN', 5, 0, 1], []], ctxImport)
    expect(r.errores).toEqual([])
    expect(r.productos[0]).toMatchObject({ sku: 'pan-1', clase: 'topping', tipo_inventario: 'compound', politica_inventario: 'deny', activo: true, unidad_codigo: 'KGM', codigo_sunat: '50192401' })
    expect(r.avisos[0]).toMatch(/Preparar en/)
  })
  it('reporta errores por fila y catálogos inexistentes', () => {
    const r = leerPlantilla([enc, ['Pan', null, 100, null, 'pan-1', '999', 'cosa', 'x', 'y', 2, 'v', 'litro?', 'CLP', -1, 0, 0], ['Sin sku']], ctxImport)
    expect(r.errores.join(' ')).toMatch(/Fila 2: código de producto SUNAT 999/)
    expect(r.errores).toContain('Fila 3: falta el SKU.')
    expect(r.errores.filter((e) => e.startsWith('Fila 2')).length).toBeGreaterThanOrEqual(6)
    expect(leerPlantilla([['Nombre', 'Sku', 'Precio en UBER'], ['a', 'b', 1]], ctxImport).errores[0]).toMatch(/catálogo "UBER"/)
  })
  it('ubica encabezados del reporte (fila 12, columna B)', () => {
    const filas = Array.from({ length: 11 }, () => [])
    filas[2] = [null, 'Reporte de Listado de Productos']
    filas.push([null, 'UUID', 'Nombre', 'Sku'])
    expect(ubicarEncabezado(filas)).toBe(11)
  })
})

describe('categorías y fecha', () => {
  it('ruta padre > hija', () => {
    expect(hojaCategorias(cats)).toEqual([['CARTA GENERAL', 'carta'], ['CARTA GENERAL > DESAYUNOS', 'desayunos-67']])
    expect(leerCategorias([['Categoría', 'Sku'], ['A > B', 'b'], [null, null]])).toEqual([{ ruta: 'A > B', sku: 'b' }])
  })
  it('fecha de generación', () => { expect(fechaReporte(new Date('2026-12-12T00:02:00Z'))).toBe('11/12/2026 - 07:02 PM') })
})
