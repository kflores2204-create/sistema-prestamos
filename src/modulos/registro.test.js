import { describe, it, expect } from 'vitest'
import {
  MODULOS, PAQUETES_POR_DEFECTO, menuPara, filtrarMenu, paquetesDeEntorno, todasLasRutas, coincideRuta, hojaActiva, paquetesActivos,
} from './registro'

const ctxAdmin = { rol: 'admin', paquetes: PAQUETES_POR_DEFECTO }

function nombresDelMenu(ctx) {
  return menuPara(ctx).flatMap((a) => a.modulos.flatMap((m) => (m.submodulos ? m.submodulos.map((s) => s.nombre) : [m.nombre])))
}

describe('registro de modulos', () => {
  it('no repite ids de modulos ni rutas', () => {
    const ids = MODULOS.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    const rutas = todasLasRutas().map((r) => r.ruta)
    expect(new Set(rutas).size).toBe(rutas.length)
  })

  it('cada entrada con ruta tiene una vista', () => {
    for (const r of todasLasRutas()) expect(r.vista, r.ruta).toBeTruthy()
  })

  it('el admin ve todo el menu actual', () => {
    expect(nombresDelMenu(ctxAdmin)).toEqual([
      'Dashboard', 'Cuentas', 'Cronograma de cliente', 'Cobros del día', 'Cuadre de caja', 'Clientes', 'General', 'Equipo',
    ])
  })

  it('un miembro no ve Equipo', () => {
    expect(nombresDelMenu({ rol: 'miembro', paquetes: PAQUETES_POR_DEFECTO })).not.toContain('Equipo')
    expect(nombresDelMenu({ rol: 'miembro', paquetes: PAQUETES_POR_DEFECTO })).not.toContain('General')
  })

  it('si el rol aun no se conoce no se oculta nada', () => {
    expect(nombresDelMenu({ rol: null, paquetes: PAQUETES_POR_DEFECTO })).toContain('Equipo')
  })

  it('el paquete tenencia no aparece por defecto (no existe en produccion)', () => {
    expect(nombresDelMenu(ctxAdmin)).not.toContain('Locales')
    expect(paquetesActivos(null)).not.toContain('tenencia')
  })

  it('con el paquete tenencia el admin ve Roles; las sucursales viven dentro de General; el miembro no', () => {
    const conTenencia = { rol: 'admin', paquetes: [...PAQUETES_POR_DEFECTO, 'tenencia'] }
    expect(nombresDelMenu(conTenencia)).toEqual(expect.arrayContaining(['General', 'Roles y permisos']))
    expect(nombresDelMenu(conTenencia)).not.toContain('Locales')
    expect(nombresDelMenu({ ...conTenencia, rol: 'miembro' })).not.toContain('Roles y permisos')
  })

  it('sin el paquete de prestamos solo quedan los modulos del nucleo', () => {
    expect(nombresDelMenu({ rol: 'admin', paquetes: ['nucleo'] })).toEqual(['Dashboard', 'Clientes', 'General', 'Equipo'])
  })

  it('no deja areas ni modulos vacios', () => {
    const menu = menuPara({ rol: 'miembro', paquetes: ['nucleo'] })
    for (const a of menu) expect(a.modulos.length).toBeGreaterThan(0)
  })

  it('la empresa usa los paquetes por defecto si no tiene configuracion', () => {
    expect(paquetesActivos(null)).toEqual(PAQUETES_POR_DEFECTO)
    expect(paquetesActivos({ paquetes: ['nucleo'] })).toEqual(['nucleo'])
  })
})

describe('estructura', () => {
  it('todo modulo es un grupo con submodulos', () => {
    for (const m of MODULOS) expect(m.submodulos?.length, m.id).toBeGreaterThan(0)
  })
  it('Equipo vive dentro de Configuraciones y el area se llama Configuración', () => {
    const conf = MODULOS.find((m) => m.id === 'configuraciones')
    expect(conf.submodulos.map((s) => s.nombre)).toContain('Equipo')
    expect(menuPara(ctxAdmin).map((a) => a.area.nombre)).toContain('Configuración')
    expect(menuPara(ctxAdmin).map((a) => a.area.nombre)).not.toContain('Administración')
  })
  it('un submodulo con su propio paquete no hereda el del modulo', () => {
    const r = todasLasRutas().find((x) => x.ruta === '/locales')
    expect(r.paquete).toBe('tenencia')
    expect(todasLasRutas().find((x) => x.ruta === '/equipo').paquete).toBe('nucleo')
  })
})

describe('rutas activas', () => {
  it('reconoce rutas con parametros', () => {
    expect(coincideRuta('/prestamos/:cuenta', '/prestamos/Caja%20Arequipa')).toBe(true)
    expect(coincideRuta('/prestamos/:cuenta', '/prestamos')).toBe(false)
    expect(coincideRuta('/', '/cuentas')).toBe(false)
    expect(coincideRuta('/', '/')).toBe(true)
  })

  it('Cuentas sigue resaltada al abrir un prestamo, el flujo de caja o uno nuevo', () => {
    const cuentas = MODULOS.find((m) => m.id === 'prestamos').submodulos.find((s) => s.id === 'cuentas')
    expect(hojaActiva(cuentas, '/cuentas')).toBe(true)
    expect(hojaActiva(cuentas, '/prestamos/BBVA')).toBe(true)
    expect(hojaActiva(cuentas, '/flujo-caja/BBVA')).toBe(true)
    expect(hojaActiva(cuentas, '/nuevo')).toBe(true)
    expect(hojaActiva(cuentas, '/cobros')).toBe(false)
  })

  it('el Dashboard solo se resalta en la raiz', () => {
    const dash = MODULOS.find((m) => m.id === 'dashboard').submodulos[0]
    expect(hojaActiva(dash, '/')).toBe(true)
    expect(hojaActiva(dash, '/clientes')).toBe(false)
  })
})

describe('buscador de modulos', () => {
  const menu = menuPara(ctxAdmin)
  const nombres = (m) => m.flatMap((a) => a.modulos.flatMap((x) => (x.submodulos ? x.submodulos.map((s) => s.nombre) : [x.nombre])))

  it('sin texto devuelve todo', () => {
    expect(filtrarMenu(menu, '  ')).toBe(menu)
  })
  it('ignora tildes y mayusculas', () => {
    expect(nombres(filtrarMenu(menu, 'COBROS DEL DIA'))).toEqual(['Cobros del día'])
    expect(nombres(filtrarMenu(menu, 'prestamo'))).toEqual(['Cuentas', 'Cronograma de cliente'])
  })
  it('sin coincidencias queda vacio', () => {
    expect(filtrarMenu(menu, 'zzz')).toEqual([])
  })
})

describe('paquetes por entorno', () => {
  it('lee la lista y el interruptor antiguo, sin repetir', () => {
    expect(paquetesDeEntorno({})).toEqual([])
    expect(paquetesDeEntorno({ VITE_PAQUETES_EXTRA: 'tenencia, segmentacion' })).toEqual(['tenencia', 'segmentacion'])
    expect(paquetesDeEntorno({ VITE_PAQUETES_EXTRA: 'tenencia', VITE_PAQUETE_TENENCIA: '1' })).toEqual(['tenencia'])
  })
  it('Canales y subcanales solo aparece con el paquete segmentacion', () => {
    expect(nombresDelMenu(ctxAdmin)).not.toContain('Canales y subcanales')
    expect(nombresDelMenu({ rol: 'admin', paquetes: [...PAQUETES_POR_DEFECTO, 'segmentacion'] })).toContain('Canales y subcanales')
    expect(paquetesActivos(null, { VITE_PAQUETES_EXTRA: 'segmentacion' })).toContain('segmentacion')
  })
})
