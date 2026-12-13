// Pushr names stay stable across historical snapshots. Keep only permanent ExerciseDB
// references here. Pin the source revision so changes upstream don't change a guide.
const photoBase = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/583f22e9361376e76762d4bb95129254717a6cb5/exercises/';
export function photoUrl(slug:string,index:0|1) {
  return photoBase + encodeURIComponent(slug) + '/' + index + '.jpg';
}

export type Guide = {ref:string;photo:string;description:string;variant?:boolean};
export const guides = new Map<string,Guide>([
  ['Bench Press',{ref:'EIeI8Vf',photo:'Barbell_Bench_Press_-_Medium_Grip',
    description:'Împins cu bara din culcat pe bancă orizontală. Lucrează în principal pectoralii, cu ajutorul tricepșilor și al umerilor.'}],
  ['Incline Dumbbell Press',{ref:'B3Rxp6L',photo:'Incline_Dumbbell_Press',
    description:'Împins cu gantere pe bancă înclinată. Înclinarea pune accentul pe partea superioară a pieptului.'}],
  ['Dumbbell Fly',{ref:'yz9nUhF',photo:'Dumbbell_Flyes',
    description:'Fluturări cu gantere pe bancă orizontală. Brațele descriu un arc și se apropie deasupra pieptului.'}],
  ['Cable Fly',{ref:'0CXGHya',photo:'Cable_Crossover',
    description:'Fluturări la cabluri. Mânerele se apropie în fața corpului sub tensiunea scripeților.'}],
  ['Push-up',{ref:'I4hDWkc',photo:'Pushups',
    description:'Flotare cu sprijin pe palme și pe vârfurile picioarelor. Pieptul și tricepșii participă la împingerea corpului.'}],
  ['Chest Press',{ref:'DOoWcnA',photo:'Machine_Bench_Press',
    description:'Împins la aparat din șezut. Brațele împing mânerele înainte pe traiectoria ghidată a aparatului.'}],
  ['Deadlift',{ref:'ila4NZS',photo:'Barbell_Deadlift',
    description:'Îndreptări cu bara de la sol. Extensia șoldurilor și a genunchilor ridică bara până în dreptul coapselor.'}],
  ['Barbell Row',{ref:'eZyBC3j',photo:'Bent_Over_Barbell_Row',
    description:'Ramat cu bara din poziție aplecată. Bara se apropie de trunchi prin tragerea coatelor înapoi.'}],
  ['Dumbbell Row',{ref:'C0MA9bC',photo:'One-Arm_Dumbbell_Row',
    description:'Ramat cu o ganteră, câte un braț pe rând. Spatele lucrează la apropierea greutății de trunchi.'}],
  ['Lat Pulldown',{ref:'LEprlgG',photo:'Wide-Grip_Lat_Pulldown',
    description:'Tracțiuni la scripetele superior. Bara coboară către partea de sus a pieptului prin acțiunea dorsalilor.'}],
  ['Seated Cable Row',{ref:'A3P4O0R',photo:'Seated_Cable_Rows',
    description:'Ramat la cablu din șezut. Mânerul se apropie de abdomen, iar coatele se deplasează înapoi.'}],
  ['Pull-up',{ref:'lBDjFxJ',photo:'Pullups',
    description:'Tracțiune la bară fixă. Dorsalii și flexorii cotului ridică corpul către bară.'}],
  ['Squat',{ref:'qXTaZnJ',photo:'Barbell_Squat',
    description:'Genuflexiune cu bara pe spate. Șoldurile și genunchii se flexează la coborâre și se extind la ridicare.'}],
  ['Romanian Deadlift',{ref:'o6LqKKP',photo:'Romanian_Deadlift',
    description:'Îndreptări românești cu bara. Deplasarea șoldurilor înapoi pune accentul pe fesieri și pe partea posterioară a coapselor.'}],
  ['Leg Press',{ref:'10Z2DXU',photo:'Leg_Press',
    description:'Presa pentru picioare. Platforma și scaunul se îndepărtează unul de altul prin extensia picioarelor.'}],
  ['Leg Extension',{ref:'my33uHU',photo:'Leg_Extensions',
    description:'Extensia genunchilor la aparat din șezut. Cvadricepșii ridică suportul aflat în fața gambelor.'}],
  ['Leg Curl',{ref:'17lJ1kr',photo:'Lying_Leg_Curls',
    description:'Flexia genunchilor la aparat din culcat. Călcâiele se apropie de șolduri prin contracția mușchilor posteriori ai coapselor.'}],
  ['Goblet Squat',{ref:'yn8yg1r',photo:'Goblet_Squat',
    description:'Genuflexiune cu o ganteră ținută în fața pieptului. Greutatea rămâne aproape de corp pe parcursul mișcării.'}],
  ['Bodyweight Lunge',{ref:'IZVHb27',photo:'Bodyweight_Walking_Lunge',
    description:'Fandări în mers cu greutatea corpului. Picioarele alternează la fiecare pas.'}],
  ['Overhead Press',{ref:'Kyd9Rz5',variant:true,photo:'Standing_Military_Press',
    description:'Împins cu bara de la nivelul umerilor deasupra capului, din picioare. GIF-ul prezintă varianta cu priză largă.'}],
  ['Shoulder Press',{ref:'f1jf47L',variant:true,photo:'Dumbbell_Shoulder_Press',
    description:'Împins cu gantere deasupra capului din șezut. GIF-ul prezintă varianta cu priză neutră.'}],
  ['Lateral Raise',{ref:'DsgkuIt',photo:'Side_Lateral_Raise',
    description:'Ridicări laterale cu gantere. Brațele se depărtează de trunchi, solicitând partea laterală a umerilor.'}],
  ['Face Pull',{ref:'wqNPGCg',variant:true,photo:'Face_Pull',
    description:'Tragerea frânghiei spre față la scripete. GIF-ul arată o variantă apropiată de ramat pentru deltoidul posterior.'}],
  ['Barbell Curl',{ref:'25GPyDY',photo:'Barbell_Curl',
    description:'Flexia simultană a coatelor cu bara din picioare, pentru bicepși.'}],
  ['Bicep Curl',{ref:'NbVPDMW',photo:'Dumbbell_Bicep_Curl',
    description:'Flexia coatelor cu gantere. Fiecare braț deplasează independent greutatea spre umăr.'}],
  ['Hammer Curl',{ref:'2NpxjC1',photo:'Hammer_Curls',
    description:'Flexii cu gantere și priză neutră. Palmele rămân orientate una către cealaltă.'}],
  ['Cable Curl',{ref:'G08RZcQ',photo:'Standing_Biceps_Cable_Curl',
    description:'Flexii pentru bicepși la scripetele inferior. Cablul opune rezistență pe parcursul mișcării.'}],
  ['Triceps Pushdown',{ref:'3ZflifB',photo:'Triceps_Pushdown',
    description:'Extensii pentru tricepși la scripetele superior. Mânerul coboară prin îndreptarea coatelor.'}],
  ['Skull Crusher',{ref:'h8LFzo9',photo:'EZ-Bar_Skullcrusher',
    description:'Extensii ale coatelor cu bara din culcat pe bancă. Mișcarea antebrațelor solicită tricepșii.'}],
  ['Overhead Triceps Extension',{ref:'kont8Ut',photo:'Seated_Triceps_Press',
    description:'Extensii pentru tricepși deasupra capului, cu o ganteră ținută în ambele mâini.'}],
  ['Dip',{ref:'X6C6i5Y',photo:'Dips_-_Triceps_Version',
    description:'Flotări la paralele cu accent pe tricepși. Brațele susțin corpul în timpul coborârii și al ridicării.'}],
  ['Crunch',{ref:'TFqbd8t',photo:'Crunches',
    description:'Flexie scurtă a trunchiului din culcat. Umerii se desprind de podea prin contracția abdomenului.'}],
  ['Cable Crunch',{ref:'CUmLRTA',photo:'Cable_Crunch',
    description:'Flexia trunchiului din genunchi cu rezistență la cablu, pentru abdomen.'}],
  ['Hanging Leg Raise',{ref:'I3tsCnC',photo:'Hanging_Leg_Raise',
    description:'Ridicări de picioare din atârnat la bară. Abdomenul și flexorii șoldului participă la apropierea picioarelor de trunchi.'}]
]);

// A related variation can illustrate a local guide without replacing the exercise in a workout.
export function standardFor(ref:string) {
  return [...guides].find(([,guide])=>!guide.variant && guide.ref===ref)?.[0];
}
