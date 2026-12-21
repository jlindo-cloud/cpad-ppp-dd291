'use strict';
// HU18 · Boleta de pago MENSUAL del empleado, con el mismo diseño que la boleta semanal del obrero.
const PDFDocument = require('pdfkit');

const n2 = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const AZUL = '#1f4e8c';
const GRIS = '#e6e6e6';
const dd = (n) => String(n).padStart(2, '0');
const fmt = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '-');
const pct = (v) => Number(v).toFixed(2).replace('.', ',');

function tabla(doc, x, y, w, titulo, filas, totales, h = 15.5) {
  doc.lineWidth(0.6).strokeColor('#555');
  doc.rect(x, y, w, h).fillAndStroke(GRIS, '#555');
  doc.fillColor('#000').font('Helvetica').fontSize(8.5).text(titulo, x, y + 4, { width: w, align: 'center' });
  let yy = y + h;
  const fila = (k, v, negrita) => {
    if (negrita) doc.rect(x, yy, w, h).fillAndStroke(GRIS, '#555'); else doc.rect(x, yy, w, h).stroke();
    doc.fillColor('#000').font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
    doc.text(k, x + 5, yy + 4.5, { width: w - 70, lineBreak: false });
    doc.text(v, x + w - 65, yy + 4.5, { width: 60, align: 'right', lineBreak: false });
    yy += h;
  };
  filas.forEach(([k, v]) => fila(k, v, false));
  totales.forEach(([k, v]) => fila(k, v, true));
  return yy;
}

function dibujar(doc, e, b, borrador) {
  const M = 36; const W = doc.page.width - 2 * M; const t = b.trabajador; const { anio, mes } = b.periodo;
  const nombre = `${t.apellidos} ${t.nombres}`;
  let y = 40;
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(11).text(e.razon_social, M, y);
  doc.text(e.razon_social, M, y, { width: W, align: 'right' });
  doc.font('Helvetica').fontSize(6.8).text(e.direccion || '', M, y + 14).text(`RUC: ${e.ruc}`, M, y + 22);

  y = 82;
  doc.font('Helvetica-Bold').fontSize(13).text('BOLETA DE PAGO MENSUAL', M, y, { width: W, align: 'center' });
  doc.font('Helvetica').fontSize(7.5).text('DS. 001-98-TR', M, y + 17, { width: W, align: 'center' });
  const etiqueta = `${MESES[mes - 1]} ${anio}`;
  const linea = `PERIODO DEL: 01/${dd(mes)}/${anio}  AL  ${b.periodo.dias_mes}/${dd(mes)}/${anio}`;
  doc.fontSize(8.5).font('Helvetica');
  const wl = doc.widthOfString(linea); doc.font('Helvetica-Bold'); const we = doc.widthOfString(etiqueta) + 18;
  const x0 = M + (W - wl - we) / 2;
  doc.fillColor(AZUL).text(etiqueta, x0, y + 29, { lineBreak: false });
  doc.fillColor('#000').font('Helvetica').text(linea, x0 + we, y + 29, { lineBreak: false });
  doc.moveTo(M, y + 43).lineTo(M + W, y + 43).lineWidth(0.5).dash(1.5, { space: 1.5 }).stroke().undash();

  y = 134;
  const campo = (x, yy, k, v) => {
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#000').text(`${k}: `, x, yy, { continued: true, lineBreak: false });
    doc.font('Helvetica').text(v || '-', { lineBreak: false });
  };
  const onp = t.afiliacion === 'ONP';
  campo(M, y, 'Empleado', nombre); campo(M, y + 12, 'DNI', t.dni); campo(M, y + 24, 'Cargo', t.cargo);
  campo(M, y + 36, 'Fecha de Nac.', fmt(t.fecha_nacimiento)); campo(M, y + 48, 'Fecha de Ingreso', fmt(t.fecha_ingreso));
  const xm = M + W * 0.36;
  campo(xm, y + 2, 'Banco', t.banco); campo(xm, y + 14, 'Cuenta Bancaria', t.cuenta_bancaria);
  campo(xm, y + 26, 'Régimen Laboral', 'GENERAL - D. LEG. 728');
  const xr = M + W * 0.72;
  campo(xr, y + 6, 'Afiliación', onp ? 'ONP' : `${t.afiliacion} - ${t.comision_afp === 'FLUJO' ? 'FLUJO' : 'MIXTA'}`);
  campo(xr, y + 18, 'CUSPP', onp ? '-' : t.cuspp); campo(xr, y + 30, 'Seguro de Salud', 'ESSALUD');

  y = 206;
  doc.lineWidth(0.8).strokeColor('#333').rect(M, y, W, 20).stroke();
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#000');
  doc.text('REMUNERACION MENSUAL', M + 8, y + 6, { lineBreak: false });
  doc.text(n2(b.remuneracion_mensual), M + 220, y + 6, { lineBreak: false });
  doc.text('DIAS LABORADOS', M + W * 0.42, y + 6, { lineBreak: false });
  doc.text(String(b.periodo.dias_laborados), M + W * 0.58, y + 6, { lineBreak: false });
  doc.text('DIAS NO LABORADOS', M + W * 0.71, y + 6, { lineBreak: false });
  doc.text(String(b.periodo.dias_no_laborados), M + W * 0.9, y + 6, { lineBreak: false });

  y = 234;
  const gap = 10; const cw = (W - 2 * gap) / 3; const i = b.ingresos; const d = b.descuentos; const tz = b.tasas;
  tabla(doc, M, y, cw, 'Ingresos', [
    ['REMUNERACION BASICA', n2(i.basico)], ['ASIGNACION FAMILIAR', n2(i.asig_familiar)], ['HORAS EXTRAS', n2(0)],
    [mes === 12 ? 'GRATIFICACION DICIEMBRE' : 'GRATIFICACION JULIO', n2(i.gratificacion)], ['BONIF. EXTRAORD. LEY 30334', n2(i.bonif_extra)],
    ['VACACIONES', n2(0)],
  ], [['TOTAL REMUNERACION', n2(i.total)], ['NETO A PAGAR', n2(b.neto)]]);
  const desc = onp
    ? [[`ONP ${pct(tz.onp)}%`, n2(d.onp)]]
    : [[`AFP APORTE OBLIGATORIO ${pct(tz.aporte).replace(',00', '')}%`, n2(d.aporte)], [`AFP PRIMA DE SEGUROS ${pct(tz.prima)}%`, n2(d.prima)],
      [t.comision_afp === 'FLUJO' ? `AFP COMISION SOBRE FLUJO ${pct(tz.comision_flujo)}%` : 'AFP COMISION (MIXTA - SOBRE SALDO)', n2(d.comision)]];
  tabla(doc, M + cw + gap, y, cw, 'Descuentos', [...desc, ['RENTA DE 5TA CATEGORIA', n2(d.quinta)], ['ADELANTOS', n2(d.adelanto)]],
    [['TOTAL DESCUENTO', n2(d.total)]]);
  tabla(doc, M + 2 * (cw + gap), y, cw, 'Aportes del Empleador', [['ESSALUD 9%', n2(b.aportes.essalud)]], [['TOTAL APORTACIONES', n2(b.aportes.total)]]);

  y = 500;
  const fw = 230;
  doc.font('Helvetica').fontSize(8).fillColor('#000');
  doc.text(e.razon_social, M + 40, y - 40, { width: fw, align: 'center' });
  doc.font('Helvetica-Bold').text(e.representante || '', M + 40, y - 26, { width: fw, align: 'center' });
  doc.font('Helvetica').text(e.cargo_representante || '', M + 40, y - 15, { width: fw, align: 'center' });
  doc.moveTo(M + 30, y).lineTo(M + 30 + fw + 20, y).lineWidth(0.6).stroke();
  doc.fontSize(6.8).text(`Empleador / ${e.razon_social}`, M + 30, y + 4, { width: fw + 20, align: 'center' });
  doc.moveTo(M + W - fw - 50, y).lineTo(M + W - 30, y).stroke();
  doc.text(`Firma del Trabajador / ${nombre}`, M + W - fw - 50, y + 4, { width: fw + 20, align: 'center' });
  doc.text(`DNI: ${t.dni || '-'}`, M, y + 22, { width: W, align: 'center' });

  if (borrador) {
    doc.save().rotate(-18, { origin: [doc.page.width / 2, doc.page.height / 2] }).fillColor('#c43d1f').opacity(0.12)
      .font('Helvetica-Bold').fontSize(64).text('BORRADOR · PLANILLA NO REGISTRADA', 0, doc.page.height / 2 - 40, { width: doc.page.width, align: 'center' }).restore();
  }
}

function generarBoletasMensuales(stream, empresa, boletas, { borrador = false } = {}) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, autoFirstPage: false, info: { Title: 'Boletas de pago mensuales', Author: empresa.razon_social, Creator: 'CPAD' } });
  doc.pipe(stream);
  for (const b of boletas) { doc.addPage(); dibujar(doc, empresa, b, borrador); }
  doc.end();
  return doc;
}

module.exports = { generarBoletasMensuales };
