import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ImageIcon, Pause, Play, X } from 'lucide-react';
import { useResource } from './api';
import { Status } from './components';
import { guides, photoUrl, standardFor } from './guides';

export interface Demonstration {
  exerciseId:string; name:string; bodyParts:string[]; equipments:string[]; gifUrl:string;
  targetMuscles:string[]; secondaryMuscles:string[]; instructions:string[];
}
type Movement = {name:string;exerciseDbId?:string|null};

function Dialog({title,children,close}:{title:string;children:ReactNode;close:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog = ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(<dialog className="guide-dialog" ref={ref} aria-label={title} onCancel={close}>
    <div className="flex items-center justify-between gap-3 mb-4">
      <h2>{title}</h2><button className="icon-button" aria-label="Închide ghidul" type="button" onClick={close}><X/></button>
    </div>
    {children}
  </dialog>,document.body);
}

export function GuideImage({slug,index=0,alt}:{slug:string;index?:0|1;alt:string}) {
  const src = photoUrl(slug,index);
  const [unavailable,setUnavailable] = useState('');
  if (unavailable===src) return alt ? <span className="photo-missing">Fotografie indisponibilă</span> : <ImageIcon size={34}/>;
  return <img loading="lazy" decoding="async" referrerPolicy="no-referrer" src={src} alt={alt} onError={()=>setUnavailable(src)}/>;
}

// A canvas displays a still preview without auto-playing a grid of animations.
export function Still({item}:{item:Demonstration}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed,setFailed] = useState(false);
  return failed ? <span className="muted">Imagine indisponibilă</span> : <>
    <img alt="" loading="lazy" className="preview-source" referrerPolicy="no-referrer" src={item.gifUrl}
      onError={()=>setFailed(true)} onLoad={event=>{
        const target = canvas.current;
        if (!target) return;
        target.width=event.currentTarget.naturalWidth;
        target.height=event.currentTarget.naturalHeight;
        target.getContext('2d')?.drawImage(event.currentTarget,0,0);
      }}/>
    <canvas role="img" aria-label={item.name} ref={canvas}/>
  </>;
}

function Animation({item}:{item:Demonstration}) {
  const [playing,setPlaying] = useState(false);
  const [failed,setFailed] = useState(false);
  return <>
    <div className="guide-player">
      {failed ? <span className="muted">GIF indisponibil momentan.</span> : playing ?
        <img src={item.gifUrl} referrerPolicy="no-referrer" alt={'Demonstrație pentru '+item.name} onError={()=>setFailed(true)}/> :
        <Still item={item}/>}
      <button type="button" className="button secondary small" onClick={()=>{setFailed(false);setPlaying(!playing || failed);}}>
        {failed ? 'Reîncearcă' : playing ? <><Pause size={15}/>Oprește GIF-ul</> : <><Play size={15}/>Redă GIF-ul</>}
      </button>
    </div>
    <div className="guide-copy">
      <h3 lang="en">{item.name}</h3>
      <p>Mușchi principali · <span lang="en">{item.targetMuscles.join(', ')}</span></p>
      {!!item.secondaryMuscles.length && <p>Mușchi secundari · <span lang="en">{item.secondaryMuscles.join(', ')}</span></p>}
      <p>Echipament · <span lang="en">{item.equipments.join(', ')}</span></p>
      <h3 className="mt-4">Instrucțiuni în engleză</h3>
      <ol lang="en">{item.instructions.map((step,i)=><li key={i}>{step.replace(/^Step:?\s*\d+[.:]?\s*/i,'')}</li>)}</ol>
    </div>
    <a className="text-link" href="https://github.com/ExerciseDB/exercisedb-api" target="_blank" rel="noreferrer">ExerciseDB ↗</a>
  </>;
}
function LiveGuide({id}:{id:string}) {
  const result = useResource<Demonstration>('/exercise-db/'+id);
  return <><Status {...result}/>{result.data && <Animation item={result.data}/>}</>;
}
export function ExerciseGuide({movement,remote,card=false,children}:{movement:Movement;remote?:Demonstration;card?:boolean;children?:ReactNode}) {
  const [open,setOpen] = useState(false);
  const guide = guides.get(remote ? standardFor(remote.exerciseId) ?? '' : movement.name);
  const id = remote?.exerciseId ?? movement.exerciseDbId ?? guide?.ref;
  if (!id) return null;
  return <>
    <button type="button" className={card?'guide-cover':'text-button guide-trigger'} aria-haspopup="dialog"
      aria-label={'Ghid pentru '+movement.name} onClick={()=>setOpen(true)}>
      {card && (guide ? <GuideImage slug={guide.photo} alt=""/> : remote ? <Still item={remote}/> : <ImageIcon size={34}/>)}
      <span><Play size={14}/>{guide?'Poze și GIF':'Ghid și GIF'}</span>
    </button>
    {open && <Dialog title={movement.name} close={()=>setOpen(false)}>
      {guide && <>
        <p className="mb-4">{guide.description}</p>
        <div className="guide-photos">{['Poziția inițială','Poziția finală'].map((label,index)=>
          <figure key={label}><GuideImage slug={guide.photo} index={index===0 ? 0 : 1} alt={movement.name+' · '+label}/><figcaption>{label}</figcaption></figure>)}</div>
        <a className="text-link" href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">Fotografii · free-exercise-db ↗</a>
      </>}
      {remote ? <Animation item={remote}/> : <LiveGuide id={id}/>}
      {children}
    </Dialog>}
  </>;
}
