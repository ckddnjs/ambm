/* ═══ 실력 지표(베타) — 분석 탭 시즌 MVP와 시즌 어워드 사이 카드 ═══
   모형: 득점률 기반 베이지안 계층모형. 앱이 시즌 경기로 직접 계산한다(경기 승인 즉시 반영).
   y = logit(A팀 득점률) = Σ실력(A, 그 달) + 궁합(A짝) − Σ실력(B, 그 달) − 궁합(B짝) + 잡음
   실력: 처음 N(0,τ²), 달마다 N(0,δ²)씩 변함 / 궁합 N(0,κ²) / 잡음 N(0, s²·4/총득점)
   τ·δ·κ·s는 전체 경기로 미리 추정한 값(tools/skill-grade/bayes.py, 2026-12-06)을 고정해 쓴다.
   사후평균·분산은 경기 수 크기 행렬의 촐레스키 분해 한 번으로 정확히 구한다.
   오른쪽 숫자: 보통 팀을 상대로 10판 중 이기는 판 수. 점=추정 실력, 선=95% 범위. */
const _SG_PAR={tau:0.08750628,dl:0.0143731,ka:0.00247875,s:0.95046261};
const _SG_ORIGIN=[2026,5];   // 월 번호 0 = 2026-05 (첫 경기 달)
const _SG_ACC=61.4, _SG_MIN=10;
let _sgMemo={key:'',rows:null};

function _sgPhi(x){ // 표준정규 누적분포
  const t=1/(1+0.2316419*Math.abs(x)), d=0.3989422804*Math.exp(-x*x/2);
  const p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));
  return x>0?1-p:p;
}

function _sgCompute(matches){
  const P=_SG_PAR, users=window._profilesCache||[];
  const nameOf={}; users.forEach(u=>{ if(u.id) nameOf[u.id]=u.name; });
  const mon=d=>{const y=+d.slice(0,4), m=+d.slice(5,7); return (y-_SG_ORIGIN[0])*12+(m-_SG_ORIGIN[1]);};
  const key=(id,nm)=>id?id:'g:'+(nm||'?');
  const G=[];
  matches.forEach(m=>{
    const sa=+m.score_a, sb=+m.score_b, d=String(m.match_date||'').slice(0,10);
    if(!d||!(sa+sb>0)) return;
    const a=[key(m.a1_id,m.a1_name),key(m.a2_id,m.a2_name)], b=[key(m.b1_id,m.b1_name),key(m.b2_id,m.b2_name)];
    const sh=(sa+.5)/(sa+sb+1);
    G.push({t:mon(d),a,b,pa:[...a].sort().join('|'),pb:[...b].sort().join('|'),y:Math.log(sh/(1-sh)),n:sa+sb});
  });
  const N=G.length; if(!N) return [];
  const kT=(t,u)=>P.tau*P.tau+P.dl*P.dl*Math.min(t,u), ka2=P.ka*P.ka;
  // 공분산 C = XΣXᵀ + 잡음
  const C=new Float64Array(N*N);
  for(let i=0;i<N;i++){ const g=G[i];
    for(let j=i;j<N;j++){ const h=G[j]; let c=0;
      const k=kT(g.t,h.t);
      for(const p of g.a){ if(p===h.a[0]||p===h.a[1]) c+=k; if(p===h.b[0]||p===h.b[1]) c-=k; }
      for(const p of g.b){ if(p===h.a[0]||p===h.a[1]) c-=k; if(p===h.b[0]||p===h.b[1]) c+=k; }
      if(g.pa===h.pa) c+=ka2; if(g.pa===h.pb) c-=ka2; if(g.pb===h.pa) c-=ka2; if(g.pb===h.pb) c+=ka2;
      if(i===j) c+=P.s*P.s*4/g.n;
      C[i*N+j]=c; C[j*N+i]=c; } }
  // 촐레스키 C = L Lᵀ (아래삼각, 제자리)
  for(let j=0;j<N;j++){
    let d=C[j*N+j]; for(let k=0;k<j;k++) d-=C[j*N+k]*C[j*N+k];
    d=Math.sqrt(Math.max(d,1e-12)); C[j*N+j]=d;
    for(let i=j+1;i<N;i++){ let v=C[i*N+j]; for(let k=0;k<j;k++) v-=C[i*N+k]*C[j*N+k]; C[i*N+j]=v/d; } }
  const fsolve=b=>{ const z=new Float64Array(N); for(let i=0;i<N;i++){ let v=b[i]; for(let k=0;k<i;k++) v-=C[i*N+k]*z[k]; z[i]=v/C[i*N+i]; } return z; };
  const zy=fsolve(G.map(g=>g.y));
  const T=Math.max(...G.map(g=>g.t));
  const cnt={}; G.forEach(g=>[...g.a,...g.b].forEach(p=>cnt[p]=(cnt[p]||0)+1));
  const sg=P.s*Math.sqrt(4/40), sh=z=>100/(1+Math.exp(-z));
  const rows=[];
  Object.keys(cnt).forEach(p=>{
    if(p.startsWith('g:')||cnt[p]<_SG_MIN) return;
    const kv=G.map(g=>{ const k=P.tau*P.tau+P.dl*P.dl*g.t; return (g.a.includes(p)?k:0)-(g.b.includes(p)?k:0); });
    const z=fsolve(kv); let m=0,q=0; for(let i=0;i<N;i++){ m+=z[i]*zy[i]; q+=z[i]*z[i]; }
    const sd=Math.sqrt(Math.max(P.tau*P.tau+P.dl*P.dl*T-q,1e-12));
    rows.push({id:p,n:nameOf[p]||p,g:cnt[p],e:sh(m),lo:sh(m-1.96*sd),hi:sh(m+1.96*sd),w10:10*_sgPhi(m/sg)});
  });
  return rows.sort((x,y)=>y.e-x.e);
}

const _SG_SHOW=10;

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
