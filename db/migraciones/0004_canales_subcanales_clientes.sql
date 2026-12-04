-- Migracion 0004: canales y subcanales para segmentar clientes (base para promociones, descuentos y cupones por canal).
-- Estado: SOLO DEMO (tgrhvulycllolrvenowu). NO aplicar en produccion sin aprobacion de Kevin.
-- Aditiva: tabla nueva y columna opcional clientes.canal_id (los clientes existentes quedan sin canal).
-- Dos niveles: canal (padre_id nulo) y subcanal (padre_id = un canal de la misma empresa).
-- Reversion: alter table clientes drop column canal_id; drop table canales; drop function canales_validar(), clientes_validar_canal();

begin;

create table if not exists canales (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  padre_id uuid references canales(id) on delete restrict,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  orden integer not null default 1000,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- el nombre no se repite dentro del mismo nivel (mismo padre) de una empresa
create unique index if not exists canales_nombre_unico
  on canales (empresa_id, coalesce(padre_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(nombre)));
create index if not exists canales_empresa_idx on canales (empresa_id, padre_id);

-- un subcanal solo cuelga de un CANAL (no de otro subcanal) de su misma empresa
create or replace function canales_validar() returns trigger language plpgsql set search_path to 'public' as $$
declare p record;
begin
  if new.padre_id is not null then
    select empresa_id, padre_id into p from canales where id = new.padre_id;
    if p.empresa_id is distinct from new.empresa_id then
      raise exception 'El canal padre pertenece a otra empresa' using errcode = '23514';
    end if;
    if p.padre_id is not null then
      raise exception 'Un subcanal no puede tener subcanales' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists canales_validar_trg on canales;
create trigger canales_validar_trg before insert or update on canales for each row execute function canales_validar();

alter table clientes add column if not exists canal_id uuid references canales(id) on delete restrict;
create index if not exists clientes_canal_idx on clientes (canal_id) where canal_id is not null;

-- el canal de un cliente debe ser de la misma empresa
create or replace function clientes_validar_canal() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.canal_id is not null and not exists (
    select 1 from canales c where c.id = new.canal_id and c.empresa_id = new.empresa_id
  ) then
    raise exception 'El canal no pertenece a la empresa del cliente' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists clientes_validar_canal_trg on clientes;
create trigger clientes_validar_canal_trg before insert or update of canal_id on clientes for each row execute function clientes_validar_canal();

alter table canales enable row level security;
create policy canales_lectura on canales for select to authenticated using (es_miembro_empresa(empresa_id));
create policy canales_alta on canales for insert to authenticated with check (tiene_permiso(empresa_id, 'clientes.editar'));
create policy canales_edicion on canales for update to authenticated
  using (tiene_permiso(empresa_id, 'clientes.editar')) with check (tiene_permiso(empresa_id, 'clientes.editar'));
create policy canales_baja on canales for delete to authenticated using (tiene_permiso(empresa_id, 'clientes.editar'));

grant select, insert, update, delete on canales to authenticated;

commit;
