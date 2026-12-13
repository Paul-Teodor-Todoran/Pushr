import { ExerciseGuide } from '../ExerciseGuide';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useResource } from '../api';
import { useAuth } from '../auth';
import { DateFields, Empty, Status } from '../components';
import { date, number, shiftDay, today, type ExerciseOption, type PersonalRecord, type ProgressDay, type Summary } from '../types';

function Metrics({query,title}:{query:string;title:string}) {
  const result = useResource<Summary>('/stats/summary?'+query);
  const data = result.data;
  const range = new URLSearchParams(query);
  return <section className="mb-6"><h2>{title}</h2><p className="muted mb-3">{range.get('from')} – {range.get('to')}</p><Status {...result}/>
    {data && (data.sessions ? <div className="stats-grid">
      {[[number(data.maxWeightKg!)+' kg','Greutate maximă'],[number(data.volume),'Volum · kg × repetări'],[data.sessions,'Sesiuni finalizate']].map(([value,label])=>
        <div className="stat-card metric" key={label}><strong>{value}</strong><span>{label}</span></div>)}
    </div> : <div className="panel"><Empty title="Nu există date pentru perioada selectată"><p>Alege alt interval sau alt exercițiu.</p></Empty></div>)}
  </section>;
}
function Series({query}:{query:string}) {
  const days = useResource<ProgressDay[]>('/stats/progress?'+query);
  const weeks = useResource<{week:string;sessions:number}[]>('/stats/frequency?'+query);
  const data = days.data?.map(x=>({...x,maxWeightKg:+x.maxWeightKg,volume:+x.volume}));
  const axes = (field:string)=><><CartesianGrid vertical={false} stroke="#eae6f2" strokeDasharray="4 4"/>
    <XAxis dataKey={field} tick={{fontSize:12}} tickFormatter={day=>day.slice(8)+'.'+day.slice(5,7)}/>
    <YAxis allowDecimals={field!=='week'} tick={{fontSize:12}} width={55}/><Tooltip/></>;
  return <><Status {...days}/><Status {...weeks}/>
    {!!data?.length && <section className="panel progress-panel">
      {(['maxWeightKg','volume'] as const).map(field=>{
        const title = field==='volume'?'Volum zilnic · kg × repetări':'Maxim zilnic · kg';
        return <div key={field}><h2>{title}</h2><div className="chart-container"><ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{right:20,top:10}}>{axes('day')}
            <Area isAnimationActive={false} type="linear" dataKey={field} name={title} stroke="#7544df" strokeWidth={3} fill="#ede5ff" dot={{r:4,fill:'#7544df'}}/>
          </AreaChart>
        </ResponsiveContainer></div></div>;
      })}
      <div className="table-wrap"><table><caption className="sr-only">Valori zilnice</caption>
        <thead><tr><th>Data</th><th>Maxim</th><th>Volum (kg × rep.)</th><th>Sesiuni</th></tr></thead>
        <tbody>{data.map(d=><tr key={d.day}><td>{d.day}</td><td>{number(d.maxWeightKg)} kg</td><td>{number(d.volume)}</td><td>{d.sessions}</td></tr>)}</tbody>
      </table></div>
    </section>}
    {!!weeks.data?.length && <section className="panel progress-panel"><h2>Frecvență săptămânală</h2>
      <div className="chart-container"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={weeks.data}>{axes('week')}<Bar isAnimationActive={false} dataKey="sessions" name="Sesiuni" fill="#8151de" maxBarSize={56} radius={[6,6,0,0]}/></BarChart>
      </ResponsiveContainer></div>
      <div className="table-wrap"><table><thead><tr><th>Săptămâna din</th><th>Sesiuni</th></tr></thead>
        <tbody>{weeks.data.map(w=><tr key={w.week}><td>{w.week}</td><td>{w.sessions}</td></tr>)}</tbody>
      </table></div></section>}
  </>;
}
export function Progress() {
  const [params,setParams] = useSearchParams();
  const {user} = useAuth();
  const now = today(user!.timezone);
  const from = params.get('from') || shiftDay(now,-29), to=params.get('to') || now;
  const catalog = useResource<ExerciseOption[]>('/exercises/options');
  const records = useResource<PersonalRecord[]>('/records');
  const exerciseId = params.get('exerciseId') || records.data?.[0]?.exerciseId || '';
  const movement = catalog.data?.find(x=>x.id===exerciseId);
  const record = records.data?.find(x=>x.exerciseId===exerciseId);
  const query = new URLSearchParams({exerciseId,from,to}).toString();
  const [compare,setCompare] = useState(false);
  const [second,setSecond] = useState('');
  return <><div className="page-heading"><h1>Progres<span className="text-purple">.</span></h1>
    <Link className="button secondary" to="/records">Recorduri personale</Link></div>
    <Status {...catalog}/><Status {...records}/>
    {catalog.data && !records.loading && <form className="panel filter-panel control-row mb-6" key={query} onSubmit={e=>{
      e.preventDefault(); const data = new FormData(e.currentTarget);
      setCompare(false);setParams(Object.fromEntries(Array.from(data,([k,v])=>[k,String(v)])));setSecond('');
    }}>
      <label>Exercițiu<select name="exerciseId" defaultValue={exerciseId} required>
        <option value="">Alege un exercițiu</option>{catalog.data.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
      </select></label><DateFields from={from} to={to} required/><button className="button primary">Aplică</button>
    </form>}
    {record && <div className="info-banner"><p><strong>Record personal, toate sesiunile</strong> · {record.name} · {number(record.bestWeightKg)} kg · {date(record.achievedAt,user!.timezone)}</p></div>}
    {exerciseId && <>
      {movement && <ExerciseGuide movement={movement}/>}
      <Metrics query={query} title={movement?.name ?? 'Progres'}/>
      <button className="text-link mb-5" aria-expanded={compare} onClick={()=>{setCompare(!compare);setSecond('');}}>{compare?'Ascunde comparația':'Compară cu o altă perioadă'}</button>
      {compare && <><form className="panel filter-panel control-row mb-6" onSubmit={e=>{
        e.preventDefault();const data = new FormData(e.currentTarget);
        setSecond(new URLSearchParams({exerciseId,from:String(data.get('from')),to:String(data.get('to'))}).toString());
      }}><DateFields required/><button className="button secondary">Compară</button></form>
        {second && new URLSearchParams(second).get('exerciseId')===exerciseId && <Metrics query={second} title="Perioada de comparație"/>}</>}
      <Series query={query}/>
    </>}
  </>;
}
