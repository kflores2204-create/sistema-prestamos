# AGENTS.md — Confianza OS (Confianza Prestamos)

Guia para cualquier agente o persona que toque este repo. Leela antes de cambiar nada.

## Que es
Plataforma de gestion de prestamos, en camino a ser **multi-empresa y multi-pais**
(primera empresa en produccion: Confianza Prestamos, Lima, Peru). Roadmap completo
en el documento `claude/roadmap-confianza-os.md` del proyecto en claude.ai.

## Stack fijo (no cambiar sin aprobacion de Kevin)
- Frontend: React + Vite (JavaScript), React Router, PWA (vite-plugin-pwa), Recharts, ExcelJS.
- Datos y login: Supabase (Postgres + Auth + RLS). No hay backend propio.
- Servidor: funciones serverless de Vercel en `/api` (solo para cosas que necesitan secretos).
- Pruebas: Vitest (`npm test`). Build: `npm run build`.
- Despliegue: Vercel. `main` = produccion. Cualquier otra rama = vista previa.

## Reglas de trabajo (obligatorias)
1. **Todo cambio de BD o codigo se prueba primero en el proyecto demo** (`confianza-demo`) y en una rama/PR.
2. **Produccion solo cambia con aprobacion explicita de Kevin.** Nunca empujar directo a `main`.
3. Los cambios de base de datos son archivos SQL numerados en `db/migraciones/`.
4. Las pruebas de calculos de dinero deben pasar antes de abrir un PR.
5. Los secretos viven en variables de entorno de Vercel. Nunca en el repo ni en el navegador.

## Reglas de dinero (no negociables)
- Todo recargo por mora se registra como ingreso en la cuenta **Intereses**, sin excepciones.
- Marcar una cuota como pagada/pendiente se hace SOLO con `src/lib/cuotaPagos.js`
  (guarda `fecha_pago`, `pagado_en`, `pagado_por`, `monto_recargo`).
- Editar un prestamo **nunca** debe borrar el rastro de pago de cuotas ya pagadas.
- Toda tabla de negocio lleva `empresa_id`; ninguna consulta ni politica puede cruzar empresas.

## Organizacion del codigo
- `src/pages/` una pantalla por modulo. `src/components/` piezas reutilizables.
- `src/lib/` logica compartida: calculos (`prestamoUtils.js`), pagos (`cuotaPagos.js`),
  empresa activa (`EmpresaContext.jsx`), consulta DNI/RUC (`identidad.js`).
- `api/` funciones serverless; los archivos que empiezan con `_` son helpers, no rutas.
- **Hacia donde vamos:** el acceso a datos debe vivir en capas por entidad
  (`clientes`, `prestamos`, `cuotas`, `caja`) y no repartido por las paginas.
  Al tocar una pagina, mueve ahi las consultas que vayas encontrando.

## Convenciones de UI
- Selectores y fechas usan los componentes propios (`MultiSelect`, `FechaInput`, `Modal`);
  no usar `<input type="date">` ni envolver controles propios en `<label>`.
- Filtros "todos" significa **todo seleccionado por defecto**.
- Errores de servicios externos se muestran con su causa real, nunca como "sin resultados".
- Todo cuadra al milimetro: cajas del mismo tamano en una misma fila y en cualquier modulo.

## Antes de dar algo por terminado
`npm run build` y `npm test` en verde, y revisar la vista previa de Vercel en celular y PC.
