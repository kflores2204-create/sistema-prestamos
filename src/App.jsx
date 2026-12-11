import { useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { EmpresaProvider, useEmpresa } from './lib/EmpresaContext'
import Login from './pages/Login'
import Privacidad from './pages/Privacidad'
import Sidebar from './components/Sidebar'
import Perfil from './pages/Perfil'
import { rutasPermitidas } from './modulos/rutas'
import { paquetesActivos } from './modulos/registro'
import './styles.css'

// Pagina publica de reservas: carga aparte para que las clientas no descarguen el panel completo.
const ReservarPublico = lazy(() => import('./pages/ReservarPublico'))

function AppAutenticada({ session }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { empresaActual, cargando } = useEmpresa()
  // las rutas salen del registro de modulos (src/modulos/registro.js)
  const rutas = useMemo(
    () => rutasPermitidas({ rol: empresaActual?.rol ?? null, paquetes: paquetesActivos(empresaActual) }),
    [empresaActual],
  )

  // Las pantallas piden sus datos al abrirse, filtrando por la empresa activa: hay que esperar a que
  // se sepa cual es (si no, consultan con empresa vacia y quedan sin datos hasta recargar).
  if (cargando) return <div className="app-cargando" role="status">Cargando…</div>

  return (
    <div className="app-shell">
      <button className="hamburger-btn no-print" onClick={() => setSidebarOpen((o) => !o)} aria-label="Abrir menu">
        ☰
      </button>
      <Sidebar
        user={session.user}
        sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen}
      />
      <main className="main">
        <Routes>
          {rutas.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
          <Route path="/perfil" element={<Perfil user={session.user} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined) // undefined = cargando

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (session === undefined) return null

  return (
    <BrowserRouter>
      <Routes>
        {/* publica: Google necesita poder acceder a esta pagina sin iniciar sesion */}
        <Route path="/privacidad" element={<Privacidad />} />
        {/* publica: las clientas reservan sin cuenta; solo usa funciones seguras de la base */}
        <Route path="/reservar/:slug" element={<Suspense fallback={null}><ReservarPublico /></Suspense>} />
        <Route path="/*" element={session ? <EmpresaProvider><AppAutenticada session={session} /></EmpresaProvider> : <Login />} />
      </Routes>
    </BrowserRouter>
  )
}
