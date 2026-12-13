import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { api, json, useAction, useResource } from '../api';
import { Empty, Notice, Pager, Status } from '../components';
import { date, shiftDay, today, type Page, type Program } from '../types';
import { useOwner } from './Clients';
import { Start, Targets } from './Programs';

interface Entry {
  date:string; name:string; status:'planned'|'completed'|'in_progress'; sessionId:string|null;
  calendarEntryId:string|null; canEdit:boolean; exercises:{name:string;exerciseDbId?:string|null;targetSets:number|null;targetReps:number|null}[];
}
const labels = {planned:'Planificat',completed:'Finalizat',in_progress:'În curs'};
function Schedule({selected,initial,reload}:{selected:string;initial:string;reload:()=>void}) {
  const {base,client} = useOwner();
  const [page,setPage] = useState(1);
  const plans = useResource<Page<Program>>(base+'/programs?template=false&pageSize=20&page='+page);
  const [day,setDay] = useState(initial);
  const action = useAction();
  const navigate = useNavigate();
  return <section className="panel filter-panel form-stack">
    <h2>{client?'Planifică pentru '+client.name:'Programează antrenament'}</h2>
    <p className="muted">{date(selected)}</p><Status {...plans}/>
    {plans.data && !!plans.data.total && <>
      <label>Program și zi<select value={day} onChange={e=>setDay(e.target.value)}>
        <option value="">Alege o zi din program</option>
        {day && !plans.data.items.some(p=>p.days.some(d=>d.id===day)) && <option value={day}>Ziua selectată din program</option>}
        {plans.data.items.map(p=><optgroup key={p.id} label={p.name}>{p.days.map(d=><option key={d.id} value={d.id}>{p.name} · {d.name}</option>)}</optgroup>)}
      </select></label>
      {plans.data.total>20 && <Pager {...plans.data} onChange={setPage}/>}
      <button className="button primary" disabled={!day || action.busy} onClick={()=>action.run(async ()=>{
        await api(base+'/calendar',json('POST',{scheduledDate:selected,programDayId:day}));
        reload();
      })}>Confirmă programarea</button>
    </>}
    <Link className="text-link" to={base+'/programs/new?date='+selected}>Creează un program</Link>
    {client && <Templates selected={selected}/>}
    <Notice error={action.error}/>
    <button className="text-button" onClick={()=>navigate(base+'/calendar?date='+selected,{replace:true})}>Închide</button>
  </section>;
}
function Templates({selected}:{selected:string}) {
  const {base} = useOwner();
  const [page,setPage] = useState(1);
  const templates = useResource<Page<Program>>('/programs?template=true&pageSize=10&page='+page);
  const action = useAction();
  const navigate = useNavigate();
  return <><Status {...templates}/>{templates.data?.items.map(t=><button key={t.id} disabled={action.busy} className="button secondary small"
    onClick={()=>action.run(async ()=>{
      const copy = await api<Program>(base+'/programs',json('POST',{templateId:t.id}));
      navigate(base+'/programs/'+copy.id+'/edit?date='+selected);
    })}>Copiază șablonul „{t.name}”</button>)}
    {templates.data && templates.data.total>10 && <Pager {...templates.data} onChange={setPage}/>}<Notice error={action.error}/></>;
}
function Workout({entry,reload}:{entry:Entry;reload:(day:string)=>void}) {
  const {base,client} = useOwner();
  const [move,setMove] = useState('');
  const action = useAction();
  const path = base+'/calendar/'+entry.calendarEntryId;
  return <article className="panel filter-panel form-stack">
    <div className="flex flex-wrap gap-2 justify-between"><h3>{entry.name}</h3><span className="pill purple">{labels[entry.status]}</span></div>
    {entry.exercises[0]?.targetSets && <Targets items={entry.exercises}/>}
    {entry.sessionId ? <Link className="button secondary" to={base+(client || entry.status==='completed'?'/history/':'/sessions/')+entry.sessionId}>
      {client || entry.status==='completed'?'Vezi detalii':'Continuă sesiunea'}</Link> :
      !client && <Start source={{calendarEntryId:entry.calendarEntryId!}}/>}
    {entry.canEdit && <>
      {move && <form className="form-stack" onSubmit={e=>{
        e.preventDefault(); void action.run(async ()=>{
          await api(path,json('PATCH',{scheduledDate:move})); reload(move);
        });
      }}><label>Data nouă<input type="date" required value={move} onChange={e=>setMove(e.target.value)}/></label>
        <button className="button secondary small" disabled={action.busy}>Salvează data</button></form>}
      <div className="flex flex-wrap gap-3 justify-between">
        <button className="text-button" onClick={()=>setMove(move?'':entry.date)}>{move?'Renunță':'Reprogramează'}</button>
        <button className="text-button" disabled={action.busy} onClick={()=>{
          if (confirm('Anulezi această programare?')) void action.run(async ()=>{await api(path,json('DELETE'));reload(entry.date);});
        }}>Anulează programarea</button>
      </div>
    </>}
    <Notice error={action.error}/>
  </article>;
}
export function Calendar() {
  const {base,client,timezone} = useOwner();
  const [params,setParams] = useSearchParams();
  const now = today(timezone);
  const raw = params.get('date') ?? '';
  const selected = /^[1-9]\d{3}-\d\d-\d\d$/.test(raw) && Number.isFinite(Date.parse(raw)) && shiftDay(raw,0)===raw ? raw : now;
  const first = selected.slice(0,8)+'01';
  const next = shiftDay(first,32).slice(0,8)+'01';
  const last = shiftDay(next,-1);
  const offset = (new Date(first).getUTCDay()+6)%7;
  const result = useResource<{entries:Entry[]}>(base+'/calendar?from='+first+'&to='+last);
  const entries = result.data?.entries.filter(x=>x.date===selected);
  const day = params.get('day');
  function select(date:string) { setParams(day!==null ? {date,day} : {date}); }
  function reload(date:string) { setParams({date},{replace:true}); result.retry(); }
  return <><div className="page-heading"><div><span className="eyebrow">{timezone}</span>
    <h1>{client?'Calendar · '+client.name:'Calendarul meu'}<span className="text-purple">.</span></h1></div>
    <button className="button secondary" onClick={()=>select(now)}>Astăzi</button></div>
    <div className="calendar-layout">
      <section className="panel filter-panel form-stack">
        <div className="flex justify-between items-center">
          <button className="icon-button" aria-label="Luna precedentă" onClick={()=>select(shiftDay(first,-1).slice(0,8)+'01')}><ChevronLeft/></button>
          <h2 className="capitalize">{new Date(first).toLocaleDateString('ro-RO',{month:'long',year:'numeric',timeZone:'UTC'})}</h2>
          <button className="icon-button" aria-label="Luna următoare" onClick={()=>select(next)}><ChevronRight/></button>
        </div>
        <div className="month-grid">
          {['Lu','Ma','Mi','Jo','Vi','Sâ','Du'].map(d=><span key={d}>{d}</span>)}
          {Array.from({length:Number(last.slice(8))},(_,i)=>{
            const value=shiftDay(first,i);
            const count=result.data?.entries.filter(x=>x.date===value).length;
            return <button key={value} style={i===0?{gridColumnStart:offset+1}:undefined} aria-pressed={selected===value}
              aria-current={value===now?'date':undefined} aria-label={date(value)+(count?' · '+count+' antrenamente':'')}
              onClick={()=>select(value)}>{i+1}{!!count && <span/>}</button>;
          })}
        </div>
        <label>Data selectată<input type="date" value={selected} onChange={e=>{if(e.target.value) select(e.target.value);}}/></label>
      </section>
      <section className="form-stack">
        <h2>{date(selected)}</h2><Status {...result}/>
        {entries && <>
          {entries.length===0 && day===null && <div className="panel"><Empty title="Nu ai antrenamente în această zi"/></div>}
          {entries.map(x=><Workout key={x.calendarEntryId ?? x.sessionId} entry={x} reload={reload}/>)}
          {day!==null ? <Schedule key={day} initial={day} selected={selected} reload={()=>reload(selected)}/> :
            <button className="button primary" onClick={()=>setParams({date:selected,day:''})}><Plus size={18}/>{client?'Planifică pentru '+client.name:'Programează antrenament'}</button>}
        </>}
      </section>
    </div></>;
}
