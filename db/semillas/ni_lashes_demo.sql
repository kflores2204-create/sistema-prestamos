-- Semilla SOLO DEMO: crea NI Lashes Studio como empresa de la plataforma, con su agenda publica.
-- Requiere 0003, 0005, 0007-0010. NO ejecutar en produccion.
-- Antes de correr: reemplazar REEMPLAZAR_CORREO_ADMIN por el correo de la cuenta que administrara el negocio.
do $$
declare
  v_admin uuid := (select id from auth.users where lower(email) = lower('REEMPLAZAR_CORREO_ADMIN'));
  v_emp uuid; v_loc uuid; v_ext uuid; v_lif uuid; v_cej uuid; v_man uuid;
begin
  if v_admin is null then raise exception 'No existe ese usuario en auth.users'; end if;
  select id into v_emp from empresas where slug = 'ni-lashes';
  if v_emp is null then
    perform crear_empresa('NI Lashes Studio', 'ni-lashes', array['nucleo','tenencia','segmentacion','reservas'], v_admin);
    select id into v_emp from empresas where slug = 'ni-lashes';
  end if;
  select id into v_loc from locales where empresa_id = v_emp order by creado_en limit 1;
  if v_loc is null then
    insert into locales (empresa_id, nombre, codigo) values (v_emp, 'NI Lashes Studio', 'PRINCIPAL') returning id into v_loc;
  end if;

  insert into categorias (empresa_id, nombre) values (v_emp,'Extensiones'),(v_emp,'Lifting'),(v_emp,'Cejas'),(v_emp,'Mantenimiento')
  on conflict do nothing;
  select id into v_ext from categorias where empresa_id = v_emp and nombre = 'Extensiones' and padre_id is null;
  select id into v_lif from categorias where empresa_id = v_emp and nombre = 'Lifting' and padre_id is null;
  select id into v_cej from categorias where empresa_id = v_emp and nombre = 'Cejas' and padre_id is null;
  select id into v_man from categorias where empresa_id = v_emp and nombre = 'Mantenimiento' and padre_id is null;

  insert into productos (empresa_id, categoria_id, sku, nombre, descripcion, precio, duracion_min, reservable) values
    (v_emp, v_ext, 'SRV-CLASICAS', 'Extensiones Clásicas (Efecto Natural)', 'Técnica pelo a pelo 1x1 que aporta longitud y curvatura manteniendo un aspecto sutil y elegante.', 110, 90, true),
    (v_emp, v_ext, 'SRV-HAWAIANA', 'Extensiones Fibras Tecnológicas (Efecto Hawaiana / W)', 'Fibras pre-armadas ultra livianas que aportan densidad y textura con cero peso.', 140, 105, true),
    (v_emp, v_ext, 'SRV-RUSO', 'Extensiones Volumen Ruso (Abanicos a Mano)', 'Abanicos artesanales de seda ultra fina para una mirada densa, profunda y glamurosa.', 160, 120, true),
    (v_emp, v_lif, 'SRV-LIFTING', 'Lifting de Pestañas con Keratina & Bótox', 'Curvatura natural desde la raíz, nutrición intensiva y tinte negro brillante.', 90, 60, true),
    (v_emp, v_cej, 'SRV-CEJAS', 'Laminado y Planchado de Cejas', 'Alineación y fijación de vellos rebeldes con diseño personalizado según tu rostro.', 75, 45, true),
    (v_emp, v_man, 'SRV-RETIRO', 'Retiro Profesional de Extensiones', 'Remoción segura con crema removedora especial que cuida tu pestaña natural.', 35, 30, true)
  on conflict (empresa_id, sku) do nothing;

  insert into reservas_config (local_id, empresa_id, slug, publico, whatsapp, mensaje_confirmacion)
  values (v_loc, v_emp, 'ni-lashes', true, null, 'Llega 5 minutos antes y sin maquillaje en los ojos.')
  on conflict (local_id) do nothing;

  if not exists (select 1 from horarios_atencion where local_id = v_loc) then
    insert into horarios_atencion (empresa_id, local_id, dia_semana, abre, cierra)
    select v_emp, v_loc, d, '09:00', '22:00' from generate_series(1, 6) d; -- lunes a sabado, domingo cerrado
  end if;
  if not exists (select 1 from profesionales where local_id = v_loc) then
    insert into profesionales (empresa_id, local_id, nombre, orden) values (v_emp, v_loc, 'Nataly', 1);
  end if;
end $$;
