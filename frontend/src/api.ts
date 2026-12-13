import { useEffect, useState } from 'react';
let csrfToken = '';
export const setCsrf = (value: string) => { csrfToken = value; };
export class ApiError extends Error {
  constructor(message: string, public status: number, public fields: Record<string,string> = {}) { super(message); }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('Content-Type','application/json');
  if (options.method && options.method !== 'GET') headers.set('X-CSRF-Token',csrfToken);
  let response: Response;
  try { response = await fetch(`/api/v1${path}`, { ...options, headers, credentials: 'same-origin' }); }
  catch { throw new ApiError('Conexiunea a eșuat. Verifică rețeaua și reîncearcă.',0); }
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 404 && path.startsWith('/clients/')) window.dispatchEvent(new CustomEvent('pushr:denied',{detail:path}));
    if (response.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('pushr:expired'));
    throw new ApiError(data.error?.message ?? 'Cererea a eșuat.',response.status,data.error?.fields);
  }
  return data;
}
export const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
export function useResource<T>(path: string) {
  const [loadedPath,setLoadedPath] = useState('');
  const [data,setData] = useState<T>(); const [error,setError] = useState(''); const [loading,setLoading] = useState(true); const [version,setVersion] = useState(0);
  useEffect(() => {
    let active = true; setLoadedPath(path); setLoading(true); setData(undefined); setError('');
    const controller = new AbortController();
    api<T>(path,{signal:controller.signal}).then(value => { if (active) setData(value); }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  },[path,version]);
  return { data: path === loadedPath ? data : undefined,error: path === loadedPath ? error : '',loading: loading || path !== loadedPath,retry: () => setVersion(v => v+1) };
}
export function useAction() {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function run(work: () => Promise<void>) {
    setBusy(true); setError('');
    try { await work(); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return {busy,error,run};
}
