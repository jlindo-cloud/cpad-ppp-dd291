import { useState } from 'react';
import { api } from './api.js';
import { Aviso, Campo, Encabezado, Icono } from './ui.jsx';
import { corta, hoyLima } from './fechas.js';

const sol = (n) => Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SEGUROS = { VIDALEY: 'Vida Ley', SCTR: 'SCTR' };
const MOV = { RENOVACION: 'Renovación', INCLUSION: 'Inclusión' };

/** HU17 · Tramas de afiliación del SCTR y de Vida Ley para la aseguradora: renovación e inclusión. */
export default function Seguros({ ir }) {
  const [o, setO] = useState({ tipo: 'VIDALEY', movimiento: 'RENOVACION', personal: 'EMPLEADO', remuneracion: 'PLANILLA', monto: '1230', desde: hoyLima().slice(0, 8) + '01', hasta: '', riesgo: 'Medio Riesgo', sede: 'Principal' });
  const [rev, setRev] = useState(null);
  const [error, setError] = useState('');
  const cambiar = (k, v) => { setRev(null); setO((x) => ({ ...x, [k]: v, ...(k === 'tipo' ? (v === 'SCTR' ? { personal: 'TODOS', remuneracion: 'FIJA' } : { personal: 'EMPLEADO', remuneracion: 'PLANILLA' }) : {}) })); };
  const qs = () => {
    const p = new URLSearchParams({ tipo: o.tipo, movimiento: o.movimiento, personal: o.personal, remuneracion: o.remuneracion });
    if (o.remuneracion === 'FIJA') p.set('monto', o.monto);
    if (o.movimiento === 'INCLUSION') { p.set('desde', o.desde); if (o.hasta) p.set('hasta', o.hasta); }
    if (o.tipo === 'SCTR') { p.set('riesgo', o.riesgo); p.set('sede', o.sede); }
    return p.toString();
  };
  async function revisar() {
    setError('');
    try { setRev(await api.get(`/seguros/trama/revision?${qs()}`)); } catch (e) { setRev(null); setError([e.message, ...(e.datos?.detalles || [])].join('. ')); }
  }
  const grupo = (k, opciones) => (
    <div className="flex h-9 rounded-md border border-linea-2 bg-white p-0.5">
      {Object.entries(opciones).map(([v, t]) => (
        <button key={v} type="button" onClick={() => cambiar(k, v)} aria-pressed={o[k] === v}
          className={`rounded px-3 text-[13.5px] ${o[k] === v ? 'bg-tinta text-white' : 'text-tinta-2 hover:text-tinta'}`}>{t}</button>
      ))}
    </div>
  );

  return (
    <section>
      <Encabezado titulo="SCTR y Vida Ley" detalle="Genera la trama de afiliación que pide la aseguradora: la renovación al vencer la póliza o la inclusión del personal nuevo." />
      <div className="mb-5 rounded-lg border border-linea-2 bg-hoja p-5 shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
        <div className="flex flex-wrap items-end gap-4">
          <Campo etiqueta="Seguro">{grupo('tipo', SEGUROS)}</Campo>
          <Campo etiqueta="Movimiento">{grupo('movimiento', MOV)}</Campo>
          {o.movimiento === 'INCLUSION' && <>
            <Campo etiqueta="Ingresos desde"><input type="date" value={o.desde} onChange={(e) => cambiar('desde', e.target.value)} className="campo" /></Campo>
            <Campo etiqueta="Hasta (opcional)"><input type="date" value={o.hasta} onChange={(e) => cambiar('hasta', e.target.value)} className="campo" /></Campo>
          </>}
          <Campo etiqueta="Personal"><select value={o.personal} onChange={(e) => cambiar('personal', e.target.value)} className="campo">
            <option value="EMPLEADO">Empleados</option><option value="OBRERO">Obreros</option><option value="TODOS">Todos</option></select></Campo>
          <Campo etiqueta="Remuneración a declarar"><select value={o.remuneracion} onChange={(e) => cambiar('remuneracion', e.target.value)} className="campo">
            <option value="PLANILLA">La de planilla</option><option value="FIJA">Un monto fijo</option></select></Campo>
          {o.remuneracion === 'FIJA' && <Campo etiqueta="Monto (S/)"><input type="number" min="0" step="0.01" value={o.monto} onChange={(e) => cambiar('monto', e.target.value)} className="num campo w-28" /></Campo>}
          {o.tipo === 'SCTR' && <>
            <Campo etiqueta="Riesgo"><select value={o.riesgo} onChange={(e) => cambiar('riesgo', e.target.value)} className="campo"><option>Bajo Riesgo</option><option>Medio Riesgo</option><option>Alto Riesgo</option></select></Campo>
            <Campo etiqueta="Sede"><input value={o.sede} onChange={(e) => cambiar('sede', e.target.value)} className="campo w-32" /></Campo>
          </>}
          <button onClick={revisar} className="btn-primario"><Icono n="buscar" />Revisar trama</button>
        </div>
        <p className="mt-3 text-[12.5px] text-tinta-2">«La de planilla» toma el sueldo mensual del empleado; para el obrero, su sueldo semanal × 52 ÷ 12. Las columnas replican el formato de la aseguradora.</p>
      </div>
      {error && <Aviso tono="error" icono="alerta" className="mb-4">{error}</Aviso>}
      {rev && (
        <>
          {rev.faltantes.length > 0
            ? <Aviso tono="error" icono="alerta" className="mb-4">
                Faltan datos que pide la aseguradora en {rev.faltantes.length} {rev.faltantes.length === 1 ? 'trabajador' : 'trabajadores'}. Complétalos en <button onClick={() => ir('trabajadores')} className="underline">Trabajadores › Editar ficha</button>:
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5">{rev.faltantes.map((f) => <li key={f.id}><span className="dato-personal">{f.nombre}</span>: {f.faltan.join(', ')}</li>)}</ul>
              </Aviso>
            : <Aviso tono="ok" icono="ok" className="mb-4">Trama completa: {rev.total} {rev.total === 1 ? 'trabajador' : 'trabajadores'}. <a href={`/api/seguros/trama?${qs()}`} className="ml-2 font-semibold underline">Descargar Excel de {SEGUROS[rev.tipo]} · {MOV[rev.movimiento]}</a></Aviso>}
          <div className="overflow-hidden rounded-lg border border-linea-2 bg-hoja">
            <div className="overflow-x-auto">
              <table className="tabla w-full min-w-[820px]">
                <thead><tr><th>Ap. paterno</th><th>Ap. materno</th><th>Nombres</th><th>DNI</th><th>Tipo</th><th>Ingreso</th><th>Sexo</th><th>F. nacimiento</th>{rev.tipo === 'SCTR' && <th>Estado civil</th>}<th className="text-right">Remuneración</th></tr></thead>
                <tbody>
                  {rev.filas.map((f) => (
                    <tr key={f.id}>
                      <td className="dato-personal">{f.paterno}</td><td className="dato-personal">{f.materno}</td><td className="dato-personal">{f.nombres}</td><td className="num dato-personal">{f.dni}</td>
                      <td className="text-[13px]">{f.tipo === 'EMPLEADO' ? 'Empleado' : 'Obrero'}</td><td className="num">{f.fecha_ingreso ? corta(f.fecha_ingreso) : '—'}</td>
                      <td>{f.sexo || <span className="text-coez">falta</span>}</td><td className="num">{f.fecha_nacimiento ? corta(f.fecha_nacimiento) : <span className="text-coez">falta</span>}</td>
                      {rev.tipo === 'SCTR' && <td>{f.estado_civil ? f.estado_civil.charAt(0) + f.estado_civil.slice(1).toLowerCase() : <span className="text-coez">falta</span>}</td>}
                      <td className="num text-right">{f.sueldo ? sol(f.sueldo) : <span className="text-coez">falta</span>}</td>
                    </tr>
                  ))}
                  {!rev.filas.length && <tr><td colSpan="10" className="py-8 text-center text-tinta-2">No hay trabajadores para esta trama.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
