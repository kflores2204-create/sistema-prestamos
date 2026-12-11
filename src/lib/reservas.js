// Logica pura del modulo de reservas (sin React ni Supabase): fechas, horarios, estados y mensajes.
// La disponibilidad REAL la calcula la base (reservas_disponibilidad); aqui solo se presenta.

export const ZONA_POR_DEFECTO = 'America/Lima'

export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export const ESTADOS_CITA = {
  pendiente: { nombre: 'Pendiente', clase: 'en-proceso' },
  confirmada: { nombre: 'Confirmada', clase: 'pagado' },
  atendida: { nombre: 'Atendida', clase: 'pagado' },
  cancelada: { nombre: 'Cancelada', clase: 'pendiente' },
  no_asistio: { nombre: 'No asistió', clase: 'pendiente' },
}

/** Acciones que el panel ofrece segun el estado actual (la base valida lo mismo). */
export function accionesCita(estado) {
  if (estado === 'pendiente') return ['confirmada', 'atendida', 'no_asistio', 'cancelada']
  if (estado === 'confirmada') return ['atendida', 'no_asistio', 'cancelada']
  return []
}

export const ETIQUETA_ACCION = {
  confirmada: 'Confirmar', atendida: 'Marcar atendida', no_asistio: 'No asistió', cancelada: 'Cancelar cita',
}

/** 'YYYY-MM-DD' de una fecha en una zona horaria. */
export function fechaISOEnZona(fecha = new Date(), zona = ZONA_POR_DEFECTO) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha)
}

/** 'HH:MM' de un instante en una zona horaria. */
export function horaEnZona(fecha, zona = ZONA_POR_DEFECTO) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(fecha))
}

/** Suma dias a una fecha ISO sin depender de la zona del navegador. */
export function sumarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

/** 0 = domingo, para una fecha ISO. */
export function diaSemana(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function fechaLarga(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return `${DIAS[diaSemana(iso)]} ${d} de ${MESES[m - 1]}${y !== new Date().getFullYear() ? ` de ${y}` : ''}`
}

export function fechaCorta(iso) {
  const [, m, d] = iso.split('-').map(Number)
  return { dia: DIAS_CORTOS[diaSemana(iso)], numero: d, mes: MESES_CORTOS[m - 1] }
}

/** Dias que la clienta puede elegir: desde hoy hasta el maximo, marcando los que el local abre. */
export function diasReservables(hoy, maxDias, horarios) {
  const abiertos = new Set((horarios || []).map((h) => Number(h.dia)))
  const dias = []
  for (let i = 0; i <= maxDias; i++) {
    const iso = sumarDias(hoy, i)
    dias.push({ iso, abierto: abiertos.has(diaSemana(iso)) })
  }
  return dias
}

/** Agrupa por dia: { 1: [{abre, cierra}], ... } y texto "09:00 – 13:00 · 15:00 – 20:00". */
export function horarioPorDia(horarios) {
  const mapa = {}
  for (const h of horarios || []) {
    const dia = Number(h.dia ?? h.dia_semana)
    ;(mapa[dia] ||= []).push({ abre: String(h.abre).slice(0, 5), cierra: String(h.cierra).slice(0, 5) })
  }
  for (const k of Object.keys(mapa)) mapa[k].sort((a, b) => a.abre.localeCompare(b.abre))
  return mapa
}

export function textoHorarioDia(rangos) {
  if (!rangos?.length) return 'Cerrado'
  return rangos.map((r) => `${r.abre} – ${r.cierra}`).join(' · ')
}

/** Valida los rangos de un dia: formato, inicio < fin y sin cruces. Devuelve '' si esta bien. */
export function validarRangos(rangos) {
  const ok = /^([01]\d|2[0-3]):[0-5]\d$/
  const lista = [...rangos].sort((a, b) => a.abre.localeCompare(b.abre))
  for (let i = 0; i < lista.length; i++) {
    const r = lista[i]
    if (!ok.test(r.abre) || !ok.test(r.cierra)) return 'Usa horas en formato 24 h (ej. 09:00).'
    if (r.abre >= r.cierra) return `El turno ${r.abre} – ${r.cierra} debe terminar después de empezar.`
    if (i > 0 && lista[i - 1].cierra > r.abre) return 'Hay turnos que se cruzan en el mismo día.'
  }
  return ''
}

/** 90 -> "1 h 30 min"; 45 -> "45 min". */
export function textoDuracion(min) {
  const m = Number(min) || 0
  const h = Math.floor(m / 60)
  const r = m % 60
  if (!h) return `${r} min`
  return r ? `${h} h ${r} min` : `${h} h`
}

export function formatearSoles(n) {
  return `S/ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Normaliza un celular: 9 digitos peruanos -> con 51. Devuelve '' si no es valido. */
export function normalizarTelefono(texto) {
  let d = String(texto || '').replace(/\D/g, '')
  if (d.length === 9) d = `51${d}`
  return d.length >= 11 && d.length <= 15 ? d : ''
}

/** Muestra "987 654 321" para celulares peruanos. */
export function telefonoLegible(tel) {
  const d = String(tel || '')
  const local = d.startsWith('51') && d.length === 11 ? d.slice(2) : d
  return local.length === 9 ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : `+${d}`
}

export function enlaceWhatsApp(telefono, texto) {
  const d = String(telefono || '').replace(/\D/g, '')
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`
}

/** Mensaje que la clienta envia al local tras reservar (confirmacion por WhatsApp). */
export function mensajeReservaCliente({ local, servicio, fechaISO, hora, nombre, numero }) {
  return `Hola ${local} 👋 Acabo de reservar:\n• ${servicio}\n• ${fechaLarga(fechaISO)} a las ${hora}\n• A nombre de ${nombre}\nReserva N° ${numero}. ¿Me confirman, por favor?`
}

/** Recordatorio que el local envia a la clienta. */
export function mensajeRecordatorio({ local, cliente, servicio, inicio, zona = ZONA_POR_DEFECTO, profesional }) {
  const nombre = String(cliente || '').trim().split(/\s+/)[0] || ''
  const fecha = fechaLarga(fechaISOEnZona(new Date(inicio), zona))
  return `Hola ${nombre} ✨ Te recordamos tu cita en ${local}:\n• ${servicio}${profesional ? ` con ${profesional}` : ''}\n• ${fecha} a las ${horaEnZona(inicio, zona)}\nSi necesitas cambiarla, respóndenos por aquí. ¡Te esperamos!`
}

/** Convierte fecha + hora local del negocio a un instante ISO (con offset de Lima, que no tiene horario de verano). */
export function instanteLima(fechaISO, hora) {
  return `${fechaISO}T${hora}:00-05:00`
}

/** Minutos desde medianoche para 'HH:MM'. */
export function aMinutos(hora) {
  const [h, m] = String(hora).split(':').map(Number)
  return h * 60 + m
}

/**
 * Posicion de una cita en la grilla de la agenda: top y alto en % del rango visible.
 * Recorta lo que cae fuera del rango.
 */
export function posicionEnGrilla(inicioMin, finMin, desdeMin, hastaMin) {
  const total = hastaMin - desdeMin
  const a = Math.max(inicioMin, desdeMin)
  const b = Math.min(finMin, hastaMin)
  if (b <= a || total <= 0) return null
  return { top: ((a - desdeMin) / total) * 100, alto: ((b - a) / total) * 100 }
}

/** Rango de horas a mostrar en la agenda del dia: del horario del local, ampliado si hay citas fuera. */
export function rangoAgenda(rangosDia, citasMin) {
  let desde = 9 * 60
  let hasta = 20 * 60
  if (rangosDia?.length) {
    desde = Math.min(...rangosDia.map((r) => aMinutos(r.abre)))
    hasta = Math.max(...rangosDia.map((r) => aMinutos(r.cierra)))
  }
  for (const c of citasMin || []) {
    desde = Math.min(desde, c.inicio)
    hasta = Math.max(hasta, c.fin)
  }
  return { desde: Math.floor(desde / 60) * 60, hasta: Math.ceil(hasta / 60) * 60 }
}

/** Slug valido para la URL publica: minusculas, numeros y guiones (3 a 40). */
export function slugValido(slug) {
  return /^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/.test(String(slug || ''))
}

/** Mensaje entendible a partir de un error de Supabase. */
export function mensajeErrorReservas(error, accion = 'completar la acción') {
  const m = String(error?.message || '')
  if (/duplicate key.*slug|reservas_config_slug_key/i.test(m)) return 'Ese enlace ya lo usa otro negocio. Prueba con otro.'
  if (/row-level security|permission denied/i.test(m)) return `No tienes permiso para ${accion}.`
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
  if (/^[A-ZÁÉÍÓÚÑ][^\n]{3,200}$/.test(m) && !/violates|syntax|column|relation|function/i.test(m)) return m
  return `No se pudo ${accion}. Inténtalo de nuevo.`
}

/** Inicio y fin de un tstzrange que devuelve PostgREST: ["2026-12-11 13:00:00+00","2026-12-11 14:00:00+00"). */
export function limitesRango(texto) {
  const m = String(texto || '').match(/^[[(]"?([^",]+)"?,"?([^",\])]+)"?[\])]$/)
  if (!m) return [null, null]
  const iso = (x) => x.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')
  return [iso(m[1]), iso(m[2])]
}
