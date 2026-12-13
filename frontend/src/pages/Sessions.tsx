import { ExerciseGuide } from '../ExerciseGuide';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, Plus, Save, Trash2, Trophy, Dumbbell } from 'lucide-react';
import { api, json, useAction, useResource } from '../api';
import { useOwner } from './Clients';
import { DateFields, Empty, Notice, Pager, Status, useUnsavedChanges } from '../components';
import { date, number, equipment, type ExerciseOption, type Page, type Session, type SessionSummary } from '../types';
export function NewSession() {
  const [params] = useSearchParams();
  const catalog = useResource<ExerciseOption[]>('/exercises/options'); const [exerciseId,setExerciseId] = useState(params.get('exerciseId') ?? ''); const [busy,setBusy] = useState(false); const [error,setError] = useState(''); const navigate = useNavigate();
  const selected = catalog.data?.find(x=>x.id===exerciseId);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { const session = await api<Session>('/sessions',json('POST',{exerciseId})); navigate(`/sessions/${session.id}`,{replace: true}); }
    catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  return <><div className="page-heading"><div><span className="eyebrow">MAI APROAPE DE URMĂTORUL PR</span><h1>Înregistrează performanță<span className="text-purple">.</span></h1><p className="muted">Alege un exercițiu, salvează seriile și finalizează sesiunea.</p></div></div><section className="panel narrow"><span className="feature-icon"><Dumbbell/></span><h2>Cu ce te antrenezi astăzi?</h2><p className="muted">O sesiune rapidă urmărește un singur exercițiu. Recordul se calculează după finalizare.</p><Status {...catalog}/>{catalog.data && <form className="form-stack" onSubmit={submit}><label>Exercițiu<select required value={exerciseId} onChange={e => setExerciseId(e.target.value)}><option value="">Selectează un exercițiu</option>{catalog.data.map(e => <option key={e.id} value={e.id}>{e.name} · {equipment[e.type]}</option>)}</select></label>{selected && <ExerciseGuide movement={selected} card/>}<Notice error={error}/><button className="button primary" disabled={busy || !selected}>{busy ? 'Se creează…' : 'Începe sesiunea'}</button><Link className="text-link" to="/records">Înapoi la recorduri</Link></form>}</section></>;
}

type Draft = { exercise:string; setNumber:number; weightKg:string; reps:string };
function initialRows(session:Session) {
  return session.exercises.flatMap(x=>{
    const rows:Draft[] = x.sets.map(s=>({exercise:x.id,setNumber:s.setNumber,weightKg:s.weightKg,reps:String(s.reps)}));
    for (let i=1;i<=(x.targetSets ?? 0);i++) {
      if (!rows.some(r=>r.setNumber===i)) rows.push({exercise:x.id,setNumber:i,weightKg:'',reps:''});
    }
    return rows.sort((a,b)=>a.setNumber-b.setNumber);
  });
}
export function SessionPage() {
  const {base} = useOwner();
  const {id} = useParams();
  const result = useResource<Session>(base+'/sessions/'+id);
  return result.data ? <Workout key={id} initial={result.data}/> : <Status {...result}/>;
}
function Workout({initial}:{initial:Session}) {
  const {base,client,timezone} = useOwner();
  const {search,state} = useLocation();
  const navigate = useNavigate();
  const [session,setSession] = useState(initial);
  const [rows,setRows] = useState(()=>initialRows(initial));
  const [message,setMessage] = useState(state?.completed?'Antrenament salvat.':'');
  const {run,busy,error} = useAction();
  const completed = session.status==='completed';
  const readOnly = completed || !!client;
  const path = '/sessions/'+session.id;
  const url = (r:Draft)=>path+'/exercises/'+r.exercise+'/sets/'+r.setNumber;
  const original = (r:Draft)=>session.exercises.find(x=>x.id===r.exercise)?.sets.find(s=>s.setNumber===r.setNumber);
  function saved(r:Draft) {
    const s = original(r);
    return !!s && r.weightKg!=='' && Number(s.weightKg)===Number(r.weightKg) && String(s.reps)===r.reps;
  }
  const dirty = rows.filter(r=>!saved(r) && (original(r) || r.weightKg || r.reps));
  const leave = useUnsavedChanges(!readOnly && dirty.length>0);
  function update(row:Draft,patch:Partial<Draft>) {
    setRows(rows.map(r=>r===row?{...r,...patch}:r)); setMessage('');
  }
  async function save(row:Draft) {
    const updated = await api<Session>(url(row),json('PUT',{weightKg:row.weightKg,reps:Number(row.reps)}));
    setSession(updated);
  }
  function remove(row:Draft) {
    setMessage('');
    void run(async ()=>{
      if (original(row)) {
        await api(url(row),json('DELETE'));
        setSession(await api<Session>(path));
      }
      setRows(rows.filter(r=>r!==row)); setMessage('Seria a fost eliminată.');
    });
  }
  function complete() {
    setMessage('');
    void run(async ()=>{
      for (const r of dirty) {
        if (!/^(0|[1-9]\d{0,3})(\.\d{1,2})?$/.test(r.weightKg) || !Number.isInteger(Number(r.reps)) || +r.reps<1 || +r.reps>1000)
          throw new Error('Verifică greutatea și repetările la '+session.exercises.find(x=>x.id===r.exercise)?.name+', seria '+r.setNumber+'.');
      }
      for (const r of dirty) await save(r);
      await api<Session>(path+'/complete',json('POST'));
      leave(); navigate('/history/'+session.id+search,{replace:true,state:{completed:true}});
    });
  }
  const time = new Intl.DateTimeFormat('ro-RO',{timeZone:timezone,dateStyle:'medium',timeStyle:'short'});
  return <><Link className="text-link back-link" to={base+'/history'+search}>Înapoi la istoric</Link>
    <div className="page-heading"><div><span className="eyebrow">{completed?'FINALIZAT':'ÎN CURS'}</span><h1>{session.name}</h1>
      <p className="muted">{time.format(new Date(session.completedAt ?? session.startedAt))} · {session.exercises.length} {session.exercises.length===1?'exercițiu':'exerciții'}</p></div>
      <span className="pill purple">{readOnly?'Doar citire':'În curs'}</span></div>
    <Notice success={message}/>
    {completed && session.newRecords.map(r=><div className="pr-celebration" key={r.id}><Trophy size={30}/><div>
      <strong>{r.previousWeightKg===null?'Primul record personal!':'Un nou record personal!'}</strong>
      <p>{r.name} · {number(r.newWeightKg)} kg {r.previousWeightKg!==null && '· anterior '+number(r.previousWeightKg)+' kg'}</p>
    </div></div>)}
    {!readOnly && <p className="muted mb-5">La finalizare se salvează și seriile completate. Lasă necompletate seriile pe care nu le-ai efectuat.</p>}
    <div className="form-stack">
      {session.exercises.map((x,index)=>{
        const local = rows.filter(r=>r.exercise===x.id);
        const next = Array.from({length:100},(_,i)=>i+1).find(n=>!local.some(r=>r.setNumber===n));
        return <section className="panel session-panel" key={x.id}>
          <div className="section-heading"><div><h2>{index+1}. {x.name}</h2><ExerciseGuide movement={x}/></div>
            {x.targetSets && <span className="pill purple">Țintă · {x.targetSets} × {x.targetReps}</span>}</div>
          {readOnly ? <>
            {x.sets.map(s=><div key={s.id} className="target-line"><span>Seria {s.setNumber}</span><strong>{number(s.weightKg)} kg × {s.reps}</strong></div>)}
            {!x.sets.length && <p className="muted">Nicio serie salvată.</p>}
            {!client && <Link className="text-link inline-block mt-4" to={'/progress?exerciseId='+x.exerciseId}>Vezi progresul acestui exercițiu</Link>}
          </> : <>
            {local.map(r=><form className="set-row" key={r.setNumber} onSubmit={e=>{
              e.preventDefault(); setMessage('');
              void run(async ()=>{await save(r);setMessage(x.name+' · Seria '+r.setNumber+' a fost salvată.');});
            }}>
              <span className="set-number">{r.setNumber}</span>
              <label>Greutate (kg)<input type="number" min="0" max="9999.99" step="0.01" value={r.weightKg} required disabled={busy} onChange={e=>update(r,{weightKg:e.target.value})}/></label>
              <label>Repetări<input type="number" min="1" max="1000" value={r.reps} required disabled={busy} onChange={e=>update(r,{reps:e.target.value})}/></label>
              <span className={'save-status '+(saved(r)?'is-saved':'')}>{saved(r)?<><Check size={15}/>Salvat</>:dirty.includes(r)?'Nesalvat':'Necompletat'}</span>
              <div className="set-actions"><button className="button secondary small" disabled={busy || saved(r)}><Save size={16}/>Salvează</button>
                <button type="button" className="icon-button danger" aria-label={'Șterge seria '+r.setNumber} disabled={busy} onClick={()=>remove(r)}><Trash2 size={18}/></button></div>
            </form>)}
            <button className="button secondary" disabled={busy || !next} onClick={()=>setRows([...rows,{exercise:x.id,setNumber:next!,weightKg:'',reps:''}].sort((a,b)=>a.setNumber-b.setNumber))}><Plus size={17}/>Adaugă serie</button>
          </>}
        </section>;
      })}
    </div>
    <Notice error={error}/>
    <div className="session-footer"><div><span className="muted">Volum {completed?'total':'salvat'}</span><strong>{number(session.volume)} <small>kg × repetări</small></strong></div>
      {!readOnly && <button className="button primary" disabled={busy || (!dirty.length && !rows.some(saved))} onClick={complete}><Check size={18}/>{busy?'Se salvează…':'Finalizează antrenamentul'}</button>}
      {completed && !client && <Link to="/records" className="button primary">Vezi recordurile</Link>}
    </div>
  </>;
}
export function History() {
  const {base,client,timezone} = useOwner();
  const [params,setParams] = useSearchParams();
  const status = params.get('status') ?? 'completed';
  const query = new URLSearchParams(params);
  query.set('pageSize','10');
  if (status) query.set('status',status); else query.delete('status');
  const result = useResource<Page<SessionSummary>>(base+'/sessions?'+query);
  return <><div className="page-heading"><div><span className="eyebrow">FIECARE SESIUNE ARE O POVESTE</span><h1>Istoric{client?' · '+client.name:''}<span className="text-purple">.</span></h1></div>
    {!client && <Link to="/records/new" className="button primary"><Plus size={18}/>Sesiune nouă</Link>}</div>
    <div className="tabs" role="group" aria-label="Filtrează sesiunile">{[['completed','Finalizate'],['in_progress','În curs'],['','Toate']].map(([value,label])=>
      <button key={value} aria-pressed={status===value} className={status===value?'active':''} onClick={()=>{params.set('status',value);params.delete('page');setParams(params);}}>{label}</button>)}</div>
    <form key={params.toString()} className="panel filter-panel control-row mb-5" onSubmit={e=>{
      e.preventDefault();const form = new FormData(e.currentTarget);
      const next = new URLSearchParams({status});
      for (const field of ['from','to']) if (form.get(field)) next.set(field,String(form.get(field)));
      setParams(next);
    }}><DateFields from={params.get('from') ?? ''} to={params.get('to') ?? ''}/><button className="button primary" disabled={result.loading}>Aplică</button></form>
    <Status {...result}/>{result.data && <><section className="panel">{result.data.items.length ? result.data.items.map(s=>
      <Link className="activity-row" to={base+(client || s.completedAt?'/history/':'/sessions/')+s.id+'?'+params} key={s.id}>
        <span className="row-icon"><Dumbbell/></span><div><strong>{s.name}</strong><span>{date(s.completedAt ?? s.startedAt,timezone)} · {s.exerciseCount} {s.exerciseCount===1?'exercițiu':'exerciții'} · {number(s.volume)} kg × rep.</span></div>
        <span className="pill purple">{s.completedAt || client?'Vezi detalii':'Continuă sesiunea'}</span>
      </Link>) : <Empty title="Nicio sesiune în această listă"/>}</section>
      <Pager {...result.data} onChange={page=>{params.set('page',String(page));setParams(params);}}/></>}
  </>;
}
