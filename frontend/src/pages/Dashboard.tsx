import { ExerciseGuide } from '../ExerciseGuide';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Dumbbell, Trophy, Layers, Plus, BookOpen } from 'lucide-react';
import { useAuth } from '../auth';
import { useResource } from '../api';
import { Empty, Status } from '../components';
import { today, shiftDay, type ExerciseOption, type Program, type Summary, date, number, type Page, type SessionSummary, type PersonalRecord } from '../types';
export function Dashboard() {
  const {user} = useAuth(); const [exerciseId,setExercise] = useState('');
  const end = today(user!.timezone);
  const summary = useResource<Summary>('/stats/summary?from='+shiftDay(end,-29)+'&to='+end+(exerciseId?'&exerciseId='+exerciseId:''));
  const exercises = useResource<ExerciseOption[]>('/exercises/options');
  const movement = exercises.data?.find(x=>x.id===exerciseId);
  const programs = useResource<Page<Program>>('/programs?template=false&pageSize=1');
  const achievements = useResource<{code:string;earnedAt:string}[]>('/achievements');
  const active = useResource<Page<SessionSummary>>('/sessions?status=in_progress&pageSize=5');
  const sessions = useResource<Page<SessionSummary>>('/sessions?status=completed&pageSize=5'); const records = useResource<PersonalRecord[]>('/records');
  return <><div className="page-heading"><div><span className="eyebrow">UN NOU PAS ÎNAINTE</span><h1>Salut, <span className="text-purple">{user!.displayName}!</span></h1><p className="muted">Fiecare repetare contează. Fă-o pe următoarea să conteze.</p></div><Link className="button primary" to="/records/new"><Plus size={18}/> Înregistrează performanță</Link></div>
  <Status {...active}/>{!!active.data?.total && <section className="panel mb-6">
    {active.data.items.map(x=><Link className="activity-row" key={x.id} to={'/sessions/'+x.id}><span className="row-icon"><Dumbbell/></span><div><strong>{x.name}</strong><span>În curs · {date(x.startedAt,user!.timezone)}</span></div><span className="pill purple">Continuă</span></Link>)}
    {active.data.total>5 && <Link className="text-link block p-4" to="/history?status=in_progress">Vezi toate sesiunile în curs</Link>}
  </section>}
  <Status {...programs}/><section className="hero-banner"><div><span className="eyebrow">TRACK. IMPROVE. REPEAT.</span><h2>Tu ridici greutățile.<br/>Noi păstrăm progresul.</h2><p>Salvează seriile și descoperă-ți următorul record personal.</p><div className="flex flex-wrap gap-3"><Link className="button white" to={programs.data?.total===0?'/programs/new':'/programs'}>{programs.data?.total===0?'Creează primul program':'Vezi programele'}</Link>
    <Link className="button white" to="/calendar">Calendarul meu</Link>{user!.isTrainer && <Link className="button white" to="/clients">Clienți</Link>}</div></div><div className="hero-symbol" aria-hidden="true"><Dumbbell/></div></section>
  <div className="section-heading"><h2>Progresul tău în cifre</h2><Link to={'/progress'+(exerciseId?'?exerciseId='+exerciseId:'')}>Vezi progresul</Link></div>
  <Status {...exercises}/><label className="mb-4 max-w-sm">Ultimele 30 de zile<select value={exerciseId} onChange={e=>setExercise(e.target.value)}>
    <option value="">Toate exercițiile</option>{exercises.data?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>{movement && <ExerciseGuide movement={movement}/>}<Status {...summary}/>{summary.data && <div className="stats-grid">{[{icon: Dumbbell,value: summary.data.sessions,label: 'Sesiuni finalizate'}, {icon: Layers,value: number(summary.data.volume),label: 'Volum total · kg × repetări'}, {icon: Trophy,value: summary.data.maxWeightKg===null?'—':number(summary.data.maxWeightKg)+' kg',label: exerciseId?'Greutate maximă':'Alege un exercițiu pentru maxim'}].map(({icon: Icon,value,label}) => <article className="stat-card" key={label}><span className="stat-icon"><Icon size={22}/></span><strong>{value}</strong><span>{label}</span></article>)}</div>}
  <Status {...achievements}/>{achievements.data?.map(item=><div className="pr-celebration mt-6" key={item.code}>
    <Trophy/><div><strong>Consecvență · 3 zile de antrenament</strong><p>Ai finalizat sesiuni în trei zile diferite. Realizare obținută pe {date(item.earnedAt,user!.timezone)}.</p></div>
  </div>)}
  <div className="dashboard-columns"><section><div className="section-heading"><h2>Activitate recentă</h2><Link to="/history">Vezi istoricul</Link></div><div className="panel"><Status {...sessions}/>{sessions.data && (sessions.data.items.length ? sessions.data.items.map(s => <Link className="activity-row" to={`/history/${s.id}`} key={s.id}><span className="row-icon"><Dumbbell size={22}/></span><div><strong>{s.name}</strong><span>{date(s.completedAt ?? s.startedAt,user!.timezone)}</span></div><span className={`pill ${s.status === 'in_progress' ? 'purple' : ''}`}>{s.status === 'in_progress' ? 'Continuă' : 'Finalizat'}</span></Link>) : <Empty title="Prima sesiune începe cu tine"><p>Înregistrează o performanță pentru a vedea activitatea aici.</p><Link to="/records/new" className="text-link">Adaugă prima sesiune</Link></Empty>)}</div></section>
  <section><div className="section-heading"><h2>Recorduri personale</h2><Link to="/records">Vezi toate</Link></div><div className="panel"><Status {...records}/>{records.data && (records.data.length ? records.data.slice(0,4).map(r => <div className="record-row" key={r.id}><span className="row-icon"><Trophy size={21}/></span><div><strong>{r.name}</strong><span>{date(r.achievedAt,user!.timezone)}</span><ExerciseGuide movement={r}/></div><strong>{number(r.bestWeightKg)} <small>kg</small></strong></div>) : <Empty title="Loc pentru primul tău record"><p>Prima serie finalizată devine punctul tău de plecare.</p></Empty>)}</div></section></div>
  <Link to="/exercises" className="library-callout"><BookOpen size={24}/><div><strong>Un exercițiu pentru fiecare obiectiv</strong><span>Explorează biblioteca și filtrează după grupă musculară sau echipament.</span></div><span className="button secondary small">Deschide biblioteca</span></Link></>;
}
