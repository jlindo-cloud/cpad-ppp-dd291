'use strict';
// Sprint 6 · HU18: planilla mensual de empleados (régimen general, D. Leg. 728).
// Remuneración mensual, asignación familiar, gratificaciones de julio y diciembre con la bonificación
// extraordinaria (Leyes 27735 y 30334), AFP u ONP, EsSalud y la retención de renta de 5ta categoría
// según el art. 40 del Reglamento de la Ley del Impuesto a la Renta. Todo se calcula en céntimos.
const express = require('express');
const { generarBoletasMensuales } = require('./boleta-mensual-pdf');

const c = (soles) => Math.round(Number(soles || 0) * 100);
const s = (cent) => Math.round(cent) / 100;
const red = (v) => Math.floor(v + 0.5);
const pctDe = (base, p) => red((base * Number(p)) / 100);
const TRAMOS = [[5, 8], [20, 14], [35, 17], [45, 20], [Infinity, 30]]; // límites en UIT y tasa
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const diasDelMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const finDeMes = (a, m) => `${a}-${String(m).padStart(2, '0')}-${String(diasDelMes(a, m)).padStart(2, '0')}`;

function impuestoAnual(brutaCent, uit) {
  const neta = brutaCent - c(7 * uit);
  if (neta <= 0) return 0;
  let imp = 0; let piso = 0;
  for (const [hasta, tasa] of TRAMOS) {
    const techo = hasta === Infinity ? Infinity : c(hasta * uit);
    const tramo = Math.min(neta - piso, techo - piso);
    if (tramo <= 0) break;
    imp += (tramo * tasa) / 100; piso = techo;
  }
  return red(imp);
}

/** Retención del mes según los cortes del art. 40: ene-mar ÷12, abr ÷9, may-jul ÷8, ago ÷5, set-nov ÷4, dic regulariza. */
function retencionDelMes(mes, impuesto, previas) {
  if (impuesto <= 0) return 0;
  const suma = (k) => previas.slice(0, k).reduce((a, b) => a + b, 0);
  let r;
  if (mes <= 3) r = impuesto / 12;
  else if (mes === 4) r = (impuesto - suma(3)) / 9;
  else if (mes <= 7) r = (impuesto - suma(4)) / 8;
  else if (mes === 8) r = (impuesto - suma(7)) / 5;
  else if (mes <= 11) r = (impuesto - suma(8)) / 4;
  else r = impuesto - suma(11);
  return Math.max(0, red(r));
}

/** Meses completos laborados en el semestre que paga la gratificación (ene-jun para julio, jul-dic para diciembre). */
function mesesGratificacion(anio, mes, fechaIngreso) {
  const inicio = mes === 7 ? 1 : 7;
  if (!fechaIngreso) return 6;
  const [ai, mi, di] = fechaIngreso.split('-').map(Number);
  if (ai < anio || (ai === anio && mi < inicio) || (ai === anio && mi === inicio && di === 1)) return 6;
  if (ai > anio) return 0;
  const primerMesCompleto = di === 1 ? mi : mi + 1;
  return Math.max(0, Math.min(6, inicio + 6 - primerMesCompleto));
}

/** Mes desde el que el empleado trabaja en el año (1 si ingresó antes). 13 si aún no ingresa. */
function mesInicio(anio, fechaIngreso) {
  if (!fechaIngreso) return 1;
  const [ai, mi] = fechaIngreso.split('-').map(Number);
  if (ai < anio) return 1;
  if (ai > anio) return 13;
  return mi;
}

/**
 * Calcula la boleta del mes de un empleado.
 * e: trabajador (sueldo_mensual, asignacion_familiar, afiliacion, comision_afp, fecha_ingreso)
 * p: parámetros vigentes del mes; tasa: tasas de su AFP (null si es ONP)
 * previos: { [mes]: { ingresos, quinta } } en céntimos, de las boletas ya registradas del año
 * pIniciales: parámetros de cada mes previo (para la asignación familiar), opcional
 */
function calcularMes(e, { anio, mes, p, tasa, previos = {}, ajuste = {} }) {
  const sueldo = c(e.sueldo_mensual);
  const asig = e.asignacion_familiar ? pctDe(c(p.rmv), p.pct_asig_familiar) : 0;
  const rem = sueldo + asig;                       // remuneración computable mensual
  const faltas = Number(ajuste.dias_no_laborados) || 0;
  // Si ingresó dentro del mes, solo se pagan los días desde su ingreso (mes comercial de 30 días)
  const dm = diasDelMes(anio, mes);
  const ingresoEnMes = e.fecha_ingreso && Number(e.fecha_ingreso.slice(0, 4)) === anio && Number(e.fecha_ingreso.slice(5, 7)) === mes;
  // Si cesó dentro del mes, solo hasta el día de su cese
  const ceseEnMes = !e.activo && e.fecha_cese && Number(e.fecha_cese.slice(0, 4)) === anio && Number(e.fecha_cese.slice(5, 7)) === mes;
  const primerDia = ingresoEnMes ? Number(e.fecha_ingreso.slice(8, 10)) : 1;
  const ultimoDia = ceseEnMes ? Number(e.fecha_cese.slice(8, 10)) : dm;
  const diasCalendario = ultimoDia - primerDia + 1;
  const diasPagables = ingresoEnMes || ceseEnMes ? Math.min(30, diasCalendario) : 30;
  const basico = Math.max(0, red((sueldo * (diasPagables - faltas)) / 30));
  const gratiDe = (m) => ((m === 7 || m === 12) ? red((rem * mesesGratificacion(anio, m, e.fecha_ingreso)) / 6) : 0);
  const grati = gratiDe(mes);
  const bonif = pctDe(grati, p.pct_bonif_extra);
  const ingresos = basico + asig + grati + bonif;

  // Renta de 5ta: lo percibido y retenido en los meses previos del año (registrado o, si no hay boleta, estimado)
  const desde = mesInicio(anio, e.fecha_ingreso);
  const ing = []; const ret = []; let estimado = false;
  const proyeccion = (m, ingresoMes, ingresosPrevios) => {
    let futuro = 0;
    for (let k = m + 1; k <= 12; k++) { const g = gratiDe(k); futuro += rem + g + pctDe(g, p.pct_bonif_extra); }
    return ingresosPrevios + ingresoMes + futuro;
  };
  for (let m = 1; m < mes; m++) {
    if (previos[m]) { ing.push(previos[m].ingresos); ret.push(previos[m].quinta); continue; }
    if (m < desde) { ing.push(0); ret.push(0); continue; }
    estimado = true;
    const g = gratiDe(m); const im = rem + g + pctDe(g, p.pct_bonif_extra);
    const imp = impuestoAnual(proyeccion(m, im, ing.reduce((a, b) => a + b, 0)), p.uit);
    ing.push(im); ret.push(retencionDelMes(m, imp, ret));
  }
  const percibido = ing.reduce((a, b) => a + b, 0);
  const proyectado = proyeccion(mes, ingresos, percibido);
  const impuesto = impuestoAnual(proyectado, p.uit);
  const quinta = retencionDelMes(mes, impuesto, ret);

  // Pensiones y salud: afectos el básico y la asignación familiar (la gratificación y la bonificación no)
  const afecto = basico + asig;
  const esOnp = e.afiliacion === 'ONP';
  const aporte = esOnp ? 0 : pctDe(afecto, tasa.aporte);
  const prima = esOnp ? 0 : pctDe(Math.min(afecto, c(tasa.rma)), tasa.prima);
  const comision = !esOnp && e.comision_afp === 'FLUJO' ? pctDe(afecto, tasa.comision_flujo) : 0;
  const onp = esOnp ? pctDe(afecto, p.pct_onp) : 0;
  const adelanto = c(ajuste.adelanto);
  const totalDesc = aporte + prima + comision + onp + quinta + adelanto;
  const essalud = afecto > 0 ? pctDe(Math.max(afecto, c(p.rmv)), p.pct_essalud) : 0;

  return {
    trabajador_id: e.id,
    periodo: { anio, mes, dias_mes: dm, dias_laborados: Math.max(0, diasCalendario - faltas), dias_no_laborados: faltas },
    remuneracion_mensual: s(rem),
    ingresos: { basico: s(basico), asig_familiar: s(asig), gratificacion: s(grati), bonif_extra: s(bonif), total: s(ingresos) },
    descuentos: { aporte: s(aporte), prima: s(prima), comision: s(comision), onp: s(onp), quinta: s(quinta), adelanto: s(adelanto), total: s(totalDesc) },
    aportes: { essalud: s(essalud), total: s(essalud) },
    neto: s(ingresos - totalDesc),
    tasas: esOnp ? { onp: Number(p.pct_onp) } : { aporte: Number(tasa.aporte), prima: Number(tasa.prima), comision_flujo: Number(tasa.comision_flujo) },
    quinta: { proyectado: s(proyectado), impuesto: s(impuesto), retenido_antes: s(ret.reduce((a, b) => a + b, 0)), estimado },
    _cent: { ingresos, quinta },
  };
}

module.exports = function empleados(pool, { HttpError, ah }) {
  const r = express.Router();

  function periodo(q) {
    const anio = Number(q.anio); const mes = Number(q.mes);
    if (!Number.isInteger(anio) || anio < 2020 || anio > 2100) throw new HttpError(400, 'anio debe ser un año válido');
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) throw new HttpError(400, 'mes debe estar entre 1 y 12');
    return { anio, mes };
  }

  async function parametros(anio, mes) {
    const fin = finDeMes(anio, mes);
    const { rows: [p] } = await pool.query('SELECT * FROM parametro_empleado WHERE vigente_desde <= $1 ORDER BY vigente_desde DESC LIMIT 1', [fin]);
    if (!p) throw new HttpError(409, `No hay parámetros (UIT y RMV) vigentes para ${MESES[mes - 1]} de ${anio}`);
    const { rows: tasas } = await pool.query(`SELECT DISTINCT ON (afp) * FROM tasa_afp WHERE vigente_desde <= $1 ORDER BY afp, vigente_desde DESC`, [fin]);
    return { p, tasas: new Map(tasas.map((t) => [t.afp, t])) };
  }

  async function empleadosDelMes(anio, mes) {
    const inicio = `${anio}-${String(mes).padStart(2, '0')}-01`;
    const { rows } = await pool.query(`SELECT * FROM trabajador WHERE tipo = 'EMPLEADO' AND (activo OR fecha_cese >= $2)
      AND (fecha_ingreso IS NULL OR fecha_ingreso <= $1) ORDER BY apellidos, nombres`, [finDeMes(anio, mes), inicio]);
    return rows;
  }

  const ficha = (e) => ({
    id: e.id, dni: e.dni, apellidos: e.apellidos, nombres: e.nombres, cargo: e.cargo, fecha_ingreso: e.fecha_ingreso,
    fecha_nacimiento: e.fecha_nacimiento, banco: e.banco, cuenta_bancaria: e.cuenta_bancaria, cuspp: e.cuspp,
    afiliacion: e.afiliacion, comision_afp: e.comision_afp,
  });

  /** Calcula la planilla del mes (sin registrarla). */
  async function calcular(anio, mes) {
    const { p, tasas } = await parametros(anio, mes);
    const emps = await empleadosDelMes(anio, mes);
    const { rows: ajustes } = await pool.query('SELECT * FROM ajuste_mensual WHERE anio = $1 AND mes = $2', [anio, mes]);
    const aj = new Map(ajustes.map((a) => [a.trabajador_id, a]));
    const { rows: prev } = await pool.query('SELECT mes, trabajador_id, datos FROM boleta_mensual WHERE anio = $1 AND mes < $2', [anio, mes]);
    const boletas = []; const observaciones = [];
    for (const e of emps) {
      const afp = e.afiliacion === 'ONP' ? null : e.afiliacion.replace(/^AFP\s+/, '');
      const tasa = afp ? tasas.get(afp) : null;
      if (afp && !tasa) { observaciones.push({ trabajador_id: e.id, nombre: `${e.apellidos}, ${e.nombres}`, error: `No hay tasas SBS de ${e.afiliacion} para el periodo` }); continue; }
      const previos = {};
      for (const b of prev.filter((x) => x.trabajador_id === e.id)) previos[b.mes] = { ingresos: c(b.datos.ingresos.total), quinta: c(b.datos.descuentos.quinta) };
      const a = aj.get(e.id) || {};
      const b = calcularMes(e, { anio, mes, p, tasa, previos, ajuste: a });
      delete b._cent;
      boletas.push({ ...b, trabajador: ficha(e) });
    }
    const tot = (f) => s(boletas.reduce((acc, b) => acc + c(f(b)), 0));
    return {
      anio, mes, registrado: false, boletas, observaciones,
      totales: { ingresos: tot((b) => b.ingresos.total), descuentos: tot((b) => b.descuentos.total), neto: tot((b) => b.neto), essalud: tot((b) => b.aportes.essalud) },
    };
  }

  async function registrada(anio, mes) {
    const { rows: [reg] } = await pool.query('SELECT * FROM planilla_mensual WHERE anio = $1 AND mes = $2', [anio, mes]);
    if (!reg) return null;
    const { rows } = await pool.query(`SELECT b.datos FROM boleta_mensual b JOIN trabajador t ON t.id = b.trabajador_id
      WHERE b.anio = $1 AND b.mes = $2 ORDER BY t.apellidos, t.nombres`, [anio, mes]);
    const boletas = rows.map((x) => x.datos);
    const tot = (f) => s(boletas.reduce((acc, b) => acc + c(f(b)), 0));
    return {
      anio, mes, registrado: true, registrado_en: reg.registrado_en, registrado_por: reg.registrado_por, empresa: reg.empresa, boletas, observaciones: [],
      totales: { ingresos: tot((b) => b.ingresos.total), descuentos: tot((b) => b.descuentos.total), neto: tot((b) => b.neto), essalud: tot((b) => b.aportes.essalud) },
    };
  }

  r.get('/planilla', ah(async (req, res) => {
    const { anio, mes } = periodo(req.query);
    res.json((await registrada(anio, mes)) || (await calcular(anio, mes)));
  }));

  r.put('/ajustes', ah(async (req, res) => {
    const b = req.body || {};
    const { anio, mes } = periodo(b);
    const id = Number(b.trabajador_id);
    const dias = Number(b.dias_no_laborados ?? 0); const adel = Number(b.adelanto ?? 0);
    const errores = [];
    if (!Number.isInteger(id) || id <= 0) errores.push('trabajador_id es obligatorio');
    if (!Number.isInteger(dias) || dias < 0 || dias > 30) errores.push('dias_no_laborados debe estar entre 0 y 30');
    if (!(adel >= 0)) errores.push('adelanto no puede ser negativo');
    if (errores.length) throw new HttpError(400, 'Datos inválidos', errores);
    if (await registrada(anio, mes)) throw new HttpError(409, 'La planilla del mes ya está registrada; anúlala para cambiar los ajustes');
    const { rows: [e] } = await pool.query(`SELECT id FROM trabajador WHERE id = $1 AND tipo = 'EMPLEADO'`, [id]);
    if (!e) throw new HttpError(404, 'No existe un empleado con ese id');
    await pool.query(`INSERT INTO ajuste_mensual (anio, mes, trabajador_id, dias_no_laborados, adelanto) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (anio, mes, trabajador_id) DO UPDATE SET dias_no_laborados = EXCLUDED.dias_no_laborados, adelanto = EXCLUDED.adelanto`, [anio, mes, id, dias, adel]);
    res.json({ anio, mes, trabajador_id: id, dias_no_laborados: dias, adelanto: adel });
  }));

  r.post('/planilla/registro', ah(async (req, res) => {
    const { anio, mes } = periodo(req.body || {});
    if (await registrada(anio, mes)) throw new HttpError(409, `La planilla de ${MESES[mes - 1]} de ${anio} ya está registrada`);
    const calc = await calcular(anio, mes);
    if (calc.observaciones.length) throw new HttpError(409, 'Hay empleados que no se pueden calcular', calc.observaciones.map((o) => `${o.nombre}: ${o.error}`));
    if (!calc.boletas.length) throw new HttpError(409, 'No hay empleados activos en el periodo');
    const { rows: [empresa] } = await pool.query('SELECT razon_social, ruc, direccion, representante, cargo_representante FROM empresa WHERE id = 1');
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      await cx.query('INSERT INTO planilla_mensual (anio, mes, empresa, registrado_por) VALUES ($1,$2,$3,$4)', [anio, mes, empresa, req.usuario?.usuario || null]);
      for (const b of calc.boletas) {
        await cx.query('INSERT INTO boleta_mensual (anio, mes, trabajador_id, neto, datos) VALUES ($1,$2,$3,$4,$5)', [anio, mes, b.trabajador_id, b.neto, b]);
      }
      await cx.query('COMMIT');
    } catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
    res.status(201).json(await registrada(anio, mes));
  }));

  r.delete('/planilla/registro', ah(async (req, res) => {
    const { anio, mes } = periodo(req.query);
    const { rows: [sig] } = await pool.query('SELECT mes FROM planilla_mensual WHERE anio = $1 AND mes > $2 LIMIT 1', [anio, mes]);
    if (sig) throw new HttpError(409, 'Primero anula los meses posteriores: la retención de 5ta de esos meses depende de este');
    const { rowCount } = await pool.query('DELETE FROM planilla_mensual WHERE anio = $1 AND mes = $2', [anio, mes]);
    if (!rowCount) throw new HttpError(404, 'La planilla del mes no está registrada');
    res.json({ anulado: true, anio, mes });
  }));

  r.get('/historial', ah(async (_req, res) => {
    const { rows } = await pool.query(`SELECT p.anio, p.mes, p.registrado_en, p.registrado_por, count(b.*)::int AS empleados,
        COALESCE(sum(b.neto), 0)::float AS neto
      FROM planilla_mensual p LEFT JOIN boleta_mensual b USING (anio, mes) GROUP BY p.anio, p.mes ORDER BY p.anio DESC, p.mes DESC`);
    res.json(rows);
  }));

  r.get('/planilla/pdf', ah(async (req, res) => {
    const { anio, mes } = periodo(req.query);
    const reg = await registrada(anio, mes);
    const pl = reg || (await calcular(anio, mes));
    let boletas = pl.boletas;
    if (req.query.trabajador_id) boletas = boletas.filter((b) => String(b.trabajador_id) === String(req.query.trabajador_id));
    if (!boletas.length) throw new HttpError(404, 'No hay boletas para ese periodo');
    const empresa = reg ? reg.empresa : (await pool.query('SELECT * FROM empresa WHERE id = 1')).rows[0];
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="boletas_${anio}-${String(mes).padStart(2, '0')}.pdf"`);
    generarBoletasMensuales(res, empresa, boletas, { borrador: !reg });
  }));

  return r;
};

module.exports.calcularMes = calcularMes;
module.exports.impuestoAnual = impuestoAnual;
module.exports.mesesGratificacion = mesesGratificacion;
