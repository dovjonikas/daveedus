/* ============================================================
   Exercise picker modal, the Exercises browser tab, the custom-exercise
   form and the per-exercise detail screen (records, rep-max table, charts,
   session log). Time-based exercises (m:"t") show seconds everywhere.
   ============================================================ */
'use strict';

/* ======================= EXERCISE PICKER (modal) ======================= */
function openModal(html){
  $('#modalsheet').innerHTML = html;
  $('#modal').classList.add('show');
}
function closeModal(){
  $('#modal').classList.remove('show');
  V.pickerCb = null;
  V.ask = null; /* a question dismissed by the backdrop is answered "no" */
  V.obCode = 0; /* the tour's code card is closed: a code from now on is an ordinary one */
}
function openPicker(cb){
  V.pickerCb = cb; V.pickerQ='';
  V.pickerG = doneExerciseList().length ? 'mine' : 'all';
  openModal(`<h3>${t('tabExercises')}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="searchbox">${TAB_ICONS.exercises}
      <input id="pk-q" type="text" placeholder="${t('exSearch')}" oninput="V.pickerQ=this.value; renderPickerList()">
    </div>
    <div class="chips" id="pk-chips"></div>
    <div id="pk-list"></div>`);
  renderPickerChips();
  renderPickerList();
}
function renderPickerChips(){
  const el = $('#pk-chips');
  if(!el) return;
  el.innerHTML = ['mine','all'].concat(EX_GROUPS).map(g=>
    `<button class="chip ${V.pickerG===g?'on':''}" onclick="V.pickerG='${g}'; renderPickerChips(); renderPickerList()">${chipLabel(g)}</button>`).join('');
}
/* exercise search: every word typed must be in the name, in any order -
   "curl wrist" finds Dumbbell Wrist Curl too. Gym shorthand counts as the
   words it stands for ("db wrist", "rdl", "ohp", "pullup"), and a dash is a
   space, so "push up" finds Push-Up. */
const EX_ALIAS = { db:'dumbbell', bb:'barbell', kb:'kettlebell', ohp:'overhead press',
  rdl:'romanian deadlift', sldl:'stiff leg deadlift', bss:'bulgarian split squat',
  ghr:'glute ham raise', hspu:'handstand push up', pullup:'pull up', pushup:'push up',
  chinup:'chin up', situp:'sit up' };
function exMatches(name, q){
  const words = String(q||'').trim().toLowerCase().replace(/-/g,' ').split(/\s+/).filter(Boolean);
  if(!words.length) return true;
  const n = String(name||'').toLowerCase().replace(/-/g,' ');
  return words.every(w=>n.includes(w) || (!!EX_ALIAS[w] && EX_ALIAS[w].split(' ').every(a=>n.includes(a))));
}
function filterExercises(q, g){
  return allExercises().filter(x=>(g==='all' || x.g===g) && exMatches(x.n, q))
    .sort((a,b)=>a.n.localeCompare(b.n));
}
function renderPickerList(){
  const el = $('#pk-list');
  if(!el) return;
  let list;
  if(V.pickerG==='mine'){
    list = doneExerciseList().filter(x=>exMatches(x.n, V.pickerQ));
  }else{
    list = filterExercises(V.pickerQ, V.pickerG);
  }
  el.innerHTML = (list.length ? '' : `<div class="empty">${t(V.pickerG==='mine' && !(V.pickerQ||'').trim() ? 'exMineEmpty' : 'exNoMatch')}</div>`) + list.map(x=>
    `<button class="exitem" onclick="pickEx('${x.id}')">
      <div class="xi"><div class="xn">${esc(x.n)}</div>
      <div class="xg">${t('g_'+x.g)} · ${t('e_'+x.e)}${isTimeEx(x.id)?` · <span class="xt">${t('modeTime')}</span>`:''}</div></div></button>`).join('')
    + `<button class="btn ghostbtn" style="margin-top:4px" onclick="openCustomExForm()">${t('exCreate')}</button>`;
}
function pickEx(id){
  const info = exInfo(id);
  if(info && V.pickerCb) V.pickerCb(info);
}
function openCustomExForm(){
  const groups = EX_GROUPS.map(g=>`<option value="${g}">${t('g_'+g)}</option>`).join('');
  openModal(`<h3>${t('exCreateTitle')}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="card">
      <div style="color:var(--dim);font-size:13px;margin-bottom:6px">${t('exCreateName')}</div>
      <input class="nameinput" id="cx-name" type="text">
      <div style="color:var(--dim);font-size:13px;margin:12px 0 6px">${t('exCreateGroup')}</div>
      <select class="nameinput" id="cx-group" style="width:100%">${groups}</select>
      <div style="color:var(--dim);font-size:13px;margin:12px 0 6px">${t('exCreateMode')}</div>
      <div class="segmented" id="cx-mode">
        <button type="button" class="seg on" data-v="r" onclick="pickSeg(this)">${t('modeReps')}</button>
        <button type="button" class="seg" data-v="t" onclick="pickSeg(this)">${t('modeTime')}</button>
      </div>
    </div>
    <button class="btn primary" onclick="saveCustomEx()">${t('exCreateSave')}</button>`);
  /* the search that found nothing is the name to create */
  const q = ((V.pickerCb ? V.pickerQ : V.exQ)||'').trim();
  setTimeout(()=>{ const i=$('#cx-name'); if(i){ if(q && !i.value) i.value = q; i.focus(); } }, 50);
}
function pickSeg(btn){
  const seg = btn.parentElement;
  seg.querySelectorAll('.seg').forEach(b=>b.classList.toggle('on', b===btn));
}
function saveCustomEx(){
  const name = ($('#cx-name').value||'').trim();
  const g = $('#cx-group').value;
  if(!name){ toast(t('exNameReq')); return; }
  const info = { id:'custom-'+uid(), n:name, g, e:'other' };
  const modeSel = $('#cx-mode .seg.on');
  if(modeSel && modeSel.dataset.v==='t') info.m = 't';
  S.customEx.push(info);
  save(); scheduleCloudSync();
  if(V.pickerCb){ V.pickerCb(info); }
  else { closeModal(); render(); }
}

/* ======================= EXERCISES tab ======================= */
/* exercises the user has actually done, most recent first */
function doneExerciseList(){
  const seen = new Map();
  for(const h of S.history){
    if(h.arch) continue;
    for(const e of h.exercises){
      const info = exInfo(e.k) ||
        allExercises().find(x=>x.n.toLowerCase()===(e.name||'').trim().toLowerCase());
      if(info && !seen.has(info.id)) seen.set(info.id, info);
    }
  }
  return [...seen.values()];
}
function chipLabel(g){ return g==='mine' ? t('exMine') : t('g_'+g); }
/* an exercise screen's workout filter: 'id:x' = the sessions that belong to
   workout x (see ownerMap - a rename or a namesake in another program changes
   nothing), 'name:x' = sessions of a workout that no longer exists, by the
   name they were saved under. own = ownerMap(), built once per screen. */
function inWoFilter(h, f, own){
  if(!f) return true;
  if(f.startsWith('id:')) return own(h)===f.slice(3);
  if(f.startsWith('name:')) return !own(h) && (h.name||'').trim().toLowerCase()===f.slice(5);
  return false;
}
/* the workout chips on an exercise screen, newest first. Two workouts with
   one name (Upper A in the old program and in the new) are told apart by
   their program. */
function exFilterOptions(k, name){
  const nm = (name||'').trim().toLowerCase();
  const own = ownerMap();
  const opts = [], seen = new Set();
  for(const w of S.history){
    if(w.arch || !w.exercises.some(e=>e.k===k || (e.name && e.name.trim().toLowerCase()===nm))) continue;
    const id = own(w);
    const key = id ? 'id:'+id : 'name:'+(w.name||'').trim().toLowerCase();
    if(seen.has(key)) continue;
    seen.add(key);
    const tp = id ? S.templates.find(x=>x.id===id) : null;
    opts.push({ key, label: tp ? tp.name : (w.name||''), fid: tp ? tp.folderId : null });
  }
  const count = {};
  for(const o of opts){ const l = o.label.trim().toLowerCase(); count[l] = (count[l]||0) + 1; }
  return opts.map(o=>{
    const f = count[o.label.trim().toLowerCase()] > 1 && o.fid ? S.folders.find(x=>x.id===o.fid) : null;
    return { key:o.key, label: f ? o.label + ' · ' + f.name : o.label };
  });
}
/* the lift's numbers, optionally inside one workout (filter, see inWoFilter).
   Sessions and "last done" count every time the lift was done, deload weeks
   and max tests included; records only count what isRecordEntry allows.
   A bodyweight lift's best is the most weight it ever ADDED (bestAddMax,
   ties go to the heavier total): weighing more is not lifting more. Its
   total-load numbers (1RM, best set) skip entries logged with no body weight
   on file, when there is one elsewhere (bwNeeded). */
function exStats(k, name, filter){
  const nm = (name||'').trim().toLowerCase();
  const bwKind = isBwEx(k);
  const needBw = bwNeeded(k, nm);
  const own = filter ? ownerMap() : null;
  let best = 0, bestBw = null, bestAdd = null, bestAddMax = null, bestHasBw = false,
      bestTime = 0, e1rm = 0, bestVol = 0, bestSet = null, sessions = 0, lastDate = null;
  for(const h of S.history){
    if(h.arch || (filter && !inWoFilter(h, filter, own))) continue;
    let done = false;
    for(const e of h.exercises){
      if(!(e.k===k || (nm && e.name && e.name.trim().toLowerCase()===nm))) continue;
      if(e.sets.some(s=>!s.warm)) done = true;
      if(!isRecordEntry(h, e)) continue; /* deload passes out, a max test on one in */
      /* a missed max attempt (0 reps) stays in the log and never becomes a record */
      const work = e.sets.filter(s=>!s.warm && !s.drop && s.reps>0);
      if(!work.length) continue;
      const add = (bwKind ? (e.bw||0) : 0) + (e.mb||0); /* records use TOTAL load */
      const mul = e.x2 ? 2 : 1;          /* dumbbell pairs: stored per hand, counted total */
      const hasBw = e.bw!=null;
      const noTot = bwKind && needBw && !hasBw;
      for(const s of work){
        const ew = s.weight*mul + add;
        bestTime = Math.max(bestTime, s.reps);
        if(bwKind){
          const ad = s.weight*mul + (e.mb||0);
          if(bestAddMax===null || ad>bestAddMax || (ad===bestAddMax && (hasBw>bestHasBw || (hasBw===bestHasBw && ew>best)))){
            bestAddMax = ad; bestHasBw = hasBw; best = ew;
            bestBw = hasBw ? e.bw : null; bestAdd = hasBw ? s.weight : null;
          }
        }else if(ew > best) best = ew;
        if(noTot) continue;
        const est = e1rmOf(ew, s.reps);
        if(est > e1rm) e1rm = est;
        const v = ew * s.reps;
        if(v > bestVol){ bestVol = v; bestSet = { weight:ew, reps:s.reps, bw:(bwKind && hasBw)?e.bw:null, add:s.weight }; }
      }
    }
    if(done){ sessions++; if(!lastDate) lastDate = h.date; }
  }
  return { best, bestBw, bestAdd, bestAddMax, bestTime, e1rm, bestSet, sessions, lastDate };
}
/* rep records: the heaviest TOTAL load (x2 doubled, body weight added) lifted
   for r reps OR MORE - 82.5 x 10 also covers 8 reps, so an 80 x 8 under it is
   no record and is left out: the table never contradicts itself. Bodyweight
   lifts rank by the load added (a carries it). Warm-ups and drop sets out,
   deloads and archived workouts skipped. */
function repMaxRows(k, nm, filter){
  const bwKind = isBwEx(k);
  const own = filter ? ownerMap() : null;
  const best = {};
  for(const h of S.history){
    if(h.arch || (filter && !inWoFilter(h, filter, own))) continue;
    for(const e of h.exercises){
      if(!isRecordEntry(h, e)) continue;
      if(!(e.k===k || (e.name && e.name.trim().toLowerCase()===nm))) continue;
      const add = (isBwEx(e.k) ? (e.bw||0) : 0) + (e.mb||0);
      const mul = e.x2 ? 2 : 1;
      for(const s of e.sets){
        if(s.warm || s.drop || !(s.reps>0)) continue;
        const w = s.weight*mul + add;
        const c = bwKind ? s.weight*mul + (e.mb||0) : w;
        const b = best[s.reps];
        if(!b || c>b.c || (c===b.c && w>b.w)) best[s.reps] = { c, w, d:h.date };
      }
    }
  }
  const rows = [];
  let roof = -Infinity;
  for(const r of Object.keys(best).map(Number).sort((a,b)=>b-a)){
    const b = best[r];
    if(b.c > roof){ rows.push(bwKind ? { r, w:b.w, a:b.c, d:b.d } : { r, w:b.w, d:b.d }); roof = b.c; }
  }
  return rows.reverse();
}
/* added load the way a bodyweight lift is logged: "+20 kg", "−10 kg", "BW" */
function addLoadTxt(a){
  return a ? (a>0?'+':'−') + wu(Math.abs(a),true) : 'BW';
}
/* "80 + 28" / "80 − 20" breakdown (kg stored -> display unit) for bodyweight records */
/* the max attempts card on an exercise screen: one row per test - date and the
   clock time of its first attempt, every attempt made or missed, the best made
   single marked - under the best tested single ever. The button starts a test:
   inside the running workout, or as a session of its own. */
function maxTestsHtml(k){
  const tests = maxTests(k);
  const btn = `<button class="btn ghostbtn" onclick="openMaxTest('${esc(k)}')">${ACT_ICONS.star} ${t('maxBtn')}</button>`;
  if(!tests.length) return btn;
  const top = Math.max(0, ...tests.map(x=>x.best));
  return `<div class="card" style="padding:10px 16px 6px">
    <div class="maxhd"><span>${t('maxTitle')}</span>${top?`<span class="maxtop">${t('maxTested')} <b>${wu(top,true)}</b></span>`:''}</div>` +
    tests.map(x=>`<div class="maxrow">
      <span class="md">${fmtDate(x.date)} <span class="tmm">${fmtClock(new Date(x.at).toISOString())}</span>${x.dl?` <span class="dlchip">${t('dlBadge')}</span>`:''}</span>
      <span class="ma">${x.attempts.map(a=>
        `<span class="matt${a.made?'':' miss'}${a.made && a.w===x.best?' best':''}">${fmtW(kg2u(a.w))}${a.made?'':' ✕'}</span>`).join('')}</span>
    </div>`).join('') + `</div>` + btn;
}
/* the best shown in the exercise list, the way the lift is logged: added load on
   bodyweight lifts ("+50 kg", "BW" with nothing added) - the records underneath
   still count the body weight in - seconds on holds, total load otherwise */
function exBestTxt(k, st){
  if(!st.sessions) return '';
  if(isTimeEx(k)) return st.bestTime ? st.bestTime+' s' : '';
  if(isBwEx(k)) return addLoadTxt(st.bestAddMax||0); /* the most weight ever added */
  return st.best ? wu(st.best,true) : '';
}
function bwSplit(bw, add){
  return wu(bw) + (add>=0 ? ' + ' + wu(add) : ' − ' + wu(Math.abs(add)));
}
function htmlExercises(){
  let h = `<div style="height:8px"></div>
    <div class="searchbox">${TAB_ICONS.exercises}
      <input id="ex-q" type="text" value="${esc(V.exQ)}" placeholder="${t('exSearch')}"
        oninput="V.exQ=this.value; renderExList()">
    </div>
    <div class="chips">` + ['mine','all'].concat(EX_GROUPS).map(g=>
      `<button class="chip ${V.exG===g?'on':''}" onclick="V.exG='${g}'; render()">${chipLabel(g)}</button>`).join('')
    + `</div><div id="ex-list"></div>`;
  return h;
}
function renderExList(){
  const el = $('#ex-list');
  if(!el) return;
  let list;
  if(V.exG==='mine'){
    list = doneExerciseList().filter(x=>exMatches(x.n, V.exQ));
    if(!list.length && !(V.exQ||'').trim()){
      el.innerHTML = `<div class="empty">${t('exMineEmpty')}</div>`;
      return;
    }
  }else{
    list = filterExercises(V.exQ, V.exG);
  }
  /* a search that finds nothing says so - and still offers to create it */
  el.innerHTML = (list.length ? '' : `<div class="empty">${t('exNoMatch')}</div>`) + list.map(x=>{
    const st = exStats(x.id, x.n);
    return `<button class="exitem" onclick="openExDetailByKey('${x.id}')">
      <div class="xi"><div class="xn">${esc(x.n)}</div>
      <div class="xg">${t('g_'+x.g)} · ${t('e_'+x.e)}${isTimeEx(x.id)?` · <span class="xt">${t('modeTime')}</span>`:''}</div></div>
      ${(b=>b?`<div class="best">${b}</div>`:'')(exBestTxt(x.id, st))}</button>`;
  }).join('') + `<button class="btn ghostbtn" style="margin-top:4px" onclick="openCustomExForm()">${t('exCreate')}</button>`;
}
function openExDetailByKey(k){
  V.exDetail = k;
  V.exTplFilter = '';
  V.exMetric = 'w';
  const i = exInfo(k);
  V.exDetailName = i ? i.n : k;
  /* back returns to wherever the detail was opened from (workout / history / browser) */
  V.exDetailFrom = (V.screen==='workout' && S.active) ? 'workout'
                 : V.screen==='history' ? 'history' : 'exercises';
  closeModal();
  go('exdetail');
}
function htmlExDetail(){
  const k = V.exDetail;
  const info = exInfo(k);
  const name = info ? info.n : (V.exDetailName||k);
  const nm = name.trim().toLowerCase();
  const matches = e => e.k===k || (e.name && e.name.trim().toLowerCase()===nm);
  const filter = V.exTplFilter || null;
  const own = ownerMap();
  const st = exStats(k, name, filter);
  let h = `<div style="height:8px"></div>`;
  if(info) h += `<div style="color:var(--dim);font-size:14px;margin:0 4px 12px">${t('g_'+info.g)} · ${t('e_'+info.e)}${isTimeEx(k)?` · <span class="xt">${t('modeTime')}</span>`:''}</div>`;
  /* filter chips: analyse this exercise per workout (e.g. Upper A vs Upper B) */
  const opts = exFilterOptions(k, name);
  V.exFilterKeys = opts.map(o=>o.key);
  if(opts.length>1){
    h += `<div class="chips">
      <button class="chip ${!filter?'on':''}" onclick="V.exTplFilter=''; render()">${t('g_all')}</button>` +
      opts.map((o,i)=>
        `<button class="chip ${filter===o.key?'on':''}" onclick="V.exTplFilter=V.exFilterKeys[${i}]; render()">${esc(o.label)}</button>`).join('') +
      `</div>`;
  }
  const tm = isTimeEx(k);
  /* bodyweight moves: the record is total load - show the "bw + added" split under it */
  const bestSplit = (!tm && st.best && st.bestBw!=null) ? ` (${bwSplit(st.bestBw, st.bestAdd)})` : '';
  h += `<div class="statrow">
    <div class="stat"><div class="v">${tm ? (st.bestTime?st.bestTime+' s':'—') : (st.best?wu(st.best,true):'—')}</div><div class="l">${tm?t('recTime'):t('exBest')}${bestSplit}</div></div>
    <div class="stat"><div class="v">${st.sessions}</div><div class="l">${t('exSessions')}</div></div>
    <div class="stat"><div class="v" style="font-size:16px;padding-top:6px">${st.lastDate?daysAgoStr(st.lastDate):'—'}</div><div class="l">${t('exLastDone')}</div></div>
  </div>`;
  if(!st.sessions) return h + `<div class="empty">${t('exNoHistory')}</div>` + (tm ? '' : maxTestsHtml(k));
  if(!tm && st.bestSet){
    h += `<div class="card">
      <div style="font-size:12px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:var(--dim);margin-bottom:8px">${t('recTitle')}</div>
      <div style="display:flex;gap:8px;padding:4px 0;align-items:baseline;font-size:14px">
        <span style="color:var(--dim);flex:1">${t('rec1RM')}</span>
        <span style="font-weight:800;font-size:16px">${wu(Math.round(st.e1rm*10)/10,true)}</span></div>
      <div style="display:flex;gap:8px;padding:4px 0;align-items:baseline;font-size:14px">
        <span style="color:var(--dim);flex:1">${t('recBestSet')}${st.bestSet.bw!=null?` <span style="font-weight:500">(${bwSplit(st.bestSet.bw, st.bestSet.add)})</span>`:''}</span>
        <span style="font-weight:800;font-size:16px">${wu(st.bestSet.weight,true)} × ${st.bestSet.reps}</span></div>
    </div>`;
  }
  /* rep-max map: the best total load ever lifted at each rep count */
  if(!tm){
    const rm = repMaxRows(k, nm, filter);
    if(rm.length){
      h += `<div class="card" style="padding:10px 16px 6px">
        <div style="font-size:12px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:var(--dim);margin-bottom:4px">${t('repRecTitle')}</div>` +
        rm.map(x=>`<div class="rmrow">
          <span class="rr">${x.r} ×</span>
          <span class="rw">${x.a!=null ? addLoadTxt(x.a) : wu(x.w,true)}</span>
          <span class="rd">${fmtDate(x.d)}</span>
        </div>`).join('') + `</div>`;
    }
  }
  if(!tm) h += maxTestsHtml(k);
  if(!tm){
    h += `<div class="chips" style="padding-bottom:6px">` +
      [['w',t('metricW')],['vol',t('metricVol')],['1rm',t('metric1RM')]].map(([m,lb])=>
        `<button class="chip ${(V.exMetric||'w')===m?'on':''}" onclick="V.exMetric='${m}'; render()">${lb}</button>`).join('') +
      `</div>`;
  }
  h += `<div id="chartbox" class="card">${chartSVG(k, name, filter, V.exMetric)}</div>`;
  /* session log */
  const rows = [];
  for(const w of S.history){
    if(w.arch || !inWoFilter(w, filter, own)) continue;
    for(const e of w.exercises){
      if(matches(e)){
        rows.push(`<div class="exl"><span class="n">${fmtDate(w.date)}${w.dl?` <span class="dlchip">${t('dlBadge')}</span>`:''}${e.max?` <span class="maxchip">${t('maxBadge')}</span>`:''} <span style="opacity:.6">· ${esc(w.name)}</span></span>
          <span class="s">${e.sets.map(s=>`<span class="tok${s.warm?' w':''}">${fmtSet(s, k, e.mb)}</span>`).join(' ')}</span></div>`);
      }
    }
  }
  h += `<div class="card"><div class="histdetail" style="border:none;margin:0;padding:0">${rows.join('')}</div></div>`;
  return h;
}
function chartSVG(k, name, filter, metric){
  const nm = (name||'').trim().toLowerCase();
  const tm = isTimeEx(k), bwKind = isBwEx(k);
  const totals = !tm && (metric==='vol' || metric==='1rm');
  const needBw = totals && bwNeeded(k, nm);
  const own = filter ? ownerMap() : null;
  const pts = [];
  for(let i=S.history.length-1; i>=0; i--){
    const w = S.history[i];
    if(w.arch || w.dl || (filter && !inWoFilter(w, filter, own))) continue;
    /* ONE point per session: a lift in two slots (top set + back-off) adds its
       volume up, and its top set and 1RM come from the better slot */
    let v = null, bw;
    for(const e of w.exercises){
      /* the chart is training: a max test has its own card above */
      if(e.max || !(e.k===k || (e.name && e.name.trim().toLowerCase()===nm))) continue;
      /* total-load metrics leave out bodyweight entries with no body weight on file */
      if(needBw && e.bw==null) continue;
      const work = e.sets.filter(s=>!s.warm && !s.drop && (metric!=='1rm' || tm || s.reps>0));
      if(!work.length) continue;
      const add = (bwKind ? (e.bw||0) : 0) + (e.mb||0); /* volume/1RM use TOTAL load */
      const mul = e.x2 ? 2 : 1;           /* dumbbell pairs count both hands */
      let x;
      if(tm) x = Math.max(...work.map(s=>s.reps));
      else if(metric==='vol') x = work.reduce((a,s)=>a+Math.max(0, s.weight*mul+add)*s.reps,0);
      else if(metric==='1rm') x = Math.max(...work.map(s=>e1rmOf(s.weight*mul+add, s.reps)));
      /* weight metric on bodyweight moves plots ADDED load only (comparable across
         body-weight changes); the body weight itself shows on point tap */
      else x = Math.max(...work.map(s=>bwKind ? s.weight : s.weight*mul+add));
      v = v==null ? x : (totals && metric==='vol') ? v + x : Math.max(v, x);
      if(bwKind && e.bw!=null) bw = e.bw;
    }
    if(v==null) continue;
    const r = tm ? v : metric==='vol' ? Math.round(kg2u(v)) : metric==='1rm' ? Math.round(kg2u(v)*10)/10 : Math.round(kg2u(v)*100)/100;
    pts.push({ d:w.date, w:r, bw });
  }
  const label = tm ? t('woSec')
    : metric==='vol' ? t('metricVol')+' ('+unitL()+')'
    : metric==='1rm' ? t('metric1RM')+' ('+unitL()+')'
    : bwKind ? t('woAddCol')+' ('+unitL()+')'
    : t('chartTop',{u:unitL()});
  /* the lift's e1RM goal draws as a dashed line on the ~1RM chart */
  const goal = (!tm && metric==='1rm') ? (S.goals||{})[k] : 0;
  return lineChartSVG(pts, label, tm?'s':unitL(), goal ? Math.round(kg2u(goal)*10)/10 : 0);
}
/* tap on a chart point -> exact value with date (+ body weight at the time, if known) */
function chartTap(i){
  const d = window.__chartData && window.__chartData[i];
  if(!d) return;
  toast(fmtDate(d.d)+' · '+fmtW(d.w)+' '+(window.__chartUnit||'')
        + (d.bw!=null ? ' · '+t('woBwCol')+' '+wu(d.bw,true) : ''));
}
/* generic line chart: pts = [{d:dateIso, w:number}] chronological;
   goal (optional, display unit) adds a dashed target line the scale makes room for */
function lineChartSVG(pts, label, unit, goal){
  if(!pts.length) return `<div class="empty">${t('chartNoData')}</div>`;
  const data = pts.slice(-24);
  window.__chartData = data; window.__chartUnit = unit||'';
  const W=360, H=210, padL=44, padR=14, padT=18, padB=30;
  let min = Math.min(...data.map(p=>p.w)), max = Math.max(...data.map(p=>p.w));
  if(goal){ max = Math.max(max, goal); min = Math.min(min, goal); } /* a goal below the data still shows */
  if(min===max){ min-=5; max+=5; }
  const span = max-min;
  min -= span*0.12; max += span*0.12;
  const X = i => data.length===1 ? (padL+(W-padL-padR)/2) : padL + i*(W-padL-padR)/(data.length-1);
  const Y = v => padT + (max-v)*(H-padT-padB)/(max-min);
  let grid='', labels='';
  /* axis numbers must fit the gutter: 12950.4 does not, 12950 does, and from
     100000 up the thousands go to "k" */
  const big = Math.max(Math.abs(min), Math.abs(max));
  const axisTxt = v => big >= 1e5 ? Math.round(v/1000)+'k' : big >= 1000 ? String(Math.round(v)) : String(Math.round(v*10)/10);
  for(let g2=0; g2<4; g2++){
    const v = min + (max-min)*g2/3;
    const y = Y(v);
    grid += `<line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="var(--line)" stroke-width="1"/>`;
    labels += `<text x="${padL-6}" y="${y+4}" fill="var(--dim)" font-size="11" text-anchor="end">${axisTxt(v)}</text>`;
  }
  const line = data.map((p,i)=>`${X(i)},${Y(p.w)}`).join(' ');
  /* value labels: the first and last hug the plot edges instead of centring on
     their dot, or they would sit on top of the y-axis numbers / clip outside */
  const lblAt = i => i===0 ? { x:X(i)+3, a:'start' }
                   : i===data.length-1 ? { x:X(i)-3, a:'end' } : { x:X(i), a:'middle' };
  const dots = data.map((p,i)=>
    `<circle cx="${X(i)}" cy="${Y(p.w)}" r="4" fill="var(--accent)"/>` +
    `<circle cx="${X(i)}" cy="${Y(p.w)}" r="13" fill="transparent" style="cursor:pointer" onclick="chartTap(${i})"/>`
  ).join('');
  /* value labels (up to 10 points), each only where it fits: a label is skipped
     when it would run into one already placed - same height, overlapping width.
     The newest point goes first (it is the session just done), then the rest
     left to right, so both ends always read and a crowded middle thins itself.
     Ten near-flat sessions once wrote 7300 and 7301 as one number, 73007301. */
  const placed = [];
  const labelAt = i => {
    const l = lblAt(i), txt = fmtW(data[i].w), w = txt.length*6.5; /* about 6.5 px per character at 11px bold */
    const x0 = l.a==='start' ? l.x : l.a==='end' ? l.x-w : l.x-w/2, x1 = x0+w, y = Y(data[i].w)-9;
    if(placed.some(q=>x0 < q.x1+3 && q.x0 < x1+3 && Math.abs(q.y-y) < 11)) return '';
    placed.push({ x0, x1, y });
    return `<text x="${l.x}" y="${y}" fill="var(--text)" font-size="11" font-weight="700" text-anchor="${l.a}">${txt}</text>`;
  };
  let vals = '';
  if(data.length<=10){
    const last = labelAt(data.length-1);
    for(let i=0; i<data.length-1; i++) vals += labelAt(i);
    vals += last;
  }
  const d0 = fmtDate(data[0].d), d1 = fmtDate(data[data.length-1].d);
  const goalLine = goal ? `<line x1="${padL}" y1="${Y(goal)}" x2="${W-padR}" y2="${Y(goal)}"
      stroke="var(--accent-soft)" stroke-width="1.5" stroke-dasharray="6 5" opacity=".75"/>
    <text x="${padL+2}" y="${Y(goal)-5}" fill="var(--accent-soft)" font-size="10" font-weight="700">${t('goalTitle').toUpperCase()} ${fmtW(goal)}</text>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    ${grid}${labels}${goalLine}
    <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
    ${dots}${vals}
    <text x="${padL}" y="${H-8}" fill="var(--dim)" font-size="11">${d0}</text>
    <text x="${W-padR}" y="${H-8}" fill="var(--dim)" font-size="11" text-anchor="end">${d1}</text>
    <text x="${W-padR}" y="${padT-5}" fill="var(--ghost)" font-size="10" text-anchor="end">${label||''}</text>
  </svg>`;
}

