/* ============================================================
   The active session: building exercises from a template, ghost values
   (previous session, rescaled to today's machine base), set logging with
   win/loss coloring, warmup ramp, drop sets, supersets, swaps with
   per-variant stashes, double-progression offers, the 4-week wave, comeback
   easing after a layoff (cbFactor/sugW), rest timer, the +/- steppers above
   the keyboard, and finishWorkout() which turns it all into a history entry
   (plus the no-PR mastery fact for the summary).
   Key invariant: set weights in inputs are display-unit strings; history
   stores kg. Machine-base exercises store ADDED load only (entry.mb keeps
   the base); bodyweight exercises store added load too (entry.bw).
   ============================================================ */
'use strict';

/* ======================= WORKOUT ======================= */
function latestBw(){ return S.weights.length ? S.weights[0].kg : null; }
/* machine starting weight for an exercise KEY - the base belongs to the machine,
   not the template slot, so it follows the exercise everywhere (alternatives,
   session additions, other templates). Priority: the remembered per-machine value
   (0 = switched off on purpose), then the template slot, then the newest history
   entry that logged a base for this machine. */
function resolveBase(k, tplBase){
  const m = (S.mbase||{})[k];
  if(typeof m==='number') return m>0 ? m : 0;
  if(typeof tplBase==='number' && tplBase>0) return tplBase;
  for(const h of S.history){
    if(h.arch) continue;
    for(const e of h.exercises) if(e.k===k && e.mb>0) return e.mb;
  }
  return 0;
}
/* ghost weight rescaled to TODAY's base: history stores plates-only relative to
   the base of ITS session, so when the base changed (or old entries logged the
   full load with no base) the shown/prefilled value keeps the same total. */
function ghostW(ex, g){
  const d = ((ex.last && ex.last.mb) || 0) - (ex.base || 0);
  return d ? Math.max(0, g.weight + d) : g.weight;
}
function newSet(extra){ return Object.assign({ w:'', r:'', warm:false, drop:false, fail:false, done:false }, extra||{}); }
/* where a template slot sits among the slots of the same lift, and whether its
   ladder rungs share this lift (then only the rung label tells them apart) */
function slotOf(k, tplId, teId){
  const tpl = (tplId && teId) ? S.templates.find(x=>x.id===tplId) : null;
  const i = tpl ? tpl.ex.findIndex(e=>e.id===teId) : -1;
  if(i<0) return null;
  const te = tpl.ex[i], L = lvlsOf(te);
  return { te:teId, nth:tpl.ex.slice(0,i).filter(e=>e.k===k).length,
           strict: !!L && L.filter(v=>v.k===k).length > 1 };
}
function buildActiveEx(k, name, sets, reps, ss, tplId, alts, pnote, rt, x2, teId, base, dp){
  const last = lastForExercise(k, name, tplId, slotOf(k, tplId, teId));
  const ex = { id:uid(), k, name, targetSets:sets, targetReps:reps, note:'', ss:!!ss, last,
    baseK:k, alts:(alts||[]).slice(), stash:{}, tplId:tplId||null,
    pnote:pnote||'', notePerm:false, prevOrder:(last && last.order) ? last.order : 0,
    sets: Array.from({length:sets}, ()=>newSet()) };
  if(typeof rt==='number' && rt>=15) ex.rt = Math.min(1800, Math.round(rt));
  if(x2) ex.x2 = true; /* pair of dumbbells: inputs are one-hand, totals count both */
  if(teId) ex.teId = teId; /* which template slot this card belongs to - survives duplicate keys */
  const rb = resolveBase(k, base); /* machine starting weight, kg - per machine, not per slot */
  if(rb>0) ex.base = Math.min(500, rb);
  if(typeof dp==='number' && dp>0) ex.dp = Math.min(10, dp); /* double-progression step, kg */
  if(isBwEx(k)){
    /* body weight prefilled from the latest log (or last session), kept separate from the logged load */
    ex.bw = latestBw() != null ? latestBw() : (last && last.bw != null ? last.bw : null);
  }
  return ex;
}
/* swap the exercise being performed (planned <-> alternative); each variant keeps
   its own logged sets in ex.stash so progress is tracked separately per exercise */
function swapExercise(xi, toKey){
  const ex = S.active.exercises[xi];
  if(!ex || toKey===ex.k) return;
  ex.stash[ex.k] = { name:ex.name, note:ex.note, last:ex.last, sets:ex.sets, bw:ex.bw, base:ex.base };
  if(ex.stash[toKey]){
    const v = ex.stash[toKey];
    ex.name=v.name; ex.note=v.note; ex.last=v.last; ex.sets=v.sets; ex.bw=v.bw;
    if(v.base>0) ex.base = v.base; else delete ex.base;
    delete ex.stash[toKey];
  }else{
    ex.name = exName(toKey);
    ex.note = '';
    ex.last = lastForExercise(toKey, ex.name, ex.tplId, ex.teId ? { te:ex.teId } : null);
    ex.sets = Array.from({length:ex.targetSets}, ()=>newSet());
    ex.bw = isBwEx(toKey) ? (latestBw()!=null?latestBw():(ex.last&&ex.last.bw!=null?ex.last.bw:null)) : undefined;
    /* each machine keeps its own starting weight - never inherit the old variant's */
    const te = tplEntryFor(ex);
    const b = resolveBase(toKey, (te && te.k===toKey) ? te.base : 0);
    if(b>0) ex.base = b; else delete ex.base;
  }
  ex.k = toKey;
  if(toKey!==ex.baseK && !ex.alts.includes(toKey)) ex.alts.push(toKey);
  /* the rest clock keeps running - the machine was taken, the rest was not.
     Its bar shows under a DONE set only, so it never hangs off the new
     variant's untouched rows */
  S.active.curEx = ex.id;
  updateExDone(ex);
  save(); render();
}
function openSwapMenu(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const keys = [ex.baseK].concat(ex.alts.filter(k=>k!==ex.baseK));
  const items = keys.map(k=>{
    const on = k===ex.k, isBase = k===ex.baseK;
    return `<div class="swapitem swaprow ${on?'on':''}">
      <button class="swapmain" onclick="swapExercise(${xi},'${esc(k)}');closeModal()">
        <span class="sn">${esc(exName(k))}${isBase?` <span class="basetag">${t('swapPlanned')}</span>`:''}</span>
        ${on?`<span class="chk">${ACT_ICONS.chevron}</span>`:''}
      </button>
      ${isBase?'':`<button class="pinbtn" onclick="makeMainExercise(${xi},'${esc(k)}')" aria-label="${t('swapMakeMain')}">${ACT_ICONS.pin}<span>${t('swapMakeMain')}</span></button>`}
    </div>`;
  }).join('');
  openModal(`<h3>${t('swapTitle')}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="swaplist">${items}</div>
    <button class="btn ghostbtn" style="margin-top:10px" onclick="addAltExercise(${xi})">${t('swapAdd')}</button>`);
}
/* promote an alternative to be this slot's MAIN exercise - the template updates too:
   the old main becomes one of the alternatives (nothing is lost, roles just flip) */
function makeMainExercise(xi, key){
  const ex = S.active.exercises[xi];
  if(!ex || key===ex.baseK) return;
  const oldBase = ex.baseK;
  {
    const te = tplEntryFor(ex);
    if(te){
      te.k = key;
      if(te.n) delete te.n; /* custom label belonged to the old exercise */
      te.alts = (te.alts||[]).filter(a=>a!==key);
      if(!te.alts.includes(oldBase)) te.alts.push(oldBase);
      const L = lvlsOf(te); /* on a ladder this rewrites the CURRENT level's movement */
      if(L && L[te.lvl||0]){ L[te.lvl||0].k = key; delete L[te.lvl||0].n; }
    }
  }
  ex.baseK = key;
  ex.alts = ex.alts.filter(a=>a!==key);
  if(!ex.alts.includes(oldBase)) ex.alts.push(oldBase);
  save(); render();
  openSwapMenu(xi); /* refresh the sheet - the Planned tag moves to the new main */
  toast(t('swapMainDone',{n:exName(key)}));
}
function addAltExercise(xi){
  openPicker(info=>{
    const ex = S.active.exercises[xi];
    if(!ex){ closeModal(); return; }
    /* remember this alternative on the template exercise too, so it stays an option;
       tplEntryFor disambiguates duplicate slots of the same lift via teId */
    const te = tplEntryFor(ex);
    if(te){ if(!te.alts) te.alts=[]; if(info.id!==te.k && !te.alts.includes(info.id)) te.alts.push(info.id); }
    closeModal();
    swapExercise(xi, info.id);
  });
}
/* per-exercise action menu - keeps the exercise header uncluttered */
/* ===== progression ladder in-session: the L-chip opens this sheet =====
   Tap any level to move there NOW (down when today is not happening, up when
   it is too easy) - the template remembers, next session starts on that level. */
function openLvlSheet(xi){
  const ex = S.active.exercises[xi];
  const te = (ex && !ex.adhoc) ? tplEntryFor(ex) : null;
  const L = lvlsOf(te);
  if(!L) return;
  const cur = te.lvl||0;
  const items = L.map((v,i)=>`<div class="swapitem swaprow ${i===cur?'on':''}">
    <button class="swapmain" onclick="lvlGo(${xi},${i});closeModal()">
      <span class="sn">L${i+1} · ${esc(exName(v.k,v.n))} <span class="basetag">${v.s}×${v.r}${isTimeEx(v.k)?' s':''}</span></span>
      ${i===cur?`<span class="chk">${ACT_ICONS.chevron}</span>`:''}
    </button></div>`).join('');
  openModal(`<h3>${t('lvlSheetTitle')}<button class="x" onclick="closeModal()">✕</button></h3>
    <div style="color:var(--dim);font-size:13px;line-height:1.5;margin:0 4px 10px">${te.lvlN?t('lvlStreak',{n:te.lvlN}):t('lvlHint')}</div>
    <div class="swaplist">${items}</div>`);
}
function lvlGo(xi, li){
  const ex = S.active.exercises[xi];
  const te = (ex && !ex.adhoc) ? tplEntryFor(ex) : null;
  const L = lvlsOf(te);
  if(!L || !L[li] || li===(te.lvl||0)) return;
  lvlApply(te, li);
  ex.targetSets = te.s; ex.targetReps = te.r;
  ex.baseK = te.k;                    /* the new level IS the plan - no "back to" bar */
  ex.alts = (te.alts||[]).slice();
  if(te.k !== ex.k){
    swapExercise(xi, te.k);           /* stash keeps anything already logged on the old level */
  } else if(!ex.sets.some(s=>s.done)){
    ex.sets = Array.from({length:ex.targetSets}, ()=>newSet());
  }
  ex.name = exName(te.k, te.n);       /* level label, e.g. "Hollow Hold (tuck)" */
  updateExDone(ex);
  scheduleCloudSync();                /* the template's rung changed - the snapshot must follow */
  save(); render();
  toast(t('lvlSetToast',{n:'L'+(li+1)+' · '+ex.name}));
}
/* one row of that menu; the demos in howto.js draw the same row with no action */
function menuRow(cls, icon, label, action){
  return `<button class="swapitem ${cls}"${action?` onclick="closeModal();${action}"`:''}>
       <span class="mi">${icon}</span><span class="sn">${label}</span></button>`;
}
/* the training tools of an exercise: under More, each with one dim line on what
   it does. One switched on for this exercise is shown at the top instead, lit,
   where it can be changed or switched off. */
function exTools(ex, xi){
  if(isTimeEx(ex.k)) return [{ on:!!ex.dropUi, icon:'D+', label:t('dropTog'), sub:t('moreDropB'), act:`toggleDropUi(${xi})` }];
  const bo = boOf(ex);
  return [
    { on:!!ex.dropUi, icon:'D+', label:t('dropTog'), sub:t('moreDropB'), act:`toggleDropUi(${xi})` },
    { on:!!waveFor(ex), icon:'∿', label:t('waveMode'), sub:t('moreWaveB'), act:`openWaveFor(${xi})` },
    { on:!!bo, icon:'↘', label:bo ? t('boLabel')+' · '+Math.round(bo*100)+'%' : t('boLabel'), sub:t('moreBoB'), act:`openBoFor(${xi})` },
    { on:false, icon:ACT_ICONS.star, label:t('maxBtn'), sub:t('moreMaxB'), act:`addMaxCard(${xi})` }
  ];
}
/* the ⋯ menu: the everyday items first, always in the same places, then what is
   switched on, then More, and How it works last */
function openExMenu(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const notLast = xi < S.active.exercises.length-1;
  const bw = isBwEx(ex.k);
  const item = menuRow, how = item('', ACT_ICONS.help, t('howTitle'), "openHow('workout')");
  /* a max card is a measurement: plates and remove, nothing that plans training */
  if(ex.max){
    openModal(`<h3>${esc(ex.name)} · ${t('maxBadge')}<button class="x" onclick="closeModal()">✕</button></h3>
      <div class="swaplist">
        ${bw?'':item('', ACT_ICONS.plates, t('plates'), `openPlates(${xi})`)}
        ${item('danger', ACT_ICONS.x, t('woDelExBtn'), `removeWorkoutEx(${xi})`)}
        ${how}
      </div>`);
    return;
  }
  const tools = exTools(ex, xi);
  openModal(`<h3>${esc(ex.name)}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="swaplist">
      ${item(ex.k!==ex.baseK?'on':'', ACT_ICONS.swap, t('swapTitle'), `openSwapMenu(${xi})`)}
      ${bw?'':item('', ACT_ICONS.plates, t('plates'), `openPlates(${xi})`)}
      ${notLast?item(ex.ss?'on':'', ACT_ICONS.link, t('superset'), `toggleWoSS(${xi})`):''}
      ${item('danger', ACT_ICONS.x, t('woDelExBtn'), `askRemoveEx(${xi})`)}
      ${tools.filter(x=>x.on).map(x=>item('on', x.icon, x.label, x.act)).join('')}
      ${tools.some(x=>!x.on)?item('', ACT_ICONS.more, t('moreBtn'), `openExMore(${xi})`):''}
      ${how}
    </div>`);
}
/* More: the tools not in use on this exercise, and the way back */
function openExMore(xi){
  const ex = S.active && S.active.exercises[xi];
  if(!ex) return;
  openModal(`<h3>${esc(ex.name)}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="swaplist">
      ${exTools(ex, xi).filter(x=>!x.on).map(x=>menuRow('', x.icon, `${x.label}<small>${x.sub}</small>`, x.act)).join('')}
    </div>
    <button class="btn ghostbtn" onclick="openExMenu(${xi})">${t('askBack')}</button>`);
}
function onBwInput(xi,v){
  const ex = S.active.exercises[xi];
  const n = parseNum(v);
  ex.bw = isNaN(n) ? null : u2kg(n);
  saveSoon();
}
/* quick ±0.1 (display unit) stepper for the body-weight field; updates in place, no full re-render */
function stepBw(xi,d){
  const ex = S.active.exercises[xi];
  const base = ex.bw!=null ? kg2u(ex.bw) : (latestBw()!=null ? kg2u(latestBw()) : 0);
  let v = Math.round((base + d)*10)/10;
  if(v < 0) v = 0;
  ex.bw = u2kg(v);
  const inp = document.getElementById('bw-'+xi);
  if(inp) inp.value = fmtW(v);
  saveSoon();
}
/* previous-session text for a ghost set, per exercise type */
function ghostText(g, tm, bw){
  if(!g) return '—';
  if(tm) return (g.weight ? wu(g.weight,true)+' · ' : '') + g.reps + ' s';
  if(bw) return (g.weight ? (g.weight>0?'+':'')+wu(g.weight,true)+' ' : '') + '× ' + g.reps;
  return wu(g.weight,true) + ' × ' + g.reps;
}
/* slot = { te, nth, strict } for a template slot: the slot's id (entries carry
   it since v2.31), its place among same-lift slots (older entries), and strict
   when ladder rungs share one exercise and only the rung label tells them apart */
function lastForExercise(k, name, tplId, slot){
  const nm = (name||'').trim().toLowerCase();
  const sl = slot || {};
  const named = e => !!nm && !!e.name && e.name.trim().toLowerCase()===nm;
  /* a max test is never a ghost: next session repeats the training sets, not a
     single at a hundred percent - and a warm-up-only entry is no reference for
     work sets either */
  const match = e => (sl.strict ? named(e) : (e.k===k || named(e)))
                     && e.sets && e.sets.some(s=>!s.warm) && !e.max;
  const pack = (h, e, same) => ({ date:h.date, sets:e.sets, note:e.note||'', bw:e.bw, mb:e.mb||0, order:e.order||0, sameTpl:same });
  /* prefer the last session of the SAME workout - exercise order/fatigue context matters.
     Deload sessions are skipped, so after a deload the ghosts return to real loads. */
  if(tplId){
    for(const h of S.history){
      if(h.arch || h.dl || h.tplId!==tplId) continue;
      const ms = h.exercises.filter(match);
      if(!ms.length) continue;
      /* one lift in two slots (top set + back-off): each slot is its own entry */
      const e = (sl.te && ms.find(x=>x.te===sl.te))
             || (ms.length>1 && sl.nth ? ms.filter(x=>!x.te || x.te===sl.te)[sl.nth] : null)
             || ms[0];
      return pack(h, e, true);
    }
  }
  /* fallback: any workout that had this exercise (marked as approximate in the UI) */
  for(const h of S.history){
    if(h.arch || h.dl) continue;
    for(const e of h.exercises){
      if(match(e)) return { date:h.date, sets:e.sets, note:e.note||'', bw:e.bw, mb:e.mb||0, order:e.order||0, sameTpl:false };
    }
  }
  return null;
}
/* quick "what's today" preview - tapping a workout on Home shows the plan first;
   the workout only starts from the button here (or the play button in Programs) */
function openWoPreview(id){
  const d = S.templates.find(x=>x.id===id);
  if(!d) return;
  const last = S.history.find(x=>x.tplId===id && !x.arch);
  const dlDue = dlForTpl(id);
  const rows = d.ex.map((e,i)=>`<div class="pvrow">
    <span class="pvnum">${i+1}</span>
    <span class="pvname">${esc(exName(e.k,e.n))}${e.ss && i<d.ex.length-1?` <span class="ssic">${ACT_ICONS.link}</span>`:''}</span>
    <span class="pvsr">${e.s}×${e.r}${isTimeEx(e.k)?' s':''}</span>
  </div>`).join('');
  openModal(`<h3>${esc(d.name)}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="pvsub">${last?daysAgoStr(last.date)+' '+fmtClock(last.date):t('never')} · ${t('tplExCount',{n:d.ex.length})}${dlDue?` · <span class="pvdl">${t('dlBadge')}</span>`:''}</div>
    <div class="pvlist">${rows || `<div class="empty" style="padding:14px">—</div>`}</div>
    <button class="btn primary" style="margin-top:14px" onclick="closeModal();startWorkout('${d.id}')">${ACT_ICONS.play} ${t('pvStart')}</button>
    <button class="btn" onclick="openWoProg('${d.id}')">${ACT_ICONS.chart} ${t('wpBtn')}</button>`);
}
function startWorkout(tplId, replace){
  const tpl = S.templates.find(d=>d.id===tplId);
  if(!tpl) return;
  if(S.active && !replace){
    ask(t('woSwitchConfirm'), t('woSwitchOk'), ()=>startWorkout(tplId, true), { danger:true });
    return;
  }
  if(S.active) discardActive(); /* confirmed above - a resumed session hands its workout back */
  /* on a deload pass with "half sets" picked, plan half the sets (min 1 per exercise) */
  const isDl = dlForTpl(tpl.id);
  const dla = isDl ? (dlActive()||{}) : {};
  const dlv = isDl ? (dla.vol || 1) : 1;
  const dls = n => Math.max(1, Math.ceil(n*dlv));
  S.active = {
    tplId: tpl.id, name: tpl.name, startedAt: new Date().toISOString(), rest:null,
    dl: isDl ? 1 : 0, /* pinned at start: starting or ending a deload mid-session must not re-label THIS session */
    /* the deload pass keeps the load and volume it started with, even if the
       deload is ended (or closes itself) before this session is finished */
    ...(isDl ? { dlp:dla.pct || DL_FACTOR, dlv } : {}),
    /* a superset flag on the last slot has no partner - never let it grab
       whatever is added to the session later */
    exercises: tpl.ex.map((e,i) => buildActiveEx(e.k, exName(e.k,e.n), dls(e.s), e.r, e.ss && i < tpl.ex.length-1, tpl.id, e.alts, e.pnote, e.rt, e.x2, e.id, e.base, e.dp))
  };
  /* one-shot ghosts: what was ADDED to the last session of this template - shown
     faded at the bottom; ignored once, they vanish (they only exist because last
     session had them), kept they become part of the workout. They show even when
     the lift is in the workout too - a duplicate is deliberate. A planned lift is
     never one: taken out of the program since, it must not come back as "done
     last time". */
  const lastW = S.history.find(h=>h.tplId===tpl.id && !h.arch);
  if(lastW){
    const ghostSeen = new Set();
    const addGhost = (k, name, sets, reps, x2, base)=>{
      if(!k || ghostSeen.has(k)) return;
      ghostSeen.add(k);
      const gx = buildActiveEx(k, name, sets, reps, false, tpl.id, [], '', undefined, x2, undefined, base);
      gx.ghost = true; gx.adhoc = true;
      S.active.exercises.push(gx);
    };
    /* extras that were LOGGED last session */
    for(const e of lastW.exercises){
      if(!e.adhoc || e.max || !e.sets.length) continue; /* a max test does not come back as a suggestion */
      addGhost(e.k, e.name,
        Math.max(1, Math.min(12, e.sets.filter(s=>!s.warm && !s.drop).length || e.sets.length)),
        String(e.targetReps||'10'), !!e.x2, e.mb);
    }
    /* extras that were ADDED last session but never logged - adhoc by definition */
    if(Array.isArray(lastW.sug)) for(const g of lastW.sug){
      addGhost(g.k, g.n || exName(g.k), Math.max(1, Math.min(12, g.s|0 || 3)), String(g.r||'10'), !!g.x2, g.mb);
    }
  }
  save();
  go('workout');
}
/* is the CURRENT session a deload pass? Pinned when the workout started, so
   starting or ending a deload from Home mid-session never re-labels a session
   that was already lifted at full (or at reduced) load. Older sessions resumed
   with Continue have no pin - fall back to the live cycle for those. */
function woIsDeload(){
  if(!S.active) return false;
  return S.active.dl != null ? !!S.active.dl : dlForTpl(S.active.tplId);
}
/* ghost = values shown as placeholder / "previous" column */
/* a work set with nothing from last time (a new lift, or one set more than
   last time) takes its cue from the work set above it - what is typed there,
   or what that one suggests - so a straight 3 x 10 on a new lift is typed
   once. Display unit. null = nothing to go on (warm-ups and drops ramp, a
   max test plans its own attempts). */
function carryFor(ex, si){
  const s = ex.sets[si];
  if(ex.max || !s || s.warm || s.drop) return null;
  for(let i=si-1; i>=0; i--){
    const p = ex.sets[i];
    if(p.warm || p.drop) continue;
    let w = parseNum(p.w), r = parseNum(p.r);
    const g = ghostFor(ex, i);
    if(isNaN(w) && g) w = kg2u(sugW(ex, false, ghostW(ex, g)));
    if(isNaN(r) && g) r = g.reps;
    if(isNaN(w) && isNaN(r)) return g ? null : carryFor(ex, i);
    return { w, r };
  }
  return null;
}
function ghostFor(ex, si){
  const cur = ex.sets[si];
  const prev = ex.last ? ex.last.sets : null;
  if(cur.warm){
    if(!prev) return null;
    const prevWarm = prev.filter(s=>s.warm);
    let wi = 0; for(let i=0;i<si;i++) if(ex.sets[i].warm) wi++;
    return prevWarm[wi] || null;
  }
  if(cur.drop){
    if(!prev) return null;
    const prevDrop = prev.filter(s=>s.drop);
    let di = 0; for(let i=0;i<si;i++) if(ex.sets[i].drop) di++;
    return prevDrop[di] || null;
  }
  if(!prev) return null;
  const prevWork = prev.filter(s=>!s.warm && !s.drop);
  if(!prevWork.length) return null;
  let wi = 0; for(let i=0;i<si;i++) if(!ex.sets[i].warm && !ex.sets[i].drop) wi++;
  return prevWork[wi] || null;
}
/* ===== comeback easing: after a long gap on a lift the SUGGESTED weights come
   back a notch lower and ramp up by themselves (each comeback session becomes
   the new "last", so the factor decays session by session).
   Numbers follow the detraining evidence for trained lifters (docs/RESEARCH-
   TRAINING.md, section 11): nothing measurable is lost inside two weeks
   (Hwang 2017; Ogasawara 2013 cycled 3-week breaks with no cost), a few
   percent by 3-4 weeks, roughly 5-10% by 6-8 weeks (Encarnacao 2022), more
   later but regained within about 5 weeks even after a 10-week break
   (Halonen 2024). The reload sits a notch below what was lost because
   connective tissue re-adapts slower than muscle, and it applies to the
   SUGGESTION only - the lifter who feels fine types the old number. */
function cbFactor(ex){
  if(!ex || !ex.last) return 1;
  /* ex.last skips deload sessions, so measure the gap from the last time the
     lift was TRAINED at all (deload passes included) - a deload week is not a
     layoff and must not earn a second reduction on top of itself */
  const d = (Date.now() - lastTrainedTs(ex.k, ex.last.date))/864e5;
  return d<14 ? 1 : d<21 ? .95 : d<28 ? .9 : d<56 ? .8 : d<84 ? .7 : d<180 ? .6 : .5;
}
function lastTrainedTs(k, fallbackIso){
  for(const h of S.history){
    if(h.arch) continue;
    if(h.exercises.some(e=>e.k===k && e.sets.some(s=>!s.warm))) return new Date(h.date).getTime();
  }
  return new Date(fallbackIso).getTime();
}
function cbW(ex, kg){ return scaleLoad(kg, cbFactor(ex)); } /* assisted (negative) loads pass through, like dlW */
/* the one place that decides what a ghost SUGGESTS: deload scaling wins
   (it is deliberate and temporary), otherwise comeback easing applies */
function sugW(ex, isWarm, gkg){
  const mul = isX2(ex) ? 2 : 1, base = ex.base || 0;
  /* scale what is actually moved - both dumbbells, the sled included - or a
     60 % deload of 100 kg on a 50 kg sled came out at 73 % */
  const tot = gkg*mul + base;
  const out = woIsDeload() ? (isWarm ? tot : dlW(tot, S.active && S.active.dlp)) : cbW(ex, tot);
  if(out === tot) return gkg;              /* nothing scaled: the number stays exactly as logged */
  const step = stepKg();
  const add = Math.floor((out - base)/mul/step + 1e-9)*step; /* back to plates per hand, never above the target */
  return Math.max(0, Math.min(gkg, add));
}
/* ===== quiet mastery fact for no-PR days: the strongest true statement history
   supports - "best e1RM on X in N weeks". Called BEFORE today's entry lands in
   history, so "history" means every session except today. Gaps under 6 weeks are
   recency noise, not mastery; the biggest gap (or an all-time e1RM best, which
   the top-weight PR check can miss) wins. One fact, zero input. ===== */
function masteryFact(exercises){
  const MIN_GAP = 42*864e5;
  let best = null; /* { name, gap } - gap Infinity = all-time */
  for(const e of exercises){
    if(e.max || isTimeEx(e.k)) continue; /* a test day's single is a record or nothing */
    const work = e.sets.filter(s=>!s.warm && !s.drop && s.reps>0);
    if(!work.length) continue;
    const add = (isBwEx(e.k) ? (e.bw||0) : 0) + (e.mb||0);
    const mul = e.x2 ? 2 : 1;
    const today = Math.max(...work.map(s=>e1rmOf(s.weight*mul+add, s.reps)));
    if(today <= 0) continue;
    const pts = e1rmSeries(e.k);
    if(pts.length < 4) continue; /* young lifts: every session is a "best" - not a fact */
    let lastBeat = null; /* newest session that already matched today (0.25% noise band) */
    for(let i=pts.length-1; i>=0; i--){ if(pts[i].v >= today*0.9975){ lastBeat = pts[i].ts; break; } }
    const gap = lastBeat==null ? Infinity : Date.now()-lastBeat;
    if(gap >= MIN_GAP && (!best || gap > best.gap)) best = { name:e.name, gap };
  }
  if(!best) return null;
  const wks = Math.round(best.gap/(7*864e5));
  return best.gap===Infinity ? t('mfEver',{n:best.name})
       : wks > 12 ? t('mfMo',{n:best.name, m:Math.round(wks/4.345)})
       : t('mfWks',{n:best.name, w:wks});
}
/* ===== waves (the stage after linear progress stalls) =====
   A fixed weekly prescription off a base weight, in one of two forms:
   - '5431', the top-set wave: week 1 base x5, 2 +step x4, 3 +2 steps x3,
     4 +3 steps x1 - a single. Right after the single the lifter says how hard
     it was: RPE 9 or easier and the next round starts `inc` heavier; harder,
     and the round repeats at the same weights. It runs until stopped.
   - '5436', the classic 4-week wave: 1 base x5, 2 +step x4, 3 +2 steps x3,
     4 base x6 (the new-best attempt), and the next round starts one step up.
     It ENDS ITSELF at a round wrap: a new e1RM best during the wave (WIN,
     back to normal progression) or 3 rounds without one (FLAT, deload or
     change the lift).
   A wave belongs to one workout SLOT (te.wave): Upper A's bench can wave while
   Upper B's bench keeps its plain 3 x 6-8. Waves started before slots carried
   them live on in S.waves[k], for the lift in every workout, until they end
   or are edited from a slot (the edit moves them onto it).
   State: { form, base, step, inc (kg), idx 0-3, rounds, startBest (e1RM kg at
   start, classic only), started (ts) }; it advances once per finished session
   that logged working sets on the slot. */
const WAVE_FORMS = { '5436':[[0,5],[1,4],[2,3],[0,6]], '5431':[[0,5],[1,4],[2,3],[3,1]] };
function waveTarget(wv){
  const p = (WAVE_FORMS[wv.form] || WAVE_FORMS['5436'])[wv.idx];
  return { w: Math.round((wv.base + p[0]*wv.step)*1e6)/1e6, r: p[1] };
}
/* "5-4-3-1 · W2 · 102.5×4" - a wave in one line, for chips and the editor */
function waveLabel(wv){
  const wt = waveTarget(wv);
  return t('wf'+(wv.form==='5431'?'5431':'5436')) + ' · W' + (wv.idx+1) + ' · ' + fmtW(kg2u(wt.w)) + '×' + wt.r;
}
/* the wave a session exercise follows: its slot's own while the slot is on
   that lift (a variant swapped in for today is not), else the lift's older one */
function waveFor(ex){
  if(!ex || ex.max) return null;
  const te = tplEntryFor(ex);
  if(te && te.wave && te.k===ex.k) return te.wave;
  return (S.waves||{})[ex.k] || null;
}
/* is the lift waving anywhere - a slot or the older lift-wide wave */
function liftWaving(k){
  return !!(S.waves||{})[k] || S.templates.some(tp=>tp.ex.some(e=>e.k===k && e.wave));
}
/* ===== top set + back-off sets (te.bo, a share such as 0.9) =====
   The slot's first working set is the TOP SET; every working set after it is
   a back-off at bo x the top set's load (machine base included), on the plate
   step, with the same reps. Back-offs are never written into the fields: they
   offer the numbers (placeholder, one tap, stepper, plates) and follow the top
   set while it is typed, so a back-off typed by hand is never overwritten. */
function boOf(ex){
  if(!ex || ex.max) return 0;
  const te = tplEntryFor(ex);
  return te ? (te.bo || 0) : (ex.bo || 0); /* a card added just for today keeps its own */
}
function topIdx(ex){ return ex.sets.findIndex(s=>!s.warm && !s.drop); }
function boLoad(ex, topW, bo){
  const base = kg2u(ex.base||0), st = stepU();
  const v = Math.round(((topW + base)*bo - base)/st)*st;
  return Math.round((isBwEx(ex.k) ? v : Math.max(0, v))*1e6)/1e6;
}
/* what the PROGRAM says a set should be, before last time's numbers do -
   display unit, { w, r } (either may be NaN), null when there is no plan:
   a back-off follows the top set as it stands (typed, else its own plan or
   suggestion); a wave sets the top set (the classic one with no back-offs:
   every working set) to this week's prescription - never on a deload pass. */
function planFor(ex, si){
  const s = ex.sets[si];
  if(!s || s.warm || s.drop || ex.max) return null;
  const top = topIdx(ex), bo = boOf(ex);
  if(bo && top >= 0 && si > top){
    const tv = setNow(ex, top);
    return { w: isNaN(tv.w) ? NaN : boLoad(ex, tv.w, bo), r: tv.r };
  }
  const wv = woIsDeload() ? null : waveFor(ex);
  /* the top-set wave plans the top set alone (never its weight on every set);
     the classic wave without back-offs plans every working set */
  if(wv && (si===top || (!bo && wv.form!=='5431'))){
    const wt = waveTarget(wv);
    return { w: kg2u(wt.w), r: wt.r };
  }
  return null;
}
/* a set's numbers as they stand: typed, else the plan, else last time
   (deload / comeback scaled), else the set above */
function setNow(ex, si){
  const s = ex.sets[si];
  let w = parseNum(s.w), r = parseNum(s.r);
  if(isNaN(w) || isNaN(r)){
    const p = planFor(ex, si);
    const g = p ? null : ghostFor(ex, si);
    const src = p || (g ? { w: kg2u(sugW(ex, s.warm, ghostW(ex,g))), r: g.reps } : carryFor(ex, si));
    if(src){ if(isNaN(w)) w = src.w; if(isNaN(r)) r = src.r; }
  }
  return { w, r };
}
/* back-off fields show the new numbers while the top set is being typed */
function refreshBoHints(xi){
  const ex = S.active.exercises[xi];
  const top = topIdx(ex);
  ex.sets.forEach((s,i)=>{
    if(i<=top || s.done || s.warm || s.drop) return;
    const pl = planFor(ex, i);
    if(!pl) return;
    const wi = document.getElementById('w-'+xi+'-'+i), ri = document.getElementById('r-'+xi+'-'+i);
    if(wi && !isNaN(pl.w)){ wi.placeholder = fmtW(pl.w); wi.classList.add('plan'); }
    if(ri && !isNaN(pl.r)){ ri.placeholder = String(pl.r); ri.classList.add('plan'); }
  });
}
/* the single of a top-set wave is done and the next round waits on how hard it was */
function needsRpe(ex){
  const wv = waveFor(ex);
  if(!wv || wv.form!=='5431' || wv.idx!==3 || woIsDeload()) return false;
  const top = topIdx(ex);
  return top >= 0 && !!ex.sets[top].done;
}
function askRpe(ex, then){
  const s = ex.sets[topIdx(ex)];
  const w = parseNum(s.w);
  const ans = v => { ex.wrpe = v; save(); if(then) then(); };
  ask(t('waveRpeQ', { n:ex.name, w: isNaN(w) ? '' : fmtW(w)+' '+unitL() }), t('waveRpeYes'), ()=>ans(1),
    { alt:{ label:t('waveRpeNo'), fn:()=>ans(2) } });
}
/* ===== back-off from the workout card =====
   The same slot field the editor sets (te.bo); a card added just for today
   keeps it on itself. Switching it on mid-workout puts the open sets right
   at once (boReset). */
function openBoFor(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const cur = boOf(ex);
  openModal(`<h3>${esc(ex.name)}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="pvsub" style="margin-bottom:10px">${t('boLabel')}</div>
    <div style="font-size:13px;color:var(--dim);line-height:1.5;margin:0 2px 14px">${t('boSheetHint')}</div>
    ${cur ? '' : `<button class="btn primary" onclick="setBoFor(${xi},0.9)">${ACT_ICONS.check} ${t('boOn90')}</button>`}
    <div class="ctlrow">
      ${[0.95,0.9,0.85,0.8].map(v=>`<button class="rangetog ${Math.abs(cur-v)<.001?'acc':''}" onclick="setBoFor(${xi},${v})">${Math.round(v*100)}%</button>`).join('')}
      <button class="rangetog ${cur?'':'acc'}" onclick="setBoFor(${xi},0)">${t('boOff')}</button>
    </div>`);
}
function setBoFor(xi, v){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const te = tplEntryFor(ex);
  const host = te || ex;
  if(v>0) host.bo = Math.round(v*100)/100; else delete host.bo;
  closeModal();
  save(); render();
  if(te) scheduleCloudSync();
  if(v>0) boReset(xi);
}
/* the open sets after the top set, put right for the back-offs: numbers the
   app filled in itself (a wave or progression tap, s.auto) go, so the plan
   shows; numbers typed by hand stay. Unmarked numbers equal to the top set's
   could be either - those are asked about, once. */
function boReset(xi){
  const ex = S.active.exercises[xi];
  const top = topIdx(ex);
  if(top < 0) return;
  const t0 = ex.sets[top];
  const clear = s => { s.w = ''; s.r = ''; delete s.auto; };
  const unsure = [];
  let changed = false;
  ex.sets.forEach((s,i)=>{
    if(i<=top || s.done || s.warm || s.drop) return;
    if(!String(s.w).trim() && !String(s.r).trim()) return;
    if(s.auto){ clear(s); changed = true; return; }
    if(String(s.w)===String(t0.w) && String(s.r)===String(t0.r)) unsure.push(i);
  });
  if(changed){ save(); render(); }
  if(!unsure.length) return;
  ask(t('boResetQ', { s: setNumsTxt(ex, unsure) }), t('boResetYes'), ()=>{
    unsure.forEach(i=>clear(ex.sets[i]));
    save(); render();
  });
}
/* set numbers as the card shows them (work sets only): "2-4", "2, 4" */
function setNumsTxt(ex, idxs){
  const ns = idxs.map(i=>ex.sets.slice(0, i+1).filter(s=>!s.warm && !s.drop).length);
  const run = ns.length > 1 && ns.every((n,j)=>!j || n===ns[j-1]+1);
  return run ? ns[0]+'-'+ns[ns.length-1] : ns.join(', ');
}
/* the wave sheet from a workout card: the card's own slot */
function openWaveFor(xi){
  const ex = S.active.exercises[xi];
  const te = tplEntryFor(ex);
  if(te && te.k===ex.k) openWaveModal(ex.k, S.active.tplId, te.id);
  else openWaveModal(ex.k);
}
/* week-A start suggestion: ~85.5% of the best recent e1RM, rounded to the
   plate step - a five with a rep or two in reserve (5 @ 1-2 RIR sits around
   80-86% 1RM in every load chart), which week D turns into a six = the
   new-best attempt. Needs a few sessions of data to dare an answer. */
function waveRecommend(k){
  /* current-form window only: after a cut or a long break the suggestion must
     reflect what the lifter lifts NOW, not the pre-break peak */
  const pts = recentSeries(k).slice(-5);
  if(pts.length < 3) return 0;
  let best = pts[0];
  for(const p of pts) if(p.v > best.v) best = p;
  /* e1RM is TOTAL load; the wave base lives in the ADDED-load column (what the
     user types), so the body weight / machine base of THAT session comes back
     off - taking it from any other session would shift the suggestion */
  const add = addedBaseAt(k, best.ts);
  const mul = pairAt(k, best.ts) ? 2 : 1; /* the e1RM counts both hands; the base is typed per hand */
  const su = stepU();
  const u = Math.round(kg2u((best.v*0.855 - add)/mul)/su)*su;
  return u > 0 ? u2kg(u) : 0;
}
/* body weight / machine base recorded for a lift in the session at ts (or the
   newest one before it) - matched the same way e1rmSeries matches entries */
/* was the lift logged as a dumbbell pair in the session at ts (or the newest before) */
function pairAt(k, ts){
  const info = exInfo(k);
  const nm = (info?info.n:k).trim().toLowerCase();
  for(const h of S.history){
    if(h.arch || h.dl) continue;
    if(ts && new Date(h.date).getTime() > ts) continue;
    for(const e of h.exercises)
      if(!e.max && (e.k===k || (e.name && e.name.trim().toLowerCase()===nm))) return !!e.x2;
  }
  return false;
}
function addedBaseAt(k, ts){
  const info = exInfo(k);
  const nm = (info?info.n:k).trim().toLowerCase();
  for(const h of S.history){
    if(h.arch || h.dl) continue;
    if(ts && new Date(h.date).getTime() > ts) continue;
    for(const e of h.exercises)
      if(!e.max && (e.k===k || (e.name && e.name.trim().toLowerCase()===nm)))
        return (isBwEx(k) ? (e.bw||0) : 0) + (e.mb||0);
  }
  return 0;
}
/* end-of-round verdict: 'win' (new best during the wave), 'flat' (3 rounds
   without one), or null = keep going. startBest 0 = unknown, never auto-wins. */
function waveVerdict(k, wv){
  if(wv.startBest > 0){
    const since = e1rmSeries(k).filter(p=>p.ts >= (wv.started||0));
    if(since.length && Math.max(...since.map(p=>p.v)) > wv.startBest*1.005) return 'win';
  }
  return (wv.rounds||0) >= 3 ? 'flat' : null;
}
/* fill this session's empty working sets with the week's prescription - with
   back-offs only the top set: they keep following it (see planFor) */
function applyWave(xi){
  const ex = S.active.exercises[xi];
  if(!ex || !waveFor(ex)) return;
  const top = boOf(ex) ? topIdx(ex) : -1;
  ex.sets.forEach((s,si)=>{
    if(s.done || s.warm || s.drop || (top>=0 && si!==top)) return;
    const pl = planFor(ex, si);
    if(!pl) return;
    /* s.auto: the app's numbers, not the lifter's - back-offs may replace them (boReset) */
    if(!s.w && !isNaN(pl.w)){ s.w = fmtW(pl.w); s.auto = 1; }
    if(!s.r && !isNaN(pl.r)){ s.r = String(pl.r); s.auto = 1; }
  });
  save(); render();
}
/* top working-set weight of the lift's latest session (same scale the user types) */
function lastTopW(k){
  for(const h of S.history){
    if(h.arch || h.dl) continue;
    for(const e of h.exercises){
      if(e.k!==k || e.max) continue; /* a tested single is no wave base */
      const work = e.sets.filter(s=>!s.warm && !s.drop);
      if(work.length) return Math.max(...work.map(s=>s.weight));
    }
  }
  return 0;
}
/* the lift's slots in the programs in use - where a wave can live */
function waveSlots(k){
  const live = new Set(activeFolders().map(f=>f.id));
  const out = [];
  for(const tp of S.templates){
    if(!live.has(tp.folderId)) continue;
    for(const e of tp.ex) if(e.k===k) out.push({ tpl:tp, te:e });
  }
  return out;
}
/* the slot a wave sheet is about, or null (the lift's own, older-style wave) */
function waveSlot(ref){
  const te = ref && ref.teId ? slotById(ref.tplId, ref.teId) : null;
  return te && te.k===ref.k ? te : null;
}
/* The wave sheet. With a workout slot (tplId + teId) the wave belongs to that
   slot. Opened for a lift alone (Home's stall card), it picks the lift's slot
   in the main program and lets the lifter choose when there are several; a
   lift in no program gets the older lift-wide wave. */
function openWaveModal(k, tplId, teId, choose){
  const slots = waveSlots(k);
  if(!teId && slots.length){
    const main = mainFolderId();
    const pick = slots.find(x=>x.tpl.folderId===main) || slots[0];
    tplId = pick.tpl.id; teId = pick.te.id;
    choose = slots.length > 1;
  }
  V.waveRef = { k, tplId:tplId||null, teId:teId||null };
  const te = waveSlot(V.waveRef);
  const tpl = te ? S.templates.find(x=>x.id===tplId) : null;
  const wv = (te && te.wave) || S.waves[k] || null;
  /* step defaults to the slot's progression step, then any slot's, else one plate pair */
  let dp = (te && te.dp) || 0;
  if(!dp) for(const tp of S.templates){ const e = tp.ex.find(x=>x.k===k && x.dp); if(e){ dp = e.dp; break; } }
  V.waveForm = wv ? (wv.form==='5431' ? '5431' : '5436') : '5431';
  V.waveStep = wv ? wv.step : (dp || waveSteps()[1]);
  V.waveInc = wv ? (wv.inc || wv.step) : waveSteps()[1];
  /* what the sheet opened with stays on offer, on the list or not */
  V.waveOwn = { waveStep:V.waveStep, waveInc:V.waveInc };
  /* prefill: an active wave shows its own base; a new one auto-fills the
     e1RM-derived suggestion and falls back to the last top set */
  const rec = wv ? 0 : waveRecommend(k);
  const base = wv ? wv.base : (rec || lastTopW(k));
  const recLine = rec ? `<div style="font-size:12px;color:var(--accent-soft);font-weight:600;margin:6px 2px 0">${t('waveRecFrom',{w:wu(rec,true)})}</div>` : '';
  const chooser = choose ? `<div class="ctlrow"><span class="clbl wide">${t('waveSlotQ')}</span>` +
    slots.map(x=>`<button class="rangetog ${x.te.id===teId?'acc':''}" onclick="openWaveModal('${esc(k)}','${x.tpl.id}','${x.te.id}',1)">${esc(x.tpl.name)}</button>`).join('') + `</div>` : '';
  openModal(`<h3>${esc(exName(k))}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="pvsub" style="margin-bottom:10px">${t('waveTitle')}${tpl?' · '+esc(tpl.name):''}${wv?` · W${wv.idx+1} · R${(wv.rounds||0)+1}`:''}</div>
    ${chooser}
    <div class="ctlrow" id="wave-forms"></div>
    <div id="wave-hint" style="font-size:13px;color:var(--dim);line-height:1.5;margin:0 2px 12px"></div>
    <div class="ctlrow">
      <span class="clbl wide">${t('waveBase')}</span>
      <input id="wave-base" type="text" inputmode="decimal" class="nameinput" style="width:110px;text-align:center;font-weight:700"
        value="${base?esc(fmtW(kg2u(base))):''}" placeholder="0" onfocus="this.select()">
      <span style="font-weight:700;color:var(--dim)">${unitL()}</span>
    </div>
    ${recLine}
    <div class="ctlrow" id="wave-steps"></div>
    <div class="ctlrow" id="wave-incs"></div>
    <button class="btn primary" style="margin-top:14px" onclick="saveWave()">${ACT_ICONS.check} ${wv?t('saveDone'):t('waveStart')}</button>
    ${wv?`<button class="btn danger" onclick="stopWave()">${t('waveStop')}</button>`:''}`);
  renderWaveParts();
  setTimeout(()=>{ const i=$('#wave-base'); if(i && !wv) i.focus(); }, 60);
}
/* the parts of the sheet that follow the chips: form, hint, step, round step */
function renderWaveParts(){
  const f = $('#wave-forms');
  if(f) f.innerHTML = `<span class="clbl wide">${t('waveForm')}</span>` + ['5431','5436'].map(x=>
    `<button class="rangetog ${V.waveForm===x?'acc':''}" onclick="V.waveForm='${x}'; renderWaveParts()">${t('wf'+x)}</button>`).join('');
  const h = $('#wave-hint');
  if(h) h.innerHTML = V.waveForm==='5431' ? esc(t('waveHint5431'))
    : esc(t('waveHint')) + `<br><span style="color:var(--ghost)">${esc(t('waveEndHint'))}</span>`;
  const s = $('#wave-steps');
  if(s) s.innerHTML = `<span class="clbl wide">${t('waveStep')}</span>` + waveChips('waveStep');
  const n = $('#wave-incs');
  if(n){
    n.style.display = V.waveForm==='5431' ? '' : 'none';
    n.innerHTML = `<span class="clbl wide">${t('waveInc')}</span>` + waveChips('waveInc');
  }
}
/* the wave's own steps, bigger than double progression's: a deadlift can climb
   7.5 or 10 kg a week (in lb 2.5 to 15). Stored in kg like every weight.
   dpSteps() stays the double-progression list of the editor and the card. */
function waveSteps(){
  return S.unit==='lb' ? [2.5, 5, 10, 15].map(v=>v/LB_PER_KG) : [1.25, 2.5, 5, 7.5, 10];
}
/* one chip row of the sheet (key: 'waveStep' or 'waveInc'): the list, plus the
   value the sheet opened with when it is not on it (a share code, an older
   save, a unit switch) - shown lit as it is, never swapped for a default */
function waveChips(key){
  const own = (V.waveOwn||{})[key];
  const vs = waveSteps();
  if(typeof own==='number' && own>0 && !vs.some(v=>Math.abs(v-own)<.01)) vs.push(own);
  return vs.sort((a,b)=>a-b).map(v=>
    `<button class="rangetog ${Math.abs(V[key]-v)<.01?'acc':''}" onclick="V.${key}=${v}; renderWaveParts()">+${fmtW(kg2u(v))}</button>`).join('');
}
/* the sheet's target: the slot or lift it was opened for (k alone = the lift's own wave) */
function waveTargetRef(k){
  return (V.waveRef && (!k || V.waveRef.k===k)) ? V.waveRef : { k };
}
function saveWave(k){
  const ref = waveTargetRef(k);
  k = ref.k;
  const v = parseNum(($('#wave-base')||{}).value);
  const kg = (!isNaN(v) && v>0) ? Math.min(500, Math.round(u2kg(v)*1e6)/1e6) : 0; /* 230 lb stays 230 lb */
  if(!kg){ toast(t('warmNeedW')); return; }
  const te = waveSlot(ref);
  const prev = (te && te.wave) || S.waves[k] || null;
  /* the WIN bar of a classic wave is the CURRENT-FORM best (recent window), not
     the lifetime record - during a cut or a comeback the wave should reward
     beating who you are now. Editing an active wave keeps its history intact. */
  const series = recentSeries(k);
  const step = Math.round((V.waveStep || waveSteps()[1])*1e6)/1e6; /* micro-kg: 5 lb must stay 5 lb, not 5.0001 */
  const wv = {
    form: V.waveForm || (prev && prev.form) || '5436',
    base:kg, step, inc: Math.round((V.waveInc || step)*1e6)/1e6,
    idx: prev ? prev.idx : 0,
    startBest: prev ? (prev.startBest||0) : (series.length ? Math.max(...series.map(p=>p.v)) : 0),
    started: prev ? (prev.started||Date.now()) : Date.now(),
    rounds: prev ? (prev.rounds||0) : 0
  };
  /* the slot owns it from now on - an older lift-wide wave moves onto it */
  if(te){ te.wave = wv; delete S.waves[k]; }
  else S.waves[k] = wv;
  delete S.stallSnooze[k];
  save(); closeModal(); render(); scheduleCloudSync();
  toast(t('waveOn'));
  /* a new top-set wave on a slot of several sets: offer the back-offs, so the
     sets after the top one follow it */
  if(te && !prev && wv.form==='5431' && !te.bo && (te.s||0) >= 2){
    ask(t('waveBoQ'), t('waveBoYes'), ()=>{
      te.bo = 0.9;
      save(); render(); scheduleCloudSync();
      const xi = S.active ? S.active.exercises.findIndex(e=>e.teId===te.id && !e.adhoc) : -1;
      if(xi >= 0) boReset(xi);
    });
  }
}
function stopWave(k){
  const ref = waveTargetRef(k);
  const te = waveSlot(ref);
  if(te && te.wave) delete te.wave; else delete S.waves[ref.k];
  save(); closeModal(); render(); scheduleCloudSync();
  toast(t('waveOff'));
}

/* ===== double progression (opt-in per exercise): when LAST session's working
   sets all reached the top of the rep range, offer +step on today's weights ===== */
function dpDue(ex){
  if(!ex.dp || isTimeEx(ex.k)) return false;
  if(waveFor(ex)) return false;                            /* the wave owns this lift now */
  if(woIsDeload()) return false;                            /* not on a deload pass */
  if(cbFactor(ex) < 1) return false;                       /* never offer +weight right after a break */
  if(ex.sets.some(s=>s.done || s.w)) return false;         /* already lifting / typed */
  if(!ex.last || !ex.last.sameTpl) return false;           /* borrowed values don't count */
  const p = repsParse(ex.targetReps);
  const top = p.range ? p.hi : p.lo;
  const work = ex.last.sets.filter(s=>!s.warm && !s.drop);
  return work.length > 0 && work.every(s=>s.reps >= top);
}
/* fill every empty working-set weight with its previous load + the step */
function applyDp(xi){
  const ex = S.active.exercises[xi];
  if(!ex || !ex.dp) return;
  let carry = null; /* sets beyond last session's count reuse the previous suggestion */
  const top = boOf(ex) ? topIdx(ex) : -1; /* with back-offs only the top set moves - they follow it */
  ex.sets.forEach((s,si)=>{
    if(s.done || s.warm || s.drop || s.w || (top>=0 && si!==top)) return;
    const g = ghostFor(ex,si);
    const w = g ? ghostW(ex,g) + ex.dp : carry;
    if(w==null) return;
    carry = w;
    s.w = fmtW(kg2u(w)); s.auto = 1;
  });
  save(); render();
}

function htmlWorkout(){
  if(!S.active){ V.screen='home'; return htmlHome(); }
  const dl = woIsDeload();
  let h = '<div style="height:8px"></div>';
  if(dl){
    const d = dlActive();
    const pct = S.active.dlp || (d&&d.pct) || DL_FACTOR, vol = S.active.dlv || (d&&d.vol) || 1;
    h += `<div class="dlbar">${t('dlWoBar',{p:Math.round(pct*100)})}${vol<1?' · '+t('dlWoBarVol'):''}</div>`;
  }
  /* this-session completion order numbers */
  const doneOrder = {};
  S.active.exercises.filter(e=>e.doneAt).sort((a,b)=>a.doneAt-b.doneAt).forEach((e,i)=>{ doneOrder[e.id]=i+1; });
  /* outline the exercise being worked on: the one last logged (if unfinished), else the first unfinished;
     when it belongs to a superset, outline the whole linked group */
  const curEx = S.active.exercises.find(e=>e.id===S.active.curEx);
  const activeId = (curEx && !exFullyDone(curEx)) ? curEx.id : (S.active.exercises.find(e=>!exFullyDone(e))||{}).id;
  const outlined = new Set(activeId ? [activeId] : []);
  const actIdx = S.active.exercises.findIndex(e=>e.id===activeId);
  if(actIdx>=0){ const [ga,gb] = ssGroup(actIdx); for(let j=ga;j<=gb;j++) outlined.add(S.active.exercises[j].id); }
  const tip = tipNow();
  h += S.active.exercises.map((ex,xi)=>{
    /* ghost suggestion: an extra exercise from LAST session, faded and inert -
       tap to bring it into today's workout, ignore it and it's gone next time */
    if(ex.ghost) return `<div class="card ghostex">
      <div class="ginfo" onclick="activateGhost(${xi})">
        <div class="gname">+ ${esc(ex.name)}</div>
        <div class="gsub">${t('ghostExHint')}</div>
      </div>
      <button class="gx" onclick="dismissGhostEx(${xi})" aria-label="dismiss">✕</button>
    </div>`;
    const tm = isTimeEx(ex.k), bw = isBwEx(ex.k);
    const mx = !!ex.max; /* a max test card: attempt rows, no planning chips */
    /* progression ladder chip: current level, taps open the level sheet */
    const lte = (!ex.adhoc && ex.tplId) ? tplEntryFor(ex) : null;
    const lvlL = lvlsOf(lte);
    /* a finished warmup block folds away (stats never counted it) - the W
       button peeks it back open; history always keeps the full picture */
    const warmDone = ex.sets.some(s=>s.warm) && ex.sets.every(s=>!s.warm || s.done);
    const warmHide = warmDone && !ex.warmShow;
    const firstNotDone = ex.sets.findIndex(s=>!s.done); /* -1 = all done */
    const wcol = bw ? t('woAddCol') : unitL();
    /* pair-of-dumbbells toggle lives right in the column header - one tap, no menus */
    const x2chip = hasX2(ex)
      ? ` <button class="x2chip${isX2(ex)?' on':''}" onclick="toggleX2(${xi})" aria-label="${t('x2Label')}" aria-pressed="${isX2(ex)}">×2</button>` : '';
    /* machine starting weight: enter it once, then log only the plates YOU add */
    const baseChip = hasBase(ex)
      ? ` <button class="x2chip${ex.base?' on':''}" onclick="openBaseEdit(${xi})" aria-label="${t('baseLabel')}">+${ex.base?fmtW(kg2u(ex.base)):unitL()}</button>` : '';
    /* the D column exists only while it's needed (D+ enabled or drop rows present) -
       otherwise the grid is 5 columns and the check button sits flush at the edge */
    const dropCol = !mx && (!!ex.dropUi || ex.sets.some(s=>s.drop));
    const gcls = dropCol ? 'setgrid' : 'setgrid nod';
    const hdr = `<div class="${gcls} hdr"><div>${t('woSet')}</div><div>${mx?t('maxPlanCol'):t('woPrev')}</div>
      <div>${wcol}${x2chip}${baseChip}</div><div>${mx ? (ex.sets.some(s=>s.warm) && !warmHide ? t('woReps') : '') : tm?t('woSec'):t('woReps')}</div><div>${ACT_ICONS.check}</div>${dropCol?'<div></div>':''}</div>`;
    let workNum = 0;
    const plan = planSets(ex); /* rows past it are extra today, see todayLine */
    const approx = ex.last && !ex.last.sameTpl ? '* ' : ''; /* values borrowed from another workout */
    const rows = ex.sets.map((s,si)=>{
      /* folded warmup rows vanish - except the one the rest bar hangs under */
      if(warmHide && s.warm && !(S.active.rest && S.active.rest.key===xi+'-'+si)) return '';
      if(mx && !s.warm) return maxRowHtml(ex, xi, si, firstNotDone, gcls);
      const g = ghostFor(ex,si);
      const prevTxt = g ? approx + ghostText({ weight:ghostW(ex,g), reps:g.reps }, tm, bw) : '—';
      if(!s.warm && !s.drop) workNum++;
      const extra = plan!=null && !s.warm && !s.drop && workNum > plan;
      const label = s.warm ? 'W' : s.drop ? 'D' : s.fail ? 'F' : String(workNum);
      const chkCls = (s.done ? 'done' : '')
                   + (V.lastDone===xi+'-'+si ? ' pop' : '');
      const restHere = S.active.rest && S.active.rest.key===xi+'-'+si && s.done;
      /* D+ hidden by default (small target, easy to fat-finger) - the exercise menu
         turns it on per block; an existing drop row always keeps its remove button */
      const rowBtn = !dropCol ? ''
        : s.drop ? `<button class="dropbtn del" onclick="removeDrop(${xi},${si})">✕</button>`
        : ex.dropUi ? `<button class="dropbtn" onclick="addDrop(${xi},${si})">D+</button>`
        : '<div></div>';
      /* the program's plan first (a back-off off the top set, the wave's week), then last time */
      const pl = planFor(ex, si);
      const c = (g || pl) ? null : carryFor(ex, si);
      const wph = (pl && !isNaN(pl.w)) ? fmtW(pl.w) : g ? wu(sugW(ex, s.warm, ghostW(ex,g))) : (c && !isNaN(c.w)) ? fmtW(c.w) : (bw ? '+' : unitL());
      const rph = (pl && !isNaN(pl.r)) ? pl.r : g ? g.reps : (c && !isNaN(c.r)) ? c.r : (tm?'s':'×');
      const isCur = si === firstNotDone;                          /* the set to do now */
      const isLocked = firstNotDone!==-1 && !s.done && !isCur;    /* later sets: ✓ waits its turn */
      /* the rest bar is a SIBLING of the row, not a child - otherwise the done
         row's green background stretches around the timer and the row looks
         inflated. It still anchors visually right under the set it follows. */
      return `<div class="setrow-wrap ${s.done?'done':''}${V.lastDone===xi+'-'+si?' justdone':''} ${s.drop?'droprow':''} ${isLocked?'locked':''}">
        <div class="${gcls}">
          <button class="setnum ${s.warm?'warm':''} ${s.drop?'dropn':''} ${s.fail?'failn':''}${extra?' xtra':''}" onclick="toggleWarm(${xi},${si})">${label}</button>
          <div class="prev">${prevTxt}</div>
          <input type="text" inputmode="decimal" id="w-${xi}-${si}" placeholder="${wph}" value="${esc(s.w)}"${(pl && !isNaN(pl.w))?' class="plan"':''}
            ${s.done?'disabled':''} oninput="onSetInput(${xi},${si},'w',this.value)">
          <input type="text" inputmode="numeric" id="r-${xi}-${si}" placeholder="${rph}" value="${esc(s.r)}"${(pl && !isNaN(pl.r))?' class="plan"':''}
            ${s.done?'disabled':''} oninput="onSetInput(${xi},${si},'r',this.value)">
          <button class="checkbtn ${chkCls}${isCur?' cur':''}" onclick="${hapClick(`toggleSet(${xi},${si})`)}">${ACT_ICONS.check}${hapLabel(`toggleSet(${xi},${si})`)}</button>
          ${rowBtn}
        </div>
      </div>${restHere ? restBarHtml() : ''}`;
    }).join('');
    const bwPh = latestBw()!=null ? fmtW(kg2u(latestBw())) : '';
    const bwField = bw ? `<div class="bwline">
      <span class="bwlbl" onclick="document.getElementById('bw-${xi}').focus()">${ACT_ICONS.scale} ${t('woBwCol')}</span>
      <div class="bwstepper">
        <button class="bwstep" onclick="stepBw(${xi},-0.1)" aria-label="-0.1">▾</button>
        <input type="text" inputmode="decimal" class="bwinput" id="bw-${xi}" placeholder="${bwPh}"
          value="${ex.bw!=null?esc(fmtW(kg2u(ex.bw))):''}" oninput="onBwInput(${xi},this.value)">
        <button class="bwstep" onclick="stepBw(${xi},0.1)" aria-label="+0.1">▴</button>
      </div>
      <span class="bwu">${unitL()}</span><span class="bwhint">${t('woBwHint')}</span></div>` : '';
    const notLast = xi < S.active.exercises.length-1;
    const ssConn = (ex.ss && notLast) ? `<div class="ssline">${ACT_ICONS.link} ${t('superset')}</div>` : '';
    const isAlt = ex.k !== ex.baseK;
    const statusBadge = doneOrder[ex.id] ? `<span class="ordbadge" title="${t('woOrderHint')}">${doneOrder[ex.id]}</span>`
      : (ex.prevOrder ? `<span class="ordbadge last" title="${t('woPrevOrderHint')}">${ex.prevOrder}</span>` : '');
    return `<div class="card${isAlt?' altcard':''}${mx?' maxcard':''}${doneOrder[ex.id]?' exdone':''}${outlined.has(ex.id)?' excur':''}">
      <div class="exhead">
        <div class="exname" onclick="openExDetailByKey('${esc(ex.k)}')">${esc(ex.name)}</div>
        ${mx?`<span class="maxchip">${t('maxBadge')}</span>`:''}
        ${statusBadge}
        ${(!tm && !dl && !mx && waveFor(ex) && !exFullyDone(ex))?(w=>{const wt=waveTarget(w);
          return `<button class="dpchip" onclick="applyWave(${xi})" title="${t('waveChipHint')}">W${w.idx+1} ${fmtW(kg2u(wt.w))}×${wt.r}</button>`;})(waveFor(ex)):''}
        ${dpDue(ex)?`<button class="dpchip" onclick="applyDp(${xi})" title="${t('dpChipHint')}">+${fmtW(kg2u(ex.dp))}</button>`:''}
        ${lvlL?`<button class="dpchip" onclick="openLvlSheet(${xi})" title="${t('lvlSheetTitle')}">L${(lte.lvl||0)+1}/${lvlL.length}</button>`:''}
        ${mx?'':`<div class="extarget" onclick="openTargetEdit(${xi})">${ex.targetSets}×${ex.targetReps}${tm?'s':''}</div>`}
        ${(tm||bw)?'':`<button class="minibtn warm${warmDone ? (ex.warmShow?' on':'') : (ex.sets.some(s=>s.warm&&!s.done)?' on':'')}" onclick="${warmDone?`toggleWarmShow(${xi})`:`autoWarmup(${xi})`}" aria-label="${t('warmBtn')}">W</button>`}
        <button class="minibtn${isAlt||ex.ss?' acc':''}" onclick="openExMenu(${xi})" aria-label="menu">${ACT_ICONS.more}</button>
      </div>
      ${isAlt?`<div class="altbar" onclick="swapExercise(${xi},'${esc(ex.baseK)}')">${ACT_ICONS.swap}<span>${t('woAltBack')} ${esc(exName(ex.baseK))}</span></div>`:''}
      ${(!dl && !ex.ghost && cbFactor(ex)<1) ? `<div class="cbnote">${t('cbNote',{p:Math.round(cbFactor(ex)*100)})}</div>` : ''}
      ${(ex.pnote && !ex.notePerm) ? `<div class="pnote">${ACT_ICONS.pin} ${esc(ex.pnote)}</div>` : ''}
      ${ex.last && ex.last.note ? `<div class="lastnote">${ACT_ICONS.note} <span>${esc(ex.last.note)}</span></div>` : ''}
      ${mx ? maxInfoHtml(ex) : !(ex.noteOpen || ex.note || ex.notePerm) ? '' : `<div class="noterow">
        <input class="exnote${ex.notePerm?' perm':''}" id="note-${xi}" placeholder="${ex.notePerm?t('woNotePerm'):t('woNoteSess')}"
          value="${esc(ex.notePerm?(ex.pnote||''):ex.note)}"
          oninput="${ex.notePerm?`setPnote(${xi},this.value)`:`onNoteInput(${xi},this.value)`}">
        <button class="noteperm${ex.notePerm?' on':''}" onclick="toggleNoteMode(${xi})" aria-label="${t('woNotePermToggle')}">${ACT_ICONS.pin}</button>
      </div>`}
      ${bwField}${hdr}${tip && tip.xi===xi ? tipHtml(tip.id) : ''}${rows}
      <div class="setctl">
        <button onclick="addSet(${xi})">${mx?t('maxAdd'):t('woAddSet')}</button>
        <button onclick="removeSet(${xi})">${mx?t('maxRemove'):t('woRemoveSet')}</button>
        ${mx?'':`<button class="notebtn${(ex.note || (ex.notePerm && ex.pnote))?' on':''}" onclick="openNote(${xi})" aria-label="${t('woNoteBtn')}">${ACT_ICONS.note}</button>`}
      </div>${todayLine(ex, xi)}
    </div>${ssConn}`;
  }).join('');
  V.lastDone = null; /* pop animation plays once */
  h += `<button class="addexbtn" onclick="addWorkoutEx()">+ ${t('woAddEx')}</button>`;
  return h;
}
/* ===== machine starting weight: tap the "+kg" chip in the KG column header =====
   The machine's empty/starting weight is entered ONCE and remembered on the
   template slot; from then on the weight column takes only the plates YOU add,
   while records, charts and totals count base + added. */
function openBaseEdit(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  openModal(`<h3>${esc(ex.name)}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="pvsub" style="margin-bottom:12px">${t('baseLabel')}</div>
    <div style="display:flex;align-items:center;gap:10px">
      <input id="base-in" type="text" inputmode="decimal" class="nameinput" style="flex:1;text-align:center;font-weight:700;font-size:18px"
        value="${ex.base?esc(fmtW(kg2u(ex.base))):''}" placeholder="0" onfocus="this.select()" oninput="updBaseSum(${xi})">
      <span style="font-weight:700;color:var(--dim)">${unitL()}</span>
    </div>
    <div class="sumline" id="base-sum">${baseSumTxt(xi, kg2u(ex.base))}</div>
    <div style="font-size:12px;color:var(--dim);line-height:1.5;margin-top:8px">${t('baseHint')}</div>
    <button class="btn primary" style="margin-top:14px" onclick="saveBase(${xi})">${ACT_ICONS.check} ${t('saveDone')}</button>`);
  setTimeout(()=>{ const i=$('#base-in'); if(i) i.focus(); }, 60);
}
function baseKg(v){ const n = parseNum(v); return n>0 ? Math.min(500, Math.round(u2kg(n)*1e6)/1e6) : 0; } /* 45 lb stays 45 lb */
/* what the starting weight does, live under the field: added to the next set's
   weight as the card will show it, or to an example while there is none */
function baseSumTxt(xi, v){
  const ex = S.active && S.active.exercises[xi];
  const base = baseKg(v);
  if(!ex || !base) return '';
  const work = workSets(ex), s = work.find(x=>!x.done) || work[work.length-1];
  const w = s ? setNow({ ...ex, base }, ex.sets.indexOf(s)).w : NaN;
  if(w > 0) return loadSumTxt(ex.k, kg2u(base), w);
  const eg = (exInfo(ex.k)||{}).pl ? [80,180] : [40,90];
  return t('sumEg', { x:loadSumTxt(ex.k, kg2u(base), eg[S.unit==='lb' ? 1 : 0]) });
}
function updBaseSum(xi){
  const el = $('#base-sum');
  if(el) el.textContent = baseSumTxt(xi, $('#base-in').value);
}
function saveBase(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const kg = baseKg(($('#base-in')||{}).value);
  const had = ex.base > 0;
  if(kg) ex.base = kg; else delete ex.base;
  /* remembered per MACHINE (0 = switched off on purpose - history stops suggesting it) */
  if(!S.mbase) S.mbase = {};
  S.mbase[ex.k] = kg;
  S.tips.base = 1; /* the sheet said what it is */
  /* the template slot mirrors it only while it points at this same exercise -
     saving while performing an alternative must not touch the planned machine */
  const te = tplEntryFor(ex);
  if(te && te.k===ex.k){ if(kg) te.base = kg; else delete te.base; }
  save(); closeModal(); render(); scheduleCloudSync();
  if(kg && !had) askOld(ex, 'mb');
}

/* ===== quick sets x reps editor: tap the "3x10" chip on a workout card =====
   Changes apply to this session AND (for template exercises) the template. */
function tplEntryFor(ex){
  /* a session-only addition has no slot - a duplicate of a template lift added
     for today must never edit that lift's slot through the key fallback */
  if(!ex || ex.adhoc || !S.active) return null;
  const tpl = S.templates.find(t=>t.id===S.active.tplId);
  if(!tpl) return null;
  /* its own slot and no other: when that one is deleted in the editor, the card
     must not edit another slot of the same lift. Only a session started before
     cards knew their slot goes by the lift. */
  return tpl.ex.find(e=>ex.teId ? e.id===ex.teId : e.k===ex.baseK) || null;
}
/* ===== today and the program =====
   A change made in a workout is for today: + Set, − Set, an added exercise. A
   quiet line on the card says so and its one button keeps the change for next
   time. Nothing is stored: the card is compared with its slot on every draw, so
   the line is right after a reload or Continue and goes by itself when the
   extra set does. */
const MAX_SETS = 12; /* the most work sets a slot plans, here and in the editor */
function workSets(ex){ return ex.sets.filter(s=>!s.warm && !s.drop); }
/* a deload pass with half sets plans its own count - the program's is not
   compared with it and not written from it. Pinned when the workout started,
   like the pass's load. */
function woHalfSets(){ return woIsDeload() && (S.active.dlv || (dlActive()||{}).vol || 1) < 1; }
/* how many work sets the program plans for a card; null when there is nothing
   to compare with: an added exercise, a max test, a slot that is gone, a
   half-sets deload pass */
function planSets(ex){
  if(ex.ghost || ex.max || woHalfSets()) return null;
  const n = parseInt((tplEntryFor(ex)||{}).s, 10);
  return n > 0 ? n : null;
}
function todayLine(ex, xi){
  let txt = '', keep = '';
  if(ex.adhoc){
    if(ex.ghost || ex.max || !S.templates.some(d=>d.id===S.active.tplId)) return '';
    txt = t('addedToday'); keep = `pinToTpl(${xi})`;
  }else{
    const plan = planSets(ex), n = workSets(ex).length;
    if(plan==null || n===plan) return '';
    const d = Math.abs(n - plan);
    txt = t((n > plan ? 'extraSet' : 'fewerSet') + (d===1 ? '1' : 'N'), { n:d });
    if(Math.min(MAX_SETS, n) !== plan) keep = `keepSets(${xi})`;
  }
  return `<div class="todayline"><span>${txt}</span>${keep ? `<button onclick="${keep}">${t('keepBtn')}</button>` : ''}</div>`;
}
/* "Keep" on a set more or less: the card's count becomes the slot's */
function keepSets(xi){
  const ex = S.active && S.active.exercises[xi];
  const te = ex && planSets(ex)!=null ? tplEntryFor(ex) : null;
  if(!te) return;
  const tplId = S.active.tplId, was = te.s, target = ex.targetSets;
  te.s = ex.targetSets = Math.max(1, Math.min(MAX_SETS, workSets(ex).length));
  save(); render(); scheduleCloudSync();
  undoToast(keptTxt(tplId, te), ()=>{
    const cur = slotById(tplId, te.id);
    if(cur) cur.s = was;
    ex.targetSets = target;
    scheduleCloudSync();
  });
}
/* "Upper A: 4 sets of Dumbbell Row from now on" */
function keptTxt(tplId, te){
  return t(te.s===1 ? 'keptSet1' : 'keptSetN', { w:(S.templates.find(d=>d.id===tplId)||{}).name||'', n:te.s, e:exName(te.k, te.n) });
}
function syncTargetToTpl(ex){
  if(ex.adhoc) return;
  const te = tplEntryFor(ex);
  if(!te) return;
  te.r = ex.targetReps;
  if(!woHalfSets()) te.s = ex.targetSets;
}
function openTargetEdit(xi){ V.tgtXi = xi; renderTargetEdit(); }
function renderTargetEdit(){
  const xi = V.tgtXi;
  const ex = S.active && S.active.exercises[xi];
  if(!ex) return;
  const tm = isTimeEx(ex.k);
  const p = repsParse(ex.targetReps);
  const rnum = (which,val)=>`<div class="numfield">
    <button onclick="wtReps(${xi},'${which}',-1)">−</button><span class="val">${val}</span>
    <button onclick="wtReps(${xi},'${which}',1)">+</button></div>`;
  const repsCtl = p.range
    ? rnum('lo',p.lo) + `<span class="rgdash">-</span>` + rnum('hi',p.hi)
    : rnum('single',p.lo);
  const persists = !ex.adhoc && !!tplEntryFor(ex);
  openModal(`<h3>${esc(ex.name)}<button class="x" onclick="closeModal()">✕</button></h3>
    <div class="ctlrow">
      <span class="clbl">${t('daySets')}</span>
      <div class="numfield">
        <button onclick="wtSets(${xi},-1)">−</button><span class="val">${ex.targetSets}</span>
        <button onclick="wtSets(${xi},1)">+</button>
      </div>
    </div>
    <div class="ctlrow repsrow">
      <span class="clbl">${tm?t('daySec'):t('dayReps')}</span>
      ${repsCtl}
      <button class="rangetog ${p.range?'acc':''}" onclick="wtRangeTog(${xi})">${t('repsRangeTog')}</button>
    </div>
    ${tm?'':`<div class="ctlrow">
      <span class="clbl wide">${t('dpLabel')}</span>
      ${dpSteps().map(v=>`<button class="rangetog ${Math.abs((ex.dp||0)-v)<.01?'acc':''}" onclick="wtDp(${xi},${v})">+${fmtW(kg2u(v))}</button>`).join('')}
      <button class="rangetog ${ex.dp?'':'acc'}" onclick="wtDp(${xi},0)">—</button>
    </div>
    <div style="font-size:12px;color:var(--ghost);line-height:1.5;margin-top:8px">${t('dpHint')}</div>`}
    ${persists?`<div style="font-size:12px;color:var(--ghost);margin-top:12px">${t('tgtHint')}</div>`:''}
    <button class="btn primary" style="margin-top:14px" onclick="closeModal()">${ACT_ICONS.check} ${t('saveDone')}</button>`);
}
/* progression step options in the display unit (stored in kg) */
function dpSteps(){
  return S.unit==='lb' ? [2.5/LB_PER_KG, 5/LB_PER_KG] : [1.25, 2.5, 5];
}
function wtDp(xi, v){
  const ex = S.active && S.active.exercises[xi];
  if(!ex) return;
  if(v>0) ex.dp = Math.round(v*1000)/1000; else delete ex.dp;
  const te = tplEntryFor(ex);
  if(te && !ex.adhoc){ if(ex.dp) te.dp = ex.dp; else delete te.dp; }
  save(); render(); renderTargetEdit();
}
/* the plan's number, and the card follows it: up, it has at least that many work
   sets (a set added today counts as one of them); down, at most that many */
function wtSets(xi,d){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const n = ex.targetSets + d;
  if(n<1 || n>MAX_SETS) return;
  if(d>0) while(workSets(ex).length < n) ex.sets.push(newSet());
  else{
    /* WORK sets go from the end - a trailing drop row is not a set of the target;
       a drop row planned after one now follows the set before it */
    const gone = workSets(ex).slice(n);
    if(gone.some(s=>s.done)){ toast(t('woRemoveDone')); return; }
    ex.sets = ex.sets.filter(s=>!gone.includes(s));
  }
  ex.targetSets = n;
  updateExDone(ex); syncTargetToTpl(ex);
  save(); render(); renderTargetEdit();
}
function wtReps(xi,which,dir){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const c = repsCfg(ex.k);
  const cl = n=>Math.max(c.min, Math.min(c.max, n));
  const p = repsParse(ex.targetReps);
  const d = dir*c.step;
  const rng = (lo,hi)=> lo===hi ? String(lo) : lo+'-'+hi;
  if(which==='single') ex.targetReps = String(cl(p.lo+d));
  else if(which==='lo'){ const lo=cl(p.lo+d); ex.targetReps = rng(lo, Math.max(lo,p.hi)); }
  else{ const hi=cl(p.hi+d); ex.targetReps = rng(Math.min(p.lo,hi), hi); }
  syncTargetToTpl(ex);
  save(); render(); renderTargetEdit();
}
function wtRangeTog(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const c = repsCfg(ex.k);
  const p = repsParse(ex.targetReps);
  ex.targetReps = p.range ? String(p.lo) : p.lo+'-'+Math.min(c.max, p.lo+c.add);
  syncTargetToTpl(ex);
  save(); render(); renderTargetEdit();
}
/* wake a ghost suggestion into a real exercise for this session */
function activateGhost(xi){
  const ex = S.active.exercises[xi];
  if(!ex || !ex.ghost) return;
  delete ex.ghost;
  save(); render();
}
/* hide a ghost for this session (it only returns if it gets logged again) */
function dismissGhostEx(xi){
  const ex = S.active.exercises[xi];
  if(!ex || !ex.ghost) return;
  S.active.exercises.splice(xi, 1);
  const r = S.active.rest;
  if(r){
    const [rx, rs] = r.key.split('-').map(Number);
    if(rx > xi) r.key = (rx-1)+'-'+rs;
    else if(rx === xi) S.active.rest = null;
  }
  save(); render();
}
/* "Keep" on an added exercise: it becomes a slot of the workout, with the sets
   on the card and everything set up on it */
function pinToTpl(xi){
  const ex = S.active.exercises[xi];
  const tpl = S.templates.find(d=>d.id===S.active.tplId);
  if(!ex || !tpl) return;
  const was = { adhoc:ex.adhoc, teId:ex.teId, targetSets:ex.targetSets, baseK:ex.baseK, alts:ex.alts };
  /* the lift on the card is the one kept; what it was swapped from stays an alternative */
  const alts = [...new Set([ex.baseK].concat(ex.alts||[]))].filter(k=>k && k!==ex.k);
  /* always its own slot - duplicating a template exercise (or one of its
     alternatives) on purpose is a valid plan, e.g. a second bench slot */
  const te = { id:uid(), k:ex.k,
    s:Math.max(1, Math.min(MAX_SETS, workSets(ex).length || 3)),
    r:String(ex.targetReps||'10'), ...(alts.length?{alts}:{}), ...(ex.pnote?{pnote:ex.pnote}:{}),
    ...(isX2(ex)?{x2:true}:{}), ...(ex.base>0?{base:ex.base}:{}), ...(ex.dp?{dp:ex.dp}:{}), ...(ex.bo?{bo:ex.bo}:{}) };
  tidySS(tpl);
  tpl.ex.push(te);
  Object.assign(ex, { adhoc:false, teId:te.id, targetSets:te.s, baseK:ex.k, alts:alts.slice() });
  save(); render(); scheduleCloudSync();
  undoToast(keptTxt(tpl.id, te), ()=>{
    const d = S.templates.find(x=>x.id===tpl.id);
    if(d) d.ex = d.ex.filter(e=>e.id!==te.id);
    Object.assign(ex, was);
    scheduleCloudSync();
  });
}
/* add an exercise to THIS session only - the template is left untouched */
function addWorkoutEx(){
  openPicker(info=>{
    if(!S.active){ closeModal(); return; }
    const reps = isTimeEx(info.id) ? '30' : '10';
    const nx = buildActiveEx(info.id, exName(info.id), 3, reps, false, S.active.tplId, [], '');
    nx.adhoc = true; /* not part of the template, until Keep on its card (todayLine) */
    S.active.exercises.push(nx);
    closeModal(); save(); render();
    const cards = document.querySelectorAll('#screen .card');
    const last = cards[cards.length-1];
    if(last) last.scrollIntoView({ behavior:'smooth', block:'center' });
    openTargetEdit(S.active.exercises.length-1); /* set sets x reps right away, no silent defaults */
  });
}
/* ======================= MAX TEST =======================
   A one-rep max attempted inside a workout: on the deload day before the light
   work, at the end of a session, or as a session of its own. The card is
   session-only (adhoc) and flagged max. Its rows after the warm-ups are
   attempts - singles logged made or missed with their own clock time, 4 min
   rest between them (NSCA: 3-5 min). History keeps it as an entry with max:1,
   which isRecordEntry lets into the records even on a deload pass and every
   training reader keeps out. Evidence and caveats: docs/RESEARCH-TRAINING.md,
   section 7. */

/* which attempt a row is (0-based), counting past the warm-up rows */
function attemptNo(ex, si){
  let n = 0;
  for(let i=0; i<si; i++) if(!ex.sets[i].warm) n++;
  return n;
}
/* the attempts a meet lifter would pick from what the lift shows NOW: an opener
   near 92% (a weight you could triple on a bad day), a read near 97%, and a
   third that is a new best - at least 101% and always one plate step above the
   estimate. In the display unit, as the ADDED load the card logs (body weight
   and machine base off, per hand for a dumbbell pair), snapped to the plate
   step. No real estimate - under three recent sessions and no recent test -
   means no suggestion: the lifter types the weights. */
function maxPlan(ex){
  if(!ex || isTimeEx(ex.k)) return [];
  const k = ex.k;
  const recentTest = maxTests(k).some(x=>x.best>0 && Date.now()-new Date(x.date).getTime() <= 90*864e5);
  if(recentSeries(k).length < 3 && !recentTest) return [];
  const E = kg2u(currentE1rm(k));
  if(!(E > 0)) return [];
  const su = stepU(), mul = isX2(ex) ? 2 : 1;
  const addU = kg2u((isBwEx(k) ? (ex.bw||0) : 0) + (ex.base||0));
  const load = p => (E*p - addU)/mul;
  const snap = x => Math.round(x/su + 1e-9)*su;
  const a1 = snap(load(0.92));
  const a2 = Math.max(snap(load(0.97)), a1 + su);
  const a3 = Math.max(snap(load(1.01)), (Math.floor(load(1)/su + 1e-9) + 1)*su, a2 + su);
  const out = [a1, a2, a3].map(x=>Math.round(x*100)/100);
  /* below zero would be assistance on a machine nobody described */
  return out.every(x=>x > 0 || (x===0 && isBwEx(k))) ? out : [];
}
function buildMaxEx(k, src){
  const mx = buildActiveEx(k, exName(k), 3, '1', false, S.active.tplId, [], '', 240);
  mx.max = true;
  mx.adhoc = true;      /* session-only: never touches a template slot */
  mx.last = null;       /* no ghosts - the suggestions come from maxPlan */
  mx.prevOrder = 0;
  if(src){
    if(isBwEx(k) && src.bw!=null) mx.bw = src.bw;
    if(isX2(src)) mx.x2 = true;
  }
  return mx;
}
function scrollToCard(i){
  const card = document.querySelectorAll('#screen .card')[i];
  if(card && card.scrollIntoView) card.scrollIntoView({ behavior:'smooth', block:'center' });
}
/* put a max card for lift k at index `at` - one per lift per session */
function insertMaxCard(k, at, src){
  const exs = S.active.exercises;
  const had = exs.findIndex(e=>e.max && e.k===k);
  if(had >= 0){ toast(t('maxHere')); scrollToCard(had); return; }
  exs.splice(at, 0, buildMaxEx(k, src));
  const r = S.active.rest;
  if(r){                                   /* a running rest clock stays on its own exercise */
    const [rx, rs] = r.key.split('-').map(Number);
    if(rx >= at) r.key = (rx+1)+'-'+rs;
  }
  S.active.curEx = exs[at].id;
  save(); render();
  scrollToCard(at);
}
/* from a workout card's menu: the test goes right above that lift - the usual
   deload-day order is test first, then the light work - and above its whole
   superset group, so a linked pair is never split */
function addMaxCard(xi){
  const src = S.active && S.active.exercises[xi];
  if(!src || src.ghost || src.max || isTimeEx(src.k)) return;
  insertMaxCard(src.k, ssGroup(xi)[0], src);
}
/* from an exercise screen: join the running workout (above that lift, or at the
   end when the workout does not have it), or open a session of its own */
function openMaxTest(k){
  closeModal();
  if(isTimeEx(k)) return;
  if(S.active){
    const xi = S.active.exercises.findIndex(e=>e.k===k && !e.ghost && !e.max);
    if(xi >= 0) insertMaxCard(k, ssGroup(xi)[0], S.active.exercises[xi]);
    else insertMaxCard(k, S.active.exercises.length, null);
  }else{
    S.active = { tplId:null, name:t('maxSess'), startedAt:new Date().toISOString(), rest:null, dl:0, exercises:[] };
    S.active.exercises.push(buildMaxEx(k, null));
    S.active.curEx = S.active.exercises[0].id;
    save();
  }
  go('workout');
}
/* ✓ made or ✕ missed on an attempt row. A fresh row logs through toggleSet
   (the plan's weight when none was typed, the rest clock, the order); on a
   logged row the OTHER button corrects the call and the SAME button takes the
   attempt back - the latest one only, like any set. */
function markAttempt(xi, si, made){
  const ex = S.active && S.active.exercises[xi];
  const s = ex && ex.sets[si];
  if(!s || !ex.max || s.warm) return;
  if(s.done){
    if(!s.fail === made){
      if(ex.sets.slice(si+1).some(x=>x.done)) return;
      s.done = false; s.fail = false; s.r = ''; delete s.at;
      updateExDone(ex);
    }else{
      s.fail = !made; s.r = made ? '1' : '0';
    }
    save(); render();
    return;
  }
  s.r = made ? '1' : '0';
  s.fail = !made;
  toggleSet(xi, si);
  if(!s.done){ s.r = ''; s.fail = false; } /* refused (no weight to log) - the row stays as it was */
}
/* one attempt row: its number, what it is (the plan's share of the estimate
   before, the clock time after), the weight, then ✕ missed and ✓ made */
function maxRowHtml(ex, xi, si, firstNotDone, gcls){
  const s = ex.sets[si];
  const n = attemptNo(ex, si);
  const plan = maxPlan(ex);
  const p = plan[n];
  const E = plan.length ? kg2u(currentE1rm(ex.k)) : 0;
  const addU = kg2u((isBwEx(ex.k) ? (ex.bw||0) : 0) + (ex.base||0));
  const pct = (p!=null && E>0) ? Math.round((p*(isX2(ex)?2:1) + addU)/E*100) + '%' : '—';
  const info = (s.done && s.at) ? fmtClock(new Date(s.at).toISOString()) : pct;
  const isCur = si === firstNotDone;
  const isLocked = firstNotDone!==-1 && !s.done && !isCur;
  const miss = s.done && s.fail, made = s.done && !s.fail;
  const pop = V.lastDone===xi+'-'+si ? ' pop' : '';
  const restHere = S.active.rest && S.active.rest.key===xi+'-'+si;
  return `<div class="setrow-wrap ${s.done?'done':''} ${miss?'miss':''} ${isLocked?'locked':''}">
    <div class="${gcls}">
      <div class="setnum attnum">A${n+1}</div>
      <div class="prev">${info}</div>
      <input type="text" inputmode="decimal" id="w-${xi}-${si}" placeholder="${p!=null?fmtW(p):(isBwEx(ex.k)?'+':unitL())}" value="${esc(s.w)}"
        ${s.done?'disabled':''} oninput="onSetInput(${xi},${si},'w',this.value)">
      <button class="missbtn${miss?' on':''}" onclick="${hapClick(`markAttempt(${xi},${si},false)`)}" aria-label="${t('maxMiss')}">✕${hapLabel(`markAttempt(${xi},${si},false)`)}</button>
      <button class="checkbtn${made?' done'+pop:''}${isCur?' cur':''}" onclick="${hapClick(`markAttempt(${xi},${si},true)`)}">${ACT_ICONS.check}${hapLabel(`markAttempt(${xi},${si},true)`)}</button>
    </div>
  </div>${restHere ? restBarHtml() : ''}`;
}
/* the line under a max card's name: the best tested single and today's training
   estimate, plus - until the first row is logged - how the card works */
function maxInfoHtml(ex){
  const best = Math.max(0, ...maxTests(ex.k).map(x=>x.best));
  const est = Math.max(0, ...recentSeries(ex.k).map(p=>p.v));
  const bits = [];
  if(best) bits.push(`${t('maxTested')} <b>${wu(best,true)}</b>`);
  if(est) bits.push(`${t('metric1RM')} <b>${wu(Math.round(est*10)/10,true)}</b>`);
  const fresh = !ex.sets.some(s=>s.done);
  return `<div class="maxinfo">${bits.join(' · ')}${fresh?`<span class="hint">${t('maxHint')}</span>`:''}</div>`;
}
function restBarHtml(){
  const r = S.active.rest;
  const el = (Date.now()-r.at)/1000;
  const rrst = `<button class="rrst" onclick="event.stopPropagation();resetRest()" aria-label="${t('rrstLabel')}">${ACT_ICONS.restore}</button>`;
  if(!r.tgt) return `<div class="restbar" id="restbar" onclick="dismissRest()">
    <span class="rsp"></span>
    <span class="mid"><span class="pulse"></span>
      <span class="tm" id="rest-time">${t('restLabel')} ${fmtTime(el)}</span></span>
    ${rrst}
  </div>`;
  const done = el >= r.tgt;
  return `<div class="restbar target${done?' done':''}" id="restbar" onclick="dismissRest()">
    <div class="rfill" id="rest-fill" style="width:${Math.min(100, el/r.tgt*100)}%"></div>
    <button class="adj" onclick="event.stopPropagation();adjRest(-15)">−15</button>
    <span class="mid"><span class="pulse"></span>
      <span class="tm" id="rest-time">${t('restLabel')} ${fmtTime(el)} / ${fmtTime(r.tgt)}</span></span>
    <button class="adj" onclick="event.stopPropagation();adjRest(15)">+15</button>
    ${rrst}
  </div>`;
}
/* restart the rest clock from zero - e.g. between the left and right arm of a
   unilateral exercise; a target's signal re-arms too */
function resetRest(){
  const r = S.active && S.active.rest;
  if(!r) return;
  r.at = Date.now();
  r.sig = 0;
  save(); render();
}
/* nudge the target of the CURRENT rest only (the default in Settings stays) */
function adjRest(d){
  const r = S.active && S.active.rest;
  if(!r || !r.tgt) return;
  unlockAudio();
  r.tgt = Math.min(1800, Math.max(15, r.tgt + d));
  if((Date.now()-r.at)/1000 < r.tgt) r.sig = 0; /* extended past "done" - signal re-arms */
  save(); render();
}
function dismissRest(){
  if(S.active) S.active.rest = null;
  save(); render();
}
function onSetInput(xi,si,f,v){
  const ex = S.active.exercises[xi];
  ex.sets[si][f]=v; delete ex.sets[si].auto; saveSoon(); /* typed by hand from now on */
  if(boOf(ex) && si===topIdx(ex)) refreshBoHints(xi); /* the back-offs follow the top set as it is typed */
}
/* the note field waits behind the note button (one empty field per card was a
   lot of scrolling between sets); opening it puts the keyboard straight up */
function openNote(xi){
  const ex = S.active && S.active.exercises[xi];
  if(!ex) return;
  ex.noteOpen = true;
  render();
  const el = document.getElementById('note-'+xi);
  if(el) el.focus();
}
function onNoteInput(xi,v){ S.active.exercises[xi].note=v; saveSoon(); }
/* toggle the note field between "this workout only" and a permanent note kept on the template */
function toggleNoteMode(xi){ const ex=S.active.exercises[xi]; ex.notePerm=!ex.notePerm; save(); render(); }
function setPnote(xi,v){
  const ex = S.active.exercises[xi];
  ex.pnote = v;
  const te = tplEntryFor(ex);
  if(te) te.pnote = v;
  saveSoon();
}
/* tap the set number to cycle its type: number -> W (warmup) -> F (failure) -> number */
function toggleWarm(xi,si){
  const s = S.active.exercises[xi].sets[si];
  if(s.done || s.drop) return;
  if(!s.warm && !s.fail){ s.warm = true; }
  else if(s.warm){ s.warm = false; s.fail = true; }
  else { s.fail = false; }
  save(); render();
}
/* one-tap warmup ramp: empty bar x10 (barbell lifts), then ~40/60/80% of the
   working weight at 6/4/2 reps - the standard strength ramp; low reps up high
   so the warmup wakes you up without eating into the work sets. Warmup sets
   are W-typed, so they stay out of records/volume/progress. Tapping W again
   removes the not-yet-done warmups. */
/* the double-progression verdict for one ladder session: null = nothing logged,
   true = every planned work set done at the top of the rep range (clean),
   false = logged but short of that. finishWorkout turns two trues in a row
   into a level-up; kept pure so the rule itself is testable. */
function lvlCleanSession(ex){
  const work = ex.sets.filter(s=>s.done && !s.warm && !s.drop);
  if(!work.length) return null;
  const top = repsParse(ex.targetReps).hi;
  return work.length >= ex.targetSets && work.every(s=>parseNum(s.r) >= top);
}
/* completed warmups are folded out of sight; W flips them back for a look */
function toggleWarmShow(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  ex.warmShow = !ex.warmShow;
  save(); render();
}
/* Warmup loads for a barbell, built the way a bar actually gets loaded and
   shaped the way the evidence says a ramp should be.
   Plates: only ones a lifter would bother with before a working set (10 and
   up, from the gym's own set) - nobody slides a pair of 1.25s on to hit 67.5.
   Shape: the empty bar; then the first loaded set at one standard plate a
   side (20 kg -> 60, 45 lb -> 135) whenever that is still a warmup (<= 70%);
   then the LAST warmup as the heaviest big-plate load at or under 90% of the
   target - specific-warm-up studies put that set at 80-90% of the working
   load and coaching practice at 85-90%, so the final jump into the work is a
   rehearsal, not a surprise; and between those two, enough evenly spaced
   steps that no jump exceeds 20% of the target, which is what scales the
   ramp with the weight (100 gives 20/60/80/90, 140 gives 20/60/80/100/120,
   225 lb gives 45/135/165/195). Intermediate steps snap to the nearest
   achievable load, ties going up. All arguments and results are in the
   display unit; `std` is the plate everyone means by "a plate", used as the
   floor only when the gym actually has it. */
function warmupLoads(target, bar, plates, std){
  if(!(target > bar)) return [];
  const big = plates.filter(p=>p>=10).sort((a,b)=>b-a);
  if(!big.length) return [bar];
  /* every per-side load the big plates can build under the target */
  const maxSide = (target - bar)/2;
  const can = new Set([0]);
  for(const p of big) for(const s of [...can]){
    for(let v = s+p; v <= maxSide+1e-9; v += p) can.add(Math.round(v*100)/100);
  }
  const totals = [...can].filter(s=>s>0).map(s=>bar+2*s).filter(tt=>tt<target).sort((a,b)=>a-b);
  if(!totals.length) return [bar];
  const nearest = x => totals.reduce((b,tt)=>
    (b===null || Math.abs(tt-x) < Math.abs(b-x) || (Math.abs(tt-x)===Math.abs(b-x) && tt>b)) ? tt : b, null);
  const floorPlate = big.includes(std) ? std : big[0];
  const floor = bar + 2*floorPlate;
  const base = floor <= target*0.7 ? floor : bar;
  const top = totals.filter(tt=>tt <= target*0.9).pop();
  const out = [bar];
  if(base > bar) out.push(base);
  if(top!=null && top > base){
    /* a step is at least a pair of the smallest big plates - on light targets a
       pure 20% rule would hand out five ten-kilo hops on the way to 80 */
    const jump = Math.max(target*0.2, 2*big[big.length-1]);
    const span = top - base, jumps = Math.min(4, Math.max(1, Math.ceil(span/jump - 1e-9)));
    for(let i=1; i<jumps; i++){
      const w = nearest(base + span*i/jumps);
      if(w > out[out.length-1] && w < top) out.push(w);
    }
    out.push(top);
  }
  return out;
}
/* reps for the loaded warmup sets, by how many there are: volume stays low and
   tapers into the working set, ending on a single when the ramp is long enough
   to reach near-working load - the potentiation literature wants that last
   set heavy and short */
const WARM_REPS = { 1:[3], 2:[5,2], 3:[5,3,1], 4:[6,4,2,1], 5:[6,5,3,2,1] };
function autoWarmup(xi){
  const ex = S.active.exercises[xi];
  if(!ex || isTimeEx(ex.k) || isBwEx(ex.k)) return;
  const undoneWarm = ex.sets.some(s=>s.warm && !s.done);
  if(undoneWarm){
    /* the clock runs after a DONE set - shift its index past the removed rows, never stop it */
    const r = S.active.rest;
    if(r && Number(r.key.split('-')[0])===xi){
      const rs = Number(r.key.split('-')[1]);
      const gone = ex.sets.slice(0, rs).filter(s=>s.warm && !s.done).length;
      r.key = xi+'-'+(rs-gone);
    }
    ex.sets = ex.sets.filter(s=>!(s.warm && !s.done));
    updateExDone(ex); save(); render(); return;
  }
  /* sets already logged? prepending warmups now would block the next working
     set (sets complete strictly in order) - too late for a ramp */
  if(ex.sets.some(s=>s.done)){ toast(t('warmLate')); return; }
  /* target = the first working set's weight (typed, or the ghost from last time) */
  let w = NaN;
  for(let i=0;i<ex.sets.length;i++){
    const s = ex.sets[i];
    if(s.warm || s.drop) continue;
    w = parseNum(s.w);
    if(isNaN(w)){ const pl = planFor(ex,i); if(pl && !isNaN(pl.w)) w = pl.w; } /* the wave's top set */
    if(isNaN(w)){ const g = ghostFor(ex,i); if(g) w = kg2u(sugW(ex, false, ghostW(ex,g))); }
    if(isNaN(w) && ex.max){ const p = maxPlan(ex)[0]; if(p!=null) w = p; } /* a max test warms up to its opener */
    break;
  }
  const step = stepU();
  const bar = plateBars()[0];
  const barbell = (exInfo(ex.k)||{}).e==='barbell';
  /* machine base: the % ramp works on the TOTAL load (base + plates) - the set
     stores plates only, so convert back after scaling. 0 plates = empty machine,
     a perfectly valid first warmup on a heavy sled. */
  const baseU = kg2u(ex.base||0);
  if(isNaN(w) || w+baseU<=0){ toast(t('warmNeedW')); return; }
  const ramp = [];
  if(barbell){
    /* big plates only, see warmupLoads. Reps taper towards the working set:
       the bar gets 10, the last warmup 2, whatever sits between fills 6 / 4. */
    const loads = warmupLoads(w, bar, warmPlates(), S.unit==='lb' ? 45 : 20);
    const reps = [10].concat(WARM_REPS[Math.min(5, loads.length-1)] || []);
    loads.forEach((ww,i)=>ramp.push({ w:ww, r:reps[i] }));
  }else [[0.4,6],[0.6,4],[0.8,2]].forEach(([p,r])=>{
    /* dumbbells, pin stacks, plate-loaded sleds: the plain step ramp */
    const ww = Math.round(((w+baseU)*p - baseU)/step)*step;
    if(ww<0 || (ww===0 && !baseU) || ww>=w) return;
    if(ramp.length && ww<=ramp[ramp.length-1].w) return; /* keep the ramp strictly increasing */
    ramp.push({ w:ww, r });
  });
  if(!ramp.length){ toast(t('warmTooLight')); return; }
  ex.sets = ramp.map(x=>newSet({ warm:true, w:fmtW(x.w), r:String(x.r) })).concat(ex.sets);
  shiftRestKey(xi, 0, ramp.length);
  updateExDone(ex);
  save(); render();
}
function shiftRestKey(xi, fromSi, delta){
  /* keep the inline rest bar anchored to the same row when rows are inserted/removed above it */
  const r = S.active.rest;
  if(!r) return;
  const [rx, rs] = r.key.split('-').map(Number);
  if(rx!==xi) return;
  if(rs >= fromSi) r.key = xi+'-'+(rs+delta);
}
/* show/hide the D+ buttons for this exercise block (session-only flag) */
function toggleDropUi(xi){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  ex.dropUi = !ex.dropUi;
  save(); render();
}
function addDrop(xi,si){
  const ex = S.active.exercises[xi];
  ex.sets.splice(si+1, 0, newSet({drop:true}));
  shiftRestKey(xi, si+1, 1);
  updateExDone(ex);
  save(); render();
}
function removeDrop(xi,si){
  const ex = S.active.exercises[xi];
  const s = ex.sets[si];
  if(!s || !s.drop) return;
  if(s.done){ toast(t('woRemoveDone')); return; }
  ex.sets.splice(si,1);
  shiftRestKey(xi, si+1, -1);
  updateExDone(ex);
  save(); render();
}
/* an exercise is "done" when every set is checked; doneAt records the order in
   which exercises were completed (for the sequence numbers shown on the cards) */
/* how far through the session: work sets done over work sets planned (warm-ups
   and untouched suggestions left out) - a hairline under the top bar */
function woProgress(){
  if(!S.active) return 0;
  let n = 0, d = 0;
  for(const ex of S.active.exercises){
    if(ex.ghost) continue;
    /* a max test is over once an attempt is made or missed and nothing is next -
       the attempts nobody needed are not work left to do */
    const maxDone = ex.max && ex.sets.some(s=>!s.warm && s.done);
    for(const s of ex.sets){ if(s.warm || (maxDone && !s.done)) continue; n++; if(s.done) d++; }
  }
  return n ? d/n : 0;
}
function woProgressBar(){
  if(!S.active) return '';
  const p = woProgress();
  return `<i class="toprog${p>=1?' full':''}" style="width:${Math.round(p*1000)/10}%"></i>`;
}
function exFullyDone(ex){ return ex.sets.length>0 && ex.sets.every(s=>s.done); }
/* session-only reorder: called when an exercise logs its FIRST set - if it was
   started out of template order, its whole superset group moves right below the
   last group already under way; untouched exercises keep template order below.
   Returns the exercise's index after the move. The template itself never changes. */
function autoMoveEx(xi){
  const exs = S.active.exercises;
  /* once a slot has started it stays put - an extra set on an alternative, or a
     set taken back and logged again, used to send it down the list */
  if(exs[xi].started || exs[xi].sets.filter(s=>s.done).length !== 1) return xi;
  exs[xi].started = true;
  const [ga,gb] = ssGroup(xi);
  let insertAfter = -1; /* end index of the last started group outside ours */
  for(let i=0;i<exs.length;i++){
    if(i>=ga && i<=gb) continue;
    if(exs[i].sets.some(s=>s.done)) insertAfter = Math.max(insertAfter, ssGroup(i)[1]);
  }
  let target = insertAfter + 1;
  if(target === ga) return xi;
  const group = exs.splice(ga, gb-ga+1);
  if(target > ga) target -= group.length;
  exs.splice(target, 0, ...group);
  return target + (xi - ga);
}
/* superset group around exercise xi: [first,last] indices of the linked chain
   (ex.ss links an exercise to the NEXT one); first===last means no superset */
function ssGroup(xi){
  const ex = S.active.exercises;
  let a = xi, b = xi;
  while(a>0 && ex[a-1].ss) a--;
  while(b<ex.length-1 && ex[b].ss) b++;
  return [a,b];
}
function updateExDone(ex){
  if(exFullyDone(ex)){ if(!ex.doneAt) ex.doneAt = (S.active.seq = (S.active.seq||0)+1); }
  else ex.doneAt = 0;
}
/* the x2 flag only counts while the performed variant is actually a dumbbell move -
   a slot can be flagged and still swap to a barbell alternative unaffected */
function isX2(ex){ return !!ex.x2 && (exInfo(ex.k)||{}).e==='dumbbell'; }
/* which lifts have the ×2 chip, and which the machine's starting weight */
function hasX2(ex){ return !isBwEx(ex.k) && !isTimeEx(ex.k) && (exInfo(ex.k)||{}).e==='dumbbell'; }
function hasBase(ex){ return !isBwEx(ex.k) && !isTimeEx(ex.k) && ['machine','cable'].includes((exInfo(ex.k)||{}).e); }
function toggleX2(xi){
  const ex = S.active.exercises[xi];
  ex.x2 = !ex.x2;
  const te = tplEntryFor(ex);
  if(te){ if(ex.x2) te.x2 = true; else delete te.x2; scheduleCloudSync(); }
  S.tips.x2 = 1;
  save(); render();
  if(ex.x2 && hasX2(ex) && askOld(ex, 'x2')) return; /* the question says it, and more */
  toast(t(ex.x2 ? 'x2On' : 'x2Off'));
}
/* the entries of a lift logged before ×2 or the machine's own weight was
   switched on for it. They were typed some other way, so the first session
   after the switch would read as a jump: a false record and a leap in est. 1RM.
   Asked once per lift, right after the tap that switched it on and never on
   its own. A question closed without an answer counts as asked. */
function oldEntries(k, kind){
  const out = [];
  for(const h of S.history) for(const e of h.exercises)
    if(e.k===k && !(kind==='x2' ? e.x2 : e.mb>0) && e.sets.some(s=>s.weight>0)) out.push(e);
  return out;
}
function askOld(ex, kind){
  const k = ex.k, base = ex.base;
  const list = S.oldAsked[k] ? [] : oldEntries(k, kind);
  if(!list.length) return false;
  S.oldAsked[k] = 1; save();
  if(kind==='x2') ask(t('oldX2Q'), t('oldX2One'), ()=>markOld(k, list, 'one'),
    { no:{ label:t('oldX2Both'), fn:()=>markOld(k, list, 'both') } });
  /* plates and machine: nothing to change, the card already reads an entry
     without a machine weight as the whole load (ghostW) */
  else ask(t('oldMbQ'), t('oldMbPlates'), ()=>markOld(k, list, 'plates', base), { no:{ label:t('oldMbAll'), fn:()=>{} } });
  return true;
}
/* one dumbbell: they count both from now on. Both together: they show one
   dumbbell and keep their totals. Only the plates: the machine is added. */
function markOld(k, list, how, base){
  const was = list.map(e=>({ e, x2:e.x2, mb:e.mb, w:e.sets.map(s=>s.weight) }));
  for(const e of list){
    if(how==='plates'){ e.mb = base; continue; }
    e.x2 = 1;
    if(how==='both') for(const s of e.sets) s.weight = s.weight/2;
  }
  freshLast(k); save(); render(); scheduleCloudSync();
  undoToast(how==='plates' ? t('oldMbDone', { w:wu(base, true) }) : t(how==='one' ? 'oldX2OneDone' : 'oldX2BothDone'), ()=>{
    for(const o of was){
      o.e.sets.forEach((s,i)=>{ s.weight = o.w[i]; });
      if(o.x2) o.e.x2 = o.x2; else delete o.e.x2;
      if(o.mb) o.e.mb = o.mb; else delete o.e.mb;
    }
    freshLast(k); scheduleCloudSync();
  });
}
/* the open workout's "last time" for a lift, read again from the log */
function freshLast(k){
  if(!S.active) return;
  for(const ex of S.active.exercises)
    if(ex.k===k) ex.last = lastForExercise(ex.k, ex.name, ex.tplId, slotOf(ex.k, ex.tplId, ex.teId));
}
function toggleSet(xi,si){
  const ex = S.active.exercises[xi];
  const s = ex.sets[si];
  if(s.done){
    /* sets are completed in order - only the last completed set can be un-done */
    if(ex.sets.slice(si+1).some(x=>x.done)) return;
    s.done=false;
    if(si===topIdx(ex)) delete ex.wrpe; /* the single is undone: its answer goes with it */
    updateExDone(ex); save(); render(); return;
  }
  /* only the current set (first not-done) can be completed */
  if(ex.sets.findIndex(x=>!x.done) !== si) return;
  const g = ghostFor(ex,si);                 /* g.weight is kg */
  const tm = isTimeEx(ex.k), bw = isBwEx(ex.k);
  const att = !!ex.max && !s.warm;           /* a max attempt: one rep made, or none (markAttempt) */
  let w = parseNum(s.w), r = parseNum(s.r);  /* w is in the display unit */
  /* the program's plan first (a back-off off the top set, the wave's week), then last time */
  const pl = att ? null : planFor(ex, si);
  if(pl){ if(isNaN(w) && !isNaN(pl.w)) w = pl.w; if(isNaN(r) && !isNaN(pl.r)) r = pl.r; }
  if(isNaN(w) && g) w = kg2u(sugW(ex, s.warm, ghostW(ex,g)));
  if(isNaN(w) && att){ const p = maxPlan(ex)[attemptNo(ex, si)]; if(p!=null) w = p; }
  if(isNaN(r) && g) r = g.reps;
  if((isNaN(w) || isNaN(r)) && !g && !att){  /* nothing from last time: the set above */
    const c = carryFor(ex, si);
    if(c){ if(isNaN(w) && !isNaN(c.w)) w = c.w; if(isNaN(r) && !isNaN(c.r)) r = c.r; }
  }
  if(isNaN(w) && (tm || bw)) w = 0;          /* weight optional for time & bodyweight */
  if(isNaN(w) || isNaN(r) || Math.abs(w)>2000 || r<(att?0:1) || r>5000){ toast(t('woEmptyVals')); return; }
  if(!bw && w<0){ toast(t('woEmptyVals')); return; } /* only assisted bodyweight may be negative */
  /* done is done: one colour every time, no verdict against last time - an
     off day is ordinary variation, and progress shows in records and trends */
  s.w = fmtW(w); s.r = String(Math.round(r)); s.done = true;
  haptic();
  if(att) s.at = Date.now();                 /* the attempt's own clock time, for the record */
  updateExDone(ex);
  /* out-of-order training: on an exercise's first set it floats (with its whole
     superset group) up right below the exercises already under way, so the card
     being worked on sits near the top instead of far down the template order */
  const nxi = autoMoveEx(xi);
  const moved = nxi !== xi;
  xi = nxi;
  /* superset: after each set, hand over to the next linked partner that still
     has sets left (A -> B -> A ...), so the flow alternates without scrolling */
  let jump = -1;
  const [ga,gb] = ssGroup(xi);
  if(gb > ga){
    for(let step=1; step<=gb-ga; step++){
      const j = ga + ((xi-ga+step) % (gb-ga+1));
      if(S.active.exercises[j].ghost) continue;
      if(!exFullyDone(S.active.exercises[j])){ jump = j; break; }
    }
  }
  /* rest: none after the workout's final set; inside a superset it starts only
     when the round wraps back (A -> B is immediate work, B -> A begins the rest) */
  if(S.active.exercises.every(e=>e.ghost || exFullyDone(e)) || jump > xi){
    S.active.rest = null;
  }else{
    S.active.rest = { at:Date.now(), key:xi+'-'+si };
    if(ex.rt){
      S.active.rest.tgt = ex.rt;
      if(S.restSound) unlockAudio(); /* iOS: audio must be unlocked by a tap */
    }
  }
  V.lastDone = xi+'-'+si;
  S.active.curEx = (jump>=0) ? S.active.exercises[jump].id : ex.id;
  save(); render();
  if(jump>=0 && jump!==xi){
    const card = document.querySelectorAll('#screen .card')[jump];
    if(card) card.scrollIntoView({ behavior:'smooth', block:'center' });
  }else if(moved){
    const card = document.querySelectorAll('#screen .card')[xi];
    if(card) card.scrollIntoView({ behavior:'smooth', block:'center' });
  }
  /* focus the next set's weight field only when it must be typed: no ghost to
     one-tap, nothing prefilled, and never for warmups (the ramp fills those) */
  const fx = (jump>=0) ? jump : xi;
  const fex = S.active.exercises[fx];
  for(let i=0; i<fex.sets.length; i++){
    if(!fex.sets[i].done){
      /* never on a max card: the keyboard popping up through a 4-minute rest is noise */
      if(!fex.max && !ghostFor(fex,i) && !planFor(fex,i) && !fex.sets[i].warm && !String(fex.sets[i].w).trim() && fx===xi){
        const el = document.getElementById('w-'+fx+'-'+i);
        if(el) el.focus();
      }
      break;
    }
  }
  /* the single of a top-set wave: how hard it was, asked while it is fresh */
  if(si===topIdx(ex) && !ex.wrpe && needsRpe(ex)) askRpe(ex);
}
/* + Set and − Set are for today: the plan keeps its number (see todayLine). An
   added exercise has no plan - its target is the rows it has. */
function addSet(xi){
  const ex = S.active.exercises[xi];
  ex.sets.push(newSet());
  if(ex.adhoc && !ex.max) ex.targetSets = workSets(ex).length;
  updateExDone(ex);
  save(); render();
}
function removeSet(xi){
  const ex = S.active.exercises[xi];
  const last = ex.sets[ex.sets.length-1];
  if(ex.sets.length<=1 || (!last.warm && !last.drop && workSets(ex).length<=1)) return; /* a card keeps one work set */
  if(last.done){ toast(t('woRemoveDone')); return; }
  ex.sets.pop();
  if(ex.adhoc && !ex.max) ex.targetSets = workSets(ex).length;
  updateExDone(ex);
  save(); render();
}
function toggleWoSS(xi){
  if(xi >= S.active.exercises.length-1) return;
  if(S.active.exercises[xi+1].ghost) return; /* a suggestion is not a partner */
  S.active.exercises[xi].ss = !S.active.exercises[xi].ss;
  save(); render();
}
/* "Remove exercise": today, or out of the workout for good. What is not in the
   program (an added exercise, a max test, a slot or workout deleted meanwhile)
   has nothing to ask about and goes at once. */
function askRemoveEx(xi){
  const ex = S.active && S.active.exercises[xi];
  if(!ex) return;
  const te = ex.max ? null : tplEntryFor(ex);
  if(!te){ removeWorkoutEx(xi); return; }
  const tpl = S.templates.find(d=>d.id===S.active.tplId);
  /* the sets that go: every row the card shows as done, the swapped-away lift's too */
  const done = [ex].concat(Object.values(ex.stash||{})).reduce((n,v)=>n + v.sets.filter(s=>s.done && !s.warm).length, 0);
  const onlyToday = S.active.exercises.filter(e=>!e.ghost).length === 1;
  const hint = [te.k!==ex.k ? t('rmGoodAlt',{n:exName(te.k,te.n)}) : '',
    tpl.ex.length===1 ? t('rmGoodLast',{w:tpl.name}) : '', t('rmGoodHint')].filter(Boolean).join(' ');
  const row = (cls, label, sub, good) => `<button class="swapitem ${cls}" onclick="closeModal();removeWorkoutEx(${xi}${good?',true':''})">
      <span class="sn">${esc(label)}${sub?`<small>${esc(sub)}</small>`:''}</span></button>`;
  openModal(`<h3>${esc(t('rmTitle',{n:ex.name}))}<button class="x" onclick="closeModal()">✕</button></h3>
    ${done?`<div class="pvsub">${t(done===1?'rmDone1':'rmDoneN',{n:done})}</div>`:''}
    <div class="swaplist">
      ${row('', t('rmToday'), onlyToday ? t('rmTodayLast') : '')}
      ${row('danger', t('rmGood',{w:tpl.name}), hint, true)}
    </div>`);
}
/* good = its slot leaves the workout too; Undo puts both back where they were */
function removeWorkoutEx(xi, good){
  const ex = S.active.exercises[xi];
  if(!ex) return;
  const tpl = good ? S.templates.find(d=>d.id===S.active.tplId) : null;
  const te = tpl ? tplEntryFor(ex) : null;
  const slotBack = te ? takeSlot(tpl, tpl.ex.indexOf(te)) : null;
  const sid = S.active.startedAt; /* the undo must not leak into a different session */
  const hadRest = S.active.rest ? Object.assign({}, S.active.rest) : null;
  const r = S.active.rest; /* kept by identity: the undo may only touch THIS clock */
  if(r){
    const [rx, rs] = r.key.split('-').map(Number);
    if(rx===xi) S.active.rest = null;              /* rest belonged to the removed exercise */
    else if(rx>xi) r.key = (rx-1)+'-'+rs;          /* exercises after it shift down by one */
  }
  /* the card that closed a superset goes: the one before it would otherwise
     link to the next, unrelated card */
  const prev = S.active.exercises[xi-1];
  const unlinked = !!(prev && prev.ss && !ex.ss);
  if(unlinked) prev.ss = false;
  S.active.exercises.splice(xi,1);
  save(); render();
  if(slotBack) scheduleCloudSync();
  undoToast(te ? t('rmGoodDone',{n:exName(te.k,te.n), w:tpl.name}) : t('woExRemoved',{n:ex.name}), ()=>{
    if(slotBack){ slotBack(); scheduleCloudSync(); }
    if(!S.active || S.active.startedAt !== sid) return; /* session ended or a new one started */
    S.active.exercises.splice(Math.min(xi, S.active.exercises.length), 0, ex);
    if(unlinked && S.active.exercises[xi-1]===prev) prev.ss = true;
    /* only restore the rest clock this deletion actually cleared or shifted -
       never stomp a timer the user has started since */
    if(hadRest && (!S.active.rest || S.active.rest===r)) S.active.rest = hadRest;
  });
}
/* asked = the lifter already said yes to finishing with sets left */
function finishWorkout(asked){
  if(!S.active) return;
  /* each exercise slot may hold several performed variants (planned + alternatives);
     every variant with logged sets becomes its own history entry, tracked separately */
  /* rank of each exercise slot by the order it was completed (for "last order" next time) */
  const orderMap = {};
  S.active.exercises.filter(e=>e.doneAt).sort((a,b)=>a.doneAt-b.doneAt).forEach((e,i)=>{ orderMap[e.id]=i+1; });
  const exercises = [];
  S.active.exercises.forEach(ex=>{
    if(ex.ghost) return; /* untouched suggestions never reach history */
    /* base travels per VARIANT - a stashed machine keeps its own starting weight,
       not whatever machine the slot happened to end the session on */
    const variants = [{ k:ex.k, name:ex.name, note:ex.note, sets:ex.sets, bw:ex.bw, base:ex.base }];
    for(const sk in ex.stash){ const v=ex.stash[sk]; variants.push({ k:sk, name:v.name, note:v.note, sets:v.sets, bw:v.bw, base:v.base }); }
    variants.forEach(v=>{
      const done = v.sets.filter(s=>s.done).map(s=>({ weight:u2kg(parseNum(s.w)), reps:parseNum(s.r), warm:!!s.warm, drop:!!s.drop, fail:!!s.fail, ...(s.at?{ at:s.at }:{}) }));
      if(!done.length) return;
      const o = { k:v.k, name:v.name, targetSets:ex.targetSets, targetReps:ex.targetReps, note:v.note||'', ss:!!ex.ss, sets:done };
      if(orderMap[ex.id]) o.order = orderMap[ex.id];
      if(isBwEx(v.k) && v.bw!=null) o.bw = v.bw;
      if(ex.teId && !ex.adhoc) o.te = ex.teId; /* which template slot - a lift may sit in two */
      if(ex.x2 && (exInfo(v.k)||{}).e==='dumbbell') o.x2 = 1; /* weights are per hand */
      if(ex.adhoc) o.adhoc = 1; /* standalone addition - ghosts next time even if the key overlaps the template */
      if(ex.max) o.max = 1;     /* a max test: counts for records, never for training (isRecordEntry) */
      if(v.base > 0) o.mb = v.base; /* machine base: logged weights are added-only, totals include this */
      if(ex.wrpe && v.k===ex.k) o.wrpe = ex.wrpe; /* a top-set wave's single: 1 = RPE 9 or easier, 2 = harder */
      exercises.push(o);
    });
  });
  if(!exercises.length){
    ask(t('woFinishEmpty'), t('woDiscard'), ()=>{ discardActive(); save(); go('home'); }, { danger:true });
    return;
  }
  /* "unfinished sets?" looks only at each slot's CURRENT variant - sets sitting
     in a swapped-away variant's stash are not work that was left undone */
  /* an attempt nobody needed (the test ended on a miss, or on a best) is not unfinished work */
  const unfinished = S.active.exercises.some(ex=>!ex.ghost && ex.sets.some(s=>!s.done && !(ex.max && !s.warm)));
  if(unfinished && asked!==true){ ask(t('woFinishPart'), t('woFinishSave'), ()=>finishWorkout(true)); return; }
  /* a top-set wave's single with no answer yet: the next round depends on it */
  const rq = woIsDeload() ? null : S.active.exercises.find(ex=>!ex.ghost && !ex.wrpe && needsRpe(ex));
  if(rq){ askRpe(rq, ()=>finishWorkout(asked)); return; }
  /* detect all-time PRs BEFORE this workout enters history - never on a deload
     pass, except a max test done on one */
  const isDl = woIsDeload();
  const prs = [];
  for(const e of exercises){
    if(isDl && !e.max) continue;
    const work = e.sets.filter(s=>!s.warm && !s.drop && s.reps>0); /* a missed attempt is no record */
    if(!work.length) continue;
    const prev = exStats(e.k, e.name);
    if(isTimeEx(e.k)){
      const bt = Math.max(...work.map(s=>s.reps));
      if(prev.bestTime>0 && bt>prev.bestTime) prs.push({ k:e.k, v:bt, name:e.name, txt:bt+' s' });
    }else{
      const mul = e.x2 ? 2 : 1;
      if(isBwEx(e.k)){
        /* a bodyweight lift is judged on the load ADDED, like its records:
           weighing more on the day is not a new best */
        const topA = Math.max(...work.map(s=>s.weight*mul + (e.mb||0)));
        if(prev.bestAddMax!=null && topA>prev.bestAddMax) prs.push({ k:e.k, v:topA, name:e.name, txt:addLoadTxt(topA) });
      }else{
        /* compare in the same scale exStats uses: total load (x2 pairs doubled, machine base added) */
        const topW = Math.max(...work.map(s=>s.weight*mul + (e.mb||0)));
        if(prev.best>0 && topW>prev.best) prs.push({ k:e.k, v:topW, name:e.name, txt:wu(topW,true) });
      }
    }
  }
  /* a lift logged in two slots can beat its record twice - list the better one once */
  for(let i=prs.length-1; i>=0; i--){ const j = prs.findIndex(p=>p.k===prs[i].k); if(j!==i){ if(prs[i].v>prs[j].v) prs[j] = prs[i]; prs.splice(i,1); } }
  const fact = (!isDl && !prs.length) ? masteryFact(exercises) : null;
  const dur = Math.round((Date.now()-new Date(S.active.startedAt).getTime())/1000);
  const vol = woVolume(exercises);
  const entry = {
    id:uid(), tplId:S.active.tplId, name:S.active.name, date:new Date().toISOString(),
    dur, exercises
  };
  let dlUndo = null; /* what this finish changed on the deload record - Continue rolls it back */
  if(isDl){
    entry.dl = 1; /* deload session: out of records/PRs/ghosts, badged in history */
    const d = dlActive();
    dlUndo = { ds:d ? d.s : 0, tplId:null, closed:0 }; /* ds = start ts, the deload record's identity */
    if(d && !d.done.includes(entry.tplId)){ d.done.push(entry.tplId); dlUndo.tplId = entry.tplId; }
    if(d && !dlRemaining(d).length){ d.e = Date.now(); dlUndo.closed = 1; toast(t('dlDone')); }
  }
  /* exercises the user ADDED (or woke from a ghost) but never logged a set on:
     keep them as suggestions so they still ghost next session - only untouched
     ghosts are allowed to expire */
  const sug = S.active.exercises
    .filter(ex=>ex.adhoc && !ex.ghost && !ex.max && !ex.sets.some(s=>s.done))
    .map(ex=>({ k:ex.k, n:ex.name, s:ex.targetSets, r:ex.targetReps, ...(isX2(ex)?{x2:1}:{}), ...(ex.base>0?{mb:ex.base}:{}) }));
  if(sug.length) entry.sug = sug;
  S.history.unshift(entry);
  /* advance any wave whose lift logged working sets (once per lift, never on a
     deload) - AFTER the entry lands in history, so the fresh session counts
     toward the verdict. After week D the round wraps and the wave judges
     itself: new best during the wave = job done, 3 dry rounds = stop. */
  const wrapped = [], ended = [], repeated = [];
  const advanced = new Set();
  const waveSnaps = []; /* pre-advance snapshots - Continue restores them verbatim, even auto-ended waves */
  if(!isDl){
    const tplW = S.templates.find(x=>x.id===S.active.tplId);
    for(const e of exercises){
      if(e.max) continue; /* a test is no wave week */
      if(!e.sets.some(s=>!s.warm && !s.drop)) continue;
      /* the slot's own wave while the slot is on this lift, else the lift's older one */
      const te = (tplW && e.te) ? tplW.ex.find(x=>x.id===e.te) : null;
      const slot = (te && te.wave && te.k===e.k) ? te : null;
      const wv = slot ? slot.wave : S.waves[e.k];
      if(!wv || advanced.has(wv)) continue;
      advanced.add(wv);
      waveSnaps.push(slot ? { tpl:tplW.id, te:slot.id, prev:JSON.parse(JSON.stringify(wv)) } : { k:e.k, prev:Object.assign({}, wv) });
      wv.idx++;
      if(wv.idx <= 3) continue;
      wv.idx = 0;
      wv.rounds = (wv.rounds||0) + 1;
      if(wv.form==='5431'){
        /* the single decides: RPE 9 or easier moves the round up, harder (or no
           single at all) repeats it at the same weights */
        if(e.wrpe===1){ wv.base = Math.round((wv.base + (wv.inc||wv.step))*1e6)/1e6; wrapped.push({ k:e.k, base:wv.base }); }
        else repeated.push({ k:e.k, base:wv.base });
        continue;
      }
      const verdict = waveVerdict(e.k, wv);
      if(verdict){
        if(slot) delete slot.wave; else delete S.waves[e.k];
        ended.push({ k:e.k, verdict });
      }else{
        wv.base = Math.round((wv.base + wv.step)*1e6)/1e6;
        wrapped.push({ k:e.k, base:wv.base });
      }
    }
  }
  /* level ladders: top of the range on every work set, two sessions in a row ->
     the slot advances a level for next time (manual moves always win, see lvlGo) */
  const lvlUps = [], lvlSnaps = [];
  if(!isDl) for(const ex of S.active.exercises){
    if(ex.ghost || ex.adhoc) continue;
    const te = tplEntryFor(ex);
    const L = lvlsOf(te);
    if(!L || ex.k !== te.k) continue;  /* swapped to something else today - no verdict */
    const clean = lvlCleanSession(ex);
    if(clean===null) continue;
    /* snapshot BEFORE the streak moves: Continue must roll the ladder back too,
       or Finish -> Continue -> Finish would count one session twice */
    lvlSnaps.push({ teId:te.id, lvl:te.lvl||0, lvlN:te.lvlN||0, k:te.k, s:te.s, r:te.r, n:te.n });
    if(!clean){ te.lvlN = 0; continue; }
    te.lvlN = (te.lvlN||0) + 1;
    if(te.lvlN >= 2 && (te.lvl||0) < L.length-1){
      lvlApply(te, (te.lvl||0)+1);
      lvlUps.push('L'+((te.lvl||0)+1)+' · '+exName(te.k, te.n));
    }
  }
  /* keep the finished session resurrectable - "Continue" on the newest history
     row undoes an accidental Finish with sets and elapsed time intact */
  delete S.active.resumed; /* finished again: this entry replaces the one Continue took out */
  S.lastActive = { id:entry.id, act:S.active, waved:waveSnaps, lvls:lvlSnaps, ...(dlUndo?{dl:dlUndo}:{}) };
  S.active = null;
  save();
  scheduleCloudSync();
  go('home');
  showSummary(dur, vol, exercises.reduce((a,e)=>a+e.sets.length,0), prs, fact, entry);
  if(ended.length) toast(t(ended[0].verdict==='win'?'waveWin':'waveFlat', {n:exName(ended[0].k)}));
  else if(wrapped.length) toast(t('waveNextRound',{n:exName(wrapped[0].k), w:wu(wrapped[0].base,true)}));
  else if(repeated.length) toast(t('waveRepeat',{n:exName(repeated[0].k), w:wu(repeated[0].base,true)}));
  else if(lvlUps.length) toast(t('lvlUpToast',{n:lvlUps[0]}));
}
/* the finish sheet's list: each lift once, how many sets, and its top set -
   what was done, never whether it beat last time */
function sumLines(entry){
  const out = [];
  for(const e of (entry ? entry.exercises : [])){
    const work = e.sets.filter(s=>!s.warm && !s.drop && s.reps>0);
    if(!work.length) continue;
    const tm = isTimeEx(e.k), mul = e.x2 ? 2 : 1;
    const add = (isBwEx(e.k) ? (e.bw||0) : 0) + (e.mb||0);
    let top = work[0], best = -Infinity;
    for(const s of work){
      const v = tm ? s.reps : e1rmOf(s.weight*mul + add, s.reps);
      if(v > best){ best = v; top = s; }
    }
    out.push({ name:e.name, max:!!e.max, sets:e.sets.filter(s=>!s.warm).length, top:fmtSet(top, e.k, e.mb) });
  }
  return out;
}
/* The finish sheet: the same every time, whatever the day was - a check that
   draws itself, the session's numbers, each lift with its top set, then any
   new record and the true fact of the day. Confetti stays for records. */
function showSummary(dur, vol, setsDone, prs, fact, entry){
  const prHtml = prs.length ? `<h2 class="sec" style="margin-top:14px">${t('sumPRs')}</h2>` +
    prs.map(p=>`<div class="card" style="display:flex;align-items:baseline;gap:10px;margin-bottom:8px">
      <span style="flex:1;font-weight:700">${esc(p.name)}</span>
      <span style="font-weight:800;color:var(--accent-soft);font-size:18px">${p.txt}</span></div>`).join('') : '';
  const factHtml = fact ? `<div class="mfact">${ACT_ICONS.star}<span>${esc(fact)}</span></div>` : '';
  const lines = sumLines(entry);
  const listHtml = lines.length ? `<div class="card sumlist">
      <div class="sumhd">${t('sumTop')}</div>` +
    lines.map(x=>`<div class="sumrow"><span class="sn">${esc(x.name)}${x.max?` <span class="maxchip">${t('maxBadge')}</span>`:''}</span>
      <span class="sv">${x.top}</span><span class="sc">${x.sets} ${t('histSets')}</span></div>`).join('') + `</div>` : '';
  openModal(`<div class="sumhero">
      <button class="x" onclick="closeModal()" aria-label="close">✕</button>
      <svg class="sumring" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23"/><path d="M15 27l7 7 15-16"/></svg>
      <div class="sumt">${t('sumTitle')}</div>
      <div class="sums">${entry ? esc(entry.name)+' · ' : ''}${fmtDate(new Date().toISOString())}</div>
    </div>
    <div class="statrow">
      <div class="stat"><div class="v">${fmtTime(dur)}</div><div class="l">${t('sumDur')}</div></div>
      <div class="stat"><div class="v">${Math.round(kg2u(vol))}</div><div class="l">${t('sumVol')}, ${unitL()}</div></div>
      <div class="stat"><div class="v">${setsDone}</div><div class="l">${t('sumSets')}</div></div>
    </div>
    ${listHtml}${prHtml}${factHtml}
    <button class="btn primary" style="margin-top:14px" onclick="closeModal()">${t('sumOk')}</button>
    ${S.lastActive ? `<button class="btn ghostbtn" style="margin-top:8px" onclick="closeModal();continueWorkout()">${t('homeContinue')}</button>` : ''}`);
  haptic();
  if(prs.length) confetti();
}
/* lightweight one-shot confetti - CSS animated, no library, cleans itself up */
function confetti(){
  if(document.getElementById('confetti')) return;
  const box = document.createElement('div');
  box.id = 'confetti';
  /* confetti wears the LIVE palette (skin AND light/dark) straight from the CSS
     tokens - every piece is a color that already reads on this background, and
     a new skin needs no confetti table */
  const cs = getComputedStyle(document.documentElement);
  const tok = n => cs.getPropertyValue(n).trim();
  const cols = [tok('--accent'), tok('--accent-soft'), tok('--text'), tok('--green'), tok('--orange'), tok('--dim')].filter(Boolean);
  let html = '';
  for(let i=0;i<70;i++){
    const l = Math.random()*100, delay = Math.random()*0.5, dur = 1.6+Math.random()*1.2;
    const c = cols[i%cols.length], rot = Math.random()*360, drift = (Math.random()*2-1)*80;
    html += `<i style="left:${l}%;background:${c};animation-delay:${delay}s;animation-duration:${dur}s;--rot:${rot}deg;--drift:${drift}px"></i>`;
  }
  box.innerHTML = html;
  document.body.appendChild(box);
  setTimeout(()=>box.remove(), 3400);
}
/* throw the running session away - a resumed one first hands its saved workout back */
function discardActive(){
  restoreResumed();
  S.active = null;
}
function cancelWorkout(){
  const res = !!(S.active && S.active.resumed);
  ask(t(res ? 'woCancelResumed' : 'woCancelConfirm'), t(res ? 'woCancelResumedOk' : 'woCancel'), ()=>{
    discardActive();
    save();
    go('home');
  }, { danger:true });
}

/* ============== quick ±weight steppers (shown while a weight input is focused) ============== */
let stepEl = null;
function stepperInit(){
  const bar = $('#stepper');
  if(!bar) return;
  bar.querySelectorAll('button').forEach(b=>{
    b.addEventListener('pointerdown', e=>{
      e.preventDefault(); /* keep the input focused */
      stepWeight(parseFloat(b.dataset.d) < 0 ? -stepU() : stepU());
    });
  });
  document.addEventListener('focusin', e=>{
    if(V.screen==='workout' && e.target.id && /^[wr]-/.test(e.target.id)){
      stepEl = e.target;
      const reps = e.target.id.startsWith('r-');
      const step = reps ? repStep(e.target.id) : stepU();
      bar.querySelectorAll('button').forEach(b=>{
        b.textContent = (parseFloat(b.dataset.d)<0?'−':'+') + step;
      });
      bar.classList.add('show');
      updateStepTime();
      startStepLoop();
    }
  });
  document.addEventListener('focusout', ()=>{
    setTimeout(()=>{
      const a = document.activeElement;
      if(!(a && a.id && /^[wr]-/.test(a.id))){
        bar.classList.remove('show'); bar.style.transform=''; stepEl=null;
      }else stepEl = a;
    }, 120);
  });
}
/* follow the keyboard every frame while visible. iOS composites page panning on
   another thread, so any JS-positioned element visibly trails during scroll and
   the keyboard animation - instead of chasing it, the bar hides while the viewport
   is moving and snaps back the moment it settles (what Safari's own bars do). */
let stepRAF = 0;
function startStepLoop(){
  if(stepRAF) return;
  let lastOff = -1, stable = 0;
  const loop = ()=>{
    const bar = $('#stepper');
    if(!bar || !bar.classList.contains('show')){ if(bar) bar.classList.remove('moving'); stepRAF = 0; return; }
    if(window.visualViewport){
      const vv = window.visualViewport;
      const off = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
      bar.style.transform = off > 40 ? 'translateY('+(-off)+'px)' : '';
      stable = Math.abs(off - lastOff) < 1 ? stable + 1 : 0;
      lastOff = off;
      bar.classList.toggle('moving', stable < 3);
    }
    stepRAF = requestAnimationFrame(loop);
  };
  stepRAF = requestAnimationFrame(loop);
}
/* the reps field steps by one rep - or by five seconds on a timed hold */
function repStep(id){
  const m = /^r-(\d+)-/.exec(id||'');
  const ex = m && S.active ? S.active.exercises[+m[1]] : null;
  return ex && isTimeEx(ex.k) ? 5 : 1;
}
function stepWeight(d){
  if(!stepEl || !S.active) return;
  const m = stepEl.id.match(/^([wr])-(\d+)-(\d+)$/);
  if(!m) return;
  const xi = +m[2], si = +m[3];
  const ex = S.active.exercises[xi];
  if(!ex || !ex.sets[si] || ex.sets[si].done) return;
  if(m[1]==='r'){ /* reps field: step by ±1 */
    let cur = parseNum(stepEl.value);
    if(isNaN(cur)){
      const pl = planFor(ex, si);
      const g = ghostFor(ex, si);
      const c = g ? null : carryFor(ex, si);
      cur = (pl && !isNaN(pl.r)) ? pl.r : g ? g.reps : (c && !isNaN(c.r)) ? c.r : 0;
    }
    const st = repStep(stepEl.id);
    cur = Math.max(1, Math.round(cur + (d<0?-st:st)));
    stepEl.value = String(cur);
    ex.sets[si].r = String(cur);
    saveSoon();
    return;
  }
  let cur = parseNum(stepEl.value);
  if(isNaN(cur)){
    /* start from the value the placeholder is showing (deload/comeback-scaled, base-adjusted) */
    const g = ghostFor(ex, si);
    const plan = (ex.max && !ex.sets[si].warm) ? maxPlan(ex)[attemptNo(ex, si)] : null;
    const pl = planFor(ex, si);
    const c = (g || plan!=null) ? null : carryFor(ex, si);
    cur = (pl && !isNaN(pl.w)) ? pl.w : g ? kg2u(sugW(ex, ex.sets[si].warm, ghostW(ex,g))) : plan!=null ? plan : (c && !isNaN(c.w)) ? c.w : 0;
  }
  cur = Math.round((cur + d) * 100) / 100;
  if(!isBwEx(ex.k) && cur < 0) cur = 0; /* assisted bodyweight may go negative */
  stepEl.value = fmtW(cur);
  ex.sets[si].w = fmtW(cur);
  saveSoon();
}

/* ============== elapsed + rest tick (no full re-render) ============== */
function tick(){
  if(!S.active) return;
  const now = Date.now();
  const elapsed = fmtTime((now - new Date(S.active.startedAt).getTime())/1000);
  const el = $('#elapsed-time'); if(el) el.textContent = elapsed;
  const he = $('#home-elapsed'); if(he) he.textContent = elapsed;
  const r = S.active.rest;
  if(r){
    const rel = (now - r.at)/1000;
    const done = !!r.tgt && rel >= r.tgt;
    if(V.screen==='workout'){
      const tm = $('#rest-time');
      if(tm) tm.textContent = t('restLabel')+' '+fmtTime(rel)+(r.tgt ? ' / '+fmtTime(r.tgt) : '');
      const bar = $('#restbar');
      if(bar && r.tgt) bar.classList.toggle('done', done);
      const f = $('#rest-fill');
      if(f) f.style.width = Math.min(100, rel/r.tgt*100)+'%';
    }
    const tb = $('#tbrest-time');
    if(tb){
      tb.textContent = fmtTime(rel)+(r.tgt ? '/'+fmtTime(r.tgt) : '');
      const wrap = tb.closest('.tbr');
      if(wrap) wrap.classList.toggle('done', done);
    }
    /* target reached - signal once, whatever screen is visible */
    if(r.tgt && !r.sig && done){ r.sig = 1; save(); restSignal(); }
  }
  updateStepTime();
}
/* workout + rest time on the keyboard stepper bar - the topbar scrolls away
   on iOS while the keyboard is open, this stays visible */
function updateStepTime(){
  const el = $('#step-time');
  if(!el || !S.active) return;
  const now = Date.now();
  const r = S.active.rest;
  const rdone = r && r.tgt && (now - r.at)/1000 >= r.tgt;
  el.innerHTML = fmtTime((now - new Date(S.active.startedAt).getTime())/1000)
    + (r ? ` <span class="rst${rdone?' ok':''}">· ${fmtTime((now - r.at)/1000)}${r.tgt?'/'+fmtTime(r.tgt):''}</span>` : '');
}

