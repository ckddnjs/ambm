/* ═══ 실력 등급(베타) — 분석 탭 시즌 MVP와 시즌 어워드 사이 카드 ═══
   데이터: skillgrade-data.js (window.SKILL_GRADE), tools/skill-grade/export_app.py로 생성.
   모형: 득점률 기반 베이지안 계층모형(월별 실력 + 파트너 궁합 + 계층 축소).
   등급: 보통(50%)보다 잘할 확률 S≥97.5% · A≥80% · B>20% · C>2.5% · D 나머지.
   현재 시즌이고 데이터의 시즌 번호가 같을 때만 그린다. */
const _SG_DESC={S:'보통보다 확실히 잘함',A:'보통보다 잘하는 편',B:'보통',C:'보통보다 못하는 편',D:'보통보다 확실히 못함'};
const _SG_CUT={S:'97.5% 이상',A:'80~97.5%',B:'20~80%',C:'2.5~20%',D:'2.5% 이하'};
const _SG_SHOW=10;

function _sgBadge(g){ return `<span class="sg-badge sg-${g}">${g}</span>`; }

function _sgRowHTML(r,i,me,lo,hi){
  const pos=v=>((v-lo)/(hi-lo)*100).toFixed(1);
  const left=pos(r.lo), width=(pos(r.hi)-pos(r.lo)).toFixed(1);
  return `<div class="sg-row${r.n===me?' me':''}" onclick="this.classList.toggle('open')">
    <span class="sg-no">${i+1}</span>
    <span class="sg-nm">${escHtml(r.n)}</span>
    <span class="sg-bar"><i class="sg-trk"></i><i class="sg-mid" style="left:${pos(50)}%"></i><i class="sg-rng sg-c${r.gr}" style="left:${left}%;width:${width}%"></i><i class="sg-dot sg-c${r.gr}" style="left:${pos(r.e)}%"></i></span>
    ${_sgBadge(r.gr)}
  </div>
  <div class="sg-det">보통 팀 상대 <b>10판 중 ${r.w10.toFixed(1)}승</b> · 실력 ${r.e.toFixed(1)}% (범위 ${r.lo.toFixed(1)}~${r.hi.toFixed(1)}) · 시즌 ${r.g}경기</div>`;
}

function _anSkillGradeHTML(opt){
  const D=window.SKILL_GRADE;
  if(!D||!Array.isArray(D.rows)||!opt||!opt.isCurrent) return '';
  if(Number(D.season)!==Number(window._currentSeason||0)) return '';
  const users=window._profilesCache||[];
  const ex=new Set(users.filter(u=>u.exclude_stats).map(u=>u.name));
  const rows=D.rows.filter(r=>!ex.has(r.n));
  if(!rows.length) return '';
  const meName=(users.find(u=>u.id===myPlayerId())||{}).name||'';
  const lo=Math.min(44,...rows.map(r=>r.lo))-0.5, hi=Math.max(56,...rows.map(r=>r.hi))+0.5;
  const cnt=g=>rows.filter(r=>r.gr===g).length;
  const sum=`<div class="sg-sum">${['S','A','B','C','D'].map(g=>`<div>${_sgBadge(g)}<b>${cnt(g)}</b></div>`).join('')}</div>`;
  const head=rows.slice(0,_SG_SHOW).map((r,i)=>_sgRowHTML(r,i,meName,lo,hi)).join('');
  const rest=rows.slice(_SG_SHOW).map((r,i)=>_sgRowHTML(r,i+_SG_SHOW,meName,lo,hi)).join('');
  const more=rest?`<div id="sg-more" style="display:none;">${rest}</div>
    <div style="display:flex;justify-content:center;padding:10px 0 2px;">
      <button class="sg-btn" onclick="const d=document.getElementById('sg-more');const open=d.style.display==='none';d.style.display=open?'':'none';this.textContent=open?'접기 ▴':'전체 보기 (${rows.length}명) ▾';">전체 보기 (${rows.length}명) ▾</button>
    </div>`:'';
  const inner=`<div class="sg-beta"><span class="sg-beta-tag">베타</span><span>실험 중인 기능이에요. 다음 경기 승패 적중률 <b>${D.acc}%</b>, 실력 차가 큰 경기만 보면 <b>${D.accTop}%</b>예요.</span></div>
    ${sum}
    <div class="sg-axis"><span style="left:0">점 = 지금 실력 · 선 = 범위</span><span style="right:0">점선 = 보통</span></div>
    <div class="sg-list">${head}${more}</div>
    <details class="sg-help"><summary>등급 기준과 읽는 법</summary>
      <div>${['S','A','B','C','D'].map(g=>`<div class="sg-help-row">${_sgBadge(g)}<span>${_SG_DESC[g]} <em>보통보다 잘할 확률 ${_SG_CUT[g]}</em></span></div>`).join('')}</div>
      <p>점수(득점 비율)로 실력을 계산하고, 파트너와 상대가 누구였는지를 빼서 개인 실력만 남겼어요. 경기가 적은 사람은 운일 수 있어서 보통 쪽으로 당겨서 계산해요.</p>
      <p>선의 길이는 얼마나 확실한지예요. 경기를 많이 할수록 짧아지고 등급이 확정돼요. 이름을 누르면 "보통 팀을 상대로 10판 중 몇 승"인지 나와요.</p>
      <p>적중률은 6~12월 ${D.accN}경기를 그 전날까지 기록만으로 예측해 잰 값이에요. 한 경기의 운이 커서 실력을 완벽히 알아도 약 ${D.accCeil}%가 한계예요.</p>
    </details>`;
  const note=`베이지안 계층모형 · 시즌${D.season} ${D.matches}경기 · ${D.minGames}경기 이상 · ${String(D.asOf).slice(5).replace('-','/')} 기준`;
  return _anSecCard('<svg class="ic" aria-hidden="true"><use href="#i-chart"/></svg>실력 등급 <span class="sg-beta-tag" style="vertical-align:2px;margin-left:4px;">베타</span>', inner, note);
}
