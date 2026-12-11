-- Migracion 0007: estructura fisica del local (pisos, zonas de trabajo), cajas, series de comprobantes
-- y asignacion de usuarios a caja/zona. Extiende 0003 (organizaciones > empresas > locales).
-- Estado: SOLO DEMO (tgrhvulycllolrvenowu). NO aplicar en produccion sin aprobacion de Kevin.
-- Reglas: cada fila cuelga de un local; RLS usa es_miembro_local / tiene_permiso con local.
-- Un usuario con membresia de LOCAL solo ve y opera en ese local. Si tiene asignaciones de caja,
-- solo ve esas cajas.
-- Reversion: drop table usuario_asignaciones, series_comprobante, cajas, zonas_trabajo, pisos cascade;
--            drop function siguiente_correlativo(uuid), puede_ver_caja(uuid);

begin;

-- 1. Pisos
create table if not exists pisos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  nombre text not null check (btrim(nombre) <> ''),
  orden int not null default 1 check (orden >= 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (local_id, nombre)
);

-- 2. Cajas (cada una con su cuenta de deposito por moneda mas adelante)
create table if not exists cajas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  nombre text not null check (btrim(nombre) <> ''),
  visible boolean not null default true,
  caja_ciega boolean not null default false,
  version_apertura smallint not null default 2 check (version_apertura in (1, 2)),
  version_cierre smallint not null default 2 check (version_cierre in (1, 2)),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (local_id, nombre)
);

-- 3. Zonas de trabajo (canales de venta y tipos de orden se validan por lista)
create table if not exists zonas_trabajo (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  piso_id uuid references pisos(id),
  caja_id uuid references cajas(id),
  nombre text not null check (btrim(nombre) <> ''),
  orden int not null default 1 check (orden >= 0),
  capacidad int not null default 0 check (capacidad >= 0),
  area_m2 numeric(10,2) check (area_m2 is null or area_m2 >= 0),
  descripcion text,
  canales_venta text[] not null default '{}',
  tipos_orden text[] not null default '{}',
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (local_id, nombre),
  constraint zonas_canales_validos check (canales_venta <@ array['ecommerce','punto_venta']::text[]),
  constraint zonas_tipos_validos check (tipos_orden <@ array['backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa']::text[])
);

-- 4. Series de comprobantes (por caja o por local). El correlativo avanza solo con la funcion.
create table if not exists series_comprobante (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  caja_id uuid references cajas(id),
  tipo text not null check (tipo in ('boleta','factura','nota_credito','nota_debito','guia_remision')),
  serie text not null check (serie ~ '^[A-Z][A-Z0-9]{3}$'),
  ultimo_correlativo bigint not null default 0 check (ultimo_correlativo >= 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (empresa_id, tipo, serie)
);
create index if not exists series_local_idx on series_comprobante (local_id, tipo) where activo;

-- 5. Asignacion de usuario a caja y/o zona (si no tiene filas, ve todo lo que su membresia permita)
create table if not exists usuario_asignaciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  usuario_id uuid not null references auth.users(id),
  local_id uuid not null references locales(id),
  caja_id uuid references cajas(id),
  zona_id uuid references zonas_trabajo(id),
  creado_en timestamptz not null default now(),
  constraint asignacion_algo check (caja_id is not null or zona_id is not null)
);
create unique index if not exists asignacion_unica on usuario_asignaciones
  (usuario_id, local_id, coalesce(caja_id, '00000000-0000-0000-0000-000000000000'), coalesce(zona_id, '00000000-0000-0000-0000-000000000000'));

-- 6. Coherencia: caja, piso y zona deben pertenecer al mismo local y empresa que la fila que los referencia
create or replace function validar_estructura_local() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if not exists (select 1 from locales l where l.id = new.local_id and l.empresa_id = new.empresa_id) then
    raise exception 'El local no pertenece a la empresa';
  end if;
  if tg_table_name = 'zonas_trabajo' then
    if new.piso_id is not null and not exists (select 1 from pisos p where p.id = new.piso_id and p.local_id = new.local_id) then
      raise exception 'El piso no pertenece al local';
    end if;
  end if;
  if tg_table_name in ('zonas_trabajo','series_comprobante','usuario_asignaciones') then
    if new.caja_id is not null and not exists (select 1 from cajas c where c.id = new.caja_id and c.local_id = new.local_id) then
      raise exception 'La caja no pertenece al local';
    end if;
  end if;
  if tg_table_name = 'usuario_asignaciones' then
    if new.zona_id is not null and not exists (select 1 from zonas_trabajo z where z.id = new.zona_id and z.local_id = new.local_id) then
      raise exception 'La zona no pertenece al local';
    end if;
  end if;
  return new;
end $$;

create trigger pisos_coherencia before insert or update on pisos for each row execute function validar_estructura_local();
create trigger cajas_coherencia before insert or update on cajas for each row execute function validar_estructura_local();
create trigger zonas_coherencia before insert or update on zonas_trabajo for each row execute function validar_estructura_local();
create trigger series_coherencia before insert or update on series_comprobante for each row execute function validar_estructura_local();
create trigger asignaciones_coherencia before insert or update on usuario_asignaciones for each row execute function validar_estructura_local();

-- 7. ¿Puede ver esta caja? Quien tiene asignaciones solo ve sus cajas; quien administra ve todas.
create or replace function puede_ver_caja(p_caja uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from cajas c
    where c.id = p_caja
      and es_miembro_local(c.local_id)
      and (
        tiene_permiso(c.empresa_id, 'configuracion.editar', c.local_id)
        or not exists (select 1 from usuario_asignaciones a where a.usuario_id = auth.uid() and a.local_id = c.local_id and a.caja_id is not null)
        or exists (select 1 from usuario_asignaciones a where a.usuario_id = auth.uid() and a.caja_id = c.id)
      )
  );
$$;

-- 8. Siguiente numero de una serie: atomico, exige permiso de emitir y pertenecer al local
create or replace function siguiente_correlativo(p_serie uuid)
returns bigint language plpgsql security definer set search_path to 'public' as $$
declare
  s series_comprobante%rowtype;
  v bigint;
begin
  select * into s from series_comprobante where id = p_serie and activo for update;
  if not found then raise exception 'Serie no encontrada o inactiva'; end if;
  if not (es_miembro_local(s.local_id) and tiene_permiso(s.empresa_id, 'comprobantes.emitir', s.local_id)) then
    raise exception 'Sin permiso para emitir con esta serie';
  end if;
  if s.caja_id is not null and not puede_ver_caja(s.caja_id) then
    raise exception 'Esta serie pertenece a otra caja';
  end if;
  update series_comprobante set ultimo_correlativo = ultimo_correlativo + 1 where id = s.id returning ultimo_correlativo into v;
  return v;
end $$;

revoke all on function puede_ver_caja(uuid), siguiente_correlativo(uuid) from public, anon;
grant execute on function puede_ver_caja(uuid), siguiente_correlativo(uuid) to authenticated;

-- 9. Permisos nuevos para series y estructura
insert into permisos (clave, modulo, descripcion) values
  ('series.gestionar','comprobantes','Crear y editar series de comprobantes'),
  ('estructura.gestionar','configuracion','Crear y editar pisos, zonas y cajas')
on conflict (clave) do nothing;

insert into rol_permisos (rol_id, permiso)
select r.id, p from roles r cross join unnest(array['series.gestionar','estructura.gestionar']) p
where r.nombre = 'Administrador' and r.es_base
on conflict do nothing;

-- 10. RLS
alter table pisos enable row level security;
alter table cajas enable row level security;
alter table zonas_trabajo enable row level security;
alter table series_comprobante enable row level security;
alter table usuario_asignaciones enable row level security;

create policy pisos_lectura on pisos for select to authenticated using (es_miembro_local(local_id));
create policy pisos_gestion on pisos for all to authenticated
  using (tiene_permiso(empresa_id, 'estructura.gestionar', local_id))
  with check (tiene_permiso(empresa_id, 'estructura.gestionar', local_id));

create policy zonas_lectura on zonas_trabajo for select to authenticated using (es_miembro_local(local_id));
create policy zonas_gestion on zonas_trabajo for all to authenticated
  using (tiene_permiso(empresa_id, 'estructura.gestionar', local_id))
  with check (tiene_permiso(empresa_id, 'estructura.gestionar', local_id));

create policy cajas_lectura on cajas for select to authenticated using (puede_ver_caja(id));
create policy cajas_gestion on cajas for all to authenticated
  using (tiene_permiso(empresa_id, 'estructura.gestionar', local_id))
  with check (tiene_permiso(empresa_id, 'estructura.gestionar', local_id));

create policy series_lectura on series_comprobante for select to authenticated
  using (es_miembro_local(local_id) and (caja_id is null or puede_ver_caja(caja_id)));
create policy series_gestion on series_comprobante for all to authenticated
  using (tiene_permiso(empresa_id, 'series.gestionar', local_id))
  with check (tiene_permiso(empresa_id, 'series.gestionar', local_id));

create policy asignaciones_lectura on usuario_asignaciones for select to authenticated
  using (usuario_id = auth.uid() or tiene_permiso(empresa_id, 'equipo.gestionar', local_id));
create policy asignaciones_gestion on usuario_asignaciones for all to authenticated
  using (tiene_permiso(empresa_id, 'equipo.gestionar', local_id))
  with check (tiene_permiso(empresa_id, 'equipo.gestionar', local_id));

-- El correlativo solo cambia por siguiente_correlativo; la app no puede escribirlo directo
grant select on pisos, zonas_trabajo, cajas, series_comprobante, usuario_asignaciones to authenticated;
grant insert, update, delete on pisos, zonas_trabajo, cajas, usuario_asignaciones to authenticated;
revoke update on series_comprobante from authenticated; -- Supabase da todo por defecto: el correlativo no se edita directo
grant insert, delete on series_comprobante to authenticated;
grant update (tipo, serie, caja_id, activo) on series_comprobante to authenticated;

commit;
