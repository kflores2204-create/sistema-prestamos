// Reglas puras de Ventas › Categorías y Productos.
const porOrden = (a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre, 'es')

/** Árbol de dos niveles [{ cat, subs }] con búsqueda (una subcategoría que coincide trae a su padre). */
export function arbolCategorias(categorias, texto = '') {
  const q = texto.trim().toLowerCase()
  const raices = categorias.filter((c) => !c.padre_id).sort(porOrden)
  return raices.map((cat) => {
    const subs = categorias.filter((c) => c.padre_id === cat.id).sort(porOrden)
    if (!q) return { cat, subs }
    const coincide = cat.nombre.toLowerCase().includes(q)
    const subsQ = subs.filter((s) => s.nombre.toLowerCase().includes(q))
    return coincide ? { cat, subs } : subsQ.length ? { cat, subs: subsQ } : null
  }).filter(Boolean)
}

/** Categoría principal y subcategoría de un producto. */
export function ubicacion(categoriaId, categorias) {
  const c = categorias.find((x) => x.id === categoriaId)
  if (!c) return { categoria: null, subcategoria: null }
  if (!c.padre_id) return { categoria: c, subcategoria: null }
  return { categoria: categorias.find((x) => x.id === c.padre_id) || null, subcategoria: c }
}

/** Filtra productos por texto (nombre, SKU, código de barras), categoría (incluye subcategorías), subcategoría y estado. */
export function filtrarProductos(productos, categorias, { texto = '', categoria = '', subcategoria = '', estado = 'activos' } = {}) {
  const q = texto.trim().toLowerCase()
  const raiz = Object.fromEntries(categorias.map((c) => [c.id, c.padre_id || c.id]))
  return productos.filter((p) =>
    (!q || [p.nombre, p.sku, p.codigo_barras].some((x) => x && x.toLowerCase().includes(q)))
    && (!categoria || raiz[p.categoria_id] === categoria)
    && (!subcategoria || p.categoria_id === subcategoria)
    && (estado === 'todos' || (estado === 'activos' ? p.activo : !p.activo)))
}

export function validarProducto(f) {
  if (!f.nombre?.trim()) return 'Escribe el nombre.'
  if (!f.sku?.trim()) return 'Escribe el código (SKU).'
  if (f.precio === '' || !(Number(f.precio) >= 0)) return 'Revisa el precio.'
  if (f.costo !== '' && f.costo !== null && f.costo !== undefined && !(Number(f.costo) >= 0)) return 'Revisa el costo.'
  if (f.reservable && !f.duracion_min) return 'Para reservarse por internet, el servicio necesita duración.'
  return ''
}
