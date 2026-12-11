-- Migracion 0015: configuracion de la tienda por local (como IDPOS > Organizacion).
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0003, 0007 y 0010.
--  * Spots = zonas_trabajo: numero y mas canales de venta (punto_venta, ecommerce, agregadores, auto_atendido).
--  * Lugares de preparacion (cocina, barra...) con impresora y almacen, asociados a los spots.
--  * Canales de venta del local: matriz canal x tipo de orden con interruptor.
--  * Metodos de pago: catalogo general + activacion por local y canal (ecommerce, punto de venta, compras) con uno por defecto.
--  * Horarios de recojo y de delivery (distintos del horario del local).
--  * Ajustes generales de la tienda (interruptores) en un jsonb validado por la app.
--  * Por usuario y local: tipos de orden visibles y modulos habilitados.
-- Reversion: drop table usuario_local_config, local_ajustes, horarios_local, local_metodos_pago, metodos_pago,
--            local_canales, zona_lugares, lugares_preparacion cascade; alter table zonas_trabajo drop column numero;

begin;

-- 1. Spots
alter table zonas_trabajo add column if not exists numero int check (numero between 0 and 9999);
alter table zonas_trabajo drop constraint if exists zonas_canales_validos;
alter table zonas_trabajo add constraint zonas_canales_validos
  check (canales_venta <@ array['punto_venta','ecommerce','agregadores','auto_atendido']::text[]);

-- 2. Lugares de preparacion
create table if not exists lugares_preparacion (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id) on delete cascade,
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 60),
  impresora text check (length(impresora) <= 80),
  almacen text check (length(almacen) <= 80),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (local_id, nombre)
);
drop trigger if exists t_validar on lugares_preparacion;
create trigger t_validar before insert or update on lugares_preparacion for each row execute function _validar_local_empresa();

create table if not exists zona_lugares (
  zona_id uuid not null references zonas_trabajo(id) on delete cascade,
  lugar_id uuid not null references lugares_preparacion(id) on delete cascade,
  primary key (zona_id, lugar_id)
);
create or replace function _validar_zona_lugar() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from zonas_trabajo z join lugares_preparacion l on l.local_id = z.local_id where z.id = new.zona_id and l.id = new.lugar_id) then
    raise exception 'El lugar de preparacion no pertenece al local del spot';
  end if;
  return new;
end $$;
drop trigger if exists t_validar on zona_lugares;
create trigger t_validar before insert or update on zona_lugares for each row execute function _validar_zona_lugar();

-- 3. Canales de venta del local (canal x tipo de orden)
create table if not exists local_canales (
  local_id uuid not null references locales(id) on delete cascade,
  empresa_id uuid not null references empresas(id),
  canal text not null check (canal in ('punto_venta','ecommerce','agregadores','auto_atendido')),
  tipo_orden text not null check (tipo_orden in ('backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa')),
  activo boolean not null default false,
  primary key (local_id, canal, tipo_orden)
);
drop trigger if exists t_validar on local_canales;
create trigger t_validar before insert or update on local_canales for each row execute function _validar_local_empresa();

-- 4. Metodos de pago
create table if not exists metodos_pago (
  codigo text primary key check (codigo ~ '^[a-z0-9_]{2,40}$'),
  nombre text not null,
  tipo text not null check (tipo in ('efectivo','tarjeta','billetera','pasarela','transferencia','externo','interno','credito','deposito','terminal','aplicacion','modal')),
  canales text[] not null default '{punto_venta}' check (canales <@ array['ecommerce','punto_venta','compras']::text[]),
  orden int not null default 100
);
insert into metodos_pago (codigo, nombre, tipo, canales, orden) values
  ('efectivo','Efectivo','efectivo','{ecommerce,punto_venta,compras}',1),
  ('yape','Yape','billetera','{ecommerce,punto_venta}',2),
  ('plin','Plin','billetera','{punto_venta}',3),
  ('transferencia','Transferencia','transferencia','{ecommerce,punto_venta,compras}',4),
  ('transferencia_interbancaria','Transferencia interbancaria','transferencia','{punto_venta}',5),
  ('mercado_pago','Mercado Pago','pasarela','{ecommerce,punto_venta}',6),
  ('pay_me','Pay-me','modal','{ecommerce,punto_venta}',7),
  ('tarjeta_izipay','Tarjeta (Izipay)','tarjeta','{punto_venta}',10),
  ('tarjeta_niubiz','Tarjeta (Niubiz)','tarjeta','{punto_venta}',11),
  ('visa','Visa','tarjeta','{punto_venta}',12),
  ('mastercard','Mastercard','tarjeta','{punto_venta}',13),
  ('amex','Amex','tarjeta','{punto_venta}',14),
  ('diners','Diners Club','tarjeta','{punto_venta}',15),
  ('t_credito','T. Crédito','tarjeta','{punto_venta}',16),
  ('t_debito','T. Débito','tarjeta','{punto_venta}',17),
  ('culqi','Culqi','externo','{punto_venta}',20),
  ('openpay','Openpay','tarjeta','{punto_venta}',21),
  ('paypal','Paypal','externo','{punto_venta}',22),
  ('pago_efectivo','PagoEfectivo','externo','{punto_venta}',23),
  ('pago_link_izipay','Pago Link (Izipay)','externo','{punto_venta}',24),
  ('pago_link_niubiz','Pago Link (Niubiz)','externo','{punto_venta}',25),
  ('pago_link_culqi','Pago Link (Culqi)','externo','{punto_venta}',26),
  ('rappi','Rappi','externo','{punto_venta}',30),
  ('pedidos_ya','Pedidos Ya','externo','{punto_venta}',31),
  ('didi','DiDi','externo','{punto_venta}',32),
  ('justo','Justo','externo','{punto_venta}',33),
  ('bcp','BCP','externo','{punto_venta}',40),
  ('bbva','BBVA','externo','{punto_venta}',41),
  ('interbank','Interbank','externo','{punto_venta}',42),
  ('puntos_bbva','Puntos BBVA','externo','{punto_venta}',43),
  ('puntos_scotiabank','Puntos Scotiabank','externo','{punto_venta}',44),
  ('gift_card','Gift card','interno','{punto_venta}',50),
  ('corporativo','Corporativo','interno','{punto_venta}',51),
  ('consumo_anticipo','Consumo de anticipo','credito','{punto_venta}',52),
  ('deposito','Depósito','deposito','{punto_venta}',53),
  ('abono','Abono','externo','{punto_venta}',54),
  ('sueldo','Sueldo','interno','{punto_venta}',55),
  ('detraccion','Detracción','externo','{punto_venta,compras}',60),
  ('retencion','Retención','externo','{punto_venta,compras}',61)
on conflict (codigo) do update set nombre = excluded.nombre, tipo = excluded.tipo, canales = excluded.canales, orden = excluded.orden;

create table if not exists local_metodos_pago (
  local_id uuid not null references locales(id) on delete cascade,
  empresa_id uuid not null references empresas(id),
  canal text not null check (canal in ('ecommerce','punto_venta','compras')),
  metodo text not null references metodos_pago(codigo),
  activo boolean not null default true,
  por_defecto boolean not null default false,
  primary key (local_id, canal, metodo)
);
create unique index if not exists local_metodo_defecto on local_metodos_pago (local_id, canal) where por_defecto;
drop trigger if exists t_validar on local_metodos_pago;
create trigger t_validar before insert or update on local_metodos_pago for each row execute function _validar_local_empresa();

-- 5. Horarios de recojo y delivery
create table if not exists horarios_local (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id) on delete cascade,
  uso text not null check (uso in ('recojo','delivery')),
  dia_semana smallint not null check (dia_semana between 0 and 6),
  abre time not null,
  cierra time not null,
  check (abre < cierra)
);
create index if not exists horarios_local_idx on horarios_local (local_id, uso, dia_semana);
drop trigger if exists t_validar on horarios_local;
create trigger t_validar before insert or update on horarios_local for each row execute function _validar_local_empresa();

-- 6. Ajustes generales de la tienda
create table if not exists local_ajustes (
  local_id uuid primary key references locales(id) on delete cascade,
  empresa_id uuid not null references empresas(id),
  ajustes jsonb not null default '{}'::jsonb check (jsonb_typeof(ajustes) = 'object'),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id)
);
drop trigger if exists t_validar on local_ajustes;
create trigger t_validar before insert or update on local_ajustes for each row execute function _validar_local_empresa();

-- 7. Por usuario y local: tipos de orden visibles y modulos habilitados (vacio = todos)
create table if not exists usuario_local_config (
  usuario_id uuid not null references auth.users(id) on delete cascade,
  local_id uuid not null references locales(id) on delete cascade,
  empresa_id uuid not null references empresas(id),
  tipos_orden text[] not null default '{}' check (tipos_orden <@ array['backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa']::text[]),
  modulos text[] not null default '{}',
  actualizado_en timestamptz not null default now(),
  primary key (usuario_id, local_id)
);
drop trigger if exists t_validar on usuario_local_config;
create trigger t_validar before insert or update on usuario_local_config for each row execute function _validar_local_empresa();

-- RLS
alter table lugares_preparacion enable row level security;
alter table zona_lugares enable row level security;
alter table local_canales enable row level security;
alter table metodos_pago enable row level security;
alter table local_metodos_pago enable row level security;
alter table horarios_local enable row level security;
alter table local_ajustes enable row level security;
alter table usuario_local_config enable row level security;

create policy mp_lectura on metodos_pago for select to authenticated using (true);

create policy lp_lectura on lugares_preparacion for select to authenticated using (es_miembro_local(local_id));
create policy lp_gestion on lugares_preparacion for all to authenticated
  using (tiene_permiso(empresa_id, 'estructura.gestionar', local_id)) with check (tiene_permiso(empresa_id, 'estructura.gestionar', local_id));
create policy zl_lectura on zona_lugares for select to authenticated
  using (exists (select 1 from zonas_trabajo z where z.id = zona_id and es_miembro_local(z.local_id)));
create policy zl_gestion on zona_lugares for all to authenticated
  using (exists (select 1 from zonas_trabajo z where z.id = zona_id and tiene_permiso(z.empresa_id, 'estructura.gestionar', z.local_id)))
  with check (exists (select 1 from zonas_trabajo z where z.id = zona_id and tiene_permiso(z.empresa_id, 'estructura.gestionar', z.local_id)));

create policy lc_lectura on local_canales for select to authenticated using (es_miembro_local(local_id));
create policy lc_gestion on local_canales for all to authenticated
  using (tiene_permiso(empresa_id, 'configuracion.editar', local_id)) with check (tiene_permiso(empresa_id, 'configuracion.editar', local_id));
create policy lmp_lectura on local_metodos_pago for select to authenticated using (es_miembro_local(local_id));
create policy lmp_gestion on local_metodos_pago for all to authenticated
  using (tiene_permiso(empresa_id, 'configuracion.editar', local_id)) with check (tiene_permiso(empresa_id, 'configuracion.editar', local_id));
create policy hl_lectura on horarios_local for select to authenticated using (es_miembro_local(local_id));
create policy hl_gestion on horarios_local for all to authenticated
  using (tiene_permiso(empresa_id, 'configuracion.editar', local_id)) with check (tiene_permiso(empresa_id, 'configuracion.editar', local_id));
create policy la_lectura on local_ajustes for select to authenticated using (es_miembro_local(local_id));
create policy la_gestion on local_ajustes for all to authenticated
  using (tiene_permiso(empresa_id, 'configuracion.editar', local_id)) with check (tiene_permiso(empresa_id, 'configuracion.editar', local_id));
create policy ulc_lectura on usuario_local_config for select to authenticated
  using (usuario_id = auth.uid() or tiene_permiso(empresa_id, 'equipo.gestionar', local_id));
create policy ulc_gestion on usuario_local_config for all to authenticated
  using (tiene_permiso(empresa_id, 'equipo.gestionar', local_id)) with check (tiene_permiso(empresa_id, 'equipo.gestionar', local_id));

revoke all on lugares_preparacion, zona_lugares, local_canales, metodos_pago, local_metodos_pago, horarios_local, local_ajustes, usuario_local_config from anon;
revoke all on metodos_pago from authenticated;
grant select on metodos_pago to authenticated;
grant select, insert, update, delete on lugares_preparacion, zona_lugares, local_canales, local_metodos_pago, horarios_local, local_ajustes, usuario_local_config to authenticated;
revoke all on function _validar_zona_lugar() from public, anon, authenticated;

commit;
