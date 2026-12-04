// Tema claro / oscuro. Preferencias: 'sistema' (sigue al dispositivo), 'claro', 'oscuro'.
// Se guarda por dispositivo (localStorage) y se aplica con data-theme="light|dark" en <html>.
// index.html aplica el tema ANTES de pintar para que no haya destello al abrir.
import { useSyncExternalStore } from 'react'

export const CLAVE = 'tema'
export const PREFERENCIAS = ['sistema', 'claro', 'oscuro']
export const COLOR_BARRA = { light: '#f8fafc', dark: '#0b0f1a' } // meta theme-color

export function leerPreferencia(storage) {
  try {
    const v = storage?.getItem(CLAVE)
    return PREFERENCIAS.includes(v) ? v : 'sistema'
  } catch { return 'sistema' }
}

/** Tema que realmente se ve: 'claro' | 'oscuro'. */
export function temaEfectivo(preferencia, sistemaEsOscuro) {
  if (preferencia === 'claro' || preferencia === 'oscuro') return preferencia
  return sistemaEsOscuro ? 'oscuro' : 'claro'
}

export function aplicarTema(efectivo, doc = document) {
  const valor = efectivo === 'oscuro' ? 'dark' : 'light'
  doc.documentElement.setAttribute('data-theme', valor)
  doc.documentElement.style.colorScheme = valor
  const meta = doc.querySelector?.('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', COLOR_BARRA[valor])
}

// ---- estado compartido entre componentes (boton del menu y pantalla de perfil) ----
const consulta = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
let preferencia = typeof window !== 'undefined' ? leerPreferencia(window.localStorage) : 'sistema'
const oyentes = new Set()
const avisar = () => oyentes.forEach((f) => f())
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f) }

function reaplicar() { aplicarTema(temaEfectivo(preferencia, Boolean(consulta?.matches))) }

export function setPreferencia(nueva) {
  if (!PREFERENCIAS.includes(nueva)) return
  preferencia = nueva
  try { window.localStorage.setItem(CLAVE, nueva) } catch { /* sin almacenamiento: vale solo esta sesion */ }
  // transicion suave solo durante el cambio (no siempre, para no gastar rendimiento)
  const raiz = document.documentElement
  raiz.classList.add('tema-transicion')
  reaplicar()
  window.setTimeout(() => raiz.classList.remove('tema-transicion'), 300)
  avisar()
}

/** Se llama una vez al arrancar la app. */
export function iniciarTema() {
  reaplicar()
  consulta?.addEventListener?.('change', () => { reaplicar(); avisar() })
  // al imprimir siempre se usa el tema claro (papel), y despues se restaura
  window.addEventListener('beforeprint', () => aplicarTema('claro'))
  window.addEventListener('afterprint', reaplicar)
  // otra pestana cambio el tema
  window.addEventListener('storage', (e) => {
    if (e.key === CLAVE) { preferencia = leerPreferencia(window.localStorage); reaplicar(); avisar() }
  })
}

export function usePreferenciaTema() {
  return useSyncExternalStore(suscribir, () => preferencia, () => 'sistema')
}

/** 'claro' | 'oscuro' segun la preferencia y el dispositivo. */
export function useTemaEfectivo() {
  const pref = usePreferenciaTema()
  const sistemaOscuro = useSyncExternalStore(suscribir, () => Boolean(consulta?.matches), () => false)
  return temaEfectivo(pref, sistemaOscuro)
}
