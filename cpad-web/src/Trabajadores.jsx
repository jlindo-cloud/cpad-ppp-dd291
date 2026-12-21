import { useEffect, useState } from 'react';
import { api } from './api.js';
import Categoria from './Categoria.jsx';
import { Aviso, Campo, Encabezado, Icono } from './ui.jsx';

const VACIO = { tipo: 'OBRERO', dni: '', apellidos: '', nombres: '', categoria_id: '', especialidad_id: '', obra_id: '', cargo: '', sueldo_mensual: '',
  afiliacion: 'ONP', comision_afp: 'MIXTA', asignacion_familiar: false, fecha_ingreso: '', fecha_nacimiento: '', sexo: '', estado_civil: '',
  correo: '', celular: '', pais_nacimiento: 'PERU', banco: '', cuenta_bancaria: '', cuspp: '' };
const AFILIACIONES = ['ONP', 'AFP HABITAT', 'AFP INTEGRA', 'AFP PRIMA', 'AFP PROFUTURO'];
const ESTADOS = ['SOLTERO', 'CASADO', 'CONVIVIENTE', 'DIVORCIADO', 'VIUDO'];
const cap = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');

const L = ({ t, c = '', children }) => <label className={`block ${c}`}><span className="mb-1 block text-[12px] font-medium text-tinta-2">{t}</span>{children}</label>;

/** Ficha del trabajador: alta y edición. El empleado (planilla mensual) no lleva categoría de obra. */
function FichaTrabajador({ maestros, inicial, alGuardar, cancelar }) {
  const edicion = !!inicial;
  const [f, setF] = useState(() => {
    if (!inicial) return { ...VACIO, obra_id: maestros.obras[0]?.id ?? '' };
    const v = { ...VACIO };
    for (const k of Object.keys(VACIO)) if (inicial[k] !== null && inicial[k] !== undefined) v[k] = inicial[k];
    return v;
  });
  const [error, setError] = useState('');
  const campo = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const emp = f.tipo === 'EMPLEADO';
  async function guardar(e) {
    e.preventDefault(); setError('');
    const datos = { ...f, obra_id: f.obra_id || null, categoria_id: emp ? null : f.categoria_id, especialidad_id: emp ? null : f.especialidad_id,
      sueldo_mensual: emp ? f.sueldo_mensual : null, fecha_ingreso: f.fecha_ingreso || null, fecha_nacimiento: f.fecha_nacimiento || null };
    try {
      if (edicion) await api.put(`/trabajadores/${inicial.id}`, datos); else await api.post('/trabajadores', datos);
      if (!edicion) setF({ ...VACIO, tipo: f.tipo, obra_id: f.obra_id });
      alGuardar(edicion ? 'Ficha actualizada.' : 'Trabajador registrado.');
    } catch (err) { setError([err.message, ...(err.datos?.detalles || [])].join('. ')); }
  }
  return (
    <form onSubmit={guardar} className="mb-5 rounded-lg border border-linea-2 bg-hoja p-5 shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="titulo text-[17px]">{edicion ? `Ficha de ${inicial.apellidos}, ${inicial.nombres}` : 'Nuevo trabajador'}</h2>
        <div className="flex h-8 rounded-md border border-linea-2 bg-white p-0.5" role="group" aria-label="Tipo de trabajador">
          {[['OBRERO', 'Obrero · planilla semanal'], ['EMPLEADO', 'Empleado · planilla mensual']].map(([v, t]) => (
            <button key={v} type="button" onClick={() => setF({ ...f, tipo: v })} aria-pressed={f.tipo === v}
              className={`rounded px-3 text-[13px] ${f.tipo === v ? 'bg-tinta text-white' : 'text-tinta-2 hover:text-tinta'}`}>{t}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-6">
        <L t="DNI"><input required inputMode="numeric" maxLength={8} value={f.dni} onChange={campo('dni')} className="num campo w-full" /></L>
        <L t="Apellidos" c="md:col-span-2"><input required value={f.apellidos} onChange={campo('apellidos')} className="campo w-full" /></L>
        <L t="Nombres" c="md:col-span-2"><input required value={f.nombres} onChange={campo('nombres')} className="campo w-full" /></L>
        <L t="Fecha de ingreso"><input type="date" value={f.fecha_ingreso || ''} onChange={campo('fecha_ingreso')} className="campo w-full" /></L>
        {!emp && <>
          <L t="Categoría"><select required value={f.categoria_id || ''} onChange={campo('categoria_id')} className="campo w-full">
            <option value="">Elegir</option>{maestros.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></L>
          <L t="Especialidad"><select required value={f.especialidad_id || ''} onChange={campo('especialidad_id')} className="campo w-full">
            <option value="">Elegir</option>{maestros.especialidades.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></L>
        </>}
        {emp && <>
          <L t="Cargo" c="md:col-span-2"><input required value={f.cargo || ''} onChange={campo('cargo')} className="campo w-full" placeholder="Especialista SSOMA" /></L>
          <L t="Sueldo mensual (S/)"><input required type="number" min="0" step="0.01" value={f.sueldo_mensual} onChange={campo('sueldo_mensual')} className="num campo w-full" /></L>
        </>}
        <L t={emp ? 'Obra o centro de costo' : 'Obra'} c={emp ? 'md:col-span-3' : 'md:col-span-4'}><select value={f.obra_id || ''} onChange={campo('obra_id')} className="campo w-full">
          <option value="">Sin obra asignada</option>{maestros.obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nombre}</option>)}</select></L>
        <L t="Sistema de pensiones"><select value={f.afiliacion} onChange={campo('afiliacion')} className="campo w-full">{AFILIACIONES.map((a) => <option key={a}>{a}</option>)}</select></L>
        {f.afiliacion !== 'ONP' && <L t="Comisión AFP"><select value={f.comision_afp} onChange={campo('comision_afp')} className="campo w-full">
          <option value="MIXTA">Mixta (sobre saldo)</option><option value="FLUJO">Sobre flujo</option></select></L>}
        {f.afiliacion !== 'ONP' && <L t="CUSPP"><input value={f.cuspp || ''} onChange={campo('cuspp')} className="num campo w-full" /></L>}
        {emp && <label className="flex items-end gap-2 pb-2 text-[13.5px]"><input type="checkbox" checked={!!f.asignacion_familiar} onChange={campo('asignacion_familiar')} className="size-4 accent-[#c43d1f]" />Asignación familiar</label>}
      </div>
      <h3 className="mb-2 mt-5 text-[13px] font-semibold text-tinta-2">Datos personales (boleta, SCTR y Vida Ley)</h3>
      <div className="grid gap-3 md:grid-cols-6">
        <L t="Sexo"><select value={f.sexo || ''} onChange={campo('sexo')} className="campo w-full"><option value="">—</option><option value="F">Femenino</option><option value="M">Masculino</option></select></L>
        <L t="Fecha de nacimiento"><input type="date" value={f.fecha_nacimiento || ''} onChange={campo('fecha_nacimiento')} className="campo w-full" /></L>
        <L t="Estado civil"><select value={f.estado_civil || ''} onChange={campo('estado_civil')} className="campo w-full"><option value="">—</option>{ESTADOS.map((e) => <option key={e} value={e}>{cap(e)}</option>)}</select></L>
        <L t="País de nacimiento"><input value={f.pais_nacimiento || ''} onChange={campo('pais_nacimiento')} className="campo w-full" /></L>
        <L t="Celular"><input inputMode="tel" value={f.celular || ''} onChange={campo('celular')} className="num campo w-full" /></L>
        <L t="Correo"><input type="email" value={f.correo || ''} onChange={campo('correo')} className="campo w-full" /></L>
        <L t="Banco"><input value={f.banco || ''} onChange={campo('banco')} className="campo w-full" /></L>
        <L t="Cuenta bancaria" c="md:col-span-2"><input value={f.cuenta_bancaria || ''} onChange={campo('cuenta_bancaria')} className="num campo w-full" /></L>
        <div className="flex items-end gap-2 md:col-span-3">
          <button className="btn-primario">{edicion ? 'Guardar cambios' : 'Registrar trabajador'}</button>
          {cancelar && <button type="button" onClick={cancelar} className="btn-secundario">Cancelar</button>}
        </div>
      </div>
      {error && <Aviso tono="error" icono="alerta" className="mt-4">{error}</Aviso>}
    </form>
  );
}

const ESTADO = {
  nuevo: ['Nuevo', 'bg-[#eef6f1] text-[#1f5c39]'],
  actualiza: ['Actualiza datos', 'bg-[#eef3fb] text-[#1f4e8c]'],
  reingreso: ['Reingreso', 'bg-[#fbf3e6] text-[#7a4c0b]'],
  sin_cambios: ['Sin cambios', 'bg-fondo text-tinta-2'],
  error: ['Error', 'bg-[#fcf0ed] text-coez-osc'],
};

async function subir(archivo, q = '') {
  const r = await fetch(`/api/importaciones/trabajadores${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: archivo });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) window.dispatchEvent(new Event('cpad:sin-sesion'));
  if (!r.ok) { const e = new Error(d.error || `Error ${r.status}`); e.datos = d; throw e; }
  return d;
}

/** Carga masiva con la plantilla de CPAD: todos los datos que necesitan la boleta, el tareo y los seguros. */
function CargaMasiva({ alGuardar }) {
  const [archivo, setArchivo] = useState(null);
  const [vista, setVista] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function leer(f) {
    setArchivo(f); setVista(null); setError('');
    if (!f) return;
    setOcupado(true);
    try { setVista(await subir(f)); } catch (e) { setError(e.message); if (e.datos?.filas) setVista(e.datos); } finally { setOcupado(false); }
  }
  async function confirmar() {
    setOcupado(true); setError('');
    try {
      const r = await subir(archivo, '?confirmar=1');
      setArchivo(null); setVista(null);
      alGuardar(`Carga masiva: ${r.registrados} trabajadores nuevos, ${r.actualizados} actualizados, ${r.reingresos} reingresos y ${r.sin_cambios} sin cambios.`);
    } catch (e) { setError(e.message); if (e.datos?.filas) setVista(e.datos); } finally { setOcupado(false); }
  }
  const r = vista?.resumen;
  const puede = r && !r.errores && r.nuevos + r.actualiza + (r.reingresos || 0) > 0;
  return (
    <div className="mb-5 rounded-lg border border-linea-2 bg-hoja p-5 shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
      <h2 className="titulo text-[17px]">Carga masiva de trabajadores</h2>
      <p className="mb-3 mt-1 max-w-[90ch] text-tinta-2">
        Descarga la plantilla, llena un trabajador por fila y súbela. Lleva los datos de la boleta (DNI, nombres, categoría, obra, fecha de ingreso,
        pensión, banco y cuenta) y los que piden el SCTR y Vida Ley. Si el DNI ya existe, solo se actualizan las celdas llenas. Nada se registra hasta confirmar.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <a href="/api/importaciones/trabajadores/plantilla" download className="btn-secundario"><Icono n="planilla" />Descargar plantilla</a>
        <label className="btn-secundario cursor-pointer">
          <Icono n="importar" />{archivo ? 'Cambiar archivo' : 'Subir plantilla llena'}
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only"
            onChange={(e) => { leer(e.target.files[0] || null); e.target.value = ''; }} />
        </label>
        {archivo && <span className="text-[13px]">{archivo.name}</span>}
        {ocupado && <span className="text-[13px] text-tinta-2">Leyendo…</span>}
        {puede && <button onClick={confirmar} disabled={ocupado} className="btn-primario ml-auto">
          <Icono n="ok" />Registrar {r.nuevos} nuevos, actualizar {r.actualiza}{r.reingresos ? ` y ${r.reingresos} reingresos` : ''}</button>}
      </div>
      {error && <Aviso tono="error" icono="alerta" className="mt-4">{error}</Aviso>}
      {vista && (
        <div className="mt-4 overflow-hidden rounded-lg border border-linea-2">
          <dl className="num grid grid-cols-2 border-b border-linea-2 md:grid-cols-4">
            {[['Nuevos', r.nuevos], ['Actualizan datos', r.actualiza + (r.reingresos || 0)], ['Sin cambios', r.sin_cambios], ['Con error', r.errores]].map(([k, v], i) => (
              <div key={k} className="border-linea px-4 py-3 [&:not(:first-child)]:border-l">
                <dt className="text-[11.5px] text-tinta-2">{k}</dt>
                <dd className={`titulo mt-0.5 text-[22px] leading-none ${i === 3 && v ? 'text-coez' : ''}`}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="max-h-[420px] overflow-auto">
            <table className="tabla w-full min-w-[980px]">
              <thead><tr><th className="w-14 text-right">Fila</th><th>Estado</th><th>DNI</th><th>Apellidos y nombres</th><th>Categoría o cargo</th><th>Obra</th><th>Pensión</th><th>Observaciones</th></tr></thead>
              <tbody>
                {vista.filas.map((f) => (
                  <tr key={f.fila} className="align-top">
                    <td className="num text-right text-tinta-2">{f.fila}</td>
                    <td><span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-medium ${ESTADO[f.estado][1]}`}>{ESTADO[f.estado][0]}</span></td>
                    <td className="num dato-personal">{f.dni}</td>
                    <td className="dato-personal">{f.apellidos}{f.nombres ? `, ${f.nombres}` : ''}</td>
                    <td className="text-[13px]">{f.tipo === 'EMPLEADO' ? f.cargo : cap(f.categoria)}</td>
                    <td className="num text-[13px]">{f.obra || '—'}</td>
                    <td className="text-[13px]">{f.afiliacion || '—'}</td>
                    <td className="text-[13px]">
                      {f.errores.map((e) => <div key={e} className="text-coez-osc">{e}</div>)}
                      {f.cambios?.length > 0 && <div>Cambia: {f.cambios.join(', ')}</div>}
                      {f.avisos.map((e) => <div key={e} className="text-[#7a4c0b]">{e}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

const dmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);

/** Cese, reingreso e historial de periodos laborales de un trabajador. */
function Vinculo({ t, modo, maestros, alGuardar, cerrar }) {
  const [motivos, setMotivos] = useState([]);
  const [periodos, setPeriodos] = useState(null);
  const [f, setF] = useState({ fecha_cese: hoy(), motivo_cese: '', observacion: '', fecha_ingreso: hoy(), obra_id: t.obra_id ? String(t.obra_id) : '' });
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/trabajadores/motivos-cese').then(setMotivos);
    api.get(`/trabajadores/${t.id}/periodos`).then(setPeriodos);
  }, [t.id]);
  const campo = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function enviar(e) {
    e.preventDefault(); setError('');
    try {
      const r = modo === 'cese'
        ? await api.post(`/trabajadores/${t.id}/cese`, { fecha_cese: f.fecha_cese, motivo_cese: f.motivo_cese, observacion: f.observacion })
        : await api.post(`/trabajadores/${t.id}/reingreso`, { fecha_ingreso: f.fecha_ingreso, obra_id: f.obra_id || null });
      alGuardar(`${t.apellidos}, ${t.nombres}: ${r.mensaje.toLowerCase()}.`);
    } catch (err) { setError(err.message); }
  }
  const titulo = { cese: 'Registrar cese', reingreso: 'Registrar reingreso', historial: 'Historial laboral' }[modo];
  return (
    <div className="mb-5 rounded-lg border border-linea-2 bg-hoja p-5 shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
        <h2 className="titulo text-[17px]">{titulo}</h2>
        <span className="dato-personal text-tinta-2">{t.apellidos}, {t.nombres} · DNI {t.dni}</span>
        <button onClick={cerrar} className="btn-quieto ml-auto h-7 text-[13px]">Cerrar</button>
      </div>
      {modo === 'cese' && (
        <form onSubmit={enviar} className="grid gap-4 md:grid-cols-6">
          <Campo etiqueta="Fecha de cese (último día laborado) *" className="md:col-span-2"><input type="date" required value={f.fecha_cese} onChange={campo('fecha_cese')} className="campo w-full" /></Campo>
          <Campo etiqueta="Motivo *" className="md:col-span-2">
            <select required value={f.motivo_cese} onChange={campo('motivo_cese')} className="campo w-full">
              <option value="">Elegir…</option>{motivos.map((m) => <option key={m} value={m}>{m.charAt(0) + m.slice(1).toLowerCase()}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Observación" className="md:col-span-2"><input value={f.observacion} onChange={campo('observacion')} maxLength={200} className="campo w-full" /></Campo>
          <p className="text-[12.5px] text-tinta-2 md:col-span-4">Desde el día siguiente deja de aparecer en el tareo y en la planilla; su historial y sus boletas se conservan. Si vuelve, se registra su reingreso con una nueva fecha de ingreso.</p>
          <div className="flex items-end md:col-span-2 md:justify-end"><button className="btn-primario">Registrar cese</button></div>
        </form>
      )}
      {modo === 'reingreso' && (
        <form onSubmit={enviar} className="grid gap-4 md:grid-cols-6">
          <Campo etiqueta="Nueva fecha de ingreso *" className="md:col-span-2"><input type="date" required value={f.fecha_ingreso} onChange={campo('fecha_ingreso')} className="campo w-full" /></Campo>
          {t.tipo !== 'EMPLEADO' && (
            <Campo etiqueta="Obra" className="md:col-span-2">
              <select value={f.obra_id} onChange={campo('obra_id')} className="campo w-full">
                <option value="">La misma</option>{maestros?.obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nombre}</option>)}
              </select>
            </Campo>
          )}
          <div className="flex items-end md:col-span-2 md:justify-end"><button className="btn-primario">Registrar reingreso</button></div>
          <p className="text-[12.5px] text-tinta-2 md:col-span-6">Se abre un periodo nuevo: su antigüedad, la gratificación y las tramas de inclusión del SCTR y Vida Ley se cuentan desde esta fecha. Revisa su categoría, cuenta y pensión con “Editar ficha”.</p>
        </form>
      )}
      {error && <Aviso tono="error" icono="alerta" className="mt-4">{error}</Aviso>}
      {periodos && (
        <table className="tabla mt-4 w-full">
          <thead><tr><th>Periodo</th><th>Ingreso</th><th>Cese</th><th>Motivo</th><th>Observación</th></tr></thead>
          <tbody>
            {periodos.map((p, i) => (
              <tr key={p.id}><td className="num">{periodos.length - i}</td><td className="num">{dmy(p.fecha_ingreso)}</td>
                <td className="num">{p.fecha_cese ? dmy(p.fecha_cese) : <span className="text-[#1f5c39]">Vigente</span>}</td>
                <td className="text-[13px]">{p.motivo_cese ? p.motivo_cese.charAt(0) + p.motivo_cese.slice(1).toLowerCase() : '—'}</td>
                <td className="text-[13px]">{p.observacion || '—'}</td></tr>
            ))}
            {!periodos.length && <tr><td colSpan="5" className="py-4 text-center text-tinta-2">Sin fecha de ingreso registrada.</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function Trabajadores() {
  const [filas, setFilas] = useState([]);
  const [q, setQ] = useState('');
  const [panel, setPanel] = useState(new URLSearchParams(location.search).get('panel') || '');
  const [aviso, setAviso] = useState('');
  const [maestros, setMaestros] = useState(null);
  const [version, setVersion] = useState(0);
  const [editando, setEditando] = useState(null);
  const [tipo, setTipo] = useState('');
  const [estado, setEstado] = useState('true');
  const [vinculo, setVinculo] = useState(null); // { t, modo }

  useEffect(() => {
    Promise.all([api.get('/categorias?activo=true'), api.get('/especialidades?activo=true'), api.get('/obras?activo=true')])
      .then(([categorias, especialidades, obras]) => setMaestros({ categorias, especialidades, obras }));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      api.get('/trabajadores?' + (estado ? 'activo=' + estado : '') + (tipo ? '&tipo=' + tipo : '') + (q ? '&q=' + encodeURIComponent(q) : '')).then(setFilas).catch((e) => setAviso(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [q, tipo, estado, version]);

  const listo = (msg) => { setAviso(msg); setEditando(null); setVinculo(null); setVersion((v) => v + 1); };
  const abrir = (t, modo) => { setEditando(null); setVinculo({ t, modo }); window.scrollTo(0, 0); };
  const etiqueta = { true: 'activos', false: 'cesados', '': 'registrados' }[estado];
  const boton = (id, texto, icono) => (
    <button onClick={() => setPanel(panel === id ? '' : id)} aria-expanded={panel === id}
      className={panel === id ? 'btn border border-tinta bg-tinta text-white' : 'btn-secundario'}><Icono n={icono} />{texto}</button>
  );

  return (
    <section>
      <Encabezado titulo="Trabajadores" detalle={`${filas.length} trabajadores ${etiqueta}${q ? ' que coinciden con la búsqueda' : ''}`}>
        <div className="flex flex-wrap items-center gap-2">
          {boton('nuevo', 'Nuevo trabajador', 'mas')}
          {boton('carga', 'Carga masiva (Excel)', 'importar')}
        </div>
      </Encabezado>
      {aviso && <Aviso tono="ok" icono="ok" className="mb-4">{aviso}</Aviso>}
      {maestros && panel === 'nuevo' && !editando && <FichaTrabajador maestros={maestros} alGuardar={listo} />}
      {maestros && editando && <FichaTrabajador key={editando.id} maestros={maestros} inicial={editando} alGuardar={listo} cancelar={() => setEditando(null)} />}
      {panel === 'carga' && <CargaMasiva alGuardar={listo} />}
      {vinculo && <Vinculo key={vinculo.t.id + vinculo.modo} {...vinculo} maestros={maestros} alGuardar={listo} cerrar={() => setVinculo(null)} />}
      <div className="overflow-hidden rounded-lg border border-linea-2 bg-hoja shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
        <div className="flex items-center gap-2 border-b border-linea-2 px-4 py-2.5">
          <Icono n="buscar" className="size-4 text-tinta-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por apellido o DNI" aria-label="Buscar por apellido o DNI"
            className="h-8 w-full max-w-sm bg-transparent outline-none placeholder:text-tinta-2/60" />
          <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Situación" className="campo ml-auto h-8">
            <option value="true">Activos</option><option value="false">Cesados</option><option value="">Todos</option>
          </select>
          <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de trabajador" className="campo h-8">
            <option value="">Obreros y empleados</option><option value="OBRERO">Solo obreros</option><option value="EMPLEADO">Solo empleados</option>
          </select>
        </div>
        <div className="overflow-x-auto">
        <table className="tabla w-full">
          <thead>
            <tr><th className="w-10 text-right">N.°</th><th>Apellidos y nombres</th><th>DNI</th><th>Categoría o cargo</th><th>Especialidad</th><th>Obra</th><th>Situación</th><th><span className="sr-only">Acciones</span></th></tr>
          </thead>
          <tbody>
            {filas.map((t, i) => (
              <tr key={t.id} className="group">
                <td className="num text-right text-tinta-2">{i + 1}</td>
                <td className="font-medium"><span className="dato-personal">{t.apellidos}, {t.nombres}</span></td>
                <td className="num text-tinta-2"><span className="dato-personal">{t.dni}</span></td>
                <td>{t.tipo === 'EMPLEADO' ? <span className="text-[13px]"><span className="mr-1.5 rounded bg-fondo px-1.5 py-0.5 text-[11px] font-semibold text-tinta-2">EMPLEADO</span>{t.cargo}</span> : <Categoria nombre={t.categoria} />}</td>
                <td>{t.especialidad ? cap(t.especialidad) : '—'}</td>
                <td className="num">{t.obra || '—'}</td>
                <td className="whitespace-nowrap text-[13px]">{t.activo
                  ? <span className="text-[#1f5c39]">Activo{t.fecha_ingreso ? ` desde ${dmy(t.fecha_ingreso)}` : ''}</span>
                  : <span className="text-coez-osc">Cesado {dmy(t.fecha_cese)}{t.motivo_cese ? ` · ${t.motivo_cese.charAt(0) + t.motivo_cese.slice(1).toLowerCase()}` : ''}</span>}</td>
                <td className="whitespace-nowrap text-right">
                  {[['Editar ficha', () => { setVinculo(null); setEditando(t); window.scrollTo(0, 0); }], ['Historial', () => abrir(t, 'historial')],
                    t.activo ? ['Dar de baja', () => abrir(t, 'cese')] : ['Reingresar', () => abrir(t, 'reingreso')]].map(([txt, fn]) => (
                    <button key={txt} onClick={fn} className="btn-quieto mr-1 h-7 text-[13px] opacity-70 group-hover:opacity-100 focus:opacity-100">{txt}</button>
                  ))}
                </td>
              </tr>
            ))}
            {!filas.length && <tr><td colSpan="8" className="py-10 text-center text-tinta-2">No hay trabajadores que coincidan. Regístralos con “Nuevo trabajador” o con la “Carga masiva (Excel)”.</td></tr>}
          </tbody>
        </table>
        </div>
      </div>
    </section>
  );
}
