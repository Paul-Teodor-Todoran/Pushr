import { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { api, json, useAction, useResource } from '../api';
import { useAuth } from '../auth';
import { today } from '../types';
import { Empty, Notice, Status } from '../components';

interface Association {
  id:string; name:string; status:'pending'|'active'; role:'trainer'|'client';
  clientId:string | null; timezone:string | null;
}
const Client = createContext<Association | null>(null);
export function useOwner() {
  const client = useContext(Client);
  const {user} = useAuth();
  return {client,base:client ? '/clients/'+client.clientId : '',timezone:client?.timezone ?? user!.timezone};
}
export function Associations({trainer=false}: {trainer?:boolean}) {
  const {user} = useAuth();
  const result = useResource<Association[]>('/associations');
  const [email,setEmail] = useState('');
  const [message,setMessage] = useState('');
  const action = useAction();
  const links = result.data?.filter(a=>a.role===(trainer?'trainer':'client'));
  function change(id:string,operation:'accept'|'decline'|'end') {
    if (operation==='end' && !confirm('Închei asocierea? Accesul antrenorului se oprește imediat.')) return;
    setMessage('');
    void action.run(async () => {
      await api('/associations/'+id,json('PATCH',{action:operation}));
      setMessage({accept:'Invitație acceptată.',decline:'Invitație refuzată.',end:'Asociere încheiată.'}[operation]);
      result.retry();
    });
  }
  if (trainer && !user?.isTrainer) return <Navigate to="/profile" replace/>;
  return <section className="form-stack">
    {trainer ? <><div className="page-heading"><h1>Clienți<span className="text-purple">.</span></h1></div>
      <form className="panel filter-panel form-stack" onSubmit={e=>{
        e.preventDefault(); setMessage('');
        void action.run(async ()=>{
          await api('/associations',json('POST',{email}));
          setMessage('Invitația apare în profilul clientului.'); setEmail(''); result.retry();
        });
      }}>
        <h2>Invită client</h2><div className="control-row"><label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <button className="button primary" disabled={action.busy}><UserPlus size={18}/> Trimite invitația</button></div>
      </form></> : <><h2 className="mt-8">Antrenori</h2><p className="muted">Dacă accepți, antrenorul îți poate consulta calendarul, istoricul și seriile salvate. Poate crea și modifica planurile pe care ți le atribuie. Doar tu poți înregistra rezultate.</p></>}
    <Notice error={action.error} success={message}/><Status {...result}/>
    {links?.length===0 && <Empty title="Nu există asocieri sau invitații"/>}
    {(['active','pending'] as const).map(status=>{
      const list = links?.filter(a=>a.status===status);
      return !!list?.length && <section key={status} className="panel filter-panel form-stack">
        <h3>{status==='pending'?'Invitații în așteptare':'Asocieri active'}</h3>
        {list.map(a=><div key={a.id} className="flex flex-wrap gap-3 items-center">
          <strong className="mr-auto">{a.name}</strong>
          {status==='active' ? <>
            {trainer && <><Link className="button secondary small" to={'/clients/'+a.clientId+'/calendar'}>Deschide calendarul</Link>
              <Link className="text-link" to={'/clients/'+a.clientId+'/history'}>Vezi istoricul</Link></>}
            <button className="text-button" disabled={action.busy} onClick={()=>change(a.id,'end')}>Încheie asocierea</button>
          </> : !trainer && <><button className="button primary small" disabled={action.busy} onClick={()=>change(a.id,'accept')}>Acceptă</button>
            <button className="button secondary small" disabled={action.busy} onClick={()=>change(a.id,'decline')}>Refuză</button></>}
        </div>)}
      </section>;
    })}
  </section>;
}
export function ClientLayout() {
  const {clientId} = useParams();
  const result = useResource<Association[]>('/associations');
  const clients = result.data?.filter(a=>a.role==='trainer' && a.status==='active');
  const current = clients?.find(a=>a.clientId===clientId);
  const navigate = useNavigate();
  const {pathname,search} = useLocation();
  const [lost,setLost] = useState('');
  useEffect(()=>{
    function denied(event:Event) {
      if ((event as CustomEvent<string>).detail.startsWith('/clients/'+clientId+'/')) setLost(clientId!);
    }
    window.addEventListener('pushr:denied',denied);
    return ()=>window.removeEventListener('pushr:denied',denied);
  },[clientId]);
  if (!result.data) return <Status {...result}/>;
  if (!current || lost===clientId) return <><Notice error="Resursa nu a fost găsită."/><Link className="text-link" to="/clients">Înapoi la clienți</Link></>;
  const base = '/clients/'+clientId;
  const destination = pathname.endsWith('/history') ? '/history' : '/calendar';
  const date = new URLSearchParams(search).get('date') ?? today(current.timezone!);
  const day = date ? '?date='+encodeURIComponent(date) : '';
  return <Client.Provider value={current}>
    <section className="panel filter-panel form-stack mb-6">
      <div className="control-row"><label>Client · {current.timezone}
        <select value={clientId} onChange={e=>navigate('/clients/'+e.target.value+destination+(destination==='/history'?search:day))}>
          {clients?.map(a=><option value={a.clientId!} key={a.id}>{a.name}</option>)}
        </select></label><Link to={'/calendar'+day} className="button secondary">Calendarul meu</Link></div>
      <div className="flex flex-wrap gap-4"><Link className="text-link" to={base+'/calendar'+day}>Calendar</Link>
        <Link className="text-link" to={base+'/programs'+day}>Programe</Link><Link className="text-link" to={base+'/history'}>Istoric</Link></div>
    </section>
    <div key={clientId}><Outlet/></div>
  </Client.Provider>;
}
