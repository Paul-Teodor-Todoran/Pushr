import { useEffect, useRef, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import { Dumbbell, Search, RotateCcw, LoaderCircle } from 'lucide-react';
export function Brand() { return <span className="brand"><Dumbbell aria-hidden="true"/><span>Pushr<span className="brand-dot">.</span></span></span>; }
export function Empty({ title, children }: { title: string; children?: ReactNode }) { return <div className="empty"><span className="empty-icon"><Dumbbell aria-hidden="true"/></span><h3>{title}</h3>{children && <div>{children}</div>}</div>; }
export function Status({loading,error,retry}: {loading: boolean;error: string;retry: () => void}) {
  if (loading) return <div className="loading" role="status"><LoaderCircle className="spin"/> Se încarcă…</div>;
  if (error) return <div className="error-box" role="alert"><p>{error}</p><button className="button secondary" onClick={retry}><RotateCcw size={16}/> Reîncearcă</button></div>;
  return null;
}
export function Notice({error,success}: {error?: string;success?: string}) { return <>{error && <p className="error-box" role="alert">{error}</p>}{success && <p className="success-box" role="status">{success}</p>}</>; }
export function FieldError({message,id}: {message?: string;id: string}) { return message ? <span id={id} className="field-error">{message}</span> : null; }
export function SearchBox({value,onChange}: {value: string;onChange: (value: string) => void}) { return <label className="search-field"><span className="sr-only">Caută după nume</span><Search size={19} aria-hidden="true"/><input type="search" placeholder="Caută un exercițiu…" value={value} onChange={event => onChange(event.target.value)} maxLength={100}/></label>; }
export function Pager({page,total,pageSize,onChange}: {page: number;total: number;pageSize: number;onChange: (page: number) => void}) {
  const pages = Math.max(1,Math.ceil(total/pageSize));
  return <div className="pager"><span>{total} rezultate · Pagina {page} din {pages}</span><div><button className="button secondary small" disabled={page<=1} onClick={() => onChange(page-1)}>Înapoi</button><button className="button secondary small" disabled={page>=pages} onClick={() => onChange(page+1)}>Înainte</button></div></div>;
}
export function useUnsavedChanges(dirty: boolean) {
  const saved = useRef(false);
  const blocker = useBlocker(({currentLocation,nextLocation}) => dirty && !saved.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state === 'blocked') {
      if (window.confirm('Ai modificări nesalvate. Vrei să părăsești pagina?')) blocker.proceed(); else blocker.reset();
    }
  },[blocker]);
  useEffect(() => { const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); }; window.addEventListener('beforeunload',warn); return () => window.removeEventListener('beforeunload',warn); },[dirty]);
  return () => { saved.current = true; };
}
export function DateFields({from,to,required=false}: {from?:string;to?:string;required?:boolean}) {
  return <><label>Dată început<input type="date" name="from" defaultValue={from} required={required}/></label>
    <label>Dată sfârșit<input type="date" name="to" defaultValue={to} required={required}/></label></>;
}
