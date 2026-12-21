'use strict';
// Sprint 6 · HU17: tramas de afiliación del SCTR y del seguro Vida Ley, para la renovación de la póliza
// (todo el personal activo) y para la inclusión de personal nuevo (ingresos en un rango de fechas).
// Las columnas y su orden replican los formatos que entrega la aseguradora a la empresa.
const express = require('express');
const ExcelJS = require('exceljs');

const MOVIMIENTOS = { RENOVACION: 'Renovación', INCLUSION: 'Inclusión' };
const PARTICULAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'SAN', 'SANTA', 'VDA', 'VDA.']);
const fecha = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const capital = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');

/** Separa «DE LA CRUZ QUISPE» en paterno «DE LA CRUZ» y materno «QUISPE». */
function separarApellidos(apellidos) {
  const p = String(apellidos || '').trim().split(/\s+/).filter(Boolean);
  const paterno = [];
  while (p.length && PARTICULAS.has(p[0])) paterno.push(p.shift());
  if (p.length) paterno.push(p.shift());
  return { paterno: paterno.join(' '), materno: p.join(' ') };
}

module.exports = function seguros(pool, { HttpError, ah }) {
  const r = express.Router();

  function opciones(q) {
    const tipo = String(q.tipo || '').toUpperCase();
    const movimiento = String(q.movimiento || '').toUpperCase();
    const personal = String(q.personal || (tipo === 'VIDALEY' ? 'EMPLEADO' : 'TODOS')).toUpperCase();
    const remuneracion = String(q.remuneracion || 'PLANILLA').toUpperCase();
    const errores = [];
    if (!['VIDALEY', 'SCTR'].includes(tipo)) errores.push('tipo debe ser VIDALEY o SCTR');
    if (!MOVIMIENTOS[movimiento]) errores.push('movimiento debe ser RENOVACION o INCLUSION');
    if (!['EMPLEADO', 'OBRERO', 'TODOS'].includes(personal)) errores.push('personal debe ser EMPLEADO, OBRERO o TODOS');
    if (!['PLANILLA', 'FIJA'].includes(remuneracion)) errores.push('remuneracion debe ser PLANILLA o FIJA');
    const monto = Number(q.monto);
    if (remuneracion === 'FIJA' && !(monto > 0)) errores.push('monto es obligatorio con remuneración fija');
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    if (movimiento === 'INCLUSION' && !iso.test(q.desde || '')) errores.push('desde es obligatorio para la inclusión (AAAA-MM-DD)');
    if (q.hasta && !iso.test(q.hasta)) errores.push('hasta debe tener el formato AAAA-MM-DD');
    const riesgo = String(q.riesgo || 'Medio Riesgo');
    if (!['Bajo Riesgo', 'Medio Riesgo', 'Alto Riesgo'].includes(riesgo)) errores.push('riesgo debe ser Bajo Riesgo, Medio Riesgo o Alto Riesgo');
    if (errores.length) throw new HttpError(400, 'Datos inválidos', errores);
    return { tipo, movimiento, personal, remuneracion, monto, desde: q.desde, hasta: q.hasta, riesgo, sede: String(q.sede || 'Principal') };
  }

  async function filas(o) {
    const where = ['t.activo']; const params = [];
    if (o.personal !== 'TODOS') { params.push(o.personal); where.push(`t.tipo = $${params.length}`); }
    if (o.movimiento === 'INCLUSION') {
      params.push(o.desde); where.push(`t.fecha_ingreso >= $${params.length}`);
      if (o.hasta) { params.push(o.hasta); where.push(`t.fecha_ingreso <= $${params.length}`); }
    }
    // Sueldo de planilla: el mensual del empleado; para el obrero, su sueldo semanal × 52 ÷ 12
    const { rows } = await pool.query(`SELECT t.*, (SELECT g.sueldo_semanal FROM pago_categoria g
          WHERE g.categoria_id = COALESCE(t.categoria_pago_id, t.categoria_id) AND g.vigente_desde <= CURRENT_DATE
          ORDER BY g.vigente_desde DESC LIMIT 1) AS sueldo_semanal
        FROM trabajador t WHERE ${where.join(' AND ')} ORDER BY t.apellidos, t.nombres`, params);
    const faltantes = [];
    const lista = rows.map((t) => {
      const { paterno, materno } = separarApellidos(t.apellidos);
      const sueldo = o.remuneracion === 'FIJA' ? o.monto
        : t.tipo === 'EMPLEADO' ? Number(t.sueldo_mensual) : t.sueldo_semanal ? Math.round((Number(t.sueldo_semanal) * 52 / 12) * 100) / 100 : null;
      const falta = [];
      if (!t.sexo) falta.push('sexo');
      if (!t.fecha_nacimiento) falta.push('fecha de nacimiento');
      if (!sueldo) falta.push('sueldo');
      if (o.tipo === 'SCTR' && !t.estado_civil) falta.push('estado civil');
      if (falta.length) faltantes.push({ id: t.id, nombre: `${t.apellidos}, ${t.nombres}`, dni: t.dni, faltan: falta });
      return { t, paterno, materno, sueldo };
    });
    return { lista, faltantes };
  }

  function libroVidaLey(empresa, lista, o) {
    const wb = new ExcelJS.Workbook(); wb.creator = 'CPAD';
    const ws = wb.addWorksheet('Trama');
    const morado = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2B0D61' } };
    const blanco = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri', size: 11 };
    [['Contratante', empresa.razon_social], ['RUC', empresa.ruc], ['Moneda', '']].forEach(([k, v], i) => {
      const fila = 6 + i;
      Object.assign(ws.getCell(`B${fila}`), { value: k, fill: morado, font: blanco });
      ws.mergeCells(`C${fila}:D${fila}`); ws.getCell(`C${fila}`).value = v;
    });
    ws.getCell('B9').value = '(*) campos no obligatorios';
    const titulos = ['Tipo de documento', 'N° Documento', 'Apellido Paterno', 'Apellido Materno', 'Nombres', 'Sexo', 'Fecha Nac.', 'Tipo de Trabajador',
      'Sueldo Bruto', 'Corre electrónico', 'Celular', 'Sede (*)', 'Tipo de Movimiento (*)', 'País de Nacimiento(*)'];
    titulos.forEach((t, i) => {
      const cel = ws.getRow(12).getCell(i + 2);
      Object.assign(cel, { value: t, fill: morado, font: { ...blanco, bold: false }, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } });
    });
    ws.getRow(12).height = 30;
    [23.4, 15, 16.3, 17.3, 24.7, 11, 14, 18, 14, 26.6, 14, 13, 13, 13].forEach((w, i) => { ws.getColumn(i + 2).width = w; });
    lista.forEach(({ t, paterno, materno, sueldo }, k) => {
      const row = ws.getRow(13 + k);
      [ 'DNI'.padEnd(30), t.dni, paterno, materno, t.nombres, t.sexo || '', fecha(t.fecha_nacimiento),
        t.tipo === 'EMPLEADO' ? 'Empleado' : o.riesgo === 'Alto Riesgo' ? 'Obrero Alto Riesgo' : 'Obrero',
        sueldo, t.correo || '', t.celular || '', '', '', t.pais_nacimiento || 'PERU',
      ].forEach((v, i) => { row.getCell(i + 2).value = v; });
      row.getCell(10).numFmt = '_-* #,##0.00_-;\\-* #,##0.00_-;_-* "-"??_-;_-@_-';
    });
    const est = wb.addWorksheet('Estructura');
    [['Descripción '], ['Campo no obligatorio:', '', '(*) campos no obligatorios: Sede, Tipo de Movimiento y País de Nacimiento'],
      ['Tipo de Trabajador:', '', 'Empleado'], ['', '', 'Obrero'], ['', '', 'Obrero Alto Riesgo'], ['Fecha Nac.:', '', 'Formato dd/mm/yyyy'],
      ['Sexo:', '', 'F', 'Femenino'], ['', '', 'M', 'Masculino'], ['Tipo de documento:', '', 'DNI'], ['', '', 'Carnet de Extranjería'], ['', '', 'Pasaporte']]
      .forEach((f, i) => { f.forEach((v, j) => { est.getRow(2 + i).getCell(2 + j).value = v; }); });
    return wb;
  }

  function libroSctr(lista, o) {
    const wb = new ExcelJS.Workbook(); wb.creator = 'CPAD';
    const ws = wb.addWorksheet('Afiliados');
    const titulos = ['Nombres*', 'ApPaterno*', 'ApMaterno', 'TipoTrabajador*', 'PaisNacimiento', 'TipoIdent*', 'NumIdent*', 'Sexo*', 'FecNacimiento*', 'Moneda*', 'Remuneracion*', 'EstadoCivil*', 'Sede*'];
    ws.addRow(titulos).font = { bold: true };
    for (const { t, paterno, materno, sueldo } of lista) {
      const pais = (t.pais_nacimiento || 'PERU').toUpperCase() === 'PERU' ? 'Perú' : capital(t.pais_nacimiento);
      ws.addRow([t.nombres, paterno, materno, o.riesgo, pais, 'DNI', t.dni, t.sexo || '', fecha(t.fecha_nacimiento), 'S/.', sueldo, capital(t.estado_civil || ''), o.sede]);
    }
    [18, 14, 14, 15, 12, 10, 12, 6, 14, 8, 13, 12, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    return wb;
  }

  // Vista previa: quiénes entran en la trama y qué datos les faltan
  r.get('/trama/revision', ah(async (req, res) => {
    const o = opciones(req.query);
    const { lista, faltantes } = await filas(o);
    res.json({
      ...o, total: lista.length, faltantes,
      filas: lista.map(({ t, paterno, materno, sueldo }) => ({ id: t.id, dni: t.dni, paterno, materno, nombres: t.nombres, tipo: t.tipo, fecha_ingreso: t.fecha_ingreso, sexo: t.sexo, fecha_nacimiento: t.fecha_nacimiento, estado_civil: t.estado_civil, sueldo })),
    });
  }));

  r.get('/trama', ah(async (req, res) => {
    const o = opciones(req.query);
    const { lista, faltantes } = await filas(o);
    if (!lista.length) throw new HttpError(404, 'No hay trabajadores para esa trama');
    if (faltantes.length) throw new HttpError(409, 'Faltan datos obligatorios de la aseguradora', faltantes.map((f) => `${f.nombre}: ${f.faltan.join(', ')}`));
    const { rows: [empresa] } = await pool.query('SELECT razon_social, ruc FROM empresa WHERE id = 1');
    const hoy = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-');
    const mov = o.movimiento === 'RENOVACION' ? 'RENOVACION' : 'INCLUSION';
    const wb = o.tipo === 'VIDALEY' ? libroVidaLey(empresa, lista, o) : libroSctr(lista, o);
    const nombre = o.tipo === 'VIDALEY' ? `Trama_VL_${mov}-${empresa.razon_social.replace(/[^A-Z0-9]+/gi, '_')}_${hoy}.xlsx` : `SCTR_${mov}_${hoy}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(Buffer.from(await wb.xlsx.writeBuffer()));
  }));

  return r;
};

module.exports.separarApellidos = separarApellidos;
