'use strict';
// v1.2.0 · Cese y reingreso del trabajador, con su historial de periodos laborales.
// El cese cierra el periodo vigente (fecha y motivo) y lo saca del tareo y de la planilla desde el día siguiente;
// el reingreso abre un periodo nuevo con su propia fecha de ingreso. Los periodos los mantiene la base (schema.sql).
const express = require('express');

const MOTIVOS = ['RENUNCIA', 'TÉRMINO DE OBRA', 'FIN DE CONTRATO', 'DESPIDO', 'ABANDONO DE TRABAJO', 'MUTUO ACUERDO', 'FALLECIMIENTO', 'OTRO'];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const dia = (v) => (v == null ? null : typeof v === 'string' ? v.slice(0, 10) : v.toISOString().slice(0, 10));
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

module.exports = function vinculoRouter(pool, { HttpError, ah }) {
  const r = express.Router();

  async function trabajador(id) {
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'id inválido');
    const { rows: [t] } = await pool.query('SELECT * FROM trabajador WHERE id = $1', [n]);
    if (!t) throw new HttpError(404, 'Trabajador no encontrado');
    return t;
  }
  const fechaValida = (v, campo) => {
    if (!FECHA.test(String(v || '')) || isNaN(Date.parse(v))) throw new HttpError(400, `${campo} debe tener el formato AAAA-MM-DD`);
    return v;
  };

  r.get('/motivos-cese', (_req, res) => res.json(MOTIVOS));

  r.get('/:id/periodos', ah(async (req, res) => {
    const t = await trabajador(req.params.id);
    const { rows } = await pool.query(`SELECT id, fecha_ingreso, fecha_cese, motivo_cese, observacion FROM periodo_laboral
      WHERE trabajador_id = $1 ORDER BY fecha_ingreso DESC`, [t.id]);
    res.json(rows.map((p) => ({ ...p, fecha_ingreso: dia(p.fecha_ingreso), fecha_cese: dia(p.fecha_cese) })));
  }));

  r.post('/:id/cese', ah(async (req, res) => {
    const t = await trabajador(req.params.id);
    const b = req.body || {};
    if (!t.activo) throw new HttpError(409, `El trabajador ya está cesado desde el ${dmy(dia(t.fecha_cese))}`);
    const fecha = fechaValida(b.fecha_cese, 'fecha_cese');
    const motivo = String(b.motivo_cese || '').trim().toUpperCase();
    if (!MOTIVOS.includes(motivo)) throw new HttpError(400, `motivo_cese debe ser uno de: ${MOTIVOS.join(', ')}`);
    const obs = b.observacion == null ? null : String(b.observacion).trim().slice(0, 200) || null;
    const ingreso = dia(t.fecha_ingreso);
    if (ingreso && fecha < ingreso) throw new HttpError(400, `La fecha de cese no puede ser anterior al ingreso (${dmy(ingreso)})`);
    // No puede quedar asistencia ni planilla mensual registrada después del cese
    const { rows: [a] } = await pool.query('SELECT MAX(fecha) AS f FROM asistencia WHERE trabajador_id = $1 AND fecha > $2', [t.id, fecha]);
    if (a.f) throw new HttpError(409, `Tiene tareo registrado después del cese (hasta el ${dmy(dia(a.f))}); corrija el tareo o la fecha de cese`);
    const { rows: [m] } = await pool.query(`SELECT MAX(anio * 100 + mes) AS p FROM boleta_mensual
      WHERE trabajador_id = $1 AND make_date(anio, mes, 1) > $2::date`, [t.id, fecha]);
    if (m.p) throw new HttpError(409, `Tiene planilla mensual registrada después del cese (${String(m.p % 100).padStart(2, '0')}/${Math.floor(m.p / 100)}); anúlela primero`);
    await pool.query('UPDATE trabajador SET activo = FALSE, fecha_cese = $2, motivo_cese = $3 WHERE id = $1', [t.id, fecha, motivo]);
    if (obs) await pool.query(`UPDATE periodo_laboral SET observacion = $2 WHERE id = (SELECT id FROM periodo_laboral WHERE trabajador_id = $1 ORDER BY fecha_ingreso DESC LIMIT 1)`, [t.id, obs]);
    res.json({ ...(await trabajador(t.id)), mensaje: `Cese registrado al ${dmy(fecha)}` });
  }));

  r.post('/:id/reingreso', ah(async (req, res) => {
    const t = await trabajador(req.params.id);
    const b = req.body || {};
    if (t.activo) throw new HttpError(409, 'El trabajador está activo; para reingresarlo primero debe registrarse su cese');
    const fecha = fechaValida(b.fecha_ingreso, 'fecha_ingreso');
    const cese = dia(t.fecha_cese);
    if (cese && fecha <= cese) throw new HttpError(400, `La nueva fecha de ingreso debe ser posterior al cese (${dmy(cese)})`);
    const sets = ['activo = TRUE', 'fecha_ingreso = $2']; const params = [t.id, fecha];
    if (b.obra_id != null && b.obra_id !== '') {
      const { rows: o } = await pool.query('SELECT 1 FROM obra WHERE id = $1 AND activo', [Number(b.obra_id)]);
      if (!o.length) throw new HttpError(400, 'La obra no existe o no está activa');
      params.push(Number(b.obra_id)); sets.push(`obra_id = $${params.length}`);
    }
    await pool.query(`UPDATE trabajador SET ${sets.join(', ')} WHERE id = $1`, params);
    res.json({ ...(await trabajador(t.id)), mensaje: `Reingreso registrado al ${dmy(fecha)}` });
  }));

  // La baja directa (DELETE) se registra como cese de hoy con motivo OTRO; se recomienda usar /cese
  return r;
};
module.exports.MOTIVOS = MOTIVOS;
