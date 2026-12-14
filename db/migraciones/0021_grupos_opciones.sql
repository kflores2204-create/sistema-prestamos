-- Migracion 0021: Grupos de toppings y de modificadores (como IDPOS) y su eleccion al vender.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0014, 0016, 0019 y 0020.
--  * grupos_opciones: tipo topping | modificador | producto (este ultimo se usara en combos), minimo y maximo de
--    elecciones, maximo por opcion. grupo_opcion_items: las opciones (un topping = un producto de clase topping
--    con su precio, o precio propio; un modificador = nombre y precio).
--  * producto_grupos: que grupos tiene cada producto y en que orden.
--  * orden_item_opciones: lo elegido en cada linea de la orden. El precio unitario de la linea suma las opciones.
--  * _insertar_item valida las elecciones (grupos del producto, minimo, maximo, maximo por opcion) y lo usan
--    _sumar_items (Crear orden, agregar items) y crear_orden. Lineas con opciones o comentario no se juntan con otras.
-- Reversion: drop function guardar_grupo_opciones, asignar_grupos_producto; restaurar _sumar_items (0014) y
--   crear_orden (0019); drop function _insertar_item, _validar_grupo_item;
--   drop table orden_item_opciones, producto_grupos, grupo_opcion_items, grupos_opciones.

create table if not exists grupos_opciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  tipo text not null check (tipo in ('topping','modificador','producto')),
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  descripcion text check (length(descripcion) <= 200),
  minimo int not null default 0 check (minimo >= 0),
  maximo int not null default 1 check (maximo >= 1 and maximo <= 50),
  max_por_opcion int not null default 1 check (max_por_opcion >= 1 and max_por_opcion <= 50),
  activo boolean not null default true,
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  check (minimo <= maximo)
);
create unique index if not exists grupos_opciones_nombre on grupos_opciones (empresa_id, tipo, lower(nombre));

create table if not exists grupo_opcion_items (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  grupo_id uuid not null references grupos_opciones(id) on delete cascade,
  producto_id uuid references productos(id) on delete cascade,
  nombre text check (length(btrim(nombre)) between 1 and 60),
  precio numeric(12,2) check (precio >= 0),
  activo boolean not null default true,
  orden int not null default 0,
  check (producto_id is not null or (nombre is not null and precio is not null))
);
create index if not exists grupo_opcion_items_grupo on grupo_opcion_items (grupo_id, orden);
create unique index if not exists grupo_opcion_items_producto on grupo_opcion_items (grupo_id, producto_id) where producto_id is not null;

create table if not exists producto_grupos (
  producto_id uuid not null references productos(id) on delete cascade,
  grupo_id uuid not null references grupos_opciones(id) on delete cascade,
  empresa_id uuid not null references empresas(id) on delete cascade,
  orden int not null default 0,
  primary key (producto_id, grupo_id)
);
create index if not exists producto_grupos_grupo on producto_grupos (grupo_id);

create table if not exists orden_item_opciones (
  id uuid primary key default gen_random_uuid(),
  orden_item_id uuid not null references orden_items(id) on delete cascade,
  grupo_id uuid references grupos_opciones(id) on delete set null,
  opcion_id uuid references grupo_opcion_items(id) on delete set null,
  producto_id uuid references productos(id),
  grupo_nombre text not null,
  nombre text not null,
  cantidad int not null check (cantidad between 1 and 50),
  precio_unitario numeric(12,2) not null check (precio_unitario >= 0)
);
create index if not exists orden_item_opciones_item on orden_item_opciones (orden_item_id);

-- Coherencia: mismo empresa; los toppings son productos de clase topping; los modificadores no llevan producto.
create or replace function _validar_grupo_item() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare g grupos_opciones%rowtype; p productos%rowtype;
begin
  select * into g from grupos_opciones where id = new.grupo_id;
  if not found or g.empresa_id <> new.empresa_id then raise exception 'Grupo invalido'; end if;
  if g.tipo = 'modificador' then
    if new.producto_id is not null or new.nombre is null or new.precio is null then raise exception 'Cada modificador necesita nombre y precio'; end if;
  else
    if new.producto_id is null then raise exception 'Elige un producto para la opcion'; end if;
    select * into p from productos where id = new.producto_id;
    if not found or p.empresa_id <> new.empresa_id then raise exception 'Producto invalido'; end if;
    if g.tipo = 'topping' and p.clase <> 'topping' then raise exception '% no es un topping', p.nombre; end if;
    if g.tipo = 'producto' and p.clase in ('topping','combo') then raise exception '% no puede ir en un grupo de productos', p.nombre; end if;
    new.nombre := null;
  end if;
  return new;
end $$;
create or replace trigger t_validar_grupo_item before insert or update on grupo_opcion_items for each row execute function _validar_grupo_item();

create or replace function _validar_producto_grupo() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare g grupos_opciones%rowtype; p productos%rowtype;
begin
  select * into g from grupos_opciones where id = new.grupo_id;
  select * into p from productos where id = new.producto_id;
  if g.empresa_id is distinct from new.empresa_id or p.empresa_id is distinct from new.empresa_id then raise exception 'Grupo o producto invalido'; end if;
  if g.tipo = 'producto' then raise exception 'Los grupos de productos se usan en combos'; end if;
  if p.clase = 'topping' then raise exception 'Un topping no puede tener grupos de opciones'; end if;
  return new;
end $$;
create or replace trigger t_validar_producto_grupo before insert or update on producto_grupos for each row execute function _validar_producto_grupo();

-- Guarda un grupo con sus opciones (crear o editar) en una sola llamada.
-- p = {id?, tipo, nombre, descripcion?, minimo, maximo, max_por_opcion, activo, opciones:[{id?, producto_id?, nombre?, precio?, activo}]}
create or replace function guardar_grupo_opciones(p_empresa uuid, p jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; o jsonb; n int := 0; ids uuid[] := '{}'; v_op uuid;
begin
  if not tiene_permiso(p_empresa, 'catalogo.editar') then raise exception 'No tienes permiso para editar el catalogo'; end if;
  if jsonb_array_length(coalesce(p->'opciones', '[]')) = 0 then raise exception 'Agrega al menos una opcion al grupo'; end if;
  if jsonb_array_length(p->'opciones') > 100 then raise exception 'Maximo 100 opciones por grupo'; end if;
  if v_id is null then
    insert into grupos_opciones (empresa_id, tipo, nombre, descripcion, minimo, maximo, max_por_opcion, activo)
    values (p_empresa, p->>'tipo', btrim(p->>'nombre'), nullif(btrim(p->>'descripcion'), ''), coalesce((p->>'minimo')::int, 0),
            coalesce((p->>'maximo')::int, 1), coalesce((p->>'max_por_opcion')::int, 1), coalesce((p->>'activo')::boolean, true))
    returning id into v_id;
  else
    update grupos_opciones set nombre = btrim(p->>'nombre'), descripcion = nullif(btrim(p->>'descripcion'), ''),
      minimo = coalesce((p->>'minimo')::int, 0), maximo = coalesce((p->>'maximo')::int, 1),
      max_por_opcion = coalesce((p->>'max_por_opcion')::int, 1), activo = coalesce((p->>'activo')::boolean, true)
    where id = v_id and empresa_id = p_empresa;
    if not found then raise exception 'Grupo no encontrado'; end if;
  end if;
  for o in select * from jsonb_array_elements(p->'opciones') loop
    v_op := nullif(o->>'id', '')::uuid;
    if v_op is not null then
      update grupo_opcion_items set producto_id = nullif(o->>'producto_id', '')::uuid, nombre = nullif(btrim(o->>'nombre'), ''),
        precio = (nullif(o->>'precio', ''))::numeric, activo = coalesce((o->>'activo')::boolean, true), orden = n
      where id = v_op and grupo_id = v_id;
      if not found then v_op := null; end if;
    end if;
    if v_op is null then
      insert into grupo_opcion_items (empresa_id, grupo_id, producto_id, nombre, precio, activo, orden)
      values (p_empresa, v_id, nullif(o->>'producto_id', '')::uuid, nullif(btrim(o->>'nombre'), ''), (nullif(o->>'precio', ''))::numeric,
              coalesce((o->>'activo')::boolean, true), n)
      returning id into v_op;
    end if;
    ids := ids || v_op; n := n + 1;
  end loop;
  -- Las opciones quitadas se borran (lo ya vendido guarda su nombre y precio en orden_item_opciones)
  delete from grupo_opcion_items where grupo_id = v_id and not (id = any(ids));
  if (select maximo from grupos_opciones where id = v_id) > n * (select max_por_opcion from grupos_opciones where id = v_id) then
    update grupos_opciones set maximo = greatest(minimo, n * max_por_opcion) where id = v_id;
  end if;
  if (select minimo from grupos_opciones where id = v_id) > n * (select max_por_opcion from grupos_opciones where id = v_id) then
    raise exception 'El minimo no se puede cumplir con % opciones', n;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Ya existe un grupo con ese nombre o una opcion repetida';
end $$;

-- Asigna (en orden) los grupos de un tipo a un producto; reemplaza los anteriores de ese tipo.
create or replace function asignar_grupos_producto(p_producto uuid, p_tipo text, p_grupos uuid[]) returns void
language plpgsql security definer set search_path to 'public' as $$
declare pr productos%rowtype; i int;
begin
  select * into pr from productos where id = p_producto;
  if not found or not tiene_permiso(pr.empresa_id, 'catalogo.editar') then raise exception 'Producto no encontrado'; end if;
  if p_tipo not in ('topping','modificador') then raise exception 'Tipo de grupo invalido'; end if;
  delete from producto_grupos pg using grupos_opciones g where pg.grupo_id = g.id and pg.producto_id = pr.id and g.tipo = p_tipo;
  for i in 1 .. coalesce(array_length(p_grupos, 1), 0) loop
    if not exists (select 1 from grupos_opciones where id = p_grupos[i] and empresa_id = pr.empresa_id and tipo = p_tipo) then
      raise exception 'Grupo invalido';
    end if;
    insert into producto_grupos (producto_id, grupo_id, empresa_id, orden) values (pr.id, p_grupos[i], pr.empresa_id, i + case when p_tipo = 'modificador' then 1000 else 0 end)
    on conflict do nothing;
  end loop;
end $$;

-- Inserta una linea de orden con sus opciones validadas. Devuelve el id de la linea.
-- p_opciones = [{opcion_id, cantidad}]
create or replace function _insertar_item(p_orden uuid, pr productos, p_cant numeric, p_opciones jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare g record; o jsonb; op grupo_opcion_items%rowtype; gr grupos_opciones%rowtype; v_extra numeric := 0; v_item uuid;
  v_n int; v_precio numeric; v_nombre text; v_tp productos%rowtype; v_ops jsonb := '[]';
begin
  p_opciones := coalesce(p_opciones, '[]');
  if jsonb_typeof(p_opciones) <> 'array' then raise exception 'Opciones invalidas'; end if;
  for o in select * from jsonb_array_elements(p_opciones) loop
    v_n := (o->>'cantidad')::int;
    select * into op from grupo_opcion_items where id = (o->>'opcion_id')::uuid and activo;
    if not found then raise exception 'Una opcion de % ya no esta disponible', pr.nombre; end if;
    select * into gr from grupos_opciones where id = op.grupo_id and activo;
    if not found or not exists (select 1 from producto_grupos where producto_id = pr.id and grupo_id = gr.id) then
      raise exception 'La opcion no pertenece a %', pr.nombre;
    end if;
    if v_n is null or v_n < 1 or v_n > gr.max_por_opcion then raise exception '%: maximo % por opcion', gr.nombre, gr.max_por_opcion; end if;
    if op.producto_id is not null then
      select * into v_tp from productos where id = op.producto_id;
      if not v_tp.activo or v_tp.eliminado_en is not null then raise exception '% ya no esta disponible', v_tp.nombre; end if;
      v_nombre := v_tp.nombre; v_precio := coalesce(op.precio, v_tp.precio);
    else
      v_nombre := op.nombre; v_precio := op.precio;
    end if;
    if v_ops @> jsonb_build_array(jsonb_build_object('opcion_id', op.id)) then raise exception 'Opcion repetida'; end if;
    v_ops := v_ops || jsonb_build_object('grupo_id', gr.id, 'opcion_id', op.id, 'producto_id', op.producto_id, 'grupo_nombre', gr.nombre,
                                         'nombre', v_nombre, 'cantidad', v_n, 'precio', v_precio);
    v_extra := v_extra + v_precio * v_n;
  end loop;
  for g in
    select gr2.*, coalesce((select sum((x->>'cantidad')::int) from jsonb_array_elements(v_ops) x where (x->>'grupo_id')::uuid = gr2.id), 0) elegidas
    from producto_grupos pg join grupos_opciones gr2 on gr2.id = pg.grupo_id and gr2.activo
    where pg.producto_id = pr.id
  loop
    if g.elegidas < g.minimo then raise exception '%: elige al menos % en %', pr.nombre, g.minimo, g.nombre; end if;
    if g.elegidas > g.maximo then raise exception '%: maximo % en %', pr.nombre, g.maximo, g.nombre; end if;
  end loop;
  insert into orden_items (orden_id, producto_id, sku, descripcion, cantidad, precio_unitario, afecto_igv, total)
  values (p_orden, pr.id, pr.sku, pr.nombre, p_cant, pr.precio + v_extra, pr.afecto_igv, round((pr.precio + v_extra) * p_cant, 2))
  returning id into v_item;
  insert into orden_item_opciones (orden_item_id, grupo_id, opcion_id, producto_id, grupo_nombre, nombre, cantidad, precio_unitario)
  select v_item, (x->>'grupo_id')::uuid, (x->>'opcion_id')::uuid, (x->>'producto_id')::uuid, x->>'grupo_nombre', x->>'nombre',
         (x->>'cantidad')::int, (x->>'precio')::numeric from jsonb_array_elements(v_ops) x;
  return v_item;
end $$;

create or replace function _sumar_items(p_orden uuid, p_empresa uuid, p_items jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare it jsonb; pr productos%rowtype; v_cant numeric; v_id uuid;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Items invalidos'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    if v_cant is null or v_cant <= 0 or v_cant > 999 then raise exception 'Cantidad invalida'; end if;
    select * into pr from productos where id = (it->>'producto_id')::uuid and empresa_id = p_empresa and activo and eliminado_en is null;
    if not found then raise exception 'Producto no disponible'; end if;
    if v_cant > pr.max_por_orden then raise exception '%: maximo % por orden', pr.nombre, pr.max_por_orden; end if;
    v_id := null;
    if jsonb_array_length(coalesce(it->'opciones', '[]')) = 0 and nullif(btrim(it->>'comentario'), '') is null then
      select id into v_id from orden_items oi where orden_id = p_orden and producto_id = pr.id and precio_unitario = pr.precio and comentario is null
        and not exists (select 1 from orden_item_opciones x where x.orden_item_id = oi.id) limit 1;
    end if;
    if v_id is not null then
      update orden_items set cantidad = cantidad + v_cant, total = round(precio_unitario * (cantidad + v_cant), 2) where id = v_id;
    else
      v_id := _insertar_item(p_orden, pr, v_cant, it->'opciones');
      if nullif(btrim(it->>'comentario'), '') is not null then
        update orden_items set comentario = left(btrim(it->>'comentario'), 200) where id = v_id;
      end if;
    end if;
  end loop;
  perform _recalcular_orden(p_orden);
end $$;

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
    select * into pr from productos where id = (it->>'producto_id')::uuid and empresa_id = l.empresa_id and activo and eliminado_en is null;
    if not found then raise exception 'Producto no disponible'; end if;
    perform _insertar_item(v_orden, pr, v_cant, it->'opciones');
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

-- crear_orden_pos: cada item (con sus opciones y comentario) pasa entero a _sumar_items
CREATE OR REPLACE FUNCTION public.crear_orden_pos(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  -- Productos (precio del catalogo + opciones); el comentario va en su propia linea
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    perform _sumar_items(v_orden, l.empresa_id, jsonb_build_array(it));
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
end $function$;

revoke all on function _validar_grupo_item(), _validar_producto_grupo(), _insertar_item(uuid, productos, numeric, jsonb), _sumar_items(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function guardar_grupo_opciones(uuid, jsonb), asignar_grupos_producto(uuid, text, uuid[]) from public, anon;
grant execute on function guardar_grupo_opciones(uuid, jsonb), asignar_grupos_producto(uuid, text, uuid[]) to authenticated;

alter table grupos_opciones enable row level security;
alter table grupo_opcion_items enable row level security;
alter table producto_grupos enable row level security;
alter table orden_item_opciones enable row level security;
create policy go_lectura on grupos_opciones for select to authenticated using (es_miembro_empresa(empresa_id));
create policy go_gestion on grupos_opciones for update to authenticated using (tiene_permiso(empresa_id, 'catalogo.editar')) with check (tiene_permiso(empresa_id, 'catalogo.editar'));
create policy go_borrar on grupos_opciones for delete to authenticated using (tiene_permiso(empresa_id, 'catalogo.editar'));
create policy goi_lectura on grupo_opcion_items for select to authenticated using (es_miembro_empresa(empresa_id));
create policy pg_lectura on producto_grupos for select to authenticated using (es_miembro_empresa(empresa_id));
create policy oio_lectura on orden_item_opciones for select to authenticated
  using (exists (select 1 from orden_items oi join ordenes_venta o on o.id = oi.orden_id where oi.id = orden_item_id and es_miembro_empresa(o.empresa_id)));
revoke all on grupos_opciones, grupo_opcion_items, producto_grupos, orden_item_opciones from anon, authenticated;
grant select on grupos_opciones, grupo_opcion_items, producto_grupos, orden_item_opciones to authenticated;
grant update (activo, orden) on grupos_opciones to authenticated;
grant delete on grupos_opciones to authenticated;
