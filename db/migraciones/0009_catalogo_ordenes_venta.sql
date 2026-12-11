-- Migracion 0009: catalogo (categorias, subcategorias, productos) y ordenes de venta (OV) con items y pagos.
-- Estado: SOLO DEMO (tgrhvulycllolrvenowu). NO aplicar en produccion sin aprobacion de Kevin.
-- Depende de 0003, 0007 y 0008.
-- Reglas de integridad:
--  * Ordenes, items y pagos NO se escriben directo desde la app: solo con crear_orden / registrar_pago / anular_orden.
--  * El precio y el total salen del catalogo en el servidor, nunca del cliente (no se puede manipular el precio).
--  * crear_orden es idempotente: la misma clave devuelve la misma orden (reintentos sin duplicar).
--  * Numero de OV correlativo por empresa (OV-000001), sin saltos ni repetidos aunque haya ventas simultaneas.
--  * OV = venta sin comprobante electronico; la emision de boleta/factura es otra etapa y no esta aqui.
-- Reversion: drop table pagos_orden, orden_items, ordenes_venta, productos, categorias, contadores cascade;
--            drop function crear_orden(uuid,uuid,uuid,text,text,jsonb,text,jsonb), registrar_pago(uuid,text,numeric,text),
--                          anular_orden(uuid,text), siguiente_contador(uuid,text);

begin;

-- 1. Catalogo
create table if not exists categorias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  padre_id uuid references categorias(id),
  nombre text not null check (btrim(nombre) <> ''),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (empresa_id, padre_id, nombre)
);

create table if not exists productos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  categoria_id uuid references categorias(id),
  sku text not null check (btrim(sku) <> ''),
  nombre text not null check (btrim(nombre) <> ''),
  tipo text not null default 'simple' check (tipo in ('simple','variantes','receta','combo')),
  precio numeric(12,2) not null check (precio >= 0),
  afecto_igv boolean not null default true,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (empresa_id, sku)
);

-- 2. Contadores atomicos por empresa
create table if not exists contadores (
  empresa_id uuid not null references empresas(id),
  clave text not null,
  valor bigint not null default 0,
  primary key (empresa_id, clave)
);

create or replace function siguiente_contador(p_empresa uuid, p_clave text)
returns bigint language plpgsql security definer set search_path to 'public' as $$
declare v bigint;
begin
  insert into contadores (empresa_id, clave, valor) values (p_empresa, p_clave, 1)
  on conflict (empresa_id, clave) do update set valor = contadores.valor + 1
  returning valor into v;
  return v;
end $$;

-- 3. Ordenes de venta
create table if not exists ordenes_venta (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  zona_id uuid references zonas_trabajo(id),
  caja_id uuid references cajas(id),
  numero bigint not null,
  origen text not null check (origen in ('punto_venta','ecommerce')),
  tipo_orden text not null check (tipo_orden in ('backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa')),
  estado text not null default 'abierta' check (estado in ('abierta','pagada','anulada')),
  cliente_nombre text,
  cliente_documento text,
  moneda text not null default 'PEN' check (moneda in ('PEN','USD')),
  gravada numeric(12,2) not null default 0,
  exonerada numeric(12,2) not null default 0,
  igv numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  clave_idempotencia text,
  creado_por uuid references auth.users(id),
  creado_en timestamptz not null default now(),
  anulado_por uuid references auth.users(id),
  anulado_en timestamptz,
  motivo_anulacion text,
  unique (empresa_id, numero),
  unique (empresa_id, clave_idempotencia)
);
create index if not exists ordenes_local_fecha_idx on ordenes_venta (local_id, creado_en desc);

create table if not exists orden_items (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references ordenes_venta(id) on delete cascade,
  producto_id uuid not null references productos(id),
  sku text not null,
  descripcion text not null,
  cantidad numeric(12,3) not null check (cantidad > 0),
  precio_unitario numeric(12,2) not null check (precio_unitario >= 0),
  afecto_igv boolean not null,
  total numeric(12,2) not null check (total >= 0)
);
create index if not exists orden_items_orden_idx on orden_items (orden_id);

create table if not exists pagos_orden (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references ordenes_venta(id),
  medio text not null check (medio in ('efectivo','tarjeta','yape','plin','transferencia','otro')),
  monto numeric(12,2) not null check (monto > 0),
  referencia text,
  creado_por uuid references auth.users(id),
  creado_en timestamptz not null default now()
);
create index if not exists pagos_orden_idx on pagos_orden (orden_id);

-- 4. Funciones de escritura
create or replace function crear_orden(
  p_local uuid, p_zona uuid, p_caja uuid, p_origen text, p_tipo_orden text,
  p_items jsonb, p_clave text default null, p_cliente jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  l locales%rowtype;
  v_orden uuid;
  v_num bigint;
  it jsonb;
  pr productos%rowtype;
  v_cant numeric;
  v_linea numeric;
  v_grav numeric := 0; v_exo numeric := 0; v_igv numeric := 0; v_total numeric := 0;
  v_base numeric;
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

  -- Reintento con la misma clave: devuelve la orden ya creada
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
    v_linea := round(pr.precio * v_cant, 2);
    insert into orden_items (orden_id, producto_id, sku, descripcion, cantidad, precio_unitario, afecto_igv, total)
    values (v_orden, pr.id, pr.sku, pr.nombre, v_cant, pr.precio, pr.afecto_igv, v_linea);
    v_total := v_total + v_linea;
    if pr.afecto_igv then
      v_base := round(v_linea / 1.18, 2);
      v_grav := v_grav + v_base; v_igv := v_igv + (v_linea - v_base);
    else
      v_exo := v_exo + v_linea;
    end if;
  end loop;

  update ordenes_venta set gravada = v_grav, exonerada = v_exo, igv = v_igv, total = v_total where id = v_orden;
  return v_orden;
exception when unique_violation then
  -- dos reintentos simultaneos con la misma clave: gana el primero
  if p_clave is not null then
    select id into v_orden from ordenes_venta where empresa_id = l.empresa_id and clave_idempotencia = p_clave;
    if found then return v_orden; end if;
  end if;
  raise;
end $$;

create or replace function registrar_pago(p_orden uuid, p_medio text, p_monto numeric, p_referencia text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  o ordenes_venta%rowtype;
  v_pagado numeric;
begin
  select * into o from ordenes_venta where id = p_orden for update;
  if not found then raise exception 'Orden no encontrada'; end if;
  if not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.cobrar', o.local_id)) then
    raise exception 'Sin permiso para cobrar en este local';
  end if;
  if o.caja_id is not null and not puede_ver_caja(o.caja_id) then raise exception 'No tienes acceso a la caja de esta orden'; end if;
  if o.estado <> 'abierta' then raise exception 'La orden no esta abierta'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'Monto invalido'; end if;
  select coalesce(sum(monto), 0) into v_pagado from pagos_orden where orden_id = o.id;
  if v_pagado + p_monto > o.total then raise exception 'El pago supera el saldo de la orden'; end if;
  insert into pagos_orden (orden_id, medio, monto, referencia, creado_por) values (o.id, p_medio, p_monto, p_referencia, auth.uid());
  if v_pagado + p_monto = o.total then update ordenes_venta set estado = 'pagada' where id = o.id; end if;
end $$;

create or replace function anular_orden(p_orden uuid, p_motivo text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o ordenes_venta%rowtype;
begin
  select * into o from ordenes_venta where id = p_orden for update;
  if not found then raise exception 'Orden no encontrada'; end if;
  if not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.anular', o.local_id)) then
    raise exception 'Sin permiso para anular ordenes';
  end if;
  if o.estado = 'anulada' then return; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribe el motivo de la anulacion'; end if;
  update ordenes_venta set estado = 'anulada', anulado_por = auth.uid(), anulado_en = now(), motivo_anulacion = btrim(p_motivo) where id = o.id;
end $$;

revoke all on function siguiente_contador(uuid, text), crear_orden(uuid,uuid,uuid,text,text,jsonb,text,jsonb),
  registrar_pago(uuid,text,numeric,text), anular_orden(uuid,text) from public, anon, authenticated;
grant execute on function crear_orden(uuid,uuid,uuid,text,text,jsonb,text,jsonb), registrar_pago(uuid,text,numeric,text),
  anular_orden(uuid,text) to authenticated;

-- 5. RLS
alter table categorias enable row level security;
alter table productos enable row level security;
alter table contadores enable row level security;
alter table ordenes_venta enable row level security;
alter table orden_items enable row level security;
alter table pagos_orden enable row level security;

create policy categorias_lectura on categorias for select to authenticated using (es_miembro_empresa(empresa_id));
create policy categorias_gestion on categorias for all to authenticated
  using (tiene_permiso(empresa_id, 'catalogo.editar')) with check (tiene_permiso(empresa_id, 'catalogo.editar'));
create policy productos_lectura on productos for select to authenticated using (es_miembro_empresa(empresa_id));
create policy productos_gestion on productos for all to authenticated
  using (tiene_permiso(empresa_id, 'catalogo.editar')) with check (tiene_permiso(empresa_id, 'catalogo.editar'));

-- contadores: solo las funciones (sin politicas = nadie con sesion lo ve)

create policy ordenes_lectura on ordenes_venta for select to authenticated
  using (es_miembro_local(local_id) and tiene_permiso(empresa_id, 'ventas.ver', local_id)
         and (caja_id is null or puede_ver_caja(caja_id)));
create policy items_lectura on orden_items for select to authenticated
  using (exists (select 1 from ordenes_venta o where o.id = orden_items.orden_id));
create policy pagos_lectura on pagos_orden for select to authenticated
  using (exists (select 1 from ordenes_venta o where o.id = pagos_orden.orden_id));

-- Supabase da todos los privilegios por defecto: se quitan las escrituras directas (solo funciones)
revoke insert, update, delete, truncate on ordenes_venta, orden_items, pagos_orden, contadores from authenticated, anon;
revoke select on contadores from authenticated, anon;
grant select on ordenes_venta, orden_items, pagos_orden to authenticated;
grant select, insert, update, delete on categorias, productos to authenticated;

commit;
