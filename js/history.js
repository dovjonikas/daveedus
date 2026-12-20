/* ============================================================
   History tab: summary strip, searchable workout list with deload dividers,
   row expansion, edit/archive/delete, the resurrect-last-workout Continue,
   body-weight logging (with the quiet median/trend sheet) and the plate
   calculator sheet (opened from the workout exercise menu).
   ============================================================ */
'use strict';

/* ======================= HISTORY ======================= */
function htmlHistory(){
  let h = '<div style="height:8px"></div>';
  /* 1. rolling summary strip (slot reserved above for a future deload suggestion card) */
  h += histSummaryHtml();
  /* 2. rhythm strip - the self-regulated U/L/rest pattern at a glance */
  h += `<div class="card" style="margin-top:10px">${rhythmHtml()}</div>`;
  /* 3. tracked lifts */
  h += trackedHtml();
  /* 4. PR feed */
  h += prFeedHtml();
  /* 5. trend charts, each with its own compact period control */
  const wk = aggBuckets(bucketsFor(V.cp.wk)).wk;
  const vol = aggBuckets(bucketsFor(V.cp.vol)).vol;
  const pd3 = [['w',t('pdcW')],['m',t('pdcM')],['y',t('pdcY')]];
  h += `<div class="card" style="margin-top:24px">
      <div class="chead"><span class="ct">${t('statsWorkoutsPer')}</span>${pchipsHtml('wk',pd3,true)}</div>
      ${rangeBarHtml('wk')}${barChartSVG(wk)}
    </div>
    <div class="card">
      <div class="chead"><span class="ct">${t('statsVolumePer')} (${unitL()})</span>${pchipsHtml('vol',pd3,true)}</div>
      ${rangeBarHtml('vol')}${barChartSVG(vol)}
    </div>
    <div class="card">
      <div class="chead"><span class="ct">${t('statsMuscle')}</span>${pchipsHtml('mus',[['7','7 d.'],['30','30 d.']],true)}</div>
      ${rangeBarHtml('mus')}${muscleBalanceHtml()}
    </div>
    <div class="card">
      <div class="chead"><span class="ct">${t('wvTitle')}</span></div>
      ${weeklySetsHtml()}
    </div>`;
  /* 6. body weight - graph + recent entries; logging via the quick modal */
  const cbw = V.cp.bw;
  let ws = S.weights;
  if(cbw.p!=='all'){
    const cut = Date.now() - (+cbw.p)*864e5;
    ws = ws.filter(x=>new Date(x.date).getTime()>=cut);
  }
  /* chart caps at 24 points - downsample evenly so long ranges keep their shape */
  let bwPts = ws.slice().reverse().map(x=>({d:x.date,w:kg2u(x.kg)}));
  if(bwPts.length>24){
    const out = [];
    for(let i=0;i<24;i++) out.push(bwPts[Math.round(i*(bwPts.length-1)/23)]);
    bwPts = out;
  }
  h += `<div class="card">
      <div class="chead"><span class="ct">${t('bw')}</span>${pchipsHtml('bw',[['30','30 d.'],['90','90 d.'],['all',t('pdAll')]],false)}</div>
      ${bwPts.length?`<div>${lineChartSVG(bwPts, unitL(), unitL())}</div>`
        : `<div class="empty" style="padding:6px 0 12px">${t('chartNoData')}</div>`}
      <button class="btn ghostbtn" style="margin-top:10px" onclick="openBwModal()">${t('bwLogNew')}</button>
      ${S.weights.slice(0,5).map(x=>`<div style="display:flex;gap:8px;padding:6px 0;align-items:center;font-size:14px">
        <span style="color:var(--dim);flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${fmtDate(x.date)}</span>
        <span style="font-weight:700;white-space:nowrap">${wu(x.kg,true)}</span>
        <button class="dropbtn del" style="min-height:28px" onclick="delWeight('${x.id}')">✕</button></div>`).join('')}
    </div>
    <h2 class="sec">${t('tabHistory')}</h2>`;
  if(!S.history.length) return h + `<div class="empty">${t('histEmpty')}</div>`;
  h += `<div class="searchbox">${TAB_ICONS.exercises}
      <input id="hist-q" type="text" value="${esc(V.histQ||'')}" placeholder="${t('histSearch')}"
        oninput="V.histQ=this.value; renderHistList()">
    </div>
    <div id="histlist">${histListSection()}</div>`;
  return h;
}
/* the filterable part of the History list - re-rendered alone while typing */
function histMatches(w, q){
  return w.name.toLowerCase().includes(q) || w.exercises.some(e=>(e.name||'').toLowerCase().includes(q));
}
function histListSection(){
  const q = (V.histQ||'').trim().toLowerCase();
  const act = S.history.filter(w=>!w.arch && (!q || histMatches(w,q)));
  const arch = S.history.filter(w=>w.arch && (!q || histMatches(w,q)));
  const lim = V.histLimit||20;
  if(!act.length && !arch.length) return `<div class="empty">${t('histNoMatch')}</div>`;
  /* deload dividers only make sense on the full timeline - plain rows when filtered */
  let h = q ? act.slice(0,lim).map(histRowHtml).join('') : histListHtml(act, lim);
  if(act.length>lim){
    h += `<button class="btn ghostbtn" onclick="V.histLimit=(V.histLimit||20)+30; renderHistList()">${t('histMore')} (${act.length-lim})</button>`;
  }
  if(arch.length){
    h += archHeadHtml(V.showArch, arch.length, 'V.showArch=!V.showArch; renderHistList()');
    if(V.showArch){
      const al = V.archLimit||20;
      h += arch.slice(0,al).map(histRowHtml).join('');
      if(arch.length>al) h += `<button class="btn ghostbtn" onclick="V.archLimit=(V.archLimit||20)+30; renderHistList()">${t('histMore')} (${arch.length-al})</button>`;
    }
  }
  return h;
}
function renderHistList(){ const el = $('#histlist'); if(el) el.innerHTML = histListSection(); }
/* history list with deload dividers woven in: each divider marks a deload period
   and says how many workouts the training cycle below it had */
function histListHtml(act, lim){
  const dls = S.deloads.slice().sort((a,b)=>b.s-a.s); /* newest first */
  const counts = dls.map(d=>{
    const prevEnd = Math.max(0, ...S.deloads.filter(x=>x.s<d.s).map(x=>x.e||x.s));
    /* the cycle is the program the deload rested (d.tpls): only its workouts
       make up the rotations - an Abs day from a free program done once must
       not turn four rounds of Upper/Lower into "1 cycle". Old records without
       d.tpls fall back to the workout names. */
    const mine = new Set(Array.isArray(d.tpls) ? d.tpls : []);
    const by = new Map();
    let n = 0;
    for(const w of act){
      if(w.dl) continue;
      const ts = new Date(w.date).getTime();
      if(!(ts > prevEnd && ts < d.s)) continue;
      n++;
      if(mine.size && !mine.has(w.tplId)) continue;
      const key = mine.size ? w.tplId : w.name;
      const cur = by.get(key) || { nm:w.name, c:0 }; /* newest first: the name it goes by now */
      cur.c++; by.set(key, cur);
    }
    const per = [...by.values()].sort((a,b)=>b.c-a.c || a.nm.localeCompare(b.nm));
    const cycles = per.length ? Math.min(...per.map(x=>x.c)) : 0;
    return { n, per, cycles };
  });
  let di = 0, h = '';
  act.slice(0,lim).forEach(w=>{
    const ts = new Date(w.date).getTime();
    while(di < dls.length && ts <= (dls[di].e || Date.now())){
      h += dlDividerHtml(dls[di], counts[di]);
      di++;
    }
    h += histRowHtml(w);
  });
  return h;
}
function dlDividerHtml(d, c){
  const brk = c.per.map(x=>`${x.c}× ${esc(x.nm)}`).join(' · ');
  return `<div class="dldiv">
    <span class="l">${t('dlBadge')}</span>
    <span class="d">${fmtDate(new Date(d.s).toISOString())}${d.e?'':' · '+t('dlActiveShort')}</span>
    ${c.n?`<span class="r">${t('histDlAfter',{n:c.n})}</span>`:''}
  </div>${c.n?`<div class="dldiv2">${brk}${c.cycles?` · <span class="cy">${t('histDlCycles',{n:c.cycles})}</span>`:''}</div>`:''}`;
}
function histRowHtml(w){
  const nsets = w.exercises.reduce((a,e)=>a+e.sets.length,0);
  const vol = woVolume(w.exercises);
  const open = V.expanded===w.id;
  let detail = '';
  if(open){
    detail = `<div class="histdetail">` + w.exercises.map(e=>
      `<div class="exl"><span class="n">${esc(e.name)}${e.note?` <em style="opacity:.8">- ${esc(e.note)}</em>`:''}</span>
       <span class="s">${e.sets.map(s=>`<span class="tok${s.warm?' w':''}">${fmtSet(s, e.k, e.mb)}</span>`).join(' ')}</span></div>`).join('') +
      `<div style="display:flex;gap:8px;margin-top:10px;align-items:center;flex-wrap:wrap">
        <span style="color:var(--ghost);font-size:13px">${t('histVolume')}: ${Math.round(kg2u(vol))} ${unitL()}${w.dur?' · '+fmtTime(w.dur):''}</span>
        <div class="rowacts" style="margin-left:auto">
          ${w.arch?`<button class="iconbtn2" onclick="event.stopPropagation();toggleArch('${w.id}')" aria-label="${t('histUnarch')}">${ACT_ICONS.restore}</button>`:''}
          <button class="iconbtn2" onclick="event.stopPropagation();openHistEdit('${w.id}')" aria-label="edit">${ACT_ICONS.edit}</button>
          <button class="iconbtn2 danger" onclick="event.stopPropagation();delHist('${w.id}')" aria-label="delete">${ACT_ICONS.x}</button>
        </div>
      </div></div>`;
  }
  /* Continue is an undo for an accidental Finish, not a time machine: it stops
     being offered once the session is hours old (its clock keeps running) */
  const canCont = !S.active && S.lastActive && S.lastActive.id===w.id
    && (Date.now() - new Date(w.date).getTime()) < 6*3600*1000;
  return `<div class="card histrow" id="hw-${w.id}" style="${w.arch?'opacity:.65':''}" onclick="V.expanded=V.expanded==='${w.id}'?null:'${w.id}'; render()">
    <div class="hd">
      <span class="dt">${fmtDate(w.date)} <span class="tmm">${fmtClock(w.date)}</span></span>
      <span class="dn">${esc(w.name)}</span>
      ${w.dl?`<span class="dlchip">${t('dlBadge')}</span>`:''}
      ${w.exercises.some(e=>e.max)?`<span class="maxchip">${t('maxBadge')}</span>`:''}
      ${canCont?`<button class="contbtn" onclick="event.stopPropagation();continueWorkout()">${ACT_ICONS.play} ${t('histContinue')}</button>`:''}
      <span class="sm">${nsets} ${t('histSets')}${w.dur?' · '+fmtTime(w.dur):''}</span>
    </div>${detail}</div>`;
}
/* undo an accidental Finish: pull the entry back out of history and resume the
   session exactly where it was - the clock keeps running from the original start */
function continueWorkout(){
  if(S.active || !S.lastActive) return;
  const idx = S.history.findIndex(w=>w.id===S.lastActive.id);
  if(idx<0){ S.lastActive = null; save(); render(); return; }
  /* what Continue takes apart is kept on the resumed session: leaving it with
     ✕ (or starting another workout) puts the saved workout back exactly as it
     was - entry, wave week, deload pass and ladder rung - instead of losing it */
  const resumed = resumeSnapshot(S.history[idx]);
  S.history.splice(idx, 1);
  S.active = S.lastActive.act;
  S.active.rest = null; /* the old rest clock is long stale */
  S.active.resumed = resumed;
  /* un-finishing restores any wave exactly as it was before the finish
     advanced (or auto-ended) it - the snapshot was taken pre-advance */
  for(const snap of (S.lastActive.waved||[])){
    if(snap && snap.k && snap.prev) S.waves[snap.k] = snap.prev;
    else if(snap && snap.te && snap.prev){ const te = slotById(snap.tpl, snap.te); if(te) te.wave = snap.prev; }
  }
  /* deload bookkeeping rolls back too - resuming must bring the DELOAD pass
     (banner, scaled ghosts, dl tagging) back exactly as it was */
  const du = S.lastActive.dl;
  if(du){
    /* the record the finish touched; snapshots from before v2.14.1 carry no id */
    const d = (du.ds && S.deloads.find(x=>x.s===du.ds)) || S.deloads[S.deloads.length-1];
    if(d){
      /* reopen only while it is still the newest record - a cycle started since
         owns "active" now, and an older one flipped open would never close again */
      if(du.closed && d===S.deloads[S.deloads.length-1]) d.e = 0;
      if(du.tplId){ const i = d.done.indexOf(du.tplId); if(i>=0) d.done.splice(i,1); }
    }
  }
  /* level ladders roll back to their pre-finish rung and streak, so the
     resumed session is judged once when it is finished again */
  const tpl = S.templates.find(x=>x.id===S.active.tplId);
  if(tpl) for(const snap of (S.lastActive.lvls||[])){
    const te = snap && tpl.ex.find(e=>e.id===snap.teId);
    if(!te || !lvlsOf(te)) continue;
    te.lvl = snap.lvl; te.lvlN = snap.lvlN;
    te.k = snap.k; te.s = snap.s; te.r = snap.r;
    if(snap.n) te.n = snap.n; else delete te.n;
  }
  S.lastActive = null;
  save(); scheduleCloudSync();
  go('workout');
}
/* the finished state Continue is about to roll back: the entry, the resume
   snapshot (a deep copy - the live one becomes the session), and the post-finish
   waves, deload record and ladder rungs */
function resumeSnapshot(entry){
  const la = S.lastActive;
  const clone = v => JSON.parse(JSON.stringify(v));
  const post = { waves:{}, slotWaves:[], dl:null, lvls:[] };
  for(const snap of (la.waved||[])){
    if(snap && snap.k) post.waves[snap.k] = S.waves[snap.k] ? clone(S.waves[snap.k]) : null;
    else if(snap && snap.te){
      const te = slotById(snap.tpl, snap.te);
      post.slotWaves.push({ tpl:snap.tpl, te:snap.te, wave: te && te.wave ? clone(te.wave) : null });
    }
  }
  const du = la.dl;
  if(du){
    const d = (du.ds && S.deloads.find(x=>x.s===du.ds)) || S.deloads[S.deloads.length-1];
    if(d) post.dl = { ds:d.s, e:d.e, done:d.done.slice() };
  }
  const tpl = S.templates.find(x=>x.id===(la.act && la.act.tplId));
  if(tpl) for(const snap of (la.lvls||[])){
    const te = snap && tpl.ex.find(e=>e.id===snap.teId);
    if(te) post.lvls.push({ teId:te.id, lvl:te.lvl, lvlN:te.lvlN, k:te.k, s:te.s, r:te.r, n:te.n });
  }
  return { entry:clone(entry), snap:clone(la), post };
}
/* leaving a resumed session without finishing it: the saved workout goes back
   to History exactly as it was, with everything Continue rolled back re-applied */
function restoreResumed(){
  const r = S.active && S.active.resumed;
  if(!r || !r.entry) return;
  if(!S.history.some(h=>h.id===r.entry.id)) insertByDate(S.history, r.entry);
  const p = r.post || {};
  for(const k in (p.waves||{})){ if(p.waves[k]) S.waves[k] = p.waves[k]; else delete S.waves[k]; }
  for(const q of (p.slotWaves||[])){
    const te = slotById(q.tpl, q.te);
    if(te){ if(q.wave) te.wave = q.wave; else delete te.wave; }
  }
  if(p.dl){
    const d = S.deloads.find(x=>x.s===p.dl.ds);
    if(d){ d.e = p.dl.e; d.done = p.dl.done.slice(); }
  }
  const tpl = S.templates.find(x=>x.id===r.entry.tplId);
  if(tpl) for(const q of (p.lvls||[])){
    const te = tpl.ex.find(e=>e.id===q.teId);
    if(!te) continue;
    te.lvl = q.lvl; te.lvlN = q.lvlN; te.k = q.k; te.s = q.s; te.r = q.r;
    if(q.n) te.n = q.n; else delete te.n;
  }
  if(r.snap) S.lastActive = r.snap;
  scheduleCloudSync();
}
function toggleArch(id){
  const w = S.history.find(x=>x.id===id);
  if(!w) return;
  w.arch = !w.arch;
  save(); render(); scheduleCloudSync();
}
function delHist(id){
  const i = S.history.findIndex(w=>w.id===id);
  if(i<0) return;
  const entry = S.history[i], lastAct = S.lastActive;
  S.history.splice(i,1);
  const clearedLast = S.lastActive && S.lastActive.id===id;
  if(clearedLast) S.lastActive = null;
  V.expanded = null;
  save(); render(); scheduleCloudSync();
  undoToast(t('histDelDone'), ()=>{
    insertByDate(S.history, entry); /* by date, not index - a workout may have finished meanwhile */
    if(clearedLast && !S.lastActive) S.lastActive = lastAct; /* never clobber a newer resume snapshot */
    scheduleCloudSync();
  });
}
/* keep a newest-first array ordered when re-inserting a deleted entry */
function insertByDate(arr, entry){
  const ts = new Date(entry.date).getTime();
  const i = arr.findIndex(x=>new Date(x.date).getTime() <= ts);
  arr.splice(i<0 ? arr.length : i, 0, entry);
}

/* ---- history editing ---- */
function openHistEdit(id){
  /* editing the entry invalidates the pre-edit resume snapshot */
  if(S.lastActive && S.lastActive.id===id) S.lastActive = null;
  openModal(`<h3>${t('histEditTitle')}<button class="x" onclick="closeHistEdit()">✕</button></h3>
    <div id="he-body">${histEditBody(id)}</div>
    <button class="btn primary" onclick="closeHistEdit()">OK</button>`);
}
function closeHistEdit(){ closeModal(); render(); }
function histEditBody(id){
  const w = S.history.find(x=>x.id===id);
  if(!w) return '';
  return w.exercises.map((e,ei)=>{
    let workNum = 0;
    const rows = e.sets.map((s,si)=>{
      if(!s.warm && !s.drop) workNum++;
      const label = s.warm ? 'W' : s.drop ? 'D' : s.fail ? 'F' : String(workNum);
      return `<div class="setgrid" style="grid-template-columns:30px 1fr 70px 56px 34px">
        <div class="setnum ${s.warm?'warm':s.drop?'dropn':s.fail?'failn':''}" style="display:flex;align-items:center;justify-content:center;min-height:40px">${label}</div>
        <div></div>
        <input type="text" inputmode="decimal" value="${fmtW(kg2u(s.weight))}"
          oninput="editHistSet('${id}',${ei},${si},'weight',this.value)">
        <input type="text" inputmode="numeric" value="${s.reps}"
          oninput="editHistSet('${id}',${ei},${si},'reps',this.value)">
        <button class="dropbtn del" onclick="delHistSet('${id}',${ei},${si})">✕</button>
      </div>`;
    }).join('');
    const mbTag = e.mb>0 ? ` <span style="font-size:12px;font-weight:600;color:var(--dim)">(+${wu(e.mb,true)})</span>` : '';
    return `<div class="card"><div class="exname">${esc(e.name)}${mbTag}</div>${rows}</div>`;
  }).join('');
}
function editHistSet(id,ei,si,f,v){
  const w = S.history.find(x=>x.id===id);
  if(!w || !w.exercises[ei] || !w.exercises[ei].sets[si]) return;
  const n = parseNum(v);
  if(!isNaN(n) && (f==='reps' ? n>=0 : true)){
    w.exercises[ei].sets[si][f] = f==='reps' ? Math.round(n) : u2kg(n);
    save(); scheduleCloudSync();
  }
}
function delHistSet(id,ei,si){
  const w = S.history.find(x=>x.id===id);
  if(!w || !w.exercises[ei]) return;
  if(w.exercises.length===1 && w.exercises[ei].sets.length===1){
    /* the last set of the last exercise: deleting it deletes the workout, so it
       goes the way a workout is deleted - with an Undo that brings it back */
    closeModal();
    delHist(id);
    return;
  }
  w.exercises[ei].sets.splice(si,1);
  if(!w.exercises[ei].sets.length) w.exercises.splice(ei,1);
  save(); scheduleCloudSync();
  const b = $('#he-body');
  if(b) b.innerHTML = histEditBody(id);
}

/* ---- body weight ---- */
function logWeight(n){
  if(isNaN(n) || n<=0 || n>(S.unit==='lb'?900:400)){ toast(t('bwEnter')); return false; }
  /* kept unrounded: 180.4 lb rounded to 0.1 kg would read back as 180.34 */
  S.weights.unshift({ id:uid(), date:new Date().toISOString(), kg:Math.round(u2kg(n)*1e6)/1e6 });
  return true;
}
/* quick body-weight logging modal (opened from the home stat card or History):
   prefilled with the last logged weight, adjustable ±0.1 with the ▾/▴ buttons.
   Below the logger sits quiet context - 7-day median, a small trend line and
   the recent entries (scrollable) - entering the weight stays the main act. */
function openBwModal(noFocus){
  const last = S.weights.length ? kg2u(S.weights[0].kg) : null;
  let info = '';
  if(S.weights.length){
    const cut = Date.now() - 7*864e5;
    const w7 = S.weights.filter(x=>new Date(x.date).getTime() >= cut)
      .map(x=>kg2u(x.kg)).sort((a,b)=>a-b);
    const med = w7.length ? (w7.length%2 ? w7[(w7.length-1)/2] : (w7[w7.length/2-1]+w7[w7.length/2])/2) : null;
    const spark = sparkSVG(S.weights.slice(0,20).reverse().map(x=>kg2u(x.kg)));
    const rows = S.weights.map(x=>`<div class="bwmrow">
        <span class="d">${fmtDate(x.date)}</span>
        <span class="w">${wu(x.kg,true)}</span>
        <button class="dropbtn del" style="min-height:28px" onclick="delWeightModal('${x.id}')">✕</button>
      </div>`).join('');
    info = `<div class="bwminfo">
      ${med!=null?`<div class="bwmmed"><span>${t('bwMed7')}</span><b>${fmtW(Math.round(med*10)/10)} ${unitL()}</b></div>`:''}
      ${spark?`<div class="bwmspark">${spark}</div>`:''}
      <div class="bwmlist">${rows}</div>
    </div>`;
  }
  openModal(`<h3>${t('bwEnter')}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="bwmodal">
      <button class="bwmstep" onclick="stepBwModal(-0.1)" aria-label="-0.1">▾</button>
      <input id="bwm-input" type="text" inputmode="decimal" class="bwminput"
        value="${last!=null?esc(fmtW(last)):''}" placeholder="${last!=null?esc(fmtW(last)):'—'}">
      <span class="bwmu">${unitL()}</span>
      <button class="bwmstep" onclick="stepBwModal(0.1)" aria-label="+0.1">▴</button>
    </div>
    <button class="btn primary" onclick="saveBwModal()">${ACT_ICONS.check} ${t('bwLog')}</button>
    ${info}`);
  if(!noFocus) setTimeout(()=>{ const i=$('#bwm-input'); if(i) i.focus(); }, 60);
}
/* delete from inside the sheet: the list refreshes in place, keyboard stays down */
function delWeightModal(id){
  const i = S.weights.findIndex(x=>x.id===id);
  if(i<0) return;
  const entry = S.weights[i];
  const typed = ($('#bwm-input')||{}).value; /* keep whatever is half-entered */
  S.weights.splice(i,1);
  save(); render(); scheduleCloudSync();
  reopenBw(typed);
  undoToast(t('bwDelDone'), ()=>{
    insertByDate(S.weights, entry); scheduleCloudSync();
    reopenBw(($('#bwm-input')||{}).value); /* only if the sheet is still up */
  }, true);
}
/* redraw the body-weight sheet in place, preserving the typed value - and only
   while it is actually open, so an Undo tapped from another screen stays put */
function reopenBw(typed){
  if(!document.getElementById('bwm-input')) return;
  openBwModal(true);
  const i = $('#bwm-input');
  if(i && typed!=null && typed!=='') i.value = typed;
}
function stepBwModal(d){
  const inp = $('#bwm-input');
  if(!inp) return;
  let cur = parseNum(inp.value);
  if(isNaN(cur)) cur = S.weights.length ? kg2u(S.weights[0].kg) : 0;
  let v = Math.round((cur + d)*10)/10;
  if(v < 0) v = 0;
  inp.value = fmtW(v);
}
function saveBwModal(){
  const inp = $('#bwm-input');
  if(logWeight(parseNum(inp ? inp.value : ''))){ save(); scheduleCloudSync(); closeModal(); render(); }
}
function delWeight(id){
  const i = S.weights.findIndex(x=>x.id===id);
  if(i<0) return;
  const entry = S.weights[i];
  S.weights.splice(i,1);
  save(); render(); scheduleCloudSync();
  undoToast(t('bwDelDone'), ()=>{ insertByDate(S.weights, entry); scheduleCloudSync(); });
}

/* ---- plate calculator (works entirely in the display unit) ---- */
function plateBars(){ return S.unit==='lb' ? [45,35,25] : [20,15,10]; }
function platesUnit(){ return S.unit==='lb' ? 'lb' : 'kg'; }
/* only the plates the user marked as available at their gym, biggest first */
function plateSet(){
  const u = platesUnit();
  /* all chips off means no plates - not the defaults behind the user's back */
  const en = (S.plates && Array.isArray(S.plates[u])) ? S.plates[u] : PLATE_DEF[u];
  return en.filter(p=>p>0).sort((a,b)=>b-a);
}
/* the warm-up ramp still needs plates to plan with while every chip is off
   (mid-way through picking the few a gym has): the standard set stands in */
function warmPlates(){
  const ps = plateSet();
  return ps.length ? ps : PLATE_DEF[platesUnit()].slice().sort((a,b)=>b-a);
}
/* the fewest plates that make one side EXACTLY. Biggest-first misses loads
   (only 20s and 15s on hand: 30 a side is 15 + 15, not 20 and a gap); when
   nothing fits exactly, the closest load under it and what is left over.
   Small dynamic programme on 0.01-unit steps divided by the plates' gcd. */
function platesFor(side, plates){
  const ps = plates.filter(p=>p>0).map(p=>Math.round(p*100));
  if(!ps.length || !(side>0)) return { used:[], rem:Math.max(0, side||0) };
  const gcd = (a,b)=>{ while(b){ const t2 = a%b; a = b; b = t2; } return a; };
  const g = ps.reduce(gcd);
  const units = ps.map(p=>p/g);
  const T = Math.floor(Math.round(side*100)/g);
  const cnt = new Array(T+1).fill(Infinity), via = new Array(T+1).fill(-1);
  cnt[0] = 0;
  for(let a=1; a<=T; a++)
    for(let j=0; j<units.length; j++){
      const u = units[j];
      if(u<=a && cnt[a-u]+1 < cnt[a]){ cnt[a] = cnt[a-u]+1; via[a] = j; }
    }
  let a = T;
  while(a>0 && cnt[a]===Infinity) a--;
  const used = [];
  for(let x=a; x>0; x-=units[via[x]]) used.push(ps[via[x]]/100);
  used.sort((p,q)=>q-p);
  return { used, rem: Math.round((side - a*g/100)*100)/100 };
}
function togglePlate(p){
  const u = platesUnit();
  if(!S.plates) S.plates = { kg:PLATE_DEF.kg.slice(), lb:PLATE_DEF.lb.slice() };
  const arr = S.plates[u];
  const i = arr.indexOf(p);
  if(i>=0) arr.splice(i,1); else arr.push(p);
  save(); renderPlatesAvail(); renderPlates();
}
function renderPlatesAvail(){
  const el = $('#pl-avail');
  if(!el) return;
  const u = platesUnit();
  const en = (S.plates && S.plates[u]) ? S.plates[u] : PLATE_DEF[u];
  el.innerHTML = PLATE_OPTS[u].slice().sort((a,b)=>b-a).map(p=>
    `<button class="platechip ${en.indexOf(p)>=0?'on':''}" onclick="togglePlate(${p})">${fmtW(p)}</button>`).join('');
}
function openPlates(xi){
  let w = NaN;
  if(xi!=null && S.active && S.active.exercises[xi]){
    const ex = S.active.exercises[xi];
    for(let i=0;i<ex.sets.length;i++){
      const s = ex.sets[i];
      if(!s.done){
        w = parseNum(s.w); /* already in display unit */
        /* what the set suggests - deload and comeback scaled, like its placeholder */
        if(isNaN(w)){ const pl = planFor(ex,i); if(pl && !isNaN(pl.w)) w = pl.w; } /* a back-off, the wave's week */
        if(isNaN(w)){ const g = ghostFor(ex,i); if(g) w = kg2u(sugW(ex, s.warm, ghostW(ex,g))); }
        if(isNaN(w) && ex.max && !s.warm){ const p = maxPlan(ex)[attemptNo(ex,i)]; if(p!=null) w = p; }
        break;
      }
    }
  }
  const bars = plateBars();
  const ex = (xi!=null && S.active) ? S.active.exercises[xi] : null;
  /* a machine with a base weight stores plates only: no bar to take off */
  if(ex && ex.base>0) V.plateBar = 0;
  else if(bars.indexOf(V.plateBar) < 0 || (ex && V.plateBar===0)) V.plateBar = bars[0]; /* reset when unit changed */
  openModal(`<h3>${t('plates')}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="card">
      <input class="nameinput" id="pl-w" type="text" inputmode="decimal" value="${!isNaN(w)?fmtW(w):''}"
        placeholder="${unitL()}" style="font-size:24px;font-weight:800;text-align:center;min-height:56px"
        oninput="renderPlates()">
      <div class="setline" style="margin-top:10px">
        <span class="lb">${t('platesBar')}</span>
        <div class="seg" id="pl-bars"></div>
      </div>
    </div>
    <div class="card" id="pl-out"></div>
    <div class="card">
      <div style="color:var(--dim);font-size:13px;font-weight:600;margin-bottom:8px">${t('platesAvail')}</div>
      <div class="platechips" id="pl-avail"></div>
    </div>`);
  renderPlatesSeg();
  renderPlatesAvail();
  renderPlates();
}
function renderPlatesSeg(){
  const el = $('#pl-bars');
  if(!el) return;
  /* 0 = no bar: a plate-loaded machine takes the plates straight on */
  el.innerHTML = plateBars().concat(0).map(b=>
    `<button class="${V.plateBar===b?'on':''}" onclick="V.plateBar=${b};renderPlatesSeg();renderPlates()">${b ? b+' '+unitL() : t('platesNoBar')}</button>`).join('');
}
/* "Per side: 40 kg", and the plates that make it */
function sidePlatesHtml(side, used){
  return `<div style="font-size:13px;color:var(--dim);font-weight:600;margin-bottom:8px">${t('platesSide')}: ${fmtW(side)} ${unitL()}</div>` + (used.length
    ? `<div style="font-size:24px;font-weight:800;color:var(--accent-soft)">${used.map(fmtW).join(' + ')}</div>`
    : `<div style="font-size:16px;font-weight:700">${t('platesEmpty')}</div>`);
}
function renderPlates(){
  const out = $('#pl-out');
  if(!out) return;
  const w = parseNum($('#pl-w').value);
  if(isNaN(w) || w<=0){ out.innerHTML = `<div class="empty" style="padding:12px">—</div>`; return; }
  /* no bar holds a tonne - and a typo of 1e9 must not freeze the sheet */
  if(w > (S.unit==='lb' ? 2200 : 1000)){ out.innerHTML = `<div class="empty" style="padding:12px">${t('platesBig')}</div>`; return; }
  if(!plateSet().length){ out.innerHTML = `<div class="empty" style="padding:12px">${t('platesNone')}</div>`; return; }
  const side = (w - V.plateBar)/2;
  if(side <= 0){ out.innerHTML = `<div class="empty" style="padding:12px">${t('platesEmpty')} (${V.plateBar} ${unitL()})</div>`; return; }
  const { used, rem } = platesFor(side, plateSet());
  let html = sidePlatesHtml(side, used);
  if(rem > 0) html += `<div style="margin-top:8px;font-size:13px;color:var(--orange);font-weight:600">${t('platesRem',{n:fmtW(rem), u:unitL()})}</div>`;
  out.innerHTML = html;
}

