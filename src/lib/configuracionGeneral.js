// Submodulos internos de Configuraciones > General. Para sumar uno: agregarlo aqui y
// renderizarlo en src/pages/ConfiguracionGeneral.jsx (mismo `id`).
export const SECCIONES_GENERAL = [
  { id: 'apariencia', nombre: 'Apariencia', detalle: 'Tema claro, oscuro o el del sistema' },
  { id: 'organizacion', nombre: 'Organización', detalle: 'Datos de la empresa y módulos activos' },
]

export const SECCION_POR_DEFECTO = 'apariencia'

/** Id de seccion valido: si viene vacio o desconocido (ej. un enlace viejo) vuelve a la primera. */
export function seccionValida(id) {
  return SECCIONES_GENERAL.some((s) => s.id === id) ? id : SECCION_POR_DEFECTO
}

export const ETIQUETA_ROL = { admin: 'Administrador', miembro: 'Miembro' }
