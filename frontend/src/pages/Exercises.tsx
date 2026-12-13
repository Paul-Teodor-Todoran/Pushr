import { ExerciseGuide } from '../ExerciseGuide';
import { ExerciseDB } from './ExerciseDB';
import { guides } from '../guides';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { api, json, useAction, useResource } from '../api';
import { useOwner } from './Clients';
import { Empty, Notice, Pager, SearchBox, Status } from '../components';
import { equipment, type Exercise, type ExerciseOption, type Page } from '../types';
export function Exercises({selected,onToggle}: {selected?: ExerciseOption[]; onToggle?: (item:ExerciseOption) => void}) {
  const {client} = useOwner();
  const [remote,setRemote] = useState(false);
  const [creating,setCreating] = useState(false);
  const [created,setCreated] = useState('');
  const action = useAction();
  const [search,setSearch] = useState(''); const [debounced,setDebounced] = useState(''); const [group,setGroup] = useState(''); const [type,setType] = useState(''); const [page,setPage] = useState(1);
  useEffect(() => { const timer = setTimeout(() => { setDebounced(search); setPage(1); },250); return () => clearTimeout(timer); },[search]);
  const groups = useResource<{id: string;name: string}[]>('/muscle-groups');
  const params = new URLSearchParams({page: String(page),pageSize: '12',search: debounced}); if (group) params.set('muscleGroupId',group); if (type) params.set('type',type);
  if (client) params.set('assignable','true');
  const result = useResource<Page<Exercise>>(`/exercises?${params}`);
  const filtered = !!(search || group || type);
  return <>{!onToggle && <div className="page-heading"><div><span className="eyebrow">GĂSEȘTE URMĂTOAREA PROVOCARE</span><h1>Biblioteca de exerciții<span className="text-purple">.</span></h1><p className="muted">Mișcările de bază pentru un progres bine construit.</p></div><button className="button primary" onClick={()=>{setRemote(false);setCreating(!creating);setCreated('');}}>{creating?'Anulează':'Exercițiu nou'}</button></div>}
  {creating && <form className="panel filter-panel form-stack mb-6" onSubmit={e=>{
    e.preventDefault(); const data = Object.fromEntries(new FormData(e.currentTarget));
    void action.run(async ()=>{
      const item = await api<Pick<Exercise,'name'>>('/exercises',json('POST',data));
      setCreated('Exercițiul „'+item.name+'” a fost adăugat în biblioteca ta.');
      setCreating(false);setSearch(item.name.slice(0,100));setDebounced(item.name.slice(0,100));setType('');setGroup('');setPage(1);result.retry();
    });
  }}>
    <h2>Exercițiu personal</h2>
    <div className="control-row">
      <label>Nume exercițiu<input name="name" required maxLength={120} pattern=".*\S.*"/></label>
      <label>Grupă musculară<select name="muscleGroupId" required><option value="">Alege grupa</option>{groups.data?.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label>Echipament<select name="type" required>{Object.entries(equipment).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    </div>
    <Notice error={action.error}/><button className="button primary self-start" disabled={action.busy}>Salvează exercițiul</button>
  </form>}
  <Notice success={created}/>
  <div className="tabs" role="group" aria-label="Sursa exercițiilor">
    <button aria-pressed={!remote} className={!remote?'active':''} onClick={()=>setRemote(false)}>Biblioteca mea</button>
    <button aria-pressed={remote} className={remote?'active':''} onClick={()=>{setRemote(true);setCreating(false);}}>ExerciseDB</button>
  </div>
  {remote ? <><Status {...groups}/>{groups.data && <ExerciseDB groups={groups.data} selected={selected} onToggle={onToggle} refresh={result.retry}/>}</> : <>
  <section className="panel filter-panel"><div className="filter-title"><SlidersHorizontal size={18}/><span>Găsește un exercițiu</span>{filtered && <button className="text-button" onClick={() => {setSearch('');setDebounced('');setGroup('');setType('');setPage(1);}}><X size={15}/> Resetează</button>}</div><div className="filters"><SearchBox value={search} onChange={setSearch}/><label><span>Grupă musculară</span><select value={group} onChange={e => {setGroup(e.target.value);setPage(1);}}><option value="">Toate grupele</option>{groups.data?.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label><span>Echipament / tip</span><select value={type} onChange={e => {setType(e.target.value);setPage(1);}}><option value="">Toate tipurile</option>{Object.entries(equipment).map(([id,name]) => <option value={id} key={id}>{name}</option>)}</select></label></div><Status {...groups}/></section>
  <div className="section-heading"><h2>Exerciții {result.data && <span className="count-badge">{result.data.total}</span>}</h2><span className="muted">Alege mișcarea. Construiește progresul.</span></div><Status {...result}/>
  {result.data && <>{result.data.items.length ? <div className="exercise-grid">{result.data.items.map(item => <article className="exercise-card guide-card" key={item.id}><ExerciseGuide movement={item} card/><span className="exercise-group">{item.muscleGroup}{item.personal && ' · Personal'}</span><h3>{item.name}</h3>
    {guides.has(item.name) && <p className="guide-summary">{guides.get(item.name)?.description}</p>}<span className="equipment-tag">{equipment[item.type]}</span>{!onToggle && <Link className="text-link" to={'/records/new?exerciseId='+item.id}>Începe o sesiune</Link>}
    {onToggle && <button className="button secondary small wide mt-3" aria-pressed={selected?.some(x=>x.id===item.id)} onClick={()=>onToggle(item)}>{selected?.some(x=>x.id===item.id)?'Selectat ✓':'Selectează'}</button>}</article>)}</div> : <Empty title="Niciun exercițiu găsit"><p>Încearcă alt nume sau modifică filtrele.</p></Empty>}<Pager page={page} total={result.data.total} pageSize={12} onChange={setPage}/></>}
  <div className="quiet-note">{client?'Programele pentru clienți folosesc exerciții standard sau asociate cu ExerciseDB.':'Doar tu poți selecta exercițiile personale din bibliotecă.'}</div></>}</>;
}
