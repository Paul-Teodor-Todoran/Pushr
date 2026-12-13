import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, json, useAction, useResource } from '../api';
import { Empty, Notice, Status } from '../components';
import { ExerciseGuide, type Demonstration } from '../ExerciseGuide';
import { standardFor } from '../guides';
import { equipment, type Exercise, type ExerciseOption } from '../types';

interface Results {items:Demonstration[];total:number;next:string|null}
type Group = {id:string;name:string};
interface Props {
  groups:Group[]; selected?:ExerciseOption[]; onToggle?:(item:ExerciseOption)=>void; refresh:()=>void;
}
const parts:Record<string,string> = {chest:'Piept',back:'Spate',shoulders:'Umeri',waist:'Abdomen','upper arms':'Brațe','lower arms':'Antebrațe','upper legs':'Coapse','lower legs':'Gambe',neck:'Gât',cardio:'Cardio'};
const equipmentFilters = {
  barbell:'Bară', dumbbell:'Gantere', cable:'Cablu', bodyweight:'Greutatea corpului',
  'leverage machine':'Aparat cu pârghii', 'smith machine':'Aparat Smith', 'sled machine':'Presă cu sanie',
  'resistance band':'Bandă elastică', kettlebell:'Kettlebell', 'EZ bar':'Bară EZ', 'trap bar':'Bară hexagonală',
  rope:'Frânghie', 'medicine ball':'Minge medicinală', 'stability ball':'Minge de stabilitate', assisted:'Cu asistență'
};
function LinkExercise({item,groups,refresh,onToggle,selected,options}:Props & {item:Demonstration;options:ExerciseOption[]}) {
  const action = useAction();
  const [editing,setEditing] = useState(false);
  const [linked,setLinked] = useState<Exercise>();
  const standard = standardFor(item.exerciseId);
  const existing = options.find(x=>x.exerciseDbId===item.exerciseId || x.name===standard);
  const group = groups.find(g=>g.name===parts[item.bodyParts[0]]);
  const rawType = item.equipments[0]?.toLowerCase() ?? '';
  const type = rawType.endsWith('machine') ? 'machine' : rawType.endsWith(' bar') ? 'barbell' : rawType;
  const already = selected?.find(x=>x.exerciseDbId===item.exerciseId || x.name===standard);
  async function connect(data:FormData) {
    await action.run(async ()=>{
      const created = await api<Exercise>('/exercises',json('POST',{...Object.fromEntries(data),exerciseDbId:item.exerciseId}));
      setLinked(created);setEditing(false);refresh();onToggle?.(created);
    });
  }
  if (already || linked || existing) {
    const x = (already ?? linked ?? existing)!;
    return onToggle ? <button className="button secondary small" aria-pressed={!!already} onClick={()=>onToggle(x)}>{already?'Selectat ✓':'Selectează'}</button> :
      <Link className="text-link" to={'/records/new?exerciseId='+x.id}>Începe o sesiune</Link>;
  }
  return <><Notice error={action.error}/>
    {!editing ? <button className="button secondary small" onClick={()=>setEditing(true)}>Adaugă în Pushr</button> :
    <form className="form-stack" onSubmit={e=>{e.preventDefault();void connect(new FormData(e.currentTarget));}}>
      <label>Nume în Pushr<input name="name" required maxLength={120} pattern=".*\S.*" placeholder="Alege un nume"/></label>
      <label>Grupă musculară<select name="muscleGroupId" defaultValue={group?.id ?? ''} required>
        <option value="">Alege grupa</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
      </select></label>
      <label>Echipament<select name="type" defaultValue={Object.hasOwn(equipment,type)?type:'other'}>
        {Object.entries(equipment).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <button className="button primary small" disabled={action.busy}>{onToggle?'Salvează și selectează':'Salvează în bibliotecă'}</button>
      <button type="button" className="text-button" disabled={action.busy} onClick={()=>setEditing(false)}>Anulează</button>
    </form>}
  </>;
}

export function ExerciseDB(props:Props) {
  const options = useResource<ExerciseOption[]>('/exercises/options');
  const [filter,setFilter] = useState('');
  const [cursors,setCursors] = useState<string[]>([]);
  const params = new URLSearchParams(filter);
  if (cursors.length) params.set('after',cursors[cursors.length-1]);
  const result = useResource<Results>('/exercise-db?'+params);
  const data = result.data;
  return <>
    <form className="panel filter-panel control-row" onSubmit={event=>{
      event.preventDefault();
      const query = new URLSearchParams();
      for (const [k,v] of new FormData(event.currentTarget)) if (String(v).trim()) query.set(k,String(v).trim());
      setFilter(query.toString()); setCursors([]);
    }}>
      <label>Exercițiu în engleză<input type="search" maxLength={100} name="name" placeholder="Ex. barbell bench press"/></label>
      <label>Zonă<select name="bodyParts"><option value="">Toate zonele</option>
        {Object.entries(parts).map(([id,label])=><option value={id} key={id}>{label}</option>)}
      </select></label>
      <label>Echipament<select name="equipments"><option value="">Toate tipurile</option>
        {Object.entries(equipmentFilters).map(([id,label])=><option value={id} key={id}>{label}</option>)}
      </select></label>
      <button className="button primary" disabled={result.loading}>Caută</button>
    </form>
    <div className="section-heading"><h2>ExerciseDB {data && <span className="count-badge">{data.total}</span>}</h2>
      <a href="https://github.com/ExerciseDB/exercisedb-api" target="_blank" rel="noreferrer">Sursa exercițiilor ↗</a></div>
    <Status {...result}/><Status {...options}/>
    {data && <>
      {data.items.length ? <div className="exercise-grid">
        {data.items.map(item=><article key={item.exerciseId} className="exercise-card guide-card">
          <ExerciseGuide movement={item} remote={item} card/>
          <span className="exercise-group">{item.targetMuscles.join(', ')}</span><h3 lang="en">{item.name}</h3>
          <p lang="en" className="guide-summary">{item.instructions[0]?.replace(/^Step:?\s*\d+[.:]?\s*/i,'')}</p>
          <span className="equipment-tag">{item.equipments.join(', ')}</span>
          {options.data && <LinkExercise {...props} refresh={()=>{props.refresh();options.retry();}} options={options.data} item={item}/>}
        </article>)}
      </div> : <Empty title="Niciun rezultat"><p>Încearcă alt nume în engleză sau schimbă filtrele.</p></Empty>}
      <div className="pager"><span>Pagina {cursors.length+1}</span><div>
        <button className="button secondary small" disabled={!cursors.length} onClick={()=>setCursors(cursors.slice(0,-1))}>Înapoi</button>
        <button className="button secondary small" disabled={!data.next} onClick={()=>setCursors([...cursors,data.next!])}>Înainte</button>
      </div></div>
    </>}
  </>;
}
