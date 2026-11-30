import { useRef, useState } from 'react';
import { Plus, Trash, Back } from '../icons.jsx';
import { Stepper } from './PruebasTab.jsx';
import { formatoNota } from '../lib/grade.js';
import { lineasDePdf } from '../lib/pdf.js';
import { parsearCedulario, resumen, secciones, ultimaNota, armarRonda, reiniciarProgreso } from '../lib/cedulario.js';

const MODOS = {
  repaso: { nombre: 'Lo que más necesito', desc: 'Primero las que nunca respondiste, después las que te fueron mal y las que hace tiempo no ves.' },
  azar: { nombre: 'Al azar', desc: 'Preguntas mezcladas, como en el examen.' },
  orden: { nombre: 'En orden', desc: 'Una tras otra, desde la primera.' },
  debiles: { nombre: 'Solo las rojas', desc: 'Solo las que tienen nota bajo 4,0.' },
};

// Pestaña "Cedulario": subir un cedulario ya respondido (PDF) y que la app te tome las preguntas.
export default function CedularioTab({ cedularios, onGuardar, onBorrar, onEmpezar, setToast }) {
  const input = useRef(null);
  const [abierto, setAbierto] = useState(null);
  const [leyendo, setLeyendo] = useState(null);
  const [error, setError] = useState('');
  const [borrar, setBorrar] = useState(null);
  const ced = cedularios.find((c) => c.id === abierto);

  const subir = async (f) => {
    setError(''); setLeyendo('Leyendo el PDF…');
    try {
      const lineas = await lineasDePdf(f, (n, t) => setLeyendo(`Leyendo página ${n} de ${t}…`));
      const c = parsearCedulario(lineas, f.name);
      if (c.preguntas.length < 2) { setError('No encontré preguntas en ese PDF. El cedulario debe tener las preguntas numeradas (1., 2., 3.…) o terminadas en “?”, con su respuesta debajo.'); return; }
      await onGuardar(c);
      setAbierto(c.id);
      setToast(`${c.preguntas.length} preguntas listas para practicar`);
    } catch (e) {
      console.warn(e);
      setError('No pude leer ese archivo. ¿Es un PDF con texto (no una foto escaneada)?');
    } finally { setLeyendo(null); }
  };

  if (ced) return <Detalle ced={ced} onVolver={() => setAbierto(null)} onEmpezar={onEmpezar} onGuardar={onGuardar} onBorrar={() => setBorrar(ced)} borrar={borrar} setBorrar={setBorrar} onBorrarOk={(id) => { onBorrar(id); setAbierto(null); }} />;

  return (
    <>
      <section className="card prep" aria-label="Subir cedulario">
        <h2 className="h2">Cedularios</h2>
        <p className="sub" style={{ margin: '4px 0 14px', lineHeight: 1.5 }}>Sube un cedulario <b style={{ color: 'var(--ink)' }}>ya respondido</b> en PDF. Separo cada pregunta de su respuesta y te las tomo una por una: respondes escribiendo o hablando y te corrijo con la respuesta del propio cedulario, con nota del 1 al 7.</p>
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) subir(f); }} />
        <button className="btn block" disabled={!!leyendo} onClick={() => input.current.click()}><Plus /> {leyendo || 'Subir cedulario (PDF)'}</button>
        {error && <div className="notice" role="alert">{error}</div>}
      </section>

      <h2 className="h2" style={{ margin: '28px 0 0' }}>Mis cedularios</h2>
      {!cedularios.length
        ? <div className="empty">Todavía no subes ningún cedulario.</div>
        : <div className="list" role="list">{cedularios.map((c) => {
          const r = resumen(c);
          return (
            <div key={c.id} role="listitem" className="row" style={{ padding: 0 }}>
              <button className="row" style={{ border: 0, flex: 1, minWidth: 0 }} onClick={() => setAbierto(c.id)}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nombre}</span>
                  <span className="sub">{r.total} preguntas · {r.respondidas} practicadas{r.debiles ? ` · ${r.debiles} en rojo` : ''}</span>
                </span>
                {r.promedio != null ? <span className={'chip ' + (r.promedio >= 4 ? 'ok' : 'no')}>{formatoNota(r.promedio)}</span> : <span className="go">Abrir</span>}
              </button>
              <button className="ibtn" style={{ border: 0, background: 'transparent', marginRight: 6 }} aria-label={`Borrar cedulario ${c.nombre}`} onClick={() => setBorrar(c)}><Trash /></button>
            </div>
          );
        })}</div>}
      {borrar && <ConfirmarBorrar ced={borrar} onNo={() => setBorrar(null)} onSi={() => { onBorrar(borrar.id); setBorrar(null); }} />}
    </>
  );
}

function ConfirmarBorrar({ ced, onNo, onSi }) {
  return (
    <div className="sheet" role="alertdialog" aria-modal="true" aria-label="Borrar cedulario">
      <div>
        <h2>¿Borrar este cedulario?</h2>
        <p className="sub" style={{ fontSize: 15, margin: '8px 0 18px' }}>“{ced.nombre}” y tus notas en él se eliminarán.</p>
        <div className="two"><button className="btn ghost" onClick={onNo}>Cancelar</button><button className="btn" onClick={onSi}>Borrar</button></div>
      </div>
    </div>
  );
}

function Detalle({ ced, onVolver, onEmpezar, onGuardar, borrar, setBorrar, onBorrar, onBorrarOk }) {
  const [modo, setModo] = useState('repaso');
  const [seccion, setSeccion] = useState('');
  const [n, setN] = useState(10);
  const [reiniciar, setReiniciar] = useState(false);
  const r = resumen(ced);
  const secs = secciones(ced);
  const disponibles = ced.preguntas.filter((p) => (!seccion || p.seccion === seccion) && (modo !== 'debiles' || (ultimaNota(p) != null && ultimaNota(p) < 4))).length;
  const cuantas = Math.min(n, disponibles);

  return (
    <>
      <button className="atras" onClick={onVolver} aria-label="Volver a mis cedularios"><Back /><span>Mis cedularios</span></button>
      <section className="card prep" aria-label={ced.nombre}>
        <h2 className="h2">{ced.nombre}</h2>
        <div className="stats">{r.total} preguntas · {r.respondidas} practicadas · {r.aprobadas} aprobadas{r.promedio != null && <> · promedio <b>{formatoNota(r.promedio)}</b></>}</div>
        <div className="prog" style={{ marginTop: 12, height: 8 }} aria-label={`${r.aprobadas} de ${r.total} aprobadas`}><i style={{ width: `${Math.round((r.aprobadas / Math.max(1, r.total)) * 100)}%` }} /></div>

        {secs.length > 1 && <>
          <label className="l" htmlFor="ced-sec" style={{ marginTop: 18 }}>Unidad</label>
          <select id="ced-sec" className="txt" value={seccion} onChange={(e) => setSeccion(e.target.value)}>
            <option value="">Todo el cedulario</option>
            {secs.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </>}

        <div className="l" style={{ marginTop: 18 }} id="ced-modo">Qué preguntas</div>
        <div className="chips" role="group" aria-labelledby="ced-modo">
          {Object.entries(MODOS).map(([k, m]) => <button key={k} className={'chipb' + (modo === k ? ' on' : '')} aria-pressed={modo === k} onClick={() => setModo(k)}>{m.nombre}</button>)}
        </div>
        <div className="sub" style={{ marginTop: 8 }}>{MODOS[modo].desc}</div>
        <div className="steppers"><Stepper etiqueta="Preguntas en esta ronda" valor={cuantas} min={disponibles ? 1 : 0} max={Math.max(1, disponibles)} onChange={setN} /></div>

        <button className="btn block" style={{ marginTop: 16 }} disabled={!disponibles} onClick={() => onEmpezar(ced.id, armarRonda(ced, { modo, n: cuantas, seccion }))}>
          {disponibles ? `Empezar (${cuantas} ${cuantas === 1 ? 'pregunta' : 'preguntas'})` : 'No hay preguntas con ese filtro'}
        </button>
      </section>

      <h2 className="h2" style={{ margin: '28px 0 0' }}>Todas las preguntas</h2>
      <div className="list" role="list">
        {ced.preguntas.filter((p) => !seccion || p.seccion === seccion).map((p) => {
          const nota = ultimaNota(p);
          return (
            <button key={p.id} role="listitem" className="row" onClick={() => onEmpezar(ced.id, [p.id])}>
              <span style={{ minWidth: 0 }}><b style={{ color: 'var(--mut)', marginRight: 6 }}>{p.n}.</b>{p.pregunta}</span>
              {nota != null && <span className={'chip ' + (nota >= 4 ? 'ok' : 'no')}>{formatoNota(nota)}</span>}
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 18, justifyContent: 'center', margin: '18px 0 8px' }}>
        {r.respondidas > 0 && <button className="linkbtn" onClick={() => setReiniciar(true)}>Reiniciar notas</button>}
        <button className="linkbtn" style={{ color: 'var(--bad)' }} onClick={onBorrar}>Borrar cedulario</button>
      </div>
      {reiniciar && (
        <div className="sheet" role="alertdialog" aria-modal="true" aria-label="Reiniciar notas">
          <div>
            <h2>¿Reiniciar las notas?</h2>
            <p className="sub" style={{ fontSize: 15, margin: '8px 0 18px' }}>Se borran tus notas de las {r.respondidas} preguntas practicadas. Las preguntas y respuestas se mantienen.</p>
            <div className="two"><button className="btn ghost" onClick={() => setReiniciar(false)}>Cancelar</button><button className="btn" onClick={() => { onGuardar(reiniciarProgreso(ced)); setReiniciar(false); }}>Reiniciar</button></div>
          </div>
        </div>
      )}
      {borrar && <ConfirmarBorrar ced={borrar} onNo={() => setBorrar(null)} onSi={() => { onBorrarOk(borrar.id); setBorrar(null); }} />}
    </>
  );
}
