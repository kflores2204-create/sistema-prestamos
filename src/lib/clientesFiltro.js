// Clasificacion de clientes para las pestañas de la lista (funciones puras, se prueban en vitest).

/** Empresa = documento RUC. Persona = cualquier otro documento (DNI, carné, pasaporte) o sin documento. */
export function tipoCliente(cliente) {
  return cliente.tipo_documento === 'RUC' ? 'empresa' : 'persona'
}

/** pestaña: 'todos' | 'personas' | 'empresas' */
export function filtrarPorPestana(clientes, pestana) {
  if (pestana === 'personas') return clientes.filter((c) => tipoCliente(c) === 'persona')
  if (pestana === 'empresas') return clientes.filter((c) => tipoCliente(c) === 'empresa')
  return clientes
}

export function contarPestanas(clientes) {
  const empresas = clientes.filter((c) => tipoCliente(c) === 'empresa').length
  return { todos: clientes.length, personas: clientes.length - empresas, empresas }
}
