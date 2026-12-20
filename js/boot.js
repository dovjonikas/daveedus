/* ============================================================
   Startup and ambient services: rest-finished signal (beep/vibrate/flash),
   screen wake lock, service-worker registration with auto-update-and-
   reload, the first-launch tour (its demos live in howto.js), and the
   render() wrap that refreshes async bits after each full render.
   ============================================================ */
'use strict';

/* ======================= rest signal (sound + flash) ======================= */
let AC = null;
function unlockAudio(){
  /* create/resume the AudioContext inside a user gesture so iOS lets us beep later */
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx) return;
    if(!AC) AC = new Ctx();
    if(AC.state==='suspended') AC.resume();
  }catch(e){}
}
function beep(){
  if(!AC || AC.state!=='running') return;
  try{
    const t0 = AC.currentTime + 0.02;
    [[0,880],[0.22,1175]].forEach(([off,hz])=>{ /* two rising tones - "ready" */
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = 'sine'; o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t0+off);
      g.gain.linearRampToValueAtTime(0.3, t0+off+0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0+off+0.18);
      o.connect(g); g.connect(AC.destination);
      o.start(t0+off); o.stop(t0+off+0.2);
    });
  }catch(e){}
}
function restSignal(){
  if(S.restSound) beep();
  try{ if(navigator.vibrate) navigator.vibrate([180,90,180]); }catch(e){} /* no-op on iOS */
  const bar = $('#restbar');
  if(bar){ bar.classList.remove('flash'); void bar.offsetWidth; bar.classList.add('flash'); }
}

/* ======================= wake lock ======================= */
let wakeLock = null;
async function syncWakeLock(){
  const want = S.keepAwake && V.screen==='workout' && !!S.active;
  try{
    if(want && !wakeLock && 'wakeLock' in navigator){
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', ()=>{ wakeLock=null; });
    }else if(!want && wakeLock){
      await wakeLock.release(); wakeLock=null;
    }
  }catch(e){ wakeLock=null; }
}
document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState==='visible'){ syncWakeLock(); tick(); if(S.ghDirty) scheduleCloudSync(); }
});

/* a second tab or window of the app saved: this tab's copy is now the older
   one, and its next save would write it over the newer. Take the newer state
   instead (the stamp decides, like the IndexedDB check at boot). */
window.addEventListener('storage', e=>{
  if(e.key!==LS_KEY || !e.newValue) return;
  /* typing in THIS tab that is not written yet is the newest work there is:
     write it now and the other tab takes it, instead of losing it here */
  if(lsTimer){ save(); return; }
  let s = null;
  try{ s = hydrate(JSON.parse(e.newValue)); }catch(err){}
  if(!s || (s.ts||0) <= (S.ts||0)) return;
  clearTimeout(idbTimer); idbTimer = null; /* this tab's pending mirror write is stale now */
  S = s;
  ghSeq++; /* an upload in flight carries the old state: it must not mark this one synced */
  closeModal(); applyTheme();
  if(V.screen==='workout' && !S.active) V.screen = 'home';
  render();
});

/* ======================= boot ======================= */
document.addEventListener('DOMContentLoaded', async ()=>{
  applyTheme();
  /* backdrop tap closes AND re-renders - modal edits (history, targets, base
     weight) must show on the screen behind no matter how the sheet is dismissed */
  $('#modal').addEventListener('click', e=>{ if(e.target.id==='modal'){ closeModal(); render(); } });
  /* IndexedDB mirror: recovers when localStorage is empty/corrupt, and wins
     whenever it is NEWER - e.g. quota failures left localStorage stale while
     the mirror kept receiving fresh state */
  try{
    const raw = await idbGet();
    if(raw){
      const s = hydrate(typeof raw==='string' ? JSON.parse(raw) : raw);
      if(s && (!LS_OK || (s.ts||0) > (S.ts||0))){
        /* the copy being replaced is parked, never destroyed - if the stamp
           lied (clock skew) the real data is still one key away */
        if(LS_OK && S.history.length){ try{ localStorage.setItem(LS_KEY+'.bad', JSON.stringify(S)); }catch(e){} }
        S = s; save(); applyTheme();
        if(!LS_OK) toast(t('protRecovered'));
      }
    }
  }catch(e){}
  /* ask the browser to protect our storage from eviction */
  if(navigator.storage && navigator.storage.persist){
    navigator.storage.persist().catch(()=>{});
  }
  /* a push left pending by a quick close after the last workout goes out now */
  if(S.ghDirty && navigator.onLine) scheduleCloudSync();
  if(S.active) V.screen = 'workout';
  render();
  stepperInit();
  /* first launch ever: the tour, shown exactly once */
  if(!S.onboarded && !S.history.length && !S.active) openOnboarding();
  /* subtle divider under the sticky header once the page is scrolled */
  const onScroll = ()=>{ const tb=$('#topbar'); if(tb) tb.classList.toggle('scrolled', window.scrollY>4); };
  window.addEventListener('scroll', onScroll, {passive:true});
  setInterval(tick, 500);
  /* auto-update: check for a new version on every open/foreground; when the
     new service worker takes over, reload once so fresh code is used */
  if('serviceWorker' in navigator && /^https?:/.test(location.protocol)){
    try{
      if(sessionStorage.getItem('dvd-upd')){
        sessionStorage.removeItem('dvd-upd');
        toast(t('updToast'));
      }
    }catch(e){}
    navigator.serviceWorker.register('sw.js').then(reg=>{
      reg.update().catch(()=>{});
      document.addEventListener('visibilitychange', ()=>{
        if(document.visibilityState==='visible') reg.update().catch(()=>{});
      });
    }).catch(()=>{});
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', ()=>{
      if(!hadController || reloaded) return; /* first install - nothing to refresh */
      reloaded = true;
      try{ sessionStorage.setItem('dvd-upd','1'); }catch(e){}
      location.reload();
    });
  }
});

/* ===== first-launch tour: five short cards, never shown again =====
   1 how to start (a code, a ready program, or one's own) with kg or lb and the
   way back for a new phone; 2 the style; 3-5 rows of "How it works" (howto.js),
   one title, one text and one demo for both. The last card says where the rest is. */
const OB_STEPS = ['start','style','last','type','swap'];
/* closing the tour re-renders: the first card can change the unit, and Home was
   already drawn before the tour opened. "Build my own" ends in its editor. */
function obClose(){
  closeModal();
  const g = V.obGo; V.obGo = null;
  if(g && S.folders.some(f=>f.id===g)) openSplit(g); else render();
  if(V.obToast){ toast(V.obToast); V.obToast = null; } /* "Program ... added", from the code card */
}
function openOnboarding(){
  S.onboarded = 1; save(); /* even a backdrop dismiss counts as seen */
  V.ob = 0; V.obGo = null; V.obToast = null;
  renderOb();
}
function renderOb(){
  V.obCode = 0;
  const i = V.ob||0, id = OB_STEPS[i], N = OB_STEPS.length;
  const dots = Array.from({length:N},(_,j)=>`<span class="obdot${j===i?' on':''}"></span>`).join('');
  const dotRow = `<div style="display:flex;justify-content:center;gap:6px;margin:16px 0">${dots}</div>`;
  const head = txt => `<h3>${txt}<button class="x" onclick="obClose()">✕</button></h3>`;
  const next = `<button class="btn primary" onclick="V.ob++; renderOb()">${t('obNext')}</button>`;
  if(id==='start'){
    const way = (fn, label, sub) => `<button class="swapitem obway" onclick="${fn}"><span class="sn">${label}<small>${sub}</small></span><span class="obr-go">›</span></button>`;
    openModal(head(t('obwT')) + `
      <div class="obbody">${t('obwB')}</div>
      <div class="obq">${t('obStartQ')}</div>
      <div class="swaplist">
        ${way('obCodeCard()', t('obStartCode'), t('obStartCodeB'))}
        ${way('V.ob=1; renderOb()', t('obStartReady'), t('obStartReadyB'))}
        ${way('obOwn()', t('obStartOwn'), t('obStartOwnB'))}
      </div>
      <div class="setline obunit">
        <span class="lb">${t('setUnit')}</span>
        <div class="seg">
          <button class="${(S.unit||'kg')==='kg'?'on':''}" onclick="S.unit='kg';save();renderOb()">kg</button>
          <button class="${S.unit==='lb'?'on':''}" onclick="S.unit='lb';save();renderOb()">lb</button>
        </div>
      </div>
      <button class="obrestore" onclick="obRestore()">${ACT_ICONS.dl}<span>${t('obRestoreBtn')}</span><span class="obr-go">›</span></button>
      ${dotRow}`);
    return;
  }
  /* theme and style: every pick applies at once, so the card is its own preview */
  if(id==='style'){
    openModal(head(t('setStyle')) + `
      <div class="obbody">${t('obStyleB')}</div>
      <div class="card">
        <div class="setline">
          <span class="lb">${t('setTheme')}</span>
          <div class="seg">
            <button class="${S.theme!=='light'?'on':''}" onclick="S.theme='dark';save();applyTheme();renderOb()">${t('themeDark')}</button>
            <button class="${S.theme==='light'?'on':''}" onclick="S.theme='light';save();applyTheme();renderOb()">${t('themeLight')}</button>
          </div>
        </div>
        <div class="swaplist" style="margin-top:12px">${skinRowsHtml("S.skin='KEY';save();applyTheme();renderOb()")}</div>
      </div>
      ${dotRow}${next}`);
    return;
  }
  const last = i === N-1;
  openModal(head(howTitle(id)) + `${obDemo(id)}
    <div class="obbody">${howText(id)}</div>
    ${last ? `<div class="obhint">${t('obHowWhere')}</div>` : ''}
    ${dotRow}
    ${last ? `<button class="btn primary" onclick="obClose()">${t('obDone')}</button>` : next}`);
}
/* "I have a program code": the code field inside the tour, with a way back. A
   program that comes in becomes the one to train (firstProgram in data.js) and
   the tour goes on to the style card. */
function obCodeCard(){
  openModal(`<h3>${t('obStartCode')}<button class="x" onclick="obClose()">✕</button></h3>
    <div style="color:var(--dim);font-size:14px;margin:0 4px 10px">${t('tplImportHint')}</div>
    <textarea class="codebox" id="import-code" placeholder="DVD1...."></textarea>
    <button class="btn primary" style="margin-top:12px" onclick="doImport()">${t('tplImportBtn')}</button>
    <button class="btn ghostbtn" onclick="V.ob=0; renderOb()">${t('askBack')}</button>`);
  V.obCode = 1;
  setTimeout(()=>{ const el = $('#import-code'); if(el) el.focus(); }, 50);
}
/* "Build my own": an empty program to fill in, and the ready ones out of the way
   (archived, never deleted). The tour ends in its editor. */
function obOwn(){
  archiveReady();
  const f = { id:uid(), name:t('folderDefault'), open:true, pinned:true };
  S.folders.push(f);
  V.obGo = f.id;
  save();
  V.ob = 1; renderOb();
}

/* moving from another phone: the data comes back from a backup code or from
   the GitHub repository it syncs to - offered on the very first card, so a
   returning lifter never has to sit through the tour or hunt in Settings */
function obRestore(){
  openModal(`<h3>${t('obRestoreT')}<button class="x" onclick="obClose()">✕</button></h3>
    <div class="obbody">${t('obRestoreB')}</div>
    <button class="btn primary" onclick="openImportModal('bak')">${ACT_ICONS.dl} ${t('obRestoreCode')}</button>
    <button class="btn" onclick="obCloud()">${ACT_ICONS.restore} ${t('obRestoreCloud')}</button>
    <button class="btn ghostbtn" onclick="V.ob=0; renderOb()">${t('askBack')}</button>`);
}
function obCloud(){
  closeModal(); go('settings');
  setTimeout(()=>{
    const r = $('#gh-repo') || $('#gh-status');
    if(r){ r.scrollIntoView({ block:'center' }); if(r.focus) r.focus(); }
  }, 80);
}

/* screens with async bits need a follow-up after each full render */
const _origRender = render;
render = function(){
  _origRender();
  if(V.screen==='exercises') renderExList();
  if(V.screen==='settings'){ updatePersistStatus(); updateGhStatus(); }
  if(V.screen==='history') rhythmYearScroll();
};

