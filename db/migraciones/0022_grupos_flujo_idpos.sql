-- Migracion 0022: flujo de grupos como IDPOS.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0021.
--  * El grupo se crea primero (nombre, descripcion, minimo, maximo) y despues se le agregan opciones.
--  * Cada opcion tiene su propio maximo (maximo por topping / modificador).
--  * Un grupo se asocia a productos (producto_grupos) y/o a categorias o subcategorias (grupo_categorias).
--    Un producto recibe los grupos de su subcategoria y de la categoria padre.
--  * guardar_grupo_opciones: "opciones" pasa a ser opcional (si no viene, no se tocan).
--  * asociar_grupo(grupo, productos[], categorias[]) reemplaza las asociaciones.
--  * grupos_del_producto(producto): grupos efectivos, usado por _insertar_item.
-- Reversion: drop function asociar_grupo, grupos_del_producto; drop table grupo_categorias;
--   alter table grupo_opcion_items drop column maximo; restaurar guardar_grupo_opciones y _insertar_item de 0021.

alter table grupo_opcion_items add column if not exists maximo int not null default 1 check (maximo between 1 and 50);
update grupo_opcion_items i set maximo = g.max_por_opcion from grupos_opciones g where g.id = i.grupo_id and i.maximo <> g.max_por_opcion;

create table if not exists grupo_categorias (
  grupo_id uuid not null references grupos_opciones(id) on delete cascade,
  categoria_id uuid not null references categorias(id) on delete cascade,
  empresa_id uuid not null references empresas(id) on delete cascade,
  primary key (grupo_id, categoria_id)
);
create index if not exists grupo_categorias_categoria on grupo_categorias (categoria_id);
alter table grupo_categorias enable row level security;
create policy gc_lectura on grupo_categorias for select to authenticated using (es_miembro_empresa(empresa_id));
revoke all on grupo_categorias from anon, authenticated;
grant select on grupo_categorias to authenticated;

-- Grupos efectivos de un producto: los suyos y los de su subcategoria y categoria padre.
create or replace function grupos_del_producto(p_producto uuid) returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  select pg.grupo_id from producto_grupos pg where pg.producto_id = p_producto
  union
  select gc.grupo_id from productos p
    join categorias c on c.id = p.categoria_id
    join grupo_categorias gc on gc.categoria_id in (c.id, c.padre_id)
  where p.id = p_producto
$$;

create or replace function guardar_grupo_opciones(p_empresa uuid, p jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; o jsonb; n int := 0; ids uuid[] := '{}'; v_op uuid;
begin
  if not tiene_permiso(p_empresa, 'catalogo.editar') then raise exception 'No tienes permiso para editar el catalogo'; end if;
  if v_id is null then
    insert into grupos_opciones (empresa_id, tipo, nombre, descripcion, minimo, maximo, activo)
    values (p_empresa, p->>'tipo', btrim(p->>'nombre'), nullif(btrim(p->>'descripcion'), ''), coalesce((p->>'minimo')::int, 0),
            coalesce((p->>'maximo')::int, 1), coalesce((p->>'activo')::boolean, true))
    returning id into v_id;
  elsif p ? 'nombre' then
    update grupos_opciones set nombre = btrim(p->>'nombre'), descripcion = nullif(btrim(p->>'descripcion'), ''),
      minimo = coalesce((p->>'minimo')::int, 0), maximo = coalesce((p->>'maximo')::int, 1), activo = coalesce((p->>'activo')::boolean, true)
    where id = v_id and empresa_id = p_empresa;
    if not found then raise exception 'Grupo no encontrado'; end if;
  elsif not exists (select 1 from grupos_opciones where id = v_id and empresa_id = p_empresa) then
    raise exception 'Grupo no encontrado';
  end if;
  if p ? 'opciones' then
    if jsonb_array_length(p->'opciones') > 100 then raise exception 'Maximo 100 opciones por grupo'; end if;
    for o in select * from jsonb_array_elements(p->'opciones') loop
      v_op := nullif(o->>'id', '')::uuid;
      if v_op is not null then
        update grupo_opcion_items set producto_id = nullif(o->>'producto_id', '')::uuid, nombre = nullif(btrim(o->>'nombre'), ''),
          precio = (nullif(o->>'precio', ''))::numeric, maximo = coalesce((o->>'maximo')::int, 1),
          activo = coalesce((o->>'activo')::boolean, true), orden = n
        where id = v_op and grupo_id = v_id;
        if not found then v_op := null; end if;
      end if;
      if v_op is null then
        insert into grupo_opcion_items (empresa_id, grupo_id, producto_id, nombre, precio, maximo, activo, orden)
        values (p_empresa, v_id, nullif(o->>'producto_id', '')::uuid, nullif(btrim(o->>'nombre'), ''), (nullif(o->>'precio', ''))::numeric,
                coalesce((o->>'maximo')::int, 1), coalesce((o->>'activo')::boolean, true), n)
        returning id into v_op;
      end if;
      ids := ids || v_op; n := n + 1;
    end loop;
    delete from grupo_opcion_items where grupo_id = v_id and not (id = any(ids));
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Ya existe un grupo con ese nombre o una opcion repetida';
end $$;

-- Reemplaza a que productos y categorias/subcategorias se asocia un grupo de toppings o modificadores.
create or replace function asociar_grupo(p_grupo uuid, p_productos uuid[], p_categorias uuid[]) returns void
language plpgsql security definer set search_path to 'public' as $$
declare g grupos_opciones%rowtype; x uuid;
begin
  select * into g from grupos_opciones where id = p_grupo;
  if not found or not tiene_permiso(g.empresa_id, 'catalogo.editar') then raise exception 'Grupo no encontrado'; end if;
  if g.tipo = 'producto' then raise exception 'Los grupos de productos se usan en combos'; end if;
  delete from producto_grupos where grupo_id = g.id;
  delete from grupo_categorias where grupo_id = g.id;
  foreach x in array coalesce(p_productos, '{}') loop
    if not exists (select 1 from productos where id = x and empresa_id = g.empresa_id) then raise exception 'Producto invalido'; end if;
    insert into producto_grupos (producto_id, grupo_id, empresa_id, orden)
    values (x, g.id, g.empresa_id, case when g.tipo = 'modificador' then 1000 else 0 end + coalesce((select count(*) from producto_grupos where producto_id = x), 0)::int + 1)
    on conflict do nothing;
  end loop;
  foreach x in array coalesce(p_categorias, '{}') loop
    if not exists (select 1 from categorias where id = x and empresa_id = g.empresa_id) then raise exception 'Categoria invalida'; end if;
    insert into grupo_categorias (grupo_id, categoria_id, empresa_id) values (g.id, x, g.empresa_id) on conflict do nothing;
  end loop;
end $$;

-- Linea de orden con opciones: grupos efectivos del producto y maximo por opcion.
create or replace function _insertar_item(p_orden uuid, pr productos, p_cant numeric, p_opciones jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare g record; o jsonb; op grupo_opcion_items%rowtype; gr grupos_opciones%rowtype; v_extra numeric := 0; v_item uuid;
  v_n int; v_precio numeric; v_nombre text; v_tp productos%rowtype; v_ops jsonb := '[]'; v_grupos uuid[];
begin
  p_opciones := coalesce(p_opciones, '[]');
  if jsonb_typeof(p_opciones) <> 'array' then raise exception 'Opciones invalidas'; end if;
  select coalesce(array_agg(x), '{}') into v_grupos from grupos_del_producto(pr.id) x;
  for o in select * from jsonb_array_elements(p_opciones) loop
    v_n := (o->>'cantidad')::int;
    select * into op from grupo_opcion_items where id = (o->>'opcion_id')::uuid and activo;
    if not found then raise exception 'Una opcion de % ya no esta disponible', pr.nombre; end if;
    select * into gr from grupos_opciones where id = op.grupo_id and activo;
    if not found or not (gr.id = any(v_grupos)) then raise exception 'La opcion no pertenece a %', pr.nombre; end if;
    if v_n is null or v_n < 1 or v_n > op.maximo then raise exception '%: maximo % por opcion', gr.nombre, op.maximo; end if;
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
  -- Minimo y maximo de cada grupo efectivo (los grupos sin opciones activas no se exigen)
  for g in
    select gr2.*, coalesce((select sum((x->>'cantidad')::int) from jsonb_array_elements(v_ops) x where (x->>'grupo_id')::uuid = gr2.id), 0) elegidas
    from grupos_opciones gr2
    where gr2.id = any(v_grupos) and gr2.activo and gr2.tipo <> 'producto'
      and exists (select 1 from grupo_opcion_items i where i.grupo_id = gr2.id and i.activo)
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

revoke all on function _insertar_item(uuid, productos, numeric, jsonb) from public, anon, authenticated;
revoke all on function asociar_grupo(uuid, uuid[], uuid[]), grupos_del_producto(uuid) from public, anon;
grant execute on function asociar_grupo(uuid, uuid[], uuid[]), grupos_del_producto(uuid) to authenticated;
