'use strict';
const express = require('express');
// Las fechas (DATE) se devuelven como texto AAAA-MM-DD, sin conversión de zona horaria
require('pg').types.setTypeParser(1082, (v) => v);

class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function idParam(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'El id debe ser un entero positivo');
  return id;
}

function text(v, field, max, errors, required = true) {
  if (v === undefined || v === null || String(v).trim() === '') {
    if (required) errors.push(`${field} es obligatorio`);
    return null;
  }
  const s = String(v).trim();
  if (s.length > max) errors.push(`${field} admite como máximo ${max} caracteres`);
  return s;
}

// ---------- validadores ----------
function validarCatalogo(body) {
  const errors = [];
  const nombre = text(body.nombre, 'nombre', 40, errors);
  if (errors.length) throw new HttpError(400, 'Datos inválidos', errors);
  return { nombre: nombre.toUpperCase() };
}

function validarObra(body) {
  const errors = [];
  const o = {
    codigo: text(body.codigo, 'codigo', 20, errors),
    nombre: text(body.nombre, 'nombre', 150, errors),
    direccion: text(body.direccion, 'direccion', 250, errors, false),
    distrito: text(body.distrito, 'distrito', 80, errors, false),
  };
  for (const f of ['hora_ingreso', 'hora_salida', 'hora_salida_sabado', 'almuerzo_inicio', 'almuerzo_fin']) {
    if (body[f] !== undefined) {
      if (!TIME.test(String(body[f]))) errors.push(`${f} debe tener el formato HH:MM`);
      else o[f] = body[f];
    }
  }
  if (body.centro_costo !== undefined) o.centro_costo = text(body.centro_costo, 'centro_costo', 150, errors, false) || null;
  if (body.semana_base !== undefined) {
    const v = body.semana_base;
    if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || new Date(v + 'T12:00:00Z').getUTCDay() !== 1)) errors.push('semana_base debe ser un lunes con el formato AAAA-MM-DD');
    else o.semana_base = v || null;
  }
  if (errors.length) throw new HttpError(400, 'Datos inválidos', errors);
  return o;
}

function validarTrabajador(body) {
  const errors = [];
  const dni = String(body.dni ?? '').trim();
  if (!/^\d{8}$/.test(dni)) errors.push('dni debe tener exactamente 8 dígitos');
  const t = {
    dni,
    apellidos: text(body.apellidos, 'apellidos', 100, errors),
    nombres: text(body.nombres, 'nombres', 100, errors),
  };
  // Sprint 6 · HU18: el empleado (planilla mensual) no tiene categoría ni especialidad de obra
  const tipo = String(body.tipo || 'OBRERO').trim().toUpperCase();
  if (!['OBRERO', 'EMPLEADO'].includes(tipo)) errors.push('tipo debe ser OBRERO o EMPLEADO');
  t.tipo = tipo;
  for (const f of ['categoria_id', 'especialidad_id']) {
    const n = Number(body[f]);
    if (tipo === 'EMPLEADO' && (body[f] === undefined || body[f] === null || body[f] === '')) { t[f] = null; continue; }
    if (!Number.isInteger(n) || n <= 0) errors.push(`${f} es obligatorio y debe ser un entero positivo`);
    else t[f] = n;
  }
  if (tipo === 'EMPLEADO') {
    const sm = Number(body.sueldo_mensual);
    if (!(sm > 0) || sm > 999999) errors.push('sueldo_mensual es obligatorio para el empleado');
    else t.sueldo_mensual = Math.round(sm * 100) / 100;
    t.cargo = text(body.cargo, 'cargo', 80, errors);
    if (t.cargo) t.cargo = t.cargo.toUpperCase();
  } else { t.sueldo_mensual = null; }
  if (body.obra_id !== undefined && body.obra_id !== null) {
    const n = Number(body.obra_id);
    if (!Number.isInteger(n) || n <= 0) errors.push('obra_id debe ser un entero positivo');
    else t.obra_id = n;
  } else t.obra_id = null;
  if (body.categoria_pago_id !== undefined && body.categoria_pago_id !== null && body.categoria_pago_id !== '') {
    const n = Number(body.categoria_pago_id);
    if (!Number.isInteger(n) || n <= 0) errors.push('categoria_pago_id debe ser un entero positivo');
    else t.categoria_pago_id = n;
  } else t.categoria_pago_id = null;
  if (body.fecha_ingreso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.fecha_ingreso) || isNaN(Date.parse(body.fecha_ingreso)))
      errors.push('fecha_ingreso debe tener el formato AAAA-MM-DD');
    else t.fecha_ingreso = body.fecha_ingreso;
  } else t.fecha_ingreso = null;
  // Datos de la boleta (opcionales): solo se actualizan si vienen en la petición
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  if (has('fecha_nacimiento')) {
    const v = body.fecha_nacimiento;
    if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v)))) errors.push('fecha_nacimiento debe tener el formato AAAA-MM-DD');
    else t.fecha_nacimiento = v || null;
  }
  for (const [k, max] of [['banco', 40], ['cuenta_bancaria', 30], ['cuspp', 20]]) {
    if (!has(k)) continue;
    const v = body[k] == null ? '' : String(body[k]).trim();
    if (v.length > max) errors.push(`${k} admite como máximo ${max} caracteres`);
    else t[k] = v ? v.toUpperCase() : null;
  }
  if (has('cci')) {
    const v = body.cci == null ? '' : String(body.cci).replace(/\s+/g, '');
    if (v && !/^\d{20}$/.test(v)) errors.push('cci debe tener 20 dígitos');
    else t.cci = v || null;
  }
  if (has('afiliacion')) {
    const v = String(body.afiliacion || 'ONP').trim().toUpperCase();
    if (!/^(ONP|AFP [A-Z ]{2,15})$/.test(v)) errors.push('afiliacion debe ser ONP o el nombre de la AFP');
    else t.afiliacion = v;
  }
  if (has('comision_afp')) {
    const v = String(body.comision_afp || 'MIXTA').toUpperCase();
    if (!['MIXTA', 'FLUJO'].includes(v)) errors.push('comision_afp debe ser MIXTA o FLUJO'); else t.comision_afp = v;
  }
  if (has('asignacion_familiar')) t.asignacion_familiar = body.asignacion_familiar === true || body.asignacion_familiar === 'true';
  if (has('sexo')) {
    const v = String(body.sexo || '').toUpperCase();
    if (v && !['M', 'F'].includes(v)) errors.push('sexo debe ser M o F'); else t.sexo = v || null;
  }
  if (has('estado_civil')) {
    const v = String(body.estado_civil || '').toUpperCase();
    if (v && !['SOLTERO', 'CASADO', 'CONVIVIENTE', 'DIVORCIADO', 'VIUDO'].includes(v)) errors.push('estado_civil no es válido'); else t.estado_civil = v || null;
  }
  if (has('correo')) {
    const v = String(body.correo || '').trim().toLowerCase();
    if (v && (v.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) errors.push('correo no es válido'); else t.correo = v || null;
  }
  if (has('celular')) {
    const v = String(body.celular || '').replace(/[\s-]/g, '');
    if (v && !/^\+?\d{6,15}$/.test(v)) errors.push('celular no es válido'); else t.celular = v || null;
  }
  if (has('pais_nacimiento')) {
    const v = String(body.pais_nacimiento || 'PERU').trim().toUpperCase();
    if (v.length > 60) errors.push('pais_nacimiento admite como máximo 60 caracteres'); else t.pais_nacimiento = v || 'PERU';
  }
  if (t.apellidos) t.apellidos = t.apellidos.toUpperCase();
  if (t.nombres) t.nombres = t.nombres.toUpperCase();
  if (errors.length) throw new HttpError(400, 'Datos inválidos', errors);
  return t;
}

// ---------- CRUD genérico ----------
function crud(pool, table, validar, { order = 'id', filters = () => ({ where: [], params: [] }), select } = {}) {
  const r = express.Router();
  const sel = select || `SELECT * FROM ${table}`;

  r.get('/', ah(async (req, res) => {
    const { where, params } = filters(req.query);
    if (req.query.activo !== undefined) {
      params.push(req.query.activo !== 'false');
      where.push(`${table}.activo = $${params.length}`);
    }
    const sql = `${sel}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`;
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  }));

  r.get('/:id', ah(async (req, res) => {
    const { rows } = await pool.query(`${sel} WHERE ${table}.id = $1`, [idParam(req)]);
    if (!rows.length) throw new HttpError(404, `No existe ${table} con ese id`);
    res.json(rows[0]);
  }));

  r.post('/', ah(async (req, res) => {
    const data = validar(req.body || {});
    const cols = Object.keys(data);
    const { rows } = await pool.query(
      `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`,
      cols.map((c) => data[c]));
    res.status(201).json(rows[0]);
  }));

  r.put('/:id', ah(async (req, res) => {
    const id = idParam(req);
    const data = validar(req.body || {});
    const cols = Object.keys(data);
    const { rows } = await pool.query(
      `UPDATE ${table} SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')} WHERE id = $${cols.length + 1} RETURNING *`,
      [...cols.map((c) => data[c]), id]);
    if (!rows.length) throw new HttpError(404, `No existe ${table} con ese id`);
    res.json(rows[0]);
  }));

  // Baja lógica: se conserva el histórico para planillas ya emitidas
  r.delete('/:id', ah(async (req, res) => {
    const { rows } = await pool.query(`UPDATE ${table} SET activo = FALSE WHERE id = $1 RETURNING *`, [idParam(req)]);
    if (!rows.length) throw new HttpError(404, `No existe ${table} con ese id`);
    res.json(rows[0]);
  }));

  return r;
}

function createApp(pool, { staticDir } = {}) {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  // HU14 · Toda la API exige sesión; cada rol tiene sus permisos
  const auth = require('./auth')(pool, { HttpError, ah });
  app.use(auth.exigir);
  app.use('/api/auth', auth.rutas);
  app.use('/api/usuarios', auth.usuarios);

  app.get('/api/salud', ah(async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ estado: 'ok', servicio: 'cpad-api', version: '1.2.0' });
  }));

  app.use('/api/categorias', crud(pool, 'categoria', validarCatalogo, { order: 'nombre' }));
  app.use('/api/especialidades', crud(pool, 'especialidad', validarCatalogo, { order: 'nombre' }));
  app.use('/api/obras', crud(pool, 'obra', validarObra, { order: 'codigo' }));

  const trabajadores = express.Router();
  trabajadores.get('/dni/:dni', ah(async (req, res) => {
    if (!/^\d{8}$/.test(req.params.dni)) throw new HttpError(400, 'dni debe tener exactamente 8 dígitos');
    const { rows } = await pool.query(`${SEL_TRAB} WHERE trabajador.dni = $1`, [req.params.dni]);
    if (!rows.length) throw new HttpError(404, 'No existe un trabajador con ese DNI');
    res.json(rows[0]);
  }));
  // Carga masiva del padrón: todo o nada, con reporte de errores por fila
  trabajadores.post('/lote', ah(async (req, res) => {
    const filas = req.body && req.body.trabajadores;
    if (!Array.isArray(filas) || filas.length === 0) throw new HttpError(400, 'Se requiere la lista "trabajadores" con al menos una fila');
    if (filas.length > 500) throw new HttpError(400, 'El lote admite como máximo 500 filas');
    const mapa = async (tabla, col) => new Map((await pool.query(`SELECT id, ${col} AS k FROM ${tabla} WHERE activo`)).rows.map((r) => [r.k, r.id]));
    const [cats, esps, obras] = await Promise.all([mapa('categoria', 'nombre'), mapa('especialidad', 'nombre'), mapa('obra', 'codigo')]);
    const existentes = new Set((await pool.query('SELECT dni FROM trabajador')).rows.map((r) => r.dni));
    const vistos = new Set(); const errores = []; const validos = [];
    filas.forEach((f, i) => {
      const errs = []; const fila = i + 1; const b = { ...(f || {}) };
      const up = (v) => String(v ?? '').trim().toUpperCase();
      if (b.categoria !== undefined) { b.categoria_id = cats.get(up(b.categoria)) || (['AYUDANTE', 'PEÓN'].includes(up(b.categoria)) ? cats.get('PEON') : undefined); if (!b.categoria_id) errs.push(`categoria "${b.categoria}" no existe`); }
      if (b.especialidad !== undefined) { b.especialidad_id = esps.get(up(b.especialidad)); if (!b.especialidad_id) errs.push(`especialidad "${b.especialidad}" no existe`); }
      if (b.obra !== undefined && b.obra !== null && b.obra !== '') { b.obra_id = obras.get(String(b.obra).trim()); if (!b.obra_id) errs.push(`obra "${b.obra}" no existe`); }
      let t = null;
      if (!errs.length) { try { t = validarTrabajador(b); } catch (e) { errs.push(...(e.details || [e.message])); } }
      const dni = String(b.dni ?? '').trim();
      if (vistos.has(dni)) errs.push('dni repetido dentro del lote');
      if (existentes.has(dni)) errs.push('dni ya registrado');
      vistos.add(dni);
      if (errs.length) errores.push({ fila, dni, errores: errs }); else validos.push(t);
    });
    if (errores.length) return res.status(400).json({ error: 'El lote contiene errores; no se registró ninguna fila', insertados: 0, errores });
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      for (const t of validos) {
        await cx.query(`INSERT INTO trabajador (dni, apellidos, nombres, categoria_id, especialidad_id, obra_id, fecha_ingreso,
            fecha_nacimiento, banco, cuenta_bancaria, afiliacion, cuspp) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11,'ONP'),$12)`,
          [t.dni, t.apellidos, t.nombres, t.categoria_id, t.especialidad_id, t.obra_id, t.fecha_ingreso,
            t.fecha_nacimiento || null, t.banco || null, t.cuenta_bancaria || null, t.afiliacion || null, t.cuspp || null]);
      }
      await cx.query('COMMIT');
    } catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
    res.status(201).json({ insertados: validos.length });
  }));
  trabajadores.use(require('./vinculo')(pool, { HttpError, ah }));
  trabajadores.use(crud(pool, 'trabajador', validarTrabajador, {
    order: 'trabajador.apellidos, trabajador.nombres',
    select: SEL_TRAB,
    filters: (q) => {
      const where = [], params = [];
      if (q.tipo) { params.push(String(q.tipo).toUpperCase()); where.push(`trabajador.tipo = $${params.length}`); }
      for (const f of ['obra_id', 'categoria_id', 'especialidad_id']) {
        if (q[f] !== undefined) { params.push(Number(q[f])); where.push(`trabajador.${f} = $${params.length}`); }
      }
      if (q.q) {
        params.push(`%${String(q.q).toUpperCase()}%`);
        where.push(`(trabajador.apellidos || ' ' || trabajador.nombres LIKE $${params.length} OR trabajador.dni LIKE $${params.length})`);
      }
      return { where, params };
    },
  }));
  app.use('/api/trabajadores', trabajadores);
  const asistencias = require('./asistencia')(pool, { HttpError, ah });
  app.use('/api/asistencias', asistencias);
  const planillas = require('./planilla')(pool, { HttpError, ah, resumenSemana: asistencias.resumenSemana, obraActiva: asistencias.obraActiva });
  app.use('/api/importaciones/trabajadores', require('./carga-trabajadores')(pool, { HttpError, ah, validarTrabajador }));
  app.use('/api/importaciones', require('./importacion')(pool, { HttpError, ah, planillas }));
  app.use('/api/planillas', planillas);
  app.use('/api/empleados', require('./empleados')(pool, { HttpError, ah }));
  app.use('/api/seguros', require('./seguros')(pool, { HttpError, ah }));

  // En la beta, la misma aplicación sirve la interfaz web ya compilada
  if (staticDir) {
    const path = require('node:path');
    app.use(express.static(staticDir));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }
  app.use((_req, _res, next) => next(new HttpError(404, 'Ruta no encontrada')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON mal formado' });
    if (err.code === '23505') return res.status(409).json({ error: 'Registro duplicado', detalle: err.detail });
    if (err.code === '23503') return res.status(409).json({ error: 'Referencia inexistente', detalle: err.detail });
    if (err.code === '23514') return res.status(400).json({ error: 'Restricción de datos incumplida', detalle: err.constraint });
    const status = err.status || 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Error interno' : err.message, ...(err.details ? { detalles: err.details } : {}) });
  });
  return app;
}

const SEL_TRAB = `SELECT trabajador.*, categoria.nombre AS categoria, especialidad.nombre AS especialidad, obra.codigo AS obra
  FROM trabajador
  LEFT JOIN categoria ON categoria.id = trabajador.categoria_id
  LEFT JOIN especialidad ON especialidad.id = trabajador.especialidad_id
  LEFT JOIN obra ON obra.id = trabajador.obra_id`;

module.exports = { createApp, HttpError };
