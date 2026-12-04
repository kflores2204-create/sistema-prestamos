import { describe, it, expect } from 'vitest'
import { PLANTILLAS, normalizarPaquetes, slugDeNombre, IDS_PAQUETES } from './paquetes'

describe('paquetes', () => {
  it('toda plantilla usa solo paquetes conocidos e incluye nucleo', () => {
    for (const p of PLANTILLAS) {
      expect(p.paquetes).toContain('nucleo')
      expect(p.paquetes.every((x) => IDS_PAQUETES.includes(x))).toBe(true)
    }
  })
  it('normaliza: agrega nucleo y quita repetidos', () => {
    expect(normalizarPaquetes(['tenencia', 'tenencia'])).toEqual(['nucleo', 'tenencia'])
  })
  it('rechaza paquetes desconocidos o entradas que no son lista', () => {
    expect(normalizarPaquetes(['nucleo', 'hackeo'])).toBeNull()
    expect(normalizarPaquetes('nucleo')).toBeNull()
  })
  it('slug sin tildes ni simbolos', () => {
    expect(slugDeNombre('  Rutina Café & Co.  ')).toBe('rutina-cafe-co')
  })
})
