import { useEffect, useState } from 'react';
import { api } from './api.js';
import Categoria from './Categoria.jsx';
import { Aviso, Campo, Encabezado, Icono } from './ui.jsx';

const pista = (e) => (e.dni && /^\d{7}$/.test(e.dni) ? ' Si el DNI empieza con 0, es posible que Excel lo haya quitado: verifícalo en el documento.' : '');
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

function PegarPadron({ maestros, alGuardar }) {
  const [texto, setTexto] = useState('');
  const [obra, setObra] = useState(maestros.obras[0]?.codigo ?? '');
  const [errores, setErrores] = useState([]);
  const [error, setError] = useState('');
  const filas = texto.split(/\r?\n/).map((l) => l.split('\t').map((c) => c.trim())).filter((c) => c.some(Boolean));
  const datos = filas.length && !/^\d+$/.test(filas[0][0]) ? filas.slice(1) : filas; // omite la fila de títulos
  async function cargar() {
    setErrores([]); setError('');
    const lote = datos.map(([dni, apellidos, nombres, categoria, especialidad]) => ({ dni, apellidos, nombres, categoria, especialidad, obra: obra || null }));
    try {
      const r = await api.post('/trabajadores/lote', { trabajadores: lote });
      setTexto(''); alGuardar(`Padrón cargado: ${r.insertados} trabajadores.`);
    } catch (e) { setError(e.message); setErrores(e.datos?.errores || []); }
  }
  return (
    <div className="mb-5 rounded-lg border border-linea-2 bg-hoja p-5 shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
      <h2 className="titulo text-[17px]">Pegar padrón desde Excel</h2>
      <p className="mb-3 mt-1 max-w-[75ch] text-tinta-2">Copia de Excel las columnas DNI, apellidos, nombres, categoría y especialidad, en ese orden, y pégalas aquí. Si una fila tiene un error no se registra ninguna.</p>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} placeholder={'12345678\tPÉREZ QUISPE\tJUAN CARLOS\tOPERARIO\tELECTRICIDAD'}
        className="num w-full rounded-md border border-linea-2 bg-white p-2.5 text-[13px] hover:border-tinta-2" />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <select value={obra} onChange={(e) => setObra(e.target.value)} className="campo">
          {maestros.obras.map((o) => <option key={o.id} value={o.codigo}>Asignar a {o.codigo}</option>)}
        </select>
        <button onClick={cargar} disabled={!datos.length} className="btn-primario">
          Cargar {datos.length || ''} {datos.length === 1 ? 'trabajador' : 'trabajadores'}
        </button>
      </div>
      {error && (
        <Aviso tono="error" icono="alerta" className="mt-4">
          {error}
          {!!errores.length && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
              {errores.map((e) => <li key={e.fila}>Fila {e.fila} (DNI {e.dni || 'vacío'}): {e.errores.join('; ')}.{pista(e)}</li>)}
            </ul>
          )}
        </Aviso>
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

  useEffect(() => {
    Promise.all([api.get('/categorias?activo=true'), api.get('/especialidades?activo=true'), api.get('/obras?activo=true')])
      .then(([categorias, especialidades, obras]) => setMaestros({ categorias, especialidades, obras }));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      api.get('/trabajadores?activo=true' + (tipo ? '&tipo=' + tipo : '') + (q ? '&q=' + encodeURIComponent(q) : '')).then(setFilas).catch((e) => setAviso(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [q, tipo, version]);

  const listo = (msg) => { setAviso(msg); setEditando(null); setVersion((v) => v + 1); };
  async function darDeBaja(t) {
    if (!confirm(`¿Dar de baja a ${t.apellidos}, ${t.nombres}? Dejará de aparecer en el tareo, pero se conserva su historial.`)) return;
    await api.del(`/trabajadores/${t.id}`); listo('Trabajador dado de baja.');
  }
  const boton = (id, texto, icono) => (
    <button onClick={() => setPanel(panel === id ? '' : id)} aria-expanded={panel === id}
      className={panel === id ? 'btn border border-tinta bg-tinta text-white' : 'btn-secundario'}><Icono n={icono} />{texto}</button>
  );

  return (
    <section>
      <Encabezado titulo="Trabajadores" detalle={`${filas.length} trabajadores activos${q ? ' que coinciden con la búsqueda' : ''}`}>
        <div className="flex flex-wrap items-center gap-2">
          {boton('nuevo', 'Nuevo trabajador', 'mas')}
          {boton('pegar', 'Pegar padrón desde Excel', 'pegar')}
        </div>
      </Encabezado>
      {aviso && <Aviso tono="ok" icono="ok" className="mb-4">{aviso}</Aviso>}
      {maestros && panel === 'nuevo' && !editando && <FichaTrabajador maestros={maestros} alGuardar={listo} />}
      {maestros && editando && <FichaTrabajador key={editando.id} maestros={maestros} inicial={editando} alGuardar={listo} cancelar={() => setEditando(null)} />}
      {maestros && panel === 'pegar' && <PegarPadron maestros={maestros} alGuardar={listo} />}
      <div className="overflow-hidden rounded-lg border border-linea-2 bg-hoja shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
        <div className="flex items-center gap-2 border-b border-linea-2 px-4 py-2.5">
          <Icono n="buscar" className="size-4 text-tinta-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por apellido o DNI" aria-label="Buscar por apellido o DNI"
            className="h-8 w-full max-w-sm bg-transparent outline-none placeholder:text-tinta-2/60" />
          <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de trabajador" className="campo ml-auto h-8">
            <option value="">Obreros y empleados</option><option value="OBRERO">Solo obreros</option><option value="EMPLEADO">Solo empleados</option>
          </select>
        </div>
        <div className="overflow-x-auto">
        <table className="tabla w-full">
          <thead>
            <tr><th className="w-10 text-right">N.°</th><th>Apellidos y nombres</th><th>DNI</th><th>Categoría o cargo</th><th>Especialidad</th><th>Obra</th><th><span className="sr-only">Acciones</span></th></tr>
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
                <td className="whitespace-nowrap text-right"><button onClick={() => { setEditando(t); window.scrollTo(0, 0); }} className="btn-quieto mr-1 h-7 text-[13px] opacity-70 group-hover:opacity-100 focus:opacity-100">Editar ficha</button><button onClick={() => darDeBaja(t)} className="btn-quieto h-7 text-[13px] opacity-70 group-hover:opacity-100 focus:opacity-100">Dar de baja</button></td>
              </tr>
            ))}
            {!filas.length && <tr><td colSpan="7" className="py-10 text-center text-tinta-2">No hay trabajadores que coincidan. Regístralos con “Nuevo trabajador” o “Pegar padrón desde Excel”.</td></tr>}
          </tbody>
        </table>
        </div>
      </div>
    </section>
  );
}
