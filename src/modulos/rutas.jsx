// Une el registro de modulos (registro.js, solo datos) con los componentes de pantalla.
// Para agregar una pantalla: crear el componente, importarlo aqui y ponerlo en VISTAS
// con el mismo nombre que usa `vista` en registro.js.
import { Navigate } from 'react-router-dom'
import Dashboard from '../pages/Dashboard'
import Cuentas from '../pages/Cuentas'
import Prestamos from '../pages/Prestamos'
import NuevoPrestamo from '../pages/NuevoPrestamo'
import FlujoCaja from '../pages/FlujoCaja'
import Cronograma from '../pages/Cronograma'
import Cobros from '../pages/Cobros'
import CuadreCaja from '../pages/CuadreCaja'
import Clientes from '../pages/Clientes'
import Equipo from '../pages/Equipo'
import Locales from '../pages/Locales'
import LocalEstructura from '../pages/LocalEstructura'
import Roles from '../pages/Roles'
import Canales from '../pages/Canales'
import Negocios from '../pages/Negocios'
import ConfiguracionGeneral from '../pages/ConfiguracionGeneral'
import Agenda from '../pages/Agenda'
import OrdenesVenta from '../pages/OrdenesVenta'
import Ordenes from '../pages/Ordenes'
import CrearOrden from '../pages/CrearOrden'
import Productos from '../pages/Productos'
import Categorias from '../pages/Categorias'
import ProductoEditor from '../pages/ProductoEditor'
import HistorialProductos from '../pages/HistorialProductos'
import GruposOpciones from '../pages/GruposOpciones'
import GrupoDetalle from '../pages/GrupoDetalle'
import Cajas from '../pages/Cajas'
import ReservasConfig from '../pages/ReservasConfig'
import { todasLasRutas, puedeVer } from './registro'

const VISTAS = {
  Dashboard, Cuentas, Prestamos, NuevoPrestamo, FlujoCaja,
  Cronograma, Cobros, CuadreCaja, Clientes, Equipo, Locales, LocalEstructura, Roles, Canales, Negocios, ConfiguracionGeneral, Agenda, ReservasConfig, OrdenesVenta, Ordenes, CrearOrden, Productos, ProductoEditor, HistorialProductos, GruposOpciones, GrupoDetalle, Categorias, Cajas,
}

/**
 * Lista de rutas listas para <Routes>. Si el usuario no puede ver una pantalla
 * (paquete apagado o rol insuficiente), la ruta lo devuelve al inicio.
 */
export function rutasPermitidas(ctx) {
  return todasLasRutas().map((r) => {
    const Vista = VISTAS[r.vista]
    if (!Vista) {
      console.error(`[modulos] La vista "${r.vista}" no esta registrada en rutas.jsx`)
      return { path: r.ruta, element: <Navigate to="/" replace /> }
    }
    return { path: r.ruta, element: puedeVer(r, ctx) ? <Vista /> : <Navigate to="/" replace /> }
  })
}
