/* ═══ 실력 지표(베타) — 분석 탭 시즌 MVP와 시즌 어워드 사이 카드 ═══
   모형: 득점률 기반 베이지안 계층모형. 앱이 시즌 경기로 직접 계산한다(경기 승인 즉시 반영).
   y = logit(A팀 득점률) = Σ실력(A, 그 달) + 궁합(A짝) − Σ실력(B, 그 달) − 궁합(B짝) + 잡음
   실력: 처음 N(0,τ²), 달마다 N(0,δ²)씩 변함 / 궁합 N(0,κ²) / 잡음 N(0, s²·4/총득점)
   τ·δ·κ·s는 전체 경기로 미리 추정한 값(tools/skill-grade/bayes.py, 2026-12-06)을 고정해 쓴다.
   계산 본체는 lib/skill_core.js(MCP 예상 승률·팀 편성과 공용).
   오른쪽 숫자: 보통 팀을 상대로 10판 중 이기는 판 수. 점=추정 실력, 선=95% 범위. */
const _SG_PAR={tau:0.08750628,dl:0.0143731,ka:0.00247875,s:0.95046261};
const _SG_ORIGIN=[2026,5];   // 월 번호 0 = 2026-05 (첫 경기 달)
const _SG_ACC=61.4, _SG_MIN=10, _SG_SHOW=10; // _SG_SHOW: 12/6 공용화 때 지워져 분석>전체가 하얗게 나오던 문제 복구(2026-12-13)
let _sgMemo={key:'',rows:null};

/* 계산은 lib/skill_core.js(MCP 서버와 공용) */
function _sgCompute(matches){
  const SC=globalThis.SKILL_CORE, users=window._profilesCache||[];
  const nameOf={}; users.forEach(u=>{ if(u.id) nameOf[u.id]=u.name; });
  const F=SC.fit(matches,{par:_SG_PAR,origin:_SG_ORIGIN});
  const rows=[];
  F.players.forEach((p,k)=>{
    if(k.startsWith('g:')||p.g<_SG_MIN) return;
    const v=SC.playerView(F,p);
    rows.push({id:k,n:nameOf[k]||k,g:p.g,e:v.e,lo:v.lo,hi:v.hi,w10:v.w10});
  });
  return rows.sort((x,y)=>y.e-x.e);
}

function _sgRowHTML(r,i,me,lo,hi,showGames){
  const pos=v=>((v-lo)/(hi-lo)*100).toFixed(1);
  const left=pos(r.lo), width=(pos(r.hi)-pos(r.lo)).toFixed(1);
  return `<div class="sg-row${r.id===me?' me':''}">
    <span class="sg-no">${i+1}</span>
    <span class="sg-nm">${escHtml(r.n)}</span>
    <span class="sg-bar"><i class="sg-trk"></i><i class="sg-mid" style="left:${pos(50)}%"></i><i class="sg-rng" style="left:${left}%;width:${width}%"></i><i class="sg-dot" style="left:${pos(r.e)}%"></i></span>
    ${showGames?`<span class="sg-g">${r.g}경기</span>`:''}<span class="sg-val">${r.w10.toFixed(1)}</span>
  </div>`;
}

/* 경기 묶음 → 표시할 행(통계 제외 회원 빼고). 같은 경기 묶음이면 다시 계산하지 않음 */
function _sgRowsFor(ms){
  const key=ms.length+'|'+ms.reduce((a,m)=>a+(+m.score_a)*7+(+m.score_b),0)+'|'+ms.reduce((a,m)=>String(m.match_date)>a?String(m.match_date):a,'')+'|'+((window._profilesCache||[]).length);
  if(_sgMemo.key!==key){ let r=[]; try{ r=_sgCompute(ms); }catch(e){ console.warn('[실력 지표]',e); } _sgMemo={key,rows:r}; }
  const ex=new Set((window._profilesCache||[]).filter(u=>u.exclude_stats).map(u=>u.id));
  return _sgMemo.rows.filter(r=>!ex.has(r.id));
}

/* 홈 전체 랭킹 '실력지수' 보기 — renderRankTable이 _rankMode==='skill'일 때 부른다 */
function _sgHomeHTML(allMatches,expanded){
  const ms=(allMatches||[]).filter(m=>(!m.status||m.status==='approved')&&inSeason(m));
  const rows=_sgRowsFor(ms);
  if(!rows.length) return `<div style="text-align:center;color:var(--text-muted);font-size:.8rem;padding:18px 0;">이번 시즌 ${_SG_MIN}경기 이상 한 회원이 아직 없어요</div>`;
  const me=myPlayerId(), LIMIT=5;
  const lo=Math.min(44,...rows.map(r=>r.lo))-0.5, hi=Math.max(56,...rows.map(r=>r.hi))+0.5;
  const show=expanded?rows:rows.slice(0,LIMIT);
  const btn=(lbl,val,col)=>`<div style="text-align:center;padding:10px 0 2px;"><button onclick="document.getElementById('rank-table-wrap').dataset.expanded='${val}';renderRankTable(window._allMatchesCache)" style="background:var(--bg2);border:1px solid var(--border);color:${col};border-radius:8px;padding:6px 18px;font-family:inherit;font-size:.82rem;cursor:pointer;">${lbl}</button></div>`;
  const more=rows.length>LIMIT?(expanded?btn('접기','false','var(--text-muted)'):btn(`더보기 (${rows.length-LIMIT}명 더)`,'true','var(--primary)')):'';
  return `<div style="font-size:.7rem;color:var(--text-muted);margin:0 0 4px;">숫자 = 보통 팀 상대 10판 중 이기는 판 수 · 베이지안 계층모형 · ${_SG_MIN}경기 이상 · 베타</div>
    <div class="sg-list">${show.map((r,i)=>_sgRowHTML(r,i,me,lo,hi,true)).join('')}</div>${more}`;
}

function _setRankMode(m){
  window._rankMode=m; try{ localStorage.setItem('ambm_rank_mode',m); }catch(e){}
  document.querySelectorAll('#rank-mode-tog span').forEach(el=>el.classList.toggle('on',el.dataset.m===m));
  const w=document.getElementById('rank-table-wrap'); if(w) w.dataset.expanded='false';
  renderRankTable(window._allMatchesCache);
}
try{ window._rankMode=localStorage.getItem('ambm_rank_mode')==='skill'?'skill':'ci'; }catch(e){ window._rankMode='ci'; }

function _anSkillGradeHTML(opt){
  if(!opt) return '';
  const pass=_anPredicateFor(opt);
  const ms=(window._allMatchesCache||[]).filter(m=>m.status==='approved'&&pass(m));
  if(!ms.length) return '';
  const rows=_sgRowsFor(ms);
  if(!rows.length) return '';
  const me=myPlayerId();
  const lo=Math.min(44,...rows.map(r=>r.lo))-0.5, hi=Math.max(56,...rows.map(r=>r.hi))+0.5;
  const head=rows.slice(0,_SG_SHOW).map((r,i)=>_sgRowHTML(r,i,me,lo,hi)).join('');
  const rest=rows.slice(_SG_SHOW).map((r,i)=>_sgRowHTML(r,i+_SG_SHOW,me,lo,hi)).join('');
  const more=rest?`<div id="sg-more" style="display:none;">${rest}</div>
    <div style="display:flex;justify-content:center;padding:10px 0 2px;">
      <button class="sg-btn" onclick="const d=document.getElementById('sg-more');const open=d.style.display==='none';d.style.display=open?'':'none';this.textContent=open?'접기 ▴':'전체 보기 (${rows.length}명) ▾';">전체 보기 (${rows.length}명) ▾</button>
    </div>`:'';
  const last=ms.reduce((a,m)=>String(m.match_date)>a?String(m.match_date):a,'').slice(5,10).replace('-','/');
  const note=`숫자 = 보통 팀 상대 10판 중 이기는 판 수 · 베이지안 계층모형 · 적중률 ${_SG_ACC}% · ${_SG_MIN}경기 이상 · ${last} 기준`;
  return _anSecCard('<svg class="ic" aria-hidden="true"><use href="#i-chart"/></svg>실력 지표 <span class="sg-beta-tag" style="vertical-align:2px;margin-left:4px;">베타</span>', `<div class="sg-list">${head}${more}</div>`, note);
}
