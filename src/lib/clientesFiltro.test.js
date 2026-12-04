import { describe, it, expect } from 'vitest'
import { tipoCliente, filtrarPorPestana, contarPestanas } from './clientesFiltro'

const clientes = [
  { id: 1, tipo_documento: 'DNI' }, { id: 2, tipo_documento: 'RUC' },
  { id: 3, tipo_documento: 'Pasaporte' }, { id: 4, tipo_documento: 'Sin Documento' }, { id: 5 },
]

describe('clientes por pestaña', () => {
  it('RUC es empresa; lo demas es persona', () => {
    expect(clientes.map(tipoCliente)).toEqual(['persona', 'empresa', 'persona', 'persona', 'persona'])
  })
  it('filtra', () => {
    expect(filtrarPorPestana(clientes, 'todos')).toHaveLength(5)
    expect(filtrarPorPestana(clientes, 'empresas').map((c) => c.id)).toEqual([2])
    expect(filtrarPorPestana(clientes, 'personas').map((c) => c.id)).toEqual([1, 3, 4, 5])
  })
  it('cuenta', () => {
    expect(contarPestanas(clientes)).toEqual({ todos: 5, personas: 4, empresas: 1 })
  })
})
