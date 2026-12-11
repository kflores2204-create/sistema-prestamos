-- Migracion 0014: ordenes operativas por zona de trabajo y tipo de orden (como IDPOS).
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0007, 0009 y 0012.
--  * La orden se ABRE en una zona de trabajo con un tipo de orden que esa zona admite (Mesa, Recojo, Envio,
--    Delivery Express, Backoffice, En habitacion). Toma la caja de la zona.
--  * Guarda mesa/componente (texto hasta que existan los componentes del layout), comensales (PAX), instruccion
--    y el vendedor (nombre congelado al abrir).
--  * Se pueden agregar o quitar productos mientras la orden esta abierta y sin pagos; el total se recalcula en la base.
-- Reversion: alter table ordenes_venta drop column mesa, drop column pax, drop column nota, drop column vendedor_nombre, drop column actualizado_en;
--            drop function abrir_orden(uuid,uuid,text,text,int,text,jsonb,text,jsonb), agregar_items_orden(uuid,jsonb),
--              quitar_item_orden(uuid), _sumar_items(uuid,uuid,jsonb), _recalcular_orden(uuid);

begin;

alter table ordenes_venta add column if not exists mesa text check (length(mesa) <= 40);
alter table ordenes_venta add column if not exists pax int not null default 1 check (pax between 1 and 999);
alter table ordenes_venta add column if not exists nota text check (length(nota) <= 300);
alter table ordenes_venta add column if not exists vendedor_nombre text;
alter table ordenes_venta add column if not exists actualizado_en timestamptz;
create index if not exists ordenes_abiertas_idx on ordenes_venta (local_id, zona_id) where estado = 'abierta';

-- Recalcula gravada/exonerada/IGV/total desde los items (IGV 18% incluido en el precio)
create or replace function _recalcular_orden(p_orden uuid)
returns void language sql security definer set search_path to 'public' as $$
  update ordenes_venta o set
    total = coalesce(t.total, 0), exonerada = coalesce(t.exo, 0),
    gravada = coalesce(t.grav, 0), igv = coalesce(t.total, 0) - coalesce(t.exo, 0) - coalesce(t.grav, 0),
    actualizado_en = now()
  from (select sum(total) total,
               sum(total) filter (where not afecto_igv) exo,
               round(coalesce(sum(total) filter (where afecto_igv), 0) / 1.18, 2) grav
        from orden_items where orden_id = p_orden) t
  where o.id = p_orden;
$$;

-- Agrega items con precio del catalogo (interno). Si el producto ya esta en la orden, suma la cantidad.
create or replace function _sumar_items(p_orden uuid, p_empresa uuid, p_items jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare it jsonb; pr productos%rowtype; v_cant numeric; v_id uuid;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Items invalidos'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    if v_cant is null or v_cant <= 0 or v_cant > 999 then raise exception 'Cantidad invalida'; end if;
    select * into pr from productos where id = (it->>'producto_id')::uuid and empresa_id = p_empresa and activo;
    if not found then raise exception 'Producto no disponible'; end if;
    select id into v_id from orden_items where orden_id = p_orden and producto_id = pr.id and precio_unitario = pr.precio limit 1;
    if v_id is not null then
      update orden_items set cantidad = cantidad + v_cant, total = round(precio_unitario * (cantidad + v_cant), 2) where id = v_id;
    else
      insert into orden_items (orden_id, producto_id, sku, descripcion, cantidad, precio_unitario, afecto_igv, total)
      values (p_orden, pr.id, pr.sku, pr.nombre, v_cant, pr.precio, pr.afecto_igv, round(pr.precio * v_cant, 2));
    end if;
  end loop;
  perform _recalcular_orden(p_orden);
end $$;

create or replace function abrir_orden(
  p_local uuid, p_zona uuid, p_tipo_orden text, p_mesa text default null, p_pax int default 1, p_nota text default null,
  p_items jsonb default '[]'::jsonb, p_clave text default null, p_cliente jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare l locales%rowtype; z zonas_trabajo%rowtype; v_orden uuid; v_vendedor text;
begin
  select * into l from locales where id = p_local and activo;
  if not found then raise exception 'Local no encontrado o inactivo'; end if;
  if not (es_miembro_local(l.id) and tiene_permiso(l.empresa_id, 'ventas.crear', l.id)) then
    raise exception 'Sin permiso para crear ordenes en este local';
  end if;
  if p_tipo_orden not in ('backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa') then raise exception 'Tipo de orden invalido'; end if;
  select * into z from zonas_trabajo where id = p_zona and local_id = l.id and activo;
  if not found then raise exception 'Elige una zona de trabajo del local'; end if;
  if cardinality(z.tipos_orden) > 0 and not (p_tipo_orden = any(z.tipos_orden)) then
    raise exception 'La zona % no atiende ese tipo de orden', z.nombre;
  end if;
  if cardinality(z.canales_venta) > 0 and not ('punto_venta' = any(z.canales_venta)) then
    raise exception 'La zona % no vende en punto de venta', z.nombre;
  end if;
  if z.caja_id is not null and not puede_ver_caja(z.caja_id) then raise exception 'No tienes acceso a la caja de esa zona'; end if;
  if p_pax is null or p_pax < 1 or p_pax > 999 then raise exception 'Comensales invalidos'; end if;

  if p_clave is not null then
    select id into v_orden from ordenes_venta where empresa_id = l.empresa_id and clave_idempotencia = p_clave;
    if found then return v_orden; end if;
  end if;

  select coalesce(nullif(btrim(raw_user_meta_data->>'nombre'), ''), nullif(btrim(raw_user_meta_data->>'full_name'), ''), email)
    into v_vendedor from auth.users where id = auth.uid();

  insert into ordenes_venta (empresa_id, local_id, zona_id, caja_id, numero, origen, tipo_orden, cliente_nombre, cliente_documento,
                             clave_idempotencia, creado_por, mesa, pax, nota, vendedor_nombre)
  values (l.empresa_id, l.id, z.id, z.caja_id, siguiente_contador(l.empresa_id, 'ov'), 'punto_venta', p_tipo_orden,
          nullif(btrim(p_cliente->>'nombre'), ''), nullif(btrim(p_cliente->>'documento'), ''), p_clave, auth.uid(),
          nullif(upper(btrim(p_mesa)), ''), p_pax, nullif(left(btrim(p_nota), 300), ''), v_vendedor)
  returning id into v_orden;

  if jsonb_typeof(p_items) = 'array' and jsonb_array_length(p_items) > 0 then
    perform _sumar_items(v_orden, l.empresa_id, p_items);
  end if;
  return v_orden;
end $$;

create or replace function agregar_items_orden(p_orden uuid, p_items jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o ordenes_venta%rowtype;
begin
  select * into o from ordenes_venta where id = p_orden for update;
  if not found or not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.crear', o.local_id)) then
    raise exception 'Orden no encontrada';
  end if;
  if o.estado <> 'abierta' then raise exception 'La orden no esta abierta'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Agrega al menos un producto'; end if;
  perform _sumar_items(o.id, o.empresa_id, p_items);
end $$;

create or replace function quitar_item_orden(p_item uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o ordenes_venta%rowtype; v_orden uuid;
begin
  select orden_id into v_orden from orden_items where id = p_item;
  select * into o from ordenes_venta where id = v_orden for update;
  if not found or not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.crear', o.local_id)) then
    raise exception 'Producto no encontrado';
  end if;
  if o.estado <> 'abierta' then raise exception 'La orden no esta abierta'; end if;
  if exists (select 1 from pagos_orden where orden_id = o.id) then raise exception 'La orden ya tiene pagos: anula y vuelve a crearla'; end if;
  delete from orden_items where id = p_item;
  perform _recalcular_orden(o.id);
end $$;

revoke all on function _recalcular_orden(uuid), _sumar_items(uuid,uuid,jsonb) from public, anon, authenticated;
revoke all on function abrir_orden(uuid,uuid,text,text,int,text,jsonb,text,jsonb), agregar_items_orden(uuid,jsonb), quitar_item_orden(uuid) from public, anon;
grant execute on function abrir_orden(uuid,uuid,text,text,int,text,jsonb,text,jsonb), agregar_items_orden(uuid,jsonb), quitar_item_orden(uuid) to authenticated;

commit;
