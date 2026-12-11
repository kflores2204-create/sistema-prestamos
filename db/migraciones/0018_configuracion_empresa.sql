-- Migracion 0018: Configuraciones de la empresa (como IDPOS > Configuraciones)
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0003, 0007 y 0010.
--  General:  datos de la empresa (RUC, razon social), credenciales (Nubefact / API SUNAT, solo enmascaradas),
--            sucursales (direccion, distrito, telefono, correo), turnos del local (horarios del local),
--            unidades de medida (catalogo SUNAT + activas por empresa), declaracion (dias para anular), reportes.
--  Contable: impuestos (IGV 18 / 10.5, RC 5-8-10-13, ISC personalizado, ICBPER S/ 0.50) y monedas; catalogos.
-- Reversion: drop table local_turnos_historial, local_turnos, empresa_credenciales, empresa_config, empresa_unidades,
--            unidades_medida, catalogos, empresa_monedas, impuestos cascade; drop function preparar_configuracion(uuid),
--            credenciales_resumen(uuid), guardar_credencial(uuid,text,text,text), marcar_impuesto_predeterminado(uuid,boolean),
--            programar_turno(uuid,timestamptz,timestamptz), editar_fin_turno(uuid,timestamptz), cerrar_local(uuid), local_abierto(uuid);
--            alter table locales drop column distrito, telefono, correo;

-- ---------- Contable: impuestos ----------
create table if not exists impuestos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  tipo text not null check (tipo in ('igv','rc','isc','icbper','otro')),
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 40),
  descripcion text check (length(descripcion) <= 120),
  porcentaje numeric(6,3) check (porcentaje >= 0 and porcentaje <= 100),
  monto numeric(10,2) check (monto >= 0),
  predeterminado boolean not null default false,
  activo boolean not null default true,
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  unique (empresa_id, nombre),
  check ((porcentaje is not null) <> (monto is not null))
);
create unique index if not exists impuesto_predeterminado_por_tipo on impuestos (empresa_id, tipo) where predeterminado;

create table if not exists empresa_monedas (
  empresa_id uuid not null references empresas(id) on delete cascade,
  moneda text not null check (moneda in ('PEN','USD')),
  principal boolean not null default false,
  activa boolean not null default true,
  compra numeric(10,4) check (compra > 0),
  venta numeric(10,4) check (venta > 0),
  actualizado_en timestamptz not null default now(),
  primary key (empresa_id, moneda)
);

-- ---------- Contable: catalogos ----------
create table if not exists catalogos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 40),
  activo boolean not null default true,
  impuestos uuid[] not null default '{}',
  canales text[] not null default '{punto_venta}',
  tipos_orden text[] not null default '{}',
  creado_en timestamptz not null default now(),
  unique (empresa_id, nombre),
  check (canales <@ array['punto_venta','ecommerce','agregadores','auto_atendido']::text[]),
  check (tipos_orden <@ array['backoffice','delivery_express','en_habitacion','envio','recojo','en_mesa']::text[])
);

-- ---------- General: unidades de medida (codigos de la tabla 6 de SUNAT) ----------
create table if not exists unidades_medida (
  codigo text primary key,
  nombre text not null,
  simbolo text not null,
  grupo text not null check (grupo in ('conteo','peso','volumen','longitud','empaque')),
  orden int not null default 0
);
insert into unidades_medida (codigo, nombre, simbolo, grupo, orden) values
  ('NIU','Unidad','U','conteo',1), ('DZN','Docena','DOC','conteo',2), ('PR','Par','PAR','conteo',3), ('CEN','Ciento','CTO','conteo',4), ('C62','Pieza','PZA','conteo',5),
  ('GRM','Gramo','g.','peso',1), ('KGM','Kilogramo','Kg.','peso',2),
  ('LTR','Litro','L.','volumen',1), ('MLT','Mililitro','mL.','volumen',2), ('CLT','Centilitro','cL.','volumen',3), ('ONZ','Onzas','Oz.','volumen',4), ('GLL','Galón','GL','volumen',5), ('BLL','Barril','BRL','volumen',6),
  ('MTR','Metro','m.','longitud',1), ('CMT','Centímetro','cm.','longitud',2), ('ST','Pliego','pl.','longitud',3),
  ('BX','Caja','CAJ','empaque',1), ('BG','Bolsa','BOLS','empaque',2), ('BO','Botella','BOT','empaque',3), ('CA','Lata','LAT','empaque',4), ('BJ','Balde','BALD','empaque',5),
  ('PK','Paquete','PQT','empaque',6), ('CT','Cartón','CTON','empaque',7), ('DR','Tambor','TAMB','empaque',8), ('CY','Cilindro','CIL','empaque',9)
on conflict (codigo) do nothing;

create table if not exists empresa_unidades (
  empresa_id uuid not null references empresas(id) on delete cascade,
  codigo text not null references unidades_medida(codigo),
  activa boolean not null default false,
  orden int,
  primary key (empresa_id, codigo)
);

-- ---------- General: datos, declaracion y reportes ----------
create table if not exists empresa_config (
  empresa_id uuid primary key references empresas(id) on delete cascade,
  ruc text check (ruc ~ '^(10|15|17|20)[0-9]{9}$'),
  razon_social text check (length(razon_social) <= 200),
  dias_anular_comprobante int not null default 7 check (dias_anular_comprobante between 1 and 365),
  reporte_nro_operacion_sig text check (length(reporte_nro_operacion_sig) <= 40),
  reporte_kpi_depositos boolean not null default false,
  actualizado_en timestamptz not null default now()
);

-- Credenciales: nadie las lee desde el navegador; solo se guardan y se muestran enmascaradas
create table if not exists empresa_credenciales (
  empresa_id uuid not null references empresas(id) on delete cascade,
  proveedor text not null check (proveedor in ('nubefact','sunat_api')),
  dato1 text not null,
  dato2 text not null,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id),
  primary key (empresa_id, proveedor)
);

-- ---------- Sucursales ----------
alter table locales add column if not exists distrito text check (length(distrito) <= 80);
alter table locales add column if not exists telefono text check (length(telefono) <= 20);
alter table locales add column if not exists correo text check (length(correo) <= 120);

-- ---------- Horarios del local (turnos) ----------
create table if not exists local_turnos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id) on delete cascade,
  numero int not null,
  inicio timestamptz not null,
  fin timestamptz not null,
  cerrado_en timestamptz,
  origen text not null default 'manual' check (origen in ('manual','sistema')),
  creado_por uuid references auth.users(id),
  creado_en timestamptz not null default now(),
  unique (local_id, numero),
  check (fin > inicio),
  constraint turnos_sin_cruce exclude using gist (local_id with =, tstzrange(inicio, coalesce(cerrado_en, fin)) with &&)
);
create table if not exists local_turnos_historial (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id) on delete cascade,
  turno_id uuid references local_turnos(id) on delete cascade,
  accion text not null check (accion in ('programado','fin_editado','local_cerrado')),
  detalle jsonb not null default '{}',
  usuario_id uuid references auth.users(id),
  creado_en timestamptz not null default now()
);

-- ---------- Funciones ----------
-- Valores iniciales de una empresa (idempotente)
create or replace function preparar_configuracion(p_empresa uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  insert into impuestos (empresa_id, tipo, nombre, descripcion, porcentaje, monto, predeterminado, activo, orden) values
    (p_empresa, 'igv', 'IGV 18', 'Impuesto general a las ventas', 18, null, true, true, 1),
    (p_empresa, 'igv', 'IGV 10.5', 'Tasa reducida para restaurantes y hoteles MYPE', 10.5, null, false, false, 2),
    (p_empresa, 'rc', 'RC 5', 'Recargo al consumo (5%)', 5, null, false, false, 3),
    (p_empresa, 'rc', 'RC 8', 'Recargo al consumo (8%)', 8, null, false, false, 4),
    (p_empresa, 'rc', 'RC 10', 'Recargo al consumo (10%)', 10, null, false, false, 5),
    (p_empresa, 'rc', 'RC 13', 'Recargo al consumo (13%)', 13, null, false, false, 6),
    (p_empresa, 'icbper', 'ICBPER', 'Impuesto al consumo de bolsas de plástico (por bolsa)', null, 0.50, false, true, 7)
  on conflict (empresa_id, nombre) do nothing;
  insert into empresa_monedas (empresa_id, moneda, principal, activa) values (p_empresa, 'PEN', true, true), (p_empresa, 'USD', false, false)
  on conflict do nothing;
  insert into catalogos (empresa_id, nombre, canales, tipos_orden) values (p_empresa, 'PRINCIPAL', '{punto_venta}', '{}')
  on conflict do nothing;
  insert into empresa_unidades (empresa_id, codigo, activa, orden)
  select p_empresa, u.codigo, u.codigo in ('NIU','GRM','KGM','LTR','MLT','CLT','ONZ','MTR','CMT','ST'), u.orden from unidades_medida u
  on conflict do nothing;
  insert into empresa_config (empresa_id) values (p_empresa) on conflict do nothing;
end $$;

create or replace function _empresa_nueva_config() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin perform preparar_configuracion(new.id); return new; end $$;
create or replace trigger t_preparar_configuracion after insert on empresas for each row execute function _empresa_nueva_config();
select preparar_configuracion(id) from empresas;

create or replace function marcar_impuesto_predeterminado(p_impuesto uuid, p_valor boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i impuestos%rowtype;
begin
  select * into i from impuestos where id = p_impuesto for update;
  if not found or not tiene_permiso(i.empresa_id, 'configuracion.editar') then raise exception 'Impuesto no encontrado'; end if;
  if p_valor then
    if not i.activo then raise exception 'Activa el impuesto antes de hacerlo predeterminado'; end if;
    update impuestos set predeterminado = false where empresa_id = i.empresa_id and tipo = i.tipo and id <> i.id and predeterminado;
  end if;
  update impuestos set predeterminado = p_valor where id = i.id;
end $$;

-- Si un impuesto se desactiva deja de ser predeterminado
create or replace function _impuesto_inactivo() returns trigger language plpgsql set search_path to 'public' as $$
begin if not new.activo then new.predeterminado := false; end if; return new; end $$;
create or replace trigger t_impuesto_inactivo before insert or update on impuestos for each row execute function _impuesto_inactivo();

create or replace function _enmascarar(t text, visibles int) returns text language sql immutable as $$
  select case when t is null then null when length(t) <= visibles then repeat('•', length(t)) else repeat('•', least(16, length(t) - visibles)) || right(t, visibles) end
$$;

create or replace function credenciales_resumen(p_empresa uuid)
returns table (proveedor text, dato1 text, dato2 text, actualizado_en timestamptz)
language plpgsql security definer set search_path to 'public' as $$
begin
  if not tiene_permiso(p_empresa, 'configuracion.editar') then raise exception 'Sin permiso'; end if;
  return query select c.proveedor, _enmascarar(c.dato1, 8), _enmascarar(c.dato2, 4), c.actualizado_en from empresa_credenciales c where c.empresa_id = p_empresa;
end $$;

create or replace function guardar_credencial(p_empresa uuid, p_proveedor text, p_dato1 text, p_dato2 text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not tiene_permiso(p_empresa, 'configuracion.editar') then raise exception 'Sin permiso'; end if;
  if p_proveedor not in ('nubefact','sunat_api') then raise exception 'Proveedor invalido'; end if;
  if coalesce(btrim(p_dato1), '') = '' or coalesce(btrim(p_dato2), '') = '' then raise exception 'Completa los dos datos'; end if;
  if length(p_dato1) > 300 or length(p_dato2) > 300 then raise exception 'Dato demasiado largo'; end if;
  if p_proveedor = 'nubefact' and btrim(p_dato1) !~ '^https://' then raise exception 'La ruta de Nubefact debe empezar con https://'; end if;
  insert into empresa_credenciales (empresa_id, proveedor, dato1, dato2, actualizado_por)
  values (p_empresa, p_proveedor, btrim(p_dato1), btrim(p_dato2), auth.uid())
  on conflict (empresa_id, proveedor) do update set dato1 = excluded.dato1, dato2 = excluded.dato2, actualizado_en = now(), actualizado_por = auth.uid();
end $$;

-- Turnos del local
create or replace function local_abierto(p_local uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from local_turnos where local_id = p_local and cerrado_en is null and now() >= inicio and now() < fin)
$$;

create or replace function programar_turno(p_local uuid, p_inicio timestamptz, p_fin timestamptz)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare l locales%rowtype; v_id uuid; v_num int;
begin
  select * into l from locales where id = p_local;
  if not found or not tiene_permiso(l.empresa_id, 'configuracion.editar', l.id) then raise exception 'Sin permiso para programar turnos en este local'; end if;
  if p_inicio is null or p_fin is null or p_fin <= p_inicio then raise exception 'El fin debe ser posterior al inicio'; end if;
  if p_fin < now() then raise exception 'No puedes programar un turno que ya terminó'; end if;
  if p_fin - p_inicio > interval '31 days' then raise exception 'Un turno no puede durar más de 31 días'; end if;
  perform pg_advisory_xact_lock(hashtext(p_local::text));
  select coalesce(max(numero), 0) + 1 into v_num from local_turnos where local_id = p_local;
  begin
    insert into local_turnos (empresa_id, local_id, numero, inicio, fin, creado_por) values (l.empresa_id, l.id, v_num, p_inicio, p_fin, auth.uid())
    returning id into v_id;
  exception when exclusion_violation then raise exception 'Ese horario se cruza con otro turno del local';
  end;
  insert into local_turnos_historial (empresa_id, local_id, turno_id, accion, detalle, usuario_id)
  values (l.empresa_id, l.id, v_id, 'programado', jsonb_build_object('inicio', p_inicio, 'fin', p_fin), auth.uid());
  return v_id;
end $$;

create or replace function editar_fin_turno(p_turno uuid, p_fin timestamptz)
returns void language plpgsql security definer set search_path to 'public' as $$
declare t local_turnos%rowtype;
begin
  select * into t from local_turnos where id = p_turno for update;
  if not found or not tiene_permiso(t.empresa_id, 'configuracion.editar', t.local_id) then raise exception 'Turno no encontrado'; end if;
  if t.cerrado_en is not null or t.fin <= now() then raise exception 'Los turnos cerrados solo los corrige soporte'; end if;
  if p_fin is null or p_fin <= t.inicio or p_fin <= now() then raise exception 'El nuevo fin debe ser posterior al inicio y a la hora actual'; end if;
  if p_fin - t.inicio > interval '31 days' then raise exception 'Un turno no puede durar más de 31 días'; end if;
  begin
    update local_turnos set fin = p_fin where id = t.id;
  exception when exclusion_violation then raise exception 'Ese horario se cruza con otro turno del local';
  end;
  insert into local_turnos_historial (empresa_id, local_id, turno_id, accion, detalle, usuario_id)
  values (t.empresa_id, t.local_id, t.id, 'fin_editado', jsonb_build_object('antes', t.fin, 'despues', p_fin), auth.uid());
end $$;

create or replace function cerrar_local(p_local uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare t local_turnos%rowtype;
begin
  select * into t from local_turnos where local_id = p_local and cerrado_en is null and now() >= inicio and now() < fin for update;
  if not found then raise exception 'El local no tiene un turno en curso'; end if;
  if not tiene_permiso(t.empresa_id, 'configuracion.editar', t.local_id) then raise exception 'Sin permiso para cerrar el local'; end if;
  update local_turnos set cerrado_en = now() where id = t.id;
  insert into local_turnos_historial (empresa_id, local_id, turno_id, accion, detalle, usuario_id)
  values (t.empresa_id, t.local_id, t.id, 'local_cerrado', jsonb_build_object('fin_programado', t.fin), auth.uid());
end $$;

-- ---------- Permisos y RLS ----------
revoke all on function _empresa_nueva_config(), _impuesto_inactivo(), _enmascarar(text,int) from public, anon, authenticated;
revoke all on function preparar_configuracion(uuid) from public, anon, authenticated;
revoke all on function marcar_impuesto_predeterminado(uuid,boolean), credenciales_resumen(uuid), guardar_credencial(uuid,text,text,text),
  local_abierto(uuid), programar_turno(uuid,timestamptz,timestamptz), editar_fin_turno(uuid,timestamptz), cerrar_local(uuid) from public, anon;
grant execute on function marcar_impuesto_predeterminado(uuid,boolean), credenciales_resumen(uuid), guardar_credencial(uuid,text,text,text),
  local_abierto(uuid), programar_turno(uuid,timestamptz,timestamptz), editar_fin_turno(uuid,timestamptz), cerrar_local(uuid) to authenticated;

alter table impuestos enable row level security;
alter table empresa_monedas enable row level security;
alter table catalogos enable row level security;
alter table unidades_medida enable row level security;
alter table empresa_unidades enable row level security;
alter table empresa_config enable row level security;
alter table empresa_credenciales enable row level security;
alter table local_turnos enable row level security;
alter table local_turnos_historial enable row level security;

create policy imp_lectura on impuestos for select to authenticated using (es_miembro_empresa(empresa_id));
create policy imp_gestion on impuestos for all to authenticated using (tiene_permiso(empresa_id, 'configuracion.editar')) with check (tiene_permiso(empresa_id, 'configuracion.editar'));
create policy mon_lectura on empresa_monedas for select to authenticated using (es_miembro_empresa(empresa_id));
create policy mon_gestion on empresa_monedas for update to authenticated using (tiene_permiso(empresa_id, 'configuracion.editar')) with check (tiene_permiso(empresa_id, 'configuracion.editar'));
create policy cat_lectura on catalogos for select to authenticated using (es_miembro_empresa(empresa_id));
create policy cat_gestion on catalogos for all to authenticated using (tiene_permiso(empresa_id, 'configuracion.editar')) with check (tiene_permiso(empresa_id, 'configuracion.editar'));
create policy um_lectura on unidades_medida for select to authenticated using (true);
create policy eu_lectura on empresa_unidades for select to authenticated using (es_miembro_empresa(empresa_id));
create policy eu_gestion on empresa_unidades for update to authenticated using (tiene_permiso(empresa_id, 'configuracion.editar')) with check (tiene_permiso(empresa_id, 'configuracion.editar'));
create policy ec_lectura on empresa_config for select to authenticated using (es_miembro_empresa(empresa_id));
create policy ec_gestion on empresa_config for update to authenticated using (tiene_permiso(empresa_id, 'configuracion.editar')) with check (tiene_permiso(empresa_id, 'configuracion.editar'));
create policy turnos_lectura on local_turnos for select to authenticated using (es_miembro_local(local_id));
create policy turnos_hist_lectura on local_turnos_historial for select to authenticated using (es_miembro_local(local_id));

revoke all on impuestos, empresa_monedas, catalogos, unidades_medida, empresa_unidades, empresa_config, empresa_credenciales, local_turnos, local_turnos_historial from anon, authenticated;
grant select, insert, update, delete on impuestos, catalogos to authenticated;
grant select on empresa_monedas, unidades_medida, empresa_unidades, empresa_config, local_turnos, local_turnos_historial to authenticated;
grant update (principal, activa, compra, venta, actualizado_en) on empresa_monedas to authenticated;
grant update (activa, orden) on empresa_unidades to authenticated;
grant update (ruc, razon_social, dias_anular_comprobante, reporte_nro_operacion_sig, reporte_kpi_depositos, actualizado_en) on empresa_config to authenticated;
-- empresa_credenciales: sin permisos directos (solo guardar_credencial y credenciales_resumen)
