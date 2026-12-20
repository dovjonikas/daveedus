/* ============================================================
   Manual deload cycle: one intentionally light pass over every workout of
   the main program. dlW() scales suggested loads (pct >= 1 means "same
   weight, fewer sets" and passes loads through untouched); deload sessions
   are tagged dl:1 and excluded from records, PRs and ghosts.
   Plus the passive advisor (liftFatigue / hardWeeks / dlAdvice) that suggests
   a deload from performance signals without ever asking anything.
   ============================================================ */
'use strict';

/* ======================= DELOAD ======================= */
/* manual deload CYCLE: every workout of the MAIN program gets exactly one deload
   pass (reduced ghost loads, sets out of records/PRs, tagged dl:1). The deload ends
   automatically once each workout was done once - or manually anytime. A workout
   whose deload pass is already done counts as a normal session again.
   Options (research-backed, see v1.9.3 notes): load 50/60/70/90 % of previous
   working weights + optional half sets. Light exercises (<20 kg) are only trimmed
   to 80 % - surveyed athletes mostly keep isolation loads and cut volume instead. */
const DL_FACTOR = 0.6;      /* default load % */
const DL_LIGHT_KG = 20;     /* below this, cap the reduction at DL_LIGHT_FLOOR */
const DL_LIGHT_FLOOR = 0.8;
function dlActive(){
  const d = S.deloads[S.deloads.length-1];
  if(!d || d.e) return null;
  /* self-heal: if every still-existing workout has its pass (or the record lost
     its template list to corruption), the cycle is complete */
  if(!dlRemaining(d).length){ d.e = Date.now(); save(); return null; }
  return d;
}
/* workouts still waiting for their deload pass - deleted ones and ones in an
   archived program don't block: nobody is going to train them this week */
function dlRemaining(d){
  return d.tpls.filter(id=>{
    if(d.done.includes(id)) return false;
    const tp = S.templates.find(x=>x.id===id);
    const f = tp && tp.folderId ? S.folders.find(x=>x.id===tp.folderId) : null;
    return !!tp && !(f && f.arch);
  });
}
/* is THIS workout's deload pass still due? (drives ghost scaling + dl tagging) */
function dlForTpl(tplId){
  const d = dlActive();
  return !!(d && tplId && d.tpls.includes(tplId) && !d.done.includes(tplId));
}
function dlLastStart(){
  const d = S.deloads[S.deloads.length-1];
  return d ? d.s : 0;
}
/* MAIN program: the split deload (and future self-regulation features) anchors to.
   User-picked among the pinned home cards; falls back to the first shown card. */
/* the programs that can be MAIN: in use (not archived), not free-pick, and with
   at least one workout that has exercises - an empty program has nothing to plan
   or deload. The pinned ones, when any are pinned. */
function mainPool(){
  const own = activeFolders().filter(f=>!f.free && S.templates.some(tp=>tp.folderId===f.id && tp.ex.length));
  const pinned = own.filter(f=>f.pinned);
  return pinned.length ? pinned : own;
}
function mainFolderId(){
  const pool = mainPool();
  if(S.mainFolder && pool.some(f=>f.id===S.mainFolder)) return S.mainFolder;
  return pool.length ? pool[0].id : null;
}
/* fix the star on the program that is main right now, before the pool changes
   (a program restored, pinned or imported) - with no star ever set the role
   would otherwise jump to whichever program sits first */
function pinMain(){ const m = mainFolderId(); if(m) S.mainFolder = m; }
function setMainFolder(id){
  const f = S.folders.find(x=>x.id===id);
  if(!f) return;
  S.mainFolder = id;
  save(); render(); scheduleCloudSync();
  toast(t('mainSet',{n:f.name}));
}
/* the Deload button on Home waits until a deload can mean something: one full
   round of the main program since the last deload, or three weeks of training.
   A phone that has not trained has nothing to deload. */
function dlCanStart(){
  const fid = mainFolderId();
  if(!fid) return false;
  const counts = tplCounts();
  const tpls = S.templates.filter(tp=>tp.folderId===fid && tp.ex.length);
  if(tpls.length && tpls.every(tp=>counts[tp.id] > 0)) return true;
  return (hardWeeks() || 0) >= 3;
}
/* deload suggestion from a previous load (kg), rounded to the plate step;
   assisted (negative) loads are left alone - scaling them would make the set harder */
/* pct = the share the running deload pass pinned at its start (S.active.dlp) */
function dlW(kg, pct){
  if(kg<=0) return kg;
  const d = dlActive();
  let p = pct || (d && d.pct) || DL_FACTOR;
  if(p>=1) return kg; /* "same weight, fewer sets" deload - loads untouched, no rounding drift */
  if(kg < DL_LIGHT_KG) p = Math.max(p, DL_LIGHT_FLOOR); /* light/isolation: gentle trim only */
  return scaleLoad(kg, p);
}
/* deload options sheet: pick load % and set volume, with one-line explanations */
function startDeload(){
  if(dlActive()) return;
  const fid = mainFolderId();
  const f = S.folders.find(x=>x.id===fid);
  if(!f){ toast(t('dlNoMain')); return; } /* say why instead of doing nothing */
  V.dlm = { pct:DL_FACTOR, vol:1 };
  /* say out loud WHICH program gets the deload - with several programs the
     star on Home decides, and that must not be a surprise */
  const count = S.templates.filter(tp=>tp.folderId===fid && tp.ex.length).length;
  const multi = mainPool().length > 1; /* the same test that draws the star on Home */
  const scope = t('dlmScope',{c:count, n:esc(f.name)}) /* a shared program's name lands in innerHTML */ + (multi ? ' ' + t('dlmScopeStar') : '');
  openModal(`<h3>${t('dlBtn')} · ${esc(f.name)}<button class="x" onclick="closeModal()">✕</button></h3>
    <div style="color:var(--accent-soft);font-size:13px;font-weight:600;line-height:1.45;margin:0 4px 10px">${scope}</div>
    <div style="color:var(--dim);font-size:13px;line-height:1.45;margin:0 4px 14px">${t('dlmHow')}</div>
    <div id="dlm-body"></div>
    <button class="btn primary" style="margin-top:14px" onclick="confirmDeload()">${t('dlmStart')}</button>`);
  renderDlm();
}
function renderDlm(){
  const el = $('#dlm-body');
  if(!el) return;
  const o = V.dlm;
  /* 100 % = "same weight, half the sets" - picking it flips volume to half automatically */
  const pctChip = p => `<button class="chip ${o.pct===p?'on':''}" onclick="V.dlm.pct=${p};${p===1?' V.dlm.vol=0.5;':''} renderDlm()">${Math.round(p*100)} %</button>`;
  el.innerHTML = `
    <h2 class="sec" style="margin-top:0">${t('dlmW')}</h2>
    <div class="chips" style="padding-bottom:4px">${[0.5,0.6,0.7,0.8,0.9,1].map(pctChip).join('')}</div>
    <div style="color:var(--dim);font-size:12px;line-height:1.45;margin:0 4px 6px">${t('dlmWHint')}</div>
    <h2 class="sec">${t('dlmSets')}</h2>
    <div class="chips" style="padding-bottom:4px">
      <button class="chip ${o.vol===1?'on':''}" onclick="V.dlm.vol=1; renderDlm()">${t('dlmSetsAll')}</button>
      <button class="chip ${o.vol===0.5?'on':''}" onclick="V.dlm.vol=0.5; renderDlm()">${t('dlmSetsHalf')}</button>
    </div>
    <div style="color:var(--dim);font-size:12px;line-height:1.45;margin:0 4px 6px">${t('dlmSetsHint')}</div>
    <h2 class="sec">${t('dlmRemind')}</h2>
    <div class="chips" style="padding-bottom:4px">
      <button class="chip ${!S.dlEvery?'on':''}" onclick="S.dlEvery=0; save(); renderDlm()">—</button>
      ${[6,7,8].map(w=>`<button class="chip ${S.dlEvery===w?'on':''}" onclick="S.dlEvery=${w}; save(); renderDlm()">${w} ${t('wkS')}</button>`).join('')}
    </div>
    <div style="color:var(--dim);font-size:12px;line-height:1.45;margin:0 4px 6px">${t('dlmRemindHint')}</div>
    <div style="color:var(--ghost);font-size:12px;line-height:1.45;margin:12px 4px 0">${t('dlmLight',{n:S.unit==='lb'?'45 lb':'20 kg'})}</div>`;
}
function confirmDeload(){
  if(dlActive()){ closeModal(); return; }
  const fid = mainFolderId();
  /* an empty workout can never be logged, so it could never get its pass */
  const tpls = S.templates.filter(tp=>tp.folderId===fid && tp.ex.length).map(tp=>tp.id);
  if(!tpls.length){ closeModal(); return; }
  const o = V.dlm || { pct:DL_FACTOR, vol:1 };
  S.deloads.push({ s:Date.now(), e:0, tpls, done:[], pct:o.pct, vol:o.vol });
  closeModal(); save(); render(); scheduleCloudSync();
  toast(t('dlOn'));
}
function endDeload(){
  const d = dlActive();
  if(!d) return;
  ask(t('dlEndConfirm'), t('dlEndOk'), ()=>{
    const cur = dlActive();
    if(!cur) return;
    cur.e = Date.now();
    save(); render(); scheduleCloudSync();
  });
}
/* ===== passive deload advisor: purely computed, never asks anything =====
   Research-tuned thresholds:
   - coaches/athletes deload every 4-6 weeks, 8 is the practical ceiling
     (Bell 2023/2025, Rogerson 2024 survey of 246 trained lifters);
   - single-session e1RM noise is ~2.5-4% in trained lifters (Grgic 2020),
     so FLAT = last 3 sessions gained nothing beyond the 2.5% band vs the
     3 sessions before, DOWN = last 2 sessions both >=5% under the 4-week peak;
   - deloading when not needed carries a small strength cost (Coleman 2024),
     so performance triggers lead and the calendar is only a backstop.
   The performance check reads each lift inside the program it is trained in
   now (blockSeries): a new program's first sessions are not a verdict on the
   last one. The calendar counts every week of training, whatever the program -
   fatigue does not reset when the plan changes. */
function liftFatigue(k){ /* 'down' | 'flat' | null, on the current-form window of the program trained now */
  const pts = blockSeries(k);
  if(pts.length >= 3){
    const cut = Date.now() - 28*864e5;
    const p4 = Math.max(0, ...pts.filter(p=>p.ts>=cut).map(p=>p.v));
    const last2 = pts.slice(-2);
    if(p4 > 0 && last2.length===2 && last2.every(p=>p.v <= p4*0.95)) return 'down';
  }
  if(pts.length >= 6){
    const last3 = Math.max(...pts.slice(-3).map(p=>p.v));
    const prev3 = Math.max(...pts.slice(-6,-3).map(p=>p.v));
    if(prev3 > 0 && last3 <= prev3*1.025) return 'flat';
  }
  return null;
}
/* weeks of continuous training since the last deload - or, for a lifter who
   never deloaded, since the last real break (a gap of 3+ weeks resets the
   count: a layoff IS a deload as far as fatigue goes). Null when the last
   session is itself older than 3 weeks - nobody needs a rest from resting. */
function hardWeeks(){
  const D = 864e5, now = Date.now();
  const since = dlLastStart();
  let last = null, start = null;
  for(const h of S.history){ /* newest first */
    if(h.arch || h.dl) continue;
    const ts = new Date(h.date).getTime();
    if(ts < since) break;
    if(last===null){ if(now - ts > 21*D) return null; last = ts; }
    else if(start - ts > 21*D) break; /* the streak began after this gap */
    start = ts;
  }
  if(start===null) return null;
  return (now - Math.max(start, since))/(7*D);
}
function dlAdvice(){
  if(dlActive()) return null;
  if(S.dlEvery > 0) return null; /* the calendar reminder already owns this job */
  if(Date.now() < (S.dlaSnooze||0)) return null;
  const wks = hardWeeks();
  if(wks===null || wks < 3) return null; /* quiet period right after a deload / break */
  const st = S.trackedLifts.map(liftFatigue);
  const tired = st.filter(Boolean).length, down = st.filter(x=>x==='down').length;
  const w = Math.floor(wks);
  if(down >= 2)              return { why:t('dlaDown'), w };
  if(wks >= 8)               return { why:t('dlaTime'), w };
  if(wks >= 6 && tired >= 1) return { why:t('dlaFlat'), w };
  if(wks >= 4 && tired >= 2) return { why:t('dlaFlat'), w };
  return null;
}

/* workouts done per template since the last deload started (deload sets excluded) -
   the "how many rounds before the next deload" counters on the home split cards */
function tplCounts(){
  const from = dlLastStart();
  const counts = {};
  for(const h of S.history){
    if(h.arch || h.dl || !h.tplId) continue;
    if(new Date(h.date).getTime() < from) continue;
    counts[h.tplId] = (counts[h.tplId]||0) + 1;
  }
  return counts;
}

