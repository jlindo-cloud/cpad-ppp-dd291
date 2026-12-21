-- CPAD · Módulo de asistencia y planilla
-- Sprint 1: núcleo y maestros (obras, categorías, especialidades, trabajadores)
-- Motor: PostgreSQL 15+ (compatible con Supabase)

CREATE TABLE IF NOT EXISTS obra (
  id                  SERIAL PRIMARY KEY,
  codigo              VARCHAR(20)  NOT NULL UNIQUE,
  nombre              VARCHAR(150) NOT NULL,
  direccion           VARCHAR(250),
  distrito            VARCHAR(80),
  -- Horario único de obra (turno habitual)
  hora_ingreso        TIME NOT NULL DEFAULT '07:30',
  hora_salida         TIME NOT NULL DEFAULT '17:00',
  hora_salida_sabado  TIME NOT NULL DEFAULT '13:00',
  almuerzo_inicio     TIME NOT NULL DEFAULT '12:00',
  almuerzo_fin        TIME NOT NULL DEFAULT '13:00',
  activo              BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en           TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_obra_horario CHECK (hora_salida > hora_ingreso AND almuerzo_fin > almuerzo_inicio)
);

CREATE TABLE IF NOT EXISTS categoria (
  id              SERIAL PRIMARY KEY,
  nombre          VARCHAR(40) NOT NULL UNIQUE,
  activo          BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS especialidad (
  id              SERIAL PRIMARY KEY,
  nombre          VARCHAR(40) NOT NULL UNIQUE,
  activo          BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trabajador (
  id               SERIAL PRIMARY KEY,
  dni              CHAR(8)      NOT NULL UNIQUE,
  apellidos        VARCHAR(100) NOT NULL,
  nombres          VARCHAR(100) NOT NULL,
  categoria_id     INTEGER NOT NULL REFERENCES categoria(id),
  especialidad_id  INTEGER NOT NULL REFERENCES especialidad(id),
  obra_id          INTEGER REFERENCES obra(id),
  fecha_ingreso    DATE,
  activo           BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_trabajador_dni CHECK (dni ~ '^[0-9]{8}$')
);

CREATE INDEX IF NOT EXISTS ix_trabajador_obra ON trabajador(obra_id);
CREATE INDEX IF NOT EXISTS ix_trabajador_apellidos ON trabajador(apellidos);

-- Mantiene actualizado_en en cada UPDATE
CREATE OR REPLACE FUNCTION fn_touch() RETURNS TRIGGER AS $$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['obra','categoria','especialidad','trabajador'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS tg_%1$s_touch ON %1$s', t);
    EXECUTE format('CREATE TRIGGER tg_%1$s_touch BEFORE UPDATE ON %1$s FOR EACH ROW EXECUTE FUNCTION fn_touch()', t);
  END LOOP;
END $$;

-- Sprint 2: registro diario de asistencia (tareo)
CREATE TABLE IF NOT EXISTS asistencia (
  id              SERIAL PRIMARY KEY,
  trabajador_id   INTEGER NOT NULL REFERENCES trabajador(id),
  obra_id         INTEGER NOT NULL REFERENCES obra(id),
  fecha           DATE NOT NULL,
  asistio         BOOLEAN NOT NULL DEFAULT TRUE,
  hora_ingreso    TIME,
  hora_salida     TIME,
  observacion     VARCHAR(200),
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_asistencia_dia UNIQUE (trabajador_id, fecha),
  CONSTRAINT ck_asistencia_horas CHECK (
    (asistio AND hora_ingreso IS NOT NULL AND (hora_salida IS NULL OR hora_salida > hora_ingreso))
    OR (NOT asistio AND hora_ingreso IS NULL AND hora_salida IS NULL))
);
CREATE INDEX IF NOT EXISTS ix_asistencia_obra_fecha ON asistencia(obra_id, fecha);
DROP TRIGGER IF EXISTS tg_asistencia_touch ON asistencia;
CREATE TRIGGER tg_asistencia_touch BEFORE UPDATE ON asistencia FOR EACH ROW EXECUTE FUNCTION fn_touch();

-- Sprint 2 (semana 7): cierre de la asistencia semanal por obra (lunes a domingo)
CREATE TABLE IF NOT EXISTS semana_cierre (
  obra_id         INTEGER NOT NULL REFERENCES obra(id),
  semana_inicio   DATE NOT NULL,
  cerrado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  observacion     VARCHAR(200),
  PRIMARY KEY (obra_id, semana_inicio),
  CONSTRAINT ck_semana_lunes CHECK (EXTRACT(ISODOW FROM semana_inicio) = 1)
);

-- Semana 7: «de corrido» = el trabajador no tomó la hora de almuerzo (no se descuenta)
ALTER TABLE asistencia ADD COLUMN IF NOT EXISTS de_corrido BOOLEAN NOT NULL DEFAULT FALSE;

-- Sprint 3: motor de cálculo de la planilla semanal (HU07)
-- Jornal, BUC y valor de la hora extra por categoría, con fecha de vigencia (cambian con la convención anual)
CREATE TABLE IF NOT EXISTS jornal_categoria (
  categoria_id      INTEGER NOT NULL REFERENCES categoria(id),
  vigente_desde     DATE NOT NULL,
  jornal            NUMERIC(8,2) NOT NULL CHECK (jornal > 0),
  pct_buc           NUMERIC(5,2) NOT NULL CHECK (pct_buc >= 0),
  valor_hora_extra  NUMERIC(8,2) NOT NULL CHECK (valor_hora_extra >= 0),
  PRIMARY KEY (categoria_id, vigente_desde)
);
-- Porcentajes y factores del cálculo semanal, con fecha de vigencia
CREATE TABLE IF NOT EXISTS parametro_planilla (
  vigente_desde       DATE PRIMARY KEY,
  movilidad_diaria    NUMERIC(8,2) NOT NULL,
  dias_gratificacion  NUMERIC(6,2) NOT NULL,   -- jornales de gratificación ...
  base_gratificacion  NUMERIC(6,2) NOT NULL,   -- ... por cada tantos días laborados
  pct_bonif_extra     NUMERIC(5,2) NOT NULL,   -- Ley N.° 29714, sobre la gratificación
  pct_vacaciones      NUMERIC(5,2) NOT NULL,
  pct_cts             NUMERIC(5,2) NOT NULL,
  pct_snp             NUMERIC(5,2) NOT NULL,
  pct_essalud         NUMERIC(5,2) NOT NULL,
  pct_sctr            NUMERIC(5,2) NOT NULL,
  pct_sctr_pension    NUMERIC(5,2) NOT NULL
);
-- Caso especial: un trabajador puede figurar en el tareo con una categoría y cobrar con otra
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS categoria_pago_id INTEGER REFERENCES categoria(id);

-- Sprint 3 · semana 9: lo que la empresa paga en la práctica
-- Sueldo semanal acordado por categoría y tarifa de la hora extra (NULL mientras no se defina)
CREATE TABLE IF NOT EXISTS pago_categoria (
  categoria_id       INTEGER NOT NULL REFERENCES categoria(id),
  vigente_desde      DATE NOT NULL,
  sueldo_semanal     NUMERIC(8,2) NOT NULL CHECK (sueldo_semanal > 0),
  tarifa_hora_extra  NUMERIC(8,2) CHECK (tarifa_hora_extra >= 0),
  PRIMARY KEY (categoria_id, vigente_desde)
);
-- HU09 · Horas extras que define el administrador y adelantos entregados, por trabajador y semana
CREATE TABLE IF NOT EXISTS ajuste_planilla (
  obra_id         INTEGER NOT NULL REFERENCES obra(id),
  semana_inicio   DATE NOT NULL,
  trabajador_id   INTEGER NOT NULL REFERENCES trabajador(id),
  horas_extras    NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (horas_extras >= 0 AND horas_extras <= 60),
  descuento       NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (descuento >= 0),
  nota            VARCHAR(120),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (obra_id, semana_inicio, trabajador_id),
  CONSTRAINT ck_ajuste_lunes CHECK (EXTRACT(ISODOW FROM semana_inicio) = 1)
);

-- Sprint 4 · HU10: datos que imprime la boleta de pago
CREATE TABLE IF NOT EXISTS empresa (
  id                   INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  razon_social         VARCHAR(150) NOT NULL,
  ruc                  CHAR(11) NOT NULL,
  direccion            VARCHAR(250),
  representante        VARCHAR(150),
  cargo_representante  VARCHAR(80)
);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS fecha_nacimiento DATE;
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS banco VARCHAR(40);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS cuenta_bancaria VARCHAR(30);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS afiliacion VARCHAR(20) NOT NULL DEFAULT 'ONP';
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS cuspp VARCHAR(20);
-- Centro de costo tal como se imprime en la boleta y lunes de la semana 1 (numeración de semanas de la obra)
ALTER TABLE obra ADD COLUMN IF NOT EXISTS centro_costo VARCHAR(150);
ALTER TABLE obra ADD COLUMN IF NOT EXISTS semana_base DATE;

-- Sprint 4 · HU12: planilla registrada. Las boletas se guardan tal como se emitieron y ya no cambian
-- aunque después cambien los sueldos, la categoría o los datos del trabajador.
CREATE TABLE IF NOT EXISTS planilla_registro (
  obra_id         INTEGER NOT NULL REFERENCES obra(id),
  semana_inicio   DATE NOT NULL,
  numero_semana   INTEGER,
  origen          VARCHAR(10) NOT NULL DEFAULT 'CPAD' CHECK (origen IN ('CPAD', 'EXCEL')),
  empresa         JSONB NOT NULL,
  obra            JSONB NOT NULL,
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (obra_id, semana_inicio),
  CONSTRAINT ck_registro_lunes CHECK (EXTRACT(ISODOW FROM semana_inicio) = 1)
);
CREATE TABLE IF NOT EXISTS boleta_emitida (
  obra_id         INTEGER NOT NULL,
  semana_inicio   DATE NOT NULL,
  trabajador_id   INTEGER NOT NULL REFERENCES trabajador(id),
  deposito        NUMERIC(10,2) NOT NULL,
  datos           JSONB NOT NULL,
  PRIMARY KEY (obra_id, semana_inicio, trabajador_id),
  FOREIGN KEY (obra_id, semana_inicio) REFERENCES planilla_registro(obra_id, semana_inicio) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_boleta_trabajador ON boleta_emitida(trabajador_id);
-- HU11: código de cuenta interbancario del padrón de la empresa
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS cci VARCHAR(20);

-- Semana 11: la columna DSCTO de la planilla (adelantos y descuentos varios) se descuenta del depósito
-- como control interno y no se imprime en la boleta. Bases creadas antes: se renombra la columna.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ajuste_planilla' AND column_name = 'adelanto') THEN
    ALTER TABLE ajuste_planilla RENAME COLUMN adelanto TO descuento;
  END IF;
END $$;

-- HU14 · Usuarios y roles. La clave se guarda con scrypt y sal; la sesión, como hash del token.
CREATE TABLE IF NOT EXISTS usuario (
  id              SERIAL PRIMARY KEY,
  usuario         VARCHAR(40) NOT NULL UNIQUE CHECK (usuario ~ '^[a-z0-9._-]{3,40}$'),
  nombre          VARCHAR(100) NOT NULL,
  rol             VARCHAR(15) NOT NULL CHECK (rol IN ('ADMINISTRADOR', 'GERENTE', 'CONSULTA')),
  clave_hash      TEXT NOT NULL,
  activo          BOOLEAN NOT NULL DEFAULT TRUE,
  ultimo_ingreso  TIMESTAMPTZ,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sesion (
  token_hash      CHAR(64) PRIMARY KEY,
  usuario_id      INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_en       TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sesion_usuario ON sesion(usuario_id);
-- Trazabilidad: quién registró cada planilla semanal
ALTER TABLE planilla_registro ADD COLUMN IF NOT EXISTS registrado_por VARCHAR(40);

-- Sprint 6 · HU18: planilla mensual de empleados (régimen general, D. Leg. 728)
-- HU17: datos que piden las tramas de SCTR y Vida Ley
ALTER TABLE trabajador ALTER COLUMN categoria_id DROP NOT NULL;
ALTER TABLE trabajador ALTER COLUMN especialidad_id DROP NOT NULL;
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS tipo VARCHAR(8) NOT NULL DEFAULT 'OBRERO';
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS cargo VARCHAR(80);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS sueldo_mensual NUMERIC(10,2);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS comision_afp VARCHAR(5) NOT NULL DEFAULT 'MIXTA';
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS asignacion_familiar BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS sexo CHAR(1);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS estado_civil VARCHAR(12);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS correo VARCHAR(100);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS celular VARCHAR(15);
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS pais_nacimiento VARCHAR(60) NOT NULL DEFAULT 'PERU';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_trabajador_tipo') THEN
    ALTER TABLE trabajador ADD CONSTRAINT ck_trabajador_tipo CHECK (
      (tipo = 'OBRERO' AND categoria_id IS NOT NULL AND especialidad_id IS NOT NULL)
      OR (tipo = 'EMPLEADO' AND sueldo_mensual > 0));
    ALTER TABLE trabajador ADD CONSTRAINT ck_trabajador_datos CHECK (
      comision_afp IN ('MIXTA', 'FLUJO') AND (sexo IS NULL OR sexo IN ('M', 'F'))
      AND (estado_civil IS NULL OR estado_civil IN ('SOLTERO', 'CASADO', 'CONVIVIENTE', 'DIVORCIADO', 'VIUDO')));
  END IF;
END $$;

-- Tasas del sistema privado de pensiones publicadas por la SBS, por AFP y mes de devengue
CREATE TABLE IF NOT EXISTS tasa_afp (
  afp             VARCHAR(15) NOT NULL,
  vigente_desde   DATE NOT NULL,
  aporte          NUMERIC(5,2) NOT NULL,
  prima           NUMERIC(5,2) NOT NULL,
  comision_flujo  NUMERIC(5,2) NOT NULL,
  rma             NUMERIC(10,2) NOT NULL,   -- remuneración máxima asegurable (tope de la prima)
  PRIMARY KEY (afp, vigente_desde)
);
-- UIT, RMV y porcentajes de la planilla de empleados, con fecha de vigencia
CREATE TABLE IF NOT EXISTS parametro_empleado (
  vigente_desde      DATE PRIMARY KEY,
  uit                NUMERIC(10,2) NOT NULL,
  rmv                NUMERIC(10,2) NOT NULL,
  pct_essalud        NUMERIC(5,2) NOT NULL,
  pct_bonif_extra    NUMERIC(5,2) NOT NULL,   -- Ley 30334, sobre la gratificación
  pct_onp            NUMERIC(5,2) NOT NULL,
  pct_asig_familiar  NUMERIC(5,2) NOT NULL    -- sobre la RMV
);
-- Días no laborados y adelantos del mes, por empleado
CREATE TABLE IF NOT EXISTS ajuste_mensual (
  anio               INTEGER NOT NULL,
  mes                INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  trabajador_id      INTEGER NOT NULL REFERENCES trabajador(id),
  dias_no_laborados  INTEGER NOT NULL DEFAULT 0 CHECK (dias_no_laborados BETWEEN 0 AND 30),
  adelanto           NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (adelanto >= 0),
  PRIMARY KEY (anio, mes, trabajador_id)
);
-- Planilla mensual registrada: las boletas quedan como se emitieron
CREATE TABLE IF NOT EXISTS planilla_mensual (
  anio            INTEGER NOT NULL,
  mes             INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  empresa         JSONB NOT NULL,
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por  VARCHAR(40),
  PRIMARY KEY (anio, mes)
);
CREATE TABLE IF NOT EXISTS boleta_mensual (
  anio            INTEGER NOT NULL,
  mes             INTEGER NOT NULL,
  trabajador_id   INTEGER NOT NULL REFERENCES trabajador(id),
  neto            NUMERIC(10,2) NOT NULL,
  datos           JSONB NOT NULL,
  PRIMARY KEY (anio, mes, trabajador_id),
  FOREIGN KEY (anio, mes) REFERENCES planilla_mensual(anio, mes) ON DELETE CASCADE
);

-- ---------- v1.2.0 · Ceses y reingresos: historial de periodos laborales ----------
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS fecha_cese  DATE;
ALTER TABLE trabajador ADD COLUMN IF NOT EXISTS motivo_cese VARCHAR(40);

-- Un periodo por cada ingreso: se cierra con el cese y un reingreso abre uno nuevo con su propia fecha de ingreso
CREATE TABLE IF NOT EXISTS periodo_laboral (
  id             SERIAL PRIMARY KEY,
  trabajador_id  INTEGER NOT NULL REFERENCES trabajador(id) ON DELETE CASCADE,
  fecha_ingreso  DATE NOT NULL,
  fecha_cese     DATE,
  motivo_cese    VARCHAR(40),
  observacion    VARCHAR(200),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_periodo UNIQUE (trabajador_id, fecha_ingreso),
  CONSTRAINT ck_periodo_fechas CHECK (fecha_cese IS NULL OR fecha_cese >= fecha_ingreso)
);
CREATE INDEX IF NOT EXISTS ix_periodo_trabajador ON periodo_laboral(trabajador_id);

-- El periodo vigente se mantiene desde la ficha, por cualquier vía (formulario, carga masiva o importación):
-- alta con ingreso → abre periodo; baja → lo cierra; reactivación → abre uno nuevo; corrección del ingreso → ajusta el último
CREATE OR REPLACE FUNCTION fn_trabajador_baja() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.activo AND NOT NEW.activo AND NEW.fecha_cese IS NULL THEN
    NEW.fecha_cese := (now() AT TIME ZONE 'America/Lima')::date;
    NEW.motivo_cese := COALESCE(NEW.motivo_cese, 'OTRO');
  END IF;
  IF NEW.activo AND NOT OLD.activo THEN NEW.fecha_cese := NULL; NEW.motivo_cese := NULL; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_trabajador_periodo() RETURNS TRIGGER AS $$
DECLARE ultimo INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.fecha_ingreso IS NOT NULL THEN
      INSERT INTO periodo_laboral (trabajador_id, fecha_ingreso, fecha_cese, motivo_cese)
      VALUES (NEW.id, NEW.fecha_ingreso, CASE WHEN NEW.activo THEN NULL ELSE NEW.fecha_cese END, CASE WHEN NEW.activo THEN NULL ELSE NEW.motivo_cese END)
      ON CONFLICT (trabajador_id, fecha_ingreso) DO NOTHING;
    END IF;
    RETURN NEW;
  END IF;
  SELECT id INTO ultimo FROM periodo_laboral WHERE trabajador_id = NEW.id ORDER BY fecha_ingreso DESC LIMIT 1;
  IF NEW.activo AND NOT OLD.activo THEN
    -- Reingreso: nuevo periodo con la nueva fecha de ingreso
    IF NEW.fecha_ingreso IS NOT NULL THEN
      INSERT INTO periodo_laboral (trabajador_id, fecha_ingreso) VALUES (NEW.id, NEW.fecha_ingreso)
      ON CONFLICT (trabajador_id, fecha_ingreso) DO UPDATE SET fecha_cese = NULL, motivo_cese = NULL;
    END IF;
  ELSIF OLD.activo AND NOT NEW.activo THEN
    IF ultimo IS NULL AND NEW.fecha_ingreso IS NOT NULL THEN
      INSERT INTO periodo_laboral (trabajador_id, fecha_ingreso, fecha_cese, motivo_cese) VALUES (NEW.id, NEW.fecha_ingreso, NEW.fecha_cese, NEW.motivo_cese);
    ELSIF ultimo IS NOT NULL THEN
      UPDATE periodo_laboral SET fecha_cese = NEW.fecha_cese, motivo_cese = NEW.motivo_cese WHERE id = ultimo;
    END IF;
  ELSIF NEW.fecha_ingreso IS DISTINCT FROM OLD.fecha_ingreso AND NEW.fecha_ingreso IS NOT NULL THEN
    IF ultimo IS NULL THEN
      INSERT INTO periodo_laboral (trabajador_id, fecha_ingreso, fecha_cese, motivo_cese)
      VALUES (NEW.id, NEW.fecha_ingreso, CASE WHEN NEW.activo THEN NULL ELSE NEW.fecha_cese END, CASE WHEN NEW.activo THEN NULL ELSE NEW.motivo_cese END);
    ELSE
      UPDATE periodo_laboral SET fecha_ingreso = NEW.fecha_ingreso WHERE id = ultimo;
    END IF;
  ELSIF NOT NEW.activo AND (NEW.fecha_cese IS DISTINCT FROM OLD.fecha_cese OR NEW.motivo_cese IS DISTINCT FROM OLD.motivo_cese) AND ultimo IS NOT NULL THEN
    UPDATE periodo_laboral SET fecha_cese = NEW.fecha_cese, motivo_cese = NEW.motivo_cese WHERE id = ultimo;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tg_trabajador_baja ON trabajador;
CREATE TRIGGER tg_trabajador_baja BEFORE UPDATE ON trabajador FOR EACH ROW EXECUTE FUNCTION fn_trabajador_baja();
DROP TRIGGER IF EXISTS tg_trabajador_periodo ON trabajador;
CREATE TRIGGER tg_trabajador_periodo AFTER INSERT OR UPDATE ON trabajador FOR EACH ROW EXECUTE FUNCTION fn_trabajador_periodo();

-- Trabajadores registrados antes de v1.2.0: un periodo con su ingreso actual
INSERT INTO periodo_laboral (trabajador_id, fecha_ingreso, fecha_cese, motivo_cese)
SELECT t.id, t.fecha_ingreso, CASE WHEN t.activo THEN NULL ELSE t.fecha_cese END, CASE WHEN t.activo THEN NULL ELSE t.motivo_cese END
  FROM trabajador t
 WHERE t.fecha_ingreso IS NOT NULL AND NOT EXISTS (SELECT 1 FROM periodo_laboral p WHERE p.trabajador_id = t.id);
