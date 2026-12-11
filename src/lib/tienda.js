// Catalogo de ajustes de la tienda (como IDPOS > Configuraciones). Se guardan por local en local_ajustes.ajustes (jsonb).
// Cada ajuste: clave estable (no cambiar), etiqueta y valor por defecto. Los que ya aplica el sistema llevan "activo".

export const CANALES = [
  { id: 'punto_venta', nombre: 'Punto de ventas', detalle: 'Venta física en el local' },
  { id: 'ecommerce', nombre: 'E-Commerce', detalle: 'Tienda en línea de la marca' },
  { id: 'agregadores', nombre: 'Agregadores', detalle: 'Rappi, PedidosYa, DiDi…' },
  { id: 'auto_atendido', nombre: 'Auto-atendido', detalle: 'Kiosko o QR en mesa' },
]

export const CANALES_PAGO = [
  { id: 'ecommerce', nombre: 'Ecommerce' },
  { id: 'punto_venta', nombre: 'Punto de ventas' },
  { id: 'compras', nombre: 'Métodos de compra' },
]

export const TIPOS_METODO = {
  efectivo: 'Efectivo', tarjeta: 'Tarjeta', billetera: 'Billetera', pasarela: 'Pasarela', transferencia: 'Transferencia',
  externo: 'Externo', interno: 'Interno', credito: 'Crédito', deposito: 'Depósito', terminal: 'Terminal', aplicacion: 'Aplicación', modal: 'Modal',
}

export const GRUPOS_AJUSTES = [
  {
    id: 'general', nombre: 'General', ajustes: [
      ['tipo_cambio_por_caja', 'Activar tipo de cambio por caja'],
      ['turno_disponible', 'Turno disponible', true],
      ['listar_marketplace', 'Listar en marketplace'],
      ['cerrar_sesion_rapido', 'Cerrar sesión rápidamente'],
      ['limitar_acciones_roles', 'Limitar acciones de roles'],
    ],
  },
  {
    id: 'impresoras', nombre: 'Impresoras', ajustes: [
      ['usa_impresoras', 'Usa impresoras'],
      ['usa_comandas_impresas', 'Usa comandas impresas'],
      ['imprimir_copia_comanda', 'Imprimir copia de comanda'],
      ['comandas_despacho_impresas', 'Usar comandas de despacho impresas'],
      ['imprimir_comandas_auto', 'Imprimir comandas automáticamente'],
      ['ocultar_local_en_comandas', 'Ocultar el nombre del local en las comandas'],
    ],
  },
  {
    id: 'orden', nombre: 'Orden', ajustes: [
      ['orden_salida_platos', 'Mostrar orden de salida de platos'],
      ['pagar_por_defecto', 'Pagar por defecto'],
      ['activar_propinas', 'Activar propinas'],
      ['auto_aceptar_pagada', 'Auto aceptar orden cuando los pagos han sido validados'],
      ['no_finalizar_sin_pagar', 'No finalizar órdenes sin pagar', true],
      ['no_cerrar_sin_caja', 'No cerrar órdenes sin una caja abierta asignada', true, true],
      ['generar_comprobante_defecto', 'Generar comprobante por defecto'],
      ['bloquear_cambio_comprobante', 'Bloquear cambiar emitir comprobante al crear la orden'],
      ['sku_en_preorden', 'SKU en pre-orden y comprobantes'],
      ['cerrar_caja_con_abiertas', 'Cerrar caja con órdenes abiertas', true],
      ['editar_precio_al_crear', 'Editar precio en creación de órdenes'],
      ['referencia_obligatoria_pago', 'Número de referencia obligatorio en pago'],
      ['manejar_fecha_venta', 'Manejar fecha de venta'],
      ['multiples_comentarios', 'Manejar múltiples comentarios por producto'],
      ['orden_rapida_recojo', 'Crear orden rápida de recojo desde la vista de mesas'],
      ['cupon_automatico', 'Aplicar cupón automáticamente en creación de orden'],
      ['codigo_aprobacion_tarjeta', 'Mostrar código de aprobación en pagos con tarjeta'],
      ['resaltar_toppings', 'Resaltar toppings en comandas'],
      ['resaltar_comandado_por', 'Resaltar "comandado por" en comandas'],
      ['productos_en_agregadores', 'Permitir agregar productos a órdenes de agregadores'],
      ['registro_huespedes', 'Habilitar registro de huéspedes'],
    ],
  },
  {
    id: 'campos', nombre: 'Personaliza campos de la orden', ajustes: [
      ['campo_medio_venta', 'Agregar medio de venta'],
      ['campo_tipo_despacho', 'Agregar tipo de despacho'],
      ['campo_segundo_vendedor', 'Agregar segundo vendedor'],
      ['campo_orden_compra', 'Agregar orden de compra'],
      ['campo_guia_referencia', 'Agregar guía de referencia'],
      ['campo_dias_credito', 'Mostrar días de crédito'],
      ['no_requerir_comensales', 'No requerir cantidad de clientes'],
      ['no_requerir_mesa', 'No requerir número de mesas'],
      ['sin_precuenta', 'No habilitar impresión de pre-cuenta'],
      ['precuenta_ocultar_cliente', 'Ocultar datos del cliente en la pre-cuenta'],
      ['precuenta_ocultar_negocio', 'Ocultar datos del negocio en la cabecera de la pre-cuenta'],
      ['precuenta_ocultar_pie', 'Ocultar pie en la pre-cuenta'],
      ['direccion_en_delivery_express', 'Incluir dirección del cliente en delivery express'],
      ['requerir_vendedor', 'Requerir selección de vendedor'],
      ['requerir_cliente', 'Requerir selección de cliente'],
      ['requerir_cliente_en_mesa', 'Requerir selección de cliente en mesa'],
      ['no_repetir_ov_imprimibles', 'No repetir número de orden (OV) en imprimibles'],
    ],
  },
  {
    id: 'delivery', nombre: 'Delivery', ajustes: [
      ['tiempo_preparacion', 'Asignar tiempo al preparar una orden'],
      ['editar_horario_delivery', 'Editar horario de delivery'],
    ],
  },
  {
    id: 'productos', nombre: 'Productos y artículos', ajustes: [
      ['grupo_en_variantes', 'Incluir grupo en nombre de variantes'],
      ['sin_venta_sin_stock', 'Deshabilitar venta sin stock por defecto'],
      ['modulo_detener_stock', 'Activar módulo de detener stock'],
      ['precio_editable_cotizaciones', 'Respetar precio editable del producto en cotizaciones'],
      ['sin_politica_stock', 'Deshabilitar política de stock por defecto (artículos)'],
      ['escaner_conteo', 'Usar escáner para conteo'],
    ],
  },
  {
    id: 'contable', nombre: 'Contable', ajustes: [
      ['emite_comprobantes', 'Emite facturas/boletas'],
      ['comprobante_autogenerado', 'Habilitar comprobante autogenerado'],
      ['declarar_cortesia', 'Declarar órdenes de tipo cortesía'],
      ['declarar_gratuitos', 'Declarar productos gratuitos'],
      ['declarar_descuentos', 'Declarar descuentos'],
      ['cambiar_fecha_facturacion', 'Poder cambiar fecha de facturación'],
      ['enviar_sunat', 'Enviar comprobantes a SUNAT'],
      ['imprimir_nombre_tienda', 'Imprimir nombre de la tienda'],
      ['no_imprimir_ov_al_finalizar', 'No imprimir orden de venta automáticamente al finalizar'],
      ['imprimir_propinas', 'Imprimir las propinas'],
      ['ov_en_comprobante', 'Enviar orden de venta en el comprobante'],
      ['serie_por_caja', 'Establecer serie por caja', false, true],
      ['emitir_segundo_plano', 'Emitir comprobantes en segundo plano'],
      ['redondeo_favor_cliente', 'Redondeo a favor de cliente (efectivo)'],
      ['direccion_sucursal', 'Usar la dirección de la sucursal'],
      ['convertir_ov_oc', 'Habilitar convertir OV a OC'],
    ],
  },
  {
    id: 'notificaciones', nombre: 'Notificaciones', ajustes: [
      ['notif_reporte_turnos', 'Enviar notificación de reporte de turnos'],
      ['correos_recojo', 'Enviar correos de recojo'],
      ['notif_ordenes_envio', 'Enviar notificaciones de órdenes de envío'],
      ['ocultar_fecha_programada', 'No mostrar la fecha programada en los correos'],
      ['correos_comprobantes_ov', 'Enviar correos de comprobantes de órdenes de venta automáticamente'],
    ],
  },
]

/** Ajustes efectivos: los guardados sobre los valores por defecto. */
export function ajustesEfectivos(guardados = {}) {
  const r = {}
  for (const g of GRUPOS_AJUSTES) for (const [k, , def = false] of g.ajustes) r[k] = guardados[k] ?? def
  return { ...r, monto_minimo_compra: guardados.monto_minimo_compra ?? null, monto_minimo_delivery_gratis: guardados.monto_minimo_delivery_gratis ?? null }
}

/** Matriz canal x tipo de orden a partir de las filas guardadas. */
export function matrizCanales(filas) {
  const m = {}
  for (const f of filas || []) m[`${f.canal}:${f.tipo_orden}`] = f.activo
  return m
}

/** Tipos de orden habilitados en un canal (para ofrecer en spots y en la tienda). */
export function tiposHabilitados(filas, canal) {
  return (filas || []).filter((f) => f.canal === canal && f.activo).map((f) => f.tipo_orden)
}
