import { ExerciseGuide } from '../ExerciseGuide';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trophy } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useResource } from '../api';
import { useAuth } from '../auth';
import { Empty, SearchBox, Status } from '../components';
import { date, number, type PersonalRecord, type ProgressDay } from '../types';
export function Records() {
  const records = useResource<PersonalRecord[]>('/records'); const [search,setSearch] = useState(''); const [selected,setSelected] = useState(''); const {user} = useAuth();
  const exerciseId = selected || records.data?.[0]?.exerciseId;
  const movement = records.data?.find(r=>r.exerciseId===exerciseId);
  const visible = records.data?.filter(item => item.name.toLowerCase().includes(search.toLowerCase()));
  return <><div className="page-heading"><div><span className="eyebrow">DOVADA EFORTULUI TĂU</span><h1>Recorduri personale<span className="text-purple">.</span></h1><p className="muted">Compară-te cu tine. Urmărește cât de departe ai ajuns.</p></div><Link to="/records/new" className="button primary"><Plus size={18}/> Înregistrează performanță</Link></div>
  <div className="info-banner"><Trophy size={23}/><p><strong>Un record. O nouă limită.</strong> PR-ul este cea mai mare greutate externă ridicată într-o serie, cu cel puțin o repetare. O greutate egală nu creează un record nou.</p></div>
  <section className="panel records-panel"><div className="section-heading"><h2>Cele mai bune performanțe</h2><span className="pill">Toate sesiunile</span></div><SearchBox value={search} onChange={setSearch}/><Status {...records}/>
  {visible && (visible.length ? <div className="record-list">{visible.map(r => <button className={`record-row selectable ${exerciseId === r.exerciseId ? 'selected' : ''}`} onClick={() => setSelected(r.exerciseId)} key={r.id} aria-pressed={exerciseId === r.exerciseId}><span className="row-icon"><Trophy size={22}/></span><div><strong>{r.name}</strong><span>{date(r.achievedAt,user!.timezone)} · {r.reps} repetări</span></div><strong>{number(r.bestWeightKg)} <small>kg</small></strong></button>)}</div> : <Empty title={search ? 'Niciun record găsit' : 'Primul record te așteaptă'}><p>{search ? 'Încearcă alt nume.' : 'Înregistrează o sesiune și finalizeaz-o pentru a stabili primul PR.'}</p>{!search && <Link className="button primary" to="/records/new">Adaugă prima performanță</Link>}</Empty>)}</section>
  {movement && <ExerciseGuide movement={movement}/>}
  {exerciseId && <Progress exerciseId={exerciseId} name={records.data?.find(r => r.exerciseId === exerciseId)?.name ?? ''}/>}</>;
}
function Progress({exerciseId,name}: {exerciseId: string;name: string}) {
  const result = useResource<ProgressDay[]>(`/stats/progress?exerciseId=${exerciseId}`);
  return <section className="panel progress-panel"><div className="section-heading"><div><span className="eyebrow">EVOLUȚIA TA</span><h2>{name}</h2></div><Link to={'/progress?exerciseId='+exerciseId}>Vezi progresul pe perioade</Link></div><Status {...result}/>{result.data && (result.data.length ? <><div className="chart-container"><ResponsiveContainer width="100%" height="100%"><AreaChart data={result.data.map(d => ({...d,weight: Number(d.maxWeightKg)}))} margin={{top: 12,right: 20,left: 0,bottom: 8}}><defs><linearGradient id="progress-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7544df" stopOpacity={0.25}/><stop offset="100%" stopColor="#7544df" stopOpacity={0.01}/></linearGradient></defs><CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#eae6f2"/><XAxis dataKey="day" tick={{fontSize: 12}} tickFormatter={day => `${day.slice(8)}.${day.slice(5,7)}`} axisLine={false} tickLine={false}/><YAxis tick={{fontSize: 12}} axisLine={false} tickLine={false} width={45}/><Tooltip formatter={value => [`${number(Number(value))} kg`,'Greutate maximă']}/><Area type="linear" dataKey="weight" stroke="#7544df" strokeWidth={3} fill="url(#progress-fill)" dot={{r: 5,fill: '#7544df',stroke: '#fff',strokeWidth: 2}}/></AreaChart></ResponsiveContainer></div><div className="table-wrap"><table><caption className="sr-only">Valorile zilnice pentru {name}</caption><thead><tr><th>Data</th><th>Maxim</th><th>Volum (kg × rep.)</th><th>Sesiuni</th></tr></thead><tbody>{result.data.map(d => <tr key={d.day}><td>{d.day}</td><td>{number(d.maxWeightKg)} kg</td><td>{number(d.volume)}</td><td>{d.sessions}</td></tr>)}</tbody></table></div></> : <Empty title="Nu există date pentru acest exercițiu"/>)}</section>;
}
