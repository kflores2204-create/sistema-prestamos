-- Migracion 0016: flujo "Crear orden" del POS (como IDPOS) y mesas por spot.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0007, 0009, 0012 y 0014.
--  * Mesas (componentes) por spot: nombre (SP 01), capacidad; ocupada = tiene una orden activa.
--  * La orden guarda mesa, cliente (de la tabla clientes), cortesia, monto de delivery y estado de flujo
--    (aceptada -> finalizada). "Finalizar" la saca de la vista de ordenes.
--  * crear_orden_pos: crea la orden con sus productos (con comentario), cargos y pagos en UNA transaccion,
--    y opcionalmente la finaliza ("Crear y finalizar"). Idempotente por clave.
--  * Pagos con metodo del catalogo (Izipay, Yape...), referencia, ultimos 4 digitos y propina.
-- Reversion: drop function crear_orden_pos(jsonb), finalizar_orden(uuid), cambiar_mesa_orden(uuid,uuid,int);
--            drop table componentes cascade; alter table ordenes_venta drop column componente_id, cliente_id, cortesia,
--            monto_delivery, flujo, finalizada_en, finalizada_por, emitir_comprobante, tipo_comprobante;
--            alter table orden_items drop column comentario; alter table pagos_orden drop column metodo, ultimos4, propina;

begin;

create table if not exists componentes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id) on delete cascade,
  zona_id uuid not null references zonas_trabajo(id) on delete cascade,
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 20),
  tipo text not null default 'mesa' check (tipo in ('mesa','taburete','habitacion','otro')),
  capacidad int not null default 4 check (capacidad between 1 and 99),
  orden int not null default 0,
  activo boolean not null default true,
  unique (zona_id, nombre)
);
create or replace function _validar_componente() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from zonas_trabajo z where z.id = new.zona_id and z.local_id = new.local_id and z.empresa_id = new.empresa_id) then
    raise exception 'El spot no pertenece al local';
  end if;
  return new;
end $$;
create trigger t_validar before insert or update on componentes for each row execute function _validar_componente();

alter table ordenes_venta add column if not exists componente_id uuid references componentes(id);
alter table ordenes_venta add column if not exists cliente_id uuid references clientes(id);
alter table ordenes_venta add column if not exists cortesia boolean not null default false;
alter table ordenes_venta add column if not exists monto_delivery numeric(12,2) not null default 0 check (monto_delivery >= 0);
alter table ordenes_venta add column if not exists flujo text not null default 'aceptada' check (flujo in ('aceptada','finalizada'));
alter table ordenes_venta add column if not exists finalizada_en timestamptz;
alter table ordenes_venta add column if not exists finalizada_por uuid references auth.users(id);
alter table ordenes_venta add column if not exists emitir_comprobante boolean not null default false;
alter table ordenes_venta add column if not exists tipo_comprobante text check (tipo_comprobante in ('boleta','factura'));
create index if not exists ordenes_activas_idx on ordenes_venta (local_id) where flujo = 'aceptada' and estado <> 'anulada';
create unique index if not exists mesa_una_orden_activa on ordenes_venta (componente_id) where componente_id is not null and flujo = 'aceptada' and estado <> 'anulada';

alter table orden_items add column if not exists comentario text check (length(comentario) <= 200);
alter table pagos_orden add column if not exists metodo text;
alter table pagos_orden add column if not exists ultimos4 text check (ultimos4 ~ '^[0-9]{4}$');
alter table pagos_orden add column if not exists propina numeric(12,2) not null default 0 check (propina >= 0);

-- Total con cortesia (0) y delivery
create or replace function _recalcular_orden(p_orden uuid)
returns void language sql security definer set search_path to 'public' as $$
  update ordenes_venta o set
    total = case when o.cortesia then 0 else coalesce(t.total, 0) + o.monto_delivery end,
    exonerada = case when o.cortesia then 0 else coalesce(t.exo, 0) end,
    gravada = case when o.cortesia then 0 else round((coalesce(t.total, 0) - coalesce(t.exo, 0) + o.monto_delivery) / 1.18, 2) end,
    igv = case when o.cortesia then 0 else (coalesce(t.total, 0) - coalesce(t.exo, 0) + o.monto_delivery) - round((coalesce(t.total, 0) - coalesce(t.exo, 0) + o.monto_delivery) / 1.18, 2) end,
    actualizado_en = now()
  from (select sum(total) total, sum(total) filter (where not afecto_igv) exo from orden_items where orden_id = p_orden) t
  where o.id = p_orden;
$$;

-- p: {local, zona, tipo_orden, componente?, mesa?, pax, nota?, cliente_id?, cliente{nombre,documento}?, items[{producto_id,cantidad,comentario}],
--     cortesia, monto_delivery, emitir_comprobante, tipo_comprobante, clave, finalizar, pagos[{medio,metodo,monto,recibido,referencia,ultimos4,propina}]}
create or replace function crear_orden_pos(p jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  l locales%rowtype; z zonas_trabajo%rowtype; c componentes%rowtype; cl clientes%rowtype;
  v_orden uuid; v_vendedor text; v_tipo text := p->>'tipo_orden'; it jsonb; pg jsonb; v_pago uuid; v_nombre text; v_doc text;
  v_cortesia boolean := coalesce((p->>'cortesia')::boolean, false); v_vistos uuid[] := '{}'; v_delivery numeric := coalesce((p->>'monto_delivery')::numeric, 0);
begin
  select * into l from locales where id = (p->>'local')::uuid and activo;
  if not found then raise exception 'Local no encontrado o inactivo'; end if;
  if not (es_miembro_local(l.id) and tiene_permiso(l.empresa_id, 'ventas.crear', l.id)) then raise exception 'Sin permiso para crear ordenes en este local'; end if;
  if v_tipo not in ('backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa') then raise exception 'Tipo de orden invalido'; end if;
  select * into z from zonas_trabajo where id = (p->>'zona')::uuid and local_id = l.id and activo;
  if not found then raise exception 'Elige el spot de la orden'; end if;
  if cardinality(z.tipos_orden) > 0 and not (v_tipo = any(z.tipos_orden)) then raise exception 'El spot % no atiende ese tipo de orden', z.nombre; end if;
  if z.caja_id is not null and not puede_ver_caja(z.caja_id) then raise exception 'No tienes acceso a la caja del spot'; end if;
  if v_delivery < 0 or (v_delivery > 0 and v_tipo not in ('delivery_express','envio')) then raise exception 'El monto de delivery solo aplica a envios'; end if;

  if p->>'clave' is not null then
    select id into v_orden from ordenes_venta where empresa_id = l.empresa_id and clave_idempotencia = p->>'clave';
    if found then return v_orden; end if;
  end if;

  if p->>'componente' is not null then
    select * into c from componentes where id = (p->>'componente')::uuid and zona_id = z.id and activo;
    if not found then raise exception 'La mesa no pertenece al spot'; end if;
  elsif v_tipo in ('en_mesa','en_habitacion') and coalesce(btrim(p->>'mesa'), '') = '' then
    raise exception 'Elige la mesa';
  end if;

  if p->>'cliente_id' is not null then
    select * into cl from clientes where id = (p->>'cliente_id')::uuid and empresa_id = l.empresa_id;
    if not found then raise exception 'Cliente no encontrado'; end if;
    v_nombre := cl.nombre; v_doc := cl.dni;
  else
    v_nombre := nullif(btrim(p->'cliente'->>'nombre'), ''); v_doc := nullif(btrim(p->'cliente'->>'documento'), '');
  end if;

  select coalesce(nullif(btrim(raw_user_meta_data->>'nombre'), ''), nullif(btrim(raw_user_meta_data->>'full_name'), ''), email)
    into v_vendedor from auth.users where id = auth.uid();

  begin
    insert into ordenes_venta (empresa_id, local_id, zona_id, caja_id, numero, origen, tipo_orden, cliente_id, cliente_nombre, cliente_documento,
                               clave_idempotencia, creado_por, componente_id, mesa, pax, nota, vendedor_nombre, cortesia, monto_delivery,
                               emitir_comprobante, tipo_comprobante)
    values (l.empresa_id, l.id, z.id, z.caja_id, siguiente_contador(l.empresa_id, 'ov'), 'punto_venta', v_tipo, cl.id, v_nombre, v_doc,
            p->>'clave', auth.uid(), c.id, coalesce(c.nombre, nullif(upper(btrim(p->>'mesa')), '')), greatest(1, least(999, coalesce((p->>'pax')::int, 1))),
            nullif(left(btrim(p->>'nota'), 300), ''), v_vendedor, v_cortesia, v_delivery,
            coalesce((p->>'emitir_comprobante')::boolean, false), case when coalesce((p->>'emitir_comprobante')::boolean, false) then coalesce(p->>'tipo_comprobante', 'boleta') end)
    returning id into v_orden;
  exception when unique_violation then
    if c.id is not null and exists (select 1 from ordenes_venta where componente_id = c.id and flujo = 'aceptada' and estado <> 'anulada') then
      raise exception 'La mesa % ya tiene una orden abierta', c.nombre;
    end if;
    raise;
  end;

  -- Productos (precio del catalogo); el comentario va por linea
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    perform _sumar_items(v_orden, l.empresa_id, jsonb_build_array(it - 'comentario'));
    if nullif(btrim(it->>'comentario'), '') is not null then
      update orden_items set comentario = left(btrim(it->>'comentario'), 200)
      where orden_id = v_orden and producto_id = (it->>'producto_id')::uuid;
    end if;
  end loop;
  perform _recalcular_orden(v_orden);

  -- Pagos
  if v_cortesia and jsonb_array_length(coalesce(p->'pagos', '[]')) > 0 then raise exception 'Una cortesia no lleva pagos'; end if;
  for pg in select * from jsonb_array_elements(coalesce(p->'pagos', '[]')) loop
    if coalesce((pg->>'monto')::numeric, 0) <= 0 then continue; end if;
    perform _registrar_pago(v_orden, coalesce(pg->>'medio', 'otro'), (pg->>'monto')::numeric, nullif(btrim(pg->>'referencia'), ''),
                            case when pg->>'medio' = 'efectivo' and (pg->>'recibido') is not null and (pg->>'recibido')::numeric > (pg->>'monto')::numeric then (pg->>'recibido')::numeric end);
    select id into v_pago from pagos_orden where orden_id = v_orden and not (id = any(v_vistos)) limit 1;
    v_vistos := v_vistos || v_pago;
    update pagos_orden set metodo = nullif(pg->>'metodo', ''), ultimos4 = nullif(pg->>'ultimos4', ''), propina = greatest(0, coalesce((pg->>'propina')::numeric, 0))
    where id = v_pago;
  end loop;

  if coalesce((p->>'finalizar')::boolean, false) then
    perform finalizar_orden(v_orden);
  end if;
  return v_orden;
end $$;

-- Finalizar: la orden sale de la vista de ordenes. Debe estar pagada, salvo cortesia o total 0.
create or replace function finalizar_orden(p_orden uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o ordenes_venta%rowtype; v_pagado numeric;
begin
  select * into o from ordenes_venta where id = p_orden for update;
  if not found or not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.cobrar', o.local_id)) then raise exception 'Orden no encontrada'; end if;
  if o.estado = 'anulada' then raise exception 'La orden esta anulada'; end if;
  if o.flujo = 'finalizada' then return; end if;
  if not exists (select 1 from orden_items where orden_id = o.id) then raise exception 'La orden no tiene productos'; end if;
  select coalesce(sum(monto), 0) into v_pagado from pagos_orden where orden_id = o.id;
  if not o.cortesia and o.total > 0 and v_pagado < o.total then raise exception 'Falta cobrar % antes de finalizar', to_char(o.total - v_pagado, 'FM999999990.00'); end if;
  update ordenes_venta set flujo = 'finalizada', finalizada_en = now(), finalizada_por = auth.uid(),
         estado = case when estado = 'abierta' and (cortesia or total = 0) then 'pagada' else estado end
  where id = o.id;
end $$;

-- Cambiar de mesa o comensales (mismo local)
create or replace function cambiar_mesa_orden(p_orden uuid, p_componente uuid, p_pax int default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o ordenes_venta%rowtype; c componentes%rowtype;
begin
  select * into o from ordenes_venta where id = p_orden for update;
  if not found or not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.crear', o.local_id)) then raise exception 'Orden no encontrada'; end if;
  if o.flujo = 'finalizada' or o.estado = 'anulada' then raise exception 'La orden ya esta cerrada'; end if;
  select * into c from componentes where id = p_componente and local_id = o.local_id and activo;
  if not found then raise exception 'Mesa no encontrada'; end if;
  begin
    update ordenes_venta set componente_id = c.id, mesa = c.nombre, zona_id = c.zona_id, pax = coalesce(p_pax, pax), actualizado_en = now() where id = o.id;
  exception when unique_violation then raise exception 'La mesa % ya tiene una orden abierta', c.nombre;
  end;
end $$;

revoke all on function _validar_componente() from public, anon, authenticated;
revoke all on function crear_orden_pos(jsonb), finalizar_orden(uuid), cambiar_mesa_orden(uuid,uuid,int) from public, anon;
grant execute on function crear_orden_pos(jsonb), finalizar_orden(uuid), cambiar_mesa_orden(uuid,uuid,int) to authenticated;

alter table componentes enable row level security;
create policy comp_lectura on componentes for select to authenticated using (es_miembro_local(local_id));
create policy comp_gestion on componentes for all to authenticated
  using (tiene_permiso(empresa_id, 'estructura.gestionar', local_id)) with check (tiene_permiso(empresa_id, 'estructura.gestionar', local_id));
revoke all on componentes from anon;
grant select, insert, update, delete on componentes to authenticated;

commit;
