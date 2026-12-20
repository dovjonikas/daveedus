/* ============================================================
   Programs (folders) and workout templates: the split cards, program order
   and the program archive, the template editor (sets/reps ranges, rest
   targets, progression step, weekday, alternatives), duplication and folder
   sharing.
   Template edits sync into an active session only through tplEntryFor().
   ============================================================ */
'use strict';

/* ======================= LEVEL LADDERS =======================
   A template slot may carry an ordered progression ladder (lvls: [{k,s,r,n?}]
   + lvl index + lvlN clean-session streak). The slot's k/s/r/n always MIRROR
   the current level, so the rest of the app (start, share, stats, deload)
   sees a perfectly normal slot. Moving levels only rewrites the mirror. */
function lvlsOf(te){ return (te && Array.isArray(te.lvls) && te.lvls.length>1) ? te.lvls : null; }
/* target edits land on the slot's k/s/r - fold them back into the current level */
function lvlSyncBack(te){
  const L = lvlsOf(te);
  const cur = L && L[te.lvl||0];
  if(!cur) return;
  cur.k = te.k; cur.s = te.s; cur.r = te.r;
  if(te.n) cur.n = te.n; else delete cur.n;
}
function lvlApply(te, i){
  const L = lvlsOf(te);
  if(!L) return;
  i = Math.max(0, Math.min(L.length-1, i));
  lvlSyncBack(te);
  te.lvl = i; te.lvlN = 0;
  const v = L[i];
  te.k = v.k; te.s = v.s; te.r = v.r;
  if(v.n) te.n = v.n; else delete te.n;
}
function setTplLvl(id,i,li){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  lvlApply(d.ex[i], li);
  save(); render(); scheduleCloudSync();
}

/* ======================= PROGRAM (splits + templates) ======================= */
function tplCardHtml(d){
  const groups = [...new Set(d.ex.map(e=>{ const i=exInfo(e.k); return i?t('g_'+i.g):null; }).filter(Boolean))].slice(0,3).join(', ');
  return `<div class="card"><div class="tplrow">
    <div class="info" onclick="openTpl('${d.id}')">
      <div class="nm">${esc(d.name)}</div>
      <div class="ct">${t('tplExCount',{n:d.ex.length})}${groups?' · '+esc(groups):''}</div>
    </div>
    <div class="rowacts">
      <button class="iconbtn2" onclick="openWoProg('${d.id}')" aria-label="progress">${ACT_ICONS.chart}</button>
      <button class="iconbtn2" onclick="openTpl('${d.id}')" aria-label="edit">${ACT_ICONS.edit}</button>
      <button class="iconbtn2 danger" onclick="delTpl('${d.id}')" aria-label="delete">${ACT_ICONS.x}</button>
      <button class="iconbtn2 play" onclick="startWorkout('${d.id}')" aria-label="start">${ACT_ICONS.play}</button>
    </div>
  </div></div>`;
}
function looseTemplates(){
  return S.templates.filter(x=>!x.folderId || !S.folders.some(f=>f.id===x.folderId));
}
/* the programs in use: every reader that plans training (Home cards, the main
   program, deload, the template's program picker) sees only these. Archived
   ones keep their workouts, history and comparison column - they just stop
   asking for attention. */
function activeFolders(){ return S.folders.filter(f=>!f.arch); }
/* the ready programs the app came with, as long as nobody changed them (a save
   from before v2.39 has no seed mark, so its programs count as changed). A
   program of the lifter's own sends them to the archive: never deleted, one tap
   in Programs brings them back. */
function readyUntouched(f){ return !!f.seed && f.seed===progSig(f, S.templates); }
function archiveReady(keep){
  for(const f of S.folders) if(f!==keep && !f.arch && readyUntouched(f)) f.arch = true;
}
/* one row of the Programs list; an archived one sits dimmed in the Archive
   fold with Restore where Pin and Archive were */
function folderRowHtml(f){
  const tpls = S.templates.filter(x=>x.folderId===f.id);
  const names = tpls.slice(0,4).map(x=>x.name).join(', ');
  const btn = (cls, fn, icon, label) =>
    `<button class="iconbtn2 ${cls}" onclick="event.stopPropagation(); ${fn}('${f.id}')" aria-label="${label}">${icon}</button>`;
  const acts = f.arch
    ? btn('', 'restoreFolder', ACT_ICONS.restore, t('histUnarch'))
    : btn(f.pinned?'on':'', 'togglePin', ACT_ICONS.pin, 'pin') + btn('', 'archiveFolder', ACT_ICONS.archive, t('folderArchBtn'));
  return `<div class="tplbtn"${f.arch?' style="opacity:.65"':''} onclick="openSplit('${f.id}')">
      <div class="tinfo"><div class="tname">${esc(f.name)} <span style="color:var(--dim);font-weight:700;font-size:14px">(${tpls.length})</span></div>
      <div class="tsub">${esc(names)||'—'}</div></div>
      <div class="rowacts">
        ${acts}
        ${btn('danger', 'delFolder', ACT_ICONS.x, 'delete')}
        <div class="go">${ACT_ICONS.chevron}</div>
      </div></div>`;
}
function htmlProgram(){
  if(V.progOrder && activeFolders().length > 1) return htmlProgOrder();
  let h = '<div style="height:8px"></div>';
  const archived = S.folders.filter(f=>f.arch);
  h += activeFolders().map(folderRowHtml).join('');
  const loose = looseTemplates();
  if(loose.length){
    if(S.folders.length) h += `<h2 class="sec">${t('folderNone')}</h2>`;
    h += loose.map(tplCardHtml).join('');
  }
  if(!S.folders.length && !loose.length){
    h += `<div class="empty">${t('progEmpty')}</div>`;
  }
  h += `<div style="height:8px"></div>
        <button class="btn ghostbtn" onclick="addFolder()">${t('folderNew')}</button>
        <button class="btn" onclick="openImportModal('tpl')">${ACT_ICONS.dl} ${t('tplImport')}</button>`;
  /* two programs with sessions is when "which one worked better" becomes a question */
  if(S.folders.filter(f=>folderProgStats(f.id).n>0).length >= 2){
    h += `<button class="btn" onclick="go('progcmp')">${ACT_ICONS.chart} ${t('cmpBtn')}</button>`;
  }
  /* the archive sits below everything: out of the way, one tap to open */
  if(archived.length){
    h += archHeadHtml(V.progArch, archived.length, 'V.progArch=!V.progArch; render()');
    if(V.progArch) h += archived.map(folderRowHtml).join('');
  }
  return h;
}
/* ---- program order ----
   Home lists its program cards in the order of S.folders, so that order is
   the lifter's to set. Reorder mode shows only the programs in use, each with
   big up/down arrows and nothing else to tap; the one just moved is lit so a
   run of taps never loses track of it. */
function setProgOrder(on){
  V.progOrder = !!on;
  V.movedFolder = null;
  render();
}
function htmlProgOrder(){
  const act = activeFolders();
  let h = `<div style="color:var(--dim);font-size:13px;line-height:1.5;margin:8px 6px 12px">${t('orderHint')}</div>`;
  h += act.map((f,i)=>{
    const names = S.templates.filter(x=>x.folderId===f.id).map(x=>x.name).join(', ');
    return `<div class="tplbtn ordrow${V.movedFolder===f.id?' next':''}">
      <div class="tinfo"><div class="tname">${esc(f.name)}</div>
      <div class="tsub">${esc(names)||'—'}</div></div>
      <div class="rowacts">
        <button class="iconbtn2" ${i===0?'disabled ':''}onclick="moveFolder('${f.id}',-1)" aria-label="up">${ACT_ICONS.up}</button>
        <button class="iconbtn2" ${i===act.length-1?'disabled ':''}onclick="moveFolder('${f.id}',1)" aria-label="down">${ACT_ICONS.down}</button>
      </div></div>`;
  }).join('');
  return h + `<button class="btn primary" onclick="setProgOrder(0)">${ACT_ICONS.check} ${t('orderDone')}</button>`;
}
/* swap a program with its neighbour among the programs in use - archived ones
   keep their place. The main program falls back to the first card when none
   was starred, so the star is pinned first: reordering never moves it, and
   with it the weekday plan and deload. */
function moveFolder(id, dir){
  const act = activeFolders();
  const i = act.findIndex(f=>f.id===id), j = i + dir;
  if(i<0 || j<0 || j>=act.length) return;
  S.mainFolder = mainFolderId();
  const a = S.folders.indexOf(act[i]), b = S.folders.indexOf(act[j]);
  [S.folders[a], S.folders[b]] = [S.folders[b], S.folders[a]];
  V.movedFolder = id;
  save(); render(); scheduleCloudSync();
}
/* from Home when every program is archived: the Programs tab, archive open */
function openArchive(){ V.progArch = true; go('program'); }
function openSplit(id){
  V.viewFolder = id;
  go('splitview');
}
function togglePin(id){
  const f = S.folders.find(x=>x.id===id);
  if(!f) return;
  pinMain();
  f.pinned = !f.pinned;
  save(); render(); scheduleCloudSync();
}
function htmlSplitView(){
  const f = S.folders.find(x=>x.id===V.viewFolder);
  if(!f){ V.screen='program'; return htmlProgram(); }
  const tpls = S.templates.filter(x=>x.folderId===f.id);
  /* an archived program opens for viewing like any other, and says how to bring it back */
  const archNote = f.arch ? `<div class="card">
      <div style="color:var(--dim);font-size:13px;line-height:1.5;margin-bottom:10px">${t('folderArchNote')}</div>
      <button class="btn primary" style="margin:0" onclick="restoreFolder('${f.id}')">${ACT_ICONS.restore} ${t('histUnarch')}</button>
    </div>` : '';
  let h = `<div style="height:8px"></div>` + archNote + folderProgHtml(f.id) + `
    <div class="card">
      <div style="color:var(--dim);font-size:13px;margin-bottom:6px">${t('folderName')}</div>
      <input class="nameinput" type="text" value="${esc(f.name)}" oninput="renameFolder('${f.id}',this.value)">
      <div style="color:var(--dim);font-size:13px;margin:12px 0 6px">${t('trkLabel')}</div>
      <div class="chips" style="padding-bottom:0">
        <button class="chip ${!f.free?'on':''}" onclick="setFolderFree('${f.id}',0)">${t('trkSeq')}</button>
        <button class="chip ${f.free?'on':''}" onclick="setFolderFree('${f.id}',1)">${t('trkFree')}</button>
      </div>
      <div style="font-size:12px;color:var(--ghost);line-height:1.5;margin-top:8px">${t('trkHint')}</div>
    </div>`;
  h += tpls.map(tplCardHtml).join('') || `<div class="empty">—</div>`;
  h += `<button class="btn ghostbtn" onclick="addTplTo('${f.id}')">${t('tplNew')}</button>
        <button class="btn primary" onclick="go('program')">${ACT_ICONS.check} ${t('saveDone')}</button>
        <button class="btn" onclick="shareFolder('${f.id}')">${ACT_ICONS.share} ${t('folderShare')}</button>
        ${f.arch?'':`<button class="btn" onclick="archiveFolder('${f.id}')">${ACT_ICONS.archive} ${t('folderArchBtn')}</button>`}
        <button class="btn danger" onclick="delFolder('${f.id}')">${ACT_ICONS.x} ${t('deleteBtn')}</button>`;
  return h;
}
function addFolder(){
  pinMain();
  const f = { id:uid(), name:t('folderDefault'), open:true, pinned:true };
  S.folders.push(f);
  save(); scheduleCloudSync();
  openSplit(f.id);
}
/* free = pick-by-place split: home drops NEXT/cycles, deload and the main star skip it */
function setFolderFree(id,v){
  const f = S.folders.find(x=>x.id===id);
  if(!f) return;
  if(S.mainFolder!==id) pinMain(); /* another program's switch must not move the star */
  if(v) f.free = true; else delete f.free;
  if(f.free && S.mainFolder===id) S.mainFolder = null;
  save(); render(); scheduleCloudSync();
}
/* archive = out of the way, never gone. When the program being archived is
   the main one, the star is pinned on whichever program takes over - so
   bringing an old program back later never quietly moves the weekday plan
   and deload onto it. A running deload left with nothing but this program's
   workouts ends with it. Undo restores all three exactly. */
function archiveFolder(id){
  const f = S.folders.find(x=>x.id===id);
  if(!f || f.arch) return;
  const prevMain = S.mainFolder, wasMain = mainFolderId()===id;
  const dl0 = dlActive();
  f.arch = true;
  /* a deload waiting only on this program's workouts is over: dlActive closes it */
  const dlClosed = dl0 && !dlActive() ? dl0 : null;
  const newMain = wasMain ? mainFolderId() : prevMain;
  S.mainFolder = newMain;
  save(); scheduleCloudSync();
  if(V.screen==='splitview') go('program'); else render();
  undoToast(t('folderArchDone',{n:f.name}), ()=>{
    delete f.arch;
    if(S.mainFolder===newMain) S.mainFolder = prevMain; /* a star moved meanwhile stays */
    if(dlClosed && dlClosed===S.deloads[S.deloads.length-1]) dlClosed.e = 0;
    scheduleCloudSync();
  });
}
function restoreFolder(id){
  const f = S.folders.find(x=>x.id===id);
  if(!f || !f.arch) return;
  pinMain(); /* the restored program may sit first - it must not take the star */
  delete f.arch;
  save(); render(); scheduleCloudSync();
  toast(t('folderRestored',{n:f.name}));
}
function renameFolder(id,v){
  const f = S.folders.find(x=>x.id===id);
  if(!f) return;
  f.name = v;
  save(); renderTopbar(); scheduleCloudSync(); /* debounced: typing makes one push */
}
function delFolder(id){
  const i = S.folders.findIndex(x=>x.id===id);
  if(i<0) return;
  const f = S.folders[i];
  const orphaned = S.templates.filter(tp=>tp.folderId===id).map(tp=>tp.id);
  S.templates.forEach(tp=>{ if(tp.folderId===id) tp.folderId=null; });
  S.folders.splice(i,1);
  save(); scheduleCloudSync();
  go('program');
  undoToast(t('folderDelDone',{n:f.name}), ()=>{
    S.folders.splice(i,0,f);
    S.templates.forEach(tp=>{ if(orphaned.includes(tp.id)) tp.folderId = id; });
    scheduleCloudSync();
  });
}
function shareFolder(id){
  const f = S.folders.find(x=>x.id===id);
  if(!f) return;
  const tpls = S.templates.filter(x=>x.folderId===id);
  const payload = { t:'folder', name:f.name, ...(f.free?{free:1}:{}),
    tpls: tpls.map(d=>({ name:d.name, ex:d.ex.map(e=>slotShare(e)) })) };
  const code = encodeShare(payload);
  openModal(`<h3>${t('folderShare')}<button class="x" onclick="closeModal()">✕</button></h3>
    <div style="color:var(--dim);font-size:14px;margin:0 4px 10px">${t('folderShareHint')}</div>
    <textarea class="codebox" readonly onclick="this.select()">${esc(code)}</textarea>
    <button class="btn primary" style="margin-top:12px" onclick="copyText(document.querySelector('.codebox').value)">${ACT_ICONS.copy} ${t('copy')}</button>`);
}
function openTpl(id){ V.editTpl=id; go('tpledit'); }
function closeTplEdit(){
  const d = S.templates.find(x=>x.id===V.editTpl);
  scheduleCloudSync();
  if(d && d.folderId && S.folders.some(f=>f.id===d.folderId)) openSplit(d.folderId);
  else go('program');
}
function addTplTo(fid){
  const d = { id:uid(), name:t('tplDefaultName'), folderId:fid||null, ex:[] };
  S.templates.push(d);
  save();
  openTpl(d.id);
}
function delTpl(id){
  const i = S.templates.findIndex(x=>x.id===id);
  if(i<0) return;
  const d = S.templates[i];
  const dl0 = dlActive();
  S.templates.splice(i,1);
  /* the last workout a running deload waited on: the cycle closes with it */
  const dlClosed = dl0 && !dlActive() ? dl0 : null;
  save(); render(); scheduleCloudSync();
  undoToast(t('tplDelDone',{n:d.name}), ()=>{
    S.templates.splice(i,0,d);
    if(dlClosed && dlClosed===S.deloads[S.deloads.length-1]) dlClosed.e = 0;
    scheduleCloudSync();
  });
}
function htmlTplEdit(){
  const d = S.templates.find(x=>x.id===V.editTpl);
  if(!d){ V.screen='program'; return htmlProgram(); }
  const folderOpts = `<option value="">${t('folderNone')}</option>` +
    S.folders.filter(f=>!f.arch || f.id===d.folderId) /* never file a workout into the archive */
      .map(f=>`<option value="${f.id}" ${d.folderId===f.id?'selected':''}>${esc(f.name)}</option>`).join('');
  let h = `<div style="height:8px"></div>
    <div class="card">
      <div class="ct" style="color:var(--dim);font-size:13px;margin-bottom:6px">${t('tplName')}</div>
      <input class="nameinput" type="text" value="${esc(d.name)}" oninput="renameTpl('${d.id}',this.value)">
      <div class="ct" style="color:var(--dim);font-size:13px;margin:12px 0 6px">${t('tplFolder')}</div>
      <select class="nameinput" style="width:100%" onchange="setTplFolder('${d.id}',this.value)">${folderOpts}</select>
      <div class="ct" style="color:var(--dim);font-size:13px;margin:12px 0 6px">${t('wdLabel')}</div>
      <div class="chips" style="padding-bottom:0">
        <button class="chip ${!d.wd?'on':''}" onclick="setTplWd('${d.id}',0)">—</button>
        ${[1,2,3,4,5,6,7].map(w=>`<button class="chip ${d.wd===w?'on':''}" onclick="setTplWd('${d.id}',${w})">${t('wd'+w)}</button>`).join('')}
      </div>
      <div style="font-size:12px;color:var(--ghost);line-height:1.5;margin-top:8px">${t('wdHint')}</div>
    </div>
    <div class="card">`;
  h += d.ex.map((e,i)=>{
    const info = exInfo(e.k);
    const tm = isTimeEx(e.k);
    const p = repsParse(e.r);
    const rnum = (which,val) => `<div class="numfield">
      <button onclick="stepReps('${d.id}',${i},'${which}',-1)">−</button><span class="val">${val}</span>
      <button onclick="stepReps('${d.id}',${i},'${which}',1)">+</button></div>`;
    const repsCtl = p.range
      ? rnum('lo',p.lo) + `<span class="rgdash">-</span>` + rnum('hi',p.hi)
      : rnum('single',p.lo);
    const canSS = i < d.ex.length-1;
    const L = lvlsOf(e);
    const lvlRow = L ? `<div class="ctlrow">
        <span class="clbl">${t('lvlLabel')}</span>
        ${L.map((v,li)=>`<button class="rangetog ${li===(e.lvl||0)?'acc':''}" onclick="setTplLvl('${d.id}',${i},${li})">L${li+1}</button>`).join('')}
      </div>
      <div style="font-size:12px;color:var(--ghost);line-height:1.5;margin:2px 0 4px">${t('lvlHint')}</div>` : '';
    return `<div class="exedit">
      <div class="exhrow">
        <div class="exlabel">
          <div class="n">${esc(exName(e.k,e.n))}</div>
          <div class="gr">${info?t('g_'+info.g)+' · '+t('e_'+info.e):''}</div>
        </div>
        <div class="rowacts">
          <button class="iconbtn2" onclick="moveTplEx('${d.id}',${i},-1)" aria-label="up">${ACT_ICONS.up}</button>
          <button class="iconbtn2" onclick="moveTplEx('${d.id}',${i},1)" aria-label="down">${ACT_ICONS.down}</button>
          ${canSS?`<button class="iconbtn2 ${e.ss?'on':''}" onclick="toggleSS('${d.id}',${i})" aria-label="superset">${ACT_ICONS.link}</button>`:''}
          <button class="iconbtn2 danger" onclick="delTplEx('${d.id}',${i})" aria-label="delete">${ACT_ICONS.x}</button>
        </div>
      </div>
      ${lvlRow}
      <div class="ctlrow">
        <span class="clbl">${t('daySets')}</span>
        <div class="numfield">
          <button onclick="bumpTplEx('${d.id}',${i},'s',-1)">−</button><span class="val">${e.s}</span>
          <button onclick="bumpTplEx('${d.id}',${i},'s',1)">+</button>
        </div>
      </div>
      <div class="ctlrow repsrow">
        <span class="clbl">${tm?t('daySec'):t('dayReps')}</span>
        ${repsCtl}
        <button class="rangetog ${p.range?'acc':''}" onclick="toggleRepsRange('${d.id}',${i})">${t('repsRangeTog')}</button>
      </div>
      <div class="ctlrow">
        <span class="clbl">${t('tplRest')}</span>
        <div class="numfield">
          <button onclick="stepTplRest('${d.id}',${i},-1)">−</button><input class="val restin" type="text" inputmode="numeric" value="${e.rt?fmtTime(e.rt):''}" placeholder="—" onfocus="this.select()" oninput="fmtRestInput(this)" onchange="typeTplRest('${d.id}',${i},this.value)">
          <button onclick="stepTplRest('${d.id}',${i},1)">+</button>
        </div>
        ${e.rt?'':`<span class="resthint">${t('tplRestOff')}</span>`}
      </div>
      ${tm?'':`<div class="ctlrow">
        <span class="clbl wide">${t('dpLabel')}</span>
        ${dpSteps().map(v=>`<button class="rangetog ${Math.abs((e.dp||0)-v)<.01?'acc':''}" onclick="setTplDp('${d.id}',${i},${v})">+${fmtW(kg2u(v))}</button>`).join('')}
        <button class="rangetog ${e.dp?'':'acc'}" onclick="setTplDp('${d.id}',${i},0)">—</button>
      </div>
      <div class="ctlrow">
        <span class="clbl wide">${t('boLabel')}</span>
        ${[0.95,0.9,0.85,0.8].map(v=>`<button class="rangetog ${Math.abs((e.bo||0)-v)<.001?'acc':''}" onclick="setTplBo('${d.id}',${i},${v})">${Math.round(v*100)}%</button>`).join('')}
        <button class="rangetog ${e.bo?'':'acc'}" onclick="setTplBo('${d.id}',${i},0)">—</button>
      </div>
      ${e.bo?`<div style="font-size:12px;color:var(--ghost);line-height:1.5;margin:2px 0 4px">${t('boHint',{p:Math.round(e.bo*100)})}</div>`:''}
      <div class="ctlrow">
        <span class="clbl wide">${t('waveMode')}</span>
        ${(w=>`<button class="rangetog ${w?'acc':''}" onclick="openWaveModal('${esc(e.k)}','${d.id}','${e.id}')">${w ? esc(waveLabel(w)) : t('waveStart')}</button>`)(e.wave || S.waves[e.k])}
      </div>`}
      <div class="altsrow">
        <span class="clbl">${t('altLabel')}</span>
        ${(e.alts||[]).map((ak,ai)=>`<span class="altchip">${esc(exName(ak))}<button onclick="delTplAlt('${d.id}',${i},${ai})" aria-label="remove">${ACT_ICONS.x}</button></span>`).join('')}
        <button class="altadd" onclick="addTplAlt('${d.id}',${i})">${ACT_ICONS.swap} ${t('altAdd')}</button>
      </div>
      ${e.ss && canSS?`<div class="ssline">${ACT_ICONS.link} ${t('superset')}</div>`:''}
    </div>`;
  }).join('');
  if(!d.ex.length) h += `<div class="empty">—</div>`;
  h += `</div>
    <button class="btn ghostbtn" onclick="addTplEx('${d.id}')">${t('tplAddEx')}</button>
    <button class="btn primary" onclick="closeTplEdit()">${ACT_ICONS.check} ${t('saveDone')}</button>
    <button class="btn" onclick="dupTpl('${d.id}')">${ACT_ICONS.copy} ${t('tplDup')}</button>
    <button class="btn" onclick="shareTpl('${d.id}')">${ACT_ICONS.share} ${t('tplShare')}</button>`;
  return h;
}
function addTplAlt(id,i){
  openPicker(info=>{
    const d = S.templates.find(x=>x.id===id);
    if(!d || !d.ex[i]){ closeModal(); return; }
    if(!d.ex[i].alts) d.ex[i].alts = [];
    if(info.id!==d.ex[i].k && !d.ex[i].alts.includes(info.id)) d.ex[i].alts.push(info.id);
    save(); closeModal(); render();
  });
}
function delTplAlt(id,i,ai){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i] || !d.ex[i].alts) return;
  d.ex[i].alts.splice(ai,1);
  save(); render();
}
function dupTpl(id){
  const d = S.templates.find(x=>x.id===id);
  if(!d) return;
  const copy = { id:uid(), name:(d.name+' '+t('tplDupSuffix')).slice(0,60), folderId:d.folderId,
    ex: d.ex.map(e=>({ id:uid(), k:e.k, s:e.s, r:e.r, ss:!!e.ss, alts:(e.alts||[]).slice(), pnote:e.pnote||'', ...(e.rt?{rt:e.rt}:{}), ...(e.x2?{x2:true}:{}), ...(e.base?{base:e.base}:{}), ...(e.dp?{dp:e.dp}:{}), ...(e.bo?{bo:e.bo}:{}), ...(e.n?{n:e.n}:{}), ...(lvlsOf(e)?{ lvls:e.lvls.map(v=>Object.assign({},v)), lvl:e.lvl||0, lvlN:0 }:{}) })) };
  S.templates.splice(S.templates.indexOf(d)+1, 0, copy);
  save();
  openTpl(copy.id);
}
function renameTpl(id,v){
  const d = S.templates.find(x=>x.id===id);
  if(!d) return;
  d.name = v;
  save(); renderTopbar();
}
function setTplFolder(id,fid){
  const d = S.templates.find(x=>x.id===id);
  if(!d) return;
  d.folderId = fid || null;
  save();
}
/* fixed weekday for this workout (0 = none) - drives the TODAY badge on home */
function setTplWd(id,wd){
  const d = S.templates.find(x=>x.id===id);
  if(!d) return;
  if(wd>=1 && wd<=7) d.wd = wd; else delete d.wd;
  save(); render();
}
/* per-exercise double-progression step on the template (0 = off) */
/* top set + back-offs on a slot: the share of the top set (0 = plain sets) */
function setTplBo(id,i,v){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  if(v>0) d.ex[i].bo = Math.round(v*100)/100; else delete d.ex[i].bo;
  save(); render();
}
/* a workout slot by its workout's id and its own */
function slotById(tplId, teId){
  const tpl = S.templates.find(x=>x.id===tplId);
  return tpl ? (tpl.ex.find(e=>e.id===teId) || null) : null;
}
/* one slot as a share code carries it: its set-up, never its running state -
   a shared wave arrives at week one */
function slotShare(e){
  lvlSyncBack(e);
  const w = e.wave;
  return { k:e.k, n:e.n||exName(e.k), s:e.s, r:e.r, ss:e.ss?1:0, m:(exInfo(e.k)||{}).m||0, alts:(e.alts||[]), pnote:e.pnote||'',
    ...(e.rt?{rt:e.rt}:{}), ...(e.x2?{x2:1}:{}), ...(e.base?{base:e.base}:{}), ...(e.dp?{dp:e.dp}:{}), ...(e.bo?{bo:e.bo}:{}),
    ...(w?{ wave:{ form:w.form==='5431'?'5431':'5436', base:w.base, step:w.step, ...(w.form==='5431'?{ inc:w.inc||w.step }:{}) } }:{}),
    ...(lvlsOf(e)?{ lvls:e.lvls.map(v=>({ k:v.k, n:v.n||exName(v.k), s:v.s, r:v.r, m:(exInfo(v.k)||{}).m||0 })), lvl:e.lvl||0 }:{}) };
}
function setTplDp(id,i,v){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  if(v>0) d.ex[i].dp = Math.round(v*1000)/1000; else delete d.ex[i].dp;
  save(); render();
}
function moveTplEx(id,i,dir){
  const d = S.templates.find(x=>x.id===id);
  const j = i+dir;
  if(!d || j<0 || j>=d.ex.length) return;
  [d.ex[i],d.ex[j]] = [d.ex[j],d.ex[i]];
  tidySS(d);
  save(); render();
}
/* the last slot has no partner: a superset flag there is hidden in the editor and
   would silently link whatever is added next - in the editor and in a session */
function tidySS(d){ const last = d.ex[d.ex.length-1]; if(last && last.ss) last.ss = false; }
function bumpTplEx(id,i,f,delta){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  d.ex[i][f] = Math.max(1, Math.min(f==='s'?MAX_SETS:50, (parseInt(d.ex[i][f],10)||0)+delta));
  save(); render();
}
/* per-exercise rest target: "—" (plain count-up) or 15 s .. 30 min in 15 s steps;
   the last picked value is remembered as the starting point for other exercises */
function stepTplRest(id,i,dir){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  const e = d.ex[i];
  if(!e.rt){
    if(dir>0) e.rt = S.restTarget || 120;
  }else{
    const v = e.rt + dir*15;
    if(v < 15) delete e.rt;
    else e.rt = Math.min(1800, v);
  }
  if(e.rt) S.restTarget = e.rt;
  save(); render();
}
/* typed rest works like a microwave: the colon is fixed, digits shift in from the
   right - keys 1,3,0 read 0:01 -> 0:13 -> 1:30 (numeric keyboards have no ":") */
function fmtRestInput(el){
  const d = el.value.replace(/\D/g,'').replace(/^0+/,'').slice(0,4);
  el.value = d ? Math.floor(+d/100) + ':' + String(+d%100).padStart(2,'0') : '';
}
function parseRestInput(v){
  const d = String(v).replace(/\D/g,'');       /* "1:30" -> "130": minutes*100+seconds */
  if(!d) return 0;
  const sec = Math.floor(+d/100)*60 + (+d%100);
  if(!sec) return 0;
  return Math.max(15, Math.min(1800, Math.round(sec/15)*15));
}
function typeTplRest(id,i,v){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  const sec = parseRestInput(v);
  if(sec) { d.ex[i].rt = sec; S.restTarget = sec; }
  else delete d.ex[i].rt;                      /* cleared or zero -> no target */
  save(); render();
}
/* reps target may be a single number or a range (e.g. "10-12") */
function repsParse(r){
  const m = String(r).match(/^(\d+)-(\d+)$/);
  if(m) return { range:true, lo:+m[1], hi:+m[2] };
  const n = parseInt(r,10)||10;
  return { range:false, lo:n, hi:n };
}
/* target constraints differ by exercise type: reps 1..50 step 1, time 5..600s step 5 */
function repsCfg(k){ return isTimeEx(k) ? {step:5,min:5,max:600,add:15,def:30} : {step:1,min:1,max:50,add:2,def:10}; }
function stepReps(id,i,which,dir){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  const c = repsCfg(d.ex[i].k);
  const cl = n => Math.max(c.min, Math.min(c.max, n));
  const delta = dir*c.step;
  const p = repsParse(d.ex[i].r);
  if(!p.range){
    d.ex[i].r = String(cl(p.lo+delta));
  } else if(which==='hi'){
    const hi = cl(p.hi+delta);
    d.ex[i].r = Math.min(p.lo,hi)+'-'+hi;
  } else {
    const lo = cl(p.lo+delta);
    d.ex[i].r = lo+'-'+Math.max(p.hi,lo);
  }
  save(); render();
}
/* toggle a target between a single value and a "from-to" range */
function toggleRepsRange(id,i){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  const c = repsCfg(d.ex[i].k);
  const p = repsParse(d.ex[i].r);
  d.ex[i].r = p.range ? String(p.lo) : p.lo+'-'+Math.min(c.max,p.lo+c.add);
  save(); render();
}
function addTplEx(id){
  openPicker(info=>{
    const d = S.templates.find(x=>x.id===id);
    if(!d) return;
    tidySS(d);
    d.ex.push({ id:uid(), k:info.id, s:3, r:String(repsCfg(info.id).def) });
    save(); closeModal(); render();
    /* bring the new row's sets/reps controls into view so the defaults get adjusted */
    const rows = document.querySelectorAll('.exedit');
    const last = rows[rows.length-1];
    if(last) last.scrollIntoView({ behavior:'smooth', block:'center' });
  });
}
function toggleSS(id,i){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  d.ex[i].ss = !d.ex[i].ss;
  save(); render();
}
/* take slot i out of a workout; returns the way back. The slot before it may have
   been its superset partner: when this was the last of the group, the link goes
   too, or it would pair up with whatever comes next. */
function takeSlot(d, i){
  const e = d.ex[i], prev = d.ex[i-1], id = d.id;
  d.ex.splice(i, 1);
  const cut = !!(prev && prev.ss && (!e.ss || i===d.ex.length));
  if(cut) prev.ss = false;
  return ()=>{
    const dd = S.templates.find(x=>x.id===id);
    if(!dd) return;
    const at = Math.min(i, dd.ex.length);
    dd.ex.splice(at, 0, e);
    if(cut && dd.ex[at-1]===prev) prev.ss = true;
  };
}
function delTplEx(id,i){
  const d = S.templates.find(x=>x.id===id);
  if(!d || !d.ex[i]) return;
  const e = d.ex[i], back = takeSlot(d, i);
  save(); render(); scheduleCloudSync();
  undoToast(t('woExRemoved',{n:exName(e.k,e.n)}), ()=>{ back(); scheduleCloudSync(); });
}

