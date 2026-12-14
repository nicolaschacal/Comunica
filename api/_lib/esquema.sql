-- Base de Comunica (Neon). Se aplica una vez; todas las sentencias se pueden repetir sin romper nada.
-- Estructura de la institución (hoy, la de la demo: niveles, grupos, familias con sus alumnos y los perfiles de prueba)
CREATE TABLE IF NOT EXISTS niveles (id text PRIMARY KEY, nombre text NOT NULL);
CREATE TABLE IF NOT EXISTS grupos (id text PRIMARY KEY, nombre text NOT NULL, nivel_id text NOT NULL REFERENCES niveles(id), docente text);
CREATE TABLE IF NOT EXISTS familias (id text PRIMARY KEY, nombre text NOT NULL, orden int NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS alumnos (
  id serial PRIMARY KEY,
  familia_id text NOT NULL REFERENCES familias(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  grupo_id text NOT NULL REFERENCES grupos(id),
  orden int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS alumnos_grupo ON alumnos (grupo_id);
-- Perfiles (los 4 de prueba: docente, dirección, administración, familia). Sin contraseña por ahora.
CREATE TABLE IF NOT EXISTS perfiles (
  id text PRIMARY KEY,
  rol text NOT NULL,                       -- docente | direccion | admin | familia
  nombre text NOT NULL,
  cargo text,
  grupos text[] NOT NULL DEFAULT '{}',
  familia_id text REFERENCES familias(id) ON DELETE SET NULL
);

-- Avisos y eventos. alcance: {tipo:'todos'} | {tipo:'nivel', id} | {tipo:'grupo', id}. evento: {dia, hora, fin, lugar} o null.
CREATE TABLE IF NOT EXISTS avisos (
  id text PRIMARY KEY,
  fecha timestamptz NOT NULL DEFAULT now(),
  autor text NOT NULL,
  titulo text NOT NULL,
  texto text NOT NULL,
  alcance jsonb NOT NULL,
  prioridad text NOT NULL DEFAULT 'info',  -- urgente | info
  accion text,                             -- null | enterado | confirmar | autorizar
  evento jsonb,
  adjuntos jsonb NOT NULL DEFAULT '[]'
);
-- Lectura y respuesta de cada familia a cada aviso
CREATE TABLE IF NOT EXISTS lecturas (
  aviso_id text NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
  familia_id text NOT NULL REFERENCES familias(id) ON DELETE CASCADE,
  leido timestamptz NOT NULL,
  resp text,                               -- si | no
  resp_el timestamptz,
  PRIMARY KEY (aviso_id, familia_id)
);
-- Recordatorios enviados (clave = id del aviso, o 'pago-AAAA-MM')
CREATE TABLE IF NOT EXISTS recordatorios (clave text PRIMARY KEY, el timestamptz NOT NULL, n int NOT NULL DEFAULT 0);

-- Cuotas y recibos
CREATE TABLE IF NOT EXISTS pagos (
  id text PRIMARY KEY,
  familia_id text NOT NULL REFERENCES familias(id) ON DELETE CASCADE,
  mes text NOT NULL,                       -- AAAA-MM
  monto int NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente',-- pendiente | pagado
  pagado_el date,
  medio text,
  recibo int UNIQUE
);
CREATE INDEX IF NOT EXISTS pagos_familia ON pagos (familia_id);

-- Consultas: un ida y vuelta con asunto entre una familia y el equipo; solo el equipo la cierra.
CREATE TABLE IF NOT EXISTS consultas (
  id text PRIMARY KEY,
  de text NOT NULL,                        -- familia | personal (quién la empezó)
  familia_id text NOT NULL REFERENCES familias(id) ON DELETE CASCADE,
  grupo_id text,
  destino text NOT NULL,                   -- docente | direccion | administracion
  aviso_id text REFERENCES avisos(id) ON DELETE SET NULL,
  tema text,
  doc text,                                -- documento pedido (constancias)
  asunto text NOT NULL,
  texto text NOT NULL,
  adjunto jsonb,
  el timestamptz NOT NULL DEFAULT now(),
  enterado timestamptz,
  cerrada timestamptz,
  visto jsonb NOT NULL DEFAULT '{}'        -- {familia: fecha, personal: fecha}
);
CREATE TABLE IF NOT EXISTS consulta_mensajes (
  id serial PRIMARY KEY,
  consulta_id text NOT NULL REFERENCES consultas(id) ON DELETE CASCADE,
  de text NOT NULL,                        -- familia | personal
  texto text NOT NULL,
  adjunto jsonb,
  el timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consulta_mensajes_consulta ON consulta_mensajes (consulta_id, el);

-- Tareas: a familias ('f:<familia>') o al equipo ('u:<perfil>')
CREATE TABLE IF NOT EXISTS tareas (
  id text PRIMARY KEY,
  autor text NOT NULL,
  titulo text NOT NULL,
  texto text NOT NULL DEFAULT '',
  aviso_id text REFERENCES avisos(id) ON DELETE SET NULL,
  vence date,
  para text[] NOT NULL DEFAULT '{}',
  creada timestamptz NOT NULL DEFAULT now(),
  recordada timestamptz
);
CREATE TABLE IF NOT EXISTS tarea_hechas (
  tarea_id text NOT NULL REFERENCES tareas(id) ON DELETE CASCADE,
  clave text NOT NULL,
  el timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tarea_id, clave)
);

-- Retiros: la familia avisa quién retira a un alumno
CREATE TABLE IF NOT EXISTS retiros (
  id text PRIMARY KEY,
  familia_id text NOT NULL REFERENCES familias(id) ON DELETE CASCADE,
  alumno text NOT NULL,
  grupo_id text NOT NULL,
  dia date NOT NULL,
  hora text,
  quien text NOT NULL,
  nota text,
  creada timestamptz NOT NULL DEFAULT now(),
  visto_el timestamptz,
  visto_quien text
);

-- Racha de días con la Bandeja al día, por perfil
CREATE TABLE IF NOT EXISTS rachas (perfil_id text PRIMARY KEY, n int NOT NULL, ultimo date NOT NULL);

-- Notificaciones push (Web Push): una suscripción por navegador, atada al perfil que la usa
CREATE TABLE IF NOT EXISTS push_suscripciones (
  endpoint text PRIMARY KEY,
  perfil_id text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  zona text,                               -- zona horaria del teléfono (de noche llegan sin sonido)
  creado timestamptz NOT NULL DEFAULT now(),
  actualizado timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_suscripciones_perfil ON push_suscripciones (perfil_id);

-- Datos generales (versión de los datos, cuándo se sembró)
CREATE TABLE IF NOT EXISTS meta (clave text PRIMARY KEY, valor jsonb);

-- Campos nuevos (Agenda, destacados, autor real, prioridad, adjuntos de mensajes y tareas, lotes, turnos):
-- van en 'extra' para no tocar lo que ya hay. Se suman sin borrar nada.
ALTER TABLE avisos ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}';
ALTER TABLE lecturas ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}';
ALTER TABLE consultas ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}';
ALTER TABLE tareas ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}';
ALTER TABLE retiros ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}';
-- Un turno de Agenda no se puede tomar dos veces
CREATE UNIQUE INDEX IF NOT EXISTS lecturas_turno ON lecturas (aviso_id, (extra ->> 'turno')) WHERE extra ? 'turno';

-- Qué quiere recibir cada teléfono (campanita): { avisos, tareas, mensajes, urgSonido }. Vacío = todo.
ALTER TABLE push_suscripciones ADD COLUMN IF NOT EXISTS prefs jsonb NOT NULL DEFAULT '{}';

-- Versión 3 (secciones, boletines, año escolar). Todo se suma: nada se borra.
-- Sección de cada perfil del equipo (direccion | secretaria | comunicacion | administracion | gestion | docente)
ALTER TABLE perfiles ADD COLUMN IF NOT EXISTS area text;
-- Baja de un alumno durante el año: no se borra la fila, se marca la fecha
ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS baja timestamptz;
-- La ausencia de alguien del equipo no tiene familia ni grupo
ALTER TABLE retiros ALTER COLUMN familia_id DROP NOT NULL;
ALTER TABLE retiros ALTER COLUMN grupo_id DROP NOT NULL;
-- Contactos de cada familia: con ese mail (y solo con ese) se entra. Quitar uno solo marca 'quitado'.
CREATE TABLE IF NOT EXISTS contactos (
  id text PRIMARY KEY,
  familia_id text NOT NULL REFERENCES familias(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  vinculo text,
  mail text NOT NULL,
  tel text,
  estado text NOT NULL DEFAULT 'invitada', -- invitada (todavía no entró) | activa
  invitada_el timestamptz,
  n serial,
  quitado timestamptz
);
CREATE INDEX IF NOT EXISTS contactos_familia ON contactos (familia_id);
-- Boletines: { titulo, autorId, limite, grupos, notas, hechos, recordados, entregados, okGrupo }. Cada acción cambia solo su parte.
CREATE TABLE IF NOT EXISTS boletines (id text PRIMARY KEY, datos jsonb NOT NULL, creada timestamptz NOT NULL DEFAULT now());
-- A qué sección llega cada pedido (meta 'ruteo'), la sección que Gestión le puso a cada perfil (meta 'areas')
-- y las personas del equipo sin perfil (meta 'personas') viven en la tabla meta.

-- Versión 5 (2026-12): Retiro, Ausencia y Compra son avisos con formulario y cada persona del equipo tiene su lectura ('u:<perfil>');
-- los mensajes entre dos del equipo no tienen familia. Las lecturas ya no dependen de la tabla de avisos.
ALTER TABLE lecturas DROP CONSTRAINT IF EXISTS lecturas_aviso_id_fkey;
ALTER TABLE lecturas DROP CONSTRAINT IF EXISTS lecturas_familia_id_fkey;
ALTER TABLE consultas DROP CONSTRAINT IF EXISTS consultas_aviso_id_fkey;
ALTER TABLE tareas DROP CONSTRAINT IF EXISTS tareas_aviso_id_fkey;
ALTER TABLE consultas ALTER COLUMN familia_id DROP NOT NULL;
