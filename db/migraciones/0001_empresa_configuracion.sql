-- Migracion 0001: configuracion por empresa (cuota fija de intereses).
-- Estado: aplicada SOLO en el proyecto demo (tgrhvulycllolrvenowu).
-- Produccion NO tiene esta migracion todavia; se aplica con aprobacion explicita.
-- Reversion: drop table empresa_configuracion; y volver a la version anterior de v_saldo_cuentas
-- (la que usa cu.monto = 57 fijo).

begin;

create table if not exists empresa_configuracion (
  empresa_id uuid primary key references empresas(id) on delete cascade,
  cuota_fija_intereses numeric(12,2) not null default 57 check (cuota_fija_intereses > 0),
  updated_at timestamptz default now()
);

alter table empresa_configuracion enable row level security;

drop policy if exists empresa_config_miembro on empresa_configuracion;
create policy empresa_config_miembro on empresa_configuracion for all to authenticated
  using (es_miembro_empresa(empresa_id)) with check (es_miembro_empresa(empresa_id));

grant select, insert, update, delete on empresa_configuracion to authenticated, service_role;

insert into empresa_configuracion (empresa_id)
  select id from empresas
  on conflict do nothing;

-- v_saldo_cuentas: la cuota fija de intereses se lee de la configuracion de cada empresa.
-- (El cuerpo completo de la vista esta en la base demo; ver la version aplicada alli.)

commit;
