import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Check, Dumbbell, Trophy, ChartNoAxesCombined } from 'lucide-react';
import { useAuth } from '../auth';
import { api, ApiError, json } from '../api';
import { Brand, FieldError, Notice } from '../components';
export function AuthPage({register = false}: {register?: boolean}) {
  const auth = useAuth(); const navigate = useNavigate(); const location = useLocation();
  const [email,setEmail] = useState(location.state?.email ?? ''); const [name,setName] = useState(''); const [password,setPassword] = useState(''); const [confirm,setConfirm] = useState('');
  const [show,setShow] = useState(false); const [busy,setBusy] = useState(false); const [error,setError] = useState(''); const [fields,setFields] = useState<Record<string,string>>({});
  if (auth.user) return <Navigate to="/dashboard" replace/>;
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setFields({});
    if (register && password !== confirm) { setFields({confirm: 'Parolele nu coincid.'}); return; }
    setBusy(true);
    try {
      if (register) { await api('/auth/register',json('POST',{email,password,displayName: name})); navigate('/login',{replace: true,state: {email,registered: true}}); }
      else { await auth.login(email,password); const target = location.state?.from; navigate(typeof target === 'string' && target.startsWith('/') && !target.startsWith('//') && !['/login','/register'].includes(target) ? target : '/dashboard',{replace: true}); }
    } catch (error) { setError((error as Error).message); if (error instanceof ApiError) setFields(error.fields); }
    finally { setBusy(false); }
  }
  return <div className="auth-page"><section className="auth-story"><Link to="/login" aria-label="Pushr — autentificare"><Brand/></Link><div className="story-main"><span className="eyebrow">FIECARE REPETARE CONTEAZĂ</span><h1>Progresul tău.<br/>O repetare<br/><span>mai departe.</span></h1><p>Un loc pentru exercițiile tale,<br/>performanțele tale și următorul record.</p><div className="story-mark" aria-hidden="true"><Dumbbell/></div></div><div className="story-footer"><span>Track. Improve. Repeat.</span><span>EST. 2026</span></div></section><section className="auth-main"><div className="mobile-brand"><Brand/></div><div className="auth-card"><span className="eyebrow">SPAȚIUL TĂU DE ANTRENAMENT</span><h2>{register ? 'Începe cu tine.' : 'Bine ai revenit!'}</h2><p className="muted">{register ? 'Creează un cont și urmărește fiecare pas înainte.' : 'Intră în cont și continuă să îți depășești limitele.'}</p><form onSubmit={submit} className="form-stack">
    {register && <label>Nume afișat<input value={name} onChange={e => setName(e.target.value)} required maxLength={80} autoComplete="nickname" aria-invalid={!!fields.displayName} aria-describedby="name-error"/><FieldError message={fields.displayName} id="name-error"/></label>}
    <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} autoComplete="email" placeholder="nume@exemplu.ro" aria-invalid={!!fields.email} aria-describedby="email-error"/><FieldError message={fields.email} id="email-error"/></label>
    <label>Parolă<div className="password-field"><input type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required minLength={register ? 12 : 1} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} aria-invalid={!!fields.password} aria-describedby="password-help password-error"/><button type="button" className="icon-button" onClick={() => setShow(!show)} aria-label={show ? 'Ascunde parola' : 'Arată parola'}>{show ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div>{register && <span className="help" id="password-help">Minimum 12 caractere.</span>}<FieldError message={fields.password} id="password-error"/></label>
    {register && <label>Confirmă parola<input type={show ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" required maxLength={128} aria-invalid={!!fields.confirm} aria-describedby="confirm-error"/><FieldError message={fields.confirm} id="confirm-error"/></label>}
    <Notice error={error} success={!register && location.state?.registered ? 'Cont creat. Acum te poți autentifica.' : ''}/>
    <button className="button primary wide" disabled={busy}>{busy ? 'Se procesează…' : register ? 'Creează cont' : 'Intră în cont'}</button>
    </form><p className="auth-switch">{register ? 'Ai deja cont? ' : 'Nu ai încă un cont? '}<Link to={register ? '/login' : '/register'}>{register ? 'Autentifică-te' : 'Creează cont'}</Link></p><div className="auth-benefits"><span><Check size={15}/> Date personale</span><span><Check size={15}/> Fără distrageri</span></div></div><div className="auth-bottom"><Dumbbell size={17}/><Trophy size={17}/><ChartNoAxesCombined size={17}/><span>Construiește-ți progresul, în ritmul tău.</span></div></section></div>;
}
