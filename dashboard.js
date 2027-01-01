/* ── DASHBOARD ── */
/* 홈 즉시 표시 캐시 (2026-11-15): 마지막으로 받은 홈 데이터를 기기에 저장해 두고, 앱을 켜면 그걸로 홈을 바로 다 그린 뒤
   뒤에서 최신 데이터로 다시 그린다 — 느린 LTE에서 로딩이 끝나도 빈 카드가 보이던 문제. 같은 회원·7일 이내만 사용 */
const _HOME_CACHE='ambm_home_cache_v1';
function _homeCacheLoad(){
  try{const c=JSON.parse(localStorage.getItem(_HOME_CACHE)||'null');
    if(c&&c.uid===ME?.id&&Date.now()-c.t<7*864e5&&Array.isArray(c.matches)&&Array.isArray(c.profiles)) return c;}catch(e){}
  return null;
}
function _homeCacheSave(prof){
  try{localStorage.setItem(_HOME_CACHE,JSON.stringify({t:Date.now(),uid:ME.id,me:prof||null,matches:_allMatchesCache,profiles:window._profilesCache||[],ss:window._seasonStart,cs:window._currentSeason}));}
  catch(e){try{localStorage.removeItem(_HOME_CACHE);}catch(_){}}
}
async function _homeRefreshFromServer(){
  try{
    const{data}=await sb.from('app_settings').select('key,value').in('key',['season_start','current_season']);
    const map={};(data||[]).forEach(r=>{map[r.key]=r.value;});
    if(map.season_start!==undefined) window._seasonStart=map.season_start||'';
    if(map.current_season!==undefined) window._currentSeason=parseInt(map.current_season||'1')||1;
  }catch(e){}
  window._matchCacheTime=0;window._profilesCache=null;
  if(currentPage==='dashboard') await renderDashboard();
}
async function renderDashboard(){
  let _fromCache=false;
  if(!window._homeBooted){
    window._homeBooted=true;
    const c=_homeCacheLoad();
    if(c){
      _fromCache=true;
      window._seasonStart=c.ss;window._currentSeason=c.cs;
      _allMatchesCache=c.matches;window._allMatchesCache=c.matches;window._matchCacheTime=Date.now();
      window._profilesCache=c.profiles;window._guestModeNamesCache=await _loadGuestModeNames();
      if(c.me) ME={...ME,...c.me};
    }
  }
  await ensureSeasonStart(); // 시즌 컷오프 보장 (랭킹·개인성적 집계용)
  let prof=null;
  if(!_fromCache){
    ({data:prof}=await sb.from('profiles').select(PROFILE_COLS).eq('id',ME.id).single());
    if(prof) ME={...ME,...prof}; // email은 profiles에서 못 읽으므로 기존 값(세션) 유지
  }
  // 경기 캐시: 30초 이내면 재조회 생략
  const _now=Date.now();
  if(!window._matchCacheTime||_now-window._matchCacheTime>30000||!_allMatchesCache.length){
    const{data:allMatches}=await fetchAllRows(()=>sb.from('matches').select('id,match_type,match_date,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b,status,note,admin_note,submitter_id,submitter_name,approved_at,created_at,round_no,court_no,sequence_no,group_name').eq('status','approved').order('match_date',{ascending:false}).order('created_at',{ascending:false}));
    _allMatchesCache=allMatches||[];window._allMatchesCache=_allMatchesCache;
    window._matchCacheTime=_now;
    window._profilesCache=null; // 경기 새로 불러오면 프로필도 갱신
  }
  const playerId=myPlayerId();
  const myMatches=_allMatchesCache.filter(m=>inSeason(m)&&[m.a1_id,m.a2_id,m.b1_id,m.b2_id].includes(playerId)); // 시즌 경기만
  const stats=computeStats(myMatches,playerId);

  // 전체 유저 통계로 순위 계산 (renderRankTable과 동일한 기준: 회원+비회원)
  if(!window._profilesCache||window._profilesCache.length===0){
    const{data:pCache}=await sb.from('profiles').select(PROFILE_COLS).eq('status','approved');
    window._profilesCache=pCache||[];
    window._guestModeNamesCache=await _loadGuestModeNames();
  }
  const allUsers=window._profilesCache;
  const guestModeNames=window._guestModeNamesCache||new Set();
  const excludedIds=new Set((allUsers||[]).filter(u=>u.exclude_stats).map(u=>u.id));
  const uStats={};
  // 회원 초기화
  (allUsers||[]).filter(u=>!u.exclude_stats).forEach(u=>uStats[u.id]={id:u.id,name:u.name,games:0,wins:0,diff:0,scored:0,conceded:0,closeWins:0});
  _allMatchesCache.filter(inSeason).forEach(m=>{ // 시즌 경기만
    const aWin=m.score_a>m.score_b;
    const isClose=Math.abs(m.score_a-m.score_b)<=3;
    // 회원 (id 기반)
    [{id:m.a1_id,win:aWin,s:m.score_a,c:m.score_b},{id:m.a2_id,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,win:!aWin,s:m.score_b,c:m.score_a},{id:m.b2_id,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>p.id&&!excludedIds.has(p.id)).forEach(p=>{
      if(!uStats[p.id])return;
      uStats[p.id].games++;
      if(p.win){uStats[p.id].wins++;if(isClose)uStats[p.id].closeWins++;}
      uStats[p.id].scored+=p.s;uStats[p.id].conceded+=p.c;
    });
    // 비회원 (name 기반)
    [{id:m.a1_id,name:m.a1_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.a2_id,name:m.a2_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,name:m.b1_name,win:!aWin,s:m.score_b,c:m.score_a},
     {id:m.b2_id,name:m.b2_name,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>!p.id&&p.name&&!guestModeNames.has(p.name)).forEach(p=>{
      const key='name:'+p.name;
      if(!uStats[key]) uStats[key]={id:key,name:p.name,games:0,wins:0,diff:0,scored:0,conceded:0,closeWins:0};
      uStats[key].games++;
      if(p.win){uStats[key].wins++;if(isClose)uStats[key].closeWins++;}
      uStats[key].scored+=p.s;uStats[key].conceded+=p.c;
    });
  });
  window._rankExcludedIds=(allUsers||[]).filter(u=>u.exclude_stats).map(u=>u.id);
  Object.values(uStats).forEach(u=>{
    u.diff=u.scored-u.conceded;
    u.ci=calcCI(u.wins,u.games,u.diff,u.closeWins);
  });
  const MIN_G=5;
  const rankedAll=Object.values(uStats).filter(u=>u.games>=MIN_G);
  const wrOf=u=>u.games>0?u.wins/u.games:0;
  const wrRanked=[...rankedAll].sort((a,b)=>wrOf(b)-wrOf(a)||b.wins-a.wins);
  const diffRanked=[...rankedAll].sort((a,b)=>b.diff-a.diff||wrOf(b)-wrOf(a));
  const gamesRanked=[...rankedAll].sort((a,b)=>b.games-a.games);
  const myWrRank=stats.total.games>=MIN_G?wrRanked.findIndex(u=>u.id===playerId)+1:0;
  const myDiffRank=stats.total.games>=MIN_G?diffRanked.findIndex(u=>u.id===playerId)+1:0;
  const myGamesRank=stats.total.games>=MIN_G?gamesRanked.findIndex(u=>u.id===playerId)+1:0;
  const total=rankedAll.length;
  const ciRanked=[...rankedAll].sort((a,b)=>b.ci-a.ci||wrOf(b)-wrOf(a)||(b.diff-a.diff)||(b.games-a.games)||String(a.name||'').localeCompare(String(b.name||''),'ko'));
  const myCIRank=stats.total.games>=MIN_G?ciRanked.findIndex(u=>u.id===playerId)+1:0;

  const ci=calcCI(stats.total.wins,stats.total.games,stats.total.diff||0,uStats[playerId]?.closeWins||0);
  const grade=ciToLabel(ci);

  // 맞춤형 인사말: 시간대 + 연승/연패 + 경기수 상황 반영
  const _h=new Date().getHours();
  const _timeGreet=_h>=5&&_h<9?'좋은 아침이에요':_h>=9&&_h<12?'오전부터 스매시':_h>=12&&_h<14?'점심 후 한 판':_h>=14&&_h<18?'오후에도 풀스윙':_h>=18&&_h<22?'저녁 경기 파이팅':'새벽민턴, 달려봐요';
  const _sortedM=[...myMatches].sort((a,b)=>new Date(b.match_date)-new Date(a.match_date));
  let _curStreak=0,_curType='';
  if(_sortedM.length>0){
    const _first=[_sortedM[0].a1_id,_sortedM[0].a2_id].includes(playerId)?_sortedM[0].score_a>_sortedM[0].score_b:_sortedM[0].score_b>_sortedM[0].score_a;
    _curType=_first?'승':'패';
    for(const _m of _sortedM){
      const _onA=[_m.a1_id,_m.a2_id].includes(playerId);
      const _w=_onA?_m.score_a>_m.score_b:_m.score_b>_m.score_a;
      if((_w&&_curType==='승')||(!_w&&_curType==='패')) _curStreak++;
      else break;
    }
  }
  const _totalG=stats.total.games||0;
  let _greeting='';
  if(_curStreak>=3&&_curType==='승') _greeting=`${_curStreak}연승 중! 지금 이 기세 🔥`;
  else if(_curStreak>=3&&_curType==='패') _greeting=`슬럼프는 곧 끝나요, 다시 스매시 💪`;
  else if(_curStreak===2&&_curType==='승') _greeting=`2연승! 다음 경기도 기대돼요 ⚡`;
  else if(_totalG===0) _greeting=`첫 경기를 기록해볼까요? 🏸`;
  else if(_totalG<5) _greeting=`경기 ${_totalG}개째, 계속 쌓아가요!`;
  else _greeting=_timeGreet+' 🏸';
  const _helloEl=document.getElementById('dash-hello');
  if(_helloEl) _helloEl.innerHTML=
    `<span style="font-family:'Black Han Sans',sans-serif;font-weight:700;color:var(--text);">${ME.name}님,</span>`+
    `<span style="font-family:'Noto Sans KR',sans-serif;font-weight:400;font-size:.78rem;color:var(--text);opacity:.75;"> ${_greeting}</span>`;
  // 최근 10경기 스트릭
  const recentMatches=[...myMatches].sort((a,b)=>{
    const dd=new Date(b.match_date)-new Date(a.match_date);
    return dd!==0?dd:new Date(b.created_at||0)-new Date(a.created_at||0);
  }).slice(0,10);
  const streakDots=recentMatches.map(m=>{
    const onA=[m.a1_id,m.a2_id].includes(myPlayerId());
    const won=(m.score_a>m.score_b)===onA;
    return won?'<span style="color:var(--primary);font-size:1rem;" title="승">●</span>':'<span style="color:var(--danger);font-size:1rem;" title="패">●</span>';
  }).join('');
  const streakHTML=recentMatches.length>0
    ?'<div style="border-top:1px solid var(--border);padding:10px 0 4px;"><div style="font-size:.72rem;color:var(--text-muted);margin-bottom:5px;text-align:center;">최근 '+recentMatches.length+'경기</div><div style="display:flex;gap:4px;justify-content:center;align-items:center;flex-wrap:wrap;">'+streakDots+'</div></div>'
    :'';
  const wr=stats.total.games>0?Math.round(stats.total.wins/stats.total.games*100):0;
  const diff=stats.total.diff||0;
  const rankBadge=(r,tot)=>{
    if(!r) return '<span style="font-size:.65rem;color:var(--text-dim);display:block;margin-top:1px;">5경기 미만</span>';
    const medal=r===1?'🥇':r===2?'🥈':r===3?'🥉':'';
    return `<span style="font-size:.65rem;color:var(--text-muted);display:block;margin-top:1px;">${medal}전체 ${r}위/${tot}명</span>`;
  };


  // 주력 종목 계산
  const mainTypeLabel='복식';

  // 베스트 파트너 계산 (회원 + 비회원 모두 포함)
  const _partnerMap={};
  myMatches.forEach(m=>{
    const onA=[m.a1_id,m.a2_id].includes(playerId);
    const won=(m.score_a>m.score_b)===onA;
    let pkey=null,pname=null;
    if(onA){
      if(m.a1_id===playerId){
        pkey=m.a2_id||('name:'+m.a2_name); pname=m.a2_name;
      } else {
        pkey=m.a1_id||('name:'+m.a1_name); pname=m.a1_name;
      }
    } else {
      if(m.b1_id===playerId){
        pkey=m.b2_id||('name:'+m.b2_name); pname=m.b2_name;
      } else {
        pkey=m.b1_id||('name:'+m.b1_name); pname=m.b1_name;
      }
    }
    if(!pkey||!pname) return;
    if(!_partnerMap[pkey]) _partnerMap[pkey]={id:pkey,name:pname,games:0,wins:0};
    _partnerMap[pkey].games++;if(won)_partnerMap[pkey].wins++;
  });
  const _partnerList=_partnerSort(Object.values(_partnerMap).filter(p=>p.games>0));
  const bestPartner=_partnerList[0]||null;   // 승−패 점수 1위(2026-11-16 사용자: 3경기·+1점 조건 없앰)

  // CI 등급/게이지
  const ciVal=Math.round(ci);
  const ciMin=900, ciMax=1200;
  const ciPct=Math.min(100,Math.max(0,Math.round((ciVal-ciMin)/(ciMax-ciMin)*100)));
  // 등급 표시 제거

  // 연속 결과 계산
  const streak5=[...recentMatches].slice(0,5).reverse(); // 최근 5경기
  const diffColor=diff>0?'var(--primary)':diff<0?'var(--danger)':'var(--text-muted)';
  const diffStr=(diff>0?'+':'')+diff;
  const streak5HTML=streak5.map(m=>{
    const onA=[m.a1_id,m.a2_id].includes(playerId);
    const won=(m.score_a>m.score_b)===onA;
    const wonStyle=won?'background:rgba(0,200,150,.2);color:#00C896;border:1.5px solid rgba(0,200,150,.5);':'background:rgba(255,82,82,.15);color:#FF5252;border:1.5px solid rgba(255,82,82,.4);';
    const wonLabel=won?'W':'L';
    return '<span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;font-size:.65rem;font-weight:900;'+wonStyle+'">'+wonLabel+'</span>';
  }).join('');

  // 랭공 반영까지 진행도
  const toRank=Math.max(0,5-stats.total.games);
  const rankProgress=Math.min(100,Math.round(stats.total.games/5*100));

  // 승률 원형 게이지 SVG
  const r=28, circ=2*Math.PI*r;
  const wrFill=Math.round((wr/100)*circ*10)/10;
  const wrCircle='<svg width="72" height="72" viewBox="0 0 72 72"><circle cx="36" cy="36" r="'+r+'" fill="none" stroke="var(--bg3)" stroke-width="7"/><circle cx="36" cy="36" r="'+r+'" fill="none" stroke="#5BA4F5" stroke-width="7" stroke-dasharray="'+wrFill+' '+circ+'" stroke-linecap="round" transform="rotate(-90 36 36)"/></svg>';

  document.getElementById('my-overview-card').innerHTML=
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">'+
      '<div style="font-size:1rem;font-weight:700;color:var(--text);"><svg class="ic" aria-hidden="true"><use href="#i-chart"/></svg>나의 현황</div>'+
    '</div>'+
    // CI 게이지 섹션
    '<div style="background:var(--bg3);border-radius:12px;padding:14px 16px;margin-bottom:12px;">'+
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">'+
        '<div>'+
          '<div style="font-size:.92rem;color:var(--text);font-weight:600;">종합점수</div>'+
          (myCIRank?'<div style="font-size:.86rem;color:var(--primary);font-weight:700;">전체 '+myCIRank+'위 / '+total+'명</div>':'<div style="font-size:.82rem;color:var(--text-muted);">5경기 미만</div>')+
        '</div>'+
        '<div style="display:flex;align-items:baseline;gap:6px;">'+
          '<span style="font-family:Black Han Sans,sans-serif;font-size:2.4rem;color:var(--primary);">'+ciVal+'</span>'+
        '</div>'+
      '</div>'+
      '<div style="height:8px;background:linear-gradient(to right,#4fc3f7,#00C896,#FFD700);border-radius:4px;position:relative;margin-bottom:4px;">'+
        '<div style="position:absolute;top:50%;left:'+ciPct+'%;transform:translate(-50%,-50%);width:14px;height:14px;background:white;border-radius:50%;border:2px solid var(--primary);box-shadow:0 1px 4px rgba(0,0,0,.4);"></div>'+
      '</div>'+
    '</div>'+
    // 3칸 레이아웃: 승률 | 베스트파트너 | [득실차 / 최근전적]
    '<div class="ov-tiles" style="display:grid;grid-template-columns:1fr 1fr 1fr;margin-bottom:12px;">'+
      // 1열: 승률
      '<div class="stat-card" style="padding:12px 6px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;">'+
        '<div style="font-size:.8rem;font-weight:600;color:var(--text);margin-bottom:4px;">승률</div>'+
        '<div style="position:relative;display:inline-flex;align-items:center;justify-content:center;">'+
          wrCircle+
          '<div style="position:absolute;text-align:center;">'+
            '<div style="font-family:Black Han Sans,sans-serif;font-size:1.05rem;color:#5BA4F5;">'+wr+'%</div>'+
          '</div>'+
        '</div>'+
        '<div style="font-size:.76rem;color:var(--text-muted);font-weight:600;margin-top:4px;">'+stats.total.wins+'승 '+stats.total.losses+'패</div>'+
      '</div>'+
      // 2열: 베스트 파트너
      '<div class="stat-card" style="padding:10px 6px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;">'+
        '<div style="font-size:.8rem;font-weight:600;color:var(--text);margin-bottom:6px;">베스트 파트너</div>'+
        (bestPartner?
          '<div style="padding-bottom:7px;border-bottom:1px solid var(--border);width:100%;text-align:center;margin-bottom:7px;">'+
            '<div style="font-size:.95rem;font-weight:700;color:var(--primary);cursor:pointer;" onclick="'+
              (bestPartner.id&&!bestPartner.id.startsWith('name:')?
                `showPlayerCard('${bestPartner.id}','${bestPartner.name.replace(/'/g,"\\'")}')`:
                `goToFeedByName('${bestPartner.name.replace(/'/g,"\\'")}')`)+'">'+
              bestPartner.name+
            '</div>'+
          '</div>'+
          '<div style="font-size:.76rem;color:var(--text-muted);font-weight:500;line-height:1.9;">'+
            bestPartner.wins+'승 '+(bestPartner.games-bestPartner.wins)+'패<br>'+
            Math.round(bestPartner.wins/bestPartner.games*100)+'%'+
          '</div>'
        :'<div style="font-size:.78rem;color:var(--text-muted);padding:4px 0;">기록 없음</div>')+
      '</div>'+
      // 3열: 득실차(위) + 최근전적(아래)
      '<div class="ov-col3" style="display:flex;flex-direction:column;">'+
        '<div class="stat-card" style="padding:10px 6px;text-align:center;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;">'+
          '<div style="font-size:.78rem;font-weight:600;color:var(--text);margin-bottom:6px;">득실차</div>'+
          '<div style="display:flex;flex-direction:column;gap:0;width:100%;">'+
            '<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 6px 5px;">'+
              '<span style="font-size:.7rem;font-weight:600;color:var(--text-muted);">평균</span>'+
              '<span style="font-size:1.1rem;font-weight:700;color:'+diffColor+';">'+(stats.total.games>0?(diff/stats.total.games>=0?'+':'')+(diff/stats.total.games).toFixed(1):'0.0')+'</span>'+
            '</div>'+
            '<div style="border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;padding:5px 6px 0;">'+
              '<span style="font-size:.7rem;font-weight:600;color:var(--text-muted);">누적</span>'+
              '<span style="font-size:1.1rem;font-weight:700;color:'+diffColor+';">'+diffStr+'</span>'+
            '</div>'+
          '</div>'+
        '</div>'+
        '<div class="stat-card" style="padding:8px 6px;text-align:center;flex:1;cursor:pointer;" onclick="goToFeedByName(\''+ME.name+'\')">'+
          '<div style="font-size:.78rem;font-weight:600;color:var(--text);margin-bottom:4px;">최근 전적</div>'+
          '<div style="display:flex;gap:2px;justify-content:center;flex-wrap:nowrap;">'+streak5HTML+'</div>'+
        '</div>'+
      '</div>'+
    '</div>'+
    // 5경기 미만일 때만 랭킹 공식 반영까지 진행바 표시
    (stats.total.games<5?
      '<div style="background:var(--bg3);border-radius:12px;padding:14px 16px;margin-bottom:12px;">'+
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">'+
          '<span style="font-size:.88rem;color:var(--text);font-weight:700;">🏅 랭킹 공식 반영까지</span>'+
          '<span style="font-size:.88rem;color:var(--primary);font-weight:700;">앞으로 '+toRank+'경기 더!</span>'+
        '</div>'+
        '<div style="height:10px;background:var(--bg2);border-radius:6px;overflow:hidden;">'+
          '<div style="height:100%;width:'+rankProgress+'%;background:linear-gradient(to right,var(--primary),#00E5A0);border-radius:6px;transition:width .6s;"></div>'+
        '</div>'+
        '<div style="display:flex;justify-content:space-between;font-size:.76rem;color:var(--text-muted);margin-top:6px;font-weight:500;"><span>0경기</span><span style="color:var(--primary);">'+stats.total.games+'/ 5경기</span></div>'+
      '</div>'
    :'')+

    // 더보기
    '<div style="border-top:1px solid var(--border);padding-top:10px;">'+
      '<div id="my-type-stats" style="display:none;margin-bottom:12px;"></div>'+
      '<div style="display:flex;justify-content:center;align-items:center;cursor:pointer;" onclick="toggleTypeStats()">'+
        '<span id="type-stats-toggle-icon" style="font-size:.82rem;color:var(--text-muted);border:1px solid var(--border);border-radius:20px;padding:4px 18px;">더보기</span>'+
      '</div>'+
    '</div>';
  renderMyTypeStats(stats, _allMatchesCache);
  _updateWrTabLabel();
  renderWrTrend(myMatches);
  await renderRankTable(_allMatchesCache);
  // profilesCache 보장 후 MVP 렌더
  if(!window._profilesCache||!window._profilesCache.length){
    const{data:pCache}=await sb.from('profiles').select(PROFILE_COLS).eq('status','approved');
    window._profilesCache=pCache||[];
  }
  renderMvpPodium(_allMatchesCache, window._profilesCache||[]);
  renderPartner(_allMatchesCache);
  renderBump();
  renderStreakTrain();
  renderSeasonOnboard(stats.total.games||0);
  // 캐시로 그렸으면 화면이 뜬 뒤 최신으로 다시 그리고, 서버 데이터로 그렸으면 다음 실행용으로 저장
  if(_fromCache) setTimeout(()=>{_homeRefreshFromServer();},400);
  else if(prof) _homeCacheSave(prof);
}

async function openMcpConnect(){
  if(ME.id!=='0b8e3098-b0be-43ee-9729-07702141b005'||ME.name!=='강창원'){
    toast('사용할 수 없는 연결입니다','error');return;
  }
  openModal('modal-mcp-connect');
}

async function copyMcpConnectionLink(){
  const field=document.getElementById('mcp-connect-url');
  if(!field?.value)return;
  try{
    await navigator.clipboard.writeText(field.value);
  }catch{
    field.focus();field.select();document.execCommand('copy');
  }
  toast('OAuth MCP 등록 주소를 복사했습니다','success');
}

function computeStats(matches,userId){
  const cats=['doubles','total'];
  const s={};cats.forEach(c=>s[c]={games:0,wins:0,losses:0,scored:0,conceded:0});
  matches.forEach(m=>{
    const onA=[m.a1_id,m.a2_id].includes(userId);
    const aWin=m.score_a>m.score_b;
    const won=onA?aWin:!aWin;
    const myScore=onA?m.score_a:m.score_b;
    const opScore=onA?m.score_b:m.score_a;
    const cat=m.match_type;
    if(s[cat]){s[cat].games++;if(won)s[cat].wins++;else s[cat].losses++;s[cat].scored+=myScore;s[cat].conceded+=opScore;}
    s.total.games++;if(won)s.total.wins++;else s.total.losses++;
    s.total.scored+=myScore;s.total.conceded+=opScore;
  });
  ['doubles','total'].forEach(c=>{s[c].diff=s[c].scored-s[c].conceded;});
  return s;
}

function toggleTypeStats(){
  const el=document.getElementById('my-type-stats');
  const icon=document.getElementById('type-stats-toggle-icon');
  if(!el) return;
  const open=el.style.display==='none';
  el.style.display=open?'block':'none';
  icon.textContent=open?'닫기':'더보기';
}

/* ─ 종목별 세부 통계 테이블 ─ */
function renderMyTypeStats(stats, allM){
  const d=stats.total||{games:0,wins:0,losses:0,diff:0,scored:0,conceded:0};
  const games=d.games||0;
  const wins=d.wins||0;
  const diff=d.diff||0;

  const wr=games>0?wins/games:0;
  const confidence=games>0?games/(games+15):0;
  const adjustedWR=wr*confidence;
  const avgDiff=games>0?diff/games:0;
  // 접전 승리 집계 (점수차 3점 이내 승리)
  const _myM=(allM||[]).filter(m=>inSeason(m)&&[m.a1_id,m.a2_id,m.b1_id,m.b2_id].includes(ME?.id)); // 시즌 경기만
  let closeWins=0;
  _myM.forEach(m=>{const onA=[m.a1_id,m.a2_id].includes(ME?.id);const won=onA?(m.score_a>m.score_b):(m.score_b>m.score_a);if(won&&Math.abs(m.score_a-m.score_b)<=3)closeWins++;});
  const closeBonus=closeWins;
  // calcCI와 동일하게 각 항목 Math.round 후 합산
  const wrScore=Math.round(adjustedWR*200);
  const diffScore=Math.round(avgDiff*5);
  const _gamesCap=gamesCapForSeason(window._currentSeason);
  const gamesBonus=Math.min(games,_gamesCap)*1;
  const ci=calcCI(wins,games,diff,closeWins);

  const wrPct=Math.round(wr*100);
  const adjustedPct=Math.round(adjustedWR*100);

  const BADGE_COLORS=['#4B9EF5','#4CAF50','#F5A623','#9C6FE4','#E0634A'];
  const row=(num,label,value,sub,valueColor='var(--text)')=>`
    <div style="display:flex;align-items:flex-start;gap:11px;padding:11px 0;border-bottom:1px solid var(--border);">
      <div style="width:28px;height:28px;border-radius:50%;background:${BADGE_COLORS[num-1]};display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px;">
        <span style="font-size:.78rem;font-weight:900;color:#fff;">${num}</span>
      </div>
      <div style="flex:1;min-width:0;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span style="font-size:.84rem;font-weight:600;color:var(--text);">${label}</span>
          <span style="font-size:.96rem;font-weight:700;color:${valueColor};flex-shrink:0;">${value}</span>
        </div>
        ${sub?`<div style="font-size:.72rem;color:var(--text-muted);margin-top:3px;line-height:1.6;">${sub}</div>`:''}
      </div>
    </div>`;

  const signColor=(v)=>v>0?'#5BA4F5':v<0?'var(--danger)':'var(--text-muted)';
  const diffScoreStr=`${diffScore>=0?'+':''}${Math.round(diffScore)}점`;

  document.getElementById('my-type-stats').innerHTML=`
    <div style="padding:4px 0;margin-bottom:4px;">

      <!-- 종합점수 — 상단 -->
      <div style="text-align:center;padding:14px 14px 12px;background:var(--surface2);border:1px solid var(--border);border-radius:12px;margin-bottom:14px;">
        <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:4px;letter-spacing:.3px;">종합 점수</div>
        <div style="font-family:'Black Han Sans',sans-serif;font-size:2.4rem;color:#5BA4F5;line-height:1.1;">${ci}</div>
        <div style="font-size:.7rem;color:var(--text-muted);margin-top:6px;">
          <span style="color:var(--text);">1000</span>
          <span style="color:#4CAF50;"> +${Math.round(wrScore)}</span>
          <span style="color:#F5A623;"> ${Math.round(diffScore)>=0?'+':''}${Math.round(diffScore)}</span>
          <span style="color:#9C6FE4;"> +${gamesBonus}</span>
          <span style="color:#E0634A;"> +${closeBonus}</span>
          = <strong style="color:#5BA4F5;">${ci}</strong>
        </div>
      </div>

      <div style="font-size:.76rem;font-weight:700;color:var(--text-muted);letter-spacing:.5px;margin-bottom:2px;">점수 구성</div>

      ${row(1,'기본점수','1,000점','모든 선수의 시작값')}

      ${row(2,'보정 승률',`+${Math.round(wrScore)}점`,
        `승률 = ${wins}승 ÷ ${games}경기 = ${wrPct}%<br>신뢰도(경기수 보정) = (${games}÷(${games}+15)) = ${Math.round(confidence*100)}%<br>보정승률점수 = ${wrPct}% × ${Math.round(confidence*100)}% × 200 = +${Math.round(wrScore)}점`,
        '#4CAF50'
      )}

      ${row(3,'평균 득실',diffScoreStr,
        `누적 득실 ${diff>0?'+':''}${diff} ÷ ${games}경기 = 평균 ${avgDiff>=0?'+':''}${avgDiff.toFixed(1)}<br>평균 득실 × 5 = ${diffScoreStr}`,
        '#F5A623'
      )}

      ${row(4,'참가 경기',`+${gamesBonus}점`,
        `${games}경기 × 1점 (최대 ${_gamesCap}점)`,
        '#9C6FE4'
      )}

      ${row(5,'접전 클러치',`+${closeBonus}점`,
        `${closeWins}회 접전 승리 × 1점 (점수차 3점 이내)`,
        '#E0634A'
      )}

    </div>

    ${games<5?`<div style="font-size:.76rem;color:var(--text-muted);text-align:center;padding:8px 0;">⚠️ 5경기 이상부터 랭킹에 반영 (현재 ${games}/5경기)</div>`:''}
  `;
}


/* ─ 승률 추이 선그래프 ─ */
let _trendTab='ci';
let _wrMatchesCache=[];

function _updateWrTabLabel(){
  // 레거시 호환 (더 이상 사용 안 함)
}
function switchTrendTab(tab){
  _trendTab=tab;
  ['winrate','diff','ci'].forEach(t=>{
    const el=document.getElementById('trend-tab-'+t);
    if(el) el.classList.toggle('active',t===tab);
  });
  renderWrTrend(_wrMatchesCache);
}

function renderWrTrend(myMatches){
  _wrMatchesCache=myMatches||[];
  const canvas=document.getElementById('wr-trend-canvas');
  const emptyEl=document.getElementById('wr-trend-empty');
  if(!canvas) return;

  // 날짜순 정렬
  const filtered=[...myMatches].sort((a,b)=>{
    const dd=new Date(a.match_date)-new Date(b.match_date);
    return dd!==0?dd:new Date(a.created_at||0)-new Date(b.created_at||0);
  });

  // 날짜별 그룹핑
  const dateMap=new Map();
  filtered.forEach(m=>{
    const dateKey=(m.match_date||'').slice(0,10);
    if(!dateKey) return;
    const onA=[m.a1_id,m.a2_id].includes(myPlayerId());
    const aWin=m.score_a>m.score_b;
    const won=onA?aWin:!aWin;
    const myScore=onA?m.score_a:m.score_b;
    const opScore=onA?m.score_b:m.score_a;
    if(!dateMap.has(dateKey)) dateMap.set(dateKey,{wins:0,total:0,scored:0,conceded:0});
    const d=dateMap.get(dateKey);
    d.total++; if(won) d.wins++;
    d.scored+=myScore; d.conceded+=opScore;
  });

  const sortedDates=[...dateMap.keys()].sort();
  if(sortedDates.length<1){
    canvas.style.display='none';
    if(emptyEl) emptyEl.style.display='block';
    return;
  }
  canvas.style.display='block';
  if(emptyEl) emptyEl.style.display='none';

  // 누적 포인트 계산
  const points=[];
  let cumWins=0,cumTotal=0,cumScored=0,cumConceded=0;
  sortedDates.forEach(dateKey=>{
    const {wins,total,scored,conceded}=dateMap.get(dateKey);
    cumWins+=wins; cumTotal+=total; cumScored+=scored; cumConceded+=conceded;
    const cumDiff=cumScored-cumConceded;
    const cumCI=calcCI(cumWins,cumTotal,cumDiff);
    const d=new Date(dateKey+'T00:00:00');
    const label=`${d.getMonth()+1}/${d.getDate()}`;
    points.push({
      wr:Math.round(cumWins/cumTotal*100),
      diff:cumDiff,
      ci:Math.round(cumCI),
      label,
      dayWins:wins, dayTotal:total
    });
  });

  // 탭별 값 추출
  const tab=_trendTab;
  const vals=points.map(p=>tab==='winrate'?p.wr:tab==='diff'?p.diff:p.ci);
  let minV=Math.min(...vals), maxV=Math.max(...vals);
  // 승률은 0~100 범위 고정
  if(tab==='winrate'){ minV=Math.min(minV,0); maxV=100; }
  const range=maxV-minV||1;

  // 캔버스 설정
  const dpr=window.devicePixelRatio||1;
  const W=canvas.parentElement.offsetWidth||320;
  const H=180;
  canvas.width=W*dpr; canvas.height=H*dpr; canvas.style.height=H+'px';
  const ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);

  const isLight=document.body.classList.contains('light-mode');
  const PAD={t:16,r:16,b:36,l:48};
  const cw=W-PAD.l-PAD.r, ch=H-PAD.t-PAD.b;

  ctx.clearRect(0,0,W,H);

  const gridColor=isLight?'rgba(0,0,0,0.08)':'rgba(255,255,255,0.07)';
  const textColor=isLight?'#57534E':'#A0AEBB';
  const lineColor=tab==='winrate'?'#00C896':tab==='diff'?'#4285F4':'#F9A825';
  const fillColor=tab==='winrate'?'rgba(0,200,150,0.10)':tab==='diff'?'rgba(66,133,244,0.10)':'rgba(249,168,37,0.10)';
  const dotWin=isLight?'#009970':'#00C896';
  const dotLoss=isLight?'#B01060':'#FF5252';

  // Y 그리드 5단계
  const gridCount=4;
  ctx.font=`10px 'Noto Sans KR',sans-serif`;
  ctx.textAlign='right'; ctx.textBaseline='middle';
  for(let i=0;i<=gridCount;i++){
    const v=minV+Math.round((range/gridCount)*i);
    const y=PAD.t+ch-((v-minV)/range)*ch;
    ctx.strokeStyle=gridColor; ctx.lineWidth=0.8; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(PAD.l,y); ctx.lineTo(PAD.l+cw,y); ctx.stroke();
    const label=tab==='winrate'?v+'%':tab==='diff'?(v>0?'+'+v:v)+'':v+'';
    ctx.fillStyle=textColor;
    ctx.fillText(label,PAD.l-6,y);
  }
  // 0선 (diff/ci일 때)
  if(tab!=='winrate'&&minV<0&&maxV>0){
    const y0=PAD.t+ch-((0-minV)/range)*ch;
    ctx.strokeStyle=isLight?'rgba(0,0,0,0.2)':'rgba(255,255,255,0.2)';
    ctx.lineWidth=1; ctx.setLineDash([4,3]);
    ctx.beginPath(); ctx.moveTo(PAD.l,y0); ctx.lineTo(PAD.l+cw,y0); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.setLineDash([]);

  // X 라벨
  ctx.textAlign='center'; ctx.textBaseline='top';
  const step=Math.ceil(points.length/8);
  points.forEach((p,i)=>{
    if(i%step===0||i===points.length-1){
      const x=PAD.l+(i/(points.length-1||1))*cw;
      ctx.fillStyle=textColor;
      ctx.fillText(p.label,x,H-PAD.b+6);
    }
  });

  const xOf=i=>PAD.l+(i/(points.length-1||1))*cw;
  const yOf=v=>PAD.t+ch-((v-minV)/range)*ch;

  // 면적
  ctx.beginPath();
  points.forEach((p,i)=>{ const v=vals[i]; i===0?ctx.moveTo(xOf(i),yOf(v)):ctx.lineTo(xOf(i),yOf(v)); });
  ctx.lineTo(xOf(points.length-1),PAD.t+ch);
  ctx.lineTo(xOf(0),PAD.t+ch);
  ctx.closePath();
  ctx.fillStyle=fillColor; ctx.fill();

  // 선
  ctx.beginPath(); ctx.strokeStyle=lineColor; ctx.lineWidth=2.2; ctx.lineJoin='round';
  points.forEach((p,i)=>{ const v=vals[i]; i===0?ctx.moveTo(xOf(i),yOf(v)):ctx.lineTo(xOf(i),yOf(v)); });
  ctx.stroke();

  // 점
  const showAllDots=points.length<=30;
  points.forEach((p,i)=>{
    if(!showAllDots&&i!==points.length-1) return;
    // 원래 모양(꽉 찬 점)으로 되돌림, 색은 선 색 하나로 통일 (2026-11-15 사용자 요청)
    const v=vals[i];
    ctx.beginPath();
    ctx.arc(xOf(i),yOf(v),showAllDots?3:5,0,Math.PI*2);
    ctx.fillStyle=lineColor;
    ctx.fill();
  });
}

/* ════════════════════════════════════════════════
   MVP 시상대 렌더 (파란 계열 - 새벽민턴)
   ════════════════════════════════════════════════ */
function renderMvpPodium(allMatches, users) {
  var wrap = document.getElementById('mvp-podium-wrap');
  if (!wrap) return;

  // 5경기 이상 + exclude_stats 제외 유저 통계 (회원 + 비회원 모두 포함)
  var excludeIds = new Set((users||[]).filter(u=>u.exclude_stats).map(u=>u.id));
  var userMap = {};
  (users||[]).forEach(u=>{ if(u.id&&u.name) userMap[u.id]=u; });
  var guestModeNames = window._guestModeNamesCache||new Set();

  var uStats = {};
  (allMatches||[]).filter(m=>m.status==='approved'&&inSeason(m)).forEach(m=>{ // 시즌 경기만
    var aWin=m.score_a>m.score_b;
    var isClose=Math.abs(m.score_a-m.score_b)<=3;
    // 회원 (id 기반)
    [{id:m.a1_id,win:aWin,s:m.score_a,c:m.score_b},{id:m.a2_id,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,win:!aWin,s:m.score_b,c:m.score_a},{id:m.b2_id,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>p.id && !excludeIds.has(p.id))
    .forEach(p=>{
      if(!uStats[p.id]){
        var u=userMap[p.id];
        var nm=u?u.name:_matchNameOf(m,p.id);
        uStats[p.id]={id:p.id,name:nm,games:0,wins:0,diff:0,scored:0,conceded:0,closeWins:0};
      }
      uStats[p.id].games++;
      if(p.win){uStats[p.id].wins++;if(isClose)uStats[p.id].closeWins++;}
      uStats[p.id].scored+=p.s; uStats[p.id].conceded+=p.c;
    });
    // 비회원 (id null, name 기반)
    [{id:m.a1_id,name:m.a1_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.a2_id,name:m.a2_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,name:m.b1_name,win:!aWin,s:m.score_b,c:m.score_a},
     {id:m.b2_id,name:m.b2_name,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>!p.id && p.name && !guestModeNames.has(p.name))
    .forEach(p=>{
      var key='name:'+p.name;
      if(!uStats[key]) uStats[key]={id:key,name:p.name,games:0,wins:0,diff:0,scored:0,conceded:0,closeWins:0};
      uStats[key].games++;
      if(p.win){uStats[key].wins++;if(isClose)uStats[key].closeWins++;}
      uStats[key].scored+=p.s; uStats[key].conceded+=p.c;
    });
  });
  Object.values(uStats).forEach(u=>{
    u.diff=u.scored-u.conceded;
    u.ci=calcCI(u.wins,u.games,u.diff,u.closeWins);
  });

  var qualified=Object.values(uStats).filter(u=>u.games>=5);
  var wr=u=>u.games>0?u.wins/u.games:0;
  qualified.sort((a,b)=>b.ci-a.ci||wr(b)-wr(a)||b.diff-a.diff||b.games-a.games||String(a.name||'').localeCompare(String(b.name||''),'ko'));
  var top3=qualified.slice(0,3);

  if(!top3.length){
    wrap.innerHTML='<div style="text-align:center;padding:28px 0;color:var(--text-muted);font-size:.84rem;"><div style="font-size:2rem;margin-bottom:8px;">🏸</div>5경기 이상 완료된 선수가 없습니다</div>';
    return;
  }

  var order=[top3[1],top3[0],top3[2]];
  var podH=[68,94,54];
  var avSize=[64,80,58];
  var isLight=document.body.classList.contains('light-mode');
  var META=[
    {rank:'2',color:isLight?'#5B7A9A':'#A8B8C8',glow:'rgba(168,184,200,.2)', textSize:'.75rem',numSize:'1.2rem'},
    {rank:'1',color:isLight?'#1565C0':'#42A5F5',glow:'rgba(66,165,245,.3)', textSize:'.82rem',numSize:'1.5rem'},
    {rank:'3',color:isLight?'#8B4E1A':'#C87941',glow:'rgba(200,121,65,.18)',textSize:'.7rem', numSize:'1.1rem'}
  ];

  function mkCrown(color){
    return '<svg width="22" height="16" viewBox="0 0 22 16" fill="none" style="display:block;">'
      +'<path d="M1 14 L4 4 L8 9 L11 2 L14 9 L18 4 L21 14 Z" fill="'+color+'" opacity=".9"/>'
      +'<rect x="1" y="13" width="20" height="2.5" rx="1.2" fill="'+color+'"/>'
      +'<circle cx="11" cy="2" r="1.6" fill="'+color+'"/>'
      +'<circle cx="4.5" cy="4.5" r="1.2" fill="'+color+'" opacity=".7"/>'
      +'<circle cx="17.5" cy="4.5" r="1.2" fill="'+color+'" opacity=".7"/>'
      +'</svg>';
  }

  var cols=order.map(function(u,i){
    var m=META[i];
    var isFirst=(i===1);
    if(!u) return '<div style="flex:1"></div>';
    var uf=(users||[]).find(function(x){return x.id===u.id;});
    var av=avSize[i];
    var rpDisp=Math.round(u.ci);
    var wrPct=u.games?Math.round(u.wins/u.games*100):0;
    var ini=(u.name||'?')[0];
    var imgSrc=uf&&uf.avatar_url?uf.avatar_url:'';
    var avatarInner=imgSrc
      ?'<img src="'+imgSrc+'" style="width:100%;height:100%;object-fit:cover;">'
      :'<span style="font-size:'+(isFirst?'1.7rem':'1.3rem')+';font-weight:900;color:'+m.color+';">'+ini+'</span>';
    var rankLabels=['2nd','1st','3rd'];
    var badgeDot='<div style="position:absolute;bottom:-2px;right:-2px;width:18px;height:18px;border-radius:50%;background:'+m.color+';border:2px solid var(--bg2);display:flex;align-items:center;justify-content:center;z-index:2;"><span style="font-size:.48rem;font-weight:900;color:#fff;letter-spacing:-.3px;">'+rankLabels[i]+'</span></div>';
    var pid=u.id;
    return '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;">'
      +'<div style="height:26px;display:flex;align-items:center;justify-content:center;">'+(isFirst?mkCrown(m.color):'')+'</div>'
      +'<div style="position:relative;margin-bottom:7px;">'
      +'<div style="position:absolute;inset:-3px;border-radius:50%;background:'+m.color+';opacity:.12;filter:blur(4px);"></div>'
      +'<div style="width:'+av+'px;height:'+av+'px;border-radius:50%;border:2px solid '+m.color+';box-shadow:0 0 '+(isFirst?'20':'11')+'px '+m.glow+';background:radial-gradient(circle at 35% 35%,'+m.color+'33,var(--bg2));display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative;z-index:1;">'
      +avatarInner+'</div>'+badgeDot+'</div>'
      +'<div style="font-weight:800;font-size:'+m.textSize+';color:var(--text);width:100%;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 3px;margin-bottom:2px;letter-spacing:-.2px;">'+u.name+'</div>'
      +'<div style="font-family:\'Black Han Sans\',sans-serif;font-size:'+(isFirst?'.9rem':'.76rem')+';color:'+m.color+';margin-bottom:7px;letter-spacing:.3px;">'+rpDisp+'</div>'
      +'<div style="width:100%;height:'+podH[i]+'px;position:relative;overflow:hidden;background:linear-gradient(170deg,'+m.color+'28 0%,'+m.color+'14 70%,transparent 100%);border:1px solid '+m.color+'55;border-bottom:none;border-radius:10px 10px 0 0;">'
      +'<div style="position:relative;z-index:1;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;">'
      +'<span style="font-family:\'Black Han Sans\',sans-serif;font-size:'+m.numSize+';color:'+m.color+';line-height:1;">'+m.rank+'</span>'
      +'<span style="font-size:.58rem;color:'+m.color+'99;font-weight:700;letter-spacing:.3px;">'+wrPct+'% 승률</span>'
      +'</div></div></div>';
  });

  wrap.innerHTML='<div style="display:flex;align-items:flex-end;gap:5px;padding:0 2px;">'+cols.join('')+'</div>';
}

/* ── 선수 프로필 카드 ── */
function showPlayerCard(userId, userName){
  const profile=window._profilesCache?.find(u=>u.id===userId)||null;
  const allM=window._allMatchesCache||[];

  // 해당 유저 경기 목록 — 현재 시즌 경기만 (모든 스탯 시즌 기준, 날짜 내림차순)
  const userMatches=allM.filter(m=>
    inSeason(m) && [m.a1_id,m.a2_id,m.b1_id,m.b2_id].includes(userId)
  ).map(m=>{
    const onA=[m.a1_id,m.a2_id].includes(userId);
    const won=(m.score_a>m.score_b)===onA;
    return{...m,won};
  }).sort((a,b)=>{
    const dd=new Date(b.match_date)-new Date(a.match_date);
    return dd!==0?dd:new Date(b.created_at||0)-new Date(a.created_at||0);
  });

  // 통계
  const g=userMatches.length;
  const w=userMatches.filter(m=>m.won).length;
  const l=g-w;
  let scored=0,conceded=0,closeWins=0;
  userMatches.forEach(m=>{
    const onA=[m.a1_id,m.a2_id].includes(userId);
    scored+=onA?m.score_a:m.score_b;
    conceded+=onA?m.score_b:m.score_a;
    if(m.won&&Math.abs(m.score_a-m.score_b)<=3) closeWins++;
  });
  const wr=g>0?Math.round(w/g*100):0;
  const diff=scored-conceded;
  const avgDiff=g>0?((diff/g)>=0?'+':'')+((diff/g).toFixed(1)):'-';

  // 모든 스탯이 시즌 기준이므로 시즌 표기 변수는 커리어 변수와 동일 (산정 내역 템플릿 호환용)
  const sg=g, sw=w, sWr=wr, sDiff=diff, sCloseWins=closeWins;
  // 종합점수(CI) — 랭킹과 동일 공식 (각 항목 개별 반올림 후 합산)
  const _wr=g>0?w/g:0;
  const _conf=g>0?g/(g+15):0;
  const _adjWR=_wr*_conf;
  const _wrScore=Math.round(_adjWR*200);
  const _avgDiff=g>0?diff/g:0;
  const _diffScore=Math.round(_avgDiff*5);
  const _gamesCap=gamesCapForSeason(window._currentSeason);
  const _gamesBonus=Math.min(g,_gamesCap);
  const _closeBonus=closeWins;
  const ci=1000+_wrScore+_diffScore+_gamesBonus+_closeBonus;

  // 최근 5경기 도트
  const recent5=[...userMatches].slice(0,5).reverse();
  const dotHTML=recent5.map(m=>
    m.won
      ?`<span style="width:28px;height:28px;border-radius:50%;background:rgba(41,121,255,.2);border:2px solid var(--primary);color:var(--primary);font-size:.72rem;font-weight:900;display:inline-flex;align-items:center;justify-content:center;">승</span>`
      :`<span style="width:28px;height:28px;border-radius:50%;background:rgba(255,82,82,.12);border:2px solid var(--danger);color:var(--danger);font-size:.72rem;font-weight:900;display:inline-flex;align-items:center;justify-content:center;">패</span>`
  ).join('');

  // 현재 연승/연패 계산
  let streakCount=0, streakType='';
  if(userMatches.length>0){
    const first=userMatches[0].won;
    streakType=first?'연승':'연패';
    for(const m of userMatches){
      if(m.won===first) streakCount++;
      else break;
    }
  }
  // 최고 연승 계산
  let maxWinStreak=0, cur=0;
  [...userMatches].reverse().forEach(m=>{
    if(m.won){ cur++; if(cur>maxWinStreak) maxWinStreak=cur; }
    else cur=0;
  });
  const streakBadge=streakCount>=2
    ?`<span style="margin-left:8px;font-size:.78rem;font-weight:700;padding:2px 10px;border-radius:20px;background:${streakType==='연승'?'rgba(41,121,255,.15)':'rgba(255,82,82,.12)'};color:${streakType==='연승'?'var(--primary)':'var(--danger)'};border:1px solid ${streakType==='연승'?'rgba(41,121,255,.3)':'rgba(255,82,82,.3)'}">${streakCount}${streakType}</span>`
    :'';

  const avatarUrl=profile?.avatar_url||'';
  const initials=(userName||'?')[0];
  const avatarHTML=avatarUrl
    ?`<img src="${avatarUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;cursor:pointer;" onclick="event.stopPropagation();showAvatarFull('${avatarUrl}')">`
    :`<span style="font-size:2rem;font-weight:700;color:var(--primary);">${initials}</span>`;

  const overlay=document.createElement('div');
  overlay.id='player-card-overlay';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:500;display:flex;align-items:flex-end;justify-content:center;padding:0;';
  overlay.onclick=()=>overlay.remove();
  overlay.innerHTML=`
    <div onclick="event.stopPropagation()" style="background:var(--surface);border-radius:24px 24px 0 0;width:100%;max-width:480px;padding:24px 20px 36px;box-shadow:0 -4px 32px rgba(0,0,0,.3);animation:slideUp .28s cubic-bezier(.4,0,.2,1);">
      <div style="width:40px;height:4px;background:var(--border);border-radius:2px;margin:0 auto 20px;"></div>
      <!-- 프로필 헤더 -->
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:18px;">
        <div style="width:72px;height:72px;border-radius:50%;background:var(--bg3);border:2px solid var(--border);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">
          ${avatarHTML}
        </div>
        <div>
          <div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;">
            <span style="font-family:'Black Han Sans',sans-serif;font-size:1.4rem;color:var(--text);">${userName}</span>
            ${streakBadge}
          </div>
          ${sg>=5?`<div style="font-size:.78rem;color:var(--primary);font-weight:700;margin-top:3px;">이번 시즌 종합 ${ci}점</div>`:`<div style="font-size:.76rem;color:var(--text-muted);margin-top:3px;">이번 시즌 ${sg}/5경기 (랭킹 미반영)</div>`}
        </div>
      </div>
      <div style="height:1px;background:var(--border);margin-bottom:14px;"></div>
      <div style="font-size:.72rem;font-weight:700;color:var(--text-muted);letter-spacing:.3px;margin-bottom:8px;"><svg class="ic" aria-hidden="true"><use href="#i-calendar"/></svg>이번 시즌 기록</div>
      <!-- 스탯 그리드 -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px;">
        ${[['경기',g],['승',w],['패',l],['승률',wr+'%']].map(([lb,vl])=>`
          <div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:10px 6px;text-align:center;">
            <div style="font-size:.7rem;color:var(--text-muted);margin-bottom:4px;">${lb}</div>
            <div style="font-size:1rem;font-weight:700;color:var(--text);">${vl}</div>
          </div>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;">
        ${[['득실차',diff>0?'+'+diff:diff,''],['평균득실',avgDiff,''],['최고연승',maxWinStreak>0?maxWinStreak+'연승':'-','var(--primary)']].map(([lb,vl,vc])=>`
          <div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:10px 6px;text-align:center;">
            <div style="font-size:.7rem;color:var(--text-muted);margin-bottom:4px;">${lb}</div>
            <div style="font-size:1rem;font-weight:700;color:${vc||(String(vl).startsWith('-')?'var(--danger)':'var(--primary)')};"> ${vl}</div>
          </div>`).join('')}
      </div>
      <!-- 최근 5경기 -->
      ${recent5.length>0?`
      <div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin-bottom:14px;">
        <div style="font-size:.72rem;color:var(--text-muted);margin-bottom:8px;">최근 ${recent5.length}경기</div>
        <div style="display:flex;gap:6px;align-items:center;">${dotHTML}</div>
      </div>`:''}
      <!-- CI 산정 내역 (토글) -->
      ${sg>=1?`
      <div style="margin-bottom:14px;">
        <button onclick="this.nextElementSibling.style.display=this.nextElementSibling.style.display==='none'?'block':'none';this.querySelector('.ci-toggle-icon').textContent=this.nextElementSibling.style.display==='none'?'▼':'▲';"
          style="width:100%;display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:var(--bg2);border:1px solid var(--border);border-radius:12px;cursor:pointer;font-family:inherit;color:var(--text);">
          <span style="font-size:.82rem;font-weight:600;"><svg class="ic" aria-hidden="true"><use href="#i-list"/></svg>종합점수 산정 내역</span>
          <span style="display:flex;align-items:center;gap:8px;">
            <span style="font-size:1rem;font-weight:700;color:#5BA4F5;">${ci}점</span>
            <span class="ci-toggle-icon" style="font-size:.72rem;color:var(--text-muted);">▼</span>
          </span>
        </button>
        <div style="display:none;background:var(--surface);border:1px solid var(--border);border-top:none;border-radius:0 0 12px 12px;padding:12px 14px;">
          <!-- 종합점수 상단 -->
          <div style="text-align:center;padding:12px 10px 10px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;margin-bottom:12px;">
            <div style="font-size:.72rem;color:var(--text-muted);margin-bottom:3px;letter-spacing:.3px;">이번 시즌 종합 점수</div>
            <div style="font-family:'Black Han Sans',sans-serif;font-size:2rem;color:#5BA4F5;line-height:1.1;">${ci}</div>
            <div style="font-size:.68rem;color:var(--text-muted);margin-top:5px;"><span style="color:var(--text);">1000</span><span style="color:#4CAF50;"> +${_wrScore}</span><span style="color:#F5A623;"> ${_diffScore>=0?'+':''}${_diffScore}</span><span style="color:#9C6FE4;"> +${_gamesBonus}</span><span style="color:#E0634A;"> +${_closeBonus}</span> = <strong style="color:#5BA4F5;">${ci}</strong></div>
          </div>
          <div style="font-size:.72rem;font-weight:700;color:var(--text-muted);letter-spacing:.5px;margin-bottom:2px;">점수 구성</div>
          ${[
            [1,'기본점수','1,000점','모든 선수의 시작값','#4B9EF5','var(--text)'],
            [2,'보정 승률',`+${_wrScore}점`,
              `승률 = ${sw}승 ÷ ${sg}경기 = ${sWr}%<br>신뢰도(경기수 보정) = (${sg}÷(${sg}+15)) = ${Math.round(_conf*100)}%<br>보정승률점수 = ${sWr}% × ${Math.round(_conf*100)}% × 200 = +${_wrScore}점`,
              '#4CAF50','#4CAF50'],
            [3,'평균 득실',`${_diffScore>=0?'+':''}${_diffScore}점`,
              `누적 득실 ${sDiff>0?'+':''}${sDiff} ÷ ${sg}경기 = 평균 ${_avgDiff>=0?'+':''}${_avgDiff.toFixed(1)}<br>평균 득실 × 5 = ${_diffScore>=0?'+':''}${_diffScore}점`,
              '#F5A623','#F5A623'],
            [4,'참가 경기',`+${_gamesBonus}점`,
              `${sg}경기 × 1점 (최대 ${_gamesCap}점)`,'#9C6FE4','#9C6FE4'],
            [5,'접전 클러치',`+${_closeBonus}점`,
              `${sCloseWins}회 접전 승리 × 1점 (점수차 3점 이내)`,'#E0634A','#E0634A'],
          ].map(([num,label,val,desc,badgeColor,valColor])=>`
            <div style="display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid var(--border);">
              <div style="width:26px;height:26px;border-radius:50%;background:${badgeColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px;">
                <span style="font-size:.75rem;font-weight:900;color:#fff;">${num}</span>
              </div>
              <div style="flex:1;min-width:0;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span style="font-size:.82rem;font-weight:600;color:var(--text);">${label}</span>
                  <span style="font-size:.92rem;font-weight:700;color:${valColor};flex-shrink:0;">${val}</span>
                </div>
                <div style="font-size:.7rem;color:var(--text-muted);margin-top:3px;line-height:1.6;">${desc}</div>
              </div>
            </div>`).join('')}
          ${sg<5?`<div style="font-size:.72rem;color:var(--text-muted);text-align:center;padding:8px 0;">⚠️ 5경기 이상부터 랭킹에 반영 (이번 시즌 ${sg}/5경기)</div>`:''}
        </div>
      </div>`:''}
      <!-- 기록 보기 버튼 -->
      <button onclick="goToFeedByName('${userName.replace(/'/g,"\\'")}');document.getElementById('player-card-overlay')?.remove();"
        style="width:100%;padding:12px;background:var(--bg2);border:1px solid var(--border);border-radius:12px;color:var(--text-muted);font-family:inherit;font-size:.88rem;cursor:pointer;">
        📋 ${userName} 경기 기록 보기
      </button>
    </div>`;
  document.getElementById('player-card-overlay')?.remove();
  document.body.appendChild(overlay);
}

function showAvatarFull(url){
  const ov=document.createElement('div');
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:600;display:flex;align-items:center;justify-content:center;cursor:zoom-out;';
  ov.onclick=()=>ov.remove();
  ov.innerHTML=`<img src="${url}" style="max-width:90vw;max-height:85vh;border-radius:16px;object-fit:contain;box-shadow:0 8px 40px rgba(0,0,0,.5);">`;
  document.body.appendChild(ov);
}

function renderRankTable(allMatches){
  // profiles는 대시보드 로딩 시 캐시된 것 사용 (매번 DB 재조회 X)
  const users=window._profilesCache||[];
  if(!users.length) return;
  document.querySelectorAll('#rank-mode-tog span').forEach(el=>el.classList.toggle('on',el.dataset.m===(window._rankMode==='skill'?'skill':'ci')));
  if(window._rankMode==='skill'&&typeof _sgHomeHTML==='function'){ // 실력지수 보기(skillgrade.js)
    const w=document.getElementById('rank-table-wrap');
    if(w) w.innerHTML=_sgHomeHTML(allMatches,w.dataset.expanded==='true');
    return;
  }
  const excludedIds=new Set(users.filter(u=>u.exclude_stats).map(u=>u.id));
  const guestModeNames=window._guestModeNamesCache||new Set();
  const userStats={};
  users.filter(u=>!u.exclude_stats).forEach(u=>{userStats[u.id]={id:u.id,name:u.name,games:0,wins:0,losses:0,scored:0,conceded:0,closeWins:0,isGuest:false,isGuestMode:false};});
  allMatches=(allMatches||[]).filter(inSeason); // 시즌 경기만
  const filtered=rankTab==='all'?allMatches:allMatches.filter(m=>m.match_type===rankTab);
  filtered.forEach(m=>{
    const aWin=m.score_a>m.score_b;
    const isClose=Math.abs(m.score_a-m.score_b)<=3;
    // id 기반
    [{id:m.a1_id,win:aWin,s:m.score_a,c:m.score_b},{id:m.a2_id,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,win:!aWin,s:m.score_b,c:m.score_a},{id:m.b2_id,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>p.id&&!excludedIds.has(p.id)).forEach(p=>{
      if(!userStats[p.id])return;
      userStats[p.id].games++;
      if(p.win){userStats[p.id].wins++;if(isClose)userStats[p.id].closeWins++;}
      else userStats[p.id].losses++;
      userStats[p.id].scored+=p.s;userStats[p.id].conceded+=p.c;
    });
    // 이름 기반 비회원 (id null, name 있음)
    [{id:m.a1_id,name:m.a1_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.a2_id,name:m.a2_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,name:m.b1_name,win:!aWin,s:m.score_b,c:m.score_a},
     {id:m.b2_id,name:m.b2_name,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>!p.id&&p.name).forEach(p=>{
      const isGM=guestModeNames.has(p.name);
      if(isGM) return; // 게스트 모드(랭킹 미반영) 이름은 랭킹에서 완전 제외
      const key='name:'+p.name;
      if(!userStats[key]) userStats[key]={id:key,name:p.name,games:0,wins:0,losses:0,scored:0,conceded:0,closeWins:0,isGuest:true,isGuestMode:false};
      userStats[key].games++;
      if(p.win){userStats[key].wins++;if(isClose)userStats[key].closeWins++;}
      else userStats[key].losses++;
      userStats[key].scored+=p.s;userStats[key].conceded+=p.c;
    });
  });
  Object.values(userStats).forEach(u=>{u.diff=u.scored-u.conceded;u.ci=calcCI(u.wins,u.games,u.diff,u.closeWins);});
  let sorted=Object.values(userStats).filter(u=>u.games>0);
  const wr=u=>u.games>0?u.wins/u.games:0;
  const multiSort=(keys)=>(a,b)=>{for(const k of keys){const d=k(b)-k(a);if(d!==0)return d;}return String(a.name||'').localeCompare(String(b.name||''),'ko');};
  if(sortBy==='winrate') sorted.sort(multiSort([wr,u=>u.wins,u=>u.diff,u=>u.games]));
  else if(sortBy==='wins') sorted.sort(multiSort([u=>u.wins,wr,u=>u.diff,u=>u.games]));
  else if(sortBy==='diff') sorted.sort(multiSort([u=>u.diff,wr,u=>u.wins,u=>u.games]));
  else if(sortBy==='ci') sorted.sort(multiSort([u=>u.ci,wr,u=>u.diff,u=>u.games]));
  else sorted.sort(multiSort([u=>u.games,wr,u=>u.wins,u=>u.diff]));
  if(sortDir===-1) sorted.reverse();
  const cls=['','top1','top2','top3'];
  const diffColor=d=>d>0?'color:#1a6fc4':d<0?'color:var(--danger)':'color:var(--text-muted)';
  const MIN_GAMES=5; // 5경기 이상만 순위 부여
  const LIMIT=5;
  // 5경기 이상: 순위 부여 / 미만: 뒤에 흐리게 표시
  const ranked=sorted.filter(u=>u.games>=MIN_GAMES);
  const unranked=sorted.filter(u=>u.games<MIN_GAMES);
  const allDisplay=[...ranked,...unranked];
  const wrap=document.getElementById('rank-table-wrap');
  const isExpanded=wrap?.dataset.expanded==='true';
  const display=isExpanded?allDisplay:allDisplay.slice(0,LIMIT);
  let rankIdx=0;
  const rows=display.map((u)=>{
    const isRanked=u.games>=MIN_GAMES;
    if(isRanked) rankIdx++;
    const ri=rankIdx;
    const rankCell=isRanked
      ?`<span class="rank-no ${cls[ri]||''}">${ri===1?'🥇':ri===2?'🥈':ri===3?'🥉':ri}</span>`
      :`<span class="rank-no" style="color:var(--text-dim);font-size:.8rem;">-</span>`;
    const wr=u.games>0?Math.round(u.wins/u.games*100)+'%':'0%';
    const diff=`<span style="${diffColor(u.diff)}">${u.diff>0?'+':''}${u.diff}</span>`;
    const ciVal=`<span style="font-weight:700;color:var(--text);">${Math.round(u.ci)}</span>`;
    const guestBadge='';
    const nameOnclick=u.isGuest
      ?`goToFeedByName('${u.name.replace(/'/g,"\\'")}')`
      :`showPlayerCard('${u.id}','${u.name.replace(/'/g,"\\'")}')`;
    return `<tr class="${u.id===myPlayerId()?'me':''}" ${!isRanked?'style="opacity:0.55;"':''}>
    <td>${rankCell}</td>
    <td><span class="rank-name" onclick="${nameOnclick}">${u.name}</span>${guestBadge}</td>
    <td style="text-align:center;">${u.games}</td>
    <td style="text-align:center;">${u.wins}</td>
    <td style="text-align:center;">${u.losses}</td>
    <td style="text-align:center;" class="rank-wr">${wr}</td>
    <td style="text-align:center;font-weight:700;">${diff}</td>
    <td style="text-align:center;font-size:.85rem;">${ciVal}</td>
  </tr>`;}).join('');
  const moreRow=(!isExpanded&&allDisplay.length>LIMIT)
    ?`<tr><td colspan="8" style="text-align:center;padding:10px;"><button onclick="document.getElementById('rank-table-wrap').dataset.expanded='true';renderRankTable(window._allMatchesCache)" style="background:var(--bg2);border:1px solid var(--border);color:var(--primary);border-radius:8px;padding:6px 18px;font-family:inherit;font-size:.82rem;cursor:pointer;">더보기 (${allDisplay.length-LIMIT}명 더)</button></td></tr>`
    :(isExpanded&&allDisplay.length>LIMIT
      ?`<tr><td colspan="8" style="text-align:center;padding:10px;"><button onclick="document.getElementById('rank-table-wrap').dataset.expanded='false';renderRankTable(window._allMatchesCache)" style="background:var(--bg2);border:1px solid var(--border);color:var(--text-muted);border-radius:8px;padding:6px 18px;font-family:inherit;font-size:.82rem;cursor:pointer;">접기</button></td></tr>`
      :'');
  const _arr=(col)=>sortBy===col?(sortDir===1?'▾':'▴'):'▾';
  wrap.innerHTML=`<table class="rank-table">
    <thead><tr>
      <th>#</th><th>이름</th>
      <th onclick="setSort('games')" style="text-align:center;">경기${_arr('games')}</th>
      <th onclick="setSort('wins')" style="text-align:center;">승${_arr('wins')}</th>
      <th style="text-align:center;">패</th>
      <th onclick="setSort('winrate')" style="text-align:center;">승률${_arr('winrate')}</th>
      <th onclick="setSort('diff')" style="text-align:center;">득실${_arr('diff')}</th>
      <th onclick="setSort('ci')" style="text-align:center;cursor:pointer;">종합${_arr('ci')}</th>
    </tr></thead>
    <tbody>${rows||'<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px;">데이터 없음</td></tr>'}${moreRow}</tbody>
  </table>`;
  renderPartner(_allMatchesCache);
}

function toggleFeedType(type){
  const sel=document.getElementById('feed-type-filter');
  if(!sel) return;
  const cur=sel.value;
  sel.value=(cur===type)?'':type; // 같은 거 다시 누르면 전체로
  // 범례 버튼 활성 스타일 갱신

  _feedPage=1;
  renderFeed();
}

function goToFeedByName(name){
  navigateTo('feed');
  setTimeout(()=>{
    const el=document.getElementById('feed-name-search');
    if(el){el.value=name;}
    renderFeed(name);
  },150);
}

function switchRankTab(tab){
  rankTab=tab;
  document.querySelectorAll('#rank-tabs .sub-tab').forEach((el,i)=>el.classList.toggle('active',['all'][i]===tab));
  renderRankTable(_allMatchesCache);
}
function setSort(s){
  if(sortBy===s) sortDir*=-1; // 같은 항목 재클릭 → 방향 토글
  else { sortBy=s; sortDir=1; } // 새 항목 → 내림차순 초기화
  document.querySelectorAll('.sort-pill').forEach((el,i)=>el.classList.toggle('active',['ci','winrate','wins','diff','games'][i]===s));
  renderRankTable(_allMatchesCache);
}

/* ── BEST PARTNER ── */
let partnerTab='all';
function switchPartnerTab(tab){
  partnerTab=tab;
  const tabs=['all'];
  document.querySelectorAll('#partner-tabs .sub-tab').forEach((el,i)=>el.classList.toggle('active',tabs[i]===tab));
  renderPartner(_allMatchesCache);
}
function updatePartnerTabLabel(){
  const el=document.getElementById('partner-tab-same');
  if(el) el.textContent=sameLabel;
}
/* 베스트 파트너(2026-11-16 사용자 결정, 후생동TV·새벽민턴 공통)
   점수 = 같이 이긴 수 − 같이 진 수. 점수 높은 순 → 같으면 승률 → 같이 친 경기 수.
   홈 '베스트 파트너' 칸 = 점수 1위(3경기·+1점 조건은 사용자 요청으로 없앰). 3판 미만 흐림·'탐색 중'도 없음.
   고리 = 승률(70%↑ 초록 / 50~69% 노랑 / 50% 미만 빨강). 궁합 점수(보정 승률)는 쓰지 않음 */
function _partnerScore(p){ return p.wins-(p.games-p.wins); }
function _partnerSort(list){
  const wr=p=>p.games?p.wins/p.games:0;
  return [...list].sort((a,b)=>_partnerScore(b)-_partnerScore(a)||wr(b)-wr(a)||b.games-a.games);
}
const _psTxt=p=>{ const v=_partnerScore(p); return (v>0?'+':'')+v; };
function _partnerRingHtml(p){
  const wr=p.games?p.wins/p.games:0;
  const color=wr>=0.7?'#1DB57A':wr>=0.5?'#E0A800':'#E0524A';
  const S=60, sw=5, r=(S-sw)/2-1, c=2*Math.PI*r, cx=S/2;
  const isMember=p.id&&!String(p.id).startsWith('name:');
  const u=isMember?(window._profilesCache||[]).find(x=>x.id===p.id):null;
  const js=String(p.name||'').replace(/['\\]/g,'');
  const click=isMember?`showPlayerCard('${p.id}','${js}')`:`goToFeedByName('${js}')`;
  const face=u&&u.avatar_url
    ?`<img src="${escHtml(u.avatar_url)}" alt="" loading="lazy" decoding="async" style="position:absolute;inset:8px;width:44px;height:44px;border-radius:50%;object-fit:cover;">`
    :`<span style="position:absolute;inset:8px;border-radius:50%;background:var(--bg3);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.8rem;">${escHtml(String(p.name||'?').slice(1)||p.name||'?')}</span>`;
  return `<div onclick="${escHtml(click)}" style="display:flex;flex-direction:column;align-items:center;cursor:pointer;min-width:0;">
    <div style="position:relative;width:${S}px;height:${S}px;">
      <svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" style="position:absolute;inset:0;" aria-hidden="true">
        <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="var(--bg3)" stroke-width="${sw}"/>
        ${p.wins>0?`<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c*wr).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${cx} ${cx})"/>`:''}
      </svg>${face}
    </div>
    <div style="font-size:.76rem;font-weight:700;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;">${escHtml(p.name||'')}</div>
    <div style="font-size:.66rem;color:var(--text-muted);white-space:nowrap;">${p.wins}승 ${p.games-p.wins}패 · <b style="color:var(--text);">${_psTxt(p)}</b></div>
  </div>`;
}
/* 베스트 파트너 카드 오른쪽 위 ? — 산정 방법 안내 */
function partnerHelp(){
  const body=`<div style="font-size:.86rem;line-height:1.7;color:var(--text);">
    <div style="font-weight:800;margin-bottom:4px;">점수 = 같이 이긴 수 − 같이 진 수</div>
    <div style="color:var(--text-muted);margin-bottom:10px;">예) 7승 2패 → <b style="color:var(--text);">+5</b> · 4승 0패 → <b style="color:var(--text);">+4</b> · 0승 3패 → <b style="color:var(--text);">−3</b></div>
    <ul style="margin:0;padding-left:18px;">
      <li>점수가 높은 순서로 줄을 세워요. 점수가 같으면 승률이 높은 사람, 그다음 같이 많이 친 사람이 앞이에요.</li>
      <li>홈 '베스트 파트너'는 이 순서의 1위예요.</li>
      <li>사진 둘레 고리는 승률이에요. 70% 이상 초록, 50~69% 노랑, 50% 미만 빨강.</li>
      <li>이번 시즌 경기만 세요.</li>
    </ul></div>`;
  const ov=document.createElement('div');
  ov.className='modal-overlay open';
  ov.innerHTML=`<div class="modal"><div style="font-size:1rem;font-weight:800;margin-bottom:12px;">베스트 파트너는 이렇게 정해요</div>${body}<button class="btn btn-primary" style="width:100%;margin-top:16px;">닫기</button></div>`;
  ov.addEventListener('click',e=>{ if(e.target===ov||e.target.tagName==='BUTTON') ov.remove(); });
  document.body.appendChild(ov);
}
window.partnerHelp=partnerHelp;
function renderPartner(allMatches){
  updatePartnerTabLabel();
  const el=document.getElementById('partner-list');
  if(!el) return;
  const sameType='doubles';
  const filtered=allMatches.filter(m=>{
    if(m.status!=='approved'||!inSeason(m)) return false; // 시즌 경기만
    if(partnerTab==='same') return m.match_type===sameType;
    return true;
  });
  const partners={};
  filtered.forEach(m=>{
    const onA=[m.a1_id,m.a2_id].includes(myPlayerId());
    const onB=[m.b1_id,m.b2_id].includes(myPlayerId());
    if(!onA&&!onB) return;
    const aWin=m.score_a>m.score_b;
    const won=onA?aWin:!aWin;
    let partnerId=null, partnerName=null;
    if(onA){
      if(m.a1_id===myPlayerId()){ partnerId=m.a2_id||('name:'+m.a2_name); partnerName=m.a2_name; }
      else if(m.a2_id===myPlayerId()){ partnerId=m.a1_id||('name:'+m.a1_name); partnerName=m.a1_name; }
    } else {
      if(m.b1_id===myPlayerId()){ partnerId=m.b2_id||('name:'+m.b2_name); partnerName=m.b2_name; }
      else if(m.b2_id===myPlayerId()){ partnerId=m.b1_id||('name:'+m.b1_name); partnerName=m.b1_name; }
    }
    if(!partnerId||!partnerName) return;
    if(!partners[partnerId]) partners[partnerId]={id:partnerId,name:partnerName,games:0,wins:0};
    partners[partnerId].games++;if(won) partners[partnerId].wins++;
  });
  const list=Object.values(partners).filter(p=>p.games>0);
  if(!list.length){el.innerHTML=`<div class="empty-state" style="padding:20px 0;"><div class="empty-icon" style="font-size:2rem;"><svg class="ic" aria-hidden="true"><use href="#i-users"/></svg></div><div>파트너 기록 없음</div></div>`;return;}
  window._partnerFullList=_partnerSort(list);
  window._partnerShowCount=8;   // 한 줄 4명 × 2줄
  _renderPartnerRows();
}
function _renderPartnerRows(){
  const el=document.getElementById('partner-list');
  if(!el) return;
  const list=window._partnerFullList||[];
  const count=window._partnerShowCount||8;
  const visible=list.slice(0,count);
  const rows=`<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 6px;padding:6px 0 10px;">${visible.map(p=>_partnerRingHtml(p)).join('')}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;font-size:.66rem;color:var(--text-muted);padding-bottom:4px;">
      <span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#1DB57A;margin-right:3px;"></i>승률 70%↑</span>
      <span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#E0A800;margin-right:3px;"></i>50~69%</span>
      <span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#E0524A;margin-right:3px;"></i>50% 미만</span>
      <span>· 순서 = 승−패 점수</span></div>`;
  const remaining=list.length-count;
  const moreBtn=remaining>0
    ?`<button onclick="window._partnerShowCount+=8;_renderPartnerRows();" style="width:100%;margin-top:10px;padding:9px;background:var(--bg2);border:1px solid var(--border);border-radius:10px;color:var(--text-muted);font-size:.84rem;font-family:inherit;cursor:pointer;">더보기 (${Math.min(8,remaining)}명 더) ▾</button>`
    :'';
  el.innerHTML=rows+moreBtn;
}

/* ── SCATTER PLOT ── */
function renderScatter(){
  const canvas=document.getElementById('scatter-canvas');
  if(!canvas) return;
  const allMatches=_allMatchesCache.filter(m=>m.status==='approved'&&inSeason(m)); // 시즌 경기만
  const guestModeNamesSet=new Set(JSON.parse(localStorage.getItem('guest_mode_names')||'[]'));

  // 회원+비회원 통계 집계 (게스트모드 제외)
  const statsMap={};
  allMatches.forEach(m=>{
    const aWin=m.score_a>m.score_b;
    // id 기반 (회원)
    [{id:m.a1_id,name:m.a1_name,onA:true},{id:m.a2_id,name:m.a2_name,onA:true},
     {id:m.b1_id,name:m.b1_name,onA:false},{id:m.b2_id,name:m.b2_name,onA:false}]
    .filter(p=>p.id).forEach(p=>{
      const key=p.id;
      if(!statsMap[key]) statsMap[key]={id:key,name:p.name,games:0,wins:0,scored:0,conceded:0,isGuest:false};
      const s=statsMap[key]; const won=p.onA?aWin:!aWin;
      s.games++; if(won) s.wins++;
      s.scored+=p.onA?m.score_a:m.score_b; s.conceded+=p.onA?m.score_b:m.score_a;
    });
    // 이름 기반 (비회원, 게스트모드 제외)
    [{id:m.a1_id,name:m.a1_name,onA:true},{id:m.a2_id,name:m.a2_name,onA:true},
     {id:m.b1_id,name:m.b1_name,onA:false},{id:m.b2_id,name:m.b2_name,onA:false}]
    .filter(p=>!p.id&&p.name&&!guestModeNamesSet.has(p.name)).forEach(p=>{
      const key='name:'+p.name;
      if(!statsMap[key]) statsMap[key]={id:key,name:p.name,games:0,wins:0,scored:0,conceded:0,isGuest:true};
      const s=statsMap[key]; const won=p.onA?aWin:!aWin;
      s.games++; if(won) s.wins++;
      s.scored+=p.onA?m.score_a:m.score_b; s.conceded+=p.onA?m.score_b:m.score_a;
    });
  });

  const players=Object.values(statsMap).filter(p=>p.games>=1);
  if(!players.length){canvas.style.display='none';return;}
  canvas.style.display='block';

  // 하이라이트 셀렉트 옵션 갱신
  const sel=document.getElementById('scatter-highlight');
  const prevVal=sel?.value||'';
  if(sel){
    const opts=players.slice().sort((a,b)=>a.name.localeCompare(b.name,'ko'));
    sel.innerHTML=`<option value="">— 선수 하이라이트 —</option>`+opts.map(p=>`<option value="${p.id}">${p.name}</option>`).join('');
    sel.value=prevVal;
  }
  const hlId=sel?.value||'';

  // 캔버스 크기 설정
  const dpr=window.devicePixelRatio||1;
  const W=canvas.parentElement.offsetWidth||320;
  const H=Math.round(W*0.65);
  canvas.width=W*dpr; canvas.height=H*dpr;
  canvas.style.width=W+'px'; canvas.style.height=H+'px';
  const ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);

  // 여백
  const pad={l:44,r:20,t:20,b:36};
  const cw=W-pad.l-pad.r, ch=H-pad.t-pad.b;

  // 축 범위
  const wrs=players.map(p=>Math.round(p.wins/p.games*100));
  const diffs=players.map(p=>p.games>0?(p.scored-p.conceded)/p.games:0); // 평균 득실차
  const minX=0, maxX=100;
  const rawMinY=Math.min(...diffs), rawMaxY=Math.max(...diffs);
  const dataRange=rawMaxY-rawMinY;
  // 평균 득실차 기준: 여백 15%, 최소 0.3
  const padY=Math.max(dataRange*0.15, 0.3);
  const minY=rawMinY-padY, maxY=rawMaxY+padY;

  const toX=v=>pad.l+(v-minX)/(maxX-minX)*cw;
  const toY=v=>pad.t+(maxY-v)/(maxY-minY)*ch;

  // 배경
  const isDark=!document.body.classList.contains('light-mode');
  ctx.fillStyle=isDark?'#161b22':'#f6f8fa';
  ctx.fillRect(0,0,W,H);

  // 그리드
  ctx.strokeStyle=isDark?'rgba(255,255,255,0.06)':'rgba(0,0,0,0.07)';
  ctx.lineWidth=1;
  [0,25,50,75,100].forEach(v=>{
    const x=toX(v);
    ctx.beginPath();ctx.moveTo(x,pad.t);ctx.lineTo(x,pad.t+ch);ctx.stroke();
    ctx.fillStyle=isDark?'#8b949e':'#6e7781';
    ctx.font=`10px sans-serif`;ctx.textAlign='center';ctx.textBaseline='top';
    ctx.fillText(v+'%',x,pad.t+ch+4);
  });

  // Y축 그리드
  const yRange=maxY-minY;
  const yStep=yRange<=2?0.5:yRange<=5?1:yRange<=10?2:yRange<=20?5:yRange<=50?10:20;
  const yStart=Math.ceil(minY/yStep)*yStep;
  for(let v=yStart;v<=maxY+yStep*0.01;v=Math.round((v+yStep)*100)/100){
    const y=toY(v);
    ctx.strokeStyle=isDark?'rgba(255,255,255,0.06)':'rgba(0,0,0,0.07)';
    ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(pad.l+cw,y);ctx.stroke();
    ctx.fillStyle=isDark?'#8b949e':'#6e7781';
    ctx.font='10px sans-serif';ctx.textAlign='right';ctx.textBaseline='middle';
    const label=Number.isInteger(v)?v:v.toFixed(1);
    ctx.fillText(label,pad.l-4,y);
  }

  // 0선 강조
  if(minY<0&&maxY>0){
    const y0=toY(0);
    ctx.strokeStyle=isDark?'rgba(255,255,255,0.2)':'rgba(0,0,0,0.2)';
    ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(pad.l,y0);ctx.lineTo(pad.l+cw,y0);ctx.stroke();
    ctx.lineWidth=1;
  }

  // 점 그리기
  players.forEach(p=>{
    const wr=Math.round(p.wins/p.games*100);
    const diff=p.games>0?(p.scored-p.conceded)/p.games:0; // 평균 득실차
    const x=toX(wr), y=toY(diff);
    const isHL=p.id===hlId;
    const isMe=p.id===ME?.id;
    const r=isHL||isMe?9:6;

    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=isHL?'#1a6fc4':isMe?'#2979ff':'rgba(26,111,196,0.45)';
    ctx.fill();

    if(isHL){
      ctx.strokeStyle='#FFD600';ctx.lineWidth=2.5;
      ctx.beginPath();ctx.arc(x,y,r+3,0,Math.PI*2);ctx.stroke();
      ctx.lineWidth=1;
    } else if(isMe){
      ctx.strokeStyle='#2979ff';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(x,y,r+2,0,Math.PI*2);ctx.stroke();
      ctx.lineWidth=1;
    }

    // 이름 레이블 (하이라이트/본인만)
    if(isHL||isMe){
      ctx.font=`bold 11px sans-serif`;
      ctx.fillStyle=isDark?'#e6edf3':'#24292f';
      ctx.textAlign='center';ctx.textBaseline='bottom';
      ctx.fillText(p.name,x,y-r-3);
    }
  });

  // 축 레이블
  ctx.fillStyle=isDark?'#8b949e':'#6e7781';
  ctx.font='11px sans-serif';
  ctx.textAlign='center';ctx.textBaseline='top';
  ctx.fillText('승률 (%)',pad.l+cw/2,H-12);

  // 툴팁: 클릭 이벤트
  canvas._scatterPlayers=players.map(p=>({
    ...p,
    x:toX(Math.round(p.wins/p.games*100)),
    y:toY(p.games>0?(p.scored-p.conceded)/p.games:0),
    r:p.id===hlId||p.id===ME?.id?9:6
  }));
  canvas.onclick=function(e){
    const rect=canvas.getBoundingClientRect();
    const scaleX=canvas.width/rect.width/dpr;
    const scaleY=canvas.height/rect.height/dpr;
    const mx=(e.clientX-rect.left)*scaleX;
    const my=(e.clientY-rect.top)*scaleY;
    let hit=null;
    for(const p of canvas._scatterPlayers){
      const dx=mx-p.x, dy=my-p.y;
      if(Math.sqrt(dx*dx+dy*dy)<=p.r+4){hit=p;break;}
    }
    // 기존 툴팁 제거
    document.getElementById('scatter-tooltip')?.remove();
    if(!hit) return;
    const wr=Math.round(hit.wins/hit.games*100);
    const diff=hit.games>0?(hit.scored-hit.conceded)/hit.games:0;
    const diffStr=(diff>=0?'+':'')+diff.toFixed(1);
    const tip=document.createElement('div');
    tip.id='scatter-tooltip';
    tip.style.cssText='position:absolute;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:8px 12px;font-size:.78rem;line-height:1.7;pointer-events:none;z-index:99;box-shadow:0 4px 16px rgba(0,0,0,.3);min-width:100px;';
    tip.innerHTML='<div style="font-weight:700;font-size:.85rem;color:var(--primary);margin-bottom:2px;">'+hit.name+'</div>'+
      '<div style="color:var(--text-muted);">'+hit.games+'경기</div>'+
      '<div style="color:var(--text);">승률 <b>'+wr+'%</b></div>'+
      '<div style="color:'+(diff>=0?'var(--primary)':'var(--danger)')+';">득실 <b>'+diffStr+'</b></div>';
    // 위치: 캔버스 기준 상대 좌표
    const canvasRect=canvas.getBoundingClientRect();
    const wrap=canvas.parentElement;
    const wrapRect=wrap.getBoundingClientRect();
    const tipW=120; // 툴팁 예상 너비
    let left=e.clientX-wrapRect.left+10;
    let top=e.clientY-wrapRect.top-60;
    // 오른쪽 잘림 방지: 화면 오른쪽 끝 넘으면 왼쪽으로
    if(e.clientX+tipW+10>window.innerWidth) left=e.clientX-wrapRect.left-tipW-10;
    if(left<0) left=4;
    if(top<0) top=e.clientY-wrapRect.top+10;
    tip.style.left=left+'px';
    tip.style.top=top+'px';
    wrap.style.position='relative';
    wrap.appendChild(tip);
    // 3초 후 자동 제거
    setTimeout(()=>tip.remove(),3000);
  };
}

/* ══════════════════════════════════════════
   📜 지난 시즌 기록 — season_history 기반, 날짜구간으로 랭킹 재계산
   경기(matches)는 피드에 전체 보존되므로 언제든 다시 계산 가능.
══════════════════════════════════════════ */
async function _loadSeasonHistory(){
  const [{data:h},{data:ss},{data:cs}]=await Promise.all([
    sb.from('app_settings').select('value').eq('key','season_history').maybeSingle(),
    sb.from('app_settings').select('value').eq('key','season_start').maybeSingle(),
    sb.from('app_settings').select('value').eq('key','current_season').maybeSingle(),
  ]);
  let hist=[]; try{hist=JSON.parse(h?.value||'[]');}catch(e){hist=[];}
  if(!Array.isArray(hist)) hist=[];
  const curStart=ss?.value||'';
  const curSeason=parseInt(cs?.value||'1')||1;
  // 직전 시즌이 아직 history에 기록 안 됐으면 현재 컷오프로 보정 (구버전 마감 대응)
  if(curSeason>1 && curStart && !hist.some(x=>x.season===curSeason-1)){
    const prevPrev=hist.filter(x=>x.season<curSeason-1).sort((a,b)=>b.season-a.season)[0];
    hist.push({season:curSeason-1,start:prevPrev?prevPrev.end:'',end:curStart});
  }
  return hist.sort((a,b)=>b.season-a.season); // 최신 시즌 먼저
}

// ISO(YYYY-MM-DD) 하루 전
function _dayBeforeISO(iso){
  if(!iso) return '';
  const d=new Date(iso.slice(0,10)+'T00:00:00');
  d.setDate(d.getDate()-1);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
// 시즌 표시용 기간: 시작=첫 경기일(비어있을 때), 종료=경계 하루 전(=시즌 마감일)
function _seasonRangeLabel(s, matches){
  let start=s.start;
  if(!start){
    const dates=(matches||[])
      .filter(m=>m.status==='approved'&&(!s.end||String(m.match_date||'').slice(0,10)<s.end))
      .map(m=>String(m.match_date||'').slice(0,10)).filter(Boolean).sort();
    start=dates[0]||'';
  }
  const endDisp=s.end?_dayBeforeISO(s.end):'';
  return (start||'?')+' ~ '+(endDisp||'현재');
}

async function renderPastSeasonCard(){
  const card=document.getElementById('past-season-card');
  const list=document.getElementById('past-season-list');
  if(!list) return;
  let seasons=[];
  try{ seasons=await _loadSeasonHistory(); }catch(e){ seasons=[]; }
  if(!seasons.length){ if(card) card.style.display='none'; return; }
  if(card) card.style.display='';
  const matches=window._allMatchesCache||[];
  list.innerHTML=seasons.map(s=>{
    const range=_seasonRangeLabel(s, matches);
    return '<button onclick="openPastSeason('+s.season+')" style="padding:9px 14px;border-radius:10px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.85rem;font-weight:700;cursor:pointer;text-align:left;">'+
      '🏆 시즌 '+s.season+'<div style="font-size:.62rem;color:var(--text-muted);font-weight:400;margin-top:2px;">'+range+'</div></button>';
  }).join('');
}

/** 승인 대기 등 프로필 목록에 없는 회원은 경기 기록에 적힌 이름을 쓴다(아이디 노출 방지) */
function _matchNameOf(m,id){
  for(const k of ['a1','a2','b1','b2']) if(m[k+'_id']===id) return m[k+'_name']||'이름 미확인';
  return '이름 미확인';
}

/** 날짜구간 경기로 회원+비회원 랭킹 집계 (renderMvpPodium와 동일 기준) */
function _computeSeasonRanking(matches, users, seasonNum){
  const excludeIds=new Set((users||[]).filter(u=>u.exclude_stats).map(u=>u.id));
  const userMap={}; (users||[]).forEach(u=>{ if(u.id&&u.name) userMap[u.id]=u; });
  const guestModeNames=window._guestModeNamesCache||new Set();
  const st={};
  (matches||[]).forEach(m=>{
    const aWin=m.score_a>m.score_b;
    const isClose=Math.abs(m.score_a-m.score_b)<=3;
    [{id:m.a1_id,win:aWin,s:m.score_a,c:m.score_b},{id:m.a2_id,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,win:!aWin,s:m.score_b,c:m.score_a},{id:m.b2_id,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>p.id&&!excludeIds.has(p.id)).forEach(p=>{
      if(!st[p.id]){const u=userMap[p.id];st[p.id]={id:p.id,name:u?u.name:_matchNameOf(m,p.id),avatar:u?.avatar_url||'',games:0,wins:0,scored:0,conceded:0,closeWins:0};}
      st[p.id].games++; if(p.win){st[p.id].wins++;if(isClose)st[p.id].closeWins++;} st[p.id].scored+=p.s; st[p.id].conceded+=p.c;
    });
    [{id:m.a1_id,name:m.a1_name,win:aWin,s:m.score_a,c:m.score_b},{id:m.a2_id,name:m.a2_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,name:m.b1_name,win:!aWin,s:m.score_b,c:m.score_a},{id:m.b2_id,name:m.b2_name,win:!aWin,s:m.score_b,c:m.score_a}]
    .filter(p=>!p.id&&p.name&&!guestModeNames.has(p.name)).forEach(p=>{
      const key='name:'+p.name;
      if(!st[key])st[key]={id:key,name:p.name,avatar:'',games:0,wins:0,scored:0,conceded:0,closeWins:0};
      st[key].games++; if(p.win){st[key].wins++;if(isClose)st[key].closeWins++;} st[key].scored+=p.s; st[key].conceded+=p.c;
    });
  });
  const arr=Object.values(st).map(u=>{u.diff=u.scored-u.conceded;u.ci=calcCI(u.wins,u.games,u.diff,u.closeWins,seasonNum);u.wr=u.games>0?u.wins/u.games:0;return u;});
  const wr=u=>u.wr;
  return arr.filter(u=>u.games>=5).sort((a,b)=>b.ci-a.ci||wr(b)-wr(a)||b.diff-a.diff||b.games-a.games||String(a.name||'').localeCompare(String(b.name||''),'ko'));
}

async function _ensureSeasonData(){
  // 전체 경기 캐시 보장 (지난 시즌은 _allMatchesCache에 포함됨)
  if(!_allMatchesCache||!_allMatchesCache.length){
    const{data:am}=await fetchAllRows(()=>sb.from('matches').select('id,match_type,match_date,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b,status').eq('status','approved'));
    _allMatchesCache=am||[]; window._allMatchesCache=_allMatchesCache;
  }
  if(!window._profilesCache||!window._profilesCache.length){
    const{data:pc}=await sb.from('profiles').select(PROFILE_COLS).eq('status','approved'); window._profilesCache=pc||[];
  }
}
/** 그 시즌 구간의 승인 경기 */
function _seasonMatches(s){
  return (_allMatchesCache||[]).filter(m=>{
    const md=String(m.match_date||'').slice(0,10);
    return m.status==='approved'&&(!s.start||md>=s.start)&&(!s.end||md<s.end);
  });
}

async function openPastSeason(season){
  const body=document.getElementById('past-season-body');
  const titleEl=document.getElementById('past-season-title');
  if(titleEl) titleEl.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-book"/></svg>시즌 '+season+' 최종 랭킹';
  if(body) body.innerHTML='<div style="text-align:center;padding:34px 0;"><div class="spinner" style="margin:0 auto;"></div></div>';
  openModal('modal-past-season');

  const seasons=await _loadSeasonHistory();
  const s=seasons.find(x=>x.season===season);
  if(!s){ if(body) body.innerHTML='<div style="text-align:center;padding:30px 0;color:var(--text-muted);">시즌 정보를 찾을 수 없습니다</div>'; return; }

  await _ensureSeasonData();
  const matches=_seasonMatches(s);
  const ranked=_computeSeasonRanking(matches, window._profilesCache||[], season);
  const range=_seasonRangeLabel(s, _allMatchesCache);
  if(body) body.innerHTML=riseCardHTML(season, seasonRiseTop10(season, seasons))+_pastSeasonHtml(ranked, range, matches.length);
}

function _pastSeasonHtml(ranked, range, matchCount){
  if(!ranked.length){
    return '<div style="font-size:.72rem;color:var(--text-muted);text-align:center;margin-bottom:10px;">'+range+' · 경기 '+matchCount+'건</div>'+
      '<div style="text-align:center;padding:30px 0;color:var(--text-muted);font-size:.85rem;">5경기 이상 완료한 선수가 없습니다</div>';
  }
  const rows=ranked.map((r,i)=>{
    const medal=i===0?'🥇':i===1?'🥈':i===2?'🥉':(i+1)+'';
    const isMine=r.id===ME?.id;
    const av=r.avatar
      ?'<img src="'+r.avatar+'" onclick="showAvatarFull(\''+r.avatar+'\',\''+escHtml(r.name)+'\')" style="width:30px;height:30px;border-radius:50%;object-fit:cover;cursor:pointer;">'
      :'<div style="width:30px;height:30px;border-radius:50%;background:var(--bg3);display:flex;align-items:center;justify-content:center;font-size:.78rem;font-weight:700;">'+escHtml(r.name[0]||'?')+'</div>';
    return '<div style="display:flex;align-items:center;gap:10px;padding:8px '+(isMine?'10px':'2px')+';border-bottom:1px solid var(--border);'+(isMine?'background:rgba(41,121,255,.07);border-radius:8px;':'')+'">'+
      '<span style="width:26px;text-align:center;font-size:.85rem;font-weight:700;">'+medal+'</span>'+av+
      '<div style="flex:1;min-width:0;"><div style="font-size:.85rem;font-weight:'+(isMine?700:500)+';">'+escHtml(r.name)+(isMine?' 👈':'')+'</div>'+
      '<div style="font-size:.66rem;color:var(--text-muted);">'+r.games+'경기 '+r.wins+'승 '+(r.games-r.wins)+'패 · 승률 '+Math.round(r.wr*100)+'% · 득실 '+(r.diff>=0?'+':'')+r.diff+'</div></div>'+
      '<div style="text-align:right;flex-shrink:0;"><div style="font-weight:800;font-size:.9rem;color:var(--primary);">'+Math.round(r.ci)+'</div><div style="font-size:.6rem;color:var(--text-dim);">'+ciToLabel(r.ci)+'</div></div>'+
    '</div>';
  }).join('');
  return '<div style="font-size:.72rem;color:var(--text-muted);text-align:center;margin-bottom:10px;">'+range+' · 경기 '+matchCount+'건 · 종합점수(CI) 순</div>'+rows;
}

/* ══════════════════════════════════════════
   🏸 시즌 시작/신규 회원 온보딩 — 이번 시즌 0경기일 때 빈 통계 대신 표시
══════════════════════════════════════════ */
async function renderSeasonOnboard(myGames){
  const el=document.getElementById('season-onboard');
  if(!el) return;
  const personalCards=['my-overview-card','trend-card','partner-card'].map(id=>document.getElementById(id));
  if(myGames>0){
    el.style.display='none';
    personalCards.forEach(c=>{if(c)c.style.display='';});
    return;
  }
  // 이번 시즌 0경기 → 개인 통계 카드 숨기고 온보딩 노출
  personalCards.forEach(c=>{if(c)c.style.display='none';});
  const seasonMatchCount=(window._allMatchesCache||[]).filter(m=>m.status==='approved'&&inSeason(m)).length;
  const seasonNo=window._currentSeason||1;
  // 시즌 전체가 0경기 + 컷오프 존재 → "새 시즌 시작", 아니면(다른 사람은 경기함) → "신규 환영"
  const freshSeason=seasonMatchCount===0 && !!(window._seasonStart||'');
  const title=freshSeason?('시즌 '+seasonNo+' 시작!'):('환영합니다, '+escHtml(ME?.name||'')+'님!');
  const desc=freshSeason
    ?'새 시즌이 열렸어요. 첫 경기를 등록하면 랭킹과 통계가 여기서부터 다시 쌓여요.'
    :'아직 등록된 이번 시즌 경기가 없어요. 첫 경기를 등록하고 랭킹에 합류해보세요.';

  // 기본 카드 즉시 렌더 (CTA 지연 없음)
  el.style.display='';
  el.innerHTML=
    '<div class="card green-glow" style="text-align:center;padding:26px 20px;">'+
      '<div style="font-size:2.6rem;margin-bottom:6px;">🏸</div>'+
      '<div style="font-family:\'Black Han Sans\',sans-serif;font-size:1.3rem;color:var(--primary);margin-bottom:8px;">'+title+'</div>'+
      '<div style="font-size:.85rem;color:var(--text-muted);line-height:1.6;margin-bottom:18px;">'+desc+'</div>'+
      '<button onclick="navigateTo(\'register\')" style="padding:13px 28px;border-radius:12px;border:none;background:var(--primary);color:#fff;font-family:inherit;font-size:.92rem;font-weight:700;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-plus"/></svg>경기 등록하기</button>'+
      '<div id="onboard-recap"></div>'+
    '</div>';

  // (선택) 지난 시즌 내 성적 회고 — 비동기로 채움
  if(freshSeason){
    try{
      const seasons=await _loadSeasonHistory();
      const prev=seasons&&seasons.length?seasons[0]:null;
      if(prev){
        const inRange=m=>{const md=String(m.match_date||'').slice(0,10);return (!prev.start||md>=prev.start)&&(!prev.end||md<prev.end);};
        const mine=(window._allMatchesCache||[]).filter(m=>m.status==='approved'&&inRange(m)&&[m.a1_id,m.a2_id,m.b1_id,m.b2_id].includes(myPlayerId()));
        const recapEl=document.getElementById('onboard-recap');
        if(mine.length&&recapEl){
          let w=0; mine.forEach(m=>{const onA=[m.a1_id,m.a2_id].includes(myPlayerId());if(onA?(m.score_a>m.score_b):(m.score_b>m.score_a))w++;});
          recapEl.innerHTML='<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);font-size:.76rem;color:var(--text-muted);">지난 시즌 '+prev.season+': '+mine.length+'경기 '+w+'승 '+(mine.length-w)+'패 · 승률 '+Math.round(w/mine.length*100)+'%</div>';
        }
      }
    }catch(e){}
  }
}
/* ── 🚂 연승열차: 함께 뛰면 계속 이기는 조합 (전체 승인 경기 기준, hsdTV 이식) ── */
/* 벡터 열차 파츠 — tier: 0 무궁화 · 1 ITX · 2 KTX · 3 특급 */
function _tEngine(col,tier){
  const chim=tier===0?`<rect x="7" y="1.5" width="4" height="6" rx="1.2" fill="${col}"/><circle cx="9" cy="0.5" r="2" fill="${col}" opacity=".35"/>`:'';
  const star=tier===3?`<path d="M26 1 l1.3 2.6 2.9.4 -2.1 2 .5 2.8 -2.6-1.3 -2.6 1.3 .5-2.8 -2.1-2 2.9-.4 Z" fill="#FFD600" stroke="#c9a400" stroke-width=".5"/>`:'';
  const lines=tier>=2?`<g stroke="${col}" stroke-width="2" stroke-linecap="round" opacity=".45"><line x1="-1" y1="10" x2="5" y2="10"/><line x1="-2" y1="15" x2="4" y2="15"/></g>`:'';
  return `<svg width="34" height="22" viewBox="-3 0 43 26" style="display:block;">${lines}
    <path d="M3 7 h21 q9 0 13 9 v4 q0 2 -2 2 h-32 q-2 0 -2 -2 z" fill="${col}"/>
    <rect x="6" y="10" width="9" height="5" rx="1.4" fill="#fff" opacity=".7"/>
    <rect x="18" y="10" width="7" height="5" rx="1.4" fill="#fff" opacity=".9"/>
    <rect x="3" y="18.5" width="34" height="2" fill="#000" opacity=".14"/>
    ${chim}${star}
    <circle cx="10" cy="23" r="2.6" fill="#2b2f2b"/><circle cx="28" cy="23" r="2.6" fill="#2b2f2b"/>
  </svg>`;
}
function _tWagon(col){
  return `<svg width="19" height="15" viewBox="0 0 24 18" style="display:block;flex-shrink:0;">
    <rect x="1" y="2" width="22" height="11" rx="3" fill="${col}" opacity=".8"/>
    <rect x="4" y="5" width="6" height="4" rx="1" fill="#fff" opacity=".8"/>
    <rect x="13" y="5" width="6" height="4" rx="1" fill="#fff" opacity=".8"/>
    <circle cx="7" cy="15" r="2.2" fill="#2b2f2b"/><circle cx="17" cy="15" r="2.2" fill="#2b2f2b"/>
  </svg>`;
}
function _tSmoke(col){
  return `<svg width="20" height="14" viewBox="0 0 26 18" style="display:block;flex-shrink:0;margin-left:2px;">
    <circle cx="4" cy="13" r="3" fill="${col}" opacity=".35"/>
    <circle cx="12" cy="9" r="4" fill="${col}" opacity=".22"/>
    <circle cx="21" cy="5" r="5" fill="${col}" opacity=".13"/>
  </svg>`;
}
function renderStreakTrain(){
  const card=document.getElementById('train-card'); if(!card) return;
  const ms=(window._allMatchesCache||[]).filter(m=>m.status==='approved'); // 연승열차는 전체 경기 기준
  if(!ms.length){ card.style.display='none'; return; }
  if(card.dataset.drawn===String(ms.length)) return;   // 데이터 변동 시에만 다시 그림 (펼침 상태 보존)

  // 시간순 정렬 후 페어별 경기 시퀀스 → 말미 연속 승수
  const seqSrc=ms.slice().sort((a,b)=>String(a.match_date).localeCompare(String(b.match_date))||String(a.created_at||'').localeCompare(String(b.created_at||'')));
  const pairKey=(x,y)=>[x,y].sort().join('|');
  const pairs={};
  seqSrc.forEach(m=>{
    const aWin=m.score_a>m.score_b;
    [[m.a1_id,m.a2_id,m.a1_name,m.a2_name,aWin,m.score_a,m.score_b,[m.b1_name,m.b2_name],[m.b1_id,m.b2_id]],
     [m.b1_id,m.b2_id,m.b1_name,m.b2_name,!aWin,m.score_b,m.score_a,[m.a1_name,m.a2_name],[m.a1_id,m.a2_id]]]
    .forEach(pr=>{
      if(!pr[0]||!pr[1]) return;
      const k=pairKey(pr[0],pr[1]);
      const p=pairs[k]||(pairs[k]={ids:[pr[0],pr[1]],names:[pr[2]||'',pr[3]||''],seq:[]});
      p.seq.push({win:pr[4],date:m.match_date,s:pr[5],c:pr[6],oppN:pr[7].filter(Boolean),oppI:pr[8]});
    });
  });
  const trains=Object.values(pairs).map(p=>{
    let st=0;
    for(let i=p.seq.length-1;i>=0;i--){ if(p.seq[i].win) st++; else break; }
    return {...p, streak:st, last:p.seq[p.seq.length-1].date, run:p.seq.slice(p.seq.length-st)};
  }).filter(t=>t.streak>=3)
    .sort((a,b)=>b.streak-a.streak||String(b.last).localeCompare(String(a.last)))
    .slice(0,6);

  card.style.display='';
  card.dataset.drawn=String(ms.length);
  if(!trains.length){
    document.getElementById('train-count').textContent='운행 중 0대';
    document.getElementById('train-wrap').innerHTML='<div style="text-align:center;padding:14px 0;color:var(--text-muted);font-size:.82rem;">지금 달리는 열차가 없어요. 다음 발차의 주인공은? 💨</div>';
    return;
  }
  const grade=s=>s>=10?{nm:'새벽 특급',tier:3,col:'#E3B70A'}:s>=7?{nm:'KTX',tier:2,col:'#38A8E8'}:s>=5?{nm:'ITX-새마을',tier:1,col:'#4CAF50'}:{nm:'무궁화호',tier:0,col:'#9AA096'};
  const users=window._profilesCache||[];
  const av=(id,nm)=>{
    const u=users.find(x=>x.id===id);
    return u&&u.avatar_url
      ?`<img class="train-av" src="${u.avatar_url}" onerror="this.outerHTML='<span class=&quot;train-av&quot;>${escHtml((nm||'?').slice(0,1))}</span>'">`
      :`<span class="train-av">${escHtml((nm||'?').slice(0,1))}</span>`;
  };
  document.getElementById('train-count').textContent='운행 중 '+trains.length+'대';
  document.getElementById('train-wrap').innerHTML=trains.map((t,i)=>{
    const g=grade(t.streak);
    const coupling=`<span style="display:inline-block;width:3px;height:2.5px;background:${g.col};opacity:.5;flex-shrink:0;"></span>`;
    const wagons=Array.from({length:Math.min(t.streak,10)},()=>_tWagon(g.col)).join(coupling)
      +(t.streak>10?`<span style="font-size:.68rem;color:var(--text-muted);font-weight:800;margin-left:3px;">×${t.streak}</span>`:'')
      +_tSmoke(g.col);
    const md=t.last?String(t.last).slice(5).replace('-','/'):'';
    // 연승 구간 운행 성격 — 접전(3점차 이내) 비율 우선 판정
    const margins=t.run.map(r=>r.s-r.c);
    const len=Math.max(margins.length,1);
    const avg=margins.reduce((a,b)=>a+b,0)/len;
    const avgTxt=avg.toFixed(1);
    const closeN=margins.filter(m=>m<=3).length;
    let runIc,runMsg,nick=null;
    if(closeN/len>=0.5){
      runIc='🎢'; runMsg=`${margins.length}승 중 ${closeN}번이 3점차 이내! 아슬아슬 곡예 운행 중`;
      nick={t:'🎢 곡예 운행',col:'#E5484D'};
    }else if(avg>=10){
      runIc='🚀'; runMsg=`평균 ${avgTxt}점차, 브레이크 없는 폭주 중`;
      nick={t:'💪 파워 운행',col:'#2EAD4B'};
    }else if(avg<4){ runIc='🧊'; runMsg=`평균 ${avgTxt}점차의 살얼음 운행 중`; }
    else if(avg<7){ runIc='🛤️'; runMsg=`평균 ${avgTxt}점차 안정 운행 중`; }
    else{ runIc='😎'; runMsg=`평균 ${avgTxt}점차 여유 운행 중`; }
    const nickHtml=nick?`<span style="font-size:.6rem;font-weight:800;color:${nick.col};background:${nick.col}1c;border-radius:6px;padding:1.5px 6px;margin-left:5px;white-space:nowrap;">${nick.t}</span>`:'';
    const avS=(id,nm)=>{
      const u=users.find(x=>x.id===id);
      return u&&u.avatar_url
        ?`<img src="${u.avatar_url}" style="width:20px;height:20px;border-radius:50%;object-fit:cover;border:1.5px solid var(--bg);flex-shrink:0;">`
        :`<span style="width:20px;height:20px;border-radius:50%;background:var(--bg);border:1.5px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-size:.55rem;font-weight:800;flex-shrink:0;">${escHtml((nm||'?').slice(0,1))}</span>`;
    };
    const detail=t.run.map(r=>{
      // 점수차별 긴장감: 1점차 진땀승 · 2~3점차 접전 · 10점차+ 압승
      const mg=r.s-r.c;
      const mCol=mg<=1?'#E5484D':mg<=3?'#F5820D':mg>=10?'#2EAD4B':'';
      const mTag=mg<=1?'🔥 진땀승':mg<=3?'⚡ 접전':mg>=10?'💪 압승':'';
      const tagHtml=mTag?`<span style="font-size:.58rem;font-weight:800;color:${mCol};background:${mCol}1c;border-radius:6px;padding:1.5px 6px;margin-right:5px;white-space:nowrap;">${mTag}</span>`:'';
      return `
      <div style="display:flex;align-items:center;gap:7px;padding:7px 0;border-bottom:1px solid var(--border);">
        <span style="font-size:.64rem;color:var(--text-dim);width:32px;flex-shrink:0;">${r.date?String(r.date).slice(5).replace('-','/'):''}</span>
        <span style="display:flex;flex-shrink:0;">${avS(r.oppI[0],r.oppN[0])}${r.oppI[1]?`<span style="margin-left:-6px;display:flex;">${avS(r.oppI[1],r.oppN[1])}</span>`:''}</span>
        <span style="font-size:.75rem;font-weight:700;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(r.oppN.join('·'))}</span>
        <span style="margin-left:auto;flex-shrink:0;font-size:.8rem;display:flex;align-items:center;">${tagHtml}<b style="${mCol?'color:'+mCol+';':''}">${r.s}:${r.c}</b>&nbsp;<span style="color:var(--primary);font-weight:800;font-size:.66rem;">승</span></span>
      </div>`;}).join('');
    return `<div class="train-row">
      <div style="display:flex;align-items:center;gap:9px;cursor:pointer;" onclick="const d=document.getElementById('train-d-${i}');d.style.display=d.style.display==='none'?'':'none';">
        <span class="tr-eng" style="display:flex;flex-direction:column;align-items:center;flex-shrink:0;min-width:38px;animation-delay:${(i*.18).toFixed(2)}s;">
          ${_tEngine(g.col,g.tier)}
          <span style="font-size:.54rem;font-weight:800;color:${g.col};margin-top:1px;white-space:nowrap;">${g.nm}</span>
        </span>
        <span style="display:flex;">${av(t.ids[0],t.names[0])}<span style="margin-left:-7px;">${av(t.ids[1],t.names[1])}</span></span>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.86rem;font-weight:800;">${escHtml(t.names[0])}·${escHtml(t.names[1])}</div>
          <div style="font-size:.66rem;color:var(--text-muted);font-weight:600;display:flex;align-items:center;">최근 승리 ${md}${nickHtml}</div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="font-size:.95rem;font-weight:900;color:var(--primary);">${t.streak}연승</div>
        </div>
      </div>
      <div class="tr-in" style="animation-delay:${(i*.18).toFixed(2)}s;"><div class="train-chug" style="display:flex;align-items:center;margin:4px 0 0 38px;overflow:hidden;">${wagons}</div></div>
      <div id="train-d-${i}" style="display:none;margin:8px 0 0 0;background:var(--bg2);border-radius:12px;padding:2px 12px 10px;">
        <div style="font-size:.72rem;font-weight:800;padding:9px 0 3px;">${runIc} ${runMsg}</div>
        ${detail}
      </div>
    </div>`;
  }).join('');
  // 첫 진입 때 열차가 왼쪽에서 오른쪽으로 들어오는 애니메이션 (한 번만) — app.css .train-pre/.train-go
  const tw=document.getElementById('train-wrap');
  if(!window._trainAnimated&&'IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    tw.classList.add('train-pre');
    const io=new IntersectionObserver(es=>{
      if(!es.some(e=>e.isIntersecting)) return;
      io.disconnect(); window._trainAnimated=true;
      tw.classList.remove('train-pre'); tw.classList.add('train-go');
    },{threshold:.25});
    io.observe(tw);
  }
}

/* ── 📈 순위 이동 범프차트: 이번 시즌 주간 누적 CI 순위 톱10 (hsdTV 이식, RP→CI) ── */
function _bumpStats(wk){
  const users=window._profilesCache||[];
  const guestModeNames=window._guestModeNamesCache||new Set();
  const excluded=new Set(users.filter(u=>u.exclude_stats).map(u=>u.id));
  const st={};
  users.filter(u=>!u.exclude_stats).forEach(u=>{st[u.id]={id:u.id,name:u.name,av:u.avatar_url||'',games:0,wins:0,scored:0,conceded:0,closeWins:0};});
  wk.forEach(m=>{
    const aWin=m.score_a>m.score_b, close=Math.abs(m.score_a-m.score_b)<=3;
    [{id:m.a1_id,name:m.a1_name,win:aWin,s:m.score_a,c:m.score_b},{id:m.a2_id,name:m.a2_name,win:aWin,s:m.score_a,c:m.score_b},
     {id:m.b1_id,name:m.b1_name,win:!aWin,s:m.score_b,c:m.score_a},{id:m.b2_id,name:m.b2_name,win:!aWin,s:m.score_b,c:m.score_a}]
    .forEach(p=>{
      let key=null;
      if(p.id){ if(excluded.has(p.id)||!st[p.id]) return; key=p.id; }
      else if(p.name&&!guestModeNames.has(p.name)){ key='g:'+p.name; st[key]=st[key]||{id:key,name:p.name,av:'',games:0,wins:0,scored:0,conceded:0,closeWins:0}; }
      else return;
      const u=st[key]; u.games++;
      if(p.win){ u.wins++; if(close) u.closeWins++; }
      u.scored+=p.s; u.conceded+=p.c;
    });
  });
  Object.values(st).forEach(u=>{u.diff=u.scored-u.conceded;u.ci=calcCI(u.wins,u.games,u.diff,u.closeWins);});
  return st;
}
function renderBump(){
  const wrap=document.getElementById('bump-wrap');
  if(!wrap) return;
  const matches=(window._allMatchesCache||[]).filter(m=>m.status==='approved'&&m.match_date&&inSeason(m));
  if(!matches.length){wrap.innerHTML='<div style="font-size:.8rem;color:var(--text-muted);text-align:center;padding:20px 0;">이번 시즌 경기가 아직 없어요</div>';return;}

  const TOPN=10, OUT=TOPN+1;               // OUT = "10위 밖" 행
  const monday=d=>{const x=new Date(d);x.setHours(0,0,0,0);x.setDate(x.getDate()-((x.getDay()+6)%7));return x;};
  const thisMon=monday(new Date());
  let weekStarts=[];
  for(let i=7;i>=0;i--){const s=new Date(thisMon);s.setDate(s.getDate()-7*i);weekStarts.push(s);}
  // 시즌 시작(예: 7/1) 이전 주는 제외 — 시즌 첫 주부터 그린다
  const ss=window._seasonStart||'';
  if(ss){
    const sd=new Date(ss+'T00:00:00');
    weekStarts=weekStarts.filter(ws=>{const we=new Date(ws);we.setDate(we.getDate()+7);return we>sd;});
  }
  if(!weekStarts.length) weekStarts=[thisMon];
  const WEEKS=weekStarts.length;

  const ciSort=(a,b)=>{
    const wr=u=>u.games>0?u.wins/u.games:0;
    return (b.ci-a.ci)||(wr(b)-wr(a))||(b.diff-a.diff)||(b.games-a.games)||String(a.name||'').localeCompare(String(b.name||''),'ko')||String(b.id).localeCompare(String(a.id));
  };
  const nameOf={}, avatarOf={};
  const weekRank=weekStarts.map(ws=>{
    const end=new Date(ws); end.setDate(end.getDate()+7);
    const wk=matches.filter(m=>new Date(m.match_date)<end);
    const arr=Object.values(_bumpStats(wk)).filter(u=>u.games>=5).sort(ciSort);
    const rank={};
    arr.forEach((p,i)=>{rank[p.id]=i+1; nameOf[p.id]=p.name||''; if(p.av) avatarOf[p.id]=p.av;});
    return rank;
  });

  const last=weekRank[weekRank.length-1];
  const top=Object.keys(last).filter(id=>last[id]<=TOPN).sort((a,b)=>last[a]-last[b]);
  if(!top.length){wrap.innerHTML='<div style="font-size:.8rem;color:var(--text-muted);text-align:center;padding:20px 0;">5경기 이상 회원이 아직 없어요</div>';return;}

  const PAL=['#4D9FFF','#38C8FF','#FFC091','#FF8AB3','#C6A5FF','#FFE14A','#6FE8C8','#FF9A6B','#9FE870','#D9E85C'];
  const W=wrap.offsetWidth||330, rowH=26;
  const pad={l:26,r:92,t:12,b:26};
  const H=pad.t+pad.b+rowH*OUT;
  const cw=W-pad.l-pad.r;
  const xOf=i=>pad.l+(WEEKS===1?cw/2:cw*i/(WEEKS-1));
  const yOf=r=>pad.t+rowH*(Math.min(r,OUT)-1)+rowH/2;
  const hl=wrap.dataset.hl||'';
  // 첫 진입 때만 왼쪽→오른쪽으로 선이 그려지는 애니메이션(강조 탭으로 다시 그릴 때는 생략) — hsdTV 이식, app.css .bump-pre/.bump-go
  const anim=!window._bumpAnimated&&'IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dl=(id,i)=>anim?` style="animation-delay:${(i*.28+top.indexOf(id)*.05).toFixed(2)}s"`:'';

  let svg='';
  for(let r=1;r<=OUT;r++){
    svg+=`<line x1="${pad.l}" y1="${yOf(r)}" x2="${W-pad.r+8}" y2="${yOf(r)}" stroke="var(--border)" stroke-width="1" ${r===OUT?'stroke-dasharray="3 4"':''} opacity=".55"/>`;
    svg+=`<text x="${pad.l-7}" y="${yOf(r)+3.5}" text-anchor="end" font-size="10" fill="var(--text-dim)">${r===OUT?'밖':r}</text>`;
  }
  weekStarts.forEach((ws,i)=>{
    if(WEEKS<=4||i%2===(WEEKS%2?0:1)||i===WEEKS-1){
      svg+=`<text x="${xOf(i)}" y="${H-8}" text-anchor="middle" font-size="9.5" fill="var(--text-dim)">${ws.getMonth()+1}/${ws.getDate()}</text>`;
    }
  });
  const order=hl?top.filter(id=>id!==hl).concat(top.includes(hl)?[hl]:[]):top;
  order.forEach(id=>{
    const c=PAL[top.indexOf(id)%PAL.length];
    const dim=hl&&id!==hl;
    const pts=weekRank.map((wr2,i)=>({x:xOf(i),y:yOf(wr2[id]||OUT),out:!wr2[id]||wr2[id]>TOPN}));
    svg+=`<g opacity="${dim?.18:1}" style="cursor:pointer" onclick="_bumpHl('${String(id).replace(/'/g,'')}')">`;
    // 주차 구간별로 나눠 그려야 차례로 그려지는 애니메이션이 된다
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1], p=pts[i];
      svg+=`<path class="bmp-seg" pathLength="1" d="M${a.x.toFixed(1)} ${a.y.toFixed(1)} L${p.x.toFixed(1)} ${p.y.toFixed(1)}" fill="none" stroke="${c}" stroke-width="${hl&&id===hl?3.4:2.4}" stroke-linecap="round"${dl(id,i-1)}/>`;
    }
    pts.forEach((p,i)=>{svg+=p.out
      ?`<circle class="bmp-fade" cx="${p.x}" cy="${p.y}" r="3" fill="var(--bg2)" stroke="${c}" stroke-width="1.4" stroke-dasharray="2 2"${dl(id,i)}/>`
      :`<circle class="bmp-fade" cx="${p.x}" cy="${p.y}" r="3.6" fill="var(--bg2)" stroke="${c}" stroke-width="2"${dl(id,i)}/>`;});
    const lp=pts[pts.length-1];
    const ax=W-pad.r+18, av=avatarOf[id];
    const ci_='bmpc_'+top.indexOf(id);
    svg+=`<g class="bmp-lbl"${dl(id,pts.length-1)}>`;
    if(av){
      svg+=`<clipPath id="${ci_}"><circle cx="${ax}" cy="${lp.y}" r="8"/></clipPath>`;
      svg+=`<circle cx="${ax}" cy="${lp.y}" r="9" fill="none" stroke="${c}" stroke-width="1.6"/>`;
      svg+=`<image href="${av}" x="${ax-8}" y="${lp.y-8}" width="16" height="16" clip-path="url(#${ci_})" preserveAspectRatio="xMidYMid slice"/>`;
    }else{
      svg+=`<circle cx="${ax}" cy="${lp.y}" r="8" fill="${c}" opacity=".9"/>`;
      svg+=`<text x="${ax}" y="${lp.y+3.2}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#0C0D10">${escHtml((nameOf[id]||'?').slice(0,1))}</text>`;
    }
    svg+=`<text x="${ax+13}" y="${lp.y+3.5}" font-size="10.5" font-weight="700" fill="${c}">${escHtml((nameOf[id]||'').slice(0,4))}</text>`;
    svg+=`</g></g>`;
  });
  wrap.innerHTML=`<svg class="${anim?'bump-pre':''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;">${svg}</svg>`;
  if(anim){
    const el=wrap.firstElementChild;
    const io=new IntersectionObserver(es=>{
      if(!es.some(e=>e.isIntersecting)) return;
      io.disconnect(); window._bumpAnimated=true; el.classList.add('bump-go');
    },{threshold:.35});
    io.observe(el);
  }
}
function _bumpHl(id){
  const wrap=document.getElementById('bump-wrap');
  if(!wrap) return;
  wrap.dataset.hl=(wrap.dataset.hl===id?'':id);
  renderBump();
}
