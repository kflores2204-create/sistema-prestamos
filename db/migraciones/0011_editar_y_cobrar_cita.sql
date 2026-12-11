-- Migracion 0011: editar los datos de una cita y cobrarla como orden de venta (OV).
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0009 y 0010.
--  * editar_cita: cambia clienta, telefono, correo, notas y/o servicio (recalcula fin y precio). La base sigue impidiendo cruces.
--  * cobrar_cita: crea la OV con el servicio (precio del catalogo), registra el pago y marca la cita como atendida.
--    Es idempotente: cobrar dos veces la misma cita no duplica la orden.
-- Reversion: drop function editar_cita(uuid,jsonb,uuid,text), cobrar_cita(uuid,uuid,text,numeric,text);

begin;

create or replace function editar_cita(p_cita uuid, p_cliente jsonb default null, p_servicio uuid default null, p_notas text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare c citas%rowtype; p productos%rowtype; v_tel text; v_nombre text; v_email text;
begin
  select * into c from citas where id = p_cita for update;
  if not found or not (es_miembro_local(c.local_id) and tiene_permiso(c.empresa_id, 'reservas.gestionar', c.local_id)) then
    raise exception 'Cita no encontrada';
  end if;
  if c.estado not in ('pendiente','confirmada') then raise exception 'Solo se editan citas pendientes o confirmadas'; end if;
  if c.orden_id is not null then raise exception 'La cita ya fue cobrada'; end if;

  v_nombre := coalesce(nullif(btrim(p_cliente->>'nombre'), ''), c.cliente_nombre);
  if length(v_nombre) < 2 or length(v_nombre) > 120 then raise exception 'Escribe el nombre de la clienta'; end if;
  v_tel := c.cliente_telefono;
  if p_cliente ? 'telefono' then
    v_tel := regexp_replace(coalesce(p_cliente->>'telefono',''), '[^0-9]', '', 'g');
    if length(v_tel) = 9 then v_tel := '51' || v_tel; end if;
    if length(v_tel) < 11 or length(v_tel) > 15 then raise exception 'Revisa el numero de WhatsApp'; end if;
  end if;
  v_email := case when p_cliente ? 'email' then nullif(lower(btrim(coalesce(p_cliente->>'email',''))), '') else c.cliente_email end;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Revisa el correo'; end if;

  if p_servicio is not null and p_servicio <> c.producto_id then
    select * into p from productos where id = p_servicio and empresa_id = c.empresa_id and activo and duracion_min is not null;
    if not found then raise exception 'Servicio no disponible'; end if;
  else
    select * into p from productos where id = c.producto_id;
  end if;

  begin
    update citas set cliente_nombre = v_nombre, cliente_telefono = v_tel, cliente_email = v_email,
                     producto_id = p.id,
                     servicio = case when p.id <> c.producto_id then p.nombre else c.servicio end,
                     precio = case when p.id <> c.producto_id then p.precio else c.precio end,
                     fin = case when p.id <> c.producto_id then c.inicio + make_interval(mins => p.duracion_min) else c.fin end,
                     notas = case when p_notas is null then c.notas else nullif(left(btrim(p_notas), 500), '') end,
                     actualizado_por = auth.uid(), actualizado_en = now()
    where id = c.id;
  exception when exclusion_violation then
    raise exception 'Con ese servicio la cita se cruza con otra de la misma profesional';
  end;
end $$;

create or replace function cobrar_cita(p_cita uuid, p_caja uuid, p_medio text, p_monto numeric default null, p_referencia text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare c citas%rowtype; v_orden uuid; v_total numeric; v_pagado numeric; v_monto numeric;
begin
  select * into c from citas where id = p_cita for update;
  if not found or not (es_miembro_local(c.local_id) and tiene_permiso(c.empresa_id, 'reservas.gestionar', c.local_id)) then
    raise exception 'Cita no encontrada';
  end if;
  if c.estado in ('cancelada','no_asistio') then raise exception 'No se cobra una cita cancelada o sin asistencia'; end if;
  if p_medio not in ('efectivo','tarjeta','yape','plin','transferencia','otro') then raise exception 'Medio de pago invalido'; end if;

  -- crear_orden valida ventas.crear, caja del local y precio del catalogo; la clave evita duplicar la OV
  v_orden := coalesce(c.orden_id, crear_orden(c.local_id, null, p_caja, 'punto_venta', 'backoffice',
               jsonb_build_array(jsonb_build_object('producto_id', c.producto_id, 'cantidad', 1)),
               'cita:' || c.id::text, jsonb_build_object('nombre', c.cliente_nombre)));
  select total into v_total from ordenes_venta where id = v_orden;
  select coalesce(sum(monto), 0) into v_pagado from pagos_orden where orden_id = v_orden;
  v_monto := coalesce(p_monto, v_total - v_pagado);
  if v_monto > 0 then
    perform registrar_pago(v_orden, p_medio, v_monto, p_referencia);
  end if;

  update citas set orden_id = v_orden, estado = 'atendida', actualizado_por = auth.uid(), actualizado_en = now()
  where id = c.id;
  return v_orden;
end $$;

revoke all on function editar_cita(uuid,jsonb,uuid,text), cobrar_cita(uuid,uuid,text,numeric,text) from public, anon;
grant execute on function editar_cita(uuid,jsonb,uuid,text), cobrar_cita(uuid,uuid,text,numeric,text) to authenticated;

commit;
