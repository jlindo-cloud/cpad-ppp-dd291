'use strict';
// Carga masiva de trabajadores con la plantilla de CPAD: un trabajador por fila, con los datos que necesitan
// la boleta, el tareo y las tramas de seguros. Sin «confirmar» devuelve la vista previa; con «confirmar=1»
// registra los nuevos y actualiza los existentes (por DNI) en una sola transacción. Si una fila tiene error,
// no se registra ninguna.
const express = require('express');
const ExcelJS = require('exceljs');
const { fecha, cuenta, texto, norm, valor } = require('./excel');

const COLUMNAS = [
  { k: 'dni', t: 'DNI', ancho: 11, txt: true, req: true, ayuda: '8 dígitos. La columna es de texto para no perder el cero inicial.' },
  { k: 'apellidos', t: 'APELLIDOS', ancho: 24, req: true, ayuda: 'Apellido paterno y materno.' },
  { k: 'nombres', t: 'NOMBRES', ancho: 20, req: true },
  { k: 'tipo', t: 'TIPO', ancho: 11, lista: 'tipos', ayuda: 'OBRERO (planilla semanal) o EMPLEADO (planilla mensual). Vacío = OBRERO.' },
  { k: 'categoria', t: 'CATEGORÍA', ancho: 12, lista: 'categorias', ayuda: 'Obligatoria para el obrero: CAPATAZ, OPERARIO, OFICIAL o PEON.' },
  { k: 'especialidad', t: 'ESPECIALIDAD', ancho: 16, lista: 'especialidades', ayuda: 'Obligatoria para el obrero.' },
  { k: 'obra', t: 'OBRA (CÓDIGO)', ancho: 13, lista: 'obras', ayuda: 'Código de la obra donde trabaja; aparece en su tareo.' },
  { k: 'cargo', t: 'CARGO', ancho: 18, ayuda: 'Solo empleados (obligatorio).' },
  { k: 'sueldo_mensual', t: 'SUELDO MENSUAL', ancho: 13, num: true, ayuda: 'Solo empleados (obligatorio), en soles.' },
  { k: 'fecha_ingreso', t: 'FECHA DE INGRESO', ancho: 13, fecha: true, req: true, ayuda: 'dd/mm/aaaa. Obligatoria para un trabajador nuevo.' },
  { k: 'fecha_nacimiento', t: 'FECHA DE NACIMIENTO', ancho: 13, fecha: true, ayuda: 'dd/mm/aaaa. Sale en la boleta y en las tramas de seguros.' },
  { k: 'sexo', t: 'SEXO', ancho: 7, lista: 'sexos', ayuda: 'M o F.' },
  { k: 'estado_civil', t: 'ESTADO CIVIL', ancho: 13, lista: 'estados' },
  { k: 'afiliacion', t: 'AFILIACIÓN', ancho: 16, lista: 'afiliaciones', ayuda: 'ONP o el nombre de la AFP. Vacío = ONP.' },
  { k: 'comision_afp', t: 'COMISIÓN AFP', ancho: 12, lista: 'comisiones', ayuda: 'MIXTA o FLUJO; solo si está en AFP.' },
  { k: 'cuspp', t: 'CUSPP', ancho: 15, txt: true, ayuda: 'Código de la AFP; solo si está en AFP.' },
  { k: 'asignacion_familiar', t: 'ASIG. FAMILIAR', ancho: 10, lista: 'sino', ayuda: 'SI o NO (empleados).' },
  { k: 'banco', t: 'BANCO', ancho: 12 },
  { k: 'cuenta_bancaria', t: 'CUENTA BANCARIA', ancho: 20, txt: true },
  { k: 'cci', t: 'CCI', ancho: 24, txt: true, ayuda: '20 dígitos.' },
  { k: 'celular', t: 'CELULAR', ancho: 12, txt: true },
  { k: 'correo', t: 'CORREO', ancho: 26 },
];
const FIJAS = {
  tipos: ['OBRERO', 'EMPLEADO'], sexos: ['M', 'F'], sino: ['SI', 'NO'], comisiones: ['MIXTA', 'FLUJO'],
  estados: ['SOLTERO', 'CASADO', 'CONVIVIENTE', 'DIVORCIADO', 'VIUDO'],
  afiliaciones: ['ONP', 'AFP HABITAT', 'AFP INTEGRA', 'AFP PRIMA', 'AFP PROFUTURO'],
};
// Campos que se comparan para saber si un trabajador existente cambia
const COMPARA = ['apellidos', 'nombres', 'tipo', 'categoria_id', 'especialidad_id', 'obra_id', 'cargo', 'sueldo_mensual', 'fecha_ingreso',
  'fecha_nacimiento', 'sexo', 'estado_civil', 'afiliacion', 'comision_afp', 'cuspp', 'asignacion_familiar', 'banco', 'cuenta_bancaria', 'cci', 'celular', 'correo'];
const ETIQUETA = Object.fromEntries(COLUMNAS.map((c) => [c.k, c.t.toLowerCase()]));
Object.assign(ETIQUETA, { categoria_id: 'categoría', especialidad_id: 'especialidad', obra_id: 'obra' });

module.exports = function cargaTrabajadores(pool, { HttpError, ah, validarTrabajador }) {
  const r = express.Router();
  const crudo = express.raw({ type: () => true, limit: '5mb' });

  async function maestros() {
    const q = async (sql) => (await pool.query(sql)).rows;
    const [cats, esps, obras] = await Promise.all([
      q('SELECT id, nombre FROM categoria WHERE activo ORDER BY nombre'),
      q('SELECT id, nombre FROM especialidad WHERE activo ORDER BY nombre'),
      q('SELECT id, codigo, nombre FROM obra WHERE activo ORDER BY codigo'),
    ]);
    return { cats, esps, obras };
  }

  // Plantilla en Excel con las listas de la base (categorías, especialidades y obras vigentes)
  r.get('/plantilla', ah(async (_req, res) => {
    const { cats, esps, obras } = await maestros();
    const listas = { ...FIJAS, categorias: cats.map((c) => c.nombre), especialidades: esps.map((e) => e.nombre), obras: obras.map((o) => o.codigo) };
    const wb = new ExcelJS.Workbook(); wb.creator = 'CPAD';
    const ws = wb.addWorksheet('Trabajadores', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = COLUMNAS.map((c) => ({ header: c.req ? `${c.t} *` : c.t, key: c.k, width: c.ancho, style: c.txt ? { numFmt: '@' } : c.fecha ? { numFmt: 'dd/mm/yyyy' } : c.num ? { numFmt: '#,##0.00' } : {} }));
    const h = ws.getRow(1); h.height = 30;
    h.eachCell((cell, i) => {
      const c = COLUMNAS[i - 1];
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.req ? 'FFC43D1F' : 'FF1D2A36' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      if (c.ayuda) cell.note = c.ayuda;
    });
    const lw = wb.addWorksheet('Listas');
    Object.entries(listas).forEach(([k, vals], j) => {
      const col = lw.getColumn(j + 1); col.width = 18;
      lw.getCell(1, j + 1).value = k.toUpperCase(); lw.getCell(1, j + 1).font = { bold: true };
      vals.forEach((v, i) => { lw.getCell(i + 2, j + 1).value = v; });
    });
    const letra = (n) => { let s = ''; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
    const claves = Object.keys(listas);
    COLUMNAS.forEach((c, i) => {
      if (!c.lista) return;
      const j = claves.indexOf(c.lista) + 1; const n = Math.max(listas[c.lista].length, 1);
      const formula = `Listas!$${letra(j)}$2:$${letra(j)}$${n + 1}`;
      for (let fila = 2; fila <= 501; fila++) {
        ws.getCell(fila, i + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [formula], showErrorMessage: true, errorTitle: c.t, error: 'Elija un valor de la lista' };
      }
    });
    const ins = wb.addWorksheet('Instrucciones');
    ins.getColumn(1).width = 24; ins.getColumn(2).width = 90;
    ins.addRow(['CPAD · Carga masiva de trabajadores']).font = { bold: true, size: 13 };
    ins.addRow(['Una fila por trabajador, desde la fila 2 de la hoja «Trabajadores». Las columnas en rojo son obligatorias.']);
    ins.addRow(['Si el DNI ya existe en CPAD, se actualizan solo las celdas que llene; las vacías no borran datos.']);
    ins.addRow(['Si el trabajador está cesado y pone una fecha de ingreso nueva (posterior al cese), se registra su reingreso.']);
    ins.addRow(['Antes de registrar, CPAD muestra la revisión fila por fila. Si una fila tiene error, no se registra ninguna.']);
    ins.addRow([]);
    COLUMNAS.forEach((c) => ins.addRow([c.req ? `${c.t} *` : c.t, c.ayuda || '']));
    ins.getRow(1).alignment = { vertical: 'middle' };
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="CPAD_plantilla_trabajadores.xlsx"');
    res.end(Buffer.from(await wb.xlsx.writeBuffer()));
  }));

  async function analizar(buffer) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new HttpError(400, 'Adjunte el archivo Excel (.xlsx)');
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(buffer); } catch { throw new HttpError(400, 'No se pudo leer el archivo; use la plantilla de CPAD en formato .xlsx'); }
    const ws = wb.getWorksheet('Trabajadores') || wb.worksheets[0];
    if (!ws) throw new HttpError(400, 'El archivo no tiene hojas');
    // Ubica cada columna por su título (admite el asterisco y el orden distinto)
    const pos = {};
    ws.getRow(1).eachCell((cell, i) => {
      const t = norm(texto(cell.value)).replace(/\*/g, '').trim();
      const c = COLUMNAS.find((x) => norm(x.t) === t);
      if (c) pos[c.k] = i;
    });
    const faltan = COLUMNAS.filter((c) => c.req && !pos[c.k]).map((c) => c.t);
    if (faltan.length) throw new HttpError(400, `Faltan columnas de la plantilla: ${faltan.join(', ')}. Descargue la plantilla de CPAD.`);

    const { cats, esps, obras } = await maestros();
    const catPor = new Map(cats.map((c) => [norm(c.nombre), c])); const espPor = new Map(esps.map((e) => [norm(e.nombre), e]));
    const obraPor = new Map(obras.map((o) => [norm(o.codigo), o]));
    const leidas = [];
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const get = (k) => (pos[k] ? row.getCell(pos[k]).value : null);
      if (!COLUMNAS.some((c) => texto(get(c.k)))) return;
      leidas.push({ n, get });
    });
    if (!leidas.length) throw new HttpError(400, 'La hoja «Trabajadores» no tiene filas con datos');
    if (leidas.length > 500) throw new HttpError(400, 'Se admiten como máximo 500 trabajadores por archivo');

    const dnisArchivo = leidas.map(({ get }) => texto(get('dni')).replace(/\D/g, '').padStart(8, '0'));
    const { rows: ex } = await pool.query('SELECT * FROM trabajador WHERE dni = ANY($1)', [dnisArchivo]);
    const exPor = new Map(ex.map((t) => [t.dni, t]));
    const vistos = new Set();

    const filas = leidas.map(({ n, get }) => {
      const errores = []; const avisos = []; const b = {};
      let dni = texto(get('dni')).replace(/\D/g, '');
      if (/^\d{7}$/.test(dni)) { dni = '0' + dni; avisos.push('el DNI perdió el cero inicial en Excel; se completó'); }
      if (!/^\d{8}$/.test(dni)) errores.push('DNI inválido');
      if (vistos.has(dni)) errores.push('DNI repetido en el archivo');
      vistos.add(dni);
      for (const c of COLUMNAS) {
        if (c.k === 'dni') continue;
        const raw = get(c.k);
        if (texto(raw) === '') continue;
        if (c.fecha) { const f = fecha(raw); if (f === undefined) errores.push(`${c.t.toLowerCase()} inválida (use dd/mm/aaaa)`); else b[c.k] = f; continue; }
        if (c.k === 'cuenta_bancaria' || c.k === 'cci') { const x = cuenta(raw); if (x.aviso) avisos.push(`${c.t.toLowerCase()} ${x.aviso}`); b[c.k] = x.v; continue; }
        if (c.num) { const x = Number(valor(raw)); if (!Number.isFinite(x)) errores.push(`${c.t.toLowerCase()} no es un número`); else b[c.k] = x; continue; }
        b[c.k] = texto(raw);
      }
      if (b.categoria !== undefined) { const x = catPor.get(norm(b.categoria)) || (norm(b.categoria) === 'ayudante' ? catPor.get('peon') : null); if (!x) errores.push(`categoría «${b.categoria}» no registrada`); else b.categoria_id = x.id; }
      if (b.especialidad !== undefined) { const x = espPor.get(norm(b.especialidad)); if (!x) errores.push(`especialidad «${b.especialidad}» no registrada`); else b.especialidad_id = x.id; }
      if (b.obra !== undefined) { const x = obraPor.get(norm(b.obra)); if (!x) errores.push(`obra «${b.obra}» no registrada o no activa`); else b.obra_id = x.id; }
      if (b.asignacion_familiar !== undefined) {
        const v = norm(b.asignacion_familiar);
        if (!['si', 'no'].includes(v)) errores.push('asig. familiar debe ser SI o NO'); else b.asignacion_familiar = v === 'si';
      }
      if (b.afiliacion !== undefined) {
        b.afiliacion = b.afiliacion.toUpperCase().replace(/\s+/g, ' ');
        if (b.afiliacion !== 'ONP' && !b.afiliacion.startsWith('AFP ')) b.afiliacion = 'AFP ' + b.afiliacion;
      }
      for (const k of ['tipo', 'sexo', 'estado_civil', 'comision_afp', 'cargo', 'banco']) if (b[k] !== undefined) b[k] = b[k].toUpperCase();
      delete b.categoria; delete b.especialidad; delete b.obra;

      const actual = exPor.get(dni);
      let t = null;
      if (!actual && /^\d{8}$/.test(dni) && !b.fecha_ingreso && !errores.some((e) => e.startsWith('fecha de ingreso'))) errores.push('falta la fecha de ingreso');
      if (!errores.length) {
        // El existente conserva lo que la fila deja vacío; el nuevo exige la fecha de ingreso
        const base = actual ? Object.fromEntries([...COMPARA, 'categoria_pago_id'].filter((k) => actual[k] !== null && actual[k] !== undefined).map((k) => [k, actual[k]])) : {};
        if (base.sueldo_mensual != null) base.sueldo_mensual = Number(base.sueldo_mensual);
        const cuerpo = { ...base, ...b, dni };
        try { t = validarTrabajador(cuerpo); } catch (e) { errores.push(...(e.details || [e.message])); }
      }
      const fila = { fila: n, dni, apellidos: t?.apellidos || texto(get('apellidos')).toUpperCase(), nombres: t?.nombres || texto(get('nombres')).toUpperCase(),
        tipo: t?.tipo || null, categoria: cats.find((c) => c.id === t?.categoria_id)?.nombre || null,
        especialidad: esps.find((e) => e.id === t?.especialidad_id)?.nombre || null, obra: obras.find((o) => o.id === t?.obra_id)?.codigo || null,
        cargo: t?.cargo || null, fecha_ingreso: t?.fecha_ingreso || null, afiliacion: t?.afiliacion || actual?.afiliacion || (t ? 'ONP' : null), errores, avisos };
      if (errores.length) return { ...fila, estado: 'error' };
      if (!actual) return { ...fila, estado: 'nuevo', datos: t };
      const igual = (a, c) => (a == null || a === '' ? null : String(a)) === (c == null || c === '' ? null : String(c));
      const cambios = COMPARA.filter((k) => k in t && !igual(t[k], k === 'sueldo_mensual' && actual[k] != null ? Number(actual[k]) : actual[k]));
      if (!actual.activo) {
        // Cesado: con una fecha de ingreso nueva (posterior al cese) es un reingreso; sin ella solo se corrigen sus datos
        const cese = actual.fecha_cese ? String(actual.fecha_cese).slice(0, 10) : null;
        const dmy = (x) => `${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}`;
        if (b.fecha_ingreso && cambios.includes('fecha_ingreso')) {
          if (cese && b.fecha_ingreso <= cese) return { ...fila, estado: 'error', errores: [`cesó el ${dmy(cese)}; la nueva fecha de ingreso debe ser posterior`] };
          fila.avisos.push(`reingresa; cesó el ${cese ? dmy(cese) : '—'}`);
          return { ...fila, estado: 'reingreso', cambios: cambios.map((k) => ETIQUETA[k] || k), id: actual.id, datos: t, activar: true };
        }
        fila.avisos.push(`está cesado${cese ? ` desde el ${dmy(cese)}` : ''}; sigue cesado (para reingresarlo ponga su nueva fecha de ingreso)`);
      }
      return { ...fila, estado: cambios.length ? 'actualiza' : 'sin_cambios', cambios: cambios.map((k) => ETIQUETA[k] || k), id: actual.id, datos: t };
    });
    const cuenta_ = (e) => filas.filter((f) => f.estado === e).length;
    return { filas, resumen: { filas: filas.length, nuevos: cuenta_('nuevo'), actualiza: cuenta_('actualiza'), reingresos: cuenta_('reingreso'), sin_cambios: cuenta_('sin_cambios'), errores: cuenta_('error') } };
  }

  const confirmado = (q) => ['1', 'true', 'si'].includes(String(q.confirmar || '').toLowerCase());
  const publica = (v) => ({ ...v, filas: v.filas.map(({ datos, id, activar, ...f }) => f) });

  r.post('/', crudo, ah(async (req, res) => {
    const v = await analizar(req.body);
    if (!confirmado(req.query)) return res.json(publica(v));
    if (v.resumen.errores) return res.status(400).json({ error: 'El archivo tiene filas con errores; no se registró ninguna', ...publica(v) });
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      for (const f of v.filas.filter((x) => x.estado === 'nuevo')) {
        const cols = Object.keys(f.datos);
        await cx.query(`INSERT INTO trabajador (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')})`, cols.map((c) => f.datos[c]));
      }
      for (const f of v.filas.filter((x) => x.estado === 'actualiza' || x.estado === 'reingreso')) {
        const cols = Object.keys(f.datos).filter((c) => c !== 'dni');
        await cx.query(`UPDATE trabajador SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}${f.activar ? ', activo = TRUE' : ''} WHERE id = $1`, [f.id, ...cols.map((c) => f.datos[c])]);
      }
      await cx.query('COMMIT');
    } catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
    res.status(201).json({ registrados: v.resumen.nuevos, actualizados: v.resumen.actualiza, reingresos: v.resumen.reingresos, sin_cambios: v.resumen.sin_cambios, filas: v.filas.length });
  }));

  return r;
};

module.exports.COLUMNAS = COLUMNAS;
