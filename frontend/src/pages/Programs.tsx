import { ExerciseGuide } from '../ExerciseGuide';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, CalendarPlus, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { api, json, useAction, useResource } from '../api';
import { Empty, Notice, Pager, Status, useUnsavedChanges } from '../components';
import type { Day, ExerciseOption, Page, Program, Session, Target } from '../types';
import { useOwner } from './Clients';
import { Exercises } from './Exercises';

const weekdays = ['Fără zi fixă','Luni','Marți','Miercuri','Joi','Vineri','Sâmbătă','Duminică'];
function useProgramLinks() {
  const {base,client} = useOwner();
  const [params] = useSearchParams();
  const date = params.get('date');
  const query = date ? '?date='+encodeURIComponent(date) : '';
  return {base,client,date,query,list:base+'/programs'};
}
export function Programs() {
  const {list,client,query} = useProgramLinks();
  const [page,setPage] = useState(1);
  const plans = useResource<Page<Program>>(list+'?page='+page+'&pageSize=9');
  return <><div className="page-heading"><div><span className="eyebrow">PLANUL DE ANTRENAMENT</span>
    <h1>Programe<span className="text-purple">.</span></h1><p className="muted">{client?'Planuri atribuite pentru '+client.name:'Organizează exercițiile pe zile și stabilește țintele.'}</p></div>
    <Link to={list+'/new'+query} className="button primary"><Plus size={18}/>Program nou</Link></div>
    <Status {...plans}/>
    {plans.data && (plans.data.total ? <><div className="exercise-grid">
      {plans.data.items.map(p=><article className="exercise-card form-stack" key={p.id}>
        <div><span className="exercise-group">{p.isTemplate?'Șablon':p.days.length===1?'O zi':p.days.length+' zile'}</span><h2>{p.name}</h2></div>
        <p className="muted">{p.days.map(d=>d.name).join(' · ')}</p>
        <Link className="button secondary small mt-auto" to={list+'/'+p.id+query}>Deschide</Link>
      </article>)}</div><Pager {...plans.data} onChange={setPage}/></> :
      <div className="panel"><Empty title="Creează primul program"><p>Începe cu o zi de antrenament și adaugă exerciții din bibliotecă.</p>
        <Link to={list+'/new'+query} className="text-link">Program nou</Link></Empty></div>)}
  </>;
}
export function Start({source,resume=false}: {source:{programDayId:string}|{calendarEntryId:string};resume?:boolean}) {
  const navigate = useNavigate();
  const action = useAction();
  return <div><button className="button primary small" disabled={action.busy} onClick={()=>action.run(async ()=>{
    const session = await api<Session>('/sessions',json('POST',source));
    navigate((session.status==='completed'?'/history/':'/sessions/')+session.id);
  })}><Play size={16}/>{resume?'Continuă sesiunea':'Începe antrenamentul'}</button><Notice error={action.error}/></div>;
}
export function Targets({items}: {items: {name:string;exerciseDbId?:string|null;targetSets:number|null;targetReps:number|null}[]}) {
  return <ol>{items.map((x,i)=><li className="target-line" key={i}><span>{x.name}<ExerciseGuide movement={x}/></span>
    {x.targetSets && <strong className="pill purple">{x.targetSets} × {x.targetReps}</strong>}</li>)}</ol>;
}
export function ProgramPage({edit=false}: {edit?:boolean}) {
  const {id} = useParams();
  const {list,base,client,date,query} = useProgramLinks();
  const result = useResource<Program>(list+'/'+id);
  const action = useAction();
  const navigate = useNavigate();
  const p = result.data;
  if (!p) return <Status {...result}/>;
  if (edit) return <Editor key={p.id} program={p}/>;
  return <><Link className="text-link back-link" to={list+query}>Înapoi la programe</Link>
    <div className="page-heading"><div><span className="eyebrow">{p.isTemplate?'ȘABLON':'PROGRAM'}</span><h1>{p.name}</h1>
      <p className="muted">{p.description}</p></div><Link className="button secondary" to={list+'/'+id+'/edit'+query}><Pencil size={16}/>Editează</Link></div>
    {p.isTemplate && <><button className="button primary mb-5" disabled={action.busy} onClick={()=>action.run(async ()=>{
      const copy = await api<Program>(list,json('POST',{templateId:p.id}));
      navigate(list+'/'+copy.id+'/edit'+query);
    })}>Creează program din șablon</button><Notice error={action.error}/></>}
    <div className="form-stack">{p.days.map((d,i)=><section className="panel filter-panel" key={d.id}>
      <span className="eyebrow">ZIUA {i+1} · {weekdays[d.weekday ?? 0]}</span><h2>{d.name}</h2>
      <Targets items={d.exercises}/>
      {!p.isTemplate && <div className="flex flex-wrap gap-3 mt-4">
        {!client && <Start source={{programDayId:d.id}} resume={!!d.sessionId}/>}
        <Link className="button secondary small" to={base+'/calendar'+(query?query+'&':'?')+'day='+d.id}>
          <CalendarPlus size={16}/>{date?'Programează pe '+date:'Adaugă în calendar'}</Link>
      </div>}
    </section>)}</div></>;
}

type DraftDay = Pick<Day,'name'|'weekday'|'exercises'> & {id?:string;key:string};
const blank = ():DraftDay => ({name:'',weekday:null,exercises:[],key:crypto.randomUUID()});
function Controls({index,count,change,label}: {index:number;count:number;change:(delta:number)=>void;label:string}) {
  return <div className="flex">
    <button type="button" className="icon-button" disabled={!index} aria-label={'Mută mai sus '+label} onClick={()=>change(-1)}><ArrowUp size={17}/></button>
    <button type="button" className="icon-button" disabled={index===count-1} aria-label={'Mută mai jos '+label} onClick={()=>change(1)}><ArrowDown size={17}/></button>
    <button type="button" className="icon-button danger" aria-label={'Elimină '+label} onClick={()=>change(0)}><Trash2 size={17}/></button>
  </div>;
}
function move<T>(items:T[],index:number,delta:number) {
  const next = [...items];
  const [item] = next.splice(index,1);
  if (delta) next.splice(index+delta,0,item);
  return next;
}
function Picker({onClose}:{onClose:(items:ExerciseOption[])=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items,setItems] = useState<ExerciseOption[]>([]);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={dialog} onCancel={()=>onClose([])} aria-label="Adaugă exerciții">
    <Exercises selected={items} onToggle={item=>setItems(items.some(x=>x.id===item.id)?items.filter(x=>x.id!==item.id):[...items,item])}/>
    <div className="picker-footer"><button className="button secondary" onClick={()=>onClose([])}>Anulează</button>
      <button className="button primary" disabled={!items.length} onClick={()=>onClose(items)}>Adaugă selecția ({items.length})</button></div>
  </dialog>;
}
export function Editor({program}: {program?:Program}) {
  const {list,query,client,date} = useProgramLinks();
  const [name,setName] = useState(program?.name ?? '');
  const [description,setDescription] = useState(program?.description ?? '');
  const [template,setTemplate] = useState(program?.isTemplate ?? false);
  const [days,setDays] = useState<DraftDay[]>(()=>program?.days.map(d=>({...d,key:d.id})) ?? [blank()]);
  const [picker,setPicker] = useState<number>();
  const [dirty,setDirty] = useState(false);
  const saved = useUnsavedChanges(dirty);
  const navigate = useNavigate();
  const action = useAction();
  function update(next:DraftDay[]) { setDays(next); setDirty(true); }
  function patch(index:number,change:Partial<DraftDay>) { update(days.map((d,i)=>i===index?{...d,...change}:d)); }
  const invalid = days.findIndex(d=>!d.exercises.length);
  return <><Link className="text-link back-link" to={list+query}>Înapoi la programe</Link>
    <div className="page-heading"><div><h1>{program?'Editează programul':'Program nou'}<span className="text-purple">.</span></h1>
      <p className="muted">{client?.name} {date && '· '+date}</p></div></div>
    <form onChange={()=>setDirty(true)} onSubmit={e=>{
      e.preventDefault();
      if (!days.length || invalid>=0) return;
      void action.run(async ()=>{
        const body = {name,description,isTemplate:template,days:days.map(({id,name,weekday,exercises})=>({
          id,name,weekday,exercises:exercises.map(({exerciseId,targetSets,targetReps})=>({exerciseId,targetSets,targetReps}))
        }))};
        const plan = await api<Program>(program?list+'/'+program.id:list,json(program?'PUT':'POST',body));
        saved(); navigate(list+'/'+plan.id+query,{replace:true});
      });
    }}>
      <fieldset className="form-stack" disabled={action.busy}>
        <section className="panel filter-panel form-stack">
          <label>Nume program<input value={name} onChange={e=>setName(e.target.value)} maxLength={120} required pattern=".*\S.*"/></label>
          <label>Descriere opțională<input value={description} onChange={e=>setDescription(e.target.value)} maxLength={1000}/></label>
          {!program && !client && <label>Tip<select value={template?'template':'plan'} onChange={e=>setTemplate(e.target.value==='template')}>
            <option value="plan">Program de antrenament</option><option value="template">Șablon reutilizabil</option></select></label>}
        </section>
        {days.map((d,i)=><section className="panel filter-panel form-stack" key={d.key}>
          <div className="flex justify-between items-center"><h2>Ziua {i+1}</h2>
            <Controls index={i} count={days.length} label={'ziua '+(i+1)} change={delta=>update(move(days,i,delta))}/></div>
          <div className="control-row"><label>Nume zi<input value={d.name} required pattern=".*\S.*" maxLength={120} onChange={e=>patch(i,{name:e.target.value})}/></label>
            <label>Ziua săptămânii<select value={d.weekday ?? 0} onChange={e=>patch(i,{weekday:Number(e.target.value)||null})}>
              {weekdays.map((name,n)=><option key={n} value={n}>{name}</option>)}</select></label></div>
          {d.exercises.map((x,j)=><div className="plan-row" key={j}>
            <div><strong>{j+1}. {x.name}</strong><ExerciseGuide movement={x}/></div>
            {(['targetSets','targetReps'] as const).map(field=><label key={field}>{field==='targetSets'?'Serii':'Repetări'}
              <input type="number" min={1} required max={field==='targetSets'?100:1000} value={x[field] || ''}
                onChange={e=>patch(i,{exercises:d.exercises.map((item,k)=>k===j?{...item,[field]:Number(e.target.value)}:item)})}/></label>)}
            <Controls index={j} count={d.exercises.length} label={x.name} change={delta=>patch(i,{exercises:move(d.exercises,j,delta)})}/>
          </div>)}
          <button type="button" className="button secondary self-start" onClick={()=>setPicker(i)}><Plus size={17}/>Adaugă exerciții</button>
        </section>)}
        <button type="button" className="button secondary" onClick={()=>update([...days,blank()])}><Plus size={17}/>Adaugă zi</button>
        {!days.length ? <p className="help">Adaugă cel puțin o zi.</p> : invalid>=0 && <p className="help">Adaugă exerciții în ziua {invalid+1} pentru a salva programul.</p>}
        <Notice error={action.error}/>
        <div className="flex flex-wrap gap-3"><button className="button primary" disabled={!days.length || invalid>=0}>Salvează programul</button>
          <Link className="button secondary" to={list+query}>Anulează</Link></div>
      </fieldset>
    </form>
    {picker!==undefined && <Picker onClose={items=>{
      if (items.length) patch(picker,{exercises:[...days[picker].exercises,...items.map(x=>({exerciseId:x.id,name:x.name,exerciseDbId:x.exerciseDbId,targetSets:3,targetReps:8}))]});
      setPicker(undefined);
    }}/>}
  </>;
}
