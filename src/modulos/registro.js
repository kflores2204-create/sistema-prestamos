// REGISTRO CENTRAL DE MODULOS Y SUBMODULOS
//
// Esta es la unica fuente de verdad de "que hay en el sistema": el menu lateral,
// las rutas y los permisos se generan desde aqui. Para agregar una pantalla
// nueva, se agrega UNA entrada en MODULOS (y su componente en rutas.jsx);
// no hay que tocar App.jsx ni el menu.
//
// Estructura de tres niveles:
//   Area      -> seccion del menu (Resumen, Operacion, Clientes, Administracion)
//   Modulo    -> una funcion del negocio (Prestamos, Cobranza, ...)
//   Submodulo -> una pantalla dentro de un modulo (Cuentas, Cronograma, ...)
// Un modulo sin submodulos es un enlace directo (tiene `ruta` y `vista`).
//
// Paquetes: agrupan modulos que una empresa puede tener activados o no.
//   'nucleo'    -> siempre activo (lo comun a cualquier negocio)
//   'prestamos' -> el negocio de prestamos
//   (futuro: 'pos', 'impresion', ...)
//
// Roles: `roles` limita quien ve una entrada. Si no se declara, la ven todos.
// OJO: esto solo ordena la pantalla; la seguridad REAL vive en la base de datos
// (RLS) y en el servidor, nunca en el menu.
import {
  LayoutDashboard, Landmark, CalendarDays, Wallet, ClipboardCheck,
  Users, UserCog, HandCoins, Receipt, Settings, Network, Store, ShieldCheck, Building2, SlidersHorizontal, LayoutGrid, CalendarCheck, CalendarCog, ShoppingCart, Package, History,
} from 'lucide-react'

export const AREAS = [
  { id: 'resumen', nombre: 'Resumen' },
  { id: 'operacion', nombre: 'Operación' },
  { id: 'terceros', nombre: 'Clientes' },
  { id: 'configuracion', nombre: 'Configuración' },
]

export const PAQUETES_POR_DEFECTO = ['nucleo', 'prestamos']

export const MODULOS = [
  {
    id: 'dashboard', area: 'resumen', paquete: 'nucleo',
    nombre: 'Dashboard', icono: LayoutDashboard,
    submodulos: [
      { id: 'dashboard-general', nombre: 'Dashboard', icono: LayoutDashboard, ruta: '/', exacta: true, vista: 'Dashboard' },
    ],
  },
  {
    id: 'prestamos', area: 'operacion', paquete: 'prestamos',
    nombre: 'Préstamos', icono: HandCoins,
    submodulos: [
      {
        id: 'cuentas', nombre: 'Cuentas', icono: Landmark,
        ruta: '/cuentas', vista: 'Cuentas',
        // Pantallas que se abren desde Cuentas: mantienen "Cuentas" resaltado en el menu.
        internas: [
          { ruta: '/prestamos/:cuenta', vista: 'Prestamos' },
          { ruta: '/flujo-caja/:cuenta', vista: 'FlujoCaja' },
          { ruta: '/nuevo', vista: 'NuevoPrestamo' },
        ],
      },
      { id: 'cronograma', nombre: 'Cronograma de cliente', icono: CalendarDays, ruta: '/cronograma', vista: 'Cronograma' },
    ],
  },
  {
    id: 'cobranza', area: 'operacion', paquete: 'prestamos',
    nombre: 'Cobranza', icono: Receipt,
    submodulos: [
      { id: 'cobros', nombre: 'Cobros del día', icono: Wallet, ruta: '/cobros', vista: 'Cobros' },
      { id: 'cuadre', nombre: 'Cuadre de caja', icono: ClipboardCheck, ruta: '/cuadre-caja', vista: 'CuadreCaja' },
    ],
  },
  {
    // Punto de venta (paquete 'pos', migraciones 0009 y 0012): ordenes de venta, catalogo y cajas.
    id: 'ventas', area: 'operacion', paquete: 'pos',
    nombre: 'Ventas', icono: ShoppingCart,
    submodulos: [
      { id: 'ordenes', nombre: 'Órdenes', icono: ShoppingCart, ruta: '/ventas/ordenes', vista: 'Ordenes', internas: [{ ruta: '/ventas/ordenes/nueva', vista: 'CrearOrden' }] },
      { id: 'historial-ventas', nombre: 'Historial de ventas', icono: History, ruta: '/ventas/historial', vista: 'OrdenesVenta' },
      { id: 'productos', nombre: 'Productos', icono: Package, ruta: '/ventas/productos', vista: 'Productos', internas: [{ ruta: '/ventas/catalogo', vista: 'Productos' }, { ruta: '/ventas/productos/nuevo', vista: 'ProductoEditor' }, { ruta: '/ventas/productos/historial', vista: 'HistorialProductos' }, { ruta: '/ventas/productos/grupos/:tipo', vista: 'GruposOpciones' }, { ruta: '/ventas/productos/grupos/:tipo/:id', vista: 'GrupoDetalle' }, { ruta: '/ventas/productos/:id', vista: 'ProductoEditor' }] },
      { id: 'categorias', nombre: 'Categorías', icono: LayoutGrid, ruta: '/ventas/categorias', vista: 'Categorias' },
      { id: 'cajas', nombre: 'Cajas', icono: Wallet, ruta: '/ventas/cajas', vista: 'Cajas' },
    ],
  },
  {
    // Reservas de citas por servicio y profesional (paquete 'reservas', migracion 0010). Primer cliente: NI Lashes.
    id: 'reservas', area: 'operacion', paquete: 'reservas',
    nombre: 'Reservas', icono: CalendarCheck,
    submodulos: [
      { id: 'agenda', nombre: 'Agenda', icono: CalendarCheck, ruta: '/agenda', vista: 'Agenda' },
      { id: 'reservas-config', nombre: 'Configuración de reservas', icono: CalendarCog, ruta: '/reservas/configuracion', vista: 'ReservasConfig', roles: ['admin'] },
    ],
  },
  {
    id: 'clientes', area: 'terceros', paquete: 'nucleo',
    nombre: 'Clientes', icono: Users,
    submodulos: [
      { id: 'clientes-lista', nombre: 'Clientes', icono: Users, ruta: '/clientes', vista: 'Clientes' },
      // Segmentacion: base para promociones, descuentos y cupones dirigidos a un canal (paquete 'segmentacion', migracion 0004)
      { id: 'canales', nombre: 'Canales y subcanales', icono: Network, ruta: '/clientes/canales', vista: 'Canales', paquete: 'segmentacion' },
    ],
  },
  {
    // Todo modulo es un grupo desplegable con sus submodulos. Los de Organizacion (Locales, Roles) llevan paquete 'tenencia': solo aparecen donde la base ya tiene la migracion 0003 (hoy: demo).
    id: 'configuraciones', area: 'configuracion', paquete: 'nucleo',
    nombre: 'Configuraciones', icono: Settings, roles: ['admin'],
    submodulos: [
      // Ajustes de la empresa, con submodulos internos (Organizacion…). El tema se cambia con el boton sol/luna.
      {
        id: 'general', nombre: 'General', icono: SlidersHorizontal, ruta: '/configuracion', vista: 'ConfiguracionGeneral', exacta: true,
        // Sucursales y su layout (pisos, zonas, cajas, series, componentes) viven dentro de General, como en IDPOS.
        internas: [{ ruta: '/locales', vista: 'Locales', paquete: 'tenencia' }, { ruta: '/locales/:id', vista: 'LocalEstructura', paquete: 'tenencia' }],
      },
      { id: 'equipo', nombre: 'Equipo', icono: UserCog, ruta: '/equipo', vista: 'Equipo' },
      { id: 'roles', nombre: 'Roles y permisos', icono: ShieldCheck, ruta: '/roles', vista: 'Roles', paquete: 'tenencia' },
      // Alta de negocios y eleccion de sus modulos (solo dueno de la plataforma; el servidor lo valida)
      { id: 'negocios', nombre: 'Negocios', icono: Building2, ruta: '/negocios', vista: 'Negocios', paquete: 'tenencia' },
    ],
  },
]

/** Paquetes activos de una empresa. Hoy todas usan los mismos; luego vendra de su configuracion. */
/** Paquetes extra encendidos por entorno: VITE_PAQUETES_EXTRA="tenencia,segmentacion" (y el antiguo VITE_PAQUETE_TENENCIA=1). */
export function paquetesDeEntorno(env = {}) {
  const lista = String(env.VITE_PAQUETES_EXTRA || '').split(',').map((x) => x.trim()).filter(Boolean)
  if (env.VITE_PAQUETE_TENENCIA === '1') lista.push('tenencia')
  return [...new Set(lista)]
}

export function paquetesActivos(empresa, env = typeof import.meta !== 'undefined' ? import.meta.env : {}) {
  const base = Array.isArray(empresa?.paquetes) && empresa.paquetes.length ? empresa.paquetes : PAQUETES_POR_DEFECTO
  // Los paquetes extra (tenencia, segmentacion) solo se encienden donde la base de datos ya tiene sus tablas (hoy: demo).
  return [...new Set([...base, ...paquetesDeEntorno(env)])]
}

/**
 * ¿Puede verse esta entrada? `ctx` = { rol, paquetes }.
 * Si el rol todavia no se conoce (la empresa esta cargando) NO se oculta nada,
 * para no dejar al usuario sin menu por un instante.
 */
export function puedeVer(entrada, ctx) {
  const paquete = entrada.paquete ?? 'nucleo'
  if (!ctx.paquetes.includes(paquete)) return false
  if (entrada.roles && ctx.rol && !entrada.roles.includes(ctx.rol)) return false
  return true
}

/** Menu listo para pintar: [{ area, modulos: [{ ...modulo, submodulos? }] }], sin entradas vacias. */
export function menuPara(ctx) {
  return AREAS
    .map((area) => {
      const modulos = MODULOS
        .filter((m) => m.area === area.id && puedeVer(m, ctx))
        .map((m) => {
          if (!m.submodulos) return m
          const submodulos = m.submodulos.filter((s) => puedeVer({ paquete: m.paquete, roles: m.roles, ...s }, ctx))
          return { ...m, submodulos }
        })
        .filter((m) => !m.submodulos || m.submodulos.length > 0)
      return { area, modulos }
    })
    .filter((a) => a.modulos.length > 0)
}

/** Todas las rutas del sistema, con la entrada (modulo/submodulo) a la que pertenecen. */
export function todasLasRutas() {
  const rutas = []
  for (const m of MODULOS) {
    const hojas = m.submodulos
      ? m.submodulos.map((s) => ({ ...s, paquete: s.paquete ?? m.paquete, roles: s.roles ?? m.roles, moduloId: m.id }))
      : [{ ...m, moduloId: m.id }]
    for (const h of hojas) {
      const entrada = { paquete: h.paquete, roles: h.roles }
      rutas.push({ ruta: h.ruta, vista: h.vista, moduloId: m.id, entradaId: h.id, ...entrada })
      for (const i of h.internas || []) {
        rutas.push({ ruta: i.ruta, vista: i.vista, moduloId: m.id, entradaId: h.id, ...entrada, paquete: i.paquete ?? entrada.paquete })
      }
    }
  }
  return rutas
}

/** ¿El patron de ruta ('/prestamos/:cuenta') coincide con la ruta actual? */
export function coincideRuta(patron, pathname, exacta = false) {
  const limpio = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (patron === '/') return limpio === '/'
  const regex = new RegExp('^' + patron.replace(/:[^/]+/g, '[^/]+') + (exacta ? '$' : '(/.*)?$'))
  return regex.test(limpio)
}

/** ¿Esta hoja (modulo directo o submodulo) es la pantalla activa? Incluye sus pantallas internas. */
export function hojaActiva(hoja, pathname) {
  if (coincideRuta(hoja.ruta, pathname, hoja.exacta)) return true
  return (hoja.internas || []).some((i) => coincideRuta(i.ruta, pathname))
}

const sinTildes = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Filtra el menu por texto (modulo o submodulo, sin importar tildes). Un modulo que coincide muestra todos sus submodulos. */
export function filtrarMenu(menu, texto) {
  const q = sinTildes((texto || '').trim())
  if (!q) return menu
  const coincide = (n) => sinTildes(n).includes(q)
  return menu
    .map(({ area, modulos }) => ({
      area,
      modulos: modulos
        .map((m) => {
          if (!m.submodulos) return coincide(m.nombre) ? m : null
          if (coincide(m.nombre)) return m
          const submodulos = m.submodulos.filter((s) => coincide(s.nombre))
          return submodulos.length ? { ...m, submodulos } : null
        })
        .filter(Boolean),
    }))
    .filter((a) => a.modulos.length > 0)
}
