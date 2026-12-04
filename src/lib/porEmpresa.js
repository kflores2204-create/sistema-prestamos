// Filtro por empresa para las VISTAS y la tabla flujo_caja_arequipa.
// Esas piezas solo tienen `empresa_id` donde ya se aplico el esquema multiempresa (paquete 'tenencia',
// hoy: demo). En produccion (una sola empresa, sin ese esquema) la columna no existe y pedirla da error,
// asi que alli no se filtra: la RLS ya limita a las filas del usuario.
import { paquetesActivos } from '../modulos/registro'

export function esMultiempresa(empresa, env) {
  return paquetesActivos(empresa, env).includes('tenencia')
}

/** Aplica .eq('empresa_id') a una consulta de vista solo si el esquema multiempresa esta activo. */
export function porEmpresaVista(consulta, empresa, env) {
  return esMultiempresa(empresa, env) ? consulta.eq('empresa_id', empresa?.id) : consulta
}

/** Campos extra para un INSERT en flujo_caja_arequipa (empresa_id solo donde existe la columna). */
export function empresaParaFlujoArequipa(empresa, env) {
  return esMultiempresa(empresa, env) ? { empresa_id: empresa.id } : {}
}
