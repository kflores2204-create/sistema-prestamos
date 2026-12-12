// Menú Excel de Ventas › Productos (como IDPOS): listados para descargar y plantillas de actualización y creación
// masiva con las mismas columnas. Las v2 permiten elegir campos (y el listado v2, filtrar) antes de descargar.
import { useState } from 'react'
import { FileSpreadsheet, ChevronDown, Download, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from './Modal'
import Desplegable from './Desplegable'
import { descargarArchivo } from '../lib/ventas'
import { mensajeErrorReservas } from '../lib/reservas'
import { PESTANAS, filtrarListado, FILTROS_AVANZADOS_VACIOS } from '../lib/productosIdpos'
import { PLANTILLAS, CAMPOS_ELEGIBLES, columnasPlantilla, filasPlantilla, leerPlantilla, leerCategorias, hojaCategorias, fechaReporte } from '../lib/excelProductos'

const MENU = ['listado', 'listado_v2', 'precios', 'productos', 'productos_v2', 'creacion']
const BETA = new Set(['listado_v2', 'precios', 'productos_v2'])
const MAX_ARCHIVO = 10 * 1024 * 1024

export default function MenuExcelProductos({ datos, empresa, onImportado, onError }) {
  const [abierto, setAbierto] = useState(false)
  const [plantilla, setPlantilla] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  async function extras() {
    const id = empresa.id
    const [i, u, s] = await Promise.all([
      supabase.from('impuestos').select('*').eq('empresa_id', id).order('orden'),
      supabase.from('unidades_medida').select('codigo, nombre, orden, grupo').order('grupo').order('orden'),
      supabase.from('codigos_producto_sunat').select('*').order('descripcion'),
    ])
    const e = i.error || u.error || s.error
    if (e) throw e
    return { impuestos: i.data, unidades: u.data, sunat: s.data }
  }

  async function elegir(id) {
    setAbierto(false)
    if (id !== 'listado') return setPlantilla(id)
    setOcupado(true)
    try { await descargar('listado', datos.productos) } catch (e) { onError(mensajeErrorReservas(e, 'generar el Excel')) }
    setOcupado(false)
  }

  async function descargar(id, productos, campos = null) {
    const pl = PLANTILLAS[id]
    const x = await extras()
    const catalogos = datos.catalogos.filter((k) => k.activo)
    const cols = columnasPlantilla(id, { catalogos, impuestos: x.impuestos, campos })
    const nombreCat = Object.fromEntries(datos.catalogos.map((k) => [k.id, k.nombre]))
    const precios = Object.fromEntries(Object.entries(datos.precios).map(([pid, l]) => [pid, l.map((y) => ({ ...y, catalogo_nombre: nombreCat[y.catalogo_id] }))]))
    const filas = pl.vacia ? [] : filasPlantilla(productos, cols, { cats: datos.cats, unidades: x.unidades, impuestos: x.impuestos, precios })
    const { default: ExcelJS } = await import('exceljs')
    const wb = new ExcelJS.Workbook()
    wb.creator = 'Confianza OS'
    const ws = wb.addWorksheet('Productos')
    let fila = 1; let col = 1
    if (pl.reporte) {
      col = 2
      ws.getCell('B3').value = 'Reporte de Listado de Productos'; ws.getCell('B3').font = { bold: true, size: 14 }
      ws.getCell('B4').value = 'Resumen de todos los productos de la tienda'
      ws.getCell('B6').value = 'Fecha de generación'; ws.getCell('C6').value = fechaReporte()
      ws.getCell('B7').value = 'Local'; ws.getCell('C7').value = empresa.nombre
      ws.getCell('B8').value = 'UTC'; ws.getCell('C8').value = 'Lima (UTC -5)'
      for (const c of ['B6', 'B7', 'B8']) ws.getCell(c).font = { bold: true }
      if (pl.nota) { ws.getCell('B10').value = '*Los campos UUID y CRC32 no deben ser modificados'; ws.getCell('B10').font = { italic: true, color: { argb: 'FFB45309' } } }
      fila = 12
    }
    const enc = ws.getRow(fila)
    cols.forEach((c, i) => {
      const cell = enc.getCell(col + i)
      cell.value = c.titulo; cell.font = { bold: true }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.clave === 'uuid' || c.clave === 'crc' ? 'FFFDE68A' : 'FFE5E7EB' } }
      ws.getColumn(col + i).width = Math.min(40, Math.max(12, c.titulo.length + 2))
    })
    filas.forEach((f, r) => {
      const row = ws.getRow(fila + 1 + r)
      f.forEach((v, i) => { if (v !== '' && v !== null && v !== undefined) row.getCell(col + i).value = v })
    })
    ws.views = [{ state: 'frozen', ySplit: fila, xSplit: col + (pl.conUuid ? 2 : 1) - 1 }]
    if (!pl.reporte || pl.modo) {
      const hc = wb.addWorksheet('Categorías')
      hc.addRow(['Categoría', 'Sku']).font = { bold: true }
      for (const r of hojaCategorias(datos.cats)) hc.addRow(r)
      hc.getColumn(1).width = 45; hc.getColumn(2).width = 28
      const ho = wb.addWorksheet('Otros')
      const listas = id === 'creacion'
        ? [['Unidades', x.unidades.map((u) => u.nombre.toLowerCase())], ['Monedas', ['PEN', 'USD']], ['Tipos', ['product', 'service', 'topping']],
            ['Política de inventario', ['deny', 'continue']], ['Tipos de inventario', ['simple', 'compuesto', 'sin receta']]]
        : [['Unidades', x.unidades.map((u) => u.nombre)], ['Monedas', ['PEN', 'USD']]]
      ho.addRow(listas.map((l) => l[0])).font = { bold: true }
      const n = Math.max(...listas.map((l) => l[1].length))
      for (let r = 0; r < n; r++) ho.addRow(listas.map((l) => l[1][r] ?? null))
      listas.forEach((_, i) => { ho.getColumn(i + 1).width = 24 })
      if (id === 'creacion' || id === 'productos_v2') {
        const hs = wb.addWorksheet('Códigos SUNAT')
        hs.addRow(['Descripción', 'Código', 'Rubro', 'Anexo']).font = { bold: true }
        for (const s of x.sunat) hs.addRow([s.descripcion, s.codigo, s.rubro, s.anexo])
        hs.getColumn(1).width = 50; hs.getColumn(3).width = 40
      }
    }
    const buf = await wb.xlsx.writeBuffer()
    descargarArchivo(`${pl.archivo}.xlsx`, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  }

  return (
    <span className="prod-menu-envoltura">
      <button className="btn secondary" aria-expanded={abierto} onClick={() => setAbierto(!abierto)} disabled={!datos || ocupado}>
        <FileSpreadsheet size={15} /> {ocupado ? 'Generando…' : 'Excel'} <ChevronDown size={14} /></button>
      {abierto && <Desplegable onCerrar={() => setAbierto(false)}>
        {MENU.map((id) => <button key={id} onClick={() => elegir(id)}>{PLANTILLAS[id].titulo}{BETA.has(id) && <span className="chip-mini">beta</span>}</button>)}
      </Desplegable>}
      {plantilla && <ModalPlantilla id={plantilla} datos={datos} empresa={empresa} extras={extras} descargar={descargar}
        onClose={() => setPlantilla(null)} onImportado={(m) => { setPlantilla(null); onImportado(m) }} />}
    </span>
  )
}

function ModalPlantilla({ id, datos, empresa, extras, descargar, onClose, onImportado }) {
  const pl = PLANTILLAS[id]
  const [campos, setCampos] = useState(CAMPOS_ELEGIBLES.map((c) => c.clave))
  const [f, setF] = useState({ texto: '', pestana: 'todos', catalogo: '', categoria: '', subcategoria: '', disponible: '' })
  const [lectura, setLectura] = useState(null)
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const raices = datos.cats.filter((c) => !c.padre_id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const productos = pl.filtros
    ? filtrarListado(datos.productos, datos.cats, datos.precios, { ...f, avanzados: { ...FILTROS_AVANZADOS_VACIOS, disponible: f.disponible } })
    : datos.productos
  const todos = campos.length === CAMPOS_ELEGIBLES.length

  async function bajar() {
    setOcupado(true); setAviso('')
    try { await descargar(id, productos, pl.elegirCampos ? campos : null) } catch (e) { setAviso(mensajeErrorReservas(e, 'generar el Excel')) }
    setOcupado(false)
  }

  async function leer(file) {
    setAviso(''); setLectura(null)
    if (!file) return
    if (!/\.xlsx$/i.test(file.name)) return setAviso('Sube un archivo .xlsx (Excel).')
    if (file.size > MAX_ARCHIVO) return setAviso('El archivo supera 10 MB.')
    setOcupado(true)
    try {
      const x = await extras()
      const { default: ExcelJS } = await import('exceljs')
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(await file.arrayBuffer())
      const ws = wb.getWorksheet('Productos') || wb.getWorksheet('Productos Combo') || wb.worksheets[0]
      const matriz = (hoja) => (hoja?.getSheetValues() || []).slice(1).map((r) => (r ? r.slice(1) : []))
      const r = leerPlantilla(matriz(ws), { catalogos: datos.catalogos, impuestos: x.impuestos, unidades: x.unidades, sunat: new Set(x.sunat.map((s) => s.codigo)) })
      const categorias = pl.modo === 'precios' ? [] : leerCategorias(matriz(wb.getWorksheet('Categorías')))
      const existentes = new Set(datos.productos.map((p) => p.sku.toUpperCase()))
      const ids = new Set(datos.productos.map((p) => p.id))
      const nuevos = r.productos.filter((p) => !(p.id && ids.has(p.id)) && !existentes.has(p.sku.toUpperCase())).length
      if (pl.modo === 'crear') for (const p of r.productos) if (existentes.has(p.sku.toUpperCase())) r.errores.push(`Fila ${p.fila}: el SKU ${p.sku} ya existe; usa la actualización masiva.`)
      if (pl.modo === 'precios') for (const p of r.productos) if (!(p.id && ids.has(p.id)) && !existentes.has(p.sku.toUpperCase())) r.errores.push(`Fila ${p.fila}: no existe un producto con SKU ${p.sku}.`)
      if (pl.modo === 'precios') r.productos = r.productos.map(({ fila, id: pid, sku, precios }) => ({ fila, id: pid, sku, precios }))
      setLectura({ ...r, categorias, nuevos, archivo: file.name })
    } catch (e) {
      setAviso(`No pudimos leer el archivo: ${e.message || e}`)
    }
    setOcupado(false)
  }

  async function importar() {
    setOcupado(true); setAviso('')
    const { data, error } = await supabase.rpc('importar_productos', { p_empresa: empresa.id, p: { modo: pl.modo, categorias: lectura.categorias, productos: lectura.productos } })
    setOcupado(false)
    if (error) return setAviso(mensajeErrorReservas(error, 'importar los productos'))
    const partes = []
    if (data.creados) partes.push(`${data.creados} creados`)
    if (data.actualizados) partes.push(`${data.actualizados} actualizados`)
    if (data.categorias) partes.push(`${data.categorias} categorías nuevas`)
    if (lectura.sinCambios) partes.push(`${lectura.sinCambios} sin cambios`)
    onImportado(`Importación lista: ${partes.join(', ') || 'sin cambios'}.`)
  }

  return (
    <Modal title={pl.titulo} onClose={onClose} width={620}>
      {pl.filtros && (
        <fieldset className="reservas-fieldset prod-excel-filtros"><legend>Filtrar productos</legend>
          <div className="grid-2">
            <label>Catálogo<select className="input" value={f.catalogo} onChange={(e) => setF({ ...f, catalogo: e.target.value })}>
              <option value="">Todos</option>{datos.catalogos.map((k) => <option key={k.id} value={k.id}>{k.nombre}</option>)}</select></label>
            <label>Categoría<select className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
              <option value="">Todas</option>{raices.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
            <label>Tipo<select className="input" value={f.pestana} onChange={(e) => setF({ ...f, pestana: e.target.value })}>
              {PESTANAS.map(([v, n]) => <option key={v} value={v}>{v === 'todos' ? 'Todos' : n}</option>)}</select></label>
            <label>Disponibilidad<select className="input" value={f.disponible} onChange={(e) => setF({ ...f, disponible: e.target.value })}>
              <option value="">Todos</option><option value="si">Disponibles</option><option value="no">No disponibles</option></select></label>
          </div>
          <small className="cfg-ayuda-texto">{productos.length} productos coinciden.</small>
        </fieldset>
      )}
      {pl.elegirCampos && (
        <fieldset className="reservas-fieldset prod-excel-filtros"><legend>Campos a incluir</legend>
          <label className="reservas-check"><input type="checkbox" checked={todos} onChange={(e) => setCampos(e.target.checked ? CAMPOS_ELEGIBLES.map((c) => c.clave) : [])} /> <strong>Todos los campos</strong></label>
          <div className="prod-campos">{CAMPOS_ELEGIBLES.map((c) => (
            <label key={c.clave} className="reservas-check"><input type="checkbox" checked={campos.includes(c.clave)}
              onChange={(e) => setCampos(e.target.checked ? [...campos, c.clave] : campos.filter((x) => x !== c.clave))} /> {c.titulo}</label>
          ))}</div>
          <small className="cfg-ayuda-texto">{pl.conUuid ? 'UUID, Nombre y Sku' : 'Nombre y Sku'} van siempre.</small>
        </fieldset>
      )}
      {pl.modo && (
        <ol className="prod-excel-pasos">
          <li><span>{pl.modo === 'crear' ? 'Descarga la plantilla vacía' : 'Descarga los productos'} y completa el Excel.</span></li>
          <li><span>Sube el archivo. {pl.conUuid && 'Los campos UUID y CRC32 son referenciales: no los modifiques ni dupliques. Para productos nuevos van en blanco.'}</span></li>
        </ol>
      )}
      <button className="btn secondary" onClick={bajar} disabled={ocupado || (pl.filtros && !productos.length)}><Download size={15} />
        {pl.modo === 'crear' ? ' Descargar plantilla' : pl.modo ? ' Descargar productos' : ' Descargar Excel'}</button>
      {pl.modo && (
        <label className="prod-subir" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); leer(e.dataTransfer.files[0]) }}>
          <Upload size={22} /><span><strong>Arrastra tu Excel aquí</strong> o haz clic para elegirlo</span>
          <input type="file" accept=".xlsx" hidden onChange={(e) => { leer(e.target.files[0]); e.target.value = '' }} />
        </label>
      )}
      {lectura && (
        <div className="prod-lectura">
          <p><strong>{lectura.archivo}</strong>: {lectura.productos.length} filas para {pl.modo === 'precios' ? 'actualizar precios' : `guardar (${lectura.nuevos} nuevas)`}
            {lectura.sinCambios ? `, ${lectura.sinCambios} sin cambios` : ''}{lectura.categorias.length ? `, ${lectura.categorias.length} categorías en la hoja` : ''}.</p>
          {lectura.avisos.map((a) => <small key={a} className="cfg-ayuda-texto">{a}</small>)}
          {lectura.errores.length > 0 && <div className="aviso-error" role="alert"><strong>Corrige el archivo antes de importar ({lectura.errores.length}):</strong>
            <ul>{lectura.errores.slice(0, 15).map((e) => <li key={e}>{e}</li>)}</ul>{lectura.errores.length > 15 && <small>…y {lectura.errores.length - 15} más.</small>}</div>}
          {!lectura.errores.length && lectura.productos.length > 0 && <button className="btn" onClick={importar} disabled={ocupado}>{ocupado ? 'Importando…' : `Importar ${lectura.productos.length} productos`}</button>}
        </div>
      )}
      {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
    </Modal>
  )
}
