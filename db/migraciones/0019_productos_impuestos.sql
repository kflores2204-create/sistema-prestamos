-- Migracion 0019: Categorias con subcategorias, productos con unidad e impuestos, e impuestos aplicados en la venta.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0009, 0014, 0016 y 0018.
--  * Categorias: dos niveles (categoria > subcategoria), orden, descripcion e imagen.
--  * Productos: unidad de medida (SUNAT), IGV propio (18 / 10.5 / exonerado) e impuestos adicionales (RC, ISC, ICBPER).
--  * Venta: cada linea guarda las tasas del producto al momento de venderse (no cambian si luego se edita el producto).
--    El precio incluye IGV e ISC. El recargo al consumo (RC) se calcula sobre el valor de venta y el ICBPER
--    (S/ por unidad) se suman al total. La orden guarda gravada, exonerada, ISC, IGV, recargo e ICBPER.
-- Reversion: drop trigger t_impuestos_item on orden_items; drop trigger t_validar_producto on productos;
--   drop trigger t_validar_categoria on categorias; alter table orden_items drop column igv_tasa, isc_tasa, rc_tasa, icbper_unitario;
--   alter table ordenes_venta drop column isc, recargo, icbper; alter table productos drop column unidad_codigo, igv_id, impuestos,
--   costo, precio_editable, codigo_barras, orden; alter table categorias drop column orden, descripcion, imagen_url;
--   y restaurar _recalcular_orden de 0016.

-- ---------- Categorias ----------
alter table categorias add column if not exists orden int not null default 0;
alter table categorias add column if not exists descripcion text check (length(descripcion) <= 200);
alter table categorias add column if not exists imagen_url text check (length(imagen_url) <= 500);
create unique index if not exists categorias_raiz_nombre on categorias (empresa_id, lower(nombre)) where padre_id is null;
create unique index if not exists categorias_sub_nombre on categorias (empresa_id, padre_id, lower(nombre)) where padre_id is not null;

create or replace function _validar_categoria() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare p categorias%rowtype;
begin
  if new.padre_id is not null then
    if new.padre_id = new.id then raise exception 'Una categoria no puede ser su propia subcategoria'; end if;
    select * into p from categorias where id = new.padre_id;
    if not found or p.empresa_id <> new.empresa_id then raise exception 'La categoria padre no existe'; end if;
    if p.padre_id is not null then raise exception 'Solo se permiten dos niveles: categoria y subcategoria'; end if;
    if tg_op = 'UPDATE' and exists (select 1 from categorias where padre_id = new.id) then
      raise exception 'Esta categoria tiene subcategorias: no puede volverse subcategoria';
    end if;
  end if;
  return new;
end $$;
create or replace trigger t_validar_categoria before insert or update on categorias for each row execute function _validar_categoria();

-- ---------- Productos ----------
alter table productos add column if not exists unidad_codigo text not null default 'NIU' references unidades_medida(codigo);
alter table productos add column if not exists igv_id uuid references impuestos(id);
alter table productos add column if not exists impuestos uuid[] not null default '{}';
alter table productos add column if not exists costo numeric(12,4) check (costo >= 0);
alter table productos add column if not exists precio_editable boolean not null default false;
alter table productos add column if not exists codigo_barras text check (length(codigo_barras) <= 40);
alter table productos add column if not exists orden int not null default 0;

create or replace function _validar_producto() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.categoria_id is not null and not exists (select 1 from categorias where id = new.categoria_id and empresa_id = new.empresa_id) then
    raise exception 'La categoria no pertenece a la empresa';
  end if;
  if new.igv_id is not null and not exists (select 1 from impuestos where id = new.igv_id and empresa_id = new.empresa_id and tipo = 'igv') then
    raise exception 'El IGV elegido no es valido';
  end if;
  if exists (select 1 from unnest(new.impuestos) x where not exists (
      select 1 from impuestos i where i.id = x and i.empresa_id = new.empresa_id and i.tipo in ('rc','isc','icbper','otro'))) then
    raise exception 'Hay un impuesto adicional que no es valido';
  end if;
  if (select count(*) from impuestos i where i.id = any(new.impuestos) and i.tipo = 'rc') > 1 then
    raise exception 'Elige un solo recargo al consumo';
  end if;
  new.impuestos := array(select distinct unnest(new.impuestos));
  return new;
end $$;
create or replace trigger t_validar_producto before insert or update on productos for each row execute function _validar_producto();

-- ---------- Venta: tasas por linea ----------
alter table orden_items add column if not exists igv_tasa numeric(6,3) not null default 18;
alter table orden_items add column if not exists isc_tasa numeric(6,3) not null default 0;
alter table orden_items add column if not exists rc_tasa numeric(6,3) not null default 0;
alter table orden_items add column if not exists icbper_unitario numeric(10,2) not null default 0;
alter table ordenes_venta add column if not exists isc numeric(12,2) not null default 0;
alter table ordenes_venta add column if not exists recargo numeric(12,2) not null default 0;
alter table ordenes_venta add column if not exists icbper numeric(12,2) not null default 0;

-- Tasas del producto: su IGV (o el IGV predeterminado activo de la empresa; 18 si no hay), 0 si es exonerado;
-- impuestos adicionales solo si estan activos.
create or replace function _impuestos_item() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare pr productos%rowtype; v_igv numeric;
begin
  select * into pr from productos where id = new.producto_id;
  if not new.afecto_igv then
    new.igv_tasa := 0;
  else
    select porcentaje into v_igv from impuestos where id = pr.igv_id and activo;
    if v_igv is null then
      select porcentaje into v_igv from impuestos where empresa_id = pr.empresa_id and tipo = 'igv' and predeterminado and activo;
    end if;
    new.igv_tasa := coalesce(v_igv, 18);
  end if;
  select coalesce(sum(porcentaje) filter (where tipo = 'isc'), 0), coalesce(max(porcentaje) filter (where tipo = 'rc'), 0),
         coalesce(sum(monto) filter (where tipo = 'icbper'), 0)
    into new.isc_tasa, new.rc_tasa, new.icbper_unitario
  from impuestos where id = any(pr.impuestos) and activo and empresa_id = pr.empresa_id;
  return new;
end $$;
create or replace trigger t_impuestos_item before insert on orden_items for each row execute function _impuestos_item();

-- Totales de la orden.
-- Por linea: T = total (incluye IGV e ISC); base = T / ((1+isc)(1+igv)); isc = base*isc; igv = (base+isc)*igv;
-- recargo = base*rc; icbper = unitario*cantidad. El delivery se toma como gravado con IGV 18.
create or replace function _recalcular_orden(p_orden uuid)
returns void language sql security definer set search_path to 'public' as $$
  with l as (
    select i.total t, i.igv_tasa / 100 g, i.isc_tasa / 100 s, i.rc_tasa / 100 r, i.icbper_unitario * i.cantidad b,
           i.total / ((1 + i.isc_tasa / 100) * (1 + i.igv_tasa / 100)) base
    from orden_items i where i.orden_id = p_orden
  ), s as (
    select coalesce(sum(t) filter (where g > 0), 0) t_grav, coalesce(sum(t) filter (where g = 0), 0) exo,
           coalesce(sum(base) filter (where g > 0), 0) base_grav, coalesce(sum(base * s) filter (where g > 0), 0) isc,
           coalesce(sum(base * r), 0) rc, coalesce(sum(b), 0) icb
    from l
  )
  update ordenes_venta o set
    exonerada = case when o.cortesia then 0 else round(s.exo, 2) end,
    gravada   = case when o.cortesia then 0 else round(s.base_grav, 2) + round(o.monto_delivery / 1.18, 2) end,
    isc       = case when o.cortesia then 0 else round(s.isc, 2) end,
    igv       = case when o.cortesia then 0 else (s.t_grav + o.monto_delivery) - (round(s.base_grav, 2) + round(o.monto_delivery / 1.18, 2)) - round(s.isc, 2) end,
    recargo   = case when o.cortesia then 0 else round(s.rc, 2) end,
    icbper    = case when o.cortesia then 0 else round(s.icb, 2) end,
    total     = case when o.cortesia then 0 else round(s.t_grav + s.exo + o.monto_delivery + round(s.rc, 2) + round(s.icb, 2), 2) end,
    actualizado_en = now()
  from s
  where o.id = p_orden;
$$;

-- crear_orden (0009, usada por cobrar_cita y ecommerce): los totales ahora salen de _recalcular_orden
create or replace function crear_orden(p_local uuid, p_zona uuid, p_caja uuid, p_origen text, p_tipo_orden text, p_items jsonb, p_clave text default null, p_cliente jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare l locales%rowtype; v_orden uuid; v_num bigint; it jsonb; pr productos%rowtype; v_cant numeric;
begin
  select * into l from locales where id = p_local;
  if not found or not l.activo then raise exception 'Local no encontrado o inactivo'; end if;
  if not (es_miembro_local(l.id) and tiene_permiso(l.empresa_id, 'ventas.crear', l.id)) then
    raise exception 'Sin permiso para crear ordenes en este local';
  end if;
  if p_caja is not null then
    if not exists (select 1 from cajas c where c.id = p_caja and c.local_id = l.id and c.activo) then raise exception 'La caja no pertenece al local'; end if;
    if not puede_ver_caja(p_caja) then raise exception 'No tienes acceso a esa caja'; end if;
  end if;
  if p_zona is not null and not exists (select 1 from zonas_trabajo z where z.id = p_zona and z.local_id = l.id) then
    raise exception 'La zona no pertenece al local';
  end if;
  if p_origen not in ('punto_venta','ecommerce') then raise exception 'Origen de orden invalido'; end if;
  if p_tipo_orden not in ('backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa') then raise exception 'Tipo de orden invalido'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La orden necesita al menos un producto';
  end if;
  if p_clave is not null then
    select id into v_orden from ordenes_venta where empresa_id = l.empresa_id and clave_idempotencia = p_clave;
    if found then return v_orden; end if;
  end if;
  v_num := siguiente_contador(l.empresa_id, 'ov');
  insert into ordenes_venta (empresa_id, local_id, zona_id, caja_id, numero, origen, tipo_orden, cliente_nombre, cliente_documento, clave_idempotencia, creado_por)
  values (l.empresa_id, l.id, p_zona, p_caja, v_num, p_origen, p_tipo_orden,
          nullif(btrim(p_cliente->>'nombre'), ''), nullif(btrim(p_cliente->>'documento'), ''), p_clave, auth.uid())
  returning id into v_orden;
  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    if v_cant is null or v_cant <= 0 then raise exception 'Cantidad invalida'; end if;
    select * into pr from productos where id = (it->>'producto_id')::uuid and empresa_id = l.empresa_id and activo;
    if not found then raise exception 'Producto no disponible'; end if;
    insert into orden_items (orden_id, producto_id, sku, descripcion, cantidad, precio_unitario, afecto_igv, total)
    values (v_orden, pr.id, pr.sku, pr.nombre, v_cant, pr.precio, pr.afecto_igv, round(pr.precio * v_cant, 2));
  end loop;
  perform _recalcular_orden(v_orden);
  return v_orden;
exception when unique_violation then
  if p_clave is not null then
    select id into v_orden from ordenes_venta where empresa_id = l.empresa_id and clave_idempotencia = p_clave;
    if found then return v_orden; end if;
  end if;
  raise;
end $$;

revoke all on function _validar_categoria(), _validar_producto(), _impuestos_item() from public, anon, authenticated;
revoke all on function _recalcular_orden(uuid) from public, anon, authenticated;
