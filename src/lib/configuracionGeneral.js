// Secciones internas de Configuraciones > General (el detalle vive en ./configuracion.js, agrupado como IDPOS).
// El tema claro/oscuro NO va aqui: se cambia con el boton sol/luna del menu.
import { GRUPOS_CONFIG, SECCION_CONFIG_POR_DEFECTO, seccionConfigValida } from './configuracion'

export const SECCIONES_GENERAL = GRUPOS_CONFIG.flatMap((g) => g.secciones.filter((s) => !s.enlace))
export const SECCION_POR_DEFECTO = SECCION_CONFIG_POR_DEFECTO
export const seccionValida = seccionConfigValida

export const ETIQUETA_ROL = { admin: 'Administrador', miembro: 'Miembro' }
