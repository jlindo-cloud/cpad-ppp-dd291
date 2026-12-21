import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Aviso, Campo, Encabezado, Icono, Rotulo } from './ui.jsx';

const h = (t) => (t ? t.slice(0, 5) : '—');
const dmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const VACIA = { codigo: '', nombre: '', direccion: '', distrito: '', centro_costo: '', semana_base: '',
  hora_ingreso: '07:30', hora_salida: '17:00', almuerzo_inicio: '12:00', almuerzo_fin: '13:00', hora_salida_sabado: '13:00' };

/** Ficha de la obra: alta y edición. La semana base es el lunes de la semana 1, desde el que se numeran las boletas. */
function FichaObra({ inicial, alGuardar, cancelar }) {
  const [f, setF] = useState(() => {
    const v = { ...VACIA };
    if (inicial) for (const k of Object.keys(VACIA)) if (inicial[k] != null) v[k] = String(inicial[k]).slice(0, k.startsWith('hora') || k.startsWith('almuerzo') ? 5 : undefined);
    return v;
  });
  const [error, setError] = useState('');
  const campo = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const lunes = !f.semana_base || new Date(f.semana_base + 'T12:00:00Z').getUTCDay() === 1;
  async function guardar(e) {
    e.preventDefault(); setError('');
    if (!lunes) { setError('La semana 1 debe empezar un lunes.'); return; }
    const datos = { ...f, codigo: f.codigo.trim().toUpperCase(), semana_base: f.semana_base || null, centro_costo: f.centro_costo || null };
    try {
      if (inicial) await api.put(`/obras/${inicial.id}`, datos); else await api.post('/obras', datos);
      alGuardar(inicial ? 'Obra actualizada.' : `Obra ${datos.codigo} registrada. Ya aparece en el tareo, la planilla y la importación.`);
    } catch (err) { setError([err.message, ...(err.datos?.detalles || [])].join(' · ')); }
  }
  return (
    <form onSubmit={guardar} className="mb-5 rounded-lg border border-linea-2 bg-hoja p-5 shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
      <h2 className="titulo mb-4 text-[17px]">{inicial ? `Editar obra ${inicial.codigo}` : 'Nueva obra'}</h2>
      <div className="grid gap-4 md:grid-cols-6">
        <Campo etiqueta="Código *"><input required value={f.codigo} onChange={campo('codigo')} maxLength={20} placeholder="LASMORAS" className="campo w-full uppercase" /></Campo>
        <Campo etiqueta="Nombre de la obra *" className="md:col-span-3"><input required value={f.nombre} onChange={campo('nombre')} maxLength={150} className="campo w-full" /></Campo>
        <Campo etiqueta="Centro de costo (sale en la boleta)" className="md:col-span-2"><input value={f.centro_costo} onChange={campo('centro_costo')} maxLength={150} className="campo w-full" /></Campo>
        <Campo etiqueta="Dirección" className="md:col-span-3"><input value={f.direccion} onChange={campo('direccion')} maxLength={250} className="campo w-full" /></Campo>
        <Campo etiqueta="Distrito"><input value={f.distrito} onChange={campo('distrito')} maxLength={80} className="campo w-full" /></Campo>
        <Campo etiqueta="Lunes de la semana 1" className="md:col-span-2">
          <input type="date" value={f.semana_base} onChange={campo('semana_base')} className={`campo w-full ${lunes ? '' : 'border-coez'}`} />
        </Campo>
        <Campo etiqueta="Ingreso"><input type="time" required value={f.hora_ingreso} onChange={campo('hora_ingreso')} className="campo w-full" /></Campo>
        <Campo etiqueta="Salida (lunes a viernes)"><input type="time" required value={f.hora_salida} onChange={campo('hora_salida')} className="campo w-full" /></Campo>
        <Campo etiqueta="Inicio del almuerzo"><input type="time" required value={f.almuerzo_inicio} onChange={campo('almuerzo_inicio')} className="campo w-full" /></Campo>
        <Campo etiqueta="Fin del almuerzo"><input type="time" required value={f.almuerzo_fin} onChange={campo('almuerzo_fin')} className="campo w-full" /></Campo>
        <Campo etiqueta="Salida del sábado"><input type="time" required value={f.hora_salida_sabado} onChange={campo('hora_salida_sabado')} className="campo w-full" /></Campo>
        <div className="flex items-end gap-2">
          <button className="btn-primario">{inicial ? 'Guardar cambios' : 'Registrar obra'}</button>
          {cancelar && <button type="button" onClick={cancelar} className="btn-secundario">Cancelar</button>}
        </div>
      </div>
      <p className="mt-3 text-[12px] text-tinta-2">El lunes de la semana 1 numera las semanas de la obra en las boletas y en la importación de planillas: si hoy la obra está en su semana 3, la semana 1 empezó dos lunes antes.</p>
      {error && <Aviso tono="error" icono="alerta" className="mt-4">{error}</Aviso>}
    </form>
  );
}

export default function Obras({ usuario, recargarObras }) {
  const [obras, setObras] = useState([]);
  const [panel, setPanel] = useState(null); // 'nueva' o la obra en edición
  const [aviso, setAviso] = useState('');
  const [version, setVersion] = useState(0);
  const admin = usuario?.rol === 'ADMINISTRADOR';
  useEffect(() => { api.get('/obras?activo=true').then(setObras); }, [version]);
  const listo = (msg) => { setAviso(msg); setPanel(null); setVersion((v) => v + 1); if (recargarObras) recargarObras(); };
  return (
    <section>
      <Encabezado titulo="Obras" detalle="Cada obra es un centro de costo con su propio horario de trabajo.">
        {admin && <button onClick={() => setPanel(panel === 'nueva' ? null : 'nueva')} aria-expanded={panel === 'nueva'}
          className={panel === 'nueva' ? 'btn border border-tinta bg-tinta text-white' : 'btn-secundario'}><Icono n="mas" />Nueva obra</button>}
      </Encabezado>
      {aviso && <Aviso tono="ok" icono="ok" className="mb-4">{aviso}</Aviso>}
      {panel === 'nueva' && <FichaObra alGuardar={listo} cancelar={() => setPanel(null)} />}
      {panel && panel !== 'nueva' && <FichaObra key={panel.id} inicial={panel} alGuardar={listo} cancelar={() => setPanel(null)} />}
      <div className="space-y-4">
        {obras.map((o) => (
          <article key={o.id} className="overflow-hidden rounded-lg border border-linea-2 bg-hoja shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-linea-2 px-4 py-3">
              <span className="num rounded bg-tinta px-2 py-0.5 text-[12px] font-medium text-white">{o.codigo}</span>
              <h2 className="titulo text-[17px]">{o.nombre}</h2>
              {admin && <button onClick={() => { setPanel(o); window.scrollTo(0, 0); }} className="btn-quieto ml-auto">Editar</button>}
            </div>
            <Rotulo celdas={[
              { etiqueta: 'Dirección', valor: `${o.direccion || '—'}${o.distrito ? `, ${o.distrito}` : ''}`, ancho: 'col-span-2 md:col-span-4' },
              { etiqueta: 'Semana 1', valor: o.semana_base ? `Lunes ${dmy(o.semana_base)}` : 'Sin definir', ancho: 'md:col-span-2' },
              { etiqueta: 'Lunes a viernes', valor: `${h(o.hora_ingreso)} a ${h(o.hora_salida)}`, ancho: 'md:col-span-2' },
              { etiqueta: 'Almuerzo', valor: `${h(o.almuerzo_inicio)} a ${h(o.almuerzo_fin)}`, ancho: 'md:col-span-2' },
              { etiqueta: 'Sábado', valor: `${h(o.hora_ingreso)} a ${h(o.hora_salida_sabado)}`, ancho: 'md:col-span-2' },
            ]} />
          </article>
        ))}
      </div>
    </section>
  );
}
