import { describe, it, expect } from 'vitest'
import { SECCIONES_GENERAL, SECCION_POR_DEFECTO, seccionValida } from './configuracionGeneral'

describe('configuracionGeneral', () => {
  it('acepta las secciones conocidas', () => {
    for (const s of SECCIONES_GENERAL) expect(seccionValida(s.id)).toBe(s.id)
  })
  it('vuelve a la primera si el id es desconocido o falta', () => {
    expect(seccionValida('inexistente')).toBe(SECCION_POR_DEFECTO)
    expect(seccionValida(null)).toBe(SECCION_POR_DEFECTO)
    expect(seccionValida(undefined)).toBe(SECCION_POR_DEFECTO)
  })
  it('la seccion por defecto existe y los ids no se repiten', () => {
    expect(SECCIONES_GENERAL.some((s) => s.id === SECCION_POR_DEFECTO)).toBe(true)
    expect(new Set(SECCIONES_GENERAL.map((s) => s.id)).size).toBe(SECCIONES_GENERAL.length)
  })
})
