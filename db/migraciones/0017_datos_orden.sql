-- Migracion 0017: editar los datos de una orden en curso desde su detalle (como IDPOS):
-- nota, cliente, emitir comprobante (boleta/factura). Solo mientras la orden esta aceptada.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0016.
-- Reversion: drop function actualizar_orden_datos(uuid, jsonb);

create or replace function actualizar_orden_datos(p_orden uuid, p jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o ordenes_venta%rowtype; cl clientes%rowtype;
begin
  select * into o from ordenes_venta where id = p_orden for update;
  if not found or not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.crear', o.local_id)) then raise exception 'Orden no encontrada'; end if;
  if o.flujo = 'finalizada' or o.estado = 'anulada' then raise exception 'La orden ya esta cerrada'; end if;
  if p ? 'nota' then
    update ordenes_venta set nota = nullif(left(btrim(p->>'nota'), 300), ''), actualizado_en = now() where id = o.id;
  end if;
  if p ? 'cliente_id' then
    if p->>'cliente_id' is null then
      update ordenes_venta set cliente_id = null, cliente_nombre = null, cliente_documento = null, actualizado_en = now() where id = o.id;
    else
      select * into cl from clientes where id = (p->>'cliente_id')::uuid and empresa_id = o.empresa_id;
      if not found then raise exception 'Cliente no encontrado'; end if;
      update ordenes_venta set cliente_id = cl.id, cliente_nombre = cl.nombre, cliente_documento = cl.dni, actualizado_en = now() where id = o.id;
    end if;
  end if;
  if p ? 'emitir_comprobante' then
    update ordenes_venta set emitir_comprobante = coalesce((p->>'emitir_comprobante')::boolean, false),
      tipo_comprobante = case when coalesce((p->>'emitir_comprobante')::boolean, false)
                              then case when p->>'tipo_comprobante' in ('boleta','factura') then p->>'tipo_comprobante' else coalesce(tipo_comprobante, 'boleta') end end,
      actualizado_en = now()
    where id = o.id;
  end if;
end $$;
revoke all on function actualizar_orden_datos(uuid, jsonb) from public, anon;
grant execute on function actualizar_orden_datos(uuid, jsonb) to authenticated;

-- Cobro desde el detalle de la orden con el detalle del metodo (Izipay, ultimos 4, propina)
-- p: {medio, metodo, monto, recibido, referencia, ultimos4, propina}
create or replace function registrar_pago_pos(p_orden uuid, p jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_antes uuid[]; v_pago uuid;
begin
  select coalesce(array_agg(id), '{}') into v_antes from pagos_orden where orden_id = p_orden;
  perform _registrar_pago(p_orden, coalesce(p->>'medio', 'otro'), (p->>'monto')::numeric, nullif(btrim(p->>'referencia'), ''),
    case when p->>'medio' = 'efectivo' and (p->>'recibido') is not null and (p->>'recibido')::numeric > (p->>'monto')::numeric then (p->>'recibido')::numeric end);
  select id into v_pago from pagos_orden where orden_id = p_orden and not (id = any(v_antes)) limit 1;
  update pagos_orden set metodo = nullif(p->>'metodo', ''), ultimos4 = nullif(p->>'ultimos4', ''), propina = greatest(0, coalesce((p->>'propina')::numeric, 0))
  where id = v_pago;
end $$;
revoke all on function registrar_pago_pos(uuid, jsonb) from public, anon;
grant execute on function registrar_pago_pos(uuid, jsonb) to authenticated;
