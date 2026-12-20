/* ============================================================
   Persistent state: the S object and everything that guards it.
   defaultState() is the schema, hydrate() validates/migrates any raw blob
   (localStorage, IndexedDB mirror, backup codes, cloud restore - they all
   funnel through it), save() writes localStorage + debounced IndexedDB;
   saveSoon() debounces the per-keystroke paths and backgrounding flushes.
   V holds per-session view state and is never persisted.
   All weights are stored in KG everywhere; unit conversion (kg2u/u2kg/wu),
   the plate step (stepU/stepKg/scaleLoad) and exercise lookups live here too.
   ============================================================ */
'use strict';

/* ======================= state ======================= */
const LS_KEY = 'daveedus.v1';
const uid = () => Math.random().toString(36).slice(2,10) + Date.now().toString(36).slice(-3);

function seedTemplates(fid){
  const tex = (k,s,r,alts,pn,rt,ss) => ({ id:uid(), k, s, r,
    ...(alts && alts.length ? { alts } : {}), ...(pn ? { pnote:pn } : {}), ...(rt ? { rt } : {}),
    ...(ss ? { ss:true } : {}) }); /* ss links the exercise to the NEXT one as a superset */
  return [
    { id:uid(), name:'Upper A', folderId:fid, ex:[
      tex('bench-press',4,'4-6',['smith-bench-press','db-bench-press'],'Stop with 1 rep left in you, the last set all out. Rest 3-5 min',240),
      tex('barbell-row',3,'6-8',['chest-supported-row','seated-cable-row'],'Stop with 1 rep left in you, the last set all out. Rest 2-3 min',180),
      tex('incline-db-press',3,'8-10',['smith-incline-press','incline-bench-press'],'The last set all out. Rest 2 min',120),
      tex('close-grip-lat-pulldown',3,'10-12',['neutral-grip-lat-pulldown','pull-up'],'The last set all out. Rest 1.5 min',90),
      tex('cable-lateral-raise',3,'12-15',['lateral-raise','machine-lateral-raise'],'Every set all out. Rest 1 min',60),
      tex('triceps-pushdown',2,'10-12',['rope-pushdown','overhead-triceps-ext'],'Every set all out. Rest 1 min',60) ]},
    { id:uid(), name:'Lower A', folderId:fid, ex:[
      tex('back-squat',4,'4-6',['hack-squat','leg-press'],'Stop with 1-2 reps left in you, never all out. Rest 3-5 min',240),
      tex('romanian-deadlift',3,'6-8',['db-romanian-deadlift','seated-leg-curl'],'Stop with 1 rep left in you. Rest 2-3 min',180),
      tex('leg-press',2,'10-12',['hack-squat','smith-squat'],'Every set all out. Rest 2 min',120),
      tex('lying-leg-curl',2,'10-12',['seated-leg-curl','nordic-curl'],'Every set all out. Rest 1.5 min',90),
      tex('seated-calf-raise',2,'10-15',['standing-calf-raise','calf-press'],'Every set all out. Rest 1 min',60),
      tex('incline-db-curl',3,'8-12',['db-curl','preacher-curl'],'Every set all out. Rest 1 min',60) ]},
    { id:uid(), name:'Upper B', folderId:fid, ex:[
      tex('paused-bench-press',3,'3-5',['close-grip-bench','smith-bench-press'],'Stop with 1 rep left in you. Rest 3 min',180),
      tex('chest-dip',3,'6-8',['machine-dip','close-grip-bench'],'The last set all out. Rest 2-3 min',180),
      tex('pull-up',3,'6-8',['close-grip-lat-pulldown','lat-pulldown'],'The last set all out. Rest 2-3 min',180),
      tex('lateral-raise',4,'12-20',['cable-lateral-raise','machine-lateral-raise'],'Every set all out. Rest 1 min',60),
      tex('face-pull',2,'15-20',['reverse-cable-fly','reverse-pec-deck'],'Every set all out. Rest 1 min',60),
      tex('hammer-curl',2,'8-12',['ez-bar-curl','cable-hammer-curl'],'Every set all out. Rest 1 min',60) ]},
    { id:uid(), name:'Lower B', folderId:fid, ex:[
      tex('tempo-squat',4,'5-6',['hack-squat','smith-squat'],'Stop with 2 reps left in you. Rest 3 min',180),
      tex('bulgarian-split-squat',2,'8-12',['walking-lunge','lunge'],'Every set all out, per leg. Rest 1.5 min',90),
      tex('leg-press',2,'12-15',['hack-squat','goblet-squat'],'Every set all out. Rest 2 min',120),
      tex('lying-leg-curl',2,'10-12',['seated-leg-curl','db-romanian-deadlift'],'Every set all out. Rest 1.5 min',90),
      tex('standing-calf-raise',2,'12-20',['calf-press','seated-calf-raise'],'Every set all out. Rest 1 min',60),
      tex('leg-extension',2,'12-15',null,'Every set all out. Rest 1 min',60),
      tex('preacher-curl',2,'8-12',['db-preacher-curl','machine-preacher-curl'],'Every set all out. Rest 1 min',60,true),
      tex('overhead-triceps-ext',2,'10-15',['cable-overhead-triceps-ext','triceps-pushdown'],'Every set all out. Rest 1 min',60) ]}
  ];
}
/* Abs split: three place-based variants of the same job (gym cable / bars / floor).
   Bodyweight slots carry a LEVEL LADDER (lvls + lvl) instead of load progression:
   the slot's k/s/r always mirror the current level, see lvlApply() in program.js. */
function seedAbs(fid){
  const lv = (k,s,r,n) => Object.assign({ k, s, r }, n?{n}:{});
  const lad = (lvls,i,extra) => Object.assign({ id:uid(),
    lvls:lvls.map(v=>Object.assign({},v)), lvl:i, lvlN:0,
    k:lvls[i].k, s:lvls[i].s, r:lvls[i].r }, lvls[i].n?{n:lvls[i].n}:{}, extra||{});
  const ex = (k,s,r,extra) => Object.assign({ id:uid(), k, s, r }, extra||{});
  const raise = [
    lv('captains-chair-knee-raise',3,'8-15'),
    lv('captains-chair-leg-raise',3,'8-12'),
    lv('hanging-knee-raise',3,'8-15'),
    lv('hanging-leg-raise',3,'8-12'),
    lv('toes-to-bar',3,'6-10') ];
  const hollow = [
    lv('hollow-hold',3,'20-30','Hollow Hold (tuck)'),
    lv('hollow-hold',3,'20-30','Hollow Hold (one leg)'),
    lv('hollow-hold',3,'30-45'),
    lv('hollow-rocks',3,'20-30') ];
  const raiseNote = 'Pull the shoulders down first and do not swing. Lower the legs for 2-3 seconds. Reach the top of the range on all sets, two workouts in a row, and the next level comes up.';
  const hollowNote = 'Press the lower back into the floor. When it lifts, the set is over, so stop counting there.';
  return [
    { id:uid(), name:'Abs · Gym', folderId:fid, ex:[
      ex('cable-crunch',3,'10-15',{ alts:['machine-crunch'], dp:2.5, rt:90,
        pnote:'Keep the hips still, round the back and bring the elbows to the thighs. The arms only hold the rope. After two workouts with 3×15 add 2.5 kg and go back to 10 reps.' }),
      lad(raise,0,{ rt:90, pnote:raiseNote }),
      lad([
        lv('ab-wheel',3,'6-8','Ab Wheel (half)'),
        lv('ab-wheel',3,'8-10','Ab Wheel (kneeling)'),
        lv('ab-wheel',3,'6-8','Ab Wheel (2 s pause)'),
        lv('ab-wheel',3,'5-8','Ab Wheel (standing)') ],0,
        { alts:['hollow-hold'], rt:90,
          pnote:'Tighten the abs and tuck the pelvis. Roll out only as far as the back stays flat. When the back arches or the hips sag, the set is over.' }),
      ex('pallof-press',2,'10-12',{ rt:60,
        pnote:'Per side. Stand sideways to the cable, press straight out and do not let it turn you. When it feels easy two workouts in a row, add 2.5 kg or stand a step further out.' }) ]},
    { id:uid(), name:'Abs · Bar', folderId:fid, ex:[
      lad(raise,0,{ rt:90, pnote:raiseNote }),
      ex('oblique-knee-raise',2,'8-12',{ rt:60,
        pnote:'Per side. Bring the knees up and across, one side and then the other. Go slowly, keep the shoulders down and do not swing. Two sets are enough here.' }),
      lad([
        lv('l-sit',3,'10-15','L-Sit (tuck)'),
        lv('l-sit',3,'10-15','L-Sit (one leg)'),
        lv('l-sit',3,'15-20','L-Sit (knees to chest)'),
        lv('l-sit',3,'10-15') ],0,
        { rt:90, pnote:'On the dip bars, with straight arms, shoulders pressed down and toes pointed. When you start to sag, the set is over.' }),
      lad(hollow,0,{ rt:60, pnote:hollowNote }) ]},
    { id:uid(), name:'Abs · Home', folderId:fid, ex:[
      ex('ab-crunch',3,'10-15',{ alts:['sit-up'], rt:60,
        pnote:'Hold a backpack with books behind the head. Go up slowly and come down even slower. After two workouts with 3×15 add a book and go back to 10 reps.' }),
      lad([
        lv('lying-leg-raise',3,'10-15','Lying Knee Raise'),
        lv('lying-leg-raise',3,'8-12'),
        lv('reverse-crunch',3,'8-12','Leg Raise + Hip Lift'),
        lv('reverse-crunch',3,'6-10','Hip Lift (3 s down)') ],0,
        { rt:60, pnote:'Keep the lower back on the floor and lower the legs only as far as it stays there. Take 2-3 seconds on the way down.' }),
      lad(hollow,0,{ rt:60, pnote:hollowNote }),
      lad([
        lv('side-plank',3,'20-30','Side Plank (knees)'),
        lv('side-plank',3,'30-45'),
        lv('side-plank',3,'20-30','Side Plank (leg raised)') ],0,
        { alts:['plank'], rt:60,
          pnote:'Per side. Hips high, body in one straight line, top shoulder right above the other one. You do not need extra weight here.' }) ]}
  ];
}
/* plate calculator: full selectable options and the default "what my gym has" set (per unit) */
const PLATE_OPTS = { kg:[25,20,15,10,5,2.5,1.25,0.5], lb:[45,35,25,15,10,5,2.5,1.25] };
const PLATE_DEF  = { kg:[25,20,15,10,5,2.5,1.25],      lb:[45,35,25,10,5,2.5] };
/* what a program holds, as one short word. The ready programs keep the one they
   came with (seed), so "nobody changed them" can still be told later: a code on
   a phone that has not trained sends only those to the archive. */
function progSig(f, tpls){
  const own = tpls.filter(tp=>tp.folderId===f.id).map(tp=>[tp.name, tp.wd||0,
    tp.ex.map(e=>[e.k, e.n||'', e.s, e.r, (e.alts||[]).join(','), e.pnote||'', e.rt||0, e.ss?1:0,
      e.dp||0, e.base||0, e.x2?1:0, e.bo||0, e.wave?1:0, e.lvl||0])]);
  const str = JSON.stringify([f.name, f.free?1:0, own]);
  let h = 5381;
  for(let i=0; i<str.length; i++) h = ((h*33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
function defaultState(){
  const fid = uid(), fid2 = uid();
  const templates = seedTemplates(fid).concat(seedAbs(fid2));
  const folders = [{ id:fid, name:'Upper / Lower', open:true, pinned:true },
                   /* free = pick-by-place split: no NEXT rotation, no deload, no star */
                   { id:fid2, name:'Abs', open:true, pinned:true, free:true }];
  folders.forEach(f=>{ f.seed = progSig(f, templates); });
  return { unit:'kg', theme:'auto', skin:'locked', keepAwake:true, lastBackup:0, bakSnooze:0, mig13:true,
           restTarget:120, restSound:true, /* restTarget = last picked value in the editor */
           haptics:true, /* a tick under the finger when a set is checked */
           ghRepo:'', ghToken:'', ghLast:0, ghDirty:0, ghSha:'', ghPend:'', /* cloud sync - device-local, never in share codes */
           lastActive:null, /* resume snapshot of the most recently finished workout */
           folders, customEx:[], templates, history:[], weights:[], active:null,
           trackedLifts:[], deloads:[], mainFolder:null,
           mbase:{}, /* machine starting weight per exercise key, kg; 0 = switched off on purpose */
           goals:{}, /* tracked-lift targets per exercise key: e1RM in kg */
           waves:{}, /* 4-week wave per exercise key: { base (week-A kg), step (kg), idx 0-3 } */
           stallSnooze:{}, /* per-key ts until which the home stall nudge stays hidden */
           dlEvery:0, dlSnooze:0, /* calendar deload reminder: every N weeks; snoozed-until ts */
           dlaSnooze:0, /* passive deload advisor: snoozed-until ts */
           onboarded:0, a2hsOff:0, /* one-time first-launch intro / install-hint dismissal */
           tips:{}, /* one-time tips on the workout card that were closed or outgrown: { x2:1, base:1 } */
           oldAsked:{}, /* lifts asked once how their earlier entries were typed, when ×2 or a machine's own weight was switched on: { key:1 } */
           plates:{ kg:PLATE_DEF.kg.slice(), lb:PLATE_DEF.lb.slice() } };
}
/* validate + migrate a raw state object; returns null if unusable.
   REPAIR, never reject: one malformed field must not cost the whole blob
   (a corrupt templates entry used to wipe intact history) - every field
   falls back to its own default instead. */
/* a slot's wave as saved or shared, checked field by field - null when it is
   not a wave this app can run. fresh = from a share code: the set-up only,
   starting at week one. */
function cleanWave(w, fresh){
  if(!w || typeof w!=='object' || Array.isArray(w)) return null;
  const num = (v, lo, hi) => typeof v==='number' && v>=lo && v<=hi;
  const form = w.form==='5431' ? '5431' : (w.form==='5436' || w.form===undefined) ? '5436' : null;
  if(!form || !num(w.base, 0.01, 500) || !num(w.step, 0.01, 10)) return null;
  const inc = num(w.inc, 0, 10) ? w.inc : w.step;
  if(fresh) return { form, base:w.base, step:w.step, inc, idx:0, rounds:0, startBest:0, started:Date.now() };
  if(![0,1,2,3].includes(w.idx)) return null;
  return { form, base:w.base, step:w.step, inc, idx:w.idx,
    rounds: num(w.rounds, 0, 1e4) ? w.rounds : 0,
    startBest: num(w.startBest, 0, 5000) ? w.startBest : 0,
    started: num(w.started, 0, 1e14) ? w.started : 0 };
}
function hydrate(s){
  if(!s || typeof s!=='object' || Array.isArray(s)) return null;
  try{ delete s.__proto__; }catch(e){} /* harden against crafted import codes */
  /* ids and exercise keys end up inside onclick="..." attributes: a crafted
     backup code must not smuggle script in through them. Every id the app
     makes is letters, digits and dashes - anything else is replaced. */
  const okId = v => typeof v==='string' && /^[\w-]+$/.test(v);
  const okKey = k => typeof k==='string' && /^[\w-]*$/.test(k);
  const fixId = o => { if(!okId(o.id)) o.id = uid(); };
  const fixSlot = e => {
    fixId(e);
    if(Array.isArray(e.alts)) e.alts = e.alts.filter(k=>okKey(k) && k);
    if(e.baseK!=null && !okKey(e.baseK)) e.baseK = e.k;
    if(Array.isArray(e.lvls)) e.lvls = e.lvls.filter(v=>v && okKey(v.k) && v.k);
  };
  if(!Array.isArray(s.templates)) s.templates = [];
  s.templates = s.templates.filter(tp=>tp && typeof tp==='object' && Array.isArray(tp.ex));
  s.templates.forEach(tp=>{
    if(typeof tp.name!=='string') tp.name = '';
    fixId(tp);
    tp.ex = tp.ex.filter(e=>e && typeof e==='object' && okKey(e.k) && e.k);
    tp.ex.forEach(e=>{
      fixSlot(e);
      /* top set + back-offs and the slot's wave: kept only when they make sense */
      if(e.bo!==undefined && !(typeof e.bo==='number' && e.bo>=0.5 && e.bo<=0.99)) delete e.bo;
      if(e.wave!==undefined){ const w = cleanWave(e.wave); if(w) e.wave = w; else delete e.wave; }
    });
  });
  if(!Array.isArray(s.history)) s.history = [];
  /* every field the render code reads without a guard is checked here: a
     date the year grid can place, a name the search can lowercase, a key per
     exercise the stats can name */
  s.history = s.history.filter(w=>w && typeof w==='object' && Array.isArray(w.exercises)
    && typeof w.date==='string' && !isNaN(Date.parse(w.date))
    && w.exercises.every(e=>e && Array.isArray(e.sets)));
  s.history.forEach(w=>{
    if(typeof w.name!=='string') w.name = '';
    fixId(w);
    if(w.tplId!=null && !okId(w.tplId)) w.tplId = null;
    /* an exercise with no key is still a logged set - it just has no name to show */
    w.exercises.forEach(e=>{ if(!okKey(e.k)) e.k = ''; if(typeof e.name!=='string') e.name = ''; });
  });
  if(!Array.isArray(s.customEx)) s.customEx = [];
  /* a custom exercise's id lands in onclick attributes, its group and kit in
     label lookups: only safe ids, only known groups and kit, else "Other" */
  const kit = new Set(EX_DB.map(x=>x.e).concat('other'));
  s.customEx = s.customEx.filter(x=>x && typeof x.id==='string' && /^[\w-]+$/.test(x.id) && typeof x.n==='string');
  s.customEx.forEach(x=>{
    if(!EX_GROUPS.includes(x.g)) x.g = 'other';
    if(!kit.has(x.e)) x.e = 'other';
    if(x.m!=='t') delete x.m;
  });
  /* migration: older data had no program folders */
  if(!Array.isArray(s.folders)) s.folders = [];
  s.folders = s.folders.filter(f=>f && typeof f==='object' && okId(f.id));
  /* save-time stamp used by boot to pick the newer of the two on-device copies;
     a future or non-numeric stamp (clock skew) must never win forever */
  if(typeof s.ts!=='number' || !(s.ts>0)) s.ts = 0;
  else if(s.ts > Date.now()) s.ts = Date.now(); /* clock skew: demote a future stamp to "now", never below a sibling copy */
  if(!s.mig13 && !s.folders.length && s.templates.length){
    /* one-time recovery of flat-era data: group everything under one program.
       Guarded by mig13 so deleting all programs later does not resurrect them. */
    const fid = uid();
    s.folders = [{ id:fid, name:'Upper / Lower', open:true, pinned:true }];
    s.templates.forEach(tp=>{ tp.folderId = fid; });
  }
  s.mig13 = true;
  s.folders.forEach(f=>{
    if(typeof f.pinned==='undefined') f.pinned = true;
    if(f.seed!==undefined && !(typeof f.seed==='string' && /^[a-z0-9]{1,13}$/.test(f.seed))) delete f.seed; /* see progSig */
  });
  if(!Array.isArray(s.weights)) s.weights = [];
  s.weights = s.weights.filter(x=>x && typeof x.kg==='number' && x.kg>0 && typeof x.date==='string');
  s.weights.forEach(fixId);
  if(!Array.isArray(s.trackedLifts)) s.trackedLifts = [];
  s.trackedLifts = s.trackedLifts.filter(k=>okKey(k) && k);
  if(!Array.isArray(s.deloads)) s.deloads = [];
  s.deloads = s.deloads.filter(d=>d && typeof d.s==='number' && typeof d.e==='number');
  s.deloads.forEach(d=>{
    if(!Array.isArray(d.tpls)) d.tpls=[];
    if(!Array.isArray(d.done)) d.done=[];
    if(typeof d.pct!=='number' || d.pct<=0 || d.pct>1) d.pct = 0.6;
    if(d.vol!==0.5 && d.vol!==1) d.vol = 1;
  });
  if(typeof s.mainFolder!=='string') s.mainFolder = null;
  if(typeof s.restTarget!=='number' || !(s.restTarget>=15 && s.restTarget<=1800)) s.restTarget = 120;
  if(typeof s.restSound!=='boolean') s.restSound = true;
  if(typeof s.haptics!=='boolean') s.haptics = true;
  if(typeof s.ghSha!=='string') s.ghSha = '';
  if(typeof s.ghPend!=='string') s.ghPend = '';
  if(typeof s.keepAwake!=='boolean') s.keepAwake = true;
  if(!SKIN_META[s.skin]) s.skin = 'locked'; /* util.js loads first; SKIN_META is the skin registry; retired skins land here */
  delete s.lang; /* the app is English-only again - drop the retired language flag */
  if(typeof s.ghRepo!=='string') s.ghRepo = '';
  if(typeof s.ghToken!=='string') s.ghToken = '';
  if(typeof s.ghLast!=='number') s.ghLast = 0;
  s.ghDirty = s.ghDirty ? 1 : 0;
  if(!s.lastActive || typeof s.lastActive!=='object' || typeof s.lastActive.id!=='string'
     || !s.lastActive.act || !Array.isArray(s.lastActive.act.exercises)
     || !s.lastActive.act.exercises.every(e=>e && typeof e==='object' && Array.isArray(e.sets) && okKey(e.k))) s.lastActive = null;
  if(s.lastActive) s.lastActive.act.exercises.forEach(fixSlot);
  if(!s.plates || !Array.isArray(s.plates.kg) || !Array.isArray(s.plates.lb)){
    s.plates = { kg:PLATE_DEF.kg.slice(), lb:PLATE_DEF.lb.slice() };
  }
  /* a plate is a positive number a gym could own - a 0 would spin the plate
     calculator forever; an emptied list falls back to the default set */
  for(const u of ['kg','lb']){
    s.plates[u] = s.plates[u].filter(p=>typeof p==='number' && p>0 && p<=100);
    if(!s.plates[u].length) s.plates[u] = PLATE_DEF[u].slice();
  }
  /* machine base memory: keep only sane key -> kg entries (0 = explicitly off) */
  if(!s.mbase || typeof s.mbase!=='object' || Array.isArray(s.mbase)) s.mbase = {};
  for(const k in s.mbase){
    const v = s.mbase[k];
    if(typeof v!=='number' || isNaN(v) || v<0 || v>500) delete s.mbase[k];
  }
  /* lift goals: key -> target e1RM kg */
  if(!s.goals || typeof s.goals!=='object' || Array.isArray(s.goals)) s.goals = {};
  for(const k in s.goals){
    const v = s.goals[k];
    if(typeof v!=='number' || isNaN(v) || v<=0 || v>1000) delete s.goals[k];
  }
  /* 4-week waves: key -> { base kg, step kg, idx 0-3, startBest, started, rounds } */
  if(!s.waves || typeof s.waves!=='object' || Array.isArray(s.waves)) s.waves = {};
  for(const k in s.waves){
    const w = s.waves[k];
    if(!w || typeof w.base!=='number' || !(w.base>0 && w.base<=500)
        || typeof w.step!=='number' || !(w.step>=0.5 && w.step<=10)
        || ![0,1,2,3].includes(w.idx)){ delete s.waves[k]; continue; }
    /* auto-end bookkeeping: fill sane defaults for waves saved before v2.7 */
    if(typeof w.startBest!=='number' || w.startBest<0) w.startBest = 0;
    if(typeof w.started!=='number' || w.started<0) w.started = 0;
    if(typeof w.rounds!=='number' || w.rounds<0) w.rounds = 0;
  }
  if(!s.stallSnooze || typeof s.stallSnooze!=='object' || Array.isArray(s.stallSnooze)) s.stallSnooze = {};
  if(typeof s.dlEvery!=='number' || !(s.dlEvery>=0 && s.dlEvery<=16)) s.dlEvery = 0;
  if(typeof s.dlSnooze!=='number') s.dlSnooze = 0;
  if(typeof s.dlaSnooze!=='number') s.dlaSnooze = 0;
  const tips = s.tips && typeof s.tips==='object' ? s.tips : {};
  s.tips = {};
  for(const k of ['x2','base']) if(tips[k]) s.tips[k] = 1;
  const oa = s.oldAsked && typeof s.oldAsked==='object' && !Array.isArray(s.oldAsked) ? s.oldAsked : {};
  s.oldAsked = {};
  for(const k in oa) if(oa[k]===1 && k && k.length<=80) s.oldAsked[k] = 1;
  return Object.assign(defaultState(), s);
}
let LS_OK = false; /* did localStorage contain valid data at boot? */
function load(){
  let raw = null;
  try{
    raw = localStorage.getItem(LS_KEY);
    if(raw){
      const s = hydrate(JSON.parse(raw));
      if(s){ LS_OK = true; return s; }
    }
  }catch(e){}
  /* the main key is unusable. Read the copy parked by an earlier rescue FIRST -
     it may be the last good state - and park this blob only when nothing
     readable is parked yet, so a rescue never overwrites what it protects. */
  let parked = null, parkedOk = null;
  try{ parked = localStorage.getItem(LS_KEY+'.bad'); }catch(e){}
  if(parked && parked!==raw){ try{ parkedOk = hydrate(JSON.parse(parked)); }catch(e){} }
  if(raw && !parkedOk){ try{ localStorage.setItem(LS_KEY+'.bad', raw); }catch(e){} }
  if(parkedOk){ LS_OK = true; return parkedOk; }
  return defaultState();
}
let S = load();

/* ---- storage safety net: IndexedDB mirror (+ backup codes / cloud sync).
   Boot keeps whichever on-device copy carries the newer save stamp. ---- */
function idbOpen(){
  return new Promise((res,rej)=>{
    const q = indexedDB.open('daveedus', 1);
    q.onupgradeneeded = ()=>q.result.createObjectStore('kv');
    q.onsuccess = ()=>res(q.result);
    q.onerror = ()=>rej(q.error);
  });
}
async function idbSet(val){
  try{
    const db = await idbOpen();
    await new Promise((res,rej)=>{
      const tx = db.transaction('kv','readwrite');
      tx.objectStore('kv').put(val, 'state');
      tx.oncomplete = res; tx.onerror = ()=>rej(tx.error);
    });
    db.close();
  }catch(e){}
}
async function idbGet(){
  try{
    const db = await idbOpen();
    const v = await new Promise((res,rej)=>{
      const q = db.transaction('kv','readonly').objectStore('kv').get('state');
      q.onsuccess = ()=>res(q.result); q.onerror = ()=>rej(q.error);
    });
    db.close();
    return v;
  }catch(e){ return null; }
}
let idbTimer = null, lsTimer = null, lsFailed = false;
function save(){
  S.ts = Date.now(); /* boot compares the two copies by this stamp and keeps the newer */
  const json = JSON.stringify(S);
  clearTimeout(lsTimer); lsTimer = null; /* a pending debounced write is covered by this one */
  try{
    if(lsFailed){ /* storage was full: drop the parked copy first - it is the one luxury we can afford to lose */
      try{ localStorage.removeItem(LS_KEY+'.bad'); }catch(e){}
    }
    localStorage.setItem(LS_KEY, json);
    lsFailed = false;
  }catch(e){
    /* quota exceeded - localStorage keeps its stale copy, so flush the fresh
       state to the IndexedDB mirror NOW; boot will prefer the newer copy.
       One toast per session, not one per keystroke. */
    if(!lsFailed) toast(t('saveError'));
    lsFailed = true;
    idbSet(json);
  }
  clearTimeout(idbTimer);
  idbTimer = setTimeout(()=>{ idbTimer = null; idbSet(json); }, 800);
}
/* backgrounding flushes BOTH pending writes - the phone may never come back,
   and save() re-arms the IndexedDB timer, so the mirror is written here too */
function flushSaves(){
  if(typeof flushCloudSync==='function') flushCloudSync(); /* pending cloud push too */
  if(lsTimer) save();
  clearTimeout(idbTimer); idbTimer = null;
  idbSet(JSON.stringify(S));
}
/* debounced save for per-keystroke paths (weight/reps/note typing): S is already
   mutated, only the O(full history) serialize+write waits until typing settles.
   Backgrounding the app flushes immediately, so nothing is lost on switch-away. */
function saveSoon(){
  clearTimeout(lsTimer);
  lsTimer = setTimeout(()=>{ lsTimer = null; save(); }, 400);
}
window.addEventListener('pagehide', flushSaves);
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='hidden') flushSaves(); });
/* view state (not persisted) */
const V = { screen:'home', editTpl:null, viewFolder:null, exDetail:null, expanded:null,
            pickerCb:null, pickerQ:'', pickerG:'all', exQ:'', exG:'mine',
            exTplFilter:'', exFilterKeys:[], exMetric:'w', showArch:false,
            progArch:false, /* Programs screen: the Archive fold is open */
            progOrder:false, movedFolder:null, /* Programs reorder mode; the program just moved */
            histLimit:20, histQ:'', wkvol:0, /* weekly sets view: weeks back (0 = this week) */
            progTpl:null, progFrom:null, /* per-workout progress screen: which template, and where back goes */
            how:null, howFrom:'settings', howY:0, /* How it works: the open row, and where back goes */
            /* per-chart period state: p = 'w'|'m'|'y'|'c' (charts), days|'all'|'c' (muscle/bw);
               f/t = custom from-to as yyyy-mm-dd */
            cp:{ wk:{p:'w',f:'',t:''}, vol:{p:'w',f:'',t:''},
                 mus:{p:'7',f:'',t:''}, bw:{p:'90',f:'',t:''}, rh:{p:'14'} } };

/* exercise lookup: built-in DB + user's custom exercises */
function exInfo(k){
  return EX_DB.find(x=>x.id===k) || S.customEx.find(x=>x.id===k) || null;
}
function allExercises(){ return EX_DB.concat(S.customEx); }
/* the explicit per-slot label (level names like "Hollow Hold (tuck)") beats the
   database name; the database beats a bare key */
function exName(k, fallback){ const i = exInfo(k); return fallback || (i ? i.n : k); }
/* time-based exercise (plank etc.): "reps" column means seconds */
function isTimeEx(k){ const i = exInfo(k); return !!(i && i.m==='t'); }
/* bodyweight exercise (pull-up, dip...): weight column is ADDED load (empty = BW only) */
function isBwEx(k){ const i = exInfo(k); return !!(i && i.e==='bodyweight' && i.m!=='t'); }

/* ---- units: weights are stored canonically in kg, shown in the chosen unit ---- */
const LB_PER_KG = 2.2046226218;
function unitL(){ return S.unit==='lb' ? 'lb' : 'kg'; }
function kg2u(kg){ if(kg==null||isNaN(kg)) return kg; return S.unit==='lb' ? Math.round(kg*LB_PER_KG*100)/100 : kg; }
function u2kg(v){ if(v==null||isNaN(v)) return v; return S.unit==='lb' ? v/LB_PER_KG : v; }
/* format a kg value in display unit; withUnit appends the label */
function wu(kg, withUnit){ const n = fmtW(kg2u(kg)); return withUnit ? n+' '+unitL() : n; }
/* THE plate step - one small plate pair: 2.5 kg or 5 lb - in display units and in kg.
   Every suggestion that snaps to plates (deload, comeback, wave base, warmup ramp,
   the +/- stepper) reads it from here. */
function stepU(){ return S.unit==='lb' ? 5 : 2.5; }
function stepKg(){ return u2kg(stepU()); }
/* scale a load by a factor and snap to the plate step - never ABOVE the original:
   a light load that rounds to zero stays at its own value instead of jumping up
   to a full step (1.25 kg "eased to 85%" must not become 2.5 kg) */
function scaleLoad(kg, f){
  if(!(kg>0) || f>=1) return kg;
  const step = stepKg();
  const snapped = Math.round(kg*f/step)*step;
  return snapped > 0 ? Math.min(kg, snapped) : Math.round(kg*f*100)/100;
}

function fmtSet(s, k, mb){
  const tm = isTimeEx(k), bw = isBwEx(k);
  /* a missed max attempt: the weight that was tried, and no reps to show */
  if(s.fail && s.reps===0 && !tm){
    const wt = bw ? (s.weight ? (s.weight>0?'+':'') + wu(s.weight) : 'BW') : (mb>0 ? '+' : '') + wu(s.weight);
    return wt + ' ✕';
  }
  const p = s.warm ? 'W ' : s.drop ? 'D ' : s.fail ? 'F ' : '';
  if(tm) return p + (s.weight ? wu(s.weight)+'·' : '') + s.reps + 's';
  if(bw){
    const add = s.weight ? (s.weight>0?'+':'') + wu(s.weight) + ' ' : '';
    return p + add + '×' + s.reps;
  }
  /* machine with a starting weight: the log holds the added plates only - the
     "+" marks it, exactly like added load on dips/pull-ups (stats count totals) */
  if(mb>0) return p + '+' + wu(s.weight) + '×' + s.reps;
  return p + wu(s.weight) + '×' + s.reps;
}

