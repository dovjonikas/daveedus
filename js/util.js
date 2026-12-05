/* ============================================================
   Small pure-ish helpers used by every screen: DOM shortcut, escaping,
   number/time/date formatting, normReps, woVolume (THE volume formula),
   toast + undo toast, clipboard, and the skin registry with applyTheme.
   Unit conversion and exercise lookups live in state.js (they read S).
   Nothing here renders screens or mutates S (except applyTheme reading S.theme).
   ============================================================ */
'use strict';

/* ======================= helpers ======================= */
const $ = s => document.querySelector(s);
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,
  c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function parseNum(v){
  if(v==null || v==='') return NaN;
  return parseFloat(String(v).replace(',','.'));
}
function fmtW(w){
  if(w==null || isNaN(w)) return '';
  return String(Math.round(w*100)/100);
}
/* normalize a template target to a clean "N" or "N-M" string (1..max, default 50 for reps) */
function normReps(v, max){
  max = max || 50;
  if(v==null) return '10';
  const m = String(v).replace(/[^\d-]/g,'').match(/^(\d+)(?:\s*-\s*(\d+))?/);
  if(!m) return '10';
  const clamp = n => Math.max(1, Math.min(max, parseInt(n,10)||10));
  let lo = clamp(m[1]);
  if(m[2]!=null && m[2]!==''){
    let hi = clamp(m[2]);
    if(hi < lo){ const x=lo; lo=hi; hi=x; }
    return lo===hi ? String(lo) : lo+'-'+hi;
  }
  return String(lo);
}
/* session volume in kg: work sets only (warmups excluded), counted on the TOTAL
   load moved - x2 pairs doubled, machine base and (on bodyweight lifts) the
   lifter's own weight added. THE one volume formula: the finish summary, history
   rows, every chart and the CSV export all agree on it.
   Time-based work is skipped outright - kg x seconds is not a volume. */
function woVolume(exs){
  return exs.reduce((a,e)=>{
    if(isTimeEx(e.k)) return a;
    const add = (isBwEx(e.k) ? (e.bw||0) : 0) + (e.mb||0);
    const mul = e.x2 ? 2 : 1;
    /* an assisted set logged with no body weight is -30 kg: it moved something, never less than nothing */
    return a + e.sets.filter(s=>!s.warm)
      .reduce((b,s)=>b+Math.max(0, s.weight*mul+add)*s.reps, 0);
  }, 0);
}
/* estimated one-rep max from ONE set's total load. A single IS its own one-rep
   max; from two reps up, Epley. THE formula: records, trends, charts, the set
   colour and the mastery fact all read it, so a tested max and a training
   estimate sit on one scale (Epley's 1 + 1/30 would inflate every single by 3%). */
function e1rmOf(total, reps){ return reps===1 ? total : total*(1+reps/30); }
/* does a history entry count toward RECORDS (best lift, rep maxes, the PR feed)?
   Archived never. A deload pass never - except a max test done on it: a single
   tested on a light week is still the heaviest thing ever lifted. Training
   readers (trends, ghosts, waves, progression) skip max tests outright - a test
   is a measurement, and one bad test morning is not a strength trend. */
function isRecordEntry(h, e){ return !h.arch && (!h.dl || !!e.max); }
/* the fold-out "Archive (n)" header at the bottom of a list - History and
   Programs share it, so both archives open and read the same way */
function archHeadHtml(open, n, onclick){
  return `<h2 class="sec" style="cursor:pointer" onclick="${onclick}">${open?'▾':'▸'} ${t('archTitle')} (${n})</h2>`;
}
function fmtTime(sec){
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec/3600), m = Math.floor(sec%3600/60), s = sec%60;
  return h>0 ? h+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')
             : m+':'+String(s).padStart(2,'0');
}
function fmtClock(iso){
  return new Date(iso).toLocaleTimeString(uiLocale(), { hour:'2-digit', minute:'2-digit' });
}
function fmtDate(iso){
  return new Date(iso).toLocaleDateString(uiLocale(),
    { month:'short', day:'numeric', weekday:'short' });
}
/* is this ISO timestamp on today's date, in the device's own calendar */
function isTodayIso(iso){ return new Date(iso).toDateString() === new Date().toDateString(); }
function fmtDateY(iso){
  return iso ? new Date(iso).toLocaleDateString(uiLocale(), { day:'numeric', month:'short', year:'numeric' }) : '—';
}
function daysAgoStr(iso){
  const one = 24*3600*1000;
  const a = new Date(iso); a.setHours(0,0,0,0);
  const b = new Date();    b.setHours(0,0,0,0);
  const n = Math.round((b-a)/one);
  if(n<=0) return t('today');
  if(n===1) return t('yesterday');
  return t('daysAgo',{n});
}
/* ===== haptics: a light tick under the finger when a set is checked =====
   Android: navigator.vibrate(). iPhone: Safari has no vibrate(), but a native
   switch control ticks when it is toggled - and since iOS 26.5 only when the
   finger itself toggles it (script-made clicks were shut out). So a button that
   should tick carries a hidden switch under a label that covers the button
   (hapLabel): the real tap lands on the label, toggles the switch - the tick -
   and the switch's change event runs the action. The button's own onclick
   (hapClick) only acts when the button itself is the target, i.e. a keyboard
   press, so the action never runs twice. Off with the setting. */
function haptic(){
  if(S.haptics===false) return;
  /* only inside a real tap: browsers refuse (and log) a buzz without one */
  if(navigator.userActivation && !navigator.userActivation.isActive) return;
  try{ if(typeof navigator.vibrate==='function') navigator.vibrate(12); }catch(e){}
}
function hapLabel(action){
  if(S.haptics===false) return '';
  return `<label class="hap" aria-hidden="true"><input type="checkbox" switch tabindex="-1" onclick="event.stopPropagation()" onchange="${action}"></label>`;
}
function hapClick(action){ return S.haptics===false ? action : `if(event.target===this){${action}}`; }
function toast(msg){
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(()=>el.classList.remove('show'), 2200);
}
/* destructive actions apply immediately and offer a single-slot Undo for a few
   seconds instead of an "Are you sure?" dialog - restore() must fully reverse
   the deletion (the caller captured whatever it needs beforehand).
   It owns its own element: an incidental toast fired meanwhile must never take
   away the only way back, and the sheet layer covers it so a modal built on
   now-stale indices cannot be undone from underneath. */
/* over: the sheet the deletion came from redraws itself from the data (the
   body-weight list), so its Undo may sit on top of the sheet instead */
function undoToast(msg, restore, over){
  const el = $('#undo');
  el.innerHTML = `<span class="um">${esc(msg)}</span><button id="undo-btn">${t('undoBtn')}</button>`;
  el.classList.toggle('over', !!over);
  el.classList.add('show');
  const hide = ()=>{ el.classList.remove('show'); clearTimeout(undoToast._t); };
  $('#undo-btn').onclick = ()=>{ hide(); restore(); save(); render(); };
  clearTimeout(undoToast._t);
  undoToast._t = setTimeout(hide, 5000);
}
/* iOS 26 can leave the visual viewport scrolled after the keyboard closes
   (visualViewport.offsetTop stays above 0 - a WebKit bug, fixed in 26.1 for
   some layouts, not all). Everything fixed to the bottom then floats up by
   that much until the next tab switch. How far: */
function vvLift(vv){
  vv = vv || window.visualViewport;
  if(!vv || Math.abs((vv.scale||1) - 1) > 0.01) return 0;
  const a = document.activeElement;
  if(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return 0; /* typing: the bars belong behind the keyboard */
  const lift = vv.offsetTop + vv.height - window.innerHeight;
  return lift > 0.5 ? Math.round(lift) : 0;
}
/* put the bottom bars back on the edge (the tab bar, toasts and sheets read
   --vvlift); returns the correction in px, 0 when nothing floats */
function settleBars(vv){
  const lift = vvLift(vv);
  document.documentElement.style.setProperty('--vvlift', lift+'px');
  return lift;
}
function copyText(txt){
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(()=>toast(t('copied')), ()=>copyFallback(txt));
  }else copyFallback(txt);
}
function copyFallback(txt){
  const ta = document.createElement('textarea');
  ta.value = txt; ta.style.position='fixed'; ta.style.opacity='0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); toast(t('copied')); }catch(e){}
  ta.remove();
}

/* ======================= theme + skin ======================= */
/* Two independent axes: data-theme (dark/light, "auto" resolves here) and
   data-skin (see SKIN_META for the registry). CSS owns the palettes;
   this only stamps the attributes and keeps the browser-chrome color in step. */
const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');
const SKIN_META = { /* status-bar color per skin+mode, matches each --atmo top tone */
  zaza:     { dark:'#150c28', light:'#f0f2ec' },
  locked:   { dark:'#000000', light:'#f5f5f5' },
  golden:   { dark:'#1c1610', light:'#e9dfc9' },
  spooder:  { dark:'#101a3c', light:'#dde5f8' },
  batman:   { dark:'#0c1016', light:'#e9eaee' },
  kitty:    { dark:'#2c1522', light:'#ffe9f1' },
  monster:  { dark:'#f2f3f5', light:'#fafafb' }
};
/* skin-picker swatches: each shows the skin's DARK sky (atmo-top -> bg gradient)
   plus its accent dot(s) - dark, because that is what most pickers happen in
   and what makes the row identifiable at a glance. Object ORDER is the picker
   order: Locked In first (the default), then the rest of the ONE-dot skins,
   then the TWO-dot skins. A new skin needs an entry here, in SKIN_META and a
   CSS token block (confetti reads the live tokens, nothing to sync). Retired
   skins (villain/old, ice, stim, aero, princess) fall back to locked via
   hydrate/applyBak validation - no migration code needed. */
const SKIN_PREVIEW = {
  locked:   { bg:'linear-gradient(135deg,#1f1f1f,#000000)', accent:'#f5f5f5' },
  batman:   { bg:'linear-gradient(135deg,#232b3a,#05060a)', accent:'#ffd60a' },
  golden:   { bg:'linear-gradient(135deg,#332714,#120e08)', accent:'#e0a32e' },
  monster:  { bg:'linear-gradient(135deg,#ffffff,#dcdee2)', accent:'#111214', accent2:'#78bee6' },
  kitty:    { bg:'linear-gradient(135deg,#3a1c2c,#1c0f16)', accent:'#ff5c8a', accent2:'#fff1f6' },
  spooder:  { bg:'linear-gradient(135deg,#1a2c63,#070a18)', accent:'#f43f4b', accent2:'#4f74ff' },
  zaza:     { bg:'linear-gradient(135deg,#2a1856,#0a0712)', accent:'#4ade80', accent2:'#a855f7' }
};
function applyTheme(){
  const mode = S.theme==='auto' ? (mediaDark.matches?'dark':'light') : S.theme;
  const el = document.documentElement;
  el.dataset.theme = mode;
  const skin = SKIN_META[S.skin] ? S.skin : 'locked';
  el.dataset.skin = skin; /* every skin has a data-skin block; bare :root is only the fallback layer */
  const meta = $('#themecolor');
  if(meta) meta.content = SKIN_META[skin][mode];
}
mediaDark.addEventListener('change', ()=>{ if(S.theme==='auto') applyTheme(); });

