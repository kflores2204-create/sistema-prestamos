-- Migracion 0023: carga masiva de grupos de toppings y modificadores por Excel.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0021 y 0022.
-- importar_grupos(empresa, p) recibe las tres hojas del Excel, todo o nada:
--   grupos:       [{fila, nombre, tipo, descripcion, minimo, maximo, activo}]  -> crea o actualiza por (tipo, nombre)
--   opciones:     [{fila, grupo, tipo?, sku | nombre, precio, maximo, activo}]  -> reemplaza las opciones de cada grupo que aparece
--   asociaciones: [{fila, grupo, tipo?, producto_sku | categoria_sku}]  (tipo solo si el nombre se repite)          -> reemplaza las asociaciones de cada grupo que aparece
-- Los grupos que no aparecen en una hoja no se tocan en esa hoja.
-- Reversion: drop function importar_grupos(uuid, jsonb).

create or replace function importar_grupos(p_empresa uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  r jsonb; v_g uuid; v_p uuid; v_c uuid; g grupos_opciones%rowtype; tp productos%rowtype;
  creados int := 0; actualizados int := 0; n_op int := 0; n_as int := 0;
  vistos_op uuid[] := '{}'; vistos_as uuid[] := '{}'; v_orden int;
begin
  if not tiene_permiso(p_empresa, 'catalogo.editar') then raise exception 'No tienes permiso para editar el catalogo'; end if;
  if jsonb_array_length(coalesce(p->'grupos', '[]')) > 500 or jsonb_array_length(coalesce(p->'opciones', '[]')) > 5000
     or jsonb_array_length(coalesce(p->'asociaciones', '[]')) > 20000 then
    raise exception 'El archivo es demasiado grande';
  end if;

  -- 1) Grupos
  for r in select * from jsonb_array_elements(coalesce(p->'grupos', '[]')) loop
    if coalesce(r->>'tipo', '') not in ('topping','modificador') then raise exception 'Grupos, fila %: tipo debe ser topping o modificador', r->>'fila'; end if;
    if coalesce(btrim(r->>'nombre'), '') = '' then raise exception 'Grupos, fila %: falta el nombre', r->>'fila'; end if;
    if coalesce((r->>'minimo')::int, 0) > coalesce((r->>'maximo')::int, 1) then raise exception 'Grupos, fila %: el minimo es mayor que el maximo', r->>'fila'; end if;
    select id into v_g from grupos_opciones where empresa_id = p_empresa and tipo = r->>'tipo' and lower(nombre) = lower(btrim(r->>'nombre'));
    if v_g is null then
      insert into grupos_opciones (empresa_id, tipo, nombre, descripcion, minimo, maximo, activo)
      values (p_empresa, r->>'tipo', btrim(r->>'nombre'), nullif(btrim(r->>'descripcion'), ''), coalesce((r->>'minimo')::int, 0),
              coalesce((r->>'maximo')::int, 1), coalesce((r->>'activo')::boolean, true));
      creados := creados + 1;
    else
      update grupos_opciones set descripcion = nullif(btrim(r->>'descripcion'), ''), minimo = coalesce((r->>'minimo')::int, 0),
        maximo = coalesce((r->>'maximo')::int, 1), activo = coalesce((r->>'activo')::boolean, true)
      where id = v_g;
      actualizados := actualizados + 1;
    end if;
  end loop;

  -- 2) Opciones: la primera vez que aparece un grupo se borran sus opciones y se cargan las del archivo
  for r in select * from jsonb_array_elements(coalesce(p->'opciones', '[]')) loop
    if (select count(*) from grupos_opciones where empresa_id = p_empresa and lower(nombre) = lower(btrim(r->>'grupo'))
        and (nullif(r->>'tipo', '') is null or tipo = r->>'tipo')) > 1 then
      raise exception 'Opciones, fila %: hay un grupo de toppings y uno de modificadores llamados "%"; indica el tipo', r->>'fila', r->>'grupo';
    end if;
    select * into g from grupos_opciones where empresa_id = p_empresa and lower(nombre) = lower(btrim(r->>'grupo'))
      and (nullif(r->>'tipo', '') is null or tipo = r->>'tipo');
    if not found then raise exception 'Opciones, fila %: el grupo "%" no existe', r->>'fila', r->>'grupo'; end if;
    if not (g.id = any(vistos_op)) then
      delete from grupo_opcion_items where grupo_id = g.id;
      vistos_op := vistos_op || g.id;
    end if;
    select coalesce(max(orden), -1) + 1 into v_orden from grupo_opcion_items where grupo_id = g.id;
    if coalesce((r->>'maximo')::int, 1) not between 1 and 50 then raise exception 'Opciones, fila %: limite maximo de 1 a 50', r->>'fila'; end if;
    if g.tipo = 'topping' then
      select * into tp from productos where empresa_id = p_empresa and upper(sku) = upper(btrim(r->>'sku')) and eliminado_en is null;
      if not found then raise exception 'Opciones, fila %: no existe el SKU %', r->>'fila', r->>'sku'; end if;
      if tp.clase <> 'topping' then raise exception 'Opciones, fila %: % no es un topping (cambia su Tipo a Topping)', r->>'fila', tp.nombre; end if;
      if exists (select 1 from grupo_opcion_items where grupo_id = g.id and producto_id = tp.id) then
        raise exception 'Opciones, fila %: % esta repetido en el grupo %', r->>'fila', tp.sku, g.nombre;
      end if;
      insert into grupo_opcion_items (empresa_id, grupo_id, producto_id, precio, maximo, activo, orden)
      values (p_empresa, g.id, tp.id, (nullif(r->>'precio', ''))::numeric, coalesce((r->>'maximo')::int, 1), coalesce((r->>'activo')::boolean, true), v_orden);
    else
      if coalesce(btrim(r->>'nombre'), '') = '' then raise exception 'Opciones, fila %: falta el nombre del modificador', r->>'fila'; end if;
      insert into grupo_opcion_items (empresa_id, grupo_id, nombre, precio, maximo, activo, orden)
      values (p_empresa, g.id, btrim(r->>'nombre'), coalesce((nullif(r->>'precio', ''))::numeric, 0), coalesce((r->>'maximo')::int, 1),
              coalesce((r->>'activo')::boolean, true), v_orden);
    end if;
    n_op := n_op + 1;
  end loop;

  -- 3) Asociaciones: la primera vez que aparece un grupo se borran sus asociaciones
  for r in select * from jsonb_array_elements(coalesce(p->'asociaciones', '[]')) loop
    if (select count(*) from grupos_opciones where empresa_id = p_empresa and lower(nombre) = lower(btrim(r->>'grupo'))
        and (nullif(r->>'tipo', '') is null or tipo = r->>'tipo')) > 1 then
      raise exception 'Asociaciones, fila %: hay un grupo de toppings y uno de modificadores llamados "%"; indica el tipo', r->>'fila', r->>'grupo';
    end if;
    select * into g from grupos_opciones where empresa_id = p_empresa and lower(nombre) = lower(btrim(r->>'grupo'))
      and (nullif(r->>'tipo', '') is null or tipo = r->>'tipo');
    if not found then raise exception 'Asociaciones, fila %: el grupo "%" no existe', r->>'fila', r->>'grupo'; end if;
    if not (g.id = any(vistos_as)) then
      delete from producto_grupos where grupo_id = g.id;
      delete from grupo_categorias where grupo_id = g.id;
      vistos_as := vistos_as || g.id;
    end if;
    if nullif(btrim(r->>'producto_sku'), '') is not null then
      select id into v_p from productos where empresa_id = p_empresa and upper(sku) = upper(btrim(r->>'producto_sku')) and eliminado_en is null
        and clase not in ('topping','combo');
      if v_p is null then raise exception 'Asociaciones, fila %: no existe el producto %', r->>'fila', r->>'producto_sku'; end if;
      insert into producto_grupos (producto_id, grupo_id, empresa_id, orden)
      values (v_p, g.id, p_empresa, case when g.tipo = 'modificador' then 1000 else 0 end + 1) on conflict do nothing;
    elsif nullif(btrim(r->>'categoria_sku'), '') is not null then
      select id into v_c from categorias where empresa_id = p_empresa and lower(sku) = lower(btrim(r->>'categoria_sku'));
      if v_c is null then raise exception 'Asociaciones, fila %: no existe la categoria %', r->>'fila', r->>'categoria_sku'; end if;
      insert into grupo_categorias (grupo_id, categoria_id, empresa_id) values (g.id, v_c, p_empresa) on conflict do nothing;
    else
      raise exception 'Asociaciones, fila %: indica el SKU del producto o de la categoria', r->>'fila';
    end if;
    n_as := n_as + 1;
  end loop;

  -- El minimo de cada grupo tocado debe poder cumplirse con sus opciones activas
  for g in select * from grupos_opciones where id = any(vistos_op) loop
    if g.minimo > (select coalesce(sum(maximo), 0) from grupo_opcion_items where grupo_id = g.id and activo) then
      raise exception 'El grupo "%" pide minimo % y sus opciones no alcanzan', g.nombre, g.minimo;
    end if;
  end loop;

  return jsonb_build_object('creados', creados, 'actualizados', actualizados, 'opciones', n_op, 'asociaciones', n_as);
exception when unique_violation then
  raise exception 'Hay un grupo o una opcion repetida en el archivo';
end $$;
revoke all on function importar_grupos(uuid, jsonb) from public, anon;
grant execute on function importar_grupos(uuid, jsonb) to authenticated;
