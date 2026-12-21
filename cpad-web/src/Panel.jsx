import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Aviso, Encabezado, Icono, Rotulo, horas } from './ui.jsx';
import { rango } from './fechas.js';

const sol = (n) => Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (n) => Math.round(n * 100) / 100;
const cap = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');

/** Panel del dueño: la semana de un vistazo, calculado con las planillas registradas. */
export default function Panel({ obraId, ir }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!obraId) return;
    (async () => {
      const [costos, hist] = await Promise.all([api.get('/planillas/costos'), api.get(`/planillas/historial?obra_id=${obraId}`)]);
      const obra = costos.find((o) => String(o.obra_id) === String(obraId));
      const sem = [...hist].sort((a, b) => a.semana_inicio.localeCompare(b.semana_inicio)).slice(-2);
      const planillas = await Promise.all(sem.map((s) => api.get(`/planillas/semana?obra_id=${obraId}&fecha=${s.semana_inicio}`)));
      setD({ obra, sem, planillas });
    })().catch((e) => setError(e.message));
  }, [obraId]);

  if (error) return <Aviso tono="error" icono="alerta">{error}</Aviso>;
  if (!d) return null;
  const { obra, planillas } = d;
  if (!obra || !obra.semanas?.length || !planillas.length) {
    return (
      <section>
        <Encabezado titulo="Panel de la obra" detalle="La semana de un vistazo, calculada con las planillas registradas." />
        <Aviso icono="alerta">Todavía no hay planillas registradas en esta obra. Registra la planilla de una semana o importa las semanas ya pagadas desde Excel y aquí verás el costo, las horas extra y los pendientes.
          <div className="mt-2 flex gap-2"><button className="btn-secundario h-8 px-3 text-[13px]" onClick={() => ir('planilla')}>Ir a la planilla</button><button className="btn-secundario h-8 px-3 text-[13px]" onClick={() => ir('importar')}>Importar desde Excel</button></div>
        </Aviso>
      </section>
    );
  }
  const ult = planillas.at(-1); const ant = planillas.at(-2);
  const pagoUlt = obra.semanas.at(-1).pago; const pagoAnt = obra.semanas.length > 1 ? obra.semanas.at(-2).pago : null;
  const varPct = pagoAnt ? ((pagoUlt - pagoAnt) / pagoAnt) * 100 : null;
  const t = ult.totales;
  const costoEmpleador = r2(t.total_remuneracion + t.total_aportes);
  const extraSol = r2(ult.boletas.reduce((a, b) => a + (b.horas_extras || 0), 0));
  const extraH = ult.boletas.reduce((a, b) => a + (b.horas_extras_pagadas || 0), 0);
  const cuadran = ult.boletas.filter((b) => Math.abs(b.deposito - (b.neto - (b.descuento || 0))) < 0.005).length; // el DSCTO se descuenta fuera de la boleta
  const top = [...ult.boletas].sort((a, b) => (b.horas_extras_pagadas || 0) - (a.horas_extras_pagadas || 0)).slice(0, 3);
  const pendiente = ult.semana_horas_extras && !ult.semana_horas_extras.cerrada ? ult.semana_horas_extras : null;
  const max = Math.max(...obra.semanas.map((s) => s.pago));

  return (
    <section>
      <Encabezado titulo="Panel de la obra" detalle={`${obra.codigo} · ${obra.nombre}. La semana de un vistazo, calculada con las planillas registradas.`} />

      <div className="grid gap-4 md:grid-cols-4">
        <Tarjeta etiqueta={`Planilla de la semana ${ult.registro?.numero_semana ?? ''}`} valor={`S/ ${sol(pagoUlt)}`}
          pie={varPct == null ? rango(ult.semana.inicio, ult.semana.fin) : Math.abs(varPct) < 0.05 ? `Igual que la semana ${ant?.registro?.numero_semana ?? 'anterior'}` : <span className={varPct <= 0 ? 'text-ok' : 'text-coez'}>{varPct > 0 ? '▲' : '▼'} {Math.abs(varPct).toFixed(1).replace('.', ',')} % frente a la semana {ant?.registro?.numero_semana}</span>} />
        <Tarjeta etiqueta="Costo laboral del empleador" valor={`S/ ${sol(costoEmpleador)}`} pie={`Remuneración S/ ${sol(t.total_remuneracion)} + aportes S/ ${sol(t.total_aportes)}`} />
        <Tarjeta etiqueta="Horas extra pagadas" valor={`${horas(extraH)} h`} pie={`S/ ${sol(extraSol)} en las boletas de la semana`} />
        <Tarjeta etiqueta="Depósitos que cuadran" valor={`${cuadran} de ${ult.boletas.length}`} pie={cuadran === ult.boletas.length ? 'Listos para pagar y enviar' : 'Revisar antes de pagar'} tono={cuadran === ult.boletas.length ? 'ok' : 'error'} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <article className="rounded-lg border border-linea-2 bg-hoja shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
          <div className="border-b border-linea-2 px-4 py-3 font-semibold">Costo de mano de obra por semana</div>
          <div className="flex h-[210px] items-end gap-6 px-6 pb-4 pt-6">
            {obra.semanas.map((s) => (
              <div key={s.semana_inicio} className="flex flex-1 flex-col items-center gap-2">
                <div className="num text-[13px] font-semibold">S/ {sol(s.pago)}</div>
                <div className="w-full max-w-[120px] rounded-t bg-coez" style={{ height: `${(s.pago / max) * 130}px` }} />
                <div className="text-[12.5px] text-tinta-2">Semana {s.numero_semana} · {s.trabajadores} obreros</div>
              </div>
            ))}
          </div>
          <Rotulo celdas={[
            { etiqueta: 'Acumulado de la obra', valor: `S/ ${sol(obra.total_pago)}`, ancho: 'md:col-span-4' },
            { etiqueta: 'Jornales pagados', valor: obra.jornales, ancho: 'md:col-span-3' },
            { etiqueta: 'Costo por jornal', valor: `S/ ${sol(obra.costo_jornal)}`, ancho: 'md:col-span-5' },
          ]} />
          <div className="px-4 py-3">
            {obra.categorias.map((c) => (
              <div key={c.categoria} className="mb-2 flex items-center gap-3 text-[13px]">
                <span className="w-20">{cap(c.categoria)}</span>
                <div className="h-2 flex-1 rounded-sm bg-fondo"><div className="h-full rounded-sm bg-tinta" style={{ width: `${(c.pago / obra.total_pago) * 100}%` }} /></div>
                <span className="num w-28 text-right">S/ {sol(c.pago)}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-lg border border-linea-2 bg-hoja shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
          <div className="border-b border-linea-2 px-4 py-3 font-semibold">Para atender</div>
          <ul className="divide-y divide-linea">
            {pendiente && (
              <Pendiente icono="semana" titulo={`Semana del ${rango(pendiente.inicio, pendiente.fin)} sin cerrar`}
                detalle={`Sus horas extra se pagan con la planilla de la semana ${ult.registro?.numero_semana ?? ''} («semana adentro»).`} accion="Ver tareo" onClick={() => ir('semana', pendiente.inicio)} />
            )}
            <Pendiente icono="historial" titulo={`${ult.boletas.length} boletas de la semana ${ult.registro?.numero_semana ?? ''} emitidas`}
              detalle="Descárgalas en PDF para la firma del trabajador o para sustentar la valorización." accion="Ver boletas" onClick={() => ir('historial')} />
            <li className="px-4 py-3">
              <div className="flex items-center gap-2 font-medium"><Icono n="reloj" className="size-4 text-pend" />Más horas extra en la semana {ult.registro?.numero_semana}</div>
              <ul className="mt-2 space-y-1 text-[13px]">
                {top.map((b) => (
                  <li key={b.trabajador_id} className="flex justify-between"><span>{b.apellidos}, {b.nombres.split(' ')[0]} · {cap(b.categoria_pago)}</span><span className="num">{horas(b.horas_extras_pagadas)} h · S/ {sol(b.horas_extras)}</span></li>
                ))}
              </ul>
            </li>
          </ul>
        </article>
      </div>
    </section>
  );
}

function Tarjeta({ etiqueta, valor, pie, tono }) {
  return (
    <div className="rounded-lg border border-linea-2 bg-hoja px-4 py-3.5 shadow-[0_1px_2px_rgba(29,42,54,0.06)]">
      <div className="text-[12.5px] text-tinta-2">{etiqueta}</div>
      <div className={`titulo num mt-1 text-[24px] ${tono === 'ok' ? 'text-ok' : tono === 'error' ? 'text-coez' : ''}`}>{valor}</div>
      <div className="mt-1 text-[12.5px] text-tinta-2">{pie}</div>
    </div>
  );
}

function Pendiente({ icono, titulo, detalle, accion, onClick }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icono n={icono} className="mt-0.5 size-4 shrink-0 text-coez" />
      <div className="min-w-0 flex-1"><div className="font-medium">{titulo}</div><div className="text-[13px] text-tinta-2">{detalle}</div></div>
      <button className="btn-secundario h-8 shrink-0 px-3 text-[13px]" onClick={onClick}>{accion}</button>
    </li>
  );
}
