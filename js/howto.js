/* ============================================================
   How it works: every feature as one looping demo and a sentence or two, on a
   screen of its own (the first row of Settings, the last item of an exercise's
   ⋯ menu). The first-launch tour in boot.js shows a few of the same rows, so a
   card of the tour and its row here are one title, one text and one demo.
   Below them: the one-time tips on the workout card, for the two chips nobody
   can guess (×2 and the machine's own weight).
   ============================================================ */
'use strict';

/* id: [title, text] - i18n keys */
const HOW = {
  last:['ob1T','ob1B'], type:['ob2T','ob2B'], rest:['hwRestT','hwRestB'], note:['hwNoteT','hwNoteB'],
  base:['hwBaseT','hwBaseB'], x2:['hwX2T','hwX2B'], warm:['ob5T','ob5B'], plates:['plates','hwPlatesB'],
  bwlift:['hwBwT','hwBwB'],
  extra:['hwExtraT','hwExtraB'], swap:['ob4T','ob4B'], remove:['hwRemT','hwRemB'],
  target:['hwTgtT','hwTgtB'], superset:['hwSsT','hwSsB'],
  star:['ob6T','ob6B'], codes:['hwCodesT','hwCodesB'], weekday:['hwWdT','hwWdB'],
  drop:['dropTog','hwDropB'], bo:['hwBoT','hwBoB'], wave:['waveTitle','hwWaveB'],
  max:['maxSess','hwMaxB'], deload:['dlBtn','hwDlB'],
  bw:['obBwT','obBwB'], backup:['ob3T','ob3B']
};
const HOW_GROUPS = [
  ['howLog',     ['last','type','rest','note']],
  ['howLoad',    ['base','x2','warm','plates','bwlift']],
  ['howEdit',    ['extra','swap','remove','target','superset']],
  ['tabProgram', ['star','codes','weekday']],
  ['howLater',   ['drop','bo','wave','max','deload']],
  ['howData',    ['bw','backup']]
];
function howTitle(id){ return t(HOW[id][0]); }
function howText(id){ return t(HOW[id][1], { c:'+'+unitL() }); }

/* ======================= the screen ======================= */
function htmlHow(){
  return HOW_GROUPS.map(([g, ids])=>`<h2 class="sec">${t(g)}</h2>
    <div class="card howcard">${ids.map(id=>{
      const on = V.how===id;
      return `<button class="howrow${on?' on':''}" id="how-${id}" aria-expanded="${on}" onclick="toggleHow('${id}')">
          <span>${howTitle(id)}</span>${ACT_ICONS.chevron}</button>` +
        (on ? `<div class="howbody">${obDemo(id)}<div class="obbody">${howText(id)}</div></div>` : '');
    }).join('')}</div>`).join('');
}
/* from = the screen it was opened from: back goes there, to the same spot */
function openHow(from){
  V.how = null; V.howFrom = from; V.howY = window.scrollY || 0;
  go('how');
}
function howBack(){ return V.howFrom==='workout' && S.active ? 'workout' : 'settings'; }
function closeHow(){
  const to = howBack();
  go(to);
  if(to===V.howFrom && window.scrollTo) window.scrollTo(0, V.howY);
}
/* one row open at a time. The row above may close and take its demo with it:
   the page follows, so the tapped row stays under the thumb */
function toggleHow(id){
  const row = () => document.getElementById('how-'+id);
  const old = row(), was = old ? old.getBoundingClientRect().top : 0;
  const keys = !!old && document.activeElement===old;
  V.how = V.how===id ? null : id;
  render();
  const el = row();
  if(!el) return;
  window.scrollBy(0, el.getBoundingClientRect().top - was);
  if(keys) el.focus({ preventScroll:true }); /* the keyboard keeps its place; a tap must not draw a focus ring */
  const body = document.querySelector('.howbody');
  if(body) body.scrollIntoView({ block:'nearest', behavior:'smooth' }); /* a row low on the screen opens into view */
}

/* ======================= the demos =======================
   A demo is a film of two to four still frames, each one the app's own markup
   with the app's own classes and words. The frames lie on top of each other and
   appear one after another (style.css, "demos"); the dot is the finger. Numbers
   come in the lifter's unit, and what the app would work out - plates, warm-up
   loads, a wave - is worked out here by the same functions. */
const OB_TAP = '<span class="obtap"></span>';
function obFilm(...frames){
  return `<div class="obdemo" aria-hidden="true" inert><div class="obfilm f${frames.length}">${
    frames.map(f=>`<div class="obf">${f}</div>`).join('')}</div></div>`;
}
/* ' obon' on what the finger touches, the dot inside it */
const obOn = tap => tap ? ' obon' : '';
const obDot = tap => tap ? OB_TAP : '';
function obHead(k, right){
  return `<div class="exhead"><div class="exname">${esc(exName(k))}</div>${right||''}</div>`;
}
const obMore = tap => `<button class="minibtn${obOn(tap)}">${ACT_ICONS.more}${obDot(tap)}</button>`;
const obTarget = (txt, tap) => `<div class="extarget${obOn(tap)}">${txt}${obDot(tap)}</div>`;
const obChip = (txt, cls, tap) => `<button class="x2chip${cls?' '+cls:''}${obOn(tap)}">${txt}${obDot(tap)}</button>`;
function obHdr(chip, col){
  return `<div class="setgrid nod hdr"><div>${t('woSet')}</div><div>${t('woPrev')}</div>
    <div>${col||unitL()}${chip?' '+chip:''}</div><div>${t('woReps')}</div><div>${ACT_ICONS.check}</div></div>`;
}
/* one set row. n = its number ('W' a warm-up, 'D' a drop); w, r = the numbers;
   typed = in the fields ('w': only the weight, the cursor still there), else
   grey - or the program's blue with plan; done, cur, or else it waits its turn;
   tap = where the finger lands: 'w' the weight, 'ok' the check; side = a sixth
   column, for the drop-set button */
function obRow(o){
  const field = (v, typed, cls, tap) => {
    const i = `<input type="text" readonly tabindex="-1" class="${cls}" ${typed?'value':'placeholder'}="${v}">`;
    return tap ? `<div class="obon">${i}${OB_TAP}</div>` : i;
  };
  const plan = o.plan ? 'plan' : '';
  return `<div class="setrow-wrap ${o.done?'done':o.cur?'':'locked'}${o.n==='D'?' droprow':''}"><div class="setgrid${o.side?'':' nod'}">
    <button class="setnum${o.n==='W'?' warm':o.n==='D'?' dropn':''}${o.extra?' xtra':''}">${o.n}</button>
    <div class="prev">${o.prev||'—'}</div>
    ${field(o.w, o.typed, o.typed==='w'?'obfoc':plan, o.tap==='w')}${field(o.r, o.typed && o.typed!=='w', plan)}
    <button class="checkbtn${o.done?' done':o.cur?' cur':''}">${ACT_ICONS.check}${obDot(o.tap==='ok')}</button>${o.side||''}
  </div></div>`;
}
function obCtl(addTap, note, noteTap){
  return `<div class="setctl"><button class="${obOn(addTap)}">${t('woAddSet')}${obDot(addTap)}</button><button>${t('woRemoveSet')}</button>
    <button class="notebtn${note?' on':''}${obOn(noteTap)}">${ACT_ICONS.note}${obDot(noteTap)}</button></div>`;
}
/* a slice of the ⋯ menu: [icon, label, tap, class] */
function obMenu(...items){
  return `<div class="swaplist">${items.map(([icon, label, tap, cls])=>menuRow((cls||'')+obOn(tap), icon, label+obDot(tap))).join('')}</div>`;
}
const obBtn = (cls, label, tap) => `<button class="btn ${cls}${obOn(tap)}">${label}${obDot(tap)}</button>`;
const obSum = txt => `<div class="sumline">${txt}</div>`;
const obToast = txt => `<div class="obtoast"><span>${txt}</span></div>`;
const obSheet = (title, body) => `<div class="obttl">${title}</div>${body}`;
/* the way to a training tool: ⋯, More, then the tool with its dim line */
const obToMore = () => obMenu([ACT_ICONS.x, t('woDelExBtn'), 0, 'danger'], [ACT_ICONS.more, t('moreBtn'), 1]);
const obTool = (icon, label, sub, tap) => [icon, `${label}<small>${t(sub)}</small>`, tap];

const OB_DEMOS = {
  last(q, u){
    const w = q(60,135);
    const card = n => obHdr() + [8,8,7].map((r,i)=>obRow({ n:i+1, prev:`${w} ${u} × ${r}`, w, r,
      done:i<n, typed:i<n, cur:i===n, tap:i===n && n<2 ? 'ok' : '' })).join('');
    return [card(0), card(1), card(2)];
  },
  type(q, u){
    const w = q(40,40), up = q(42.5,45), prev = `${w} ${u} × 10`;
    const next = st => obRow({ n:2, prev, w, r:10, ...st });
    return [
      obHdr() + obRow({ n:1, prev, w, r:10, cur:1, tap:'w' }) + next(),
      obHdr() + obRow({ n:1, prev, w:up, r:10, typed:'w', cur:1, tap:'ok' }) + next(),
      obHdr() + obRow({ n:1, prev, w:up, r:10, typed:1, done:1 }) + next({ cur:1 })
    ];
  },
  rest(q, u){
    const w = q(60,135), prev = `${w} ${u} × 8`;
    const row = (n, st) => obRow({ n, prev, w, r:8, ...st });
    const bar = (s, done) => `<div class="restbar target${done?' done':''}"><div class="rfill" style="width:${s/1.2}%"></div>
      <button class="adj">−15</button><span class="mid"><span class="pulse"></span>
      <span class="tm">${t('restLabel')} ${fmtTime(s)} / ${fmtTime(120)}</span></span>
      <button class="adj">+15</button><button class="rrst">${ACT_ICONS.restore}</button></div>`;
    const rests = (s, done) => row(1, { typed:1, done:1 }) + bar(s, done) + row(2, { cur:1 });
    return [row(1, { cur:1, tap:'ok' }) + row(2) + row(3), rests(1), rests(65), rests(120, true)];
  },
  note(q, u){
    const k = 'seated-cable-row', was = `${q(45,100)} ${u} × 10`, now = `${q(50,110)} ${u} × 10`, w = q(50,110);
    const logged = obHdr() + obRow({ n:3, prev:was, w, r:10, typed:1, done:1 });
    return [
      obHead(k, obMore()) + logged + obCtl(0, 0, 1),
      obHead(k, obMore()) + `<div class="noterow"><input class="exnote" readonly tabindex="-1" value="${t('hwNoteEg')}">
        <button class="noteperm">${ACT_ICONS.pin}</button></div>` + logged + obCtl(0, 1),
      obHead(k, obMore()) + `<div class="lastnote">${ACT_ICONS.note} <span>${t('hwNoteEg')}</span></div>` +
        obHdr() + obRow({ n:1, prev:now, w, r:10, cur:1 }) + obCtl()
    ];
  },
  base(q, u){
    const k = 'leg-press', b = q(50,100), p = q(80,180);
    const on = obChip('+'+b, 'on');
    return [
      obHead(k, obMore()) + obHdr(obChip('+'+u, '', 1)) + obRow({ n:1, w:u, r:'×', cur:1 }),
      obSheet(t('baseLabel'), `<div class="obfield"><input class="nameinput obfoc" readonly tabindex="-1" value="${b}"><span>${u}</span></div>` +
        obBtn('primary', ACT_ICONS.check+' '+t('saveDone'), 1)),
      obHead(k, obMore()) + obHdr(on) + obRow({ n:1, w:p, r:10, typed:1, cur:1, tap:'ok' }),
      obHead(k, obMore()) + obHdr(on) + obRow({ n:1, w:p, r:10, typed:1, done:1 }) + obSum(loadSumTxt(k, b, p))
    ];
  },
  x2(q, u){
    const k = 'incline-db-press', w = q(20,45);
    return [
      obHead(k, obMore()) + obHdr(obChip('×2', '', 1)) + obRow({ n:1, w:u, r:'×', cur:1 }),
      obHead(k, obMore()) + obHdr(obChip('×2', 'on')) + obRow({ n:1, w, r:10, typed:1, cur:1, tap:'ok' }),
      obHead(k, obMore()) + obHdr(obChip('×2', 'on')) + obRow({ n:1, w, r:10, typed:1, done:1 }) + obSum(`${w} + ${w} = ${w*2} ${u}`)
    ];
  },
  warm(q, u){
    const k = 'bench-press', w = q(70,105), prev = `${w} ${u} × 5`;
    const loads = warmupLoads(w, plateBars()[0], PLATE_DEF[u], q(20,45)), reps = [10].concat(WARM_REPS[loads.length-1]);
    const W = tap => `<button class="minibtn warm${obOn(tap)}">W${obDot(tap)}</button>`;
    const row = (n, st) => obRow({ n, prev, w, r:5, ...st });
    return [
      obHead(k, W(1) + obMore()) + row(1, { cur:1 }) + loads.map((_, i)=>row(i+2)).join(''),
      obHead(k, W() + obMore()) + loads.map((x, i)=>obRow({ n:'W', w:x, r:reps[i], typed:1, cur:i===0 })).join('') + row(1)
    ];
  },
  plates(q, u){
    const k = 'back-squat', w = q(100,225), bar = plateBars()[0], side = (w-bar)/2;
    return [
      obHead(k, obMore(1)) + obHdr() + obRow({ n:1, prev:`${w} ${u} × 5`, w, r:5, cur:1 }),
      obMenu([ACT_ICONS.swap, t('swapTitle')], [ACT_ICONS.plates, t('plates'), 1]),
      `<div class="setline"><span class="lb">${w} ${u}</span><div class="seg"><button class="on">${t('platesBar')} ${bar} ${u}</button></div></div>` +
        sidePlatesHtml(side, platesFor(side, PLATE_DEF[u]).used)
    ];
  },
  bwlift(q, u){
    const k = 'pull-up', body = q(78,172), add = q(10,25), was = q(7.5,20), prev = `+${was} ${u} × 6`;
    const top = obHead(k, obMore()) + `<div class="bwline"><span class="bwlbl">${ACT_ICONS.scale} ${t('woBwCol')}</span>
      <div class="bwstepper"><button class="bwstep">▾</button><input class="bwinput" readonly tabindex="-1" value="${body}"><button class="bwstep">▴</button></div>
      <span class="bwu">${u}</span></div>` + obHdr('', t('woAddCol'));
    return [
      top + obRow({ n:1, prev, w:was, r:6, cur:1, tap:'w' }),
      top + obRow({ n:1, prev, w:add, r:6, typed:'w', cur:1, tap:'ok' }),
      top + obRow({ n:1, prev, w:add, r:6, typed:1, done:1 }) + obSum(t('sumBw', { b:body, a:add, s:body+add, u }))
    ];
  },
  extra(q, u){
    const k = 'bench-press', w = q(60,135), prev = `${w} ${u} × 8`;
    const head = n => obHead(k, obTarget(n+'×8') + obMore());
    const third = obRow({ n:3, prev, w, r:8, typed:1, done:1 });
    const fourth = extra => obRow({ n:4, w, r:8, cur:1, extra });
    return [
      head(3) + obHdr() + third + obCtl(1),
      head(3) + obHdr() + third + fourth(1) + obCtl() + `<div class="todayline"><span>${t('extraSet1')}</span><button class="obon">${t('keepBtn')}${OB_TAP}</button></div>`,
      head(4) + obHdr() + third + fourth() + obCtl() + obToast(t('keptSetN', { w:'Upper A', n:4, e:exName(k) }))
    ];
  },
  swap(q, u){
    const k = 'bench-press', alt = 'db-bench-press', prev = `${q(60,135)} ${u} × 8`, own = `${q(24,55)} ${u} × 9`;
    const opt = (x, on, tap) => `<div class="swapitem${on?' on':''}${obOn(tap)}"><span class="sn">${esc(exName(x))}${
      x===k ? ` <span class="basetag">${t('swapPlanned')}</span>` : ''}</span>${obDot(tap)}</div>`;
    return [
      obHead(k, obMore(1)) + obHdr() + obRow({ n:1, prev, w:q(60,135), r:8, cur:1 }),
      obMenu([ACT_ICONS.swap, t('swapTitle'), 1], [ACT_ICONS.plates, t('plates')]),
      `<div class="swaplist">${opt(k, 1)}${opt(alt, 0, 1)}</div>`,
      obHead(alt, obMore()) + `<div class="altbar">${ACT_ICONS.swap}<span>${t('woAltBack')} ${esc(exName(k))}</span></div>` +
        obHdr() + obRow({ n:1, prev:own, w:q(24,55), r:9, cur:1 })
    ];
  },
  remove(q, u){
    const k = 'triceps-pushdown', w = q(25,60);
    const opt = (cls, label) => `<div class="swapitem${cls}"><span class="sn">${label}</span></div>`;
    return [
      obHead(k, obMore(1)) + obHdr() + obRow({ n:1, prev:`${w} ${u} × 12`, w, r:12, cur:1 }),
      obMenu([ACT_ICONS.link, t('superset')], [ACT_ICONS.x, t('woDelExBtn'), 1, 'danger']),
      obSheet(esc(t('rmTitle', { n:exName(k) })), `<div class="swaplist">${opt('', t('rmToday'))}${opt(' danger', t('rmGood', { w:'Upper A' }))}</div>`)
    ];
  },
  target(q, u){
    const k = 'db-row', w = q(30,70), prev = `${w} ${u} × 10`;
    const card = (sets, tap) => obHead(k, obTarget(sets+'×8-10', tap) + obMore()) + obHdr() + obRow({ n:1, prev, w, r:10, cur:1 });
    const num = (v, tap) => `<div class="numfield"><button>−</button><span class="val">${v}</span><button class="${obOn(tap)}">+${obDot(tap)}</button></div>`;
    return [
      card(3, 1),
      obSheet(esc(exName(k)), `<div class="ctlrow"><span class="clbl">${t('daySets')}</span>${num(3, 1)}</div>
        <div class="ctlrow"><span class="clbl">${t('dayReps')}</span>${num(8)}<span class="rgdash">-</span>${num(10)}</div>`),
      card(4)
    ];
  },
  superset(){
    const a = 'db-curl', b = 'triceps-pushdown';
    const pair = (link, tap) => `<div class="obcard">${obHead(a, obTarget('3×10') + obMore(tap))}</div>${link||''}
      <div class="obcard">${obHead(b, obTarget('3×12') + obMore())}</div>`;
    return [
      pair('', 1),
      obMenu([ACT_ICONS.plates, t('plates')], [ACT_ICONS.link, t('superset'), 1]),
      pair(`<div class="ssline">${ACT_ICONS.link} ${t('superset')}</div>`)
    ];
  },
  star(){
    const prog = (name, n, tap) => `<div class="tplbtn"><div class="tinfo"><div class="tname">${name} <small>(${n})</small></div></div>
      <button class="iconbtn2${obOn(tap)}">${ACT_ICONS.pin}${obDot(tap)}</button></div>`;
    const home = on => `<h2 class="sec">${t('homeTemplates')}</h2><div class="splitcard">
      <div class="sphead"><span class="sphn">Upper / Lower ›</span><button class="mainbtn${on?' on':''}${obOn(!on)}">${ACT_ICONS.star}${obDot(!on)}</button></div>
      <div class="sprow${on?' next':''}"><span class="spn">Upper A</span>${on?`<span class="nextchip">${t('todayBadge')}</span>`:''}</div>
      <div class="sprow"><span class="spn">Lower A</span>${on?`<span class="spwd">${t('wd4')}</span>`:''}</div></div>`;
    return [prog('Upper / Lower', 4, 1) + prog('Push Pull Legs', 3), home(false), home(true)];
  },
  codes(){
    return [
      obBtn('ghostbtn', t('folderNew')) + obBtn('', ACT_ICONS.dl+' '+t('tplImport'), 1),
      obSheet(t('tplImportTitle'), `<div class="codebox obcode">DVD1.eyJ0Ijoi…</div>` + obBtn('primary', t('tplImportBtn'), 1)),
      `<div class="tplbtn"><div class="tinfo"><div class="tname">Push Pull Legs <small>(3)</small></div><div class="tsub">Push, Pull, Legs</div></div>
        <div class="go">${ACT_ICONS.chevron}</div></div>` + obToast(t('folderImported', { n:'Push Pull Legs' }))
    ];
  },
  weekday(){
    const days = on => obSheet('Upper A', `<div class="chips">${[0,1,2,3,4,5,6,7].map(d=>
      `<span class="chip${d===on?' on':''}${obOn(!on && d===3)}">${d?t('wd'+d):'—'}${obDot(!on && d===3)}</span>`).join('')}</div>`);
    return [
      days(0), days(3),
      `<div class="splitcard"><div class="sphead"><span class="sphn">Upper / Lower ›</span></div>
        <div class="sprow next"><span class="spn">Upper A</span><span class="nextchip">${t('todayBadge')}</span></div>
        <div class="sprow"><span class="spn">Lower A</span><span class="spwd">${t('wd4')}</span></div></div>`
    ];
  },
  drop(q, u){
    const k = 'cable-curl', w = q(25,60), prev = `${w} ${u} × 12`;
    const plus = tap => `<button class="dropbtn${obOn(tap)}">D+${obDot(tap)}</button>`;
    const top = obHead(k, obMore()) + obRow({ n:1, prev, w, r:12, typed:1, done:1, side:plus(0) });
    return [
      obToMore(),
      obMenu(obTool('D+', t('dropTog'), 'moreDropB', 1), obTool('∿', t('waveMode'), 'moreWaveB')),
      obHead(k, obMore()) + obRow({ n:1, prev, w, r:12, typed:1, done:1, side:plus(1) }) + obRow({ n:2, prev, w, r:12, cur:1, side:plus(0) }),
      top + obRow({ n:'D', w:q(15,35), r:10, typed:1, cur:1, side:'<button class="dropbtn del">✕</button>' }) + obRow({ n:2, prev, w, r:12, side:plus(0) })
    ];
  },
  bo(q, u){
    const k = 'back-squat', w = q(100,200), prev = `${q(97.5,195)} ${u} × 5`, rest = boLoad({ k }, w, 0.9);
    return [
      obToMore(),
      obMenu(obTool('∿', t('waveMode'), 'moreWaveB'), obTool('↘', t('boLabel'), 'moreBoB', 1)),
      obSheet(t('boLabel'), `<div class="ctlrow">${[95,90,85,80].map(p=>`<button class="rangetog${obOn(p===90)}">${p}%${obDot(p===90)}</button>`).join('')}</div>`),
      obHead(k, obTarget('3×5') + obMore()) + obRow({ n:1, prev, w, r:5, typed:1, cur:1 }) + [2,3].map(n=>obRow({ n, w:rest, r:5, plan:1 })).join('')
    ];
  },
  wave(q, u){
    const wv = { form:'5431', base:u2kg(q(100,225)), step:u2kg(q(2.5,5)) };
    const week = on => [0,1,2,3].map(idx=>{
      const x = waveTarget({ ...wv, idx });
      return `<div class="sprow${idx===on?' next':''}"><span class="spn">${t('hwWeek', { n:idx+1 })}</span><span>${fmtW(kg2u(x.w))} ${u} × ${x.r}</span></div>`;
    }).join('');
    return [week(0), week(1), week(2), week(3)];
  },
  max(q, u){
    const tries = [q(110,245), q(117.5,260), q(122.5,270)], pct = [92,98,102];
    const card = n => obHead('bench-press', `<span class="maxchip">${t('maxBadge')}</span>${obMore()}`) + tries.map((w, i)=>`
      <div class="setrow-wrap ${i<n?'done':i===n?'':'locked'}"><div class="setgrid nod">
        <div class="setnum attnum">A${i+1}</div><div class="prev">${pct[i]}%</div>
        <input type="text" readonly tabindex="-1" ${i<n?'value':'placeholder'}="${w}">
        <button class="missbtn">✕</button>
        <button class="checkbtn${i<n?' done':i===n?' cur':''}">${ACT_ICONS.check}${obDot(i===n)}</button></div></div>`).join('') +
      (n>2 ? obSum(`${t('maxTested')}: ${tries[2]} ${u}`) : '');
    return [card(0), card(1), card(2), card(3)];
  },
  deload(q, u){
    const w = q(100,225), pct = 60, less = fmtW(kg2u(scaleLoad(u2kg(w), pct/100)));
    const row = (name, next) => `<div class="sprow${next?' next':''}"><span class="spn">${name}</span>${next?`<span class="nextchip">${t('nextBadge')}</span>`:''}</div>`;
    return [
      `<h2 class="sec obsec"><span>${t('homeTemplates')}</span><button class="secbtn obon">${t('dlBtn')}${OB_TAP}</button></h2>
        <div class="splitcard"><div class="sphead"><span class="sphn">Upper / Lower ›</span></div>${row('Upper A', 1)}${row('Lower A')}</div>`,
      obSheet(t('dlmW'), `<div class="chips">${[50,60,70,80].map(p=>`<span class="chip${p===pct?' on':''}">${p}%</span>`).join('')}</div>` +
        obBtn('primary', t('dlmStart'), 1)),
      `<div class="dlbar">${t('dlWoBar', { p:pct })}</div>` + obHead('back-squat', obTarget('3×5') + obMore()) + obHdr() +
        obRow({ n:1, prev:`${w} ${u} × 5`, w:less, r:5, cur:1 })
    ];
  },
  bw(q, u){
    const w = q(67.6,149.1);
    const tiles = (v, tap) => `<div class="hero"><div class="date">${todayTxt()}</div></div><div class="statrow">
      <div class="stat"><div class="v">3</div><div class="l">${t('statWeek')}</div></div>
      <div class="stat"><div class="v">67</div><div class="l">${t('statTotal')}</div></div>
      <div class="stat${obOn(tap)}"><div class="v">${v}</div><div class="l">${t('bw').toLowerCase()}, ${u}</div>${obDot(tap)}</div></div>`;
    return [
      tiles('—', 1),
      `<div class="bwmodal"><button class="bwmstep">▾</button><input class="bwminput" readonly tabindex="-1" value="${w}"><span class="bwmu">${u}</span>
        <button class="bwmstep">▴</button></div>` + obBtn('primary', ACT_ICONS.check+' '+t('bwLog'), 1),
      tiles(w)
    ];
  },
  backup(){
    const btns = (a, b) => obBtn('', ACT_ICONS.share+' '+t('setBackupCopy'), a) + obBtn('', ACT_ICONS.dl+' '+t('setBackupLoad'), b);
    return [btns(1), btns() + obToast(t('copied')), btns(0, 1), btns() + obToast(t('bakDone'))];
  }
};
function obDemo(id){
  return obFilm(...OB_DEMOS[id]((kg, lb)=>S.unit==='lb' ? lb : kg, unitL()));
}
/* "50 sled + 80 plates = 130 kg": the demo's last frame, and live in the
   starting-weight sheet. A machine with no sled is a machine, and a cable or a
   pin stack has no plates to speak of. All in the display unit. */
function loadSumTxt(k, b, p){
  const pl = (exInfo(k)||{}).pl;
  return t(pl==='sled' ? 'sumSled' : pl ? 'sumMach' : 'sumStack', { b:fmtW(b), p:fmtW(p), s:fmtW(b+p), u:unitL() });
}

/* ======================= one-time tips =======================
   Two chips in the weight column explain themselves the first time they come
   up: one dim line over the sets of the first card that has the chip. It goes
   for good when it is closed or the chip is used, and who already has ×2 or a
   machine weight in the log never gets it. One line on the screen at most. */
const TIPS = {
  x2:   { text:'tipX2',   on: ex => hasX2(ex),
          used: () => S.history.some(h=>h.exercises.some(e=>e.x2)) },
  base: { text:'tipBase', on: ex => hasBase(ex) && !!(exInfo(ex.k)||{}).pl && !ex.base,
          used: () => Object.values(S.mbase).some(v=>v>0) || S.history.some(h=>h.exercises.some(e=>e.mb>0)) }
};
/* { xi, id } of the one tip to show now, or null */
function tipNow(){
  const left = Object.keys(TIPS).filter(id=>!S.tips[id] && !TIPS[id].used());
  if(left.length) for(let xi=0; xi<S.active.exercises.length; xi++){
    const ex = S.active.exercises[xi];
    const id = ex.ghost || ex.max ? '' : left.find(x=>TIPS[x].on(ex));
    if(id) return { xi, id };
  }
  return null;
}
function tipHtml(id){
  return `<div class="tipline"><span>${t(TIPS[id].text, { c:'+'+unitL() })}</span><button onclick="closeTip('${id}')" aria-label="close">✕</button></div>`;
}
function closeTip(id){ S.tips[id] = 1; save(); render(); }
