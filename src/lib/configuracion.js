// Reglas puras de Configuraciones (hub tipo IDPOS). Sin React ni Supabase: se prueban con vitest.

// Menú agrupado como en IDPOS > Configuraciones
export const GRUPOS_CONFIG = [
  { id: 'general', nombre: 'General', secciones: [
    { id: 'organizacion', nombre: 'Organización' },
    { id: 'sucursales', nombre: 'Sucursales' },
    { id: 'horarios', nombre: 'Horarios del local' },
    { id: 'reportes', nombre: 'Reportes' },
    { id: 'unidades', nombre: 'Unidades de medida' },
    { id: 'declaracion', nombre: 'Declaración' },
  ] },
  { id: 'contable', nombre: 'Contable', secciones: [
    { id: 'impuestos', nombre: 'Impuestos y monedas' },
    { id: 'catalogos', nombre: 'Catálogos' },
  ] },
  { id: 'ventas', nombre: 'Ventas', secciones: [
    { id: 'layout', nombre: 'Layout', enlace: 'layout' },
    { id: 'tienda', nombre: 'Experiencia de órdenes', enlace: '/configuracion/tienda' },
  ] },
  { id: 'relaciones', nombre: 'Gestión de relaciones', secciones: [
    { id: 'segmentos', nombre: 'Segmentos', enlace: '/clientes/canales', paquete: 'segmentacion' },
  ] },
]
export const SECCIONES_INTERNAS = GRUPOS_CONFIG.flatMap((g) => g.secciones.filter((s) => !s.enlace).map((s) => s.id))
export const SECCION_CONFIG_POR_DEFECTO = 'organizacion'
export const seccionConfigValida = (id) => (SECCIONES_INTERNAS.includes(id) ? id : SECCION_CONFIG_POR_DEFECTO)

// ---------- Turnos (Horarios del local) ----------
export function estadoTurno(t, ahora = new Date()) {
  const ini = new Date(t.inicio); const fin = new Date(t.fin)
  if (t.cerrado_en || fin <= ahora) return 'cerrado'
  if (ini > ahora) return 'programado'
  return 'en_curso'
}
export const ESTADOS_TURNO = { en_curso: 'En curso', programado: 'Programado', cerrado: 'Cerrado' }

export function duracionTexto(desde, hasta) {
  const min = Math.max(0, Math.round((new Date(hasta) - new Date(desde)) / 60000))
  const d = Math.floor(min / 1440); const h = Math.floor((min % 1440) / 60); const m = min % 60
  if (d > 0) return `${d} d${h ? ` ${h} h` : ''}`
  if (h > 0) return `${h} h${m ? ` ${m} min` : ''}`
  return `${m} min`
}

/** Un turno en curso que termina dentro de más de 24 h bloquea programar turnos de los días siguientes. */
export function alertaTurno(t, ahora = new Date()) {
  if (estadoTurno(t, ahora) !== 'en_curso') return null
  return new Date(t.fin) - ahora > 24 * 3600 * 1000 ? 'fin_lejano' : null
}

export function agruparTurnos(turnos, ahora = new Date()) {
  const g = { en_curso: [], programado: [], cerrado: [] }
  for (const t of turnos || []) g[estadoTurno(t, ahora)].push(t)
  g.programado.sort((a, b) => new Date(a.inicio) - new Date(b.inicio))
  g.cerrado.sort((a, b) => new Date(b.inicio) - new Date(a.inicio))
  return g
}

// ---------- Series (Organización) ----------
export const TIPOS_COMPROBANTE = [
  ['boleta', 'Boleta'], ['factura', 'Factura'], ['nota_credito', 'Nota de crédito'], ['nota_debito', 'Nota de débito'], ['guia_remision', 'Guía de remisión'],
]
export const nombreComprobante = (t) => (TIPOS_COMPROBANTE.find(([v]) => v === t) || [t, t])[1]

/** Agrupa las series por caja ("Series de tienda" = sin caja), con filtros. */
export function agruparSeries(series, cajas, { caja = '', serie = '', tipo = '' } = {}) {
  const q = serie.trim().toUpperCase()
  const filtradas = (series || []).filter((s) => s.activo !== false && (!caja || (s.caja_id || 'tienda') === caja) && (!tipo || s.tipo === tipo) && (!q || s.serie.includes(q)))
  const grupos = new Map()
  for (const s of filtradas) {
    const id = s.caja_id || 'tienda'
    if (!grupos.has(id)) grupos.set(id, { id, nombre: id === 'tienda' ? 'Series de tienda' : (cajas.find((c) => c.id === id)?.nombre || 'Caja'), series: [] })
    grupos.get(id).series.push(s)
  }
  const orden = TIPOS_COMPROBANTE.map(([v]) => v)
  return [...grupos.values()]
    .map((g) => ({ ...g, series: g.series.sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || a.serie.localeCompare(b.serie)) }))
    .sort((a, b) => (a.id === 'tienda' ? -1 : b.id === 'tienda' ? 1 : a.nombre.localeCompare(b.nombre)))
}

/** Serie SUNAT: 4 caracteres; boleta B###, factura F###, guía T###; notas siguen al comprobante que modifican. */
export function validarSerie(tipo, serie) {
  const s = (serie || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{4}$/.test(s)) return 'La serie tiene 4 caracteres (ej. B001).'
  const ini = { boleta: 'B', factura: 'F', guia_remision: 'T' }[tipo]
  if (ini && s[0] !== ini) return `La serie de ${nombreComprobante(tipo).toLowerCase()} empieza con ${ini}.`
  if ((tipo === 'nota_credito' || tipo === 'nota_debito') && !['B', 'F'].includes(s[0])) return 'La serie de una nota empieza con B o F, según el comprobante que modifica.'
  return ''
}

// ---------- Impuestos ----------
export const TIPOS_IMPUESTO = { igv: 'IGV', rc: 'Recargo al consumo', isc: 'ISC', icbper: 'ICBPER', otro: 'Otro' }
export function valorImpuesto(i) {
  return i.porcentaje !== null && i.porcentaje !== undefined ? `${Number(i.porcentaje)}%` : `S/ ${Number(i.monto).toFixed(2)}`
}
export function validarImpuesto({ tipo, nombre, porcentaje, monto }) {
  if (!['isc', 'otro'].includes(tipo)) return 'Solo puedes agregar ISC u otros impuestos.'
  if (!nombre?.trim()) return 'Escribe el nombre.'
  const p = porcentaje === '' || porcentaje === undefined ? null : Number(porcentaje)
  const m = monto === '' || monto === undefined ? null : Number(monto)
  if ((p === null) === (m === null)) return 'Indica un porcentaje o un monto fijo (solo uno).'
  if (p !== null && !(p > 0 && p <= 100)) return 'El porcentaje debe estar entre 0 y 100.'
  if (m !== null && !(m > 0)) return 'El monto debe ser mayor a 0.'
  return ''
}

// ---------- Unidades ----------
export const GRUPOS_UNIDAD = [['conteo', 'Conteo'], ['peso', 'Peso'], ['volumen', 'Volumen'], ['longitud', 'Longitud'], ['empaque', 'Empaque']]
export function filtrarUnidades(unidades, texto) {
  const q = (texto || '').trim().toLowerCase()
  if (!q) return unidades
  return unidades.filter((u) => [u.nombre, u.simbolo, u.codigo].some((x) => x.toLowerCase().includes(q)))
}

// ---------- Horarios de atención (sucursal) ----------
export function validarHorarioAtencion(abre, cierra) {
  if (!abre || !cierra) return 'Indica la hora de apertura y de cierre.'
  if (cierra <= abre) return 'El cierre debe ser después de la apertura.'
  return ''
}
