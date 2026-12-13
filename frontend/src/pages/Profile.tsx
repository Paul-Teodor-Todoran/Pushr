import { Associations } from './Clients';
import { useState, type FormEvent } from 'react';
import { Save, UserRound } from 'lucide-react';
import { useAuth } from '../auth';
import { api, ApiError, json } from '../api';
import { FieldError, Notice, useUnsavedChanges } from '../components';
import type { User } from '../types';
export function Profile() {
  const {user,updateUser} = useAuth(); const [name,setName] = useState(user!.displayName); const [timezone,setTimezone] = useState(user!.timezone); const [busy,setBusy] = useState(false); const [error,setError] = useState(''); const [success,setSuccess] = useState(''); const [fields,setFields] = useState<Record<string,string>>({});
  useUnsavedChanges(name !== user!.displayName || timezone !== user!.timezone);
  const zones = [...new Set([user!.timezone,'UTC','Europe/Bucharest',...Intl.supportedValuesOf('timeZone')])];
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); setError(''); setFields({}); setSuccess(''); try { updateUser(await api<User>('/me',json('PATCH',{displayName: name,timezone}))); setSuccess('Profilul a fost actualizat.'); } catch (error) { setError((error as Error).message); if (error instanceof ApiError) setFields(error.fields); } finally { setBusy(false); } }
  return <><div className="page-heading"><div><span className="eyebrow">SPAȚIUL TĂU PERSONAL</span><h1>Profilul meu<span className="text-purple">.</span></h1><p className="muted">Micile detalii fac experiența ta mai bună.</p></div></div><section className="panel narrow"><div className="profile-intro"><span className="feature-icon"><UserRound/></span><div><h2>{user!.displayName}</h2><p className="muted">Cont personal Pushr</p></div></div><form className="form-stack" onSubmit={submit}><label>Email<input value={user!.email} readOnly type="email"/><span className="help">Adresa de email nu poate fi modificată în această versiune.</span></label><label>Nume afișat<input value={name} onChange={e => setName(e.target.value)} maxLength={80} required aria-invalid={!!fields.displayName} aria-describedby="profile-name-error"/><FieldError message={fields.displayName} id="profile-name-error"/></label><label>Fus orar<select value={timezone} onChange={e => setTimezone(e.target.value)}>{zones.map(zone => <option key={zone}>{zone}</option>)}</select><FieldError message={fields.timezone} id="timezone-error"/></label><label>Unitate de măsură<input value="Kilograme (kg)" readOnly/></label><Notice error={error} success={success}/><button className="button primary" disabled={busy}><Save size={17}/>{busy ? 'Se salvează…' : 'Salvează modificările'}</button></form></section><Associations/></>;
}
