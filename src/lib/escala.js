// Escala automática: el sistema se diseña para ~1366 px de ancho. En pantallas más anchas se agranda solo
// (como el zoom del navegador) para que llene la pantalla sin que el usuario tenga que subir el zoom.
// En celulares y pantallas chicas la escala es 1.
export const ANCHO_BASE = 1366
export const ESCALA_MAX = 1.6

export function calcularEscala(ancho) {
  if (!(ancho > ANCHO_BASE)) return 1
  return Math.round(Math.min(ESCALA_MAX, ancho / ANCHO_BASE) * 100) / 100
}

export function iniciarEscala() {
  const html = document.documentElement
  const aplicar = () => {
    const e = calcularEscala(window.innerWidth)
    html.style.setProperty('--escala', String(e))
    html.style.zoom = e === 1 ? '' : String(e)
  }
  aplicar()
  window.addEventListener('resize', aplicar)
  return () => window.removeEventListener('resize', aplicar)
}
