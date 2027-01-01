/* ── FEED ── */
let _feedPage=1;
let _feedOffset=0;          // DB fetch 오프셋
const _FEED_BATCH=50;       // 한 번에 DB에서 가져올 건수
const PAGE=20;              // 화면에 한 번에 렌더할 건수

function _populateFeedDateFilter(matches, currentVal){
  const sel=document.getElementById('feed-date-filter');
  if(!sel) return;
  const dates=[...new Set((matches||[]).map(m=>m.match_date).filter(Boolean))].sort((a,b)=>b.localeCompare(a));
  const days=['일','월','화','수','목','금','토'];
  const fmt=d=>{const dt=new Date(d+'T00:00:00');return `${String(dt.getFullYear()).slice(2)}.${dt.getMonth()+1}.${dt.getDate()}(${days[dt.getDay()]})`;};
  sel.innerHTML='<option value="">전체 날짜</option>'+
    dates.map(d=>`<option value="${d}" ${d===currentVal?'selected':''}>${fmt(d)}</option>`).join('');
}

function toggleBatchPanel(){
  const panel=document.getElementById('batch-panel');
  const btn=document.getElementById('btn-batch-register');
  if(!panel) return;
  const open=panel.style.display!=='none';
  panel.style.display=open?'none':'block';
  if(btn) btn.style.color=open?'var(--text-muted)':'var(--primary)';
}

/* ── 경기 등록 버튼: 관리자는 개별/일괄 선택, 일반회원은 바로 등록 화면 ── */
function feedRegisterClick(e){
  if(ME?.role!=='admin'){ navigateTo('register'); return; }
  e.stopPropagation();
  const menu=document.getElementById('feed-register-menu');
  const open=menu.style.display!=='none';
  menu.style.display=open?'none':'block';
  if(!open) setTimeout(()=>document.addEventListener('click',_closeFeedRegisterMenu,{once:true}),0);
}
function _closeFeedRegisterMenu(){
  const menu=document.getElementById('feed-register-menu');
  if(menu) menu.style.display='none';
}
function feedRegisterPick(kind){
  _closeFeedRegisterMenu();
  if(kind==='batch'){
    const panel=document.getElementById('batch-panel');
    if(panel&&panel.style.display==='none') toggleBatchPanel();
    panel?.scrollIntoView({behavior:'smooth',block:'start'});
  } else navigateTo('register');
}

/* ── 경기내역 엑셀 다운로드 (관리자) ── */
function _ymd(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}

async function toggleExportPanel(){
  const panel=document.getElementById('export-panel');
  const btn=document.getElementById('btn-feed-export');
  if(!panel) return;
  const open=panel.style.display!=='none';
  panel.style.display=open?'none':'block';
  if(btn) btn.style.color=open?'var(--text-muted)':'var(--primary)';
  if(!open && !document.getElementById('export-from').value) await setExportRange('season');
}

async function setExportRange(kind){
  const from=document.getElementById('export-from'), to=document.getElementById('export-to');
  const now=new Date();
  to.value=_ymd(now);
  if(kind==='month') from.value=_ymd(new Date(now.getFullYear(),now.getMonth(),1));
  else if(kind==='season'){
    if(typeof ensureSeasonStart==='function') await ensureSeasonStart();
    from.value=window._seasonStart||'';
  } else { from.value=''; to.value=''; }
}

function _loadXlsxLib(){
  if(window.XLSX) return Promise.resolve();
  return new Promise((res,rej)=>{
    const s=document.createElement('script');
    s.src='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload=res; s.onerror=()=>rej(new Error('엑셀 라이브러리 로드 실패'));
    document.head.appendChild(s);
  });
}

async function exportMatchesXlsx(){
  if(ME?.role!=='admin') return;
  const from=document.getElementById('export-from').value, to=document.getElementById('export-to').value;
  if(from&&to&&from>to){ toast('시작일이 종료일보다 늦어요','error'); return; }
  const btn=document.getElementById('btn-export-run');
  btn.disabled=true; btn.textContent='불러오는 중...';
  try{
    await _loadXlsxLib();
    const rows=[];
    for(let off=0;;off+=1000){
      let q=sb.from('matches').select('match_date,a1_name,a2_name,score_a,score_b,b1_name,b2_name,note,group_name')
        .eq('status','approved')
        .order('match_date',{ascending:true}).order('created_at',{ascending:true}).order('id',{ascending:true})
        .range(off,off+999);
      if(from) q=q.gte('match_date',from);
      if(to) q=q.lte('match_date',to);
      const{data,error}=await q;
      if(error) throw error;
      rows.push(...data);
      if(data.length<1000) break;
    }
    if(!rows.length){ toast('해당 기간에 경기가 없어요'); return; }
    const res=(a,b)=>a>b?'승':a<b?'패':'무';
    const aoa=[['연번','경기일자','선수1','선수2','승패1','점수1','점수2','승패2','선수3','선수4','비고']];
    rows.forEach((m,i)=>aoa.push([i+1,m.match_date,m.a1_name||'',m.a2_name||'',res(m.score_a,m.score_b),m.score_a,m.score_b,res(m.score_b,m.score_a),m.b1_name||'',m.b2_name||'',[m.group_name,(m.note||'').trim()].filter(Boolean).join(' · ')]));
    const ws=XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols']=[6,12,10,10,6,6,6,6,10,10,24].map(w=>({wch:w}));
    ws['!autofilter']={ref:ws['!ref']};
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,ws,'경기내역');
    const tag=(from||rows[0].match_date).replace(/-/g,'')+'-'+(to||rows[rows.length-1].match_date).replace(/-/g,'');
    XLSX.writeFile(wb,`새벽민턴_경기내역_${tag}.xlsx`);
    toast(`${rows.length}경기 다운로드`,'success');
  }catch(e){
    console.error('[Export]',e); toast('다운로드 실패: '+(e.message||e),'error');
  }finally{
    btn.disabled=false; btn.textContent='엑셀 다운로드';
  }
}

/* ── 초성 추출 ── */
function _getChosung(str){
  const cho=['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  return (str||'').split('').map(c=>{
    const code=c.charCodeAt(0)-0xAC00;
    if(code<0||code>11171) return c;
    return cho[Math.floor(code/588)];
  }).join('');
}
function _matchSearch(name,q){
  if(!name||!q) return false;
  const n=name.toLowerCase(), qq=q.toLowerCase();
  if(n.includes(qq)) return true;
  // 초성 검색
  const chosung=_getChosung(name);
  if(chosung.includes(qq)) return true;
  return false;
}

let _feedRenderToken=0; // 렌더 취소 토큰
let _feedHasMore=false; // DB에 아직 더 있는지
let _feedLoadingMore=false; // 추가 fetch 중 여부
let _feedNameQ=''; // 현재 검색어 (추가 fetch 시 재사용)

async function renderFeed(forceNameQ){
  _feedPage=1;
  _feedOffset=0;
  _feedHasMore=false;
  _feedLoadingMore=false;
  const exportBtn=document.getElementById('btn-feed-export');
  if(exportBtn) exportBtn.style.display=ME?.role==='admin'?'':'none';
  _detachFeedScroll();
  window._feedAllMatches=null;
  const token=++_feedRenderToken;
  await _renderFeedInner(forceNameQ, token);
}

async function _renderFeedInner(forceNameQ, token){
  const el=document.getElementById('feed-list');
  if(!el) return;

  const rawName=forceNameQ!==undefined?forceNameQ:(document.getElementById('feed-name-search')?.value||'');
  _feedNameQ=rawName.trim();
  const clearBtn=document.getElementById('feed-search-clear');
  if(clearBtn) clearBtn.style.display=_feedNameQ?'block':'none';

  // 기본 목록(검색·조합 없음)은 직전 결과를 먼저 그려 두고 뒤에서 새로 받아 교체 — 서버 왕복 지연 숨김
  const isDefault=!window._feedPairFilter && !_feedNameQ;
  if(isDefault && window._feedCache){
    window._feedAllMatches=window._feedCache;
    _renderFeedSlice();
  } else {
    el.innerHTML=`<div class="skeleton sk-card"></div>`.repeat(4);
  }
  // 날짜별 전체 카운트는 목록 조회와 동시에 요청 (캐시 있으면 생략)
  const countReady=window._feedFullCountByDate?null
    :fetchAllRows(()=>sb.from('matches').select('match_date').eq('status','approved'));

  const _MATCH_COLS='id,match_type,match_date,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b,status,note,admin_note,submitter_id,submitter_name,approved_at,created_at,round_no,court_no,sequence_no,group_name';
  const mkQ=()=>sb.from('matches').select(_MATCH_COLS)
    .eq('status','approved')
    .order('match_date',{ascending:false})
    .order('created_at',{ascending:false});
  let q=mkQ();

  // 조합 검색 > 이름 검색 > 일반 배치 순으로 fetch 전략 결정
  const pf=window._feedPairFilter||null;
  if(pf){
    // 조합 검색: 첫 번째 사람이 낀 경기를 서버에서 추린 뒤 클라에서 페어 조건 적용
    q=q.or(`a1_id.eq.${pf.ids[0]},a2_id.eq.${pf.ids[0]},b1_id.eq.${pf.ids[0]},b2_id.eq.${pf.ids[0]}`).limit(2000);
    if(pf.range!=='all'){
      if(typeof ensureSeasonStart==='function') await ensureSeasonStart();
      if(window._seasonStart) q=q.gte('match_date',window._seasonStart);
    }
  }else if(_feedNameQ) q=fetchAllRows(mkQ);
  else q=q.range(0, _FEED_BATCH-1);

  let{data:matches,error:feedErr}=await q;

  if(token!==_feedRenderToken) return;
  if(feedErr){ console.error('[Feed]',feedErr); matches=[]; }
  matches=matches||[];
  if(pf){
    const x=pf.ids[0], y=pf.ids[1];
    matches=matches.filter(m=>{
      const A=[m.a1_id,m.a2_id], B=[m.b1_id,m.b2_id];
      return pf.mode==='vs'
        ? ((A.includes(x)&&B.includes(y))||(B.includes(x)&&A.includes(y)))
        : ((A.includes(x)&&A.includes(y))||(B.includes(x)&&B.includes(y)));
    });
  }
  _renderPairBanner(pf,matches);

  // 날짜별 전체 카운트를 위해 전체 건수는 별도로 집계 (캐시 있으면 재사용)
  if(countReady){
    const{data:allDates}=await countReady;
    if(token!==_feedRenderToken) return;
    const cnt={};
    (allDates||[]).forEach(m=>{ const d=m.match_date||''; cnt[d]=(cnt[d]||0)+1; });
    window._feedFullCountByDate=cnt;
  }

  _feedHasMore=!_feedNameQ && !pf && matches.length===_FEED_BATCH;
  _feedOffset=matches.length;

  if(_feedNameQ){
    matches=matches.filter(m=>[m.a1_name,m.a2_name,m.b1_name,m.b2_name]
      .some(n=>_matchSearch(n,_feedNameQ)));
  }

  if(token!==_feedRenderToken) return;

  if(!matches.length){
    el.innerHTML=`<div class="empty-state"><div class="empty-icon"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg></div><div>${pf?'이 조합의 경기가 없어요':(_feedNameQ?`'${rawName}' 검색 결과 없음`:'경기 내역 없음')}</div></div>`;
    return;
  }
  if(isDefault && !feedErr){
    // 먼저 그려 둔 캐시와 내용이 같으면 DOM을 다시 그리지 않는다 (깜빡임·스크롤 튐 방지)
    const same=window._feedCache && window._feedAllMatches===window._feedCache
      && JSON.stringify(window._feedCache)===JSON.stringify(matches);
    window._feedCache=matches;
    if(same){ window._feedAllMatches=matches; _attachFeedScroll(); return; }
  }
  window._feedAllMatches=matches;
  _feedPage=1;
  _renderFeedSlice();
  _attachFeedScroll();
}

// 화면 슬라이스 렌더 (이미 가져온 데이터 내에서 페이지 처리)
function _renderFeedSlice(){
  const el=document.getElementById('feed-list');
  if(!el||!window._feedAllMatches) return;
  const slice=window._feedAllMatches.slice(0,_feedPage*PAGE);
  const hasMoreLocal=window._feedAllMatches.length>slice.length;
  const hasMoreDB=_feedHasMore;
  el.innerHTML=renderMatchesWithDateHeaders(slice, window._feedFullCountByDate||{});
  if(hasMoreLocal||hasMoreDB){
    const sentinel=document.createElement('div');
    sentinel.id='feed-sentinel';
    sentinel.style.cssText='height:60px;';
    el.appendChild(sentinel);
    // IntersectionObserver로 sentinel이 보이는 순간 자동 로드
    _observeFeedSentinel(sentinel);
  }
}

function _feedLoadNext(){
  if(window._feedAllMatches&&window._feedAllMatches.length > _feedPage*PAGE){
    _feedPage++;
    _renderFeedSlice();
  } else if(_feedHasMore && !_feedLoadingMore){
    _feedFetchMore();
  }
}

// DB에서 추가 배치 fetch
async function _feedFetchMore(){
  if(_feedLoadingMore||!_feedHasMore) return;
  _feedLoadingMore=true;
  const token=_feedRenderToken;
  const _MATCH_COLS='id,match_type,match_date,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b,status,note,admin_note,submitter_id,submitter_name,approved_at,created_at,round_no,court_no,sequence_no,group_name';
  const{data:more}=await sb.from('matches').select(_MATCH_COLS)
    .eq('status','approved')
    .order('match_date',{ascending:false})
    .order('created_at',{ascending:false})
    .range(_feedOffset, _feedOffset+_FEED_BATCH-1);
  if(token!==_feedRenderToken){_feedLoadingMore=false;return;}
  const batch=more||[];
  _feedHasMore=batch.length===_FEED_BATCH;
  _feedOffset+=batch.length;
  let filtered=batch;
  if(_feedNameQ){
    filtered=batch.filter(m=>[m.a1_name,m.a2_name,m.b1_name,m.b2_name]
      .some(n=>_matchSearch(n,_feedNameQ)));
  }
  window._feedAllMatches=[...(window._feedAllMatches||[]),...filtered];
  _feedLoadingMore=false;
  _renderFeedSlice();
}

let _feedObserver=null;
function _observeFeedSentinel(sentinel){
  // 기존 observer 해제
  if(_feedObserver){ _feedObserver.disconnect(); _feedObserver=null; }
  _feedObserver=new IntersectionObserver((entries)=>{
    if(entries[0].isIntersecting){
      _feedObserver.disconnect();
      _feedObserver=null;
      _feedLoadNext();
    }
  },{threshold:0.1});
  _feedObserver.observe(sentinel);
}
// 하위 호환용 — navigateTo에서 호출됨
function _attachFeedScroll(){ /* IntersectionObserver 방식으로 대체, 호출 무시 */ }
function _detachFeedScroll(){
  if(_feedObserver){ _feedObserver.disconnect(); _feedObserver=null; }
}

function loadMoreFeed(){ _feedPage++; _renderFeedSlice(); }
function feedMyMatches(){
  const el=document.getElementById('feed-name-search');
  if(el&&ME?.name){el.value=ME.name;renderFeed();}
}
function clearFeedSearch(){
  const el=document.getElementById('feed-name-search');
  if(el){el.value='';el.focus();}
  const clearBtn=document.getElementById('feed-search-clear');
  if(clearBtn) clearBtn.style.display='none';
  renderFeed();
}

/* ── 조 제목 옆 본선 진출 팀(2027-01-01 사용자 지시): 그날 「본선」 경기에 나온 팀을 조 순위(승→득실) 순으로.
   검색·더보기로 일부 경기만 보여도 맞게, 그날 전체 경기(캐시)로 센다 ── */
function _feedGroupAdvHTML(dateStr,group,fallback){
  if(!group||group.startsWith('본선')) return '';
  const day=a=>(a||[]).filter(m=>m.match_date===dateStr&&(m.status||'approved')==='approved');
  let ms=day(window._allMatchesCache); if(!ms.some(m=>m.group_name)) ms=day(fallback);
  const key=(a,b)=>[a,b].filter(Boolean).sort().join('|');
  const fin=new Set(); ms.filter(m=>(m.group_name||'').startsWith('본선')).forEach(m=>{ fin.add(key(m.a1_name,m.a2_name)); fin.add(key(m.b1_name,m.b2_name)); });
  if(!fin.size) return '';
  const st={};
  const add=(a,b,d)=>{ const k=key(a,b), r=st[k]||(st[k]={k,n:[a,b].filter(Boolean).join('·'),w:0,d:0}); if(d>0) r.w++; r.d+=d; };
  ms.filter(m=>m.group_name===group).forEach(m=>{ const d=(+m.score_a||0)-(+m.score_b||0); add(m.a1_name,m.a2_name,d); add(m.b1_name,m.b2_name,-d); });
  const adv=Object.values(st).filter(r=>fin.has(r.k)).sort((x,y)=>y.w-x.w||y.d-x.d||x.n.localeCompare(y.n,'ko'));
  return adv.length?`<span class="feed-grp-adv">본선 진출 ${adv.map(r=>`<em>${escHtml(r.n)}</em>`).join(', ')}</span>`:'';
}

/* ── 날짜별 그룹핑 렌더 ── */
function renderMatchesWithDateHeaders(matches, fullCountByDate){
  // 날짜별 경기 수: fullCountByDate가 있으면 전체 기준, 없으면 현재 slice 기준
  const countByDate=fullCountByDate||{};
  if(!fullCountByDate) matches.forEach(m=>{ const d=m.match_date||''; countByDate[d]=(countByDate[d]||0)+1; });
  // 라운드 묶음(2026-12-09): 점수지로 등록한 날(round_no 있음)은 「5라운드」 같은 작은 제목 아래 코트 순으로.
  // 라운드는 1라운드부터 위에서 아래로(2026-12-20 사용자 지시). 같은 날 라운드 없는 경기는 맨 아래 「그 외」.
  // 조별 리그(2027-01-01): group_name이 있는 날은 라운드 대신 1조·2조·본선 제목으로. 조 순서는 점수지 순서.
  const ordered=[]; let blk=[];
  const byGroup=b=>{ const first={}; b.forEach(m=>{ const g=m.group_name||'', s=m.sequence_no||1e9; if(!(first[g]<=s)) first[g]=s; });
    b.sort((x,y)=>(x.group_name?0:1)-(y.group_name?0:1)||first[x.group_name||'']-first[y.group_name||'']||(x.sequence_no||1e9)-(y.sequence_no||1e9)); };
  const flush=()=>{ if(blk.some(m=>m.group_name)) byGroup(blk); else if(blk.some(m=>m.round_no)) blk.sort((a,b)=>(a.round_no||1e9)-(b.round_no||1e9)||(a.court_no||0)-(b.court_no||0)); ordered.push(...blk); blk=[]; };
  matches.forEach(m=>{ if(blk.length&&blk[0].match_date!==m.match_date) flush(); blk.push(m); }); flush();
  const dayHasRound={}, dayHasGroup={};
  ordered.forEach(m=>{ if(m.group_name) dayHasGroup[m.match_date||'']=true; if(m.round_no) dayHasRound[m.match_date||'']=true; });
  let html='', lastDate='', lastRound=null;
  ordered.forEach(m=>{
    const d=m.match_date||'';
    if(d!==lastDate){ html+=feedDateHeader(d,countByDate[d])+_feedDayMvpHTML(d,matches); lastDate=d; lastRound=null; }
    if(dayHasGroup[d]){
      const g=m.group_name||'그 외';
      if(g!==lastRound){ html+=`<div class="feed-grp-head"><b>${escHtml(g)}</b>${_feedGroupAdvHTML(d,g,matches)}</div>`; lastRound=g; }
    }else if(dayHasRound[d]){
      const r=m.round_no||0;
      if(r!==lastRound){ html+=`<div class="feed-grp-head"><b>${r?r+'라운드':'그 외'}</b></div>`; lastRound=r; }
    }
    html+=matchCardHTML(m);
  });
  return html;
}

/* ── 날짜 머리: 날짜·경기 수 — MVP 카드가 바로 아래 붙는다. 더보기는 MVP 카드 끝 ›로 흡수(2026-10-05, 후생동TV와 같음),
   MVP 없는 날도 요약에 갈 수 있게 머리 자체를 눌러도 열린다 ── */
function feedDateHeader(dateStr,count){
  const d=new Date(dateStr+'T00:00:00');
  const days=['일','월','화','수','목','금','토'];
  const yy=String(d.getFullYear()).slice(2);
  const label=`${yy}.${d.getMonth()+1}.${d.getDate()}.(${days[d.getDay()]})`;
  return `<div class="feed-day-head" onclick="openDateSummaryPage('${dateStr}')"><b>${label}</b>${count>1?`<span>${count}경기</span>`:''}</div>`;
}

/* ── 그날의 MVP: 승률 1위, 같으면 다승, 그다음 득실, 셋 다 같으면 공동 MVP (경기 수 문턱 없음, 2026-12-13)
   기준 = 그날 승인 경기 전체(검색·필터 무관): 대시보드가 받아 둔 전체 경기 캐시, 없으면 화면 목록.
   비회원(id 없음)은 이름으로 묶는다 */
function _feedDayMvp(dateStr,fallback){
  let games=(window._allMatchesCache||[]).filter(m=>m.match_date===dateStr&&m.status==='approved');
  if(!games.length) games=(fallback||[]).filter(m=>m.match_date===dateStr&&(m.status||'approved')==='approved');
  if(!games.length) return null;
  const st={};
  const add=(id,nm,win,diff)=>{ const k=id||(nm?'n:'+nm:''); if(!k) return; const r=st[k]||(st[k]={id,nm,w:0,l:0,d:0}); win?r.w++:r.l++; r.d+=diff; };
  games.forEach(m=>{
    const a=+m.score_a||0, b=+m.score_b||0; if(a===b) return;
    add(m.a1_id,m.a1_name,a>b,a-b); add(m.a2_id,m.a2_name,a>b,a-b); add(m.b1_id,m.b1_name,b>a,b-a); add(m.b2_id,m.b2_name,b>a,b-a);
  });
  const arr=Object.values(st); if(!arr.length) return null;
  // 2026-12-13 사용자 결정: 승률 → 다승 → 득실, 셋 다 같으면 공동
  const wr=r=>r.w/(r.w+r.l||1);
  arr.sort((x,y)=>wr(y)-wr(x)||y.w-x.w||y.d-x.d||String(x.nm||'').localeCompare(String(y.nm||''),'ko')); // 동점이면 가나다순(2027-01-01) — 화면마다 공동 1위 순서가 달랐다
  const top=arr[0]; if(!top.w) return null;
  return arr.filter(r=>wr(r)===wr(top)&&r.w===top.w&&r.d===top.d);
}
function _feedDayMvpHTML(dateStr,fallback){
  const mv=_feedDayMvp(dateStr,fallback); if(!mv) return '';
  const prof=window._profilesCache||[];
  const nameOf=r=>(r.id&&(prof.find(u=>u.id===r.id)||{}).name)||r.nm||'?';
  const av=(r,i)=>{ const url=r.id&&(prof.find(u=>u.id===r.id)||{}).avatar_url; const st=i?' style="margin-left:-9px"':'';
    return url?`<img class="fdm-av" src="${escHtml(url)}" alt="" loading="lazy"${st}>`:`<span class="fdm-av"${st}>${escHtml(nameOf(r).slice(0,1))}</span>`; };
  const r=mv[0];
  return `<div class="feed-day-mvp" onclick="openDateSummaryPage('${dateStr}')">
    <div class="fdm-avs">${mv.slice(0,4).map(av).join('')}</div>
    <div class="fdm-t"><small><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18h18M4 8l4 4 4-7 4 7 4-4-2 10H6Z"/></svg>${mv.length>1?'공동 MVP':'오늘의 MVP'}</small><b>${mv.map(x=>escHtml(nameOf(x))).join('·')}</b></div>
    <div class="fdm-r"><b>${r.w}승 ${r.l}패</b><small>득실 ${r.d>0?'+':''}${r.d}</small></div>
    <span class="fdm-chev" aria-hidden="true">›</span>
  </div>`;
}

/* ── 날짜별 요약 페이지 ── */
function openDateSummaryPage(dateStr){
  const pg=document.getElementById('page-date-summary');
  if(pg){pg.style.display='block';pg.scrollTop=0;}
  const d=new Date(dateStr+'T00:00:00');
  const days=['일','월','화','수','목','금','토'];
  document.getElementById('dsp-title').textContent=`${d.getMonth()+1}월 ${d.getDate()}일(${days[d.getDay()]}) 요약`;
  // history에 기록해서 뒤로가기로 닫힘
  window.history.pushState({page:'date-summary',dateStr,from:'feed'},'','#date-summary');
  renderDateSummaryContent(dateStr);
}
function closeDateSummaryPage(){
  // 열 때 history를 1칸 쌓았으니 되돌린다 → popstate(core.js)가 닫는다. 안 그러면 다음 뒤로가기가 헛돈다
  if(history.state&&history.state.page==='date-summary'){ history.back(); return; }
  const pg=document.getElementById('page-date-summary');
  if(pg) pg.style.display='none';
}
async function renderDateSummaryContent(dateStr){
  const el=document.getElementById('dsp-content');
  if(!el) return;
  el.innerHTML='<div style="text-align:center;padding:30px 0;"><div class="spinner"></div></div>';
  let allMatches=window._allMatchesCache||[];
  let users=window._profilesCache||[];
  if(!allMatches.length){
    const[mRes,uRes]=await Promise.all([
      fetchAllRows(()=>sb.from('matches').select('*').eq('status','approved')),
      sb.from('profiles').select('id,name,avatar_url').eq('status','approved'),
    ]);
    allMatches=mRes.data||[]; users=uRes.data||[];
    window._allMatchesCache=allMatches; window._profilesCache=users;
  }
  const allM=allMatches.filter(m=>m.match_date===dateStr&&m.status==='approved');
  if(!allM.length){el.innerHTML='<div style="text-align:center;padding:40px 0;color:var(--text-muted);">해당 날짜의 경기 데이터가 없습니다</div>';return;}
  const playerMap={};
  allM.forEach(m=>{
    [[m.a1_id,m.a1_name],[m.a2_id,m.a2_name],[m.b1_id,m.b1_name],[m.b2_id,m.b2_name]].forEach(([id,name])=>{
      if(!name) return;
      const key=id||('name:'+name);
      if(!playerMap[key]) playerMap[key]={id:key,realId:id||null,name,wins:0,losses:0,diff:0};
      const onA=[m.a1_id,m.a2_id].includes(id)||((!id)&&[m.a1_name,m.a2_name].includes(name));
      const won=(m.score_a>m.score_b)?onA:!onA;
      won?playerMap[key].wins++:playerMap[key].losses++;
      playerMap[key].diff+=onA?(+m.score_a||0)-(+m.score_b||0):(+m.score_b||0)-(+m.score_a||0);
    });
  });
  const players=Object.values(playerMap);
  // 정렬 = MVP와 같은 기준: 승률 → 다승 → 득실 (2026-12-13, 이전 2026-10-05는 승수 → 득실차 → 승률)
  const sortByWR=arr=>[...arr].sort((a,b)=>{
    const wrA=a.wins/(a.wins+a.losses||1), wrB=b.wins/(b.wins+b.losses||1);
    return wrB-wrA||b.wins-a.wins||b.diff-a.diff||String(a.name).localeCompare(String(b.name),'ko'); // 2026-12-13: 승률 → 다승 → 득실
  });
  // MVP는 경기 내역 카드와 같은 기준(_feedDayMvp: 승률→다승→득실, 동률 공동). 비회원은 이름으로 맞춘다
  const mvps=_feedDayMvp(dateStr,allM)||[];
  const mvpKeys=new Set(mvps.map(r=>r.id||('name:'+r.nm)));
  const mvpName=r=>(r.id&&(users.find(u=>u.id===r.id)||{}).name)||r.nm||'?';
  function playerRow(p,rank,tied){
    const total=p.wins+p.losses;
    const wr=total?Math.round(p.wins/total*100):0;
    const isMvp=mvpKeys.has(p.id);
    const u=users.find(x=>x.id===p.realId);
    const av=u?.avatar_url
      ?`<img src="${u.avatar_url}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;">`
      :`<div style="width:32px;height:32px;border-radius:50%;background:var(--bg3);display:flex;align-items:center;justify-content:center;font-size:.8rem;font-weight:700;">${p.name[0]}</div>`;
    return `<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:.5px solid var(--border);">
      <div style="width:24px;text-align:center;font-size:.82rem;line-height:1.1;font-weight:${rank<=3?800:600};color:${rank<=3?'var(--primary)':'var(--text-muted)'};font-variant-numeric:tabular-nums;flex-shrink:0;">${tied?'<div style="font-size:.56rem;font-weight:600;">공동</div>':''}${rank}</div>
      ${av}
      <div style="flex:1;font-size:.87rem;font-weight:${isMvp?700:400};">${escHtml(p.name)}${isMvp?' 🏆':''}</div>
      <div style="font-size:.8rem;color:var(--text-muted);">${p.wins}승 ${p.losses}패</div>
      <div style="font-size:.78rem;color:var(--text-muted);min-width:34px;text-align:right;font-variant-numeric:tabular-nums;">${p.diff>0?'+':''}${p.diff}</div>
      <div style="font-size:.85rem;font-weight:700;color:${wr>=50?'var(--primary)':'#FF7070'};min-width:38px;text-align:right;">${wr}%</div>
    </div>`;
  }
  el.innerHTML=
    (mvps.length?`<div style="margin-bottom:14px;padding:8px 12px;background:rgba(41,121,255,.08);border:1px solid rgba(41,121,255,.2);border-radius:10px;display:flex;align-items:center;gap:10px;">
      <span style="font-size:1.2rem;">🏆</span>
      <div style="min-width:0"><div style="font-size:.68rem;color:var(--text-muted);">${mvps.length>1?'공동 MVP':'오늘의 MVP'}</div><div style="font-size:.92rem;font-weight:700;">${mvps.map(r=>escHtml(mvpName(r))).join('·')} <span style="font-size:.75rem;color:var(--text-muted);font-weight:400;">${mvps[0].w}승 ${mvps[0].l}패 · 득실 ${mvps[0].d>0?'+':''}${mvps[0].d}</span></div></div>
    </div>`:'')+
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;"><div style="font-size:.78rem;color:var(--text-muted);">총 ${allM.length}경기 · 참석 ${players.length}명</div>${ME?.role==='admin'?`<button type="button" onclick="_dsSaveRankImage('${dateStr}')" style="flex-shrink:0;border:1px solid var(--border);background:var(--bg2);color:var(--text);border-radius:999px;padding:5px 12px;font-family:inherit;font-size:.76rem;font-weight:700;cursor:pointer;">순위 이미지 저장</button>`:''}</div>`+
    // 순위: 정렬 기준(승률·다승·득실)이 같으면 공동 순위 (1,1,3 방식)
    (()=>{
      const sorted=sortByWR(players);
      const same=(a,b)=>a.wins===b.wins&&a.losses===b.losses&&a.diff===b.diff; // 승률·다승·득실이 모두 같음
      let rank=0;
      return sorted.map((p,i)=>{
        if(i===0||!same(p,sorted[i-1])) rank=i+1;
        const tied=(i>0&&same(p,sorted[i-1]))||(i<sorted.length-1&&same(p,sorted[i+1]));
        return playerRow(p,rank,tied);
      }).join('');
    })();
}

/* ── 경기 카드: hsdTV 스타일 (좌우 팀 + 가운데 점수) ── */
/* ── 오늘의 순위 이미지(관리자 전용, 2026-12-13 시안 1안) ──
   날짜 요약과 같은 기준: 승률 → 다승 → 득실(2026-12-13), 승·패·득실이 모두 같으면 순위 숫자 위에 '공동'. 흰 바탕 두 단, 1~3위 번호만 강조색.
   글꼴은 Pretendard를 그때만 불러오고(실패하면 Noto Sans KR). 저장은 미리보기 팝업에서 공유/저장/길게 눌러 저장 */
function _dsRankRows(ms,users){
  const st={};
  const add=(id,nm,win,diff)=>{ if(!id&&!nm) return; const k=id||('n:'+nm); const u=id&&(users||[]).find(x=>x.id===id);
    const r=st[k]||(st[k]={name:(u&&u.name)||nm||'?',w:0,l:0,d:0}); win?r.w++:r.l++; r.d+=diff; };
  ms.forEach(m=>{ const a=+m.score_a||0,b=+m.score_b||0; if(a===b) return;
    add(m.a1_id,m.a1_name,a>b,a-b); add(m.a2_id,m.a2_name,a>b,a-b); add(m.b1_id,m.b1_name,b>a,b-a); add(m.b2_id,m.b2_name,b>a,b-a); });
  const wr=r=>r.w/(r.w+r.l||1);
  const arr=Object.values(st).sort((x,y)=>wr(y)-wr(x)||y.w-x.w||y.d-x.d||String(x.name).localeCompare(String(y.name),'ko'));
  const same=(a,b)=>!!(a&&b)&&a.w===b.w&&a.d===b.d&&a.l===b.l; let rank=0;
  arr.forEach((r,i)=>{ if(i===0||!same(r,arr[i-1])) rank=i+1; r.rank=rank; r.tied=same(r,arr[i-1])||same(r,arr[i+1]); });
  return arr;
}
let _dsFontP=null;
function _dsLoadFont(){
  if(!_dsFontP) _dsFontP=(async()=>{ try{
    const f=new FontFace('PretendardImg',"url(https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/woff2/PretendardVariable.woff2) format('woff2-variations')",{weight:'45 920'});
    await Promise.race([f.load(),new Promise((_,rej)=>setTimeout(()=>rej('timeout'),4000))]); document.fonts.add(f); return true;
  }catch(e){ return false; } })();
  return _dsFontP;
}
function _dsRankCanvas(rows,dateStr){
  const W=1080, P=36, colW=(W-P*2)/2, RH=136, C={bg:'#FFFFFF',tx:'#191F28',mu:'#6B7684',ln:'#E5E8EB',ac:'#3182F6'};
  const F=(w,s)=>`${w} ${s}px PretendardImg,'Noto Sans KR',sans-serif`;
  const d=new Date(dateStr+'T00:00:00'), dt=`새벽민턴 · ${d.getMonth()+1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
  const half=Math.ceil(rows.length/2), HEAD=210, H=HEAD+half*RH+40;
  const cv=document.createElement('canvas'); cv.width=W; cv.height=H; const g=cv.getContext('2d');
  g.fillStyle=C.bg; g.fillRect(0,0,W,H);
  g.fillStyle=C.mu; g.font=F(500,30); g.fillText(dt,P,88);
  g.fillStyle=C.tx; g.font=F(800,58); g.fillText('오늘의 순위',P,165);
  g.fillStyle=C.ln; g.fillRect(W/2-1,HEAD,2,half*RH);
  rows.forEach((r,i)=>{
    const col=i<half?0:1, x=P+col*colW+(col?28:0), y=HEAD+(i%half)*RH, xr=P+col*colW+colW-(col?0:28);
    g.textAlign='center'; g.fillStyle=r.rank<=3?C.ac:C.mu;
    if(r.tied){ g.font=F(700,24); g.fillText('공동',x+18,y+RH/2-18); g.font=F(800,40); g.fillText(String(r.rank),x+18,y+RH/2+30); } // 공동은 순위 숫자 위에
    else { g.font=F(800,42); g.fillText(String(r.rank),x+18,y+RH/2+14); }
    g.textAlign='left'; g.fillStyle=C.tx; g.font=F(800,44); g.fillText(r.name,x+72,y+RH/2-6);
    g.fillStyle=C.mu; g.font=F(500,30); g.fillText(`${r.w}승 ${r.l}패`,x+72,y+RH/2+38);
    g.textAlign='right'; g.fillStyle=C.tx; g.font=F(800,42); g.fillText((r.d>0?'+':'')+r.d,xr,y+RH/2+14);
  });
  g.textAlign='left';
  return cv;
}
async function _dsSaveRankImage(dateStr){
  const ms=(window._allMatchesCache||[]).filter(m=>m.match_date===dateStr&&m.status==='approved');
  if(!ms.length){ toast('이 날짜의 경기 데이터가 없어요'); return; }
  await _dsLoadFont();
  const cv=_dsRankCanvas(_dsRankRows(ms,window._profilesCache||[]),dateStr);
  const blob=await new Promise(res=>cv.toBlob(res,'image/png'));
  if(!blob){ toast('이미지를 만들지 못했어요'); return; }
  const name=`새벽민턴_순위_${dateStr}.png`, url=URL.createObjectURL(blob);
  let file=null; try{ file=new File([blob],name,{type:'image/png'}); }catch(e){}
  const canShare=!!(file&&navigator.canShare&&navigator.canShare({files:[file]}));
  const ov=document.createElement('div');
  ov.style.cssText='position:fixed;inset:0;z-index:700;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px;';
  ov.innerHTML=`<div style="background:var(--surface);border-radius:16px;padding:14px;max-width:440px;width:100%;max-height:92vh;display:flex;flex-direction:column;gap:10px;">
    <div style="overflow-y:auto;border:1px solid var(--border);border-radius:10px;"><img src="${url}" alt="오늘의 순위" style="display:block;width:100%;"></div>
    <div style="font-size:.74rem;color:var(--text-muted);text-align:center;">이미지를 길게 눌러 저장할 수도 있어요</div>
    <div style="display:flex;gap:8px;">
      <button class="btn btn-ghost" style="flex:1" data-a="close">닫기</button>
      <a class="btn btn-ghost" style="flex:1;text-align:center;text-decoration:none;" href="${url}" download="${name}">저장</a>
      ${canShare?'<button class="btn btn-primary" style="flex:1" data-a="share">공유</button>':''}
    </div></div>`;
  const close=()=>{ ov.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000); };
  ov.addEventListener('click',async e=>{
    const a=e.target.closest('[data-a]')?.dataset.a;
    if(e.target===ov||a==='close') close();
    else if(a==='share'){ try{ await navigator.share({files:[file],title:'오늘의 순위'}); }catch(err){} }
  });
  document.body.appendChild(ov);
}

function matchCardHTML(m,isAdmin=false){
  // 한 줄 점수판(2026-12-09, 후생동TV와 같은 구조): [A팀 이름] 점수 [B팀 이름].
  // 승/패 배지 없음 — 승패는 이름·점수 색으로. 내 팀에만 🟢/🔴 점(이름 바깥에 띄워 이름 위치가 밀리지 않게)
  const aWin=m.score_a>m.score_b;
  const teamA={names:[m.a1_name,m.a2_name], ids:[m.a1_id,m.a2_id]};
  const teamB={names:[m.b1_name,m.b2_name], ids:[m.b1_id,m.b2_id]};
  function teamHTML(team, won){
    const style=won?'win':'lose';
    const mine=ME?.id&&team.ids.includes(ME.id);
    const dot=mine?`<span class="mc-me-dot">${won?'🟢':'🔴'}</span>`:'';
    const names=team.names.filter(Boolean).map(n=>escHtml(n)).join(' ');
    return `<div class="mc-line-team"><span class="mc-pname ${style}">${dot}${names}</span></div>`;
  }

  // 상대전적 계산 (회원 id + 비회원 name 모두 포함)
  let h2hWinA=0,h2hWinB=0;
  try{
    const allM=window._allMatchesCache||[];
    // id가 있으면 id, 없으면 'n:이름' 으로 선수 식별
    const pKey=(id,name)=>id||(name?'n:'+name:null);
    const aKeys=[pKey(m.a1_id,m.a1_name),pKey(m.a2_id,m.a2_name)].filter(Boolean).sort();
    const bKeys=[pKey(m.b1_id,m.b1_name),pKey(m.b2_id,m.b2_name)].filter(Boolean).sort();
    allM.filter(x=>x.status==='approved').filter(x=>{
      if(x.match_date<m.match_date) return true;
      if(x.match_date===m.match_date) return (x.created_at||'')<=(m.created_at||'')||x.id===m.id;
      return false;
    }).forEach(x=>{
      const xA=[pKey(x.a1_id,x.a1_name),pKey(x.a2_id,x.a2_name)].filter(Boolean).sort();
      const xB=[pKey(x.b1_id,x.b1_name),pKey(x.b2_id,x.b2_name)].filter(Boolean).sort();
      const sameDir=xA.join()==aKeys.join()&&xB.join()==bKeys.join();
      const flipDir=xA.join()==bKeys.join()&&xB.join()==aKeys.join();
      if(sameDir){x.score_a>x.score_b?h2hWinA++:h2hWinB++;}
      else if(flipDir){x.score_a>x.score_b?h2hWinB++:h2hWinA++;}
    });
  }catch(e){}

  const clashBadge=(()=>{const t=h2hWinA+h2hWinB;return t>=3&&Math.abs(h2hWinA-h2hWinB)<=1?'⚔️ ':''})();
  const h2hLabel=(()=>{const t=h2hWinA+h2hWinB;return t>0?`${clashBadge}${h2hWinA}:${h2hWinB}`:'';})();


  const isPend=m.status==='pending';

  return `<div class="match-card${isPend?' mc-pending':''}" id="mc-${m.id}" onclick="_mcTap('${m.id}',${isAdmin})">
    ${isPend?'<div class="mc-pend-tag">승인 대기 중</div>':''}
    <div class="mc-scoreboard">
      ${teamHTML(teamA,aWin)}
      <div class="mc-score-mid">
        ${h2hLabel?`<span class="mc-h2h-txt">${h2hLabel}</span>`:''}
        <div class="mc-score-row"><span class="mc-score-num ${aWin?'mc-score-win':'mc-score-lose'}">${m.score_a}</span><span class="mc-sep">:</span><span class="mc-score-num ${!aWin?'mc-score-win':'mc-score-lose'}">${m.score_b}</span></div>${_mcUpTag(m)}
      </div>
      ${teamHTML(teamB,!aWin)}
    </div>
    ${_mcPredSlot(m,isAdmin)}
    ${(m.note||m.admin_note)?`<div style="font-size:.78rem;color:var(--text-muted);padding:5px 14px 8px;text-align:center;border-top:1px solid var(--border);line-height:1.5;word-break:break-word;">${[m.note,m.admin_note].filter(Boolean).map(escHtml).join(' · ')}</div>`:''}
    ${isAdmin&&m.status==='pending'?`<div class="btn-row" style="padding:6px 8px 8px;" onclick="event.stopPropagation()"><button class="btn btn-success btn-xs" onclick="approveMatch('${m.id}')"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>승인</button><button class="btn btn-danger btn-xs" onclick="confirmRejectMatch('${m.id}')"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>반려</button><button class="btn btn-warn btn-xs" onclick="openEditMatch('${m.id}')"><svg class="ic" aria-hidden="true"><use href="#i-pencil"/></svg>수정</button></div>`:''}
  </div>`;
}

/* ── 경기 기록 카드 하단 예측 줄(2026-12-10, 후생동TV 시안 B와 같은 모양): 신뢰도 막대 | 예상 점수 | 판정 ──
   이 경기 이전 이번 시즌 승인 경기로 실력지수(lib/skill_core.js, skillgrade.js 설정값)를 적합해 경기 전 예상 승률을 낸다.
   신뢰도: 예측한 쪽 승률 60% 미만 낮음·60~70% 보통·70~80% 높음·80%~ 매우 높음, 5경기 미만 선수가 있으면 한 단계 낮춤.
   판정: 이긴 쪽 승률 50% 이상 적중·25~50% 빗나감·10~25% 이변·10% 미만 대이변.
   카드는 빈 줄(높이 고정)로 먼저 그리고 _mcFill이 위에서부터 한 장씩 채운다. 결과는 경기 id로 캐시. */
const _MC_CONF=[[.6,'낮음'],[.7,'보통'],[.8,'높음'],[1.01,'매우 높음']];
const _mcPredCache=new Map(), _mcMatchById=new Map();
let _mcFillTimer=null, _mcFillBusy=false;
function _mcVerdict(pw){ return pw>=.5?['✓ 적중','ok']:pw<.1?['⚡⚡ 대이변','up2']:pw<.25?['⚡ 이변','up']:['✗ 빗나감','mid']; }
/* 카드용 신뢰도 단어(낮음·보통·높음·매우 높음 → 박빙·우세·유력·확실) */
const _MC_WORD=['박빙','우세','유력','확실'];
function _mcPredict(m,history,start){
  if(_mcPredCache.has(m.id)) return _mcPredCache.get(m.id);
  let r=null;
  try{
    const SC=globalThis.SKILL_CORE, sa=Number(m.score_a), sbs=Number(m.score_b);
    if(SC&&typeof _SG_PAR!=='undefined'&&Number.isFinite(sa)&&Number.isFinite(sbs)){
      const isPrior=g=>g.match_date<m.match_date||(g.match_date===m.match_date&&g.created_at&&m.created_at&&Date.parse(g.created_at)<Date.parse(m.created_at));
      const pre=history.filter(g=>g.id!==m.id&&g.status==='approved'&&isPrior(g)); // 예측은 시즌 무관 전체 기록
      const keyOf=(id,n)=>id?id:'g:'+(n||'?');
      const F=SC.fit(pre,{par:_SG_PAR,origin:_SG_ORIGIN,keyOf});
      const keys=[[m.a1_id,m.a1_name],[m.a2_id,m.a2_name],[m.b1_id,m.b1_name],[m.b2_id,m.b2_name]].map(([id,n])=>keyOf(id,n));
      const tp=SC.teamProb(F,keys.slice(0,2),keys.slice(2));
      const names=[m.a1_name,m.a2_name,m.b1_name,m.b2_name];
      const pl=keys.map((k,i)=>{const p=SC.get(F,k);return {n:names[i]||'?',g:p.g||0,w10:SC.playerView(F,p).w10};});
      r={p:tp.p,exp:SC.expectedScore(tp.share,Math.max(sa,sbs)||21),thin:keys.some(k=>{const p=F.players.get(k);return !p||p.g<5;}),pl};
    }
  }catch(e){ console.warn('[경기 카드 예측]',e); }
  _mcPredCache.set(m.id,r);
  return r;
}
function _mcPredInner(m,r){
  const sa=Number(m.score_a), sbs=Number(m.score_b), fav=Math.max(r.p,1-r.p);
  const shown=Math.max(0,_MC_CONF.findIndex(c=>fav<c[0])-(r.thin?1:0));
  const bars=[0,1,2,3].map(i=>`<i class="${i<=shown?'on':''}"></i>`).join('');
  const v=sa!==sbs?_mcVerdict(sa>sbs?r.p:1-r.p):null;
  return `<span class="mc-pc l${shown}"><span class="mc-sig">${bars}</span>${_MC_WORD[shown]}</span><div class="mc-pmid"><div class="mc-pex"><em>예상</em><span class="mc-pn${r.exp[0]>r.exp[1]?' pw':''}">${r.exp[0]}</span><span class="mc-pes">:</span><span class="mc-pn${r.exp[1]>r.exp[0]?' pw':''}">${r.exp[1]}</span></div></div>${v?`<span class="mc-pv ${v[1]}">${v[0]}</span>`:'<span></span>'}`;
}
document.addEventListener('scroll',()=>{ if(!_mcFillTimer&&document.querySelector('.mc-pred[data-pid]')) _mcFillTimer=setTimeout(_mcFill,120); },{capture:true,passive:true});
/* 2026-12-13 시안 2안: 예측 줄은 접어 두고 카드를 누르면 펼친다(한 번에 한 장). 접힌 카드에는 이변·대이변만 점수 밑에 표시.
   펼친 줄의 '자세히 ›' = 경기 상세 팝업(가운데)에 AI 예측 세부를 함께 보여 준다. 예측이 없는 카드(승인 대기 등)는 누르면 바로 상세. */
function _mcPredSlot(m,isAdmin=false){
  if(m.status!=='approved'||m.score_a==null||m.score_b==null) return '';
  _mcMatchById.set(m.id,m);
  const more=`<div class="mc-more" onclick="event.stopPropagation();openMatchDetail('${m.id}',${isAdmin})">자세히 ›</div>`;
  if(_mcPredCache.has(m.id)){ const r=_mcPredCache.get(m.id); return r?`<div class="mc-pbox"><div class="mc-pred">${_mcPredInner(m,r)}</div>${more}</div>`:''; }
  if(!_mcFillTimer) _mcFillTimer=setTimeout(_mcFill,30);
  return `<div class="mc-pbox"><div class="mc-pred" data-pid="${m.id}"></div>${more}</div>`;
}
/* 접힌 카드 점수 밑 표시: 이변·대이변만 */
function _mcUpHTML(m,r){
  const sa=Number(m.score_a), sbs=Number(m.score_b);
  if(!r||sa===sbs) return '';
  const v=_mcVerdict(sa>sbs?r.p:1-r.p);
  return v[1]==='up'||v[1]==='up2'?`<span class="mc-pv ${v[1]}">${v[0]}</span>`:'';
}
function _mcUpTag(m){
  if(m.status!=='approved'||m.score_a==null||m.score_b==null) return '';
  if(_mcPredCache.has(m.id)){ const h=_mcUpHTML(m,_mcPredCache.get(m.id)); return h?`<div class="mc-utag">${h}</div>`:''; }
  return `<div class="mc-utag" data-uid="${m.id}"></div>`;
}
function _mcTap(id,isAdmin){
  const card=document.getElementById('mc-'+id);
  if(!card||!card.querySelector('.mc-pbox')){ openMatchDetail(id,isAdmin); return; }
  const open=!card.classList.contains('mc-open');
  document.querySelectorAll('.match-card.mc-open').forEach(c=>c.classList.remove('mc-open'));
  if(open){ card.classList.add('mc-open'); if(card.querySelector('.mc-pred[data-pid]')&&!_mcFillTimer) _mcFillTimer=setTimeout(_mcFill,0); }
}
async function _mcFill(){
  _mcFillTimer=null;
  if(_mcFillBusy){ _mcFillTimer=setTimeout(_mcFill,200); return; }
  _mcFillBusy=true;
  try{
    for(let i=0;i<20&&!(globalThis.SKILL_CORE&&typeof _SG_PAR!=='undefined');i++) await new Promise(r=>setTimeout(r,150));
    let history=window._allMatchesCache||[];
    if(!history.length){
      const {data}=await fetchAllRows(()=>sb.from('matches').select('id,match_type,match_date,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b,status,created_at').eq('status','approved'));
      history=data||[]; if(history.length&&!(window._allMatchesCache||[]).length) window._allMatchesCache=history;
    }
    const start=(typeof ensureSeasonStart==='function'?await ensureSeasonStart():'')||'2000-01-01';
    for(const el of [...document.querySelectorAll('.mc-pred[data-pid]')]){
      if(!el.isConnected) continue;
      const card=el.closest('.match-card')||el;
      const rc=card.getBoundingClientRect(); if(rc.height&&rc.top>innerHeight*1.5) continue; // 화면 아래 카드는 스크롤할 때 채움(예측 줄은 접혀 있으므로 카드 위치로 판단)
      const m=_mcMatchById.get(el.dataset.pid);
      const r=m&&history.length?_mcPredict(m,history,start):null;
      const ut=card.querySelector('.mc-utag[data-uid]');
      if(ut){ ut.innerHTML=r?_mcUpHTML(m,r):''; ut.removeAttribute('data-uid'); }
      if(r){ el.innerHTML=_mcPredInner(m,r); el.removeAttribute('data-pid'); } else (el.closest('.mc-pbox')||el).remove();
      await new Promise(res=>setTimeout(res,0));
    }
  }catch(e){ console.warn('[경기 카드 예측 채우기]',e); }
  finally{ _mcFillBusy=false; }
}

/* 경기 상세 팝업 맨 위 AI 예측 세부(2026-12-13 시안 2안) */
function _mcDetailPredHTML(m){
  if(m.status!=='approved'||m.score_a==null||m.score_b==null) return '';
  let r=_mcPredCache.get(m.id);
  if(r===undefined){ const h=window._allMatchesCache||[]; if(h.length&&globalThis.SKILL_CORE) r=_mcPredict(m,h,''); }
  if(!r||!Array.isArray(r.pl)) return '';
  const sa=Number(m.score_a), sbs=Number(m.score_b), pa=Math.round(r.p*100);
  const pw=sa>sbs?r.p:1-r.p, v=sa!==sbs?_mcVerdict(pw):null;
  const tn=(a,b)=>[a,b].filter(Boolean).map(escHtml).join('·');
  const pl=r.pl.map((x,i)=>`<div class="mcd-pl${i===2?' gap':''}"><span>${escHtml(x.n)}</span><small>${+x.g}경기</small><b>${(+x.w10).toFixed(1)}</b></div>`).join('');
  return `<div class="mcd">
    <div class="mcd-h">AI 예측${m.group_name?`<small>${escHtml(m.group_name)}</small>`:m.round_no?`<small>${+m.round_no}라운드${m.court_no?` ${+m.court_no}코트`:''}</small>`:''}</div>
    <div class="mcd-prob"><span>${tn(m.a1_name,m.a2_name)} <b>${pa}%</b></span><span><b>${100-pa}%</b> ${tn(m.b1_name,m.b2_name)}</span></div>
    <div class="mcd-bar"><i style="width:${pa}%"></i></div>
    <div class="mcd-rows">
      <div><span>예상 점수</span><b>${+r.exp[0]} : ${+r.exp[1]}</b></div>
      <div><span>실제 점수</span><b>${sa} : ${sbs}</b></div>
      ${v?`<div><span>판정</span><b class="mc-pv ${v[1]}">${v[0]}</b></div>`:''}
    </div>
    ${v?`<div class="mcd-why">이긴 팀의 경기 전 예상 승률이 ${Math.round(pw*100)}%였어요. 50% 이상이면 적중, 25~50%면 빗나감, 10~25%면 이변, 10% 미만이면 대이변이에요.</div>`:''}
    <div class="mcd-sec">선수 실력<small>10판 중 이기는 판 · 경기 수</small></div>
    ${pl}
    <div class="mcd-foot">이 경기 전까지의 모든 승인 경기로 계산${r.thin?' · 5경기 미만 선수가 있어 신뢰도를 한 단계 낮춤':''}</div>
  </div><hr class="section-divider">`;
}

async function openMatchDetail(id,isAdmin=false){
  const{data:m}=await sb.from('matches').select('id,match_type,match_date,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b,status,note,admin_note,submitter_id,submitter_name,approved_at,created_at,round_no,court_no,sequence_no,group_name').eq('id',id).single();
  if(!m) return;
  const aWin=m.score_a>m.score_b;
  const canCancel=m.status==='pending'&&m.submitter_id===ME.id;
  const aPlayers=[m.a1_name,m.a2_name].filter(Boolean).join(' ');
  const bPlayers=[m.b1_name,m.b2_name].filter(Boolean).join(' ');
  const createdAt=m.created_at?fmtDate(m.created_at,true):'-';
  const approvedAt=m.approved_at?fmtDate(m.approved_at,true):'-';
  document.getElementById('modal-match-title').textContent=`경기 상세 — ${fmtMatchDate(m.match_date)}`;
  const _pred=_mcDetailPredHTML(m);
  document.getElementById('modal-match').classList.toggle('center',!!_pred);
  document.getElementById('modal-match-body').innerHTML=_pred+`
    <div class="detail-row"><span class="detail-key">종목</span><span class="detail-val">🏸 복식</span></div>
    <div class="detail-row"><span class="detail-key">상태</span><span class="detail-val">${statusBadge(m.status)}</span></div>
    <div class="detail-row"><span class="detail-key">경기일</span><span class="detail-val">${fmtMatchDate(m.match_date)}</span></div>
    <div class="detail-row"><span class="detail-key">등록자</span><span class="detail-val">${m.submitter_name||'-'}</span></div>
    ${m.note?`<div class="detail-row"><span class="detail-key">메모</span><span class="detail-val">${escHtml(m.note)}</span></div>`:''}
    ${m.admin_note?`<div class="detail-row"><span class="detail-key">관리자 메모</span><span class="detail-val" style="color:var(--primary);">${m.admin_note}</span></div>`:''}
    <hr class="section-divider">
    <!-- 점수 한 줄: 이름 · 점수 · 이름 -->
    <div style="background:var(--bg2);border-radius:12px;padding:12px 10px;text-align:center;">
      <div style="display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:nowrap;">
        <div style="flex:1;text-align:right;min-width:0;">
          <div style="font-weight:700;font-size:.88rem;color:${aWin?'var(--success)':'var(--text-muted)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${aPlayers}</div>
          <div style="font-size:.72rem;margin-top:2px;">${aWin?'<span style="color:var(--success);font-weight:700;">🏆 승</span>':'<span style="color:var(--text-dim);">패</span>'}</div>
        </div>
        <div style="flex-shrink:0;background:var(--bg3);border-radius:8px;padding:4px 10px;white-space:nowrap;">
          <span style="font-family:Black Han Sans,sans-serif;font-size:1.3rem;color:${aWin?'var(--success)':'var(--text-muted)'};">${m.score_a}</span>
          <span style="font-size:1rem;color:var(--text-muted);margin:0 2px;">:</span>
          <span style="font-family:Black Han Sans,sans-serif;font-size:1.3rem;color:${!aWin?'var(--success)':'var(--text-muted)'};">${m.score_b}</span>
        </div>
        <div style="flex:1;text-align:left;min-width:0;">
          <div style="font-weight:700;font-size:.88rem;color:${!aWin?'var(--success)':'var(--text-muted)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${bPlayers}</div>
          <div style="font-size:.72rem;margin-top:2px;">${!aWin?'<span style="color:var(--success);font-weight:700;">🏆 승</span>':'<span style="color:var(--text-dim);">패</span>'}</div>
        </div>
      </div>
      <div style="font-size:.72rem;color:var(--text-muted);margin-top:6px;">득실차 <span style="font-weight:700;color:${Math.abs(m.score_a-m.score_b)>5?'var(--text)':'var(--text)'};">±${Math.abs(m.score_a-m.score_b)}</span></div>
    </div>
    <hr class="section-divider">
    <div style="display:flex;gap:8px;font-size:.74rem;color:var(--text-muted);">
      <span><svg class="ic" aria-hidden="true"><use href="#i-send"/></svg>등록 ${createdAt}</span>
      ${m.approved_at?`<span><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>승인 ${approvedAt}</span>`:''}
    </div>`;
  let acts=`<button class="btn btn-ghost" onclick="closeModal('modal-match')">닫기</button>`;
  if(isAdmin||ME.role==='admin'){
    acts+=`<button class="btn btn-warn btn-sm" onclick="openEditMatch('${id}')"><svg class="ic" aria-hidden="true"><use href="#i-pencil"/></svg>수정</button>`;
    acts+=`<button class="btn btn-danger btn-sm" onclick="confirmDeleteMatch('${id}')"><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>삭제</button>`;
    if(m.status==='pending') acts+=`<button class="btn btn-success btn-sm" onclick="approveMatch('${id}')"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>승인</button><button class="btn btn-danger btn-sm" onclick="confirmRejectMatch('${id}')"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>반려</button>`;
  } else if(canCancel){
    acts+=`<button class="btn btn-danger" onclick="confirmCancelMatch('${id}')">취소</button>`;
  }
  document.getElementById('modal-match-actions').innerHTML=acts;
  openModal('modal-match');
}

/* ── 👥 조합 검색: 두 명 조합의 같은팀/맞대결 전적 + 경기 필터 (hsdTV 이식) ── */
function openPairFeed(id1,id2,n1,n2){
  window._feedPairFilter={ids:[id1,id2],names:[n1,n2],mode:'partner',range:'all'};
  navigateTo('feed');
}
function _setPairOpt(k,v){
  if(window._feedPairFilter){ window._feedPairFilter[k]=v; renderFeed(); }
}
function clearFeedPairFilter(){
  window._feedPairFilter=null;
  const banner=document.getElementById('feed-partner-banner');
  if(banner) banner.style.display='none';
  renderFeed();
}
async function openPairPicker(){
  let users=window._profilesCache||[];
  if(!users.length){
    const {data}=await sb.from('profiles').select('id,name,avatar_url,status,exclude_stats,gender').eq('status','approved');
    users=data||[]; window._profilesCache=users;
  }
  const list=[...users].filter(u=>u.name&&!u.exclude_stats).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  const males=list.filter(u=>u.gender==='male');
  const females=list.filter(u=>u.gender==='female');
  const etc=list.filter(u=>u.gender!=='male'&&u.gender!=='female');
  window._ppSel=[];
  const chip=u=>`<div id="pp-u-${u.id}" onclick="_ppPick('${u.id}')" style="display:flex;align-items:center;gap:7px;padding:7px 9px;border-radius:9999px;border:1.5px solid var(--border);background:var(--bg2);cursor:pointer;transition:all .12s;min-width:0;">
      ${u.avatar_url
        ?`<img src="${u.avatar_url}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex-shrink:0;">`
        :`<span style="width:34px;height:34px;border-radius:50%;background:var(--primary);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:.85rem;flex-shrink:0;">${escHtml(u.name.slice(0,1))}</span>`}
      <span style="font-size:.85rem;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(u.name)}</span>
    </div>`;
  const group=(title,arr)=>arr.length?`
    <div style="font-size:.9rem;font-weight:800;margin:12px 0 8px;">${title} ${arr.length}명</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">${arr.map(chip).join('')}</div>`:'';
  const ov=document.createElement('div');
  ov.id='pair-picker';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:400;display:flex;align-items:flex-end;justify-content:center;';
  ov.onclick=e=>{ if(e.target===ov) ov.remove(); };
  ov.innerHTML=`<div class="sheet-in" style="background:var(--bg);border-radius:18px 18px 0 0;width:100%;max-width:520px;max-height:78vh;display:flex;flex-direction:column;padding:14px 14px calc(16px + env(safe-area-inset-bottom,0px));">
    <div style="width:44px;height:4px;border-radius:2px;background:var(--border);margin:0 auto 12px;"></div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:2px;">
      <b style="font-size:1rem;"><svg class="ic" aria-hidden="true"><use href="#i-users"/></svg>조합 선택</b>
      <span id="pp-hint" style="font-size:.72rem;color:var(--text-muted);">두 명을 골라주세요 (0/2)</span>
      <button onclick="document.getElementById('pair-picker').remove()" style="margin-left:auto;background:var(--bg2);border:1px solid var(--border);border-radius:50%;width:30px;height:30px;color:var(--text-muted);font-size:.9rem;cursor:pointer;line-height:1;">✕</button>
    </div>
    <div style="overflow-y:auto;padding-bottom:10px;">
      ${group('🙋‍♂️ 남자',males)}
      ${group('🙋‍♀️ 여자',females)}
      ${group('👤 기타',etc)}
    </div>
  </div>`;
  document.body.appendChild(ov);
  requestAnimationFrame(()=>requestAnimationFrame(()=>ov.querySelector('.sheet-in')?.classList.add('on')));
}
function _ppPick(id){
  const sel=window._ppSel||[];
  const i=sel.indexOf(id);
  if(i>=0) sel.splice(i,1); else if(sel.length<2) sel.push(id);
  window._ppSel=sel;
  document.querySelectorAll('[id^="pp-u-"]').forEach(d=>{
    const on=sel.includes(d.id.slice(5));
    d.style.borderColor=on?'var(--primary)':'var(--border)';
    d.style.background=on?'rgba(77,159,255,.14)':'var(--bg2)';
  });
  const hint=document.getElementById('pp-hint');
  if(hint) hint.textContent=`두 명을 골라주세요 (${sel.length}/2)`;
  if(sel.length===2){
    const users=window._profilesCache||[];
    const n=uid=>(users.find(u=>u.id===uid)||{}).name||'';
    window._feedPairFilter={ids:[sel[0],sel[1]],names:[n(sel[0]),n(sel[1])],mode:'partner',range:'season'};
    document.getElementById('pair-picker')?.remove();
    renderFeed();
  }
}
/* 조합 요약 배너 (전적·연승·모드/기간 토글) */
function _renderPairBanner(pf,matches){
  const b=document.getElementById('feed-partner-banner');
  if(!b) return;
  if(!pf){ b.style.display='none'; return; }
  const x=pf.ids[0];
  const ms=[...(matches||[])].filter(m=>m.status==='approved')
    .sort((a,c)=>String(a.match_date).localeCompare(String(c.match_date))||String(a.created_at||'').localeCompare(String(c.created_at||'')));
  let w=0,l=0,diff=0; const seq=[];
  ms.forEach(m=>{
    const inA=[m.a1_id,m.a2_id].includes(x);
    const win=inA?(m.score_a>m.score_b):(m.score_b>m.score_a);
    diff+=inA?(m.score_a-m.score_b):(m.score_b-m.score_a);
    win?w++:l++; seq.push(win);
  });
  let streak=0;
  for(let i=seq.length-1;i>=0;i--){ if(seq[i]) streak++; else break; }
  const tot=w+l, wr=tot?Math.round(w/tot*100):0;
  const g=streak>=10?'🚅':streak>=7?'🚄':streak>=5?'🚈':streak>=3?'🚂':'🔥';
  const seg=on=>`style="padding:3px 10px;border-radius:8px;font-size:.68rem;font-weight:800;cursor:pointer;border:1px solid ${on?'var(--primary)':'var(--border)'};background:${on?'var(--primary)':'transparent'};color:${on?'#fff':'var(--text-muted)'};font-family:inherit;"`;
  b.style.display='flex'; b.style.flexDirection='column'; b.style.alignItems='stretch';
  b.innerHTML=`
   <div style="display:flex;align-items:center;gap:8px;">
     <b style="font-size:.88rem;">${escHtml(pf.names[0])} ${pf.mode==='vs'?'⚔️':'🤝'} ${escHtml(pf.names[1])}</b>
     <span style="margin-left:auto;display:flex;gap:5px;">
       <button ${seg(pf.mode!=='vs')} onclick="_setPairOpt('mode','partner')">같은 팀</button>
       <button ${seg(pf.mode==='vs')} onclick="_setPairOpt('mode','vs')">맞대결</button>
     </span>
     <button onclick="clearFeedPairFilter()" style="background:none;border:none;color:var(--text-muted);font-size:1rem;cursor:pointer;padding:0 2px;">✕</button>
   </div>
   <div style="display:flex;align-items:center;gap:8px;margin-top:6px;font-size:.78rem;flex-wrap:wrap;">
     <span>${pf.mode==='vs'?escHtml(pf.names[0])+' 기준 ':''}<b>${tot}전 ${w}승 ${l}패</b> · 승률 <b>${wr}%</b> · 득실 ${diff>0?'+':''}${diff}${streak>=2?` · <b style="color:var(--primary);">${streak}연승 ${g}</b>`:''}</span>
     <span style="margin-left:auto;display:flex;gap:5px;">
       <button ${seg(pf.range!=='all')} onclick="_setPairOpt('range','season')">이번 시즌</button>
       <button ${seg(pf.range==='all')} onclick="_setPairOpt('range','all')">전체 기간</button>
     </span>
   </div>`;
}

/* ── 기록탭 미리 받기 (2026-11-15 속도 개선): 홈을 다 그린 뒤 쉬는 틈에 기본 목록·날짜별 개수를 받아 둔다.
   그러면 처음 기록탭을 열 때도 _renderFeedInner가 캐시를 바로 그린다 ── */
async function prefetchFeed(){
  if(window._feedCache||window._feedPrefetching) return;
  window._feedPrefetching=true;
  try{
    const cols='id,match_type,match_date,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b,status,note,admin_note,submitter_id,submitter_name,approved_at,created_at,round_no,court_no,sequence_no,group_name';
    const [lst,dates]=await Promise.all([
      sb.from('matches').select(cols).eq('status','approved').order('match_date',{ascending:false}).order('created_at',{ascending:false}).range(0,_FEED_BATCH-1),
      window._feedFullCountByDate?Promise.resolve(null):fetchAllRows(()=>sb.from('matches').select('match_date').eq('status','approved')),
    ]);
    if(!window._feedCache&&lst?.data) window._feedCache=lst.data;
    if(dates?.data&&!window._feedFullCountByDate){
      const cnt={}; dates.data.forEach(m=>{const d=m.match_date||'';cnt[d]=(cnt[d]||0)+1;});
      window._feedFullCountByDate=cnt;
    }
  }catch(e){} finally{window._feedPrefetching=false;}
}
