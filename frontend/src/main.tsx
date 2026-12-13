import React, { lazy, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, NavLink, Navigate, Outlet, useLocation, useRouteError, Link } from 'react-router-dom';
import { CalendarDays, ClipboardList, Users, ChartNoAxesCombined, Menu, LayoutDashboard, BookOpen, Trophy, History as HistoryIcon, UserRound, LogOut, Dumbbell } from 'lucide-react';
import { AuthProvider, useAuth } from './auth';
import { Brand, Notice, Status } from './components';
import { AuthPage } from './pages/AuthPage';
import { Dashboard } from './pages/Dashboard';
import { Exercises } from './pages/Exercises';
import { NewSession, SessionPage, History } from './pages/Sessions';
import { Profile } from './pages/Profile';
import './styles.css';
import { Editor, Programs, ProgramPage } from './pages/Programs';
import { Associations, ClientLayout } from './pages/Clients';
import { Calendar } from './pages/Calendar';
const Progress = lazy(() => import('./pages/Progress').then(module => ({default: module.Progress})));
const Records = lazy(() => import('./pages/Records').then(module => ({default: module.Records})));
const links = [
  {to:'/dashboard',label:'Dashboard',icon:LayoutDashboard},
  {to:'/programs',label:'Programe',icon:ClipboardList},
  {to:'/calendar',label:'Calendar',icon:CalendarDays},
  {to:'/progress',label:'Progres',icon:ChartNoAxesCombined},
  {to:'/exercises',label:'Exerciții',icon:BookOpen},
  {to:'/records',label:'Recorduri',icon:Trophy},
  {to:'/history',label:'Istoric',icon:HistoryIcon},
  {to:'/profile',label:'Profil',icon:UserRound},
  {to:'/clients',label:'Clienți',icon:Users}
];
function Root() {
  return <AuthProvider><Gate/></AuthProvider>;
}
function Gate() {
  const auth = useAuth();
  if (auth.loading || auth.error) return <div className="initial-state"><Brand/><Status loading={auth.loading} error={auth.error} retry={auth.retry}/></div>;
  return <Suspense fallback={<div className="loading" role="status">Se încarcă pagina…</div>}><Outlet/></Suspense>;
}
function Shell() {
  const {user,logout} = useAuth(); const location = useLocation(); const [error,setError] = useState(''); const [busy,setBusy] = useState(false);
  const [expanded,setExpanded] = useState(false);
  React.useEffect(()=>{setExpanded(false);window.scrollTo(0,0);},[location.pathname]);
  if (!user) return <Navigate to="/login" replace state={{from: location.pathname+location.search}}/>;
  async function signOut() { setBusy(true); setError(''); try { await logout(); } catch(error) { setError((error as Error).message); } finally { setBusy(false); } }
  return <div className="app-shell"><aside className={expanded?"sidebar expanded":"sidebar"}><Link to="/dashboard" aria-label="Pushr — dashboard"><Brand/></Link><div className="sidebar-section">ANTRENAMENTUL TĂU</div><nav aria-label="Navigare principală">{links.filter(x=>x.to!=="/clients" || user.isTrainer).map(({to,label,icon: Icon}) => <NavLink onClick={()=>setExpanded(false)} key={to} to={to} className={({isActive}) => isActive ? 'nav-item active' : 'nav-item'}><Icon size={20}/><span>{label}</span></NavLink>)}<button className="nav-item more" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}><Menu size={20}/>Meniu</button></nav><div className="sidebar-bottom"><div className="sidebar-note"><Dumbbell size={23}/><strong>Un pic mai puternic.</strong><p>În fiecare zi, în ritmul tău.</p></div><button className="nav-item logout" onClick={signOut} disabled={busy}><LogOut size={20}/><span>{busy ? 'Se deconectează…' : 'Deconectare'}</span></button></div></aside><div className="app-content"><header className="topbar"><div className="desktop-top-label">Spațiul tău de progres</div><div className="mobile-brand"><Brand/></div><div className="account"><span>Track. Improve. Repeat.</span><Link to="/profile" className="avatar" aria-label="Deschide profilul">{user.displayName.slice(0,1).toUpperCase()}</Link><button className="mobile-logout icon-button" aria-label="Deconectare" onClick={signOut} disabled={busy}><LogOut size={19}/></button></div></header><main><Notice error={error}/><Outlet/></main><footer className="app-footer"><span>Pushr © 2026</span><span>Progresul începe cu tine.</span></footer></div></div>;
}
function NotFound() { return <div className="initial-state"><Brand/><h1>Pagina nu a fost găsită.</h1><Link to="/dashboard" className="button primary">Deschide dashboard-ul</Link></div>; }
function RouteError() { const error = useRouteError(); console.error(error); return <div className="initial-state"><Brand/><h1>Pagina nu a putut fi afișată.</h1><p>Reîncarcă pagina pentru a reîncerca.</p><a href="/dashboard" className="button primary">Reîncarcă</a></div>; }
const workoutRoutes = [
  {path:'programs',element:<Programs/>},{path:'programs/new',element:<Editor/>},
  {path:'programs/:id',element:<ProgramPage/>},{path:'programs/:id/edit',element:<ProgramPage key="edit" edit/>},
  {path:'calendar',element:<Calendar/>},{path:'history',element:<History/>},
  {path:'history/:id',element:<SessionPage key="history"/>}
];
const router = createBrowserRouter([{element: <Root/>,errorElement: <RouteError/>,children: [
  {path: '/login',element: <AuthPage key="login"/>},{path: '/register',element: <AuthPage key="register" register/>},
  {element: <Shell/>,children: [{index: true,element: <Navigate to="/dashboard" replace/>},{path: '/dashboard',element: <Dashboard/>},{path: '/exercises',element: <Exercises/>},{path: '/records',element: <Records/>},{path: '/records/new',element: <NewSession/>},{path: '/sessions/:id',element: <SessionPage/>},...workoutRoutes,
    {path:'progress',element:<Progress/>},{path:'clients',element:<Associations trainer/>},
    {path:'clients/:clientId',element:<ClientLayout/>,children:workoutRoutes},{path: '/profile',element: <Profile/>}]},
  {path: '*',element: <NotFound/>}
]}]);
createRoot(document.getElementById('root')!).render(<React.StrictMode><RouterProvider router={router}/></React.StrictMode>);
