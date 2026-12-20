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

/* ===== first-launch tour: a few short cards, never shown again ===== */
/* closing the tour re-renders: step 0 can change the unit, and Home was
   already drawn before the tour opened */
function obClose(){ closeModal(); render(); }
function openOnboarding(){
  S.onboarded = 1; save(); /* even a backdrop dismiss counts as seen */
  V.ob = 0;
  renderOb();
}
/* the cards after the first one are rows of "How it works" (howto.js): one
   title, one text and one demo for both */
const OB_STEPS = ['welcome','last','type','swap','warm','star','bw','backup'];
function renderOb(){
  const i = V.ob||0;
  const N = OB_STEPS.length + 1;
  const dots = Array.from({length:N},(_,j)=>`<span class="obdot${j===i?' on':''}"></span>`).join('');
  const dotRow = `<div style="display:flex;justify-content:center;gap:6px;margin-bottom:16px">${dots}</div>`;
  /* step 0: units, theme and skin - every pick applies INSTANTLY, so the sheet
     itself is the live preview before Next is ever pressed */
  if(i===0){
    openModal(`<h3>Daveedus<button class="x" onclick="obClose()">✕</button></h3>
      <button class="obrestore" onclick="obRestore()">${ACT_ICONS.dl}<span>${t('obRestoreBtn')}</span><span class="obr-go">›</span></button>
      <div class="card">
        <div class="setline">
          <span class="lb">${t('setUnit')}</span>
          <div class="seg">
            <button class="${(S.unit||'kg')==='kg'?'on':''}" onclick="S.unit='kg';save();renderOb()">kg</button>
            <button class="${S.unit==='lb'?'on':''}" onclick="S.unit='lb';save();renderOb()">lb</button>
          </div>
        </div>
        <div class="setline">
          <span class="lb">${t('setTheme')}</span>
          <div class="seg">
            <button class="${S.theme!=='light'?'on':''}" onclick="S.theme='dark';save();applyTheme();renderOb()">${t('themeDark')}</button>
            <button class="${S.theme==='light'?'on':''}" onclick="S.theme='light';save();applyTheme();renderOb()">${t('themeLight')}</button>
          </div>
        </div>
        <div style="color:var(--dim);font-size:13px;margin:12px 0 8px">${t('setStyle')}</div>
        <div class="swaplist">${skinRowsHtml("S.skin='KEY';save();applyTheme();renderOb()")}</div>
      </div>
      ${dotRow}
      <button class="btn primary" onclick="V.ob=1;renderOb()">${t('obNext')}</button>`);
    return;
  }
  const id = OB_STEPS[i-1], lastStep = i === N-1;
  openModal(`<h3>${howTitle(id)}<button class="x" onclick="obClose()">✕</button></h3>
    ${obDemo(id)}
    <div class="obbody">${howText(id)}</div>
    ${dotRow}
    <button class="btn primary" onclick="${lastStep?'obClose()':'V.ob++; renderOb()'}">${lastStep?t('obDone'):t('obNext')}</button>`);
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

