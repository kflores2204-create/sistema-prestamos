-- Migracion 0012: operacion de cajas. Turnos (apertura y cierre) y cuenta de deposito por moneda con sus movimientos.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0007 (cajas) y 0009 (ordenes y pagos).
-- Modelo (como IDPOS):
--  * Cada caja tiene una cuenta de deposito por moneda (PEN, USD): su saldo es la suma de sus movimientos.
--  * Movimientos tipo SISTEMA: cobro en efectivo de una orden (ingreso) y vuelto (egreso); ajuste de cierre.
--  * Movimientos tipo MANUAL: ingresos o egresos fuera de las ventas (pagos, gastos), con descripcion.
--  * Turno: se abre declarando el efectivo inicial (si difiere del saldo, ajuste de apertura) y se cierra contando; la diferencia queda registrada
--    y se ajusta la cuenta para que coincida con lo contado. Caja ciega: el cajero no ve el esperado.
--  * Cobrar en efectivo en una caja exige turno abierto. Nada de esto se escribe directo: solo con funciones.
-- Reversion: drop view v_caja_saldos; drop table caja_movimientos, caja_turnos cascade;
--            drop function abrir_caja(uuid,numeric,numeric,text), movimiento_caja(uuid,text,text,numeric,text),
--              cerrar_caja(uuid,numeric,numeric,text), resumen_caja(uuid), _saldo_caja(uuid,text), _acceso_caja(uuid,text),
--              _registrar_pago(uuid,text,numeric,text,numeric), cobrar_efectivo(uuid,numeric,numeric,text); (y restaurar registrar_pago de 0009)

begin;

create table if not exists caja_turnos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  caja_id uuid not null references cajas(id),
  estado text not null default 'abierto' check (estado in ('abierto','cerrado')),
  apertura_pen numeric(12,2) not null default 0 check (apertura_pen >= 0),
  apertura_usd numeric(12,2) not null default 0 check (apertura_usd >= 0),
  abierto_por uuid references auth.users(id),
  abierto_en timestamptz not null default now(),
  esperado_pen numeric(12,2), esperado_usd numeric(12,2),
  contado_pen numeric(12,2), contado_usd numeric(12,2),
  observacion text check (length(observacion) <= 300),
  cerrado_por uuid references auth.users(id),
  cerrado_en timestamptz
);
create unique index if not exists caja_un_turno_abierto on caja_turnos (caja_id) where estado = 'abierto';
create index if not exists caja_turnos_caja_idx on caja_turnos (caja_id, abierto_en desc);

create table if not exists caja_movimientos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  local_id uuid not null references locales(id),
  caja_id uuid not null references cajas(id),
  turno_id uuid references caja_turnos(id),
  moneda text not null default 'PEN' check (moneda in ('PEN','USD')),
  tipo text not null check (tipo in ('ingreso','egreso')),
  modo text not null check (modo in ('sistema','manual')),
  concepto text not null check (concepto in ('venta','vuelto','manual','ajuste_apertura','ajuste_cierre')),
  monto numeric(12,2) not null check (monto > 0),
  descripcion text check (length(descripcion) <= 200),
  orden_id uuid references ordenes_venta(id),
  pago_id uuid references pagos_orden(id),
  creado_por uuid references auth.users(id),
  creado_en timestamptz not null default now()
);
create index if not exists caja_mov_caja_idx on caja_movimientos (caja_id, creado_en desc);
create index if not exists caja_mov_turno_idx on caja_movimientos (turno_id);

-- Saldo de la cuenta de deposito (interno)
create or replace function _saldo_caja(p_caja uuid, p_moneda text)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select coalesce(sum(case when tipo = 'ingreso' then monto else -monto end), 0)
  from caja_movimientos where caja_id = p_caja and moneda = p_moneda;
$$;

create or replace function _acceso_caja(p_caja uuid, p_permiso text)
returns cajas language plpgsql stable security definer set search_path to 'public' as $$
declare c cajas%rowtype;
begin
  select * into c from cajas where id = p_caja;
  if not found or not c.activo then raise exception 'Caja no encontrada o inactiva'; end if;
  if not (es_miembro_local(c.local_id) and tiene_permiso(c.empresa_id, p_permiso, c.local_id) and puede_ver_caja(c.id)) then
    raise exception 'Sin permiso sobre esta caja';
  end if;
  return c;
end $$;

create or replace function abrir_caja(p_caja uuid, p_monto_pen numeric default 0, p_monto_usd numeric default 0, p_observacion text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare c cajas%rowtype; v uuid; m text; d numeric;
begin
  c := _acceso_caja(p_caja, 'caja.operar');
  if coalesce(p_monto_pen, 0) < 0 or coalesce(p_monto_usd, 0) < 0 then raise exception 'Monto invalido'; end if;
  perform pg_advisory_xact_lock(hashtext('caja:' || c.id::text));
  if exists (select 1 from caja_turnos where caja_id = c.id and estado = 'abierto') then raise exception 'La caja ya esta abierta'; end if;
  insert into caja_turnos (empresa_id, local_id, caja_id, apertura_pen, apertura_usd, abierto_por, observacion)
  values (c.empresa_id, c.local_id, c.id, coalesce(p_monto_pen, 0), coalesce(p_monto_usd, 0), auth.uid(), nullif(btrim(p_observacion), ''))
  returning id into v;
  -- Lo declarado al abrir es el efectivo real: si difiere del saldo de la cuenta, se ajusta y queda registrado
  foreach m in array array['PEN','USD'] loop
    d := (case when m = 'PEN' then coalesce(p_monto_pen, 0) else coalesce(p_monto_usd, 0) end) - _saldo_caja(c.id, m);
    if d <> 0 then
      insert into caja_movimientos (empresa_id, local_id, caja_id, turno_id, moneda, tipo, modo, concepto, monto, descripcion, creado_por)
      values (c.empresa_id, c.local_id, c.id, v, m, case when d > 0 then 'ingreso' else 'egreso' end, 'sistema', 'ajuste_apertura',
              abs(d), case when d > 0 then 'Fondo declarado al abrir' else 'Diferencia al abrir' end, auth.uid());
    end if;
  end loop;
  return v;
end $$;

create or replace function movimiento_caja(p_caja uuid, p_tipo text, p_moneda text, p_monto numeric, p_descripcion text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare c cajas%rowtype; t uuid; v uuid;
begin
  c := _acceso_caja(p_caja, 'caja.operar');
  if p_tipo not in ('ingreso','egreso') then raise exception 'Tipo invalido'; end if;
  if p_moneda not in ('PEN','USD') then raise exception 'Moneda invalida'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'Monto invalido'; end if;
  if length(btrim(coalesce(p_descripcion, ''))) < 3 then raise exception 'Escribe la descripcion del movimiento'; end if;
  perform pg_advisory_xact_lock(hashtext('caja:' || c.id::text));
  select id into t from caja_turnos where caja_id = c.id and estado = 'abierto';
  if t is null then raise exception 'La caja esta cerrada: abrela para registrar movimientos'; end if;
  if p_tipo = 'egreso' and p_monto > _saldo_caja(c.id, p_moneda) then raise exception 'El egreso supera el saldo de la caja'; end if;
  insert into caja_movimientos (empresa_id, local_id, caja_id, turno_id, moneda, tipo, modo, concepto, monto, descripcion, creado_por)
  values (c.empresa_id, c.local_id, c.id, t, p_moneda, p_tipo, 'manual', 'manual', round(p_monto, 2), btrim(p_descripcion), auth.uid())
  returning id into v;
  return v;
end $$;

create or replace function cerrar_caja(p_caja uuid, p_contado_pen numeric, p_contado_usd numeric default 0, p_observacion text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c cajas%rowtype; t caja_turnos%rowtype; e_pen numeric; e_usd numeric; m text; d numeric;
begin
  c := _acceso_caja(p_caja, 'caja.cerrar');
  if p_contado_pen is null or p_contado_pen < 0 or coalesce(p_contado_usd, 0) < 0 then raise exception 'Indica el efectivo contado'; end if;
  perform pg_advisory_xact_lock(hashtext('caja:' || c.id::text));
  select * into t from caja_turnos where caja_id = c.id and estado = 'abierto' for update;
  if not found then raise exception 'La caja no esta abierta'; end if;
  e_pen := _saldo_caja(c.id, 'PEN'); e_usd := _saldo_caja(c.id, 'USD');
  -- Ajuste para que la cuenta quede igual a lo contado
  foreach m in array array['PEN','USD'] loop
    d := case when m = 'PEN' then p_contado_pen - e_pen else coalesce(p_contado_usd, 0) - e_usd end;
    if d <> 0 then
      insert into caja_movimientos (empresa_id, local_id, caja_id, turno_id, moneda, tipo, modo, concepto, monto, descripcion, creado_por)
      values (c.empresa_id, c.local_id, c.id, t.id, m, case when d > 0 then 'ingreso' else 'egreso' end, 'sistema', 'ajuste_cierre',
              abs(d), case when d > 0 then 'Sobrante al cierre' else 'Faltante al cierre' end, auth.uid());
    end if;
  end loop;
  update caja_turnos set estado = 'cerrado', esperado_pen = e_pen, esperado_usd = e_usd, contado_pen = p_contado_pen,
         contado_usd = coalesce(p_contado_usd, 0), cerrado_por = auth.uid(), cerrado_en = now(),
         observacion = coalesce(nullif(btrim(p_observacion), ''), observacion)
  where id = t.id;
  -- La caja ciega no revela el esperado a quien cierra
  if c.caja_ciega and not tiene_permiso(c.empresa_id, 'configuracion.editar', c.local_id) then
    return jsonb_build_object('turno', t.id, 'cerrado', true);
  end if;
  return jsonb_build_object('turno', t.id, 'cerrado', true, 'esperado_pen', e_pen, 'contado_pen', p_contado_pen, 'diferencia_pen', p_contado_pen - e_pen,
                            'esperado_usd', e_usd, 'contado_usd', coalesce(p_contado_usd, 0), 'diferencia_usd', coalesce(p_contado_usd, 0) - e_usd);
end $$;

-- Estado actual de una caja para la pantalla (respeta caja ciega)
create or replace function resumen_caja(p_caja uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare c cajas%rowtype; t caja_turnos%rowtype; ver boolean;
begin
  c := _acceso_caja(p_caja, 'caja.ver');
  select * into t from caja_turnos where caja_id = c.id and estado = 'abierto';
  ver := not c.caja_ciega or tiene_permiso(c.empresa_id, 'configuracion.editar', c.local_id);
  return jsonb_build_object(
    'abierta', t.id is not null, 'turno', t.id, 'abierto_en', t.abierto_en, 'apertura_pen', t.apertura_pen, 'apertura_usd', t.apertura_usd,
    'caja_ciega', c.caja_ciega,
    'saldo_pen', case when ver then _saldo_caja(c.id, 'PEN') end,
    'saldo_usd', case when ver then _saldo_caja(c.id, 'USD') end,
    'ordenes_abiertas', (select count(*) from ordenes_venta o where o.caja_id = c.id and o.estado = 'abierta'));
end $$;

-- Cobro con movimiento de efectivo en la caja de la orden (cobro y vuelto). Interno: lo usan registrar_pago y cobrar_efectivo.
create or replace function _registrar_pago(p_orden uuid, p_medio text, p_monto numeric, p_referencia text, p_recibido numeric)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  o ordenes_venta%rowtype;
  v_pagado numeric; v_pago uuid; v_turno uuid;
begin
  select * into o from ordenes_venta where id = p_orden for update;
  if not found then raise exception 'Orden no encontrada'; end if;
  if not (es_miembro_local(o.local_id) and tiene_permiso(o.empresa_id, 'ventas.cobrar', o.local_id)) then
    raise exception 'Sin permiso para cobrar en este local';
  end if;
  if o.caja_id is not null and not puede_ver_caja(o.caja_id) then raise exception 'No tienes acceso a la caja de esta orden'; end if;
  if o.estado <> 'abierta' then raise exception 'La orden no esta abierta'; end if;
  if p_medio not in ('efectivo','tarjeta','yape','plin','transferencia','otro') then raise exception 'Medio de pago invalido'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'Monto invalido'; end if;
  if p_recibido is not null and (p_medio <> 'efectivo' or p_recibido < p_monto) then raise exception 'El monto recibido no es valido'; end if;
  select coalesce(sum(monto), 0) into v_pagado from pagos_orden where orden_id = o.id;
  if v_pagado + p_monto > o.total then raise exception 'El pago supera el saldo de la orden'; end if;

  if p_medio = 'efectivo' and o.caja_id is not null then
    select id into v_turno from caja_turnos where caja_id = o.caja_id and estado = 'abierto';
    if v_turno is null then raise exception 'La caja esta cerrada: abrela para cobrar en efectivo'; end if;
  end if;

  insert into pagos_orden (orden_id, medio, monto, referencia, creado_por) values (o.id, p_medio, p_monto, p_referencia, auth.uid())
  returning id into v_pago;

  if v_turno is not null then
    insert into caja_movimientos (empresa_id, local_id, caja_id, turno_id, moneda, tipo, modo, concepto, monto, descripcion, orden_id, pago_id, creado_por)
    values (o.empresa_id, o.local_id, o.caja_id, v_turno, o.moneda, 'ingreso', 'sistema', 'venta', coalesce(p_recibido, p_monto),
            'Cobro OV-' || lpad(o.numero::text, 6, '0'), o.id, v_pago, auth.uid());
    if p_recibido is not null and p_recibido > p_monto then
      insert into caja_movimientos (empresa_id, local_id, caja_id, turno_id, moneda, tipo, modo, concepto, monto, descripcion, orden_id, pago_id, creado_por)
      values (o.empresa_id, o.local_id, o.caja_id, v_turno, o.moneda, 'egreso', 'sistema', 'vuelto', p_recibido - p_monto,
              'Vuelto OV-' || lpad(o.numero::text, 6, '0'), o.id, v_pago, auth.uid());
    end if;
  end if;

  if v_pagado + p_monto = o.total then update ordenes_venta set estado = 'pagada' where id = o.id; end if;
end $$;

-- Misma firma de 0009 (no se rompe a quien ya la usa): ahora deja el movimiento en la caja
create or replace function registrar_pago(p_orden uuid, p_medio text, p_monto numeric, p_referencia text default null)
returns void language sql security definer set search_path to 'public' as $$
  select _registrar_pago(p_orden, p_medio, p_monto, p_referencia, null);
$$;

-- Cobro en efectivo con vuelto: ingreso por lo recibido y egreso por el vuelto
create or replace function cobrar_efectivo(p_orden uuid, p_monto numeric, p_recibido numeric, p_referencia text default null)
returns void language sql security definer set search_path to 'public' as $$
  select _registrar_pago(p_orden, 'efectivo', p_monto, p_referencia, p_recibido);
$$;

revoke all on function _saldo_caja(uuid,text), _acceso_caja(uuid,text), _registrar_pago(uuid,text,numeric,text,numeric) from public, anon, authenticated;
revoke all on function abrir_caja(uuid,numeric,numeric,text), movimiento_caja(uuid,text,text,numeric,text),
  cerrar_caja(uuid,numeric,numeric,text), resumen_caja(uuid), registrar_pago(uuid,text,numeric,text), cobrar_efectivo(uuid,numeric,numeric,text) from public, anon;
grant execute on function abrir_caja(uuid,numeric,numeric,text), movimiento_caja(uuid,text,text,numeric,text),
  cerrar_caja(uuid,numeric,numeric,text), resumen_caja(uuid), registrar_pago(uuid,text,numeric,text), cobrar_efectivo(uuid,numeric,numeric,text) to authenticated;

alter table caja_turnos enable row level security;
alter table caja_movimientos enable row level security;
create policy turnos_lectura on caja_turnos for select to authenticated
  using (es_miembro_local(local_id) and tiene_permiso(empresa_id, 'caja.ver', local_id) and puede_ver_caja(caja_id)
         and (tiene_permiso(empresa_id, 'configuracion.editar', local_id) or not exists (select 1 from cajas c where c.id = caja_id and c.caja_ciega)));
-- Caja ciega: los movimientos los ve quien administra; el cajero ve su caja solo si no es ciega
create policy movimientos_lectura on caja_movimientos for select to authenticated
  using (es_miembro_local(local_id) and tiene_permiso(empresa_id, 'caja.ver', local_id) and puede_ver_caja(caja_id)
         and (tiene_permiso(empresa_id, 'configuracion.editar', local_id) or not exists (select 1 from cajas c where c.id = caja_id and c.caja_ciega)));

revoke all on caja_turnos, caja_movimientos from anon, authenticated;
grant select on caja_turnos, caja_movimientos to authenticated;

commit;
