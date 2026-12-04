-- Migracion 0003: tenencia en tres niveles (organizacion > empresa > local) y permisos por rol.
-- Estado: SOLO DEMO (tgrhvulycllolrvenowu). NO aplicar en produccion sin aprobacion de Kevin
-- y sin antes cerrar la Fase B (politicas por membresia) en produccion.
-- Verificada en demo con JWT simulados (cajero de un local, admin de otra empresa, anonimo): sin fugas entre
-- empresas, sin auto-ascenso, sin acceso por organizacion creado desde la app, anon sin acceso a las funciones.
-- Limite conocido: un miembro de local ya cuenta como miembro de la empresa para las tablas de prestamos
-- (es_miembro_empresa); las tablas del POS deben usar es_miembro_local / tiene_permiso con local.
-- Es aditiva y compatible: usuarios_empresas y es_miembro_empresa siguen funcionando igual
-- para quien ya tiene membresia; los admin de usuarios_empresas se tratan como administrador total.
-- Reversion: drop table membresias, rol_permisos, roles, permisos, locales cascade;
--            alter table empresas drop column organizacion_id; drop table organizaciones;
--            drop function tiene_permiso, es_miembro_local; y restaurar es_miembro_empresa (version 0001).

begin;

-- 1. Organizaciones (grupo o marca dueña de varias empresas)
create table if not exists organizaciones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  slug text not null unique,
  creado_en timestamptz not null default now()
);

alter table empresas add column if not exists organizacion_id uuid references organizaciones(id);

insert into organizaciones (nombre, slug)
select e.nombre, 'org-' || e.slug from empresas e
where e.organizacion_id is null
on conflict (slug) do nothing;

update empresas e set organizacion_id = o.id
from organizaciones o
where e.organizacion_id is null and o.slug = 'org-' || e.slug;

alter table empresas alter column organizacion_id set not null;

-- 2. Locales (punto fisico u operativo: sede, discoteca, hotel...)
create table if not exists locales (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  nombre text not null,
  codigo text not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (empresa_id, codigo)
);

insert into locales (empresa_id, nombre, codigo)
select e.id, 'Principal', 'PRINCIPAL' from empresas e
where not exists (select 1 from locales l where l.empresa_id = e.id);

-- 3. Catalogo de permisos (modulo.accion), global y de solo lectura para la app
create table if not exists permisos (
  clave text primary key check (clave ~ '^[a-z_]+\.[a-z_]+$'),
  modulo text not null,
  descripcion text not null
);

insert into permisos (clave, modulo, descripcion) values
  ('ventas.ver','ventas','Ver ordenes'),
  ('ventas.crear','ventas','Crear ordenes'),
  ('ventas.cobrar','ventas','Cobrar ordenes'),
  ('ventas.anular','ventas','Anular ordenes y ventas'),
  ('ventas.descuento','ventas','Aplicar descuentos'),
  ('catalogo.ver','catalogo','Ver productos y categorias'),
  ('catalogo.editar','catalogo','Crear y editar productos, categorias y recetas'),
  ('caja.ver','caja','Ver cajas y movimientos'),
  ('caja.operar','caja','Abrir turno y registrar movimientos'),
  ('caja.cerrar','caja','Cerrar y cuadrar caja'),
  ('inventario.ver','inventario','Ver stock y kardex'),
  ('inventario.mover','inventario','Registrar entradas, salidas y transferencias'),
  ('inventario.ajustar','inventario','Ajustar stock'),
  ('compras.ver','compras','Ver compras y proveedores'),
  ('compras.registrar','compras','Registrar compras y proveedores'),
  ('comprobantes.ver','comprobantes','Ver comprobantes'),
  ('comprobantes.emitir','comprobantes','Emitir comprobantes'),
  ('clientes.ver','clientes','Ver clientes'),
  ('clientes.editar','clientes','Crear y editar clientes'),
  ('prestamos.ver','prestamos','Ver prestamos y cobranza'),
  ('prestamos.operar','prestamos','Crear prestamos y registrar pagos'),
  ('reportes.ver','reportes','Ver reportes y dashboards'),
  ('impresion.usar','impresion','Imprimir y reimprimir'),
  ('equipo.gestionar','equipo','Gestionar usuarios, roles y permisos'),
  ('configuracion.editar','configuracion','Editar configuracion de empresa y locales')
on conflict (clave) do nothing;

-- 4. Roles por empresa y sus permisos
create table if not exists roles (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  nombre text not null,
  es_base boolean not null default false,
  creado_en timestamptz not null default now(),
  unique (empresa_id, nombre)
);

create table if not exists rol_permisos (
  rol_id uuid not null references roles(id) on delete cascade,
  permiso text not null references permisos(clave),
  primary key (rol_id, permiso)
);

-- 5. Membresias con alcance: exactamente uno entre organizacion, empresa o local
create table if not exists membresias (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id),
  organizacion_id uuid references organizaciones(id),
  empresa_id uuid references empresas(id),
  local_id uuid references locales(id),
  rol_id uuid not null references roles(id),
  creado_en timestamptz not null default now(),
  constraint membresias_un_alcance check (
    (organizacion_id is not null)::int + (empresa_id is not null)::int + (local_id is not null)::int = 1
  )
);
create unique index if not exists membresias_unica_org on membresias (usuario_id, organizacion_id) where organizacion_id is not null;
create unique index if not exists membresias_unica_emp on membresias (usuario_id, empresa_id) where empresa_id is not null;
create unique index if not exists membresias_unica_loc on membresias (usuario_id, local_id) where local_id is not null;

-- 6. Roles base por empresa (se crean con una funcion para reutilizarla al dar de alta empresas)
create or replace function crear_roles_base(p_empresa uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
  v_rol uuid;
begin
  for r in
    select * from (values
      ('Administrador', (select array_agg(clave) from permisos)),
      ('Supervisor', array['ventas.ver','ventas.crear','ventas.cobrar','ventas.anular','ventas.descuento','catalogo.ver','caja.ver','caja.operar','caja.cerrar','inventario.ver','clientes.ver','clientes.editar','reportes.ver','impresion.usar','comprobantes.ver']),
      ('Cajero', array['ventas.ver','ventas.crear','ventas.cobrar','catalogo.ver','caja.ver','caja.operar','clientes.ver','clientes.editar','impresion.usar','comprobantes.ver']),
      ('Mesero', array['ventas.ver','ventas.crear','catalogo.ver','clientes.ver','impresion.usar']),
      ('Cocina', array['ventas.ver','catalogo.ver','impresion.usar']),
      ('Almacenero', array['catalogo.ver','inventario.ver','inventario.mover','compras.ver','compras.registrar']),
      ('Contador', array['ventas.ver','caja.ver','compras.ver','comprobantes.ver','comprobantes.emitir','reportes.ver','clientes.ver'])
    ) as t(nombre, permisos)
  loop
    insert into roles (empresa_id, nombre, es_base) values (p_empresa, r.nombre, true)
    on conflict (empresa_id, nombre) do nothing;
    select id into v_rol from roles where empresa_id = p_empresa and nombre = r.nombre;
    insert into rol_permisos (rol_id, permiso)
    select v_rol, unnest(r.permisos) on conflict do nothing;
  end loop;
end $$;

select crear_roles_base(id) from empresas;

-- 7. Funciones de acceso (security definer con search_path fijo, solo para usuarios con sesion)
-- 7a. Membresia a nivel empresa: la antigua (usuarios_empresas) o una nueva de empresa / organizacion duena
create or replace function es_miembro_empresa(p_empresa uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from usuarios_empresas ue where ue.usuario_id = auth.uid() and ue.empresa_id = p_empresa)
      or exists (
        select 1 from membresias m
        left join locales l on l.id = m.local_id
        left join empresas e on e.id = p_empresa
        where m.usuario_id = auth.uid()
          and (m.empresa_id = p_empresa or m.organizacion_id = e.organizacion_id or l.empresa_id = p_empresa)
      );
$$;

-- 7b. ¿Tiene este permiso? Un admin de usuarios_empresas equivale a Administrador. Con local, sirve membresia de local, empresa u organizacion.
create or replace function tiene_permiso(p_empresa uuid, p_permiso text, p_local uuid default null)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from usuarios_empresas ue where ue.usuario_id = auth.uid() and ue.empresa_id = p_empresa and ue.rol = 'admin')
      or exists (
        select 1 from membresias m
        join rol_permisos rp on rp.rol_id = m.rol_id and rp.permiso = p_permiso
        join empresas e on e.id = p_empresa
        where m.usuario_id = auth.uid()
          and (
            m.organizacion_id = e.organizacion_id
            or m.empresa_id = p_empresa
            or (m.local_id is not null and p_local is not null and m.local_id = p_local)
          )
      );
$$;

-- 7c. ¿Puede operar en este local?
create or replace function es_miembro_local(p_local uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from locales l
    where l.id = p_local
      and (
        exists (select 1 from usuarios_empresas ue where ue.usuario_id = auth.uid() and ue.empresa_id = l.empresa_id)
        or exists (
          select 1 from membresias m join empresas e on e.id = l.empresa_id
          where m.usuario_id = auth.uid()
            and (m.local_id = l.id or m.empresa_id = l.empresa_id or m.organizacion_id = e.organizacion_id)
        )
      )
  );
$$;

revoke all on function tiene_permiso(uuid, text, uuid), es_miembro_local(uuid), crear_roles_base(uuid) from public, anon;
grant execute on function tiene_permiso(uuid, text, uuid), es_miembro_local(uuid) to authenticated;

-- 8. RLS: lectura por pertenencia; escritura solo con permiso de gestion
alter table organizaciones enable row level security;
alter table locales enable row level security;
alter table permisos enable row level security;
alter table roles enable row level security;
alter table rol_permisos enable row level security;
alter table membresias enable row level security;

create policy org_lectura on organizaciones for select to authenticated
  using (exists (select 1 from empresas e where e.organizacion_id = organizaciones.id and es_miembro_empresa(e.id)));

create policy locales_lectura on locales for select to authenticated
  using (es_miembro_local(id) or tiene_permiso(empresa_id, 'configuracion.editar'));
create policy locales_alta on locales for insert to authenticated with check (tiene_permiso(empresa_id, 'configuracion.editar'));
create policy locales_edicion on locales for update to authenticated
  using (tiene_permiso(empresa_id, 'configuracion.editar')) with check (tiene_permiso(empresa_id, 'configuracion.editar'));

create policy permisos_lectura on permisos for select to authenticated using (true);

create policy roles_lectura on roles for select to authenticated using (es_miembro_empresa(empresa_id));
create policy roles_gestion on roles for all to authenticated
  using (tiene_permiso(empresa_id, 'equipo.gestionar') and not es_base)
  with check (tiene_permiso(empresa_id, 'equipo.gestionar') and not es_base);

create policy rol_permisos_lectura on rol_permisos for select to authenticated
  using (exists (select 1 from roles r where r.id = rol_permisos.rol_id and es_miembro_empresa(r.empresa_id)));
create policy rol_permisos_gestion on rol_permisos for all to authenticated
  using (exists (select 1 from roles r where r.id = rol_permisos.rol_id and not r.es_base and tiene_permiso(r.empresa_id, 'equipo.gestionar')))
  with check (exists (select 1 from roles r where r.id = rol_permisos.rol_id and not r.es_base and tiene_permiso(r.empresa_id, 'equipo.gestionar')));

create policy membresias_lectura on membresias for select to authenticated
  using (usuario_id = auth.uid() or exists (select 1 from roles r where r.id = membresias.rol_id and tiene_permiso(r.empresa_id, 'equipo.gestionar')));
create policy membresias_gestion on membresias for all to authenticated
  using (exists (select 1 from roles r where r.id = membresias.rol_id and tiene_permiso(r.empresa_id, 'equipo.gestionar')))
  with check (
    -- la app solo crea membresias de empresa o de local de la MISMA empresa del rol;
    -- las de organizacion (acceso a varias empresas) solo las crea el alta de organizacion (servidor)
    membresias.organizacion_id is null
    and exists (
      select 1 from roles r
      where r.id = membresias.rol_id and tiene_permiso(r.empresa_id, 'equipo.gestionar')
        and (membresias.empresa_id = r.empresa_id
             or exists (select 1 from locales l where l.id = membresias.local_id and l.empresa_id = r.empresa_id))
    )
  );

-- 9. Permisos de tabla para usuarios con sesion (RLS decide las filas)
grant select on organizaciones, permisos to authenticated;
grant select, insert, update on locales to authenticated;
grant select, insert, update, delete on roles, rol_permisos, membresias to authenticated;

commit;
