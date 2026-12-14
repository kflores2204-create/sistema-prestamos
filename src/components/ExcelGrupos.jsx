// Carga masiva de grupos de toppings y modificadores: descargar (actuales o plantilla vacía) y subir el Excel.
import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from './Modal'
import { descargarArchivo } from '../lib/ventas'
import { mensajeErrorReservas } from '../lib/reservas'
import { HOJAS, INSTRUCCIONES, filasActuales, leerGrupos, resumenCarga } from '../lib/excelGrupos'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const MAX_ARCHIVO = 10 * 1024 * 1024

async function cargarDatos(empresaId) {
  const [g, o, pg, gc, p, c] = await Promise.all([
    supabase.from('grupos_opciones').select('*').eq('empresa_id', empresaId).neq('tipo', 'producto'),
    supabase.from('grupo_opcion_items').select('*').eq('empresa_id', empresaId),
    supabase.from('producto_grupos').select('producto_id, grupo_id').eq('empresa_id', empresaId),
    supabase.from('grupo_categorias').select('grupo_id, categoria_id').eq('empresa_id', empresaId),
    supabase.from('productos').select('id, sku, nombre, precio, clase, categoria_id').eq('empresa_id', empresaId).is('eliminado_en', null).order('nombre'),
    supabase.from('categorias').select('id, nombre, padre_id, sku').eq('empresa_id', empresaId),
  ])
  const e = g.error || o.error || pg.error || gc.error || p.error || c.error
  if (e) throw e
  return { grupos: g.data, opciones: o.data, asignaciones: pg.data, grupoCategorias: gc.data, productos: p.data, categorias: c.data }
}

export default function ExcelGrupos({ empresa, onClose, onImportado }) {
  const [lectura, setLectura] = useState(null)
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState('')

  async function descargar(vacia) {
    setOcupado(vacia ? 'plantilla' : 'actuales'); setAviso('')
    try {
      const d = await cargarDatos(empresa.id)
      const filas = vacia ? { grupos: [], opciones: [], asociaciones: [] } : filasActuales(d)
      const { default: ExcelJS } = await import('exceljs')
      const wb = new ExcelJS.Workbook(); wb.creator = 'Confianza OS'
      const ins = wb.addWorksheet('Instrucciones')
      ins.getCell('A1').value = 'Carga masiva de grupos de toppings y modificadores'; ins.getCell('A1').font = { bold: true, size: 14 }
      INSTRUCCIONES.forEach((t, i) => { ins.getCell(`A${i + 3}`).value = `${i + 1}. ${t}`; ins.getCell(`A${i + 3}`).alignment = { wrapText: true } })
      ins.getColumn(1).width = 120
      for (const k of ['grupos', 'opciones', 'asociaciones']) {
        const ws = wb.addWorksheet(HOJAS[k].nombre)
        const enc = ws.addRow(HOJAS[k].columnas)
        enc.font = { bold: true }
        enc.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } } })
        for (const f of filas[k]) ws.addRow(f)
        HOJAS[k].columnas.forEach((t, i) => { ws.getColumn(i + 1).width = i === 0 ? 40 : Math.max(14, t.length + 4) })
        ws.views = [{ state: 'frozen', ySplit: 1 }]
        const tipoCol = HOJAS[k].columnas.indexOf('Tipo') + 1
        ws.dataValidations.add(`${String.fromCharCode(64 + tipoCol)}2:${String.fromCharCode(64 + tipoCol)}2000`, { type: 'list', allowBlank: k !== 'grupos', formulae: ['"topping,modificador"'] })
      }
      const ref = (nombre, enc, filasRef, anchos) => {
        const ws = wb.addWorksheet(nombre)
        ws.addRow(enc).font = { bold: true }
        for (const f of filasRef) ws.addRow(f)
        anchos.forEach((a, i) => { ws.getColumn(i + 1).width = a })
      }
      const cat = Object.fromEntries(d.categorias.map((c) => [c.id, c]))
      const ruta = (cid) => { const c = cat[cid]; if (!c) return null; const p = c.padre_id && cat[c.padre_id]; return p ? `${p.nombre} > ${c.nombre}` : c.nombre }
      ref('Toppings', ['SKU', 'Nombre', 'Precio'], d.productos.filter((p) => p.clase === 'topping').map((p) => [p.sku, p.nombre, Number(p.precio)]), [24, 40, 12])
      ref('Productos', ['SKU', 'Nombre', 'Categoría'], d.productos.filter((p) => !['topping', 'combo'].includes(p.clase)).map((p) => [p.sku, p.nombre, ruta(p.categoria_id)]), [24, 40, 40])
      ref('Categorías', ['Categoría', 'Sku'], d.categorias.map((c) => [ruta(c.id), c.sku]).sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es')), [45, 28])
      const buf = await wb.xlsx.writeBuffer()
      descargarArchivo(vacia ? 'plantilla_grupos_toppings_modificadores.xlsx' : 'grupos_toppings_modificadores.xlsx', buf, XLSX)
    } catch (e) { setAviso(mensajeErrorReservas(e, 'generar el Excel')) }
    setOcupado('')
  }

  async function leer(file) {
    setAviso(''); setLectura(null)
    if (!file) return
    if (!/\.xlsx$/i.test(file.name)) return setAviso('Sube un archivo .xlsx (Excel).')
    if (file.size > MAX_ARCHIVO) return setAviso('El archivo supera 10 MB.')
    setOcupado('leer')
    try {
      const d = await cargarDatos(empresa.id)
      const { default: ExcelJS } = await import('exceljs')
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(await file.arrayBuffer())
      const matriz = (nombre) => { const ws = wb.getWorksheet(nombre); return ws ? ws.getSheetValues().slice(1).map((r) => (r ? r.slice(1) : [])) : null }
      const r = leerGrupos({ grupos: matriz('Grupos'), opciones: matriz('Opciones'), asociaciones: matriz('Asociaciones') }, {
        toppings: new Set(d.productos.filter((p) => p.clase === 'topping').map((p) => p.sku.toUpperCase())),
        productos: new Set(d.productos.filter((p) => !['topping', 'combo'].includes(p.clase)).map((p) => p.sku.toUpperCase())),
        categorias: new Set(d.categorias.map((c) => (c.sku || '').toLowerCase())),
        grupos: d.grupos,
      })
      setLectura({ ...r, resumen: resumenCarga(r), archivo: file.name })
    } catch (e) { setAviso(`No pudimos leer el archivo: ${e.message || e}`) }
    setOcupado('')
  }

  async function importar() {
    setOcupado('importar'); setAviso('')
    const { grupos, opciones, asociaciones } = lectura
    const { data, error } = await supabase.rpc('importar_grupos', { p_empresa: empresa.id, p: { grupos, opciones, asociaciones } })
    setOcupado('')
    if (error) return setAviso(mensajeErrorReservas(error, 'importar los grupos'))
    const partes = []
    if (data.creados) partes.push(`${data.creados} grupos creados`)
    if (data.actualizados) partes.push(`${data.actualizados} actualizados`)
    if (data.opciones) partes.push(`${data.opciones} opciones`)
    if (data.asociaciones) partes.push(`${data.asociaciones} asociaciones`)
    onImportado(`Carga lista: ${partes.join(', ') || 'sin cambios'}.`)
  }

  return (
    <Modal title="Carga masiva de grupos" subtitle="Toppings y modificadores, con sus opciones y productos" onClose={onClose} width={620}>
      <div className="grupo-modal">
        <ol className="prod-excel-pasos">
          <li>Descarga tus grupos actuales (para editarlos) o la plantilla vacía. Las hojas Toppings, Productos y Categorías traen los SKU para copiar.</li>
          <li>Llena las hojas <b>Grupos</b>, <b>Opciones</b> y <b>Asociaciones</b>. La hoja Instrucciones explica cada columna.</li>
          <li>Sube el archivo: revisamos todo y, si no hay errores, se guarda de una vez.</li>
        </ol>
        <div className="cfg-acciones grupo-botones">
          <button className="btn secondary" disabled={!!ocupado} onClick={() => descargar(false)}><Download size={15} /> {ocupado === 'actuales' ? 'Generando…' : 'Descargar grupos actuales'}</button>
          <button className="btn secondary" disabled={!!ocupado} onClick={() => descargar(true)}><Download size={15} /> {ocupado === 'plantilla' ? 'Generando…' : 'Plantilla vacía'}</button>
        </div>
        <label className="prod-subir" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); leer(e.dataTransfer.files[0]) }}>
          <Upload size={22} /><span><strong>{ocupado === 'leer' ? 'Revisando…' : 'Arrastra tu Excel aquí'}</strong> o haz clic para elegirlo</span>
          <input type="file" accept=".xlsx" hidden onChange={(e) => { leer(e.target.files[0]); e.target.value = '' }} />
        </label>
        {lectura && (
          <div className="prod-lectura">
            <p><strong>{lectura.archivo}</strong>: {lectura.resumen.grupos} grupos, {lectura.resumen.opciones} opciones y {lectura.resumen.asociaciones} asociaciones
              {lectura.resumen.gruposTocados > 0 && ` (se reemplazan opciones o asociaciones de ${lectura.resumen.gruposTocados} grupos)`}.</p>
            {lectura.errores.length > 0 && <div className="aviso-error" role="alert"><strong>Corrige el archivo antes de subirlo ({lectura.errores.length}):</strong>
              <ul>{lectura.errores.slice(0, 15).map((e) => <li key={e}>{e}</li>)}</ul>{lectura.errores.length > 15 && <small>…y {lectura.errores.length - 15} más.</small>}</div>}
            {!lectura.errores.length && (lectura.resumen.grupos + lectura.resumen.opciones + lectura.resumen.asociaciones) > 0 && (
              <div className="grupo-modal-pie"><button className="btn secondary" onClick={() => setLectura(null)}>Cancelar</button>
                <button className="btn" onClick={importar} disabled={!!ocupado}>{ocupado === 'importar' ? 'Guardando…' : 'Guardar carga'}</button></div>
            )}
          </div>
        )}
        {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
      </div>
    </Modal>
  )
}
