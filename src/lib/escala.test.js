import { describe, it, expect } from 'vitest'
import { calcularEscala } from './escala'

describe('escala automática', () => {
  it('no cambia en celulares ni laptops chicas', () => {
    expect(calcularEscala(390)).toBe(1)
    expect(calcularEscala(1366)).toBe(1)
  })
  it('agranda en pantallas anchas y tiene tope', () => {
    expect(calcularEscala(1920)).toBe(1.41)
    expect(calcularEscala(1536)).toBe(1.12)
    expect(calcularEscala(3840)).toBe(1.6)
  })
})
