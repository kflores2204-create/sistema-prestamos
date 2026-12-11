-- Migracion 0010: modulo de RESERVAS (citas por servicio y profesional) + agenda publica por local.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin.
-- Depende de 0003, 0007, 0008 y 0009 (productos).
-- Primer cliente: NI Lashes Studio (reemplaza a futuro su proyecto Supabase propio).
--
-- Reglas de integridad:
--  * Un profesional nunca tiene dos citas vigentes que se crucen: lo garantiza la base (EXCLUDE con gist),
--    no solo la app. Aunque dos clientas reserven al mismo segundo, solo una gana.
--  * La duracion y el precio salen del catalogo en el servidor; la clienta no puede alterarlos.
--  * La web publica solo usa 3 funciones (reservas_publico, reservas_disponibilidad, reservar_cita);
--    nunca lee tablas. Solo funciona si el local activo la agenda publica (reservas_config.publico).
--  * Las citas no se escriben directo: agendar_cita, reprogramar_cita, cambiar_estado_cita.
--  * Anti-spam por local: max citas vigentes por WhatsApp, max intentos en 24 h y tope por hora.
--  * Horario de atencion por dia (admite turno partido) y bloqueos (feriados, vacaciones, refrigerio).
-- Reversion: drop table citas, bloqueos_agenda, profesional_servicios, profesionales, horarios_atencion, reservas_config cascade;
--            alter table productos drop column duracion_min, drop column reservable, drop column descripcion, drop column imagen_url;
--            drop function reservas_publico(text), reservas_disponibilidad(text,uuid,date,uuid),
--              reservar_cita(text,uuid,date,text,uuid,text,text,text,text), agendar_cita(uuid,uuid,uuid,timestamptz,jsonb,text),
--              reprogramar_cita(uuid,timestamptz,uuid), cambiar_estado_cita(uuid,text,text), marcar_recordatorio_cita(uuid),
--              _reservas_slots(uuid,int,date,uuid,uuid), _validar_local_empresa();

begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- 1. Servicios = productos con duracion
alter table productos add column if not exists duracion_min int check (duracion_min between 5 and 720);
alter table productos add column if not exists reservable boolean not null default false;
alter table productos add column if not exists descripcion text check (length(descripcion) <= 600);
alter table productos add column if not exists imagen_url text check (imagen_url ~ '^https://');
alter table productos drop constraint if exists productos_reservable_con_duracion;
alter table productos add constraint productos_reservable_con_duracion check (not reservable or duracion_min is not null);

-- 2. Configuracion de la agenda por local
create table if not exists reservas_config (
  local_id uuid primary key references locales(id) on delete cascade,
  empresa_id uuid not null references empresas(id),
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
  publico boolean not null default false,
  zona_horaria text not null default 'America/Lima',
  intervalo_min int not null default 30 check (intervalo_min in (10, 15, 20, 30, 45, 60)),
  anticipacion_min_min int not null default 60 check (anticipacion_min_min between 0 and 10080),
  anticipacion_max_dias int not null default 90 check (anticipacion_max_dias between 1 and 365),
  max_vigentes_por_telefono int not null default 2 check (max_vigentes_por_telefono between 1 and 20),
  whatsapp text check (whatsapp ~ '^[0-9]{9,15}$'),
  mensaje_confirmacion text check (length(mensaje_confirmacion) <= 400),
  actualizado_en timestamptz not null default now()
);

create table if not exists horarios_atencion (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id) on delete cascade,
  dia_semana smallint not null check (dia_semana between 0 and 6), -- 0 = domingo
  abre time not null,
  cierra time not null,
  check (abre < cierra)
);
create index if not exists horarios_local_dia_idx on horarios_atencion (local_id, dia_semana);

create table if not exists profesionales (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  usuario_id uuid references auth.users(id),
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 80),
  color text not null default '#C9A27E' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  orden int not null default 0,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Si un profesional no tiene filas aqui, atiende todos los servicios.
create table if not exists profesional_servicios (
  profesional_id uuid not null references profesionales(id) on delete cascade,
  producto_id uuid not null references productos(id) on delete cascade,
  primary key (profesional_id, producto_id)
);

create table if not exists bloqueos_agenda (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id) on delete cascade,
  profesional_id uuid references profesionales(id) on delete cascade, -- null = todo el local
  rango tstzrange not null check (not isempty(rango) and lower(rango) is not null and upper(rango) is not null),
  motivo text check (length(motivo) <= 120),
  creado_en timestamptz not null default now()
);
create index if not exists bloqueos_local_idx on bloqueos_agenda using gist (local_id, rango);

-- 3. Citas
create table if not exists citas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  profesional_id uuid not null references profesionales(id),
  producto_id uuid not null references productos(id),
  numero bigint not null,
  cliente_nombre text not null,
  cliente_telefono text not null check (cliente_telefono ~ '^[0-9]{9,15}$'),
  cliente_email text,
  inicio timestamptz not null,
  fin timestamptz not null,
  servicio text not null,
  precio numeric(12,2) not null check (precio >= 0),
  estado text not null default 'pendiente' check (estado in ('pendiente','confirmada','atendida','cancelada','no_asistio')),
  origen text not null check (origen in ('web','panel')),
  notas text check (length(notas) <= 500),
  motivo_cancelacion text,
  recordatorio_enviado_en timestamptz,
  orden_id uuid references ordenes_venta(id),
  creado_por uuid references auth.users(id),
  creado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id),
  actualizado_en timestamptz,
  check (fin > inicio),
  unique (empresa_id, numero),
  constraint citas_sin_cruce exclude using gist (profesional_id with =, tstzrange(inicio, fin, '[)') with &&)
    where (estado in ('pendiente','confirmada'))
);
create index if not exists citas_local_inicio_idx on citas (local_id, inicio);
create index if not exists citas_telefono_idx on citas (local_id, cliente_telefono, creado_en);

-- 4. Coherencia empresa/local en tablas de configuracion
create or replace function _validar_local_empresa()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from locales where id = new.local_id and empresa_id = new.empresa_id) then
    raise exception 'El local no pertenece a la empresa';
  end if;
  if tg_table_name = 'bloqueos_agenda' and (to_jsonb(new)->>'profesional_id') is not null
     and not exists (select 1 from profesionales where id = (to_jsonb(new)->>'profesional_id')::uuid and local_id = new.local_id) then
    raise exception 'El profesional no pertenece al local';
  end if;
  return new;
end $$;

drop trigger if exists t_validar on reservas_config;
drop trigger if exists t_validar on horarios_atencion;
drop trigger if exists t_validar on profesionales;
drop trigger if exists t_validar on bloqueos_agenda;
create trigger t_validar before insert or update on reservas_config for each row execute function _validar_local_empresa();
create trigger t_validar before insert or update on horarios_atencion for each row execute function _validar_local_empresa();
create trigger t_validar before insert or update on profesionales for each row execute function _validar_local_empresa();
create trigger t_validar before insert or update on bloqueos_agenda for each row execute function _validar_local_empresa();

create or replace function _validar_profesional_servicio()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from profesionales pf join productos p on p.empresa_id = pf.empresa_id
                 where pf.id = new.profesional_id and p.id = new.producto_id) then
    raise exception 'El servicio no pertenece a la empresa del profesional';
  end if;
  return new;
end $$;
drop trigger if exists t_validar on profesional_servicios;
create trigger t_validar before insert or update on profesional_servicios for each row execute function _validar_profesional_servicio();

-- 5. Motor de disponibilidad (interno). Una fila por (hora de inicio, profesional libre).
create or replace function _reservas_slots(p_local uuid, p_duracion int, p_fecha date, p_profesional uuid default null, p_producto uuid default null)
returns table (hora time, inicio timestamptz, profesional_id uuid)
language sql stable security definer set search_path to 'public' as $$
  with cfg as (select * from reservas_config where local_id = p_local),
  candidatos as (
    select (gs)::time as hora,
           ((p_fecha + gs::time)::timestamp at time zone cfg.zona_horaria) as inicio
    from cfg
    join horarios_atencion h on h.local_id = p_local and h.dia_semana = extract(dow from p_fecha)::int
    cross join lateral generate_series(
      (p_fecha + h.abre)::timestamp,
      (p_fecha + h.cierra)::timestamp - make_interval(mins => p_duracion),
      make_interval(mins => cfg.intervalo_min)) gs
  )
  select c.hora, c.inicio, pf.id
  from candidatos c
  cross join cfg
  join profesionales pf on pf.local_id = p_local and pf.activo
  where (p_profesional is null or pf.id = p_profesional)
    and (p_producto is null
         or not exists (select 1 from profesional_servicios ps where ps.profesional_id = pf.id)
         or exists (select 1 from profesional_servicios ps where ps.profesional_id = pf.id and ps.producto_id = p_producto))
    and c.inicio >= now() + make_interval(mins => cfg.anticipacion_min_min)
    and not exists (
      select 1 from citas ci
      where ci.profesional_id = pf.id and ci.estado in ('pendiente','confirmada')
        and tstzrange(ci.inicio, ci.fin, '[)') && tstzrange(c.inicio, c.inicio + make_interval(mins => p_duracion), '[)'))
    and not exists (
      select 1 from bloqueos_agenda b
      where b.local_id = p_local and (b.profesional_id is null or b.profesional_id = pf.id)
        and b.rango && tstzrange(c.inicio, c.inicio + make_interval(mins => p_duracion), '[)'))
  order by c.hora, pf.orden, pf.nombre;
$$;

-- 6. API publica (anon): datos de la agenda, horas libres y reservar
create or replace function reservas_publico(p_slug text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare cfg reservas_config%rowtype; l locales%rowtype; v jsonb;
begin
  select * into cfg from reservas_config where slug = lower(btrim(p_slug)) and publico;
  if not found then raise exception 'Agenda no disponible'; end if;
  select * into l from locales where id = cfg.local_id and activo;
  if not found then raise exception 'Agenda no disponible'; end if;

  select jsonb_build_object(
    'local', l.nombre,
    'direccion', l.direccion_fiscal,
    'modo', l.modo,
    'whatsapp', cfg.whatsapp,
    'zona_horaria', cfg.zona_horaria,
    'anticipacion_max_dias', cfg.anticipacion_max_dias,
    'mensaje_confirmacion', cfg.mensaje_confirmacion,
    'hoy', (now() at time zone cfg.zona_horaria)::date,
    'horarios', coalesce((select jsonb_agg(jsonb_build_object('dia', h.dia_semana, 'abre', to_char(h.abre,'HH24:MI'), 'cierra', to_char(h.cierra,'HH24:MI')) order by h.dia_semana, h.abre)
                          from horarios_atencion h where h.local_id = l.id), '[]'),
    'servicios', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'descripcion', p.descripcion, 'precio', p.precio,
                                   'duracion', p.duracion_min, 'imagen', p.imagen_url, 'categoria', c.nombre) order by c.nombre nulls last, p.nombre)
                           from productos p left join categorias c on c.id = p.categoria_id
                           where p.empresa_id = l.empresa_id and p.activo and p.reservable), '[]'),
    'profesionales', coalesce((select jsonb_agg(jsonb_build_object('id', pf.id, 'nombre', pf.nombre, 'color', pf.color,
                                   'servicios', (select coalesce(jsonb_agg(ps.producto_id), '[]') from profesional_servicios ps where ps.profesional_id = pf.id)) order by pf.orden, pf.nombre)
                               from profesionales pf where pf.local_id = l.id and pf.activo), '[]')
  ) into v;
  return v;
end $$;

create or replace function reservas_disponibilidad(p_slug text, p_servicio uuid, p_fecha date, p_profesional uuid default null)
returns table (hora text, libres int)
language plpgsql stable security definer set search_path to 'public' as $$
declare cfg reservas_config%rowtype; v_dur int; v_hoy date;
begin
  select rc.* into cfg from reservas_config rc join locales l on l.id = rc.local_id and l.activo
  where rc.slug = lower(btrim(p_slug)) and rc.publico;
  if not found then raise exception 'Agenda no disponible'; end if;
  v_hoy := (now() at time zone cfg.zona_horaria)::date;
  if p_fecha is null or p_fecha < v_hoy or p_fecha > v_hoy + cfg.anticipacion_max_dias then return; end if;
  select p.duracion_min into v_dur from productos p
  where p.id = p_servicio and p.empresa_id = cfg.empresa_id and p.activo and p.reservable;
  if v_dur is null then raise exception 'Servicio no disponible'; end if;
  return query
    select to_char(s.hora, 'HH24:MI'), count(*)::int
    from _reservas_slots(cfg.local_id, v_dur, p_fecha, p_profesional, p_servicio) s
    group by s.hora order by s.hora;
end $$;

create or replace function reservar_cita(
  p_slug text, p_servicio uuid, p_fecha date, p_hora text, p_profesional uuid,
  p_nombre text, p_telefono text, p_email text default null, p_notas text default null
) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  cfg reservas_config%rowtype; p productos%rowtype; v_tel text; v_hoy date; v_inicio timestamptz;
  v_prof uuid; v_prof_nombre text; v_id uuid; v_num bigint; v_email text;
begin
  select rc.* into cfg from reservas_config rc join locales l on l.id = rc.local_id and l.activo
  where rc.slug = lower(btrim(p_slug)) and rc.publico;
  if not found then raise exception 'Agenda no disponible'; end if;

  if length(btrim(coalesce(p_nombre,''))) < 2 or length(p_nombre) > 120 then raise exception 'Escribe tu nombre'; end if;
  v_tel := regexp_replace(coalesce(p_telefono,''), '[^0-9]', '', 'g');
  if length(v_tel) = 9 then v_tel := '51' || v_tel; end if; -- celular peruano sin codigo de pais
  if length(v_tel) < 11 or length(v_tel) > 15 then raise exception 'Revisa tu numero de WhatsApp'; end if;
  v_email := nullif(lower(btrim(coalesce(p_email,''))), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Revisa tu correo'; end if;
  if coalesce(p_hora,'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Hora invalida'; end if;

  v_hoy := (now() at time zone cfg.zona_horaria)::date;
  if p_fecha is null or p_fecha < v_hoy then raise exception 'La fecha ya paso'; end if;
  if p_fecha > v_hoy + cfg.anticipacion_max_dias then
    raise exception 'Solo se reserva con hasta % dias de anticipacion', cfg.anticipacion_max_dias;
  end if;

  select * into p from productos where id = p_servicio and empresa_id = cfg.empresa_id and activo and reservable;
  if not found then raise exception 'Servicio no disponible'; end if;
  v_inicio := (p_fecha + p_hora::time)::timestamp at time zone cfg.zona_horaria;

  -- Una reserva a la vez por local y dia: evita que dos personas tomen el mismo hueco
  perform pg_advisory_xact_lock(hashtext('reserva:' || cfg.local_id::text || ':' || p_fecha::text));

  if (select count(*) from citas where local_id = cfg.local_id and cliente_telefono = v_tel
        and estado in ('pendiente','confirmada') and inicio >= now()) >= cfg.max_vigentes_por_telefono then
    raise exception 'Ya tienes % citas vigentes con este numero. Escribenos por WhatsApp para cambiar o agregar otra', cfg.max_vigentes_por_telefono;
  end if;
  if (select count(*) from citas where local_id = cfg.local_id and cliente_telefono = v_tel and creado_en > now() - interval '24 hours') >= 4 then
    raise exception 'Demasiados intentos con este numero. Escribenos por WhatsApp';
  end if;
  if (select count(*) from citas where local_id = cfg.local_id and origen = 'web' and creado_en > now() - interval '1 hour') >= 40 then
    raise exception 'Alta demanda en este momento. Intenta en unos minutos o escribenos por WhatsApp';
  end if;

  -- Profesional libre en ese horario (respeta horario, bloqueos, citas y servicios que atiende).
  -- Sin preferencia: el que tenga menos citas ese dia, para repartir la carga.
  select s.profesional_id, pf.nombre into v_prof, v_prof_nombre
  from _reservas_slots(cfg.local_id, p.duracion_min, p_fecha, p_profesional, p.id) s
  join profesionales pf on pf.id = s.profesional_id
  where s.hora = p_hora::time
  order by (select count(*) from citas c where c.profesional_id = s.profesional_id and c.estado in ('pendiente','confirmada')
            and (c.inicio at time zone cfg.zona_horaria)::date = p_fecha), pf.orden, pf.nombre
  limit 1;
  if v_prof is null then raise exception 'Ese horario ya no esta disponible, elige otro'; end if;

  v_num := siguiente_contador(cfg.empresa_id, 'CITA');
  begin
    insert into citas (empresa_id, local_id, profesional_id, producto_id, numero, cliente_nombre, cliente_telefono, cliente_email,
                       inicio, fin, servicio, precio, origen, notas)
    values (cfg.empresa_id, cfg.local_id, v_prof, p.id, v_num, btrim(p_nombre), v_tel, v_email,
            v_inicio, v_inicio + make_interval(mins => p.duracion_min), p.nombre, p.precio, 'web', nullif(left(btrim(coalesce(p_notas,'')), 500), ''))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Ese horario ya no esta disponible, elige otro';
  end;

  return jsonb_build_object('id', v_id, 'numero', v_num, 'servicio', p.nombre, 'precio', p.precio,
                            'inicio', v_inicio, 'fin', v_inicio + make_interval(mins => p.duracion_min),
                            'profesional', v_prof_nombre, 'whatsapp', cfg.whatsapp);
end $$;

-- 7. API del panel (equipo con permisos)
create or replace function agendar_cita(
  p_local uuid, p_servicio uuid, p_profesional uuid, p_inicio timestamptz, p_cliente jsonb, p_notas text default null
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare l locales%rowtype; p productos%rowtype; v_tel text; v_id uuid;
begin
  select * into l from locales where id = p_local and activo;
  if not found then raise exception 'Local no encontrado o inactivo'; end if;
  if not (es_miembro_local(l.id) and tiene_permiso(l.empresa_id, 'reservas.gestionar', l.id)) then
    raise exception 'Sin permiso para agendar en este local';
  end if;
  select * into p from productos where id = p_servicio and empresa_id = l.empresa_id and activo and duracion_min is not null;
  if not found then raise exception 'Servicio no disponible'; end if;
  if not exists (select 1 from profesionales where id = p_profesional and local_id = l.id and activo) then
    raise exception 'Profesional no disponible en este local';
  end if;
  if p_inicio is null then raise exception 'Indica la fecha y hora'; end if;
  if length(btrim(coalesce(p_cliente->>'nombre',''))) < 2 then raise exception 'Escribe el nombre de la clienta'; end if;
  v_tel := regexp_replace(coalesce(p_cliente->>'telefono',''), '[^0-9]', '', 'g');
  if length(v_tel) = 9 then v_tel := '51' || v_tel; end if;
  if length(v_tel) < 11 or length(v_tel) > 15 then raise exception 'Revisa el numero de WhatsApp'; end if;
  begin
    insert into citas (empresa_id, local_id, profesional_id, producto_id, numero, cliente_nombre, cliente_telefono, cliente_email,
                       inicio, fin, servicio, precio, estado, origen, notas, creado_por)
    values (l.empresa_id, l.id, p_profesional, p.id, siguiente_contador(l.empresa_id, 'CITA'), btrim(p_cliente->>'nombre'), v_tel,
            nullif(lower(btrim(coalesce(p_cliente->>'email',''))), ''), p_inicio, p_inicio + make_interval(mins => p.duracion_min),
            p.nombre, p.precio, 'confirmada', 'panel', nullif(left(btrim(coalesce(p_notas,'')), 500), ''), auth.uid())
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'El profesional ya tiene una cita en ese horario';
  end;
  return v_id;
end $$;

create or replace function reprogramar_cita(p_cita uuid, p_inicio timestamptz, p_profesional uuid default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare c citas%rowtype; v_prof uuid;
begin
  select * into c from citas where id = p_cita for update;
  if not found or not (es_miembro_local(c.local_id) and tiene_permiso(c.empresa_id, 'reservas.gestionar', c.local_id)) then
    raise exception 'Cita no encontrada';
  end if;
  if c.estado not in ('pendiente','confirmada') then raise exception 'Solo se reprograman citas pendientes o confirmadas'; end if;
  if p_inicio is null then raise exception 'Indica la nueva fecha y hora'; end if;
  v_prof := coalesce(p_profesional, c.profesional_id);
  if not exists (select 1 from profesionales where id = v_prof and local_id = c.local_id and activo) then
    raise exception 'Profesional no disponible en este local';
  end if;
  begin
    update citas set inicio = p_inicio, fin = p_inicio + (c.fin - c.inicio), profesional_id = v_prof,
                     recordatorio_enviado_en = null, actualizado_por = auth.uid(), actualizado_en = now()
    where id = c.id;
  exception when exclusion_violation then
    raise exception 'El profesional ya tiene una cita en ese horario';
  end;
end $$;

create or replace function cambiar_estado_cita(p_cita uuid, p_estado text, p_motivo text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare c citas%rowtype;
begin
  select * into c from citas where id = p_cita for update;
  if not found or not (es_miembro_local(c.local_id) and tiene_permiso(c.empresa_id, 'reservas.gestionar', c.local_id)) then
    raise exception 'Cita no encontrada';
  end if;
  if p_estado not in ('confirmada','atendida','cancelada','no_asistio') then raise exception 'Estado invalido'; end if;
  if c.estado in ('atendida','cancelada','no_asistio') then raise exception 'La cita ya esta cerrada'; end if;
  if c.estado = 'confirmada' and p_estado = 'confirmada' then raise exception 'La cita ya esta confirmada'; end if;
  if p_estado = 'cancelada' and length(btrim(coalesce(p_motivo,''))) < 3 then raise exception 'Escribe el motivo de la cancelacion'; end if;
  update citas set estado = p_estado,
                   motivo_cancelacion = case when p_estado = 'cancelada' then btrim(p_motivo) else motivo_cancelacion end,
                   actualizado_por = auth.uid(), actualizado_en = now()
  where id = c.id;
end $$;

create or replace function marcar_recordatorio_cita(p_cita uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare c citas%rowtype;
begin
  select * into c from citas where id = p_cita;
  if not found or not (es_miembro_local(c.local_id) and tiene_permiso(c.empresa_id, 'reservas.gestionar', c.local_id)) then
    raise exception 'Cita no encontrada';
  end if;
  update citas set recordatorio_enviado_en = now() where id = c.id;
end $$;

revoke all on function _reservas_slots(uuid,int,date,uuid,uuid), _validar_local_empresa(), _validar_profesional_servicio() from public, anon, authenticated;
revoke all on function reservas_publico(text), reservas_disponibilidad(text,uuid,date,uuid),
  reservar_cita(text,uuid,date,text,uuid,text,text,text,text) from public;
grant execute on function reservas_publico(text), reservas_disponibilidad(text,uuid,date,uuid),
  reservar_cita(text,uuid,date,text,uuid,text,text,text,text) to anon, authenticated;
revoke all on function agendar_cita(uuid,uuid,uuid,timestamptz,jsonb,text), reprogramar_cita(uuid,timestamptz,uuid),
  cambiar_estado_cita(uuid,text,text), marcar_recordatorio_cita(uuid) from public, anon;
grant execute on function agendar_cita(uuid,uuid,uuid,timestamptz,jsonb,text), reprogramar_cita(uuid,timestamptz,uuid),
  cambiar_estado_cita(uuid,text,text), marcar_recordatorio_cita(uuid) to authenticated;

-- 8. Permisos
insert into permisos (clave, modulo, descripcion) values
  ('reservas.ver','reservas','Ver la agenda y las citas'),
  ('reservas.gestionar','reservas','Agendar, reprogramar, confirmar y cancelar citas'),
  ('reservas.configurar','reservas','Configurar horarios, profesionales, bloqueos y la agenda publica')
on conflict (clave) do nothing;

insert into rol_permisos (rol_id, permiso)
select r.id, x.p from roles r
join (values ('Administrador','reservas.ver'),('Administrador','reservas.gestionar'),('Administrador','reservas.configurar'),
             ('Supervisor','reservas.ver'),('Supervisor','reservas.gestionar'),
             ('Cajero','reservas.ver'),('Cajero','reservas.gestionar')) x(rol, p) on x.rol = r.nombre
where r.es_base
on conflict do nothing;

-- Empresas nuevas: Supervisor y Cajero tambien reciben reservas (Administrador ya recibe todos los permisos)
create or replace function crear_roles_base(p_empresa uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
  v_rol uuid;
begin
  for r in
    select * from (values
      ('Administrador', (select array_agg(clave) from permisos)),
      ('Supervisor', array['ventas.ver','ventas.crear','ventas.cobrar','ventas.anular','ventas.descuento','catalogo.ver','caja.ver','caja.operar','caja.cerrar','inventario.ver','clientes.ver','clientes.editar','reportes.ver','impresion.usar','comprobantes.ver','reservas.ver','reservas.gestionar']),
      ('Cajero', array['ventas.ver','ventas.crear','ventas.cobrar','catalogo.ver','caja.ver','caja.operar','clientes.ver','clientes.editar','impresion.usar','comprobantes.ver','reservas.ver','reservas.gestionar']),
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
revoke all on function crear_roles_base(uuid) from public, anon;

-- 8b. Paquete 'reservas' permitido en empresas (si la base ya tiene la columna paquetes de 0005)
do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'empresas' and column_name = 'paquetes') then
    alter table empresas drop constraint if exists empresas_paquetes_validos;
    alter table empresas add constraint empresas_paquetes_validos check (
      paquetes is null or ('nucleo' = any(paquetes) and paquetes <@ array['nucleo','prestamos','tenencia','segmentacion','reservas']::text[]));
  end if;
end $$;

-- 9. RLS
alter table reservas_config enable row level security;
alter table horarios_atencion enable row level security;
alter table profesionales enable row level security;
alter table profesional_servicios enable row level security;
alter table bloqueos_agenda enable row level security;
alter table citas enable row level security;

create policy rc_lectura on reservas_config for select to authenticated using (es_miembro_local(local_id));
create policy rc_gestion on reservas_config for all to authenticated
  using (tiene_permiso(empresa_id, 'reservas.configurar', local_id)) with check (tiene_permiso(empresa_id, 'reservas.configurar', local_id));
create policy ha_lectura on horarios_atencion for select to authenticated using (es_miembro_local(local_id));
create policy ha_gestion on horarios_atencion for all to authenticated
  using (tiene_permiso(empresa_id, 'reservas.configurar', local_id)) with check (tiene_permiso(empresa_id, 'reservas.configurar', local_id));
create policy pf_lectura on profesionales for select to authenticated using (es_miembro_local(local_id));
create policy pf_gestion on profesionales for all to authenticated
  using (tiene_permiso(empresa_id, 'reservas.configurar', local_id)) with check (tiene_permiso(empresa_id, 'reservas.configurar', local_id));
create policy ps_lectura on profesional_servicios for select to authenticated
  using (exists (select 1 from profesionales pf where pf.id = profesional_id and es_miembro_local(pf.local_id)));
create policy ps_gestion on profesional_servicios for all to authenticated
  using (exists (select 1 from profesionales pf where pf.id = profesional_id and tiene_permiso(pf.empresa_id, 'reservas.configurar', pf.local_id)))
  with check (exists (select 1 from profesionales pf where pf.id = profesional_id and tiene_permiso(pf.empresa_id, 'reservas.configurar', pf.local_id)));
create policy ba_lectura on bloqueos_agenda for select to authenticated using (es_miembro_local(local_id));
create policy ba_gestion on bloqueos_agenda for all to authenticated
  using (tiene_permiso(empresa_id, 'reservas.gestionar', local_id)) with check (tiene_permiso(empresa_id, 'reservas.gestionar', local_id));
create policy citas_lectura on citas for select to authenticated
  using (es_miembro_local(local_id) and tiene_permiso(empresa_id, 'reservas.ver', local_id));

revoke all on reservas_config, horarios_atencion, profesionales, profesional_servicios, bloqueos_agenda, citas from anon;
grant select, insert, update, delete on horarios_atencion, profesionales, profesional_servicios, bloqueos_agenda to authenticated;
revoke all on reservas_config from authenticated; -- Supabase da todo por defecto: se deja solo lo necesario
grant select, insert, delete on reservas_config to authenticated;
grant update (slug, publico, intervalo_min, anticipacion_min_min, anticipacion_max_dias, max_vigentes_por_telefono, whatsapp, mensaje_confirmacion, actualizado_en)
  on reservas_config to authenticated;
revoke all on citas from authenticated;
grant select on citas to authenticated;

commit;
