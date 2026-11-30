import { useEffect, useRef, useState } from 'react';
import { Back, Check, Cross, Mic, Stop } from '../icons.jsx';
import BotonPantallaCompleta from './BotonPantallaCompleta.jsx';
import { formatoNota, mensajeNota, notaDeIdeas } from '../lib/grade.js';
import { evaluarExplicacion } from '../lib/groq.js';
import { hayIA, calentar } from '../lib/ai.js';
import { empezarDictado, pararDictado, soportado } from '../lib/voice.js';
import { hablar, callar, puedeHablar } from '../lib/hablar.js';
import { enunciado, AUTO, corregirRapido } from '../lib/cedulario.js';

const palabras = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

// Interrogación de un cedulario: la app LEE la pregunta en voz alta, tú respondes HABLANDO
// y te corrige con la respuesta del cedulario. Si no hay IA, te autoevalúas con la respuesta a la vista.
export default function Cedula({ ced, ronda, onIntento, onSalir }) {
  const [i, setI] = useState(0);
  const [fase, setFase] = useState('preguntar'); // preguntar | evaluando | resultado | fin
  const [texto, setTexto] = useState('');
  const [oyendo, setOyendo] = useState(false);
  const [error, setError] = useState('');
  const [ev, setEv] = useState(null); // { ideas, resumen, nota } o { auto: nota }
  const [notas, setNotas] = useState([]);
  const [voz, setVoz] = useState(() => puedeHablar());
  const base = useRef('');
  const abort = useRef(null);
  const p = ced.preguntas.find((x) => x.id === ronda[i]);
  const ia = hayIA();
  const mic = soportado();

  const escuchar = async () => {
    setError('');
    callar();
    base.current = texto ? texto.trimEnd() + ' ' : '';
    setOyendo(true);
    await empezarDictado((t) => setTexto(base.current + t), () => setOyendo(false), (m) => { setError(m); setOyendo(false); });
  };
  const parar = async () => { await pararDictado(); setOyendo(false); };

  // Cada pregunta nueva: se lee en voz alta y, al terminar de leerla, se abre el micrófono solo.
  useEffect(() => {
    if (fase !== 'preguntar' || !p) return undefined;
    if (voz) hablar(enunciado(p), () => { if (mic) escuchar(); });
    return () => callar();
  }, [i, fase === 'preguntar']); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { calentar(); return () => { callar(); pararDictado(); abort.current?.abort(); }; }, []);

  if (!p) return null;

  // Corrección en dos tiempos: al instante con la comparación local, y la IA la afina en segundo plano
  // (con la IA offline del teléfono puede tardar mucho, así que nunca se espera por ella).
  const evaluar = async () => {
    if (oyendo) await parar();
    if (palabras(texto) < 6) { setError('Responde un poco más (al menos una o dos frases) para poder corregirte.'); return; }
    setError('');
    callar();
    const rapida = corregirRapido(p.respuesta, texto);
    const nota = notaDeIdeas(rapida.ideas);
    const pid = p.id;
    setEv({ ...rapida, nota, afinando: ia });
    setNotas((n) => [...n, nota]);
    onIntento(pid, { nota, rapida: true, respuesta: texto.slice(0, 3000) });
    setFase('resultado');
    if (voz) hablar(`${formatoNota(nota)}. ${mensajeNota(nota)}.`);
    if (!ia) return;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    try {
      const r = await evaluarExplicacion(`PREGUNTA: ${p.pregunta}
RESPUESTA DEL CEDULARIO:
${p.respuesta}`, texto, { signal: ac.signal });
      if (ac.signal.aborted) return;
      const n2 = notaDeIdeas(r.ideas);
      setEv({ ...r, nota: n2 });
      setNotas((n) => [...n.slice(0, -1), n2]);
      onIntento(pid, { nota: n2, respuesta: texto.slice(0, 3000), reemplaza: true });
    } catch (e) {
      if (e?.name !== 'AbortError' && !ac.signal.aborted) setEv((x) => (x ? { ...x, afinando: false } : x));
    }
  };
  const verRespuesta = async () => { if (oyendo) await parar(); callar(); setEv(null); setFase('resultado'); };
  const autoNota = (k) => { const nota = AUTO[k]; setEv({ auto: nota, nota }); setNotas((n) => [...n, nota]); onIntento(p.id, { nota, auto: true, respuesta: texto.slice(0, 3000) }); };
  const siguiente = () => {
    callar(); abort.current?.abort();
    setTexto(''); setEv(null); setError('');
    if (i + 1 < ronda.length) { setI(i + 1); setFase('preguntar'); } else setFase('fin');
  };
  const reintentar = () => { abort.current?.abort(); setTexto(''); setEv(null); setFase('preguntar'); };

  if (fase === 'fin') {
    const prom = notas.length ? Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 10) / 10 : null;
    return (
      <div className="page">
        <div className="bar"><button className="ibtn" aria-label="Volver" onClick={onSalir}><Back /></button><div className="crumb">{ced.nombre}</div></div>
        <div className="gcard" style={{ marginTop: 24 }}>
          {prom != null && <div className={'nota' + (prom < 4 ? ' bajo' : '')}><b>{formatoNota(prom)}</b><span>de 7,0</span></div>}
          <div><div className="gt">{prom != null ? mensajeNota(prom) : 'Ronda terminada'}</div><div className="sub" style={{ marginTop: 6, fontSize: 14 }}>{notas.length} de {ronda.length} preguntas corregidas · {notas.filter((n) => n >= 4).length} aprobadas</div></div>
        </div>
        <button className="btn block" style={{ marginTop: 20 }} onClick={onSalir}>Volver al cedulario</button>
      </div>
    );
  }

  const conResultado = fase === 'resultado';
  const bien = ev?.ideas?.filter((x) => x.estado === 'bien') || [];
  const mal = ev?.ideas?.filter((x) => x.estado !== 'bien') || [];
  return (
    <div className="page">
      <div className="bar">
        <button className="ibtn" aria-label="Salir" onClick={onSalir}><Back /></button>
        <div className="crumb" style={{ flex: 1, minWidth: 0 }}>{ced.nombre} · {i + 1} de {ronda.length}</div>
        {puedeHablar() && <button className="chipmini" aria-pressed={voz} onClick={() => { if (voz) callar(); setVoz(!voz); }}>{voz ? '🔊 Voz' : '🔇 Voz'}</button>}
        <BotonPantallaCompleta />
      </div>
      <div style={{ marginTop: 20 }}>
        <div className="crumb" style={{ color: 'var(--acc)' }}>Pregunta {p.n}{p.seccion ? ` · ${p.seccion}` : ''}</div>
        <h1 style={{ fontSize: 28, marginTop: 8, lineHeight: 1.2 }}>{enunciado(p)}</h1>
        {voz && fase === 'preguntar' && <button className="chipmini" style={{ marginTop: 10 }} onClick={() => hablar(enunciado(p))}>↻ Repetir pregunta</button>}
      </div>

      {!conResultado && (
        <>
          <div style={{ marginTop: 18, flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <label className="l" htmlFor="resp">{mic ? 'Tu respuesta (habla; se escribe sola)' : 'Tu respuesta'}</label>
            <textarea id="resp" className="exp" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={mic ? 'Toca el micrófono y responde en voz alta, como en la interrogación…' : 'Escribe tu respuesta…'} disabled={fase === 'evaluando'} />
            <div className="sub" style={{ marginTop: 8 }}>{oyendo ? '● Escuchando… toca el cuadrado cuando termines' : `${palabras(texto)} palabras`}</div>
          </div>
          {error && <div className="notice" role="alert">{error}</div>}
          <div className="two" style={{ marginTop: 16, alignItems: 'center' }}>
            {mic && (
              <button className="ibtn" style={{ flex: 'none', width: 64, height: 64, borderRadius: 22, color: oyendo ? 'var(--bad)' : 'var(--acc)', borderColor: oyendo ? 'var(--bad-bar)' : 'var(--line2)' }}
                aria-label={oyendo ? 'Terminar de hablar' : 'Responder hablando'} onClick={oyendo ? parar : escuchar} disabled={fase === 'evaluando'}>{oyendo ? <Stop /> : <Mic size={28} />}</button>
            )}
            <button className="btn" style={{ height: 64, borderRadius: 22, fontSize: 17 }} onClick={evaluar}>Corregir mi respuesta</button>
          </div>
          {<button className="linkbtn" style={{ marginTop: 14, alignSelf: 'center' }} onClick={verRespuesta}>No la sé · ver respuesta</button>}
        </>
      )}

      {conResultado && (
        <>
          {ev && (
            <div className="gcard" style={{ marginTop: 18 }}>
              <div className={'nota' + (ev.nota < 4 ? ' bajo' : '')} aria-label={`Nota ${formatoNota(ev.nota)} de 7`}><b>{formatoNota(ev.nota)}</b><span>de 7,0</span></div>
              <div><div className="gt">{mensajeNota(ev.nota)}</div>{ev.ideas && <div className="sub" style={{ marginTop: 6, fontSize: 14 }}>Cubriste {bien.length} de {ev.ideas.length} ideas{ev.rapida ? (ev.afinando ? ' · la IA está revisando para afinar la nota…' : ' · corrección rápida') : ' · corregida por la IA'}</div>}</div>
            </div>
          )}
          {ev?.resumen && <p style={{ margin: '14px 0 0', fontSize: 15, lineHeight: 1.5, color: 'var(--mut)' }}>{ev.resumen}</p>}
          {ev?.ideas && <div className="cols">
            {bien.length > 0 && <section className="box ok"><h3><Check /> Bien dicho</h3><ul>{bien.map((x, k) => <li key={k}>{x.idea}</li>)}</ul></section>}
            {mal.length > 0 && <section className="box mal"><h3><Cross /> Mal o faltó</h3><ul>{mal.map((x, k) => <li key={k}><b style={{ fontWeight: 600 }}>{x.estado === 'incorrecto' ? 'Dijiste: ' : x.estado === 'parcial' ? 'Incompleto: ' : 'Faltó: '}</b>{x.estado === 'incorrecto' ? `“${x.dijiste || x.idea}”` : x.idea}{x.comentario && <span className="fix">{x.comentario}</span>}</li>)}</ul></section>}
          </div>}
          {texto.trim() && !ev?.ideas && <section className="card"><div className="l">Lo que respondiste</div><p style={{ margin: '6px 0 0', lineHeight: 1.5 }}>{texto}</p></section>}
          <section className="ref">
            <div className="eyebrow">Respuesta del cedulario</div>
            <p style={{ whiteSpace: 'pre-line' }}>{p.respuesta}</p>
          </section>
          {!ev
            ? <>
              <div className="l" style={{ marginTop: 18, textAlign: 'center' }}>¿Cómo te fue?</div>
              <div className="two" style={{ marginTop: 8 }}>
                <button className="btn ghost" onClick={() => autoNota('no')}>No la sabía</button>
                <button className="btn ghost" onClick={() => autoNota('medio')}>Más o menos</button>
                <button className="btn" onClick={() => autoNota('si')}>La sabía</button>
              </div>
            </>
            : <div className="two" style={{ marginTop: 20 }}>
              <button className="btn ghost" onClick={reintentar}>Intentar de nuevo</button>
              <button className="btn" onClick={siguiente}>{i + 1 < ronda.length ? 'Siguiente pregunta' : 'Terminar'}</button>
            </div>}
        </>
      )}
    </div>
  );
}
