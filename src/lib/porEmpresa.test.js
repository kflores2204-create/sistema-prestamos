import { describe, it, expect } from 'vitest'
import { esMultiempresa, porEmpresaVista, empresaParaFlujoArequipa } from './porEmpresa'

const consultaFalsa = () => { const llamadas = []; return { llamadas, eq(c, v) { llamadas.push([c, v]); return this } } }
const prod = { id: 'E1' }                                   // sin `paquetes`: nucleo + prestamos
const demo = { id: 'E2', paquetes: ['nucleo', 'tenencia'] } // esquema multiempresa

describe('porEmpresa', () => {
  it('en produccion (sin tenencia) NO agrega empresa_id a las vistas', () => {
    const q = consultaFalsa()
    expect(porEmpresaVista(q, prod, {})).toBe(q)
    expect(q.llamadas).toEqual([])
    expect(esMultiempresa(prod, {})).toBe(false)
  })
  it('con tenencia filtra por la empresa', () => {
    const q = consultaFalsa()
    porEmpresaVista(q, demo, {})
    expect(q.llamadas).toEqual([['empresa_id', 'E2']])
  })
  it('tenencia por entorno tambien cuenta', () => {
    expect(esMultiempresa(prod, { VITE_PAQUETES_EXTRA: 'tenencia' })).toBe(true)
  })
  it('flujo de Arequipa: empresa_id solo con tenencia', () => {
    expect(empresaParaFlujoArequipa(prod, {})).toEqual({})
    expect(empresaParaFlujoArequipa(demo, {})).toEqual({ empresa_id: 'E2' })
  })
})
