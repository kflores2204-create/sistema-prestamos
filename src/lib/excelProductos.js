// Plantillas Excel de productos con las mismas columnas que IDPOS (listado, listado v2, actualización masiva de
// precios, de productos, de productos v2 y creación masiva). Funciones puras: armar filas y leerlas de vuelta.
// UUID y CRC32 son referenciales: el CRC32 de cada grupo permite saltar las filas que no cambiaron.

const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')

/** CRC32 (IEEE) de un texto, como número sin signo. */
const TABLA = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0 }
  return t
})()
export function crc32(texto) {
  const bytes = new TextEncoder().encode(String(texto))
  let c = 0xffffffff
  for (const b of bytes) c = TABLA[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const CLASE_A_TIPO = { producto: 'product', servicio: 'service', topping: 'topping', combo: 'combo' }
const TIPO_A_CLASE = { product: 'producto', service: 'servicio', topping: 'topping', combo: 'combo', producto: 'producto', servicio: 'servicio' }
const INVENTARIO = { none: 'none', 'sin receta': 'none', simple: 'simple', compound: 'compound', compuesto: 'compound' }

/** Columnas base en el orden de IDPOS: [clave, título con tildes (listados), título sin tildes (plantillas)]. */
const BASE = [
  ['uuid', 'UUID'], ['nombre', 'Nombre'], ['alias', 'Alias'], ['orden', 'Orden'], ['numero_serie', 'Número de serie', 'Numero de serie'], ['sku', 'Sku'],
  ['codigo_barras', 'Código de barras', 'Codigo de barras'], ['codigo_sap', 'Código sap', 'Codigo sap'], ['codigo_sunat', 'Código de producto SUNAT', 'Codigo de producto SUNAT'],
  ['descripcion', 'Descripción', 'Descripcion'], ['tipo', 'Tipo'], ['max_por_orden', 'Máximo por orden', 'Maximo por orden'], ['marca', 'Marca'],
  ['costo', 'Costo unitario'], ['incrementar_en', 'Incrementar en'], ['tipo_inventario', 'Tipo de inventario'],
  ['politica_inventario', 'Política de inventario', 'Politica de inventario'], ['tiempo_preparacion', 'Tiempo de preparación (Minutos)', 'Tiempo de preparacion (Minutos)'],
  ['activo', 'Disponible'], ['precio_editable', 'Precio editable'], ['lugares_personalizados', 'Lugares de preparación personalizados'],
  ['impuestos_personalizados', 'Impuestos personalizados'], ['exportacion_servicio', 'Marcar como exportación de servicio'],
  ['categoria_sku', 'SKU Categoría', 'SKU Categoria'], ['capacidad', 'Capacidad'], ['unidad', 'Tipo de unidad'], ['moneda', 'Moneda'],
]
const GRUPO_PRODUCTOS = BASE.map(([k]) => k).filter((k) => !['uuid', 'moneda'].includes(k))

/** Las plantillas del menú Excel (todas con la dinámica v2 de IDPOS: elegir campos y precios por moneda). */
export const PLANTILLAS = {
  listado: { titulo: 'Listado de productos', archivo: 'listado_de_productos', reporte: true, conUuid: false, tildes: true, elegirCampos: true, filtros: true },
  precios: { titulo: 'Actualización masiva de precios', archivo: 'actualizacion_masiva_de_precios', modo: 'precios', conUuid: true, crc: true,
    reporte: true, nota: true, porMoneda: true, elegirCampos: true, campos: ['uuid', 'nombre', 'sku', 'tipo', 'max_por_orden', 'marca', 'categoria_sku', 'moneda'], soloPrecios: true },
  productos: { titulo: 'Actualización masiva de productos', archivo: 'actualizacion_masiva_de_productos', modo: 'actualizar', conUuid: true, crc: true,
    reporte: true, nota: true, porMoneda: true, elegirCampos: true },
  creacion: { titulo: 'Creación masiva de productos', archivo: 'creacion_masiva_de_productos', modo: 'crear', conUuid: false, vacia: true },
}

const FIJOS = ['uuid', 'nombre', 'sku', 'lugares_personalizados']
/** Campos que se pueden elegir en cada plantilla (siempre van UUID, Nombre y Sku; en precios, siempre los precios). */
export function camposElegibles(idPlantilla) {
  const pl = PLANTILLAS[idPlantilla]
  const base = BASE.filter(([k]) => !FIJOS.includes(k) && (!pl.campos || pl.campos.includes(k))).map(([k, t]) => ({ clave: k, titulo: t }))
  return pl.soloPrecios ? base : base.concat([{ clave: 'precios', titulo: 'Precios por catálogo' }, { clave: 'impuestos', titulo: 'Impuestos' }])
}

/** Columnas de una plantilla: [{ titulo, clave, grupo, catalogo?, moneda?, comparar?, impuesto? }]. */
export function columnasPlantilla(idPlantilla, { catalogos = [], impuestos = [], campos = null } = {}) {
  const pl = PLANTILLAS[idPlantilla]
  const elegido = (k) => !campos || ['uuid', 'nombre', 'sku'].includes(k) || (k === 'precios' && pl.soloPrecios) || campos.includes(k)
  const cols = []
  const claves = pl.campos || BASE.map(([k]) => k)
  for (const k of claves) {
    const def = BASE.find((b) => b[0] === k)
    if (k === 'uuid' && !pl.conUuid) continue
    if (!elegido(k)) continue
    cols.push({ clave: k, titulo: pl.tildes ? def[1] : def[2] || def[1], grupo: k === 'uuid' || k === 'moneda' ? null : 'productos' })
  }
  if (elegido('precios')) {
    const monedas = pl.porMoneda ? ['USD', 'PEN'] : [null]
    const orden = pl.soloPrecios ? catalogos : [...catalogos].reverse()
    for (const k of orden) for (const m of monedas) for (const comparar of [false, true]) {
      cols.push({ clave: 'precio', grupo: 'precios', catalogo: k.nombre, moneda: m || 'PEN', comparar,
        titulo: `${comparar ? 'Precio a comparar en' : 'Precio en'} ${k.nombre}${m ? ` (${m})` : ''}` })
    }
  }
  if (!pl.soloPrecios && elegido('impuestos')) {
    for (const i of impuestos.filter((x) => x.activo)) cols.push({ clave: 'impuesto', grupo: 'impuestos', impuesto: i.nombre, titulo: `Impuesto ${i.nombre}` })
  }
  if (pl.crc) {
    const grupos = [...new Set(cols.map((c) => c.grupo).filter(Boolean))]
    if (pl.soloPrecios) cols.push({ clave: 'crc', grupo: 'precios', titulo: 'CRC32-Precios' })
    else for (const g of ['productos', 'precios', 'impuestos']) if (grupos.includes(g)) cols.push({ clave: 'crc', grupo: g, titulo: `CRC32 ${g[0].toUpperCase()}${g.slice(1)}` })
  }
  return cols
}

/** Valor de un producto para una columna. ctx: { cats, unidades, impuestos, precios (por producto) }. */
export function valorColumna(p, col, ctx) {
  const b = (v) => (v ? 1 : 0)
  switch (col.clave) {
    case 'uuid': return p.id
    case 'tipo': return CLASE_A_TIPO[p.clase] || 'product'
    case 'activo': case 'precio_editable': case 'impuestos_personalizados': case 'exportacion_servicio': return b(p[col.clave])
    case 'lugares_personalizados': return 0
    case 'categoria_sku': return ctx.cats.find((c) => c.id === p.categoria_id)?.sku || ''
    case 'unidad': return ctx.unidades.find((u) => u.codigo === p.unidad_codigo)?.nombre || p.unidad_codigo
    case 'moneda': return 'PEN'
    case 'costo': return Number(p.costo || 0)
    case 'max_por_orden': case 'incrementar_en': case 'capacidad': return Number(p[col.clave] ?? 1)
    case 'precio': {
      const x = (ctx.precios[p.id] || []).find((y) => y.catalogo_nombre === col.catalogo && y.moneda === col.moneda && y.activo)
      if (!x) return ''
      return col.comparar ? Number(x.precio_comparar || 0) : Math.max(0, Number(x.precio) - Number(x.descuento || 0))
    }
    case 'impuesto': {
      if (!p.impuestos_personalizados) return 0
      const imp = ctx.impuestos.find((i) => i.nombre === col.impuesto)
      if (!imp) return 0
      return b(imp.tipo === 'igv' ? p.afecto_igv && p.igv_id === imp.id : (p.impuestos || []).includes(imp.id))
    }
    default: return p[col.clave] ?? ''
  }
}

const textoCrc = (valores) => valores.map((v) => (v === null || v === undefined ? '' : String(v))).join('|')

/** Filas de datos de una plantilla, con los CRC32 calculados. */
export function filasPlantilla(productos, cols, ctx) {
  return productos.map((p) => {
    const fila = cols.map((c) => (c.clave === 'crc' ? null : valorColumna(p, c, ctx)))
    cols.forEach((c, i) => {
      if (c.clave !== 'crc') return
      fila[i] = crc32(textoCrc(cols.map((x, j) => (x.grupo === c.grupo && x.clave !== 'crc' ? fila[j] : undefined)).filter((v) => v !== undefined)))
    })
    return fila
  })
}

/** Encuentra la fila de encabezados (con "Nombre" y "Sku") en las primeras filas de la hoja. */
export function ubicarEncabezado(filas) {
  for (let i = 0; i < Math.min(filas.length, 20); i++) {
    const n = (filas[i] || []).map(sinTildes)
    if (n.includes('sku') && n.includes('nombre')) return i
  }
  return -1
}

const numero = (v) => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(',', '.')))
function booleano(v) {
  const s = sinTildes(v)
  if (['1', 'si', 'true', 'verdadero', 'x'].includes(s)) return true
  if (['0', 'no', 'false', 'falso', ''].includes(s)) return false
  return null
}

/**
 * Lee las filas de una hoja (matriz de celdas) y arma el payload de importar_productos.
 * ctx: { unidades [{codigo, nombre}], catalogos [{nombre}], impuestos [{nombre}], sunat (Set de códigos) }.
 * Devuelve { productos, errores, avisos, sinCambios }.
 */
export function leerPlantilla(filas, ctx) {
  const errores = []; const avisos = []
  const h = ubicarEncabezado(filas)
  if (h < 0) return { productos: [], errores: ['No encontramos los encabezados (deben estar las columnas Nombre y Sku).'], avisos, sinCambios: 0 }
  const enc = filas[h].map((x) => (x === null || x === undefined ? '' : String(x).trim()))
  const porClave = {}
  const cols = []
  const ignoradas = new Set()
  const catalogos = new Map(ctx.catalogos.map((k) => [sinTildes(k.nombre), k.nombre]))
  const impuestos = new Map(ctx.impuestos.map((i) => [sinTildes(i.nombre), i.nombre]))
  enc.forEach((t, i) => {
    if (!t) return
    const n = sinTildes(t)
    const base = BASE.find(([, a, b]) => sinTildes(a) === n || (b && sinTildes(b) === n))
    if (base) { porClave[base[0]] = i; cols.push({ i, clave: base[0], grupo: ['uuid', 'moneda'].includes(base[0]) ? null : 'productos' }); return }
    let m = n.match(/^precio (a comparar )?en (.+?)(?: \((pen|usd)\))?$/)
    if (m) {
      const cat = catalogos.get(m[2])
      if (!cat) { errores.push(`El catálogo "${t.replace(/^Precio (a comparar )?en /i, '').replace(/ \((PEN|USD)\)$/i, '')}" no existe. Créalo en Configuraciones › Catálogos o quita la columna.`); return }
      cols.push({ i, clave: 'precio', grupo: 'precios', catalogo: cat, moneda: (m[3] || '').toUpperCase() || null, comparar: Boolean(m[1]) }); return
    }
    m = n.match(/^impuesto (.+)$/)
    if (m) {
      const imp = impuestos.get(m[1])
      if (!imp) { errores.push(`El impuesto "${t.slice(9)}" no existe en Configuraciones › Impuestos y monedas.`); return }
      cols.push({ i, clave: 'impuesto', grupo: 'impuestos', impuesto: imp }); return
    }
    m = n.match(/^crc32[- ](.+)$/)
    if (m) { const g = { productos: 'productos', precios: 'precios', impuestos: 'impuestos' }[m[1]]; if (g) cols.push({ i, clave: 'crc', grupo: g }); return }
    ignoradas.add(t)
  })
  if (errores.length) return { productos: [], errores, avisos, sinCambios: 0 }
  const preparar = [...ignoradas].filter((t) => /^preparar en /i.test(t))
  if (preparar.length) avisos.push(`Se ignoran ${preparar.length} columnas "Preparar en …": los lugares de preparación aún no están configurados.`)
  const otras = [...ignoradas].filter((t) => !/^preparar en /i.test(t))
  if (otras.length) avisos.push(`Columnas no reconocidas (se ignoran): ${otras.join(', ')}.`)

  const productos = []; let sinCambios = 0
  const unidades = (v) => {
    const s = sinTildes(v)
    return ctx.unidades.find((u) => sinTildes(u.nombre) === s || sinTildes(u.codigo) === s)?.codigo
  }
  for (let r = h + 1; r < filas.length; r++) {
    const fila = filas[r] || []
    const celda = (i) => { const v = fila[i]; return v && typeof v === 'object' && 'result' in v ? v.result : v && typeof v === 'object' && 'text' in v ? v.text : v }
    const nFila = r + 1
    const sku = String(celda(porClave.sku) ?? '').trim()
    const nombre = String(celda(porClave.nombre) ?? '').trim()
    if (!sku && !nombre) continue
    const err = (m) => errores.push(`Fila ${nFila}: ${m}`)
    if (!sku) { err('falta el SKU.'); continue }

    // CRC: si todos coinciden, la fila no cambió
    const crcs = cols.filter((c) => c.clave === 'crc')
    if (crcs.length && crcs.every((c) => {
      const vals = cols.filter((x) => x.grupo === c.grupo && x.clave !== 'crc').map((x) => normalizarParaCrc(celda(x.i)))
      return Number(celda(c.i)) === crc32(textoCrc(vals))
    })) { sinCambios++; continue }

    const out = { fila: nFila, sku }
    const precios = []; const imps = []
    let moneda = 'PEN'
    for (const c of cols) {
      const v = celda(c.i)
      switch (c.clave) {
        case 'uuid': if (v) out.id = String(v).trim(); break
        case 'nombre': if (nombre.length > 120) err('el nombre supera 120 caracteres.'); out.nombre = nombre; break
        case 'sku': break
        case 'tipo': { const t = TIPO_A_CLASE[sinTildes(v)]; if (v !== null && v !== undefined && v !== '' && !t) err(`tipo "${v}" no válido (product, service, topping).`); else if (t) out.clase = t; break }
        case 'tipo_inventario': { const t = INVENTARIO[sinTildes(v)]; if (v && !t) err(`tipo de inventario "${v}" no válido.`); else if (t) out.tipo_inventario = t; break }
        case 'politica_inventario': { const s = sinTildes(v); if (s && !['deny', 'continue'].includes(s)) err(`política de inventario "${v}" no válida (deny, continue).`); else if (s) out.politica_inventario = s; break }
        case 'activo': case 'precio_editable': case 'impuestos_personalizados': case 'exportacion_servicio': {
          if (v === null || v === undefined || v === '') break
          const bo = booleano(v); if (bo === null) err(`"${v}" no es 0 ni 1.`); else out[c.clave] = bo; break
        }
        case 'lugares_personalizados': break
        case 'orden': case 'tiempo_preparacion': { const n = numero(v); if (n === null) break; if (!Number.isInteger(n) || n < 0) err(`${c.clave === 'orden' ? 'orden' : 'tiempo de preparación'} inválido.`); else out[c.clave] = n; break }
        case 'max_por_orden': case 'incrementar_en': case 'capacidad': { const n = numero(v); if (n === null) break; if (!(n > 0)) err(`${c.clave.replace(/_/g, ' ')} debe ser mayor a 0.`); else out[c.clave] = n; break }
        case 'costo': { const n = numero(v); if (n === null) break; if (!(n >= 0)) err('costo inválido.'); else out.costo = n; break }
        case 'unidad': { if (!v) break; const u = unidades(v); if (!u) err(`unidad "${v}" no reconocida.`); else out.unidad_codigo = u; break }
        case 'moneda': { const s = String(v || 'PEN').trim().toUpperCase(); if (!['PEN', 'USD'].includes(s)) err(`moneda ${s} no disponible (solo PEN o USD).`); else moneda = s; break }
        case 'codigo_sunat': { const s = String(v ?? '').trim(); if (s && ctx.sunat && !ctx.sunat.has(s)) err(`código de producto SUNAT ${s} no reconocido.`); else out.codigo_sunat = s; break }
        case 'categoria_sku': out.categoria_sku = String(v ?? '').trim(); break
        case 'precio': {
          const n = numero(v)
          if (n !== null && !(n >= 0)) { err(`precio inválido en ${c.catalogo}.`); break }
          const mon = c.moneda || null
          let x = precios.find((y) => y.catalogo === c.catalogo && y.moneda === mon)
          if (!x) { x = { catalogo: c.catalogo, moneda: mon, precio: null, precio_comparar: 0 }; precios.push(x) }
          if (c.comparar) x.precio_comparar = n || 0; else x.precio = n
          break
        }
        case 'impuesto': if (booleano(v)) imps.push(c.impuesto); break
        case 'crc': break
        default: out[c.clave] = v === null || v === undefined ? '' : String(v).trim()
      }
    }
    if (cols.some((c) => c.clave === 'precio')) {
      // en plantillas sin "(PEN)/(USD)" la moneda sale de la columna Moneda
      out.precios = precios.map((x) => ({ ...x, moneda: x.moneda || moneda }))
      // v2: un precio vacío en USD y lleno en PEN es normal; solo se desactiva lo que se dejó vacío a propósito
    }
    if (cols.some((c) => c.clave === 'impuesto')) out.impuestos = imps
    if (out.impuestos_personalizados && out.impuestos && !out.impuestos.length) avisos.push(`Fila ${nFila}: impuestos personalizados sin ningún impuesto marcado; quedará exonerado de IGV.`)
    productos.push(out)
  }
  return { productos, errores, avisos, sinCambios }
}

/** Celdas leídas de un Excel convertidas como se escribieron (para comparar CRC). */
function normalizarParaCrc(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object' && 'result' in v) return v.result
  return v
}

/** Categorías con su ruta "PADRE > HIJA" y SKU, como la hoja Categorías de IDPOS. */
export function hojaCategorias(cats) {
  const porId = Object.fromEntries(cats.map((c) => [c.id, c]))
  return cats.map((c) => [c.padre_id ? `${porId[c.padre_id]?.nombre || ''} > ${c.nombre}` : c.nombre, c.sku])
    .sort((a, b) => a[0].localeCompare(b[0], 'es'))
}

/** Lee la hoja Categorías (ruta, sku) de una plantilla. */
export function leerCategorias(filas) {
  const out = []
  for (const f of filas || []) {
    const ruta = String(f?.[0] ?? '').trim(); const sku = String(f?.[1] ?? '').trim()
    if (!ruta || sinTildes(ruta) === 'categoria') continue
    out.push({ ruta, sku })
  }
  return out
}

/** "11/12/2026 - 07:02 PM" en hora de Lima. */
export function fechaReporte(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
    .formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.day}/${p.month}/${p.year} - ${p.hour}:${p.minute} ${p.dayPeriod}`
}
