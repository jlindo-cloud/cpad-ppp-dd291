import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Aviso, Campo, Encabezado, Icono, Rotulo } from './ui.jsx';
import { fechaHora, hoyLima } from './fechas.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const sol = (n) => Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cap = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');

/** HU18 · Planilla mensual de empleados (régimen general): cálculo, ajustes, registro y boletas. */
export default function Empleados({ usuario, ir }) {
  const hoy = hoyLima();
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoy.slice(5, 7)));
  const [pl, setPl] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [abierto, setAbierto] = useState(null);
  const [version, setVersion] = useState(0);
  const admin = usuario.rol === 'ADMINISTRADOR';
  const aprueba = admin || usuario.rol === 'GERENTE';

  useEffect(() => {
    setError('');
    api.get(`/empleados/planilla?anio=${anio}&mes=${mes}`).then(setPl).catch((e) => { setPl(null); setError(e.message); });
  }, [anio, mes, version]);

  async function ajustar(b, campo, valor) {
    const actual = { dias_no_laborados: b.periodo.dias_no_laborados, adelanto: b.descuentos.adelanto };
    try {
      await api.put('/empleados/ajustes', { anio, mes, trabajador_id: b.trabajador_id, ...actual, [campo]: valor });
      setVersion((v) => v + 1);
    } catch (e) { setError([e.message, ...(e.datos?.detalles || [])].join('. ')); }
  }
  async function registrar() {
    if (!confirm(`¿Registrar la planilla de ${MESES[mes - 1]} de ${anio}? Las boletas quedarán emitidas tal como están.`)) return;
    try { await api.post('/empleados/planilla/registro', { anio, mes }); setAviso('Planilla del mes registrada.'); setVersion((v) => v + 1); }
    catch (e) { setError([e.message, ...(e.datos?.detalles || [])].join('. ')); }
  }
  async function anular() {
    if (!confirm(`¿Anular la planilla de ${MESES[mes - 1]} de ${anio}? Se podrá volver a calcular y registrar.`)) return;
    try { await api.del(`/empleados/planilla/registro?anio=${anio}&mes=${mes}`); setAviso('Planilla anulada.'); setVersion((v) => v + 1); }
    catch (e) { setError(e.message); }
  }
  const pdf = (t) => `/api/empleados/planilla/pdf?anio=${anio}&mes=${mes}${t ? `&trabajador_id=${t}` : ''}`;
  const anios = [anio - 1, anio, anio + 1];

  return (
    <section>
      <Encabezado titulo="Planilla de empleados" detalle="Planilla mensual del régimen general: sueldo, gratificaciones, AFP u ONP, EsSalud y retención de 5ta categoría.">
        <Campo etiqueta="Mes"><select value={mes} onChange={(e) => setMes(Number(e.target.value))} className="campo">{MESES.map((m, i) => <option key={m} value={i + 1}>{cap(m)}</option>)}</select></Campo>
        <Campo etiqueta="Año"><select value={anio} onChange={(e) => setAnio(Number(e.target.value))} className="campo">{anios.map((a) => <option key={a}>{a}</option>)}</select></Campo>
        {pl?.boletas.length > 0 && <a href={pdf()} target="_blank" rel="noreferrer" className="btn-secundario"><Icono n="planilla" />Boletas en PDF</a>}
        {pl && !pl.registrado && aprueba && pl.boletas.length > 0 && <button onClick={registrar} className="btn-primario"><Icono n="ok" />Registrar planilla del mes</button>}
        {pl?.registrado && aprueba && <button onClick={anular} className="btn-secundario">Anular registro</button>}
      </Encabezado>
      {aviso && <Aviso tono="ok" icono="ok" className="mb-4">{aviso}</Aviso>}
      {error && <Aviso tono="error" icono="alerta" className="mb-4">{error}</Aviso>}
      {pl?.registrado && <Aviso icono="candado" className="mb-4">Planilla registrada el {fechaHora(pl.registrado_en)}{pl.registrado_por ? ` por ${pl.registrado_por}` : ''}. Las boletas quedan como se emitieron.</Aviso>}
      {pl && !pl.registrado && pl.boletas.some((b) => b.quinta.estimado) && (
        <Aviso tono="pend" icono="alerta" className="mb-4">La retención de 5ta categoría considera meses anteriores del año que no están registrados en CPAD; para esos meses se toma el sueldo actual. Registra los meses en orden para que el cálculo use lo realmente pagado y retenido.</Aviso>
      )}
      {pl?.observaciones?.length > 0 && <Aviso tono="error" icono="alerta" className="mb-4">{pl.observaciones.map((o) => `${o.nombre}: ${o.error}`).join('. ')}</Aviso>}

      {pl && (
        <>
          <div className="mb-4 overflow-hidden rounded-lg border border-linea-2 bg-hoja">
            <Rotulo celdas={[
              { etiqueta: 'Empleados', valor: pl.boletas.length, ancho: 'md:col-span-2' },
              { etiqueta: 'Total remuneraciones', valor: `S/ ${sol(pl.totales.ingresos)}`, ancho: 'md:col-span-3' },
              { etiqueta: 'Total descuentos', valor: `S/ ${sol(pl.totales.descuentos)}`, ancho: 'md:col-span-2' },
              { etiqueta: 'Neto a pagar', valor: `S/ ${sol(pl.totales.neto)}`, ancho: 'md:col-span-3' },
              { etiqueta: 'EsSalud (empleador)', valor: `S/ ${sol(pl.totales.essalud)}`, ancho: 'md:col-span-2' },
            ]} />
          </div>
          <div className="overflow-hidden rounded-lg border border-linea-2 bg-hoja shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
            <div className="overflow-x-auto">
              <table className="tabla w-full min-w-[980px]">
                <thead><tr>
                  <th>Empleado</th><th className="text-right">Sueldo</th><th className="text-right">Días no lab.</th><th className="text-right">Ingresos</th>
                  <th className="text-right">Pensión</th><th className="text-right">5ta cat.</th><th className="text-right">Adelanto</th><th className="text-right">Neto</th><th className="text-right">EsSalud</th><th />
                </tr></thead>
                <tbody>
                  {pl.boletas.map((b) => {
                    const t = b.trabajador; const d = b.descuentos; const editable = admin && !pl.registrado;
                    return [
                      <tr key={b.trabajador_id} className="group">
                        <td><div className="font-medium"><span className="dato-personal">{t.apellidos}, {t.nombres}</span></div><div className="text-[12px] text-tinta-2">{t.cargo} · {t.afiliacion}{t.afiliacion !== 'ONP' ? ` ${cap(t.comision_afp)}` : ''}</div></td>
                        <td className="num text-right">{sol(b.remuneracion_mensual)}</td>
                        <td className="text-right">{editable ? <input type="number" min="0" max="30" defaultValue={b.periodo.dias_no_laborados} onBlur={(e) => Number(e.target.value) !== b.periodo.dias_no_laborados && ajustar(b, 'dias_no_laborados', Number(e.target.value))} className="num campo h-8 w-16 text-right" aria-label="Días no laborados" /> : <span className="num">{b.periodo.dias_no_laborados}</span>}</td>
                        <td className="num text-right">{sol(b.ingresos.total)}{b.ingresos.gratificacion > 0 && <div className="text-[11.5px] text-tinta-2">incl. gratificación</div>}</td>
                        <td className="num text-right">{sol(d.aporte + d.prima + d.comision + d.onp)}</td>
                        <td className="num text-right">{sol(d.quinta)}</td>
                        <td className="text-right">{editable ? <input type="number" min="0" step="0.01" defaultValue={d.adelanto} onBlur={(e) => Number(e.target.value) !== d.adelanto && ajustar(b, 'adelanto', Number(e.target.value))} className="num campo h-8 w-24 text-right" aria-label="Adelanto" /> : <span className="num">{sol(d.adelanto)}</span>}</td>
                        <td className="num text-right font-semibold">{sol(b.neto)}</td>
                        <td className="num text-right text-tinta-2">{sol(b.aportes.essalud)}</td>
                        <td className="whitespace-nowrap text-right">
                          <button onClick={() => setAbierto(abierto === b.trabajador_id ? null : b.trabajador_id)} className="btn-quieto h-7 text-[13px]">{abierto === b.trabajador_id ? 'Ocultar' : 'Detalle'}</button>
                          <a href={pdf(b.trabajador_id)} target="_blank" rel="noreferrer" className="btn-quieto h-7 text-[13px]">PDF</a>
                        </td>
                      </tr>,
                      abierto === b.trabajador_id && (
                        <tr key={`${b.trabajador_id}-d`}><td colSpan="10" className="bg-fondo/60">
                          <div className="grid gap-4 py-1 text-[13px] md:grid-cols-3">
                            <dl className="space-y-0.5"><dt className="font-semibold">Ingresos</dt>
                              <dd>Remuneración básica: {sol(b.ingresos.basico)}</dd><dd>Asignación familiar: {sol(b.ingresos.asig_familiar)}</dd>
                              <dd>Gratificación: {sol(b.ingresos.gratificacion)}</dd><dd>Bonificación extraordinaria: {sol(b.ingresos.bonif_extra)}</dd></dl>
                            <dl className="space-y-0.5"><dt className="font-semibold">Descuentos</dt>
                              {t.afiliacion === 'ONP' ? <dd>ONP {b.tasas.onp} %: {sol(d.onp)}</dd> : <><dd>Aporte {b.tasas.aporte} %: {sol(d.aporte)}</dd><dd>Prima de seguros {b.tasas.prima} %: {sol(d.prima)}</dd><dd>Comisión: {sol(d.comision)}</dd></>}
                              <dd>Renta de 5ta categoría: {sol(d.quinta)}</dd></dl>
                            <dl className="space-y-0.5"><dt className="font-semibold">Renta de 5ta categoría</dt>
                              <dd>Renta bruta anual proyectada: {sol(b.quinta.proyectado)}</dd><dd>Impuesto anual proyectado: {sol(b.quinta.impuesto)}</dd>
                              <dd>Retenido en meses anteriores: {sol(b.quinta.retenido_antes)}{b.quinta.estimado ? ' (incluye meses estimados)' : ''}</dd></dl>
                          </div>
                        </td></tr>
                      ),
                    ];
                  })}
                  {!pl.boletas.length && <tr><td colSpan="10" className="py-10 text-center text-tinta-2">No hay empleados activos en {MESES[mes - 1]} de {anio}. Regístralos en <button onClick={() => ir('trabajadores')} className="underline">Trabajadores</button> con el tipo «Empleado».</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
