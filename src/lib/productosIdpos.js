// Reglas puras de Ventas › Productos con la experiencia de IDPOS (migración 0020).
// Un producto tiene una clase (producto, servicio, topping o combo) y un tipo (simple, variantes, receta, combo).

/** Opciones del modal "¿Qué quieres crear?". */
export const OPCIONES_CREAR = [
  { id: 'simple', titulo: 'Producto simple', detalle: 'Productos, toppings y servicios', tipo: 'simple' },
  { id: 'receta', titulo: 'Producto con receta', detalle: 'Productos asociados a un inventario con receta', tipo: 'receta' },
  { id: 'variantes', titulo: 'Producto con variantes', detalle: 'Productos con distintos tamaños o presentaciones', tipo: 'variantes' },
  { id: 'combo', titulo: 'Combo', detalle: 'Agrupa varios productos en uno solo', tipo: 'combo' },
]

export const CLASES = [['producto', 'Producto'], ['servicio', 'Servicio'], ['topping', 'Topping']]

/** Pestañas del listado, como IDPOS. */
export const PESTANAS = [
  ['todos', 'Todos'], ['simples', 'Productos simples'], ['variantes', 'Productos con variantes'], ['recetas', 'Productos con recetas'],
  ['toppings', 'Toppings'], ['servicios', 'Servicios'], ['combos', 'Combos'],
]

/** Etiqueta y tono de la insignia de tipo de un producto. */
export function etiquetaTipo(p) {
  if (p.tipo === 'combo' || p.clase === 'combo') return { texto: 'Combo', tono: 'combo' }
  if (p.clase === 'topping') return { texto: 'Topping', tono: 'topping' }
  if (p.clase === 'servicio') return { texto: 'Servicio', tono: 'servicio' }
  if (p.tipo === 'receta') return { texto: 'Producto con receta', tono: 'receta' }
  if (p.tipo === 'variantes') return { texto: 'Producto con variantes', tono: 'variantes' }
  return { texto: 'Producto simple', tono: 'simple' }
}

export function enPestana(p, pestana) {
  const t = etiquetaTipo(p).tono
  switch (pestana) {
    case 'simples': return t === 'simple'
    case 'variantes': return t === 'variantes'
    case 'recetas': return t === 'receta'
    case 'toppings': return t === 'topping'
    case 'servicios': return t === 'servicio'
    case 'combos': return t === 'combo'
    default: return true
  }
}

export const FILTROS_AVANZADOS_VACIOS = { impuestos: '', disponible: '', sinStock: '', precioEditable: '', detraccion: '' }

/** Filtro del listado: texto (nombre, SKU, código de barras, tags), catálogo, categoría, subcategoría, sin imagen y avanzados. */
export function filtrarListado(productos, categorias, preciosPorProducto, f) {
  const q = (f.texto || '').trim().toLowerCase()
  const raiz = Object.fromEntries(categorias.map((c) => [c.id, c.padre_id || c.id]))
  const si = (v, x) => v === '' || v === undefined || (v === 'si') === Boolean(x)
  const a = f.avanzados || FILTROS_AVANZADOS_VACIOS
  return productos.filter((p) => !p.eliminado_en
    && enPestana(p, f.pestana || 'todos')
    && (!q || [p.nombre, p.sku, p.codigo_barras, p.alias, ...(p.tags || [])].some((x) => x && x.toLowerCase().includes(q)))
    && (!f.catalogo || (preciosPorProducto[p.id] || []).some((x) => x.catalogo_id === f.catalogo && x.activo))
    && (!f.categoria || raiz[p.categoria_id] === f.categoria)
    && (!f.subcategoria || p.categoria_id === f.subcategoria)
    && (!f.sinImagen || !(p.imagenes?.length || p.imagen_url))
    && si(a.impuestos, p.impuestos_personalizados) && si(a.disponible, p.activo)
    && si(a.sinStock, p.politica_inventario === 'continue') && si(a.precioEditable, p.precio_editable)
    && si(a.detraccion, p.detraccion))
}

export const cuantosAvanzados = (a) => Object.values(a || {}).filter((v) => v !== '').length

/** Precio final de un catálogo (precio menos descuento). */
export const precioFinal = (x) => Math.max(0, (Number(x.precio) || 0) - (Number(x.descuento) || 0))

/** Límites de IDPOS. */
export const LIMITES = { nombre: 70, sku: 60, codigo_barras: 191, descripcion: 350, marca: 60, alias: 70, id_externo: 80 }

export function validarEditor(f) {
  if (!f.nombre?.trim()) return { paso: 'general', mensaje: 'Escribe el nombre del producto.' }
  if (f.nombre.trim().length > LIMITES.nombre) return { paso: 'general', mensaje: `El nombre admite hasta ${LIMITES.nombre} caracteres.` }
  if (!f.sku?.trim()) return { paso: 'general', mensaje: 'Escribe el SKU.' }
  if (!/^[A-Za-z0-9._-]+$/.test(f.sku.trim())) return { paso: 'general', mensaje: 'El SKU solo admite letras, números, punto, guion y guion bajo.' }
  if (f.detraccion && !/^\d{3}$/.test(f.detraccion)) return { paso: 'general', mensaje: 'Elige una categoría de detracción válida.' }
  if (!(Number(f.max_por_orden) > 0)) return { paso: 'general', mensaje: 'La cantidad máxima por orden debe ser mayor a 0.' }
  if (!(Number(f.capacidad) > 0)) return { paso: 'general', mensaje: 'La cantidad de la unidad debe ser mayor a 0.' }
  const t = Number(f.tiempo_preparacion)
  if (!(t >= 0 && t <= 600)) return { paso: 'general', mensaje: 'El tiempo de preparación va de 0 a 600 minutos.' }
  if (f.costo !== '' && f.costo != null && !(Number(f.costo) >= 0)) return { paso: 'general', mensaje: 'Revisa el costo del producto.' }
  if (f.clase === 'servicio' && f.reservable && !f.duracion_min) return { paso: 'general', mensaje: 'Para reservarse por internet, el servicio necesita duración.' }
  const activos = (f.precios || []).filter((x) => x.activo)
  if (!activos.length) return { paso: 'precio', mensaje: 'Activa el producto en al menos un catálogo.' }
  for (const x of activos) {
    if (x.precio === '' || !(Number(x.precio) >= 0)) return { paso: 'precio', mensaje: `Revisa el precio en ${x.nombre}.` }
    if (Number(x.descuento || 0) < 0 || Number(x.descuento || 0) > Number(x.precio)) return { paso: 'precio', mensaje: `El descuento en ${x.nombre} no puede superar el precio.` }
  }
  for (const d of f.descripciones_extra || []) if (!d.titulo?.trim() || !d.contenido?.trim()) return { paso: 'general', mensaje: 'Completa título y contenido de cada descripción adicional.' }
  return null
}

/** Fila de productos a guardar desde el formulario del editor. */
export function filaProducto(f) {
  const txt = (v) => (v || '').trim() || null
  return {
    nombre: f.nombre.trim(), sku: f.sku.trim().toUpperCase(), alias: txt(f.alias), marca: txt(f.marca), descripcion: txt(f.descripcion),
    tipo: f.tipo, clase: f.clase, activo: f.activo, categoria_id: f.subcategoria || f.categoria || null,
    codigo_barras: txt(f.codigo_barras), codigo_sunat: f.codigo_sunat || null, detraccion: f.detraccion || null,
    tags: [...new Set((f.tags || []).map((t) => t.trim()).filter(Boolean))],
    impuestos_personalizados: f.impuestos_personalizados,
    afecto_igv: f.impuestos_personalizados ? f.afecto_igv : true,
    igv_id: f.impuestos_personalizados && f.afecto_igv ? f.igv_id || null : null,
    impuestos: f.impuestos_personalizados ? f.impuestos : f.impuestosPorDefecto || [],
    id_externo: txt(f.id_externo), costo: f.costo === '' || f.costo == null ? null : Number(f.costo),
    max_por_orden: Number(f.max_por_orden), politica_inventario: f.politica_inventario, precio_editable: f.precio_editable,
    capacidad: Number(f.capacidad), unidad_codigo: f.unidad_codigo, exportacion_servicio: f.exportacion_servicio,
    tiempo_preparacion: Number(f.tiempo_preparacion), imagenes: f.imagenes || [], imagen_url: (f.imagenes || [])[0] || null,
    descripciones_extra: (f.descripciones_extra || []).map((d) => ({ titulo: d.titulo.trim(), contenido: d.contenido.trim() })),
    duracion_min: f.clase === 'servicio' && f.duracion_min ? Number(f.duracion_min) : null,
    reservable: f.clase === 'servicio' && Boolean(f.duracion_min) && Boolean(f.reservable),
  }
}

/** Nombres legibles de los campos del historial. */
const CAMPOS = {
  nombre: 'Nombre', sku: 'SKU', alias: 'Alias', marca: 'Marca', descripcion: 'Descripción', tipo: 'Tipo', clase: 'Clase', activo: 'Disponible',
  categoria_id: 'Categoría', codigo_barras: 'Código de barras', codigo_sunat: 'Código SUNAT', detraccion: 'Detracción', tags: 'Tags',
  impuestos_personalizados: 'Impuestos personalizados', afecto_igv: 'Afecto a IGV', igv_id: 'IGV', impuestos: 'Impuestos', id_externo: 'ID externo',
  costo: 'Costo', max_por_orden: 'Máximo por orden', politica_inventario: 'Vender sin stock', precio_editable: 'Precio editable',
  capacidad: 'Cantidad', unidad_codigo: 'Unidad', exportacion_servicio: 'Exportación de servicio', tiempo_preparacion: 'Tiempo de preparación',
  imagenes: 'Imágenes', imagen_url: 'Imagen', descripciones_extra: 'Descripción adicional', duracion_min: 'Duración', reservable: 'Reservable',
  eliminado_en: 'Eliminado', numero_serie: 'Número de serie', codigo_sap: 'Código SAP', incrementar_en: 'Incrementar en', tipo_inventario: 'Tipo de inventario',
}
export const nombreCampo = (c) => CAMPOS[c] || c

export const TIPOS_EDICION = { creado: 'Producto creado', editado: 'Producto editado', eliminado: 'Producto eliminado' }
export const CLASIFICACIONES = { producto: 'Producto', precio: 'Precio', impuestos: 'Impuestos', receta: 'Receta', toppings: 'Toppings', variantes: 'Variantes' }

/** Valor legible de un campo del historial. */
export function valorLegible(v, campo, ctx = {}) {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (campo === 'categoria_id') return ctx.categoria?.(v) || 'Otra categoría'
  if (campo === 'politica_inventario') return v === 'continue' ? 'Sí' : 'No'
  if (campo === 'impuestos') return (v || []).map((id) => ctx.impuesto?.(id) || 'Impuesto').join(', ') || '—'
  if (campo === 'igv_id') return ctx.impuesto?.(v) || 'IGV'
  if (Array.isArray(v)) return campo === 'imagenes' ? `${v.length} imagen(es)` : v.join(', ') || '—'
  if (typeof v === 'object') {
    if ('precio' in v) return `S/ ${Number(v.precio).toFixed(2)}${Number(v.descuento) ? ` (desc. ${Number(v.descuento).toFixed(2)})` : ''}${v.activo === false ? ' · inactivo' : ''}`
    return Array.isArray(v) ? `${v.length}` : 'Actualizado'
  }
  return String(v)
}

/** Categorías de detracción usadas en restaurantes y servicios (SPOT, anexo 3 de la R.S. 183-2004/SUNAT). */
export const DETRACCIONES = [
  ['012', 'Intermediación laboral y tercerización'], ['019', 'Arrendamiento de bienes'], ['020', 'Mantenimiento y reparación de bienes muebles'],
  ['021', 'Movimiento de carga'], ['022', 'Otros servicios empresariales'], ['024', 'Comisión mercantil'], ['025', 'Fabricación de bienes por encargo'],
  ['026', 'Servicio de transporte de personas'], ['027', 'Servicio de transporte de bienes'], ['030', 'Contratos de construcción'],
  ['037', 'Demás servicios gravados con el IGV'],
]
