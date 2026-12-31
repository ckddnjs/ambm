/* ── ADMIN ── */
function renderAdminPage(){switchAdminTab(adminTab);}
function switchAdminTab(tab){
  adminTab=tab;
  // onclick 속성으로 탭 매칭 (인덱스 방식보다 안전)
  document.querySelectorAll('#page-admin .sub-tab').forEach(el=>{
    const m=el.getAttribute('onclick')?.match(/switchAdminTab\('(\w+)'\)/);
    el.classList.toggle('active', m&&m[1]===tab);
  });
  switch(tab){case 'pending':renderAdminPending();break;case 'members':renderAdminMembers();break;case 'logs':renderAdminLogs();break;case 'tournamentImport':renderAdminTournamentImport();break;case 'matchDelete':renderAdminMatchDelete();break;case 'craft':renderAdminCraft();break;case 'tradingHalt':renderAdminTradingHalt();break;case 'popupNotice':renderAdminPopupNotice();break;case 'seasonClose':renderAdminSeasonClose();break;}
}
// 이메일은 일반 조회가 막혀 있어 관리자 전용 RPC로 받아 붙인다 (2026-10-05)
async function _attachAdminEmails(list){
  if(!list||!list.length) return;
  const{data,error}=await sb.rpc('ambm_admin_profile_emails');
  if(error){console.warn('[admin] 이메일 조회 실패',error.message);return;}
  const map=new Map((data||[]).map(r=>[r.id,r.email]));
  list.forEach(u=>{u.email=map.get(u.id)||'';});
}
async function renderAdminPending(){
  const el=document.getElementById('admin-content');
  el.innerHTML=`<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:.82rem;">불러오는 중...</div>`;
  // 가입 대기 회원
  const{data:pendingUsers,error:e1}=await sb.from('profiles').select(PROFILE_COLS).eq('status','pending').order('created_at',{ascending:false});
  await _attachAdminEmails(pendingUsers);
  // 경기 승인 대기
  const{data:matches,error:e2}=await sb.from('matches').select('*').eq('status','pending').order('created_at',{ascending:false});

  if(e1||e2){
    el.innerHTML=`<div class="empty-state"><div class="empty-icon"><svg class="ic" aria-hidden="true"><use href="#i-alert"/></svg></div><div>불러오기 실패<br><span style="font-size:.72rem;color:var(--danger);">${(e1||e2)?.message||'오류'}</span></div></div>`;
    return;
  }

  let html='';

  // 가입 대기 회원 섹션
  if(pendingUsers&&pendingUsers.length){
    html+=`<div style="margin-bottom:16px;">
      <div style="font-size:.82rem;font-weight:700;color:var(--accent);margin-bottom:8px;"><svg class="ic" aria-hidden="true"><use href="#i-user"/></svg>가입 승인 대기 (${pendingUsers.length}명)</div>`;
    pendingUsers.forEach(u=>{
      html+=`<div class="card" style="margin-bottom:6px;padding:10px 12px;border-left:3px solid var(--accent);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div>
            <div style="font-weight:700;font-size:.9rem;">${escHtml(u.name)}</div>
            <div style="font-size:.75rem;color:var(--text-muted);">${u.email||'이메일없음'} · ${u.provider||'kakao'}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-success btn-sm" onclick="approveUser('${u.id}')"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>승인</button>
            <button class="btn btn-danger btn-sm" onclick="confirmDenyUser('${u.id}',this.dataset.name)" data-name="${escHtml(u.name)}"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>거절</button>
          </div>
        </div>
      </div>`;
    });
    html+=`</div>`;
  }

  // 점수지 묶음(MCP 등록) — 묶음 단위로 확인·승인
  const batches=new Map(), singles=[];
  (matches||[]).forEach(m=>{ if(m.import_batch_id){ if(!batches.has(m.import_batch_id)) batches.set(m.import_batch_id,[]); batches.get(m.import_batch_id).push(m); } else singles.push(m); });
  if(batches.size){
    html+=`<div style="font-size:.82rem;font-weight:700;color:var(--text-muted);margin-bottom:8px;">점수지 묶음 승인 대기 (${batches.size}묶음)</div>`;
    batches.forEach((rows,bid)=>{ html+=_pendingBatchHTML(bid,rows); });
  }

  // 경기 승인 대기 섹션 (낱개)
  if(singles.length){
    const matches=singles;
    html+=`<div style="font-size:.82rem;font-weight:700;color:var(--text-muted);margin:${batches.size?'14px':'0'} 0 8px;">🏸 경기 승인 대기 (${matches.length}건)</div>`;
    html+=`<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:8px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <input type="checkbox" id="chk-all-pending" onchange="toggleAllPending(this.checked)" style="width:16px;height:16px;cursor:pointer;">
        <span style="font-size:.82rem;color:var(--text-muted);">전체 선택</span>
      </div>
      <button onclick="bulkApprovePending()" class="btn btn-success btn-sm" id="btn-bulk-approve" style="display:none;"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>선택 일괄승인</button>
    </div>
    <div id="pending-cards">`;
    html+=matches.map(m=>`
      <div style="display:flex;align-items:flex-start;gap:8px;margin-bottom:4px;">
        <input type="checkbox" class="pending-chk" data-id="${m.id}" onchange="onPendingChkChange()" style="width:16px;height:16px;margin-top:14px;cursor:pointer;flex-shrink:0;">
        <div style="flex:1;">${matchCardHTML(m,true)}</div>
      </div>`).join('');
    html+=`</div>`;
  }

  if(!html) html=`<div class="empty-state"><div class="empty-icon"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg></div><div>모든 승인 완료</div></div>`;
  el.innerHTML=html;
}
function _pendingBatchHTML(bid,rows){
  rows=[...rows].sort((x,y)=>(x.sequence_no||0)-(y.sequence_no||0));
  const f=rows[0], players=new Set();
  rows.forEach(m=>[m.a1_name,m.a2_name,m.b1_name,m.b2_name].forEach(n=>n&&players.add(n)));
  const rounds=new Set(rows.map(m=>m.round_no).filter(Boolean)).size;
  const tr=rows.map(m=>{const aw=m.score_a>m.score_b;return `<tr>
      <td style="color:var(--text-muted);white-space:nowrap;">${m.round_no||'-'}R ${m.court_no||'-'}코트</td>
      <td style="text-align:right;${aw?'font-weight:700;':''}">${escHtml(m.a1_name)}·${escHtml(m.a2_name)}</td>
      <td style="text-align:center;white-space:nowrap;font-weight:700;">${m.score_a}:${m.score_b}</td>
      <td style="${aw?'':'font-weight:700;'}">${escHtml(m.b1_name)}·${escHtml(m.b2_name)}</td></tr>`;}).join('');
  return `<div class="card" style="margin-bottom:8px;padding:12px;border-left:3px solid var(--primary);">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
      <div style="min-width:0;">
        <div style="font-weight:700;font-size:.9rem;">${escHtml(f.match_date||'')} 점수지</div>
        <div style="font-size:.74rem;color:var(--text-muted);margin-top:2px;">등록 ${escHtml(f.submitter_name||'-')} · ${rows.length}경기 · ${players.size}명${rounds?` · ${rounds}라운드`:''}</div>
      </div>
      <div style="display:flex;gap:6px;flex-shrink:0;">
        <button class="btn btn-success btn-sm" onclick="approvePendingBatch('${bid}',${rows.length})"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>묶음 승인</button>
        <button class="btn btn-danger btn-sm" onclick="rejectPendingBatch('${bid}',${rows.length})"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>반려</button>
      </div>
    </div>
    <details style="margin-top:8px;"><summary style="font-size:.76rem;color:var(--primary);cursor:pointer;">경기 ${rows.length}개 펼쳐보기</summary>
      <div style="overflow-x:auto;margin-top:6px;"><table style="width:100%;border-collapse:collapse;font-size:.76rem;line-height:1.9;">${tr}</table></div>
    </details>
  </div>`;
}
async function _setBatchStatus(bid,upd,label){
  const{data,error}=await sb.from('matches').update(upd).eq('import_batch_id',bid).eq('status','pending').select('id');
  if(error){toast(label+' 실패: '+error.message,'error');return;}
  addLog(`점수지 묶음 ${label}: ${bid} (${data?.length||0}건)`,ME.id);
  toast(`${data?.length||0}경기 ${label} 완료`,label==='승인'?'success':'warning');
  renderAdminPending();
  if(currentPage==='feed') renderFeed();
}
function approvePendingBatch(bid,n){
  showConfirm({icon:'✅',title:`점수지 ${n}경기를 승인할까요?`,msg:'묶음의 대기 경기가 한꺼번에 승인되어 기록·랭킹에 반영됩니다.',okLabel:'묶음 승인',okClass:'btn-success',
    onOk:()=>{const now=nowISO();_setBatchStatus(bid,{status:'approved',approved_at:now,approved_by:ME.id,updated_at:now},'승인');}});
}
function rejectPendingBatch(bid,n){
  showConfirm({icon:'❌',title:`점수지 ${n}경기를 반려할까요?`,msg:'묶음 전체가 반려됩니다. 이 작업은 취소할 수 없습니다.',okLabel:'반려',okClass:'btn-danger',
    onOk:()=>_setBatchStatus(bid,{status:'rejected',updated_at:nowISO()},'반려')});
}
function toggleAllPending(checked){
  document.querySelectorAll('.pending-chk').forEach(c=>c.checked=checked);
  onPendingChkChange();
}
function onPendingChkChange(){
  const any=document.querySelectorAll('.pending-chk:checked').length>0;
  const btn=document.getElementById('btn-bulk-approve');
  if(btn) btn.style.display=any?'':'none';
}
async function bulkApprovePending(){
  const ids=[...document.querySelectorAll('.pending-chk:checked')].map(c=>c.dataset.id);
  if(!ids.length) return;
  if(!confirm(`${ids.length}건을 일괄 승인할까요?`)) return;
  const now=nowISO();
  await Promise.all(ids.map(id=>sb.from('matches').update({status:'approved',approved_at:now,approved_by:ME.id}).eq('id',id)));
  ids.forEach(id=>addLog(`경기 일괄승인: ${id}`,ME.id));
  toast(`${ids.length}건 승인 완료`,'success');
  renderAdminPending();
  if(currentPage==='feed') renderFeed();
}
async function renderAdminAll(){
  const el=document.getElementById('admin-content');
  el.innerHTML=`<div class="filter-row"><input class="form-input" type="search" id="adm-search" placeholder="검색..." oninput="filterAdminAll()" style="flex:2;"><select class="form-select" id="adm-type-f" onchange="filterAdminAll()"><option value="">전체 종목</option><option value="doubles">복식</option></select><select class="form-select" id="adm-stat-f" onchange="filterAdminAll()"><option value="">전체 상태</option><option value="pending">대기</option><option value="approved">승인</option><option value="rejected">반려</option></select></div><div id="adm-all-list"></div>`;
  const{data:matches}=await fetchAllRows(()=>sb.from('matches').select('*').order('created_at',{ascending:false}));
  el._allMatches=matches||[];filterAdminAll();
}
function filterAdminAll(){
  const el=document.getElementById('admin-content');let list=el._allMatches||[];
  const sq=(document.getElementById('adm-search')?.value||'').toLowerCase();
  const tf=document.getElementById('adm-type-f')?.value||'';
  const sf=document.getElementById('adm-stat-f')?.value||'';
  if(sq) list=list.filter(m=>[m.a1_name,m.a2_name,m.b1_name,m.b2_name,m.submitter_name].some(n=>(n||'').toLowerCase().includes(sq)));
  if(tf) list=list.filter(m=>m.match_type===tf);
  if(sf) list=list.filter(m=>m.status===sf);
  const wrap=document.getElementById('adm-all-list');
  if(wrap) wrap.innerHTML=list.map(m=>matchCardHTML(m,true)).join('')||`<div class="empty-state"><div class="empty-icon"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg></div><div>결과 없음</div></div>`;
}
async function renderAdminMembers(){
  const{data:users}=await sb.from('profiles').select(PROFILE_COLS).neq('status','linked').order('created_at',{ascending:false});
  await _attachAdminEmails(users);
  const el=document.getElementById('admin-content');
  // 비회원(이름만 있는) 경기 목록에서 이름 추출
  const{data:guestMatches}=await fetchAllRows(()=>sb.from('matches').select('a1_name,a2_name,b1_name,b2_name,a1_id,a2_id,b1_id,b2_id').eq('status','approved'));
  const memberNames=new Set((users||[]).map(u=>u.name));
  // id 미연결 슬롯은 전부 표시 — 회원과 동명이면 오히려 최우선 연계 대상(가입 후 과거 기록 미연결 케이스)
  const guestNames=new Set();
  (guestMatches||[]).forEach(m=>{
    [{n:m.a1_name,id:m.a1_id},{n:m.a2_name,id:m.a2_id},{n:m.b1_name,id:m.b1_id},{n:m.b2_name,id:m.b2_id}]
    .forEach(p=>{if(p.n&&!p.id) guestNames.add(p.n);});
  });
  const guestArr=[...guestNames].sort();
  const guestModeNames=await _loadGuestModeNames();

  // 회원 목록
  const memberSection=`<div class="flex-between mb-2"><span class="text-muted" style="font-size:.82rem;">총 ${(users||[]).length}명</span><span style="display:flex;gap:6px;"><button class="btn btn-ghost btn-sm" onclick="adminShrinkAvatars(this)">사진 용량 줄이기</button><button class="btn btn-primary btn-sm" onclick="openCreateUserModal()"><svg class="ic" aria-hidden="true"><use href="#i-plus"/></svg>계정 생성</button></span></div>`+
    (users||[]).map(u=>`<div class="card" style="margin-bottom:8px;padding:10px 12px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <div style="flex:1;min-width:0;">
          <div style="font-weight:700;font-size:.92rem;">${escHtml(u.name)}${u.role==='writer'?'<span class="admin-tag" style="background:rgba(92,107,192,.12);border-color:rgba(92,107,192,.3);color:#5C6BC0;">작성자</span>':u.role==='admin'?'<span class="admin-tag">ADMIN</span>':''} ${u.exclude_stats?'<span class="admin-tag" style="background:rgba(255,152,0,.12);border-color:rgba(255,152,0,.3);color:#E65100;">통계제외</span>':''} <span style="font-size:.72rem;color:${u.status==='approved'?'var(--primary)':u.status==='pending'?'var(--accent)':'var(--danger)'}">${u.status==='approved'?'승인':u.status==='pending'?'대기':'정지'}</span></div>
          <div style="font-size:.74rem;color:var(--text-muted);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${u.email||''}</div>
        </div>
        <div style="display:flex;flex-direction:row;gap:4px;flex-shrink:0;align-items:center;flex-wrap:wrap;justify-content:flex-end;">
          <button class="btn btn-ghost btn-xs" onclick="openEditUser('${u.id}','${escHtml(u.name)}','${u.gender||''}','${u.status}','${u.role}',${!!u.exclude_stats})"><svg class="ic" aria-hidden="true"><use href="#i-pencil"/></svg>수정</button>
          ${u.status==='pending'?`<button class="btn btn-success btn-xs" onclick="approveUser('${u.id}')"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>승인</button>`:''}
        </div>
      </div>
    </div>`).join('');

  // 비회원 관리 섹션 (회원 목록 아래) - 테이블 형태
  const approvedUsers=(users||[]).filter(u=>u.status==='approved');
  const memberOptHtml=approvedUsers.map(u=>`<option value="${u.id}|${escHtml(u.name)}">${escHtml(u.name)}</option>`).join('');

  const guestSection=guestArr.length?`
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
      <div style="font-size:.84rem;font-weight:700;color:var(--text);margin-bottom:10px;"><svg class="ic" aria-hidden="true"><use href="#i-ghost"/></svg>비회원 관리 <span style="font-size:.74rem;font-weight:400;color:var(--text-muted);">(${guestArr.length}명)</span></div>
      <div style="font-size:.72rem;color:var(--text-muted);margin-bottom:10px;line-height:1.6;">
        연계 버튼을 눌러 회원을 선택하면 해당 비회원의 경기 기록이 회원 이름으로 변경됩니다.<br>
        게스트모드 체크 시 경기 기록은 유지되지만 전체 랭킹에서 제외됩니다.
      </div>

      <!-- 2단 그리드 -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
        ${guestArr.map((nm)=>{
          const isGM=guestModeNames.has(nm);
          const hasMember=memberNames.has(nm);
          const safeId='gm-'+nm.replace(/[^a-zA-Z0-9가-힣]/g,'_');
          return `<div style="display:flex;align-items:center;gap:6px;background:var(--bg2);border:1px solid ${hasMember?'rgba(255,152,0,.45)':'var(--border)'};border-radius:8px;padding:6px 9px;">
            <div style="flex:1;min-width:0;">
              <div style="font-size:.81rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(nm)}</div>
              ${hasMember?'<div style="font-size:.62rem;color:#E65100;"><svg class="ic" aria-hidden="true"><use href="#i-alert"/></svg>동명 회원 존재 — 연계 필요</div>':isGM?'<div style="font-size:.62rem;color:#E65100;">랭킹제외</div>':''}
            </div>
            <label style="display:flex;align-items:center;gap:4px;cursor:pointer;flex-shrink:0;" title="랭킹 제외 (경기 기록은 유지)">
              <input type="checkbox" id="${safeId}" ${isGM?'checked':''} onchange="toggleGuestMode('${escHtml(nm)}',this.checked)"
                style="width:15px;height:15px;cursor:pointer;accent-color:var(--primary);">
              <span style="font-size:.65rem;color:var(--text-muted);white-space:nowrap;">랭킹<br>제외</span>
            </label>
            <button onclick="openLinkGuestModal('${escHtml(nm)}')"
              style="font-size:.7rem;padding:3px 8px;background:var(--primary);border:none;border-radius:5px;cursor:pointer;color:#fff;white-space:nowrap;font-family:inherit;font-weight:600;flex-shrink:0;">
              연계
            </button>
          </div>`;
        }).join('')}
      </div>
    </div>`:
    '<div style="margin-top:8px;font-size:.8rem;color:var(--text-muted);text-align:center;padding:8px 0;">비회원 기록 없음</div>';

  // 연계용 회원 선택 모달 HTML (동적으로 body에 삽입)
  if(!document.getElementById('modal-link-guest')){
    const modalEl=document.createElement('div');
    modalEl.id='modal-link-guest';
    modalEl.className='modal-overlay center';
    modalEl.innerHTML=`<div class="modal center-modal" style="max-width:340px;">
      <div class="modal-title"><svg class="ic" aria-hidden="true"><use href="#i-link"/></svg>기록 연계</div>
      <div style="font-size:.8rem;color:var(--text-muted);margin-bottom:12px;">
        <span id="link-guest-name" style="font-weight:700;color:var(--text);"></span>의 기록을 연계할 회원을 선택하세요.
      </div>
      <select class="form-select" id="link-guest-select" style="margin-bottom:16px;">
        <option value="">회원 선택...</option>
        ${memberOptHtml}
      </select>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="closeModal('modal-link-guest')">취소</button>
        <button class="btn btn-primary" onclick="confirmLinkGuest()">연계</button>
      </div>
    </div>`;
    document.body.appendChild(modalEl);
  } else {
    // 이미 있으면 셀렉트 옵션만 갱신
    const sel=document.getElementById('link-guest-select');
    if(sel) sel.innerHTML='<option value="">회원 선택...</option>'+memberOptHtml;
  }

  el.innerHTML=memberSection+guestSection;
}

// ── 게스트 모드: localStorage 기반 저장 (logs 테이블 UUID 타입 충돌 방지) ──
async function _loadGuestModeNames(){
  try{
    const raw=localStorage.getItem('guest_mode_names');
    if(raw) return new Set(JSON.parse(raw));
  }catch(e){}
  return new Set();
}
async function _saveGuestModeNames(names){
  try{ localStorage.setItem('guest_mode_names',JSON.stringify([...names])); }catch(e){}
}

async function toggleGuestMode(name, enabled){
  const names=await _loadGuestModeNames();
  if(enabled) names.add(name); else names.delete(name);
  await _saveGuestModeNames(names);
  toast(enabled?`"${name}" 게스트 모드 설정 (랭킹 제외)`:`"${name}" 랭킹 반영으로 변경`,'success');
  // 레이블 즉시 업데이트
  const safeId='gm-'+name.replace(/[^a-zA-Z0-9가-힣]/g,'_');
  const lbl=document.getElementById(safeId)?.closest('div')?.querySelector('span:last-child');
  if(lbl){ lbl.style.color=enabled?'#E65100':'var(--text-dim)'; lbl.innerHTML=enabled?'<svg class="ic" aria-hidden="true"><use href="#i-ghost"/></svg>랭킹 제외':'랭킹 반영'; }
}

// 비회원 기록을 기존 회원에 연계
// 연계 모달 열기
function openLinkGuestModal(guestName){
  window._linkGuestName=guestName;
  const nameEl=document.getElementById('link-guest-name');
  if(nameEl) nameEl.textContent=guestName;
  const sel=document.getElementById('link-guest-select');
  if(sel){
    sel.value='';
    // 동명 회원이 있으면 자동 선택 (가입 후 과거 기록 연계 케이스)
    const opt=[...sel.options].find(o=>o.value.split('|')[1]===guestName);
    if(opt) sel.value=opt.value;
  }
  openModal('modal-link-guest');
}

// 연계 확인
async function confirmLinkGuest(){
  const guestName=window._linkGuestName;
  if(!guestName){closeModal('modal-link-guest');return;}
  const sel=document.getElementById('link-guest-select');
  if(!sel||!sel.value){toast('회원을 선택하세요','error');return;}
  const [memberId,memberName]=sel.value.split('|');
  if(!memberId||!memberName){toast('회원 정보 오류','error');return;}
  closeModal('modal-link-guest');
  try{
    const cols=[
      {nameCol:'a1_name',idCol:'a1_id'},
      {nameCol:'a2_name',idCol:'a2_id'},
      {nameCol:'b1_name',idCol:'b1_id'},
      {nameCol:'b2_name',idCol:'b2_id'},
    ];
    let total=0;
    for(const {nameCol,idCol} of cols){
      const{data:rows}=await sb.from('matches').select('id').eq(nameCol,guestName).is(idCol,null);
      if(rows&&rows.length){
        await sb.from('matches').update({[idCol]:memberId,[nameCol]:memberName}).in('id',rows.map(r=>r.id));
        total+=rows.length;
      }
    }
    const gm=await _loadGuestModeNames(); gm.delete(guestName); await _saveGuestModeNames(gm);
    addLog(`비회원 연계: "${guestName}" → "${memberName}" (${total}건)`,ME.id);
    toast(`"${memberName}"에 ${total}건 연계 완료`,'success');
    renderAdminMembers();
  }catch(e){toast('연계 실패: '+e.message,'error');}
}



// ── 이름→ID 매핑: DB profiles 직접 조회 (항상 최신) ──
async function _ensureUserMap(){
  // 이미 로드됐어도 매번 갱신
  const{data:users}=await sb.from('profiles').select('id,name').eq('status','approved');
  window._bfUsersMap={};
  (users||[]).forEach(u=>{ window._bfUsersMap[u.id]={id:u.id,name:u.name,score:0}; });
}

function _nameToId(nm){
  if(!nm) return null;
  const map=window._bfUsersMap||{};
  const found=Object.values(map).find(u=>u.name===nm);
  return found?found.id:null;
}

// 저장된 경기 중 idCol이 null이지만 nameCol에 회원 이름이 있는 경우 → ID 채워넣기
async function _fixMatchIds(matchIds){
  if(!matchIds||!matchIds.length) return;
  const map=window._bfUsersMap||{};
  const nameMap={};
  Object.values(map).forEach(u=>{ nameMap[u.name]=u.id; });

  const cols=[
    {nameCol:'a1_name',idCol:'a1_id'},
    {nameCol:'a2_name',idCol:'a2_id'},
    {nameCol:'b1_name',idCol:'b1_id'},
    {nameCol:'b2_name',idCol:'b2_id'},
  ];
  for(const {nameCol,idCol} of cols){
    // 해당 id가 null인 경기만 가져오기
    const{data:rows}=await sb.from('matches')
      .select(`id,${nameCol}`)
      .in('id',matchIds)
      .is(idCol,null);
    if(!rows||!rows.length) continue;
    // 이름별 그룹핑 후 업데이트
    const byName={};
    rows.forEach(r=>{ const nm=r[nameCol]; if(nm&&nameMap[nm]){if(!byName[nm]) byName[nm]=[]; byName[nm].push(r.id);} });
    for(const [nm,ids] of Object.entries(byName)){
      await sb.from('matches').update({[idCol]:nameMap[nm]}).in('id',ids);
    }
  }
}

async function renderAdminBatch(){
  await _ensureUserMap();
  const el=document.getElementById('admin-content');
  el.innerHTML=`
    <div style="margin-bottom:12px;">
      <div style="font-size:.85rem;font-weight:700;margin-bottom:6px;"><svg class="ic" aria-hidden="true"><use href="#i-list"/></svg>경기 일괄 등록</div>
      <button onclick="document.getElementById('batch-photo-input').click()" class="btn btn-secondary" style="width:100%;margin-bottom:8px;"><svg class="ic" aria-hidden="true"><use href="#i-camera"/></svg>결과판 사진으로 인식 (AI)</button>
      <input type="file" id="batch-photo-input" accept="image/*" multiple style="display:none;" onchange="batchPhotoOcr(this)">
      <div id="batch-photo-status"></div>
      <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:10px;line-height:1.6;background:var(--bg2);padding:10px;border-radius:8px;">
        <b>형식:</b> <code>날짜 A선수1 A선수2 A점수:B점수 B선수1 B선수2</code><br>
        (한 줄에 경기 1개, 날짜 생략 시 오늘 날짜 사용)<br>
        예시:<br>
        <code>26-03-08 김민수 강민지 25:23 김민철 감민처</code><br>
        <code>김민수 강민지 24:23 김민철 감민처</code>
      </div>
      <textarea id="batch-input" placeholder="여기에 경기 데이터를 붙여넣으세요..."
        style="width:100%;min-height:160px;box-sizing:border-box;background:var(--bg2);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:10px;font-size:.82rem;font-family:monospace;resize:vertical;"></textarea>
    </div>
    <button onclick="batchParsePreview()" class="btn btn-primary" style="width:100%;margin-bottom:10px;"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg>파싱 미리보기</button>
    <div id="batch-preview"></div>`;
}

/* ── 결과판 사진 → Gemini 판독 → 텍스트란 자동 채움 ── */
async function batchPhotoOcr(input){
  const files=[...(input.files||[])].slice(0,3);
  input.value='';
  if(!files.length) return;
  const st=document.getElementById('batch-photo-status');
  const setSt=(html)=>{if(st)st.innerHTML=html;};
  try{
    setSt(`<div style="font-size:.78rem;color:var(--text-muted);padding:6px 2px;"><svg class="ic" aria-hidden="true"><use href="#i-refresh"/></svg>사진 ${files.length}장 압축 중...</div>`);
    const images=[];
    for(const f of files) images.push({b64:await _photoToB64(f,1800,0.85),mime:'image/jpeg'});
    setSt(`<div style="font-size:.78rem;color:var(--text-muted);padding:6px 2px;">🤖 AI가 결과판 ${files.length}장을 읽는 중... (20~60초)</div>`);
    const session=await sb.auth.getSession();
    const token=session.data.session?.access_token;
    if(!token){toast('로그인 세션 없음','error');setSt('');return;}
    const res=await fetch('/api/admin/photo-ocr',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
      body:JSON.stringify({images})
    });
    const json=await res.json();
    if(!res.ok||!json.ok){toast('판독 실패: '+(json.error||res.status),'error');setSt('');return;}
    if(!json.matches.length){toast('사진에서 경기를 찾지 못했어요','error');setSt('');return;}
    // 라운드·코트 순 정렬 → 기존 파서 형식으로 변환
    const ms=json.matches.slice().sort((x,y)=>(x.r-y.r)||(x.c-y.c));
    const lines=ms.map(m=>`${m.a.join(' ')} ${m.sa}:${m.sb} ${m.b.join(' ')}`);
    const ta=document.getElementById('batch-input');
    if(ta) ta.value=lines.join('\n');
    // 불확실 이름 요약 (명단·게스트 어디에도 확신 없던 이름)
    window._batchGuests=json.guests||[];   // 편집 그리드 이름 색상용
    const unsure=[...new Set(ms.flatMap(m=>m.unsure||[]))];
    const memberSet=new Set(Object.values(window._bfUsersMap||{}).map(u=>u.name));
    const guestSet=new Set(json.guests||[]);
    const tagName=n=>memberSet.has(n)?null:(guestSet.has(n)?`${n}(기존 게스트)`:`${n}(신규? 확인 필요)`);
    const flagged=unsure.map(tagName).filter(Boolean);
    setSt(`<div style="font-size:.78rem;line-height:1.6;background:rgba(255,193,7,.08);border:1px solid rgba(255,193,7,.35);border-radius:8px;padding:8px 10px;margin-bottom:8px;">
      ✅ ${ms.length}경기 인식 완료${json.dropped?` (사진 간 중복 ${json.dropped}건 제거)`:''} — 아래 미리보기에서 확인 후 등록하세요.<br>
      ${flagged.length?`⚠️ <b>확인 필요:</b> ${flagged.join(', ')}<br><span style="color:var(--text-muted);">오타면 텍스트에서 수정, 게스트가 맞으면 그대로 두세요 (이름만 저장되고 나중에 게스트연결 가능)</span>`:'모든 이름이 명단과 매칭됐어요.'}
    </div>`);
    batchParsePreview();
  }catch(e){
    toast('오류: '+e.message,'error');setSt('');
  }
}

function _photoToB64(file,maxDim,quality){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const url=URL.createObjectURL(file);
    img.onload=()=>{
      try{
        const scale=Math.min(1,maxDim/Math.max(img.width,img.height));
        const w=Math.round(img.width*scale),h=Math.round(img.height*scale);
        const cv=document.createElement('canvas');cv.width=w;cv.height=h;
        cv.getContext('2d').drawImage(img,0,0,w,h);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/jpeg',quality).split(',')[1]);
      }catch(e){reject(e);}
    };
    img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('이미지 로드 실패'));};
    img.src=url;
  });
}

async function batchParsePreview(){
  if(!window._bfUsersMap||!Object.keys(window._bfUsersMap).length) await _ensureUserMap();   // 그리드 이름 색상·자동완성용
  const raw=document.getElementById('batch-input')?.value||'';
  const lines=raw.split('\n').map(l=>l.trim()).filter(l=>l);
  const today=new Date().toISOString().slice(0,10);
  const results=[];
  const errors=[];
  lines.forEach((line,li)=>{
    try{
      const parsed=_batchParseLine(line,today);
      if(parsed) results.push(parsed);
      else errors.push({line:li+1,text:line,reason:'파싱 실패'});
    }catch(e){
      errors.push({line:li+1,text:line,reason:e.message});
    }
  });
  const wrap=document.getElementById('batch-preview');
  if(!wrap) return;
  if(!results.length&&!errors.length){wrap.innerHTML='<div style="color:var(--text-muted);font-size:.82rem;">내용을 입력하세요</div>';return;}
  let errHtml='';
  if(errors.length){
    errHtml+=`<div style="font-size:.82rem;font-weight:700;margin:10px 0 6px;color:var(--danger);"><svg class="ic" aria-hidden="true"><use href="#i-alert"/></svg>파싱 실패 ${errors.length}건</div>`;
    errors.forEach(e=>{
      errHtml+=`<div style="font-size:.78rem;color:var(--danger);padding:4px 8px;background:rgba(255,82,82,.08);border-radius:6px;margin-bottom:4px;">${e.line}번줄: ${e.text} → ${e.reason}</div>`;
    });
  }
  if(results.length) _batchRenderGrid(results,errHtml);
  else wrap.innerHTML=errHtml;
}

/* ── 일괄등록 편집 그리드: 경기별 카드에서 이름·점수 직접 수정 ── */
function _bmNameColor(v){
  if(!v) return 'var(--border)';
  const members=window._bmMemberSet||new Set();
  if(members.has(v)) return 'var(--border)';
  if((window._batchGuests||[]).includes(v)) return '#FFC107';   // 기존 게스트
  return 'var(--danger)';                                        // 명단에 없음
}
function _bmNameMark(inp){ inp.style.borderColor=_bmNameColor(inp.value.trim()); }
function _bmScoreMark(i){
  const sa=+document.getElementById(`bm-sa-${i}`)?.value||0;
  const sb=+document.getElementById(`bm-sb-${i}`)?.value||0;
  const dim=(ids,on)=>ids.forEach(s=>{const el=document.getElementById(`bm-${s}-${i}`);if(el)el.style.opacity=on?'1':'.5';});
  dim(['a1','a2','sa'],sa>=sb);
  dim(['b1','b2','sb'],sb>=sa);
}
function _bmNameInp(i,slot,val){
  const c=_bmNameColor(val||'');
  return `<input id="bm-${slot}-${i}" list="bm-names" value="${(val||'').replace(/"/g,'&quot;')}" placeholder="이름"
    oninput="_bmNameMark(this)" autocomplete="off"
    style="flex:1;min-width:0;box-sizing:border-box;background:var(--bg3);color:var(--text);border:1.5px solid ${c};border-radius:7px;padding:9px 1px;font-size:.78rem;text-align:center;">`;
}
function _bmRowHtml(i,r){
  const sc=(slot,val)=>`<input id="bm-${slot}-${i}" type="number" inputmode="numeric" value="${val}" oninput="_bmScoreMark(${i})"
    style="width:32px;flex-shrink:0;box-sizing:border-box;background:var(--bg3);color:var(--primary);font-weight:700;border:1.5px solid var(--border);border-radius:7px;padding:9px 0;font-size:.8rem;text-align:center;-moz-appearance:textfield;">`;
  return `<div id="bmr-${i}" data-date="${r.match_date}" style="display:flex;gap:3px;align-items:center;background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:6px 4px 6px 6px;">
    ${_bmNameInp(i,'a1',r.a1_name)}${_bmNameInp(i,'a2',r.a2_name)}${sc('sa',r.score_a)}${sc('sb',r.score_b)}${_bmNameInp(i,'b1',r.b1_name)}${_bmNameInp(i,'b2',r.b2_name)}
    <button onclick="_bmDel(${i})" style="background:none;border:none;color:var(--text-muted);font-size:.85rem;cursor:pointer;padding:2px 1px;line-height:1;flex-shrink:0;">✕</button>
  </div>`;
}
function _batchRenderGrid(records,extraHtml){
  const wrap=document.getElementById('batch-preview');
  if(!wrap) return;
  window._bmMemberSet=new Set(Object.values(window._bfUsersMap||{}).map(u=>u.name));
  const names=[...new Set([...window._bmMemberSet,...(window._batchGuests||[])])].sort();
  const date0=records[0]?.match_date||new Date().toISOString().slice(0,10);
  window._bmN=records.length;
  wrap.innerHTML=`
    <style>#bm-rows input[type=number]::-webkit-outer-spin-button,#bm-rows input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none;margin:0;}</style>
    <datalist id="bm-names">${names.map(n=>`<option value="${n}">`).join('')}</datalist>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
      <div style="font-size:.82rem;font-weight:700;color:var(--primary);">✏️ ${records.length}경기 — 탭해서 수정</div>
      <input id="bm-date" type="date" value="${date0}" onchange="document.querySelectorAll('[id^=bmr-]').forEach(el=>el.dataset.date=this.value)"
        style="background:var(--bg2);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:6px 8px;font-size:.78rem;">
    </div>
    <div style="font-size:.7rem;color:var(--text-muted);margin-bottom:8px;">이름 테두리: <span style="color:#FFC107;">노랑</span>=게스트 · <span style="color:var(--danger);">빨강</span>=명단에 없음(오타 확인) · 진한 팀=승리</div>
    <div id="bm-rows" style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">
      ${records.map((r,i)=>_bmRowHtml(i,r)).join('')}
    </div>
    <button onclick="_bmAddRow()" class="btn btn-ghost" style="width:100%;margin-bottom:8px;border:1px dashed var(--border);color:var(--text-muted);">＋ 경기 추가</button>
    <button onclick="_batchGridSubmit()" class="btn btn-primary" style="width:100%;margin-bottom:12px;"><svg class="ic" aria-hidden="true"><use href="#i-send"/></svg>일괄 등록</button>
    ${extraHtml||''}`;
  records.forEach((_,i)=>_bmScoreMark(i));
}
function _bmDel(i){
  const el=document.getElementById(`bmr-${i}`);
  if(el){el.style.display='none';el.dataset.del='1';}
}
function _bmAddRow(){
  const rows=document.getElementById('bm-rows');
  if(!rows) return;
  const i=window._bmN++;
  const date=document.getElementById('bm-date')?.value||new Date().toISOString().slice(0,10);
  rows.insertAdjacentHTML('beforeend',_bmRowHtml(i,{match_date:date,a1_name:'',a2_name:'',b1_name:'',b2_name:'',score_a:'',score_b:''}));
}
function _batchGridSubmit(){
  const records=[];const problems=[];
  document.querySelectorAll('[id^=bmr-]').forEach(el=>{
    if(el.dataset.del==='1'||el.style.display==='none') return;
    const i=el.id.replace('bmr-','');
    const v=s=>document.getElementById(`bm-${s}-${i}`)?.value.trim()||'';
    const a1=v('a1'),a2=v('a2'),b1=v('b1'),b2=v('b2');
    const sa=parseInt(v('sa'),10),sb=parseInt(v('sb'),10);
    if(!a1&&!a2&&!b1&&!b2&&isNaN(sa)&&isNaN(sb)) return;   // 완전 빈 행 무시
    const no=records.length+1;
    if(!a1||!b1){problems.push(`${no}번째: 각 팀 최소 1명 필요`);return;}
    if(isNaN(sa)||isNaN(sb)){problems.push(`${no}번째: 점수 입력 필요`);return;}
    if(sa===sb){problems.push(`${no}번째: 동점 불가`);return;}
    records.push({
      match_date:el.dataset.date||new Date().toISOString().slice(0,10),
      match_type:'doubles',
      a1_name:a1||null,a1_id:_nameToId(a1),
      a2_name:a2||null,a2_id:_nameToId(a2),
      b1_name:b1||null,b1_id:_nameToId(b1),
      b2_name:b2||null,b2_id:_nameToId(b2),
      score_a:sa,score_b:sb,
      status:'approved',source:'batch'
    });
  });
  if(problems.length){toast(problems[0],'error');return;}
  if(!records.length){toast('등록할 경기가 없어요','error');return;}
  window._batchParsed=records;
  batchSubmit();
}

function _batchParseLine(line, today){
  // 토큰 분리
  const tokens=line.trim().split(/\s+/);
  if(tokens.length<4) throw new Error('토큰 부족 (최소 4개)');
  
  let idx=0;
  let match_date=today;
  
  // 날짜 감지: YY-MM-DD 또는 YYYY-MM-DD
  if(/^\d{2,4}-\d{1,2}-\d{1,2}$/.test(tokens[0])){
    const parts=tokens[0].split('-');
    const yy=parts[0].length===2?'20'+parts[0]:parts[0];
    const mm=parts[1].padStart(2,'0');
    const dd=parts[2].padStart(2,'0');
    match_date=`${yy}-${mm}-${dd}`;
    idx=1;
  }
  
  const remaining=tokens.slice(idx);
  // 점수 찾기: X:Y 형식
  const scoreIdx=remaining.findIndex(t=>/^\d+:\d+$/.test(t));
  if(scoreIdx<0) throw new Error('점수(X:Y) 없음');
  if(scoreIdx<1) throw new Error('A팀 선수 없음');
  
  const aNames=remaining.slice(0,scoreIdx);
  const scoreStr=remaining[scoreIdx];
  const bNames=remaining.slice(scoreIdx+1);
  
  if(bNames.length<1) throw new Error('B팀 선수 없음');
  
  const [sa,sb]=scoreStr.split(':').map(Number);
  if(isNaN(sa)||isNaN(sb)) throw new Error('점수 숫자 오류');
  if(sa===sb) throw new Error('동점 불가');
  
  
  // 이름 → ID 매핑 (공통 함수 사용 - batchSubmit에서 _ensureUserMap 후 _fixMatchIds로 후처리)
  return {
    match_date,
    match_type:'doubles',
    a1_name:aNames[0]||null, a1_id:_nameToId(aNames[0]),
    a2_name:aNames[1]||null, a2_id:_nameToId(aNames[1]),
    b1_name:bNames[0]||null, b1_id:_nameToId(bNames[0]),
    b2_name:bNames[1]||null, b2_id:_nameToId(bNames[1]),
    score_a:sa, score_b:sb,
    status:'approved',
    source:'batch'
  };
}

async function batchSubmit(){
  const records=window._batchParsed||[];
  if(!records.length){toast('등록할 데이터 없음','error');return;}
  const btn=document.querySelector('#batch-preview .btn-primary');
  if(btn){btn.disabled=true;btn.textContent='등록 중...';}
  // 최신 회원 맵 로드 후 ID 재매핑
  await _ensureUserMap();
  const now=new Date().toISOString();
  const inserts=records.map(r=>{
    const{source,...rest}=r;
    // ID 재매핑
    return {
      ...rest,
      a1_id:rest.a1_id||_nameToId(rest.a1_name),
      a2_id:rest.a2_id||_nameToId(rest.a2_name),
      b1_id:rest.b1_id||_nameToId(rest.b1_name),
      b2_id:rest.b2_id||_nameToId(rest.b2_name),
      approved_by:ME.id, approved_at:now, created_at:now
    };
  });
  const{data:inserted,error}=await sb.from('matches').insert(inserts).select('id');
  if(error){
    toast('등록 실패: '+error.message,'error');
    if(btn){btn.disabled=false;btn.textContent=`${records.length}건 일괄 등록`;}
    return;
  }
  // null ID가 남아있을 경우 이름으로 후처리
  if(inserted?.length) await _fixMatchIds(inserted.map(r=>r.id));
  addLog(`일괄 등록 ${records.length}건`,ME.id);
  toast(`${records.length}건 등록 완료`,'success');
  window._batchParsed=[];
  document.getElementById('batch-input').value='';
  document.getElementById('batch-preview').innerHTML='';
  renderAdminBatch();
}


// ══════════════════════════════════════════════
//  대회 일괄 데이터 입력 (관리자 전용)
//  컬럼: 구분|날짜|선수A|선수B|점수1|점수2|선수C|선수D|단계|슬롯|라운드|BYE
// ══════════════════════════════════════════════

function renderAdminTournamentImport(){
  const el=document.getElementById('admin-content');
  if(!el) return;
  el.innerHTML=`
  <div style="margin-bottom:12px;">
    <div style="font-size:.88rem;font-weight:700;margin-bottom:6px;"><svg class="ic" aria-hidden="true"><use href="#i-trophy"/></svg>대회 경기 일괄 입력</div>
    <div style="font-size:.76rem;color:var(--text-muted);background:var(--bg2);border-radius:8px;padding:10px 12px;margin-bottom:10px;line-height:1.7;">
      엑셀에서 <b>탭 구분 텍스트</b>를 복사해서 붙여넣으세요.<br>
      <b>컬럼 순서:</b> 구분 · 날짜 · 선수A · 선수B · 점수1 · 점수2 · 선수C · 선수D · 단계 · 슬롯 · 라운드 · BYE<br>
      <b>구분:</b> 개인 / 듀오 / 팀전 &nbsp;|&nbsp; <b>단계:</b> 리그 / 8강 / 4강 / 결승 &nbsp;|&nbsp; <b>슬롯:</b> A조, E1~E4, F1~F2, T<br>
      <b>부전승(BYE):</b> 마지막 컬럼에 BYE 입력 시 자동 처리
    </div>
    <div style="display:flex;gap:8px;margin-bottom:8px;align-items:center;">
      <div style="font-size:.8rem;color:var(--text-muted);">대회명</div>
      <input id="ti-name" class="form-input" placeholder="예) 새벽민턴 3월 오픈" style="flex:1;font-size:.82rem;padding:6px 10px;">
    </div>
    <textarea id="ti-raw" placeholder="여기에 엑셀 데이터를 붙여넣으세요..."
      style="width:100%;min-height:200px;box-sizing:border-box;background:var(--bg2);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:10px;font-size:.78rem;font-family:monospace;resize:vertical;"></textarea>
  </div>
  <button onclick="tiParsePreview()" class="btn btn-primary" style="width:100%;margin-bottom:10px;"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg>미리보기</button>
  <div id="ti-preview"></div>`;
}

function tiParsePreview(){
  const raw=(document.getElementById('ti-raw')?.value||'').trim();
  if(!raw){toast('데이터를 입력하세요','error');return;}
  const lines=raw.split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('구분'));
  const result=_tiParseAll(lines);
  window._tiParsed=result;
  _tiRenderPreview(result);
}

function _tiParseAll(lines){
  // 결과 구조
  const out={
    type:null,     // individual|duo|team
    date:null,
    league:[],     // 조별 리그 [{gi,slot,row}]
    knockout:[],   // 본선 [{round,slot,row}]
    team:[],       // 팀전 라운드별
    errors:[]
  };
  lines.forEach((line,li)=>{
    try{
      const cols=line.split('\t').map(s=>s.trim());
      if(cols.length<6) return; // 빈 줄 무시
      const [kind,date,pA,pB,s1raw,s2raw,pC,pD,stage,slot,round,byeFlag]=cols;
      if(!kind) return;

      // 종목 감지
      const kindN=kind.trim();
      if(!out.type){
        if(kindN==='개인') out.type='individual';
        else if(kindN==='듀오') out.type='duo';
        else if(kindN==='팀전') out.type='team';
      }
      // 날짜
      if(date&&!out.date){
        const parts=date.split('-');
        if(parts.length===3){
          const yy=parts[0].length===2?'20'+parts[0]:parts[0];
          out.date=`${yy}-${parts[1].padStart(2,'0')}-${parts[2].padStart(2,'0')}`;
        }
      }
      // 부전승
      const isBye=(byeFlag||'').toUpperCase()==='BYE';
      // 점수
      const s1=parseInt(s1raw), s2=parseInt(s2raw);
      const hasScore=!isNaN(s1)&&!isNaN(s2);

      const row={pA:pA||'',pB:pB||'',pC:pC||'',pD:pD||'',s1:hasScore?s1:null,s2:hasScore?s2:null,isBye,slot:slot||'',round:round||''};

      const stageN=(stage||'').trim();
      if(stageN==='리그') out.league.push(row);
      else if(['8강','4강','결승'].includes(stageN)) out.knockout.push({...row,stage:stageN});
      else if(kindN==='팀전') out.team.push({...row,round:round||''});
    }catch(e){
      out.errors.push({line:li+1,text:line,reason:e.message});
    }
  });
  return out;
}

function _tiRenderPreview(result){
  const wrap=document.getElementById('ti-preview');
  if(!wrap) return;
  const typeLabel={individual:'👤 개인전',duo:'👥 듀오전',team:'🚩 팀전'};
  let html=`<div style="background:var(--bg2);border-radius:10px;padding:12px;margin-bottom:10px;">`;
  html+=`<div style="font-weight:700;font-size:.85rem;margin-bottom:8px;">${typeLabel[result.type]||'종목 미감지'} · 날짜: ${result.date||'미감지'}</div>`;

  // 조별 리그
  if(result.league.length){
    // 슬롯별 그룹핑
    const bySlot={};
    result.league.forEach(r=>{
      const k=r.slot||'?';
      if(!bySlot[k]) bySlot[k]=[];
      bySlot[k].push(r);
    });
    html+=`<div style="font-size:.82rem;font-weight:700;color:var(--primary);margin-bottom:6px;"><svg class="ic" aria-hidden="true"><use href="#i-list"/></svg>조별 리그 (${result.league.length}경기)</div>`;
    Object.entries(bySlot).forEach(([slot,rows])=>{
      html+=`<div style="margin-bottom:8px;"><div style="font-size:.78rem;font-weight:700;color:var(--text-muted);margin-bottom:4px;">${slot}</div>`;
      rows.forEach(r=>{
        if(r.isBye) html+=`<div style="font-size:.76rem;padding:3px 6px;color:var(--warn);">🟡 부전승: ${r.pA}${r.pB?' / '+r.pB:''}</div>`;
        else html+=`<div style="font-size:.76rem;padding:3px 6px;display:flex;gap:8px;"><span>${r.pA}${r.pB?' / '+r.pB:''}</span><b style="color:var(--primary);">${r.s1??'?'}:${r.s2??'?'}</b><span>${r.pC}${r.pD?' / '+r.pD:''}</span></div>`;
      });
      html+=`</div>`;
    });
  }

  // 본선
  if(result.knockout.length){
    html+=`<div style="font-size:.82rem;font-weight:700;color:var(--info);margin-bottom:6px;margin-top:8px;"><svg class="ic" aria-hidden="true"><use href="#i-trophy"/></svg>본선 토너먼트 (${result.knockout.length}경기)</div>`;
    const stageOrder=['8강','4강','결승'];
    stageOrder.forEach(st=>{
      const rows=result.knockout.filter(r=>r.stage===st);
      if(!rows.length) return;
      html+=`<div style="font-size:.78rem;font-weight:700;color:var(--text-muted);margin-bottom:4px;">${st}</div>`;
      rows.forEach(r=>{
        if(r.isBye) html+=`<div style="font-size:.76rem;padding:3px 6px;color:var(--warn);">🟡 부전승(${r.slot}): ${r.pA}${r.pB?' / '+r.pB:''}</div>`;
        else html+=`<div style="font-size:.76rem;padding:3px 6px;display:flex;gap:8px;"><span style="min-width:60px;">[${r.slot}]</span><span>${r.pA}${r.pB?' / '+r.pB:''}</span><b style="color:var(--primary);">${r.s1??'?'}:${r.s2??'?'}</b><span>${r.pC}${r.pD?' / '+r.pD:''}</span></div>`;
      });
    });
  }

  // 팀전
  if(result.team.length){
    html+=`<div style="font-size:.82rem;font-weight:700;color:var(--warn);margin-bottom:6px;margin-top:8px;"><svg class="ic" aria-hidden="true"><use href="#i-flag"/></svg>팀전 (${result.team.length}경기)</div>`;
    result.team.forEach(r=>{
      html+=`<div style="font-size:.76rem;padding:3px 6px;display:flex;gap:8px;"><span style="min-width:32px;color:var(--text-muted);">${r.round}</span><span>${r.pA}${r.pB?' / '+r.pB:''}</span><b style="color:var(--primary);">${r.s1??'?'}:${r.s2??'?'}</b><span>${r.pC}${r.pD?' / '+r.pD:''}</span></div>`;
    });
  }

  if(result.errors.length){
    html+=`<div style="font-size:.78rem;color:var(--danger);margin-top:8px;">${result.errors.length}줄 파싱 오류</div>`;
    result.errors.forEach(e=>html+=`<div style="font-size:.72rem;color:var(--danger);padding:2px 0;">${e.line}번줄: ${e.reason}</div>`);
  }
  html+=`</div>`;

  const total=result.league.length+result.knockout.length+result.team.length;
  if(total>0){
    html+=`<button onclick="tiSubmit()" class="btn btn-primary" style="width:100%;margin-bottom:8px;">${total}경기 대회 생성 + 경기내역 등록</button>`;
  }
  wrap.innerHTML=html;
}

async function tiSubmit(){
  const result=window._tiParsed;
  if(!result) return;
  const nameInput=document.getElementById('ti-name');
  const name=(nameInput?.value||'').trim()||(result.date?result.date+' 대회':'대회');
  const btn=document.querySelector('#ti-preview .btn-primary');
  if(btn){btn.disabled=true;btn.textContent='등록 중...';}
  try{
    // 1. bracket_tournament 생성
    const typeMap={'개인전':'individual','듀오전':'duo','팀전':'team'};
    const tType=result.type||'individual';
    const bracket=_tiBuildBracket(result);
    // groups 컬럼에 모든 데이터 통합 저장 (knockout, rounds, teams 포함)
    const bracketData={
      groups: bracket.groups,
      knockout: bracket.knockout,
      rounds: bracket.rounds,
      teams: bracket.teams||[]
    };
    const{data:bt,error:btErr}=await sb.from('bracket_tournaments').insert({
      name,
      match_date:result.date||new Date().toISOString().slice(0,10),
      status: (result.knockout.length>0)?'done':'league',
      tournament_type:tType,
      rounds:JSON.stringify(bracket.rounds),
      groups:JSON.stringify(bracketData),
      created_by:ME.id
    }).select().single();
    if(btErr) throw new Error('대회 생성 실패: '+btErr.message);

    // 2. 경기내역 일괄 등록 (matches 테이블)
    // 최신 회원 맵 로드 후 ID 재매핑
    await _ensureUserMap();
    const matchRecords=_tiExtractMatches(result);
    if(matchRecords.length){
      const now=new Date().toISOString();
      const inserts=matchRecords.map(r=>({
        ...r,
        // ID 재매핑 (이름으로 찾기)
        a1_id:r.a1_id||_nameToId(r.a1_name),
        a2_id:r.a2_id||_nameToId(r.a2_name),
        b1_id:r.b1_id||_nameToId(r.b1_name),
        b2_id:r.b2_id||_nameToId(r.b2_name),
        approved_by:ME.id,approved_at:now,created_at:now,status:'approved'
      }));
      const{data:inserted,error:mErr}=await sb.from('matches').insert(inserts).select('id');
      if(mErr) console.warn('경기내역 등록 부분실패:',mErr.message);
      // null ID 후처리
      if(inserted?.length) await _fixMatchIds(inserted.map(r=>r.id));
    }

    addLog(`대회 일괄 입력: ${name} (${matchRecords.length}경기)`,ME.id);
    toast(`대회 생성 완료! (경기 ${matchRecords.length}건 등록)`,'success');
    window._tiParsed=null;
    document.getElementById('ti-raw').value='';
    document.getElementById('ti-preview').innerHTML='';
    if(nameInput) nameInput.value='';
    // 대회 탭으로 이동
    setTimeout(()=>navigateTo('tournament'),600);
  }catch(e){
    toast(e.message,'error');
    if(btn){btn.disabled=false;btn.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-plus"/></svg>대회 생성 + 경기내역 등록';}
  }
}

function _tiBuildBracket(result){
  // groups: 조별 리그 데이터 구조화
  const isIndividual=result.type==='individual';
  const isDuo=result.type==='duo';

  // 슬롯별 조별 리그 그룹핑
  const bySlot={};
  result.league.forEach(r=>{
    const k=r.slot||'A조';
    if(!bySlot[k]) bySlot[k]=[];
    bySlot[k].push(r);
  });

  const groups=Object.entries(bySlot).map(([slot,rows])=>{
    // 선수/팀 목록 수집
    const playerSet={};
    rows.forEach(r=>{
      if(!r.isBye){
        // 팀 A
        const ka=r.pA+(isDuo&&r.pB?'/'+r.pB:'');
        if(!playerSet[ka]) playerSet[ka]={name:r.pA,p2_name:r.pB||null,id:ka,p1_id:ka};
        // 팀 B
        const kc=r.pC+(isDuo&&r.pD?'/'+r.pD:'');
        if(!playerSet[kc]) playerSet[kc]={name:r.pC,p2_name:r.pD||null,id:kc,p1_id:kc};
      }
    });
    const players=Object.values(playerSet);

    // 경기 목록 구조화
    const matches=rows.filter(r=>!r.isBye&&r.s1!==null).map(r=>{
      const t1={name:r.pA,id:r.pA+(isDuo&&r.pB?'/'+r.pB:''),p1_id:r.pA,p1_name:r.pA,p2_name:r.pB||null};
      const t2={name:r.pC,id:r.pC+(isDuo&&r.pD?'/'+r.pD:''),p1_id:r.pC,p1_name:r.pC,p2_name:r.pD||null};
      return{p1:t1,p2:t2,t1:t1,t2:t2,s1:r.s1,s2:r.s2,done:true};
    });

    // 순위 계산
    const st={};
    players.forEach(p=>{st[p.id]={team:p,wins:0,losses:0,diff:0,pf:0,pa:0};});
    matches.forEach(m=>{
      const k1=m.p1.id, k2=m.p2.id;
      if(!st[k1]||!st[k2]) return;
      st[k1].pf+=m.s1;st[k1].pa+=m.s2;st[k1].diff=st[k1].pf-st[k1].pa;
      st[k2].pf+=m.s2;st[k2].pa+=m.s1;st[k2].diff=st[k2].pf-st[k2].pa;
      if(m.s1>m.s2){st[k1].wins++;st[k2].losses++;}else{st[k2].wins++;st[k1].losses++;}
    });
    const standings=Object.values(st).sort((a,b)=>b.wins!==a.wins?b.wins-a.wins:b.diff-a.diff);

    return{name:slot,players,teams:players,matches,standings};
  });

  // 본선 knockout 구조
  const stageOrder=['8강','4강','결승'];
  const knockout=stageOrder.map(st=>{
    const rows=result.knockout.filter(r=>r.stage===st);
    if(!rows.length) return null;
    const matches=rows.map(r=>{
      const t1={name:r.pA+(r.pB?' / '+r.pB:''),p1_name:r.pA,p2_name:r.pB||null};
      const t2={name:r.isBye?'BYE':(r.pC+(r.pD?' / '+r.pD:'')),p1_name:r.pC,p2_name:r.pD||null};
      return{slot:r.slot,t1,t2,s1:r.isBye?null:r.s1,s2:r.isBye?null:r.s2,done:r.isBye||r.s1!==null,bye:r.isBye};
    });
    return{label:st,matches};
  }).filter(Boolean);

  // 팀전 rounds + 팀 구성원 자동 수집
  const rounds=[];
  const teamMembers={}; // {팀A이름: Set([선수들]), 팀B이름: Set([선수들])}
  if(result.team.length){
    // 모든 경기에서 팀별 선수 중복제거로 수집
    result.team.forEach(r=>{
      // pA/pB는 각 경기의 팀A 선수, pC/pD는 팀B 선수
      // 팀 이름은 라운드 컬럼의 팀 구분이 없으므로 A팀/B팀으로 구분
      // slot 컬럼을 팀 이름으로 사용 (없으면 A팀/B팀)
      const teamAName = r.slot==='R1'||!r.slot ? 'A팀' : (r.slot||'A팀');
      // 실제로는 선수 이름으로 팀을 구분 - A 컬럼 선수들 vs C 컬럼 선수들
      if(!teamMembers['A팀']) teamMembers['A팀']={members:new Set(),captain:null};
      if(!teamMembers['B팀']) teamMembers['B팀']={members:new Set(),captain:null};
      if(r.pA) teamMembers['A팀'].members.add(r.pA);
      if(r.pB) teamMembers['A팀'].members.add(r.pB);
      if(r.pC) teamMembers['B팀'].members.add(r.pC);
      if(r.pD) teamMembers['B팀'].members.add(r.pD);
    });
    const byRound={};
    result.team.forEach(r=>{const k=r.round||'R1';if(!byRound[k]) byRound[k]=[];byRound[k].push(r);});
    Object.entries(byRound).forEach(([rnd,rows])=>{
      const matches=rows.map(r=>({t1:{name:r.pA+(r.pB?' / '+r.pB:''),p1_name:r.pA,p2_name:r.pB||null},t2:{name:r.pC+(r.pD?' / '+r.pD:''),p1_name:r.pC,p2_name:r.pD||null},s1:r.s1,s2:r.s2,done:r.s1!==null}));
      rounds.push({label:rnd,matches});
    });
  }
  // teamMembers Set → Array 변환
  const teams=Object.entries(teamMembers).map(([name,info])=>({
    name, captain:info.captain, members:[...info.members]
  }));

  return{groups,knockout,rounds,teams};
}

function _tiExtractMatches(result){
  const date=result.date||new Date().toISOString().slice(0,10);
  const nameToId=(nm)=>{
    if(!nm) return null;
    const found=Object.values(window._bfUsersMap||{}).find(u=>u.name===nm);
    return found?found.id:null;
  };
  const records=[];
  const allRows=[...result.league,...result.knockout,...result.team];
  allRows.forEach(r=>{
    if(r.isBye||r.s1===null||r.s2===null) return;
    records.push({
      match_date:date,
      match_type:'doubles',
      a1_name:r.pA||null, a1_id:nameToId(r.pA),
      a2_name:r.pB||null, a2_id:nameToId(r.pB),
      b1_name:r.pC||null, b1_id:nameToId(r.pC),
      b2_name:r.pD||null, b2_id:nameToId(r.pD),
      score_a:r.s1, score_b:r.s2
    });
  });
  return records;
}


// ══════════════════════════════════════════════
//  경기내역 일괄 삭제 (관리자 전용)
// ══════════════════════════════════════════════

let _delSelectedIds = new Set();

async function renderAdminMatchDelete(){
  const el = document.getElementById('admin-content');
  if(!el) return;
  _delSelectedIds = new Set();
  el.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
    <div style="font-size:.88rem;font-weight:700;"><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>경기내역 일괄 삭제</div>
    <div style="display:flex;gap:6px;align-items:center;">
      <span id="del-count-label" style="font-size:.78rem;color:var(--text-muted);">0건 선택</span>
      <button id="del-all-btn" onclick="delToggleAll()" class="btn btn-ghost btn-sm">전체선택</button>
      <button onclick="delExecute()" class="btn btn-danger btn-sm" id="del-exec-btn" disabled><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>삭제</button>
    </div>
  </div>
  <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">
    <input id="del-date-f" type="date" class="form-input" style="font-size:.78rem;padding:5px 8px;width:140px;" onchange="renderAdminMatchDelete()">
    <input id="del-name-f" type="text" class="form-input" placeholder="이름 검색" style="font-size:.78rem;padding:5px 8px;flex:1;min-width:100px;" oninput="renderAdminMatchDelete()">
  </div>
  <div id="del-list">불러오는 중...</div>`;
  await _renderDelList();
}

async function _renderDelList(){
  const el = document.getElementById('del-list');
  if(!el) return;
  const dateF = document.getElementById('del-date-f')?.value||'';
  const nameF = (document.getElementById('del-name-f')?.value||'').trim().toLowerCase();
  let q = sb.from('matches').select('*').eq('status','approved').order('match_date',{ascending:false}).order('created_at',{ascending:false}).limit(300);
  if(dateF) q = q.eq('match_date', dateF);
  const {data:matches} = await q;
  let list = matches||[];
  if(nameF) list = list.filter(m=>[m.a1_name,m.a2_name,m.b1_name,m.b2_name].some(n=>(n||'').toLowerCase().includes(nameF)));
  if(!list.length){el.innerHTML=`<div class="empty-state"><div class="empty-icon"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg></div><div>경기 없음</div></div>`;return;}

  let html='<div style="display:flex;flex-direction:column;gap:4px;">';
  list.forEach(m=>{
    const sel = _delSelectedIds.has(m.id);
    const aWin = m.score_a > m.score_b;
    const aNames=[m.a1_name,m.a2_name].filter(Boolean).join(' / ');
    const bNames=[m.b1_name,m.b2_name].filter(Boolean).join(' / ');
    html+=`<div onclick="delToggle('${m.id}',this)" data-id="${m.id}" style="display:flex;align-items:center;gap:8px;background:${sel?'rgba(255,82,82,.12)':'var(--surface)'};border:1.5px solid ${sel?'var(--danger)':'var(--border)'};border-radius:8px;padding:8px 10px;cursor:pointer;transition:all .15s;">
      <div style="width:18px;height:18px;border-radius:4px;border:2px solid ${sel?'var(--danger)':'var(--border)'};background:${sel?'var(--danger)':'transparent'};flex-shrink:0;display:flex;align-items:center;justify-content:center;">
        ${sel?'<span style="color:#fff;font-size:.7rem;font-weight:900;">✓</span>':''}
      </div>
      <span style="font-size:.72rem;color:var(--text-muted);flex-shrink:0;min-width:70px;">${m.match_date||''}</span>
      <span style="font-size:.8rem;flex:1;${aWin?'font-weight:700;':'color:var(--text-muted);'}">${aNames}</span>
      <span style="font-size:.85rem;font-weight:900;color:var(--primary);flex-shrink:0;">${m.score_a}:${m.score_b}</span>
      <span style="font-size:.8rem;flex:1;text-align:right;${!aWin?'font-weight:700;':'color:var(--text-muted);'}">${bNames}</span>
    </div>`;
  });
  html+='</div>';
  el.innerHTML=html;
  _updateDelUI();
}

function delToggle(id, el){
  if(_delSelectedIds.has(id)) _delSelectedIds.delete(id);
  else _delSelectedIds.add(id);
  // 카드 스타일 즉시 업데이트
  const sel=_delSelectedIds.has(id);
  el.style.background=sel?'rgba(255,82,82,.12)':'var(--surface)';
  el.style.borderColor=sel?'var(--danger)':'var(--border)';
  const box=el.querySelector('div');
  if(box){box.style.borderColor=sel?'var(--danger)':'var(--border)';box.style.background=sel?'var(--danger)':'transparent';box.innerHTML=sel?'<span style="color:#fff;font-size:.7rem;font-weight:900;">✓</span>':'';}
  _updateDelUI();
}

function delToggleAll(){
  const cards=document.querySelectorAll('#del-list [data-id]');
  const allIds=[...cards].map(c=>c.dataset.id);
  const allSelected=allIds.every(id=>_delSelectedIds.has(id));
  if(allSelected){allIds.forEach(id=>_delSelectedIds.delete(id));}
  else{allIds.forEach(id=>_delSelectedIds.add(id));}
  _renderDelList();
}

function _updateDelUI(){
  const n=_delSelectedIds.size;
  const lbl=document.getElementById('del-count-label');
  const btn=document.getElementById('del-exec-btn');
  const allBtn=document.getElementById('del-all-btn');
  if(lbl) lbl.textContent=`${n}건 선택`;
  if(btn){btn.disabled=n===0;btn.innerHTML=n>0?`<svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>${n}건 삭제`:'<svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>삭제';}
  const cards=document.querySelectorAll('#del-list [data-id]');
  const allIds=[...cards].map(c=>c.dataset.id);
  if(allBtn) allBtn.textContent=allIds.length&&allIds.every(id=>_delSelectedIds.has(id))?'전체해제':'전체선택';
}

async function delExecute(){
  const ids=[..._delSelectedIds];
  if(!ids.length) return;
  showConfirm({
    icon:'🗑️', title:'경기 삭제', msg:`선택한 ${ids.length}건을 삭제합니다. 복구할 수 없습니다.`,
    okLabel:'삭제', okClass:'btn-danger',
    onOk: async()=>{
      const{error}=await sb.from('matches').delete().in('id',ids);
      if(error){toast('삭제 실패: '+error.message,'error');return;}
      addLog(`경기 ${ids.length}건 삭제`,ME.id);
      toast(`${ids.length}건 삭제 완료`,'success');
      _delSelectedIds.clear();
      renderAdminMatchDelete();
    }
  });
}

async function renderAdminLogs(){
  const{data:logs}=await sb.from('logs').select('*').order('created_at',{ascending:false}).limit(100);
  const el=document.getElementById('admin-content');
  el.innerHTML=`<div class="flex-between mb-2"><span class="text-muted">최근 로그</span><button class="btn btn-ghost btn-xs" onclick="clearLogs()"><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>초기화</button></div>
    <div class="card">${(logs||[]).map(l=>`<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);font-size:.78rem;"><span style="color:var(--text-muted);white-space:nowrap;min-width:90px;">${fmtDate(l.created_at,true)}</span><span style="flex:1;">${l.message}</span></div>`).join('')||'<div class="text-muted" style="text-align:center;padding:16px;">로그 없음</div>'}</div>`;
}

async function approveMatch(id){
  await sb.from('matches').update({status:'approved',approved_at:nowISO(),approved_by:ME.id}).eq('id',id);
  addLog(`경기 승인: ${id}`,ME.id);toast('승인 완료','success');
  closeModal('modal-match');
  if(adminTab==='pending') renderAdminPending();
  if(currentPage==='feed') renderFeed();
}
async function rejectMatch(id){
  await sb.from('matches').update({status:'rejected',updated_at:nowISO()}).eq('id',id);
  addLog(`경기 반려: ${id}`,ME.id);toast('반려 처리','warning');
  closeModal('modal-match');
  if(adminTab==='pending') renderAdminPending();
}
async function cancelMatch(id){
  await sb.from('matches').update({status:'cancelled',updated_at:nowISO()}).eq('id',id);
  addLog(`경기 취소: ${id}`,ME.id);toast('취소 완료','success');
  closeModal('modal-match');renderFeed();
}
function confirmRejectMatch(id){showConfirm({icon:'❌',title:'경기를 반려하시겠습니까?',msg:'이 작업은 취소할 수 없습니다.',okLabel:'반려',okClass:'btn-danger',onOk:()=>rejectMatch(id)});}
function confirmDeleteMatch(id){showConfirm({icon:'🗑',title:'경기를 삭제하시겠습니까?',msg:'경기 기록이 완전히 삭제됩니다. 되돌릴 수 없습니다.',okLabel:'삭제',okClass:'btn-danger',onOk:async()=>{
  const{error}=await sb.from('matches').delete().eq('id',id);
  if(error){toast('삭제 실패: '+error.message,'error');return;}
  addLog(`경기 삭제: ${id}`,ME.id);
  toast('경기가 삭제되었습니다','success');
  closeModal('modal-match');
  renderFeed();
  if(adminTab==='pending') renderAdminPending();
}});}
function confirmCancelMatch(id){showConfirm({icon:'🚫',title:'등록 요청을 취소하시겠습니까?',msg:'취소 후에는 되돌릴 수 없습니다.',okLabel:'취소',okClass:'btn-danger',onOk:()=>cancelMatch(id)});}
async function openEditMatch(id){
  editMatchId=id;
  const{data:m}=await sb.from('matches').select('*').eq('id',id).single();
  if(!m) return;
  const{data:users}=await sb.from('profiles').select('id,name').eq('status','approved');

  // 선수 한 명 렌더: 회원 select + 비회원 직접입력 옵션 + 기존값 자동 설정
  const mkPlayerField=(fid,selId,selName,required)=>{
    const isGuest=!selId&&selName; // id 없고 이름만 있으면 비회원
    const noneOpt=required?'':`<option value="">없음</option>`;
    const memberOpts=(users||[]).map(u=>`<option value="${u.id}" ${u.id===selId?'selected':''}>${escHtml(u.name)}</option>`).join('');
    const guestSel=isGuest?'selected':'';
    return `<div>
      <select class="form-select" id="${fid}" onchange="emToggleGuest('${fid}')" style="margin-bottom:4px;">
        ${noneOpt}
        ${memberOpts}
        <option value="__guest__" ${guestSel}>✏️ 직접 입력</option>
      </select>
      <input class="form-input" id="${fid}-guest" placeholder="이름 직접 입력"
        value="${isGuest?selName:''}"
        style="display:${isGuest?'block':'none'};margin-top:4px;font-size:.85rem;">
    </div>`;
  };

  document.getElementById('modal-edit-body').innerHTML=`
    <div class="form-group"><label class="form-label">종목</label><select class="form-select" id="em-type"><option value="doubles">복식</option></select></div>
    <div class="form-group"><label class="form-label">경기 일자</label><input class="form-input" type="date" id="em-date" value="${m.match_date}"></div>
    <hr class="section-divider">
    <div style="font-size:.86rem;font-weight:700;color:var(--primary);margin-bottom:8px;">A팀</div>
    <div class="form-row-2">
      <div class="form-group"><label class="form-label">A팀 선수1</label>${mkPlayerField('em-a1',m.a1_id,m.a1_name,true)}</div>
      <div class="form-group"><label class="form-label">A팀 선수2</label>${mkPlayerField('em-a2',m.a2_id,m.a2_name,false)}</div>
    </div>
    <div class="form-group"><label class="form-label">A팀 점수</label><input class="form-input" type="number" id="em-sa" value="${m.score_a}" max="30" inputmode="numeric"></div>
    <hr class="section-divider">
    <div style="font-size:.86rem;font-weight:700;color:var(--danger);margin-bottom:8px;">B팀</div>
    <div class="form-row-2">
      <div class="form-group"><label class="form-label">B팀 선수1</label>${mkPlayerField('em-b1',m.b1_id,m.b1_name,true)}</div>
      <div class="form-group"><label class="form-label">B팀 선수2</label>${mkPlayerField('em-b2',m.b2_id,m.b2_name,false)}</div>
    </div>
    <div class="form-group"><label class="form-label">B팀 점수</label><input class="form-input" type="number" id="em-sb" value="${m.score_b}" max="30" inputmode="numeric"></div>
    <div class="form-group"><label class="form-label">관리자 메모</label><input class="form-input" type="text" id="em-note" value="${m.admin_note||''}"></div>`;
  document.getElementById('modal-edit-actions').innerHTML=`<button class="btn btn-ghost" onclick="closeModal('modal-edit-match')">취소</button><button class="btn btn-warn btn-sm" onclick="saveEditMatch(false)">수정</button><button class="btn btn-success btn-sm" onclick="saveEditMatch(true)">수정+승인</button>`;
  closeModal('modal-match');openModal('modal-edit-match');
}

function emToggleGuest(fid){
  const sel=document.getElementById(fid);
  const inp=document.getElementById(fid+'-guest');
  if(!inp) return;
  inp.style.display=sel?.value==='__guest__'?'block':'none';
  if(sel?.value==='__guest__') inp.focus();
}

async function saveEditMatch(andApprove){
  // id or guest name 읽기
  const readPlayer=(fid)=>{
    const sel=document.getElementById(fid);
    const val=sel?.value||'';
    if(val==='__guest__'){
      const nm=(document.getElementById(fid+'-guest')?.value||'').trim();
      return{id:null,name:nm||null};
    }
    if(!val) return{id:null,name:null};
    const opt=sel.options[sel.selectedIndex];
    return{id:val,name:opt?.text||null};
  };
  const a1=readPlayer('em-a1'),a2=readPlayer('em-a2');
  const b1=readPlayer('em-b1'),b2=readPlayer('em-b2');
  const upd={
    match_type:document.getElementById('em-type').value,
    match_date:document.getElementById('em-date').value,
    a1_id:a1.id,a1_name:a1.name,
    a2_id:a2.id||null,a2_name:a2.name||null,
    b1_id:b1.id,b1_name:b1.name,
    b2_id:b2.id||null,b2_name:b2.name||null,
    score_a:parseInt(document.getElementById('em-sa').value)||0,
    score_b:parseInt(document.getElementById('em-sb').value)||0,
    admin_note:document.getElementById('em-note').value||null,
    updated_at:nowISO()
  };
  if(andApprove){upd.status='approved';upd.approved_at=nowISO();upd.approved_by=ME.id;}
  await sb.from('matches').update(upd).eq('id',editMatchId);
  addLog(`경기 수정${andApprove?'+승인':''}:${editMatchId}`,ME.id);
  toast(andApprove?'수정+승인 완료':'수정 완료','success');
  closeModal('modal-edit-match');
  if(adminTab==='pending') renderAdminPending();
}
async function approveUser(uid){await sb.from('profiles').update({status:'approved'}).eq('id',uid);addLog(`회원 승인: ${uid}`,ME.id);toast('승인 완료','success');renderAdminMembers();}
function confirmDenyUser(uid,name){
  showConfirm({icon:'❌',title:`${name} 가입을 거절하시겠습니까?`,msg:'계정이 거절 상태로 변경되며 로그인이 불가합니다.',okLabel:'거절',okClass:'btn-danger',onOk:async()=>{
    await sb.from('profiles').update({status:'rejected'}).eq('id',uid);
    addLog(`회원 가입거절: ${uid}`,ME.id);
    toast('가입 거절 완료','success');
    renderAdminPending();
  }});
}

let _editUserGender='';
function openEditUser(id,name,gender,status,role,excludeStats){
  document.getElementById('eu-id').value=id;
  document.getElementById('eu-name').value=name;
  document.getElementById('eu-status').value=status;
  document.getElementById('eu-role').value=role;
  document.getElementById('eu-exclude-stats').checked=!!excludeStats;
  // 자기 자신은 강퇴 불가
  const rejectBtn=document.getElementById('eu-reject-btn');
  if(rejectBtn) rejectBtn.style.display=id===ME.id?'none':'';
  _editUserGender=gender;
  ['male','female'].forEach(g=>{document.getElementById('eu-'+g)?.classList.toggle('selected',g===gender);});
  openModal('modal-edit-user');
}
function confirmRejectUserFromModal(){
  const uid=document.getElementById('eu-id').value;
  const name=document.getElementById('eu-name').value||'이 회원';
  closeModal('modal-edit-user');
  confirmRejectUser(uid,name);
}
function selectEditGender(g){
  _editUserGender=g;
  ['male','female'].forEach(k=>document.getElementById('eu-'+k)?.classList.toggle('selected',k===g));
}
async function saveEditUser(){
  const id=document.getElementById('eu-id').value;
  const name=document.getElementById('eu-name').value.trim();
  const status=document.getElementById('eu-status').value;
  const role=document.getElementById('eu-role').value;
  const excludeStats=document.getElementById('eu-exclude-stats').checked;
  if(!name){toast('이름을 입력하세요','error');return;}

  // 강퇴 시 연관 데이터 먼저 정리
  if(status==='rejected'){
    await sb.from('tournament_likes').delete().eq('user_id',id);
    await sb.from('community_posts').delete().eq('author_id',id);
    await sb.from('logs').delete().eq('user_id',id);
  }

  // 기존 이름 가져오기 (이름 변경 여부 확인)
  const{data:prev}=await sb.from('profiles').select('name').eq('id',id).single();
  const nameChanged=prev&&prev.name!==name;

  const{error}=await sb.from('profiles').update({name,status,role,exclude_stats:excludeStats}).eq('id',id);
  if(error){toast('저장 실패: '+error.message,'error');return;}

  // 이름 변경 시 관련 테이블 일괄 업데이트
  if(nameChanged){
    await Promise.all([
      sb.from('matches').update({a1_name:name}).eq('a1_id',id),
      sb.from('matches').update({a2_name:name}).eq('a2_id',id),
      sb.from('matches').update({b1_name:name}).eq('b1_id',id),
      sb.from('matches').update({b2_name:name}).eq('b2_id',id),
      sb.from('matches').update({submitter_name:name}).eq('submitter_id',id),
      sb.from('community_posts').update({author_name:name}).eq('author_id',id),
      sb.from('tournament_likes').update({user_name:name}).eq('user_id',id),
    ]);
  }

  addLog(`회원 정보 수정: ${name}`,ME.id);
  toast('저장 완료','success');
  closeModal('modal-edit-user');
  renderAdminMembers();
}
function confirmRejectUser(uid,name){showConfirm({icon:'🚫',title:`${name}을 완전 강퇴하시겠습니까?`,msg:'계정과 모든 내역이 삭제됩니다. 되돌릴 수 없습니다.',okLabel:'강퇴',okClass:'btn-danger',onOk:()=>rejectUser(uid)});}
async function rejectUser(uid){
  // 연관 데이터 먼저 삭제 (FK 제약 방지)
  await sb.from('tournament_likes').delete().eq('user_id',uid);
  await sb.from('community_posts').delete().eq('author_id',uid);
  await sb.from('logs').delete().eq('user_id',uid);

  const{error}=await sb.from('profiles').delete().eq('id',uid);
  if(error){toast('강퇴 실패: '+error.message,'error');console.error('rejectUser error',error);return;}
  try{
    const session=await sb.auth.getSession();
    const token=session.data.session?.access_token;
    await fetch('/api/admin/delete-user',{
      method:'DELETE',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
      body:JSON.stringify({uid})
    });
  }catch(e){console.warn('auth delete failed',e);}
  toast('강퇴 완료','warning');renderAdminMembers();
}
async function toggleAdmin(uid,role,name){
  const newRole=role==='admin'?'user':'admin';
  showConfirm({icon:newRole==='admin'?'🛡️':'👤',title:`${name} 권한 변경`,msg:`${newRole==='admin'?'관리자로 변경':'일반 회원으로 변경'}하시겠습니까?`,okLabel:'변경',okClass:'btn-info',onOk:async()=>{await sb.from('profiles').update({role:newRole}).eq('id',uid);toast('권한 변경 완료','success');if(uid===ME.id){ME.role=newRole;const btn=document.getElementById('btn-comm-write');if(btn)btn.style.display=(newRole==='admin'||newRole==='writer')?'':'none';}renderAdminMembers();}});
}
async function toggleWriter(uid,role,name){
  if(role==='admin'){toast('관리자는 작성자로 변경할 수 없습니다','error');return;}
  const newRole=role==='writer'?'user':'writer';
  showConfirm({icon:'✍️',title:`${name} 작성자 권한 변경`,msg:`${newRole==='writer'?'공지사항 작성자로 지정':'작성자 권한 해제'}하시겠습니까?`,okLabel:'변경',okClass:'btn-info',onOk:async()=>{
    const{error}=await sb.from('profiles').update({role:newRole}).eq('id',uid);
    if(error){toast('권한 변경 실패: '+error.message,'error');console.error('toggleWriter error',error);return;}
    // DB 재확인
    const{data:check}=await sb.from('profiles').select('role').eq('id',uid).single();
    if(check?.role!==newRole){toast('변경이 저장되지 않았습니다 (RLS 정책 확인 필요)','error');return;}
    toast('권한 변경 완료','success');
    if(uid===ME.id){
      ME.role=newRole;
      const btn=document.getElementById('btn-comm-write');
      if(btn)btn.style.display=(newRole==='admin'||newRole==='writer')?'':'none';
    }
    renderAdminMembers();
  }});
}
async function toggleExcludeStats(uid, currentExclude, name){
  const willExclude=!currentExclude;
  showConfirm({
    icon: willExclude?'📊':'✅',
    title: willExclude?`${name} 통계 제외`:`${name} 통계 복원`,
    msg: willExclude
      ?'이 회원은 순위·통계에서 제외됩니다. 경기 기록은 유지됩니다.'
      :'이 회원을 순위·통계에 다시 포함합니다.',
    okLabel: willExclude?'제외':'복원',
    okClass: willExclude?'btn-warn':'btn-success',
    onOk: async()=>{
      const{error}=await sb.from('profiles').update({exclude_stats:willExclude}).eq('id',uid);
      if(error){toast('변경 실패: '+error.message,'error');return;}
      toast(willExclude?'통계에서 제외했습니다':'통계에 복원했습니다','success');
      renderAdminMembers();
    }
  });
}
async function createGuestProfile(name){
  if(!confirm(`'${name}' 이름으로 비회원 프로필을 생성할까요?\n(이메일 없이 이름만으로 생성됩니다)`)) return;
  const fakeId=crypto.randomUUID();
  const{error}=await sb.from('profiles').insert({
    id:fakeId, name, status:'approved', role:'user',
    games:0, wins:0, losses:0,
    created_at:new Date().toISOString()
  });
  if(error){toast('생성 실패: '+error.message,'error');return;}
  await _linkGuestMatchesToUser(fakeId, name);
  toast(`'${name}' 프로필 생성 및 경기 기록 연결 완료`,'success');
  addLog(`비회원 프로필 생성: ${name}`, ME.id);
  renderAdminMembers();
}

function openCreateUserModal(){
  ['nu-name','nu-email'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('nu-pw').value='4321';document.getElementById('nu-role').value='user';
  openModal('modal-create-user');
}
async function createUser(){
  const name=document.getElementById('nu-name').value.trim();
  const email=document.getElementById('nu-email').value.trim();
  const pw=document.getElementById('nu-pw').value;
  const role=document.getElementById('nu-role').value;
  if(!name||!email){toast('이름/이메일 입력','error');return;}
  if(!pw||pw.length<4){toast('비밀번호는 4자 이상','error');return;}
  try {
    const session=await sb.auth.getSession();
    const token=session.data.session?.access_token;
    if(!token){toast('로그인 세션 없음','error');return;}
    const res=await fetch('/api/admin/create-user',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
      body:JSON.stringify({email,password:pw,name,role})
    });
    const json=await res.json();
    if(!res.ok){
      console.error('[createUser] API error:',json);
      toast('생성 실패: '+(json.error||res.status),'error');
      return;
    }
    addLog(`계정 생성: ${email}`,ME.id);
    toast(`${name} 계정 생성 완료`,'success');
    closeModal('modal-create-user');
    renderAdminMembers();
  } catch(e){
    console.error('[createUser] catch:',e);
    toast('생성 실패: '+e.message,'error');
  }
}
async function clearLogs(){
  showConfirm({icon:'🗑️',title:'로그 초기화',msg:'모든 로그가 삭제됩니다.',okLabel:'초기화',okClass:'btn-danger',onOk:async()=>{await sb.from('logs').delete().not('id','is',null);addLog('로그 초기화',ME.id);renderAdminLogs();}});
}

/* ══════════════════════════════════════════
   🏸 셔틀콕 제작소 관리
══════════════════════════════════════════ */
async function renderAdminCraft(){
  const el=document.getElementById('admin-content');
  el.innerHTML=`<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:.82rem;">불러오는 중...</div>`;

  // 교환 요청 + 설정 병렬 로드
  const [logsRes, priceRes, configRes, profilesRes]=await Promise.all([
    sb.from('shuttle_exchange_requests').select('*').order('created_at',{ascending:false}),
    sb.from('app_settings').select('value').eq('key','market_prices').maybeSingle(),
    sb.from('app_settings').select('value').eq('key','market_config').maybeSingle(),
    sb.from('profiles').select('id,name').eq('status','approved'),
  ]);

  const requests=(logsRes.data||[]).map(r=>{
    const user=(profilesRes.data||[]).find(u=>u.id===r.user_id);
    return {...r, userName: r.user_name||user?.name||String(r.user_id).slice(0,8)};
  });

  let prices={};
  try{prices=JSON.parse(priceRes.data?.value||'{}');}catch(e){}
  let flightRate=40;
  try{flightRate=JSON.parse(configRes.data?.value||'{}').flight_rate??40;}catch(e){}

  const pending=requests.filter(r=>r.status==='pending');
  const done=requests.filter(r=>r.status!=='pending');

  // 아이템 정의 (craft.js의 MARKET_ITEMS와 동일)
  const ITEMS=[
    {id:'feather_bundle',icon:'🪶',name:'깃털 번들',defaultPrice:400},
    {id:'cork',icon:'🔘',name:'코르크',defaultPrice:400},
    {id:'thread',icon:'🧵',name:'실',defaultPrice:200},
    {id:'tape',icon:'🩹',name:'띠지',defaultPrice:200},
    {id:'artisan_craft',icon:'✨',name:'장인의 손길',defaultPrice:4000},
    {id:'recycle',icon:'♻️',name:'재활용의 손길',defaultPrice:6000},
    {id:'grip',icon:'🧤',name:'그립',defaultPrice:1000},
  ];

  // ── 교환 요청 섹션 ──
  const pendingHtml=pending.length
    ?pending.map(r=>`
      <div class="card" style="padding:12px;margin-bottom:8px;border-left:3px solid var(--accent);">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
          <div style="flex:1;min-width:0;">
            <div style="font-size:.9rem;font-weight:700;">${escHtml(r.userName)} <span style="font-size:.75rem;color:var(--text-muted);">· ${r.kind==='grip'?'🧤 그립':'🏸 셔틀콕'} ${r.qty||1}개 요청</span></div>
            ${r.memo?`<div style="font-size:.75rem;color:var(--text-muted);margin-top:2px;">📝 ${escHtml(r.memo)}</div>`:''}
            <div style="font-size:.68rem;color:var(--text-dim);margin-top:3px;">${new Date(r.created_at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button class="btn btn-success btn-sm" onclick="adminCraftApprove('${r.id}')"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>승인</button>
            <button class="btn btn-danger btn-sm" onclick="adminCraftReject('${r.id}')"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>반려</button>
          </div>
        </div>
      </div>`).join('')
    :`<div style="text-align:center;padding:20px 0;color:var(--text-muted);font-size:.82rem;">대기 중인 요청이 없습니다</div>`;

  const doneHtml=done.length
    ?`<details style="margin-top:4px;"><summary style="font-size:.78rem;color:var(--text-muted);cursor:pointer;padding:6px 0;">처리 완료 ${done.length}건 보기</summary><div style="margin-top:8px;">`+
      done.slice(0,20).map(r=>`
        <div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">
          <span style="font-size:.85rem;">${r.status==='approved'?'✅':'❌'}</span>
          <div style="flex:1;font-size:.82rem;">${escHtml(r.userName)} · ${r.kind==='grip'?'🧤':'🏸'} ${r.qty||1}개</div>
          <div style="font-size:.68rem;color:var(--text-muted);">${new Date(r.created_at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</div>
        </div>`).join('')+
      '</div></details>'
    :'';

  // ── 가격·설정 섹션 ──
  const priceRows=ITEMS.map(item=>`
    <div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--border);">
      <span style="font-size:1.2rem;width:28px;text-align:center;">${item.icon}</span>
      <div style="flex:1;font-size:.85rem;font-weight:600;">${item.name}</div>
      <div style="display:flex;align-items:center;gap:4px;">
        <input id="price-${item.id}" type="number" min="0" step="100" value="${prices[item.id]??item.defaultPrice}"
          style="width:80px;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.85rem;text-align:right;">
        <span style="font-size:.78rem;color:var(--text-muted);">p</span>
      </div>
    </div>`).join('');

  el.innerHTML=`
    <div style="padding-bottom:24px;">
      <!-- 교환 요청 -->
      <div style="font-size:.82rem;font-weight:700;color:var(--accent);margin-bottom:10px;">
        <svg class="ic" aria-hidden="true"><use href="#i-refresh"/></svg>교환 요청 대기 <span style="background:var(--accent);color:#fff;border-radius:10px;padding:1px 7px;font-size:.72rem;">${pending.length}</span>
      </div>
      ${pendingHtml}
      ${doneHtml}

      <div style="height:1px;background:var(--border);margin:20px 0;"></div>

      <!-- 가격 설정 -->
      <div style="font-size:.82rem;font-weight:700;color:var(--text-muted);margin-bottom:10px;"><svg class="ic" aria-hidden="true"><use href="#i-settings"/></svg>재료 가격 설정</div>
      <div class="card" style="padding:12px 14px;">
        ${priceRows}
        <div style="display:flex;align-items:center;gap:10px;padding:9px 0;">
          <span style="font-size:1.2rem;width:28px;text-align:center;">🎯</span>
          <div style="flex:1;font-size:.85rem;font-weight:600;">비행 성공 확률</div>
          <div style="display:flex;align-items:center;gap:4px;">
            <input id="price-flight_rate" type="number" min="1" max="100" step="1" value="${flightRate}"
              style="width:60px;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.85rem;text-align:right;">
            <span style="font-size:.78rem;color:var(--text-muted);">%</span>
          </div>
        </div>
      </div>
      <button onclick="adminCraftSaveConfig()" style="width:100%;margin-top:10px;padding:11px;border-radius:10px;border:none;background:var(--primary);color:#fff;font-family:inherit;font-size:.88rem;font-weight:700;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-save"/></svg>설정 저장</button>
    </div>`;
}

async function adminCraftApprove(reqId){
  showConfirm({icon:'✅',title:'교환 승인',msg:`이 교환 요청을 승인하시겠습니까?<br><span style="font-size:.78rem;color:var(--text-muted);">실물 지급 후 승인하세요.</span>`,okLabel:'승인',okClass:'btn-success',
    onOk:async()=>{
      const {error}=await sb.rpc('exchange_approve',{p_id:reqId});
      if(error){toast('승인 실패: '+error.message,'error');return;}
      addLog('교환 승인: '+reqId,ME.id);
      toast('교환 승인 완료','success');
      renderAdminCraft();
    }
  });
}

async function adminCraftReject(reqId){
  showConfirm({icon:'❌',title:'교환 반려',msg:`교환 요청을 반려하고 아이템(셔틀콕/그립)을 인벤토리에 복구합니다.`,okLabel:'반려',okClass:'btn-danger',
    onOk:async()=>{
      const {data:r,error}=await sb.rpc('exchange_reject',{p_id:reqId});
      if(error){toast('반려 실패: '+error.message,'error');return;}
      addLog('교환 반려: '+reqId,ME.id);
      toast(`반려 완료. 셔틀콕 ${r?.restored||''}개 복구됨`,'success');
      renderAdminCraft();
    }
  });
}

async function adminCraftSaveConfig(){
  const ITEM_IDS=['feather_bundle','cork','thread','tape','artisan_craft','recycle','grip'];
  const prices={};
  ITEM_IDS.forEach(id=>{
    const v=parseInt(document.getElementById('price-'+id)?.value||'0');
    if(!isNaN(v)&&v>0) prices[id]=v;
  });
  const flightRate=Math.min(100,Math.max(1,parseInt(document.getElementById('price-flight_rate')?.value||'40')));

  const results=await Promise.all([
    sb.from('app_settings').upsert({key:'market_prices',value:JSON.stringify(prices)},{onConflict:'key'}),
    sb.from('app_settings').upsert({key:'market_config',value:JSON.stringify({flight_rate:flightRate})},{onConflict:'key'}),
  ]);
  const saveErr=results.find(r=>r.error)?.error;
  if(saveErr){ toast('저장 실패: '+saveErr.message,'error'); return; }
  addLog('craft_config_updated',ME.id,JSON.stringify({prices,flightRate}));
  toast('설정이 저장됐습니다','success');
  // 캐시 초기화 (다음 진입 시 새 설정 반영)
  window._cachedMarketItems=null;
  window._marketFlightRate=flightRate;
}


/* ══════════════════════════════════════════
   ⏸ 거래 정지 시간대 관리
══════════════════════════════════════════ */
const _DAYS_KO=['일','월','화','수','목','금','토'];

async function renderAdminTradingHalt(){
  const el=document.getElementById('admin-content');
  el.innerHTML=`<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:.82rem;">불러오는 중...</div>`;
  const {data}=await sb.from('app_settings').select('value').eq('key','trading_halt').maybeSingle();
  let halts=[];
  try{halts=JSON.parse(data?.value||'[]');}catch(e){}

  _renderTradingHaltUI(halts);
}

function _renderTradingHaltUI(halts){
  const el=document.getElementById('admin-content');

  const dayOpts=_DAYS_KO.map((d,i)=>`<option value="${i}">${d}요일</option>`).join('');
  const timeOpts=Array.from({length:48},(_,i)=>{
    const h=String(Math.floor(i/2)).padStart(2,'0');
    const m=i%2===0?'00':'30';
    return `<option value="${h}:${m}">${h}:${m}</option>`;
  }).join('');

  const haltRows=halts.length
    ?halts.map((h,i)=>`
      <div style="display:flex;align-items:center;gap:8px;padding:9px 12px;background:var(--bg2);border-radius:10px;margin-bottom:6px;">
        <div style="flex:1;font-size:.88rem;">
          <span style="font-weight:700;color:var(--danger);">⏸</span>
          <span style="margin-left:6px;">${_DAYS_KO[h.startDay]}요일 ${h.startTime} ~ ${_DAYS_KO[h.endDay]}요일 ${h.endTime}</span>
        </div>
        <button onclick="adminRemoveTradingHalt(${i})" style="background:none;border:none;color:var(--danger);font-size:1rem;cursor:pointer;padding:2px 6px;">✕</button>
      </div>`).join('')
    :`<div style="text-align:center;padding:16px 0;color:var(--text-muted);font-size:.82rem;">설정된 거래 정지 구간이 없습니다</div>`;

  el.innerHTML=`
    <div style="padding-bottom:24px;">
      <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:16px;line-height:1.6;">
        설정한 시간대에는 이용자의 <b style="color:var(--danger);">매수·매도가 차단</b>됩니다.<br>
        셔틀콕 제작소는 시간대 제한 없이 이용 가능합니다.
      </div>

      <!-- 현재 정지 구간 목록 -->
      <div style="font-size:.82rem;font-weight:700;color:var(--text-muted);margin-bottom:8px;"><svg class="ic" aria-hidden="true"><use href="#i-list"/></svg>현재 정지 구간 (${halts.length}건)</div>
      <div id="halt-list">${haltRows}</div>

      <div style="height:1px;background:var(--border);margin:20px 0;"></div>

      <!-- 추가 폼 -->
      <div style="font-size:.82rem;font-weight:700;color:var(--text-muted);margin-bottom:10px;"><svg class="ic" aria-hidden="true"><use href="#i-plus"/></svg>정지 구간 추가</div>
      <div class="card" style="padding:14px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
          <div>
            <div style="font-size:.75rem;color:var(--text-muted);margin-bottom:4px;">시작 요일</div>
            <select id="halt-start-day" style="width:100%;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.85rem;">${dayOpts}</select>
          </div>
          <div>
            <div style="font-size:.75rem;color:var(--text-muted);margin-bottom:4px;">시작 시각</div>
            <select id="halt-start-time" style="width:100%;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.85rem;">${timeOpts}</select>
          </div>
          <div>
            <div style="font-size:.75rem;color:var(--text-muted);margin-bottom:4px;">종료 요일</div>
            <select id="halt-end-day" style="width:100%;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.85rem;">${dayOpts}</select>
          </div>
          <div>
            <div style="font-size:.75rem;color:var(--text-muted);margin-bottom:4px;">종료 시각</div>
            <select id="halt-end-time" style="width:100%;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.85rem;">${timeOpts}</select>
          </div>
        </div>
        <button onclick="adminAddTradingHalt()" style="width:100%;padding:10px;border-radius:10px;border:none;background:var(--danger);color:#fff;font-family:inherit;font-size:.88rem;font-weight:700;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-plus"/></svg>구간 추가</button>
      </div>
    </div>`;
  // 전역에 현재 halts 저장
  window._adminHalts=halts;
}

async function adminAddTradingHalt(){
  const startDay=parseInt(document.getElementById('halt-start-day')?.value??0);
  const startTime=document.getElementById('halt-start-time')?.value||'00:00';
  const endDay=parseInt(document.getElementById('halt-end-day')?.value??0);
  const endTime=document.getElementById('halt-end-time')?.value||'00:00';
  const halts=[...(window._adminHalts||[]),{startDay,startTime,endDay,endTime}];
  await sb.from('app_settings').upsert({key:'trading_halt',value:JSON.stringify(halts)},{onConflict:'key'});
  window._adminHalts=halts;
  addLog('trading_halt_updated',ME.id);
  toast('거래 정지 구간이 추가됐습니다','success');
  _renderTradingHaltUI(halts);
}

async function adminRemoveTradingHalt(idx){
  const halts=(window._adminHalts||[]).filter((_,i)=>i!==idx);
  await sb.from('app_settings').upsert({key:'trading_halt',value:JSON.stringify(halts)},{onConflict:'key'});
  window._adminHalts=halts;
  addLog('trading_halt_updated',ME.id);
  toast('정지 구간이 삭제됐습니다','success');
  _renderTradingHaltUI(halts);
}

/* 거래 정지 여부 체크 — smBuy/smSell에서 호출 */
async function checkTradingHalt(){
  const {data}=await sb.from('app_settings').select('value').eq('key','trading_halt').maybeSingle();
  let halts=[];
  try{halts=JSON.parse(data?.value||'[]');}catch(e){}
  if(!halts.length) return false;
  // KST(UTC+9) 명시 — 기기 시간대 설정과 무관하게 한국 시각 기준으로 판단
  const nowKST=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Seoul'}));
  const curDay=nowKST.getDay();
  const curMin=nowKST.getHours()*60+nowKST.getMinutes();
  return halts.some(h=>{
    const startMin=parseInt(h.startTime.split(':')[0])*60+parseInt(h.startTime.split(':')[1]);
    const endMin=parseInt(h.endTime.split(':')[0])*60+parseInt(h.endTime.split(':')[1]);
    // 같은 주 내 구간 (시작요일~종료요일)
    if(h.startDay<=h.endDay){
      if(curDay<h.startDay||curDay>h.endDay) return false;
      if(curDay===h.startDay&&curMin<startMin) return false;
      if(curDay===h.endDay&&curMin>=endMin) return false;
      return true;
    } else {
      // 주를 넘어가는 구간 (예: 금~월)
      if(curDay>h.endDay&&curDay<h.startDay) return false;
      if(curDay===h.startDay&&curMin<startMin) return false;
      if(curDay===h.endDay&&curMin>=endMin) return false;
      return true;
    }
  });
}

/* ══════════════════════════════════════════
   🏁 시즌 마감 — 주식 청산·거래내역 초기화·새 시즌 시작
   /api/admin/close-season 호출 (서비스 키). dryRun으로 미리보기 필수.
══════════════════════════════════════════ */
async function renderAdminSeasonClose(){
  const el=document.getElementById('admin-content');
  el.innerHTML=`<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:.82rem;">불러오는 중...</div>`;
  const [ssRes,csRes]=await Promise.all([
    sb.from('app_settings').select('value').eq('key','season_start').maybeSingle(),
    sb.from('app_settings').select('value').eq('key','current_season').maybeSingle(),
  ]);
  const curStart=ssRes.data?.value||'(없음 · 전체기간)';
  const curSeason=parseInt(csRes.data?.value||'1')||1;
  // 기본 새 시즌 시작일 = 오늘(KST)에서 가장 가까운 분기 첫날 (시즌은 1·4·7·10월 1일 시작)
  const nowKST=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Seoul'}));
  const qm=Math.floor(nowKST.getMonth()/3)*3;
  const near=[new Date(nowKST.getFullYear(),qm,1),new Date(nowKST.getFullYear(),qm+3,1)].sort((a,b)=>Math.abs(a-nowKST)-Math.abs(b-nowKST))[0];
  const defStart=`${near.getFullYear()}-${String(near.getMonth()+1).padStart(2,'0')}-01`;

  el.innerHTML=`
    <div style="padding-bottom:24px;">
      <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:16px;line-height:1.7;">
        시즌을 마감하면 아래가 <b style="color:var(--danger);">한 번에</b> 실행됩니다.<br>
        ① 모든 회원의 <b>보유 주식을 현재가로 강제 매도</b>해 현금(포인트) 환급<br>
        ② <b>거래내역 아카이브</b> 후 초기화 (주식 트레이딩 랭킹 리셋)<br>
        ③ 새 시즌 시작일 설정 → 랭킹·주가가 <b>새 시즌 경기</b>만 반영<br>
        <span style="color:var(--accent);">현금 잔액과 제작소·상점 아이템은 유지됩니다.</span>
      </div>

      <div class="card" style="padding:14px;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;font-size:.85rem;margin-bottom:8px;">
          <span style="color:var(--text-muted);">현재 시즌</span><b>시즌 ${curSeason}</b>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:.85rem;">
          <span style="color:var(--text-muted);">현재 컷오프</span><b>${curStart}</b>
        </div>
      </div>

      <div class="card" style="padding:14px;">
        <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:6px;">새 시즌 시작일 (이 날짜 이후 경기부터 랭킹 집계)</div>
        <input id="season-new-start" type="date" value="${defStart}" style="width:100%;padding:9px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:inherit;font-size:.9rem;margin-bottom:12px;">
        <button onclick="adminSeasonPreview()" id="season-preview-btn" style="width:100%;padding:11px;border-radius:10px;border:1px solid var(--primary);background:var(--bg3);color:var(--primary);font-family:inherit;font-size:.88rem;font-weight:700;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg>미리보기 (청산액 계산 · 실행 안 함)</button>
      </div>

      <div id="season-preview-result" style="margin-top:14px;"></div>
    </div>`;
}

async function _seasonCall(dryRun){
  const newSeasonStart=document.getElementById('season-new-start')?.value;
  if(!newSeasonStart){toast('새 시즌 시작일을 선택하세요','error');return null;}
  const session=await sb.auth.getSession();
  const token=session.data.session?.access_token;
  const res=await fetch('/api/admin/close-season',{
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
    body:JSON.stringify({newSeasonStart,dryRun}),
  });
  const json=await res.json();
  if(!res.ok){toast('실패: '+(json.error||res.status),'error');return null;}
  return json;
}

async function adminSeasonPreview(){
  const btn=document.getElementById('season-preview-btn');
  if(btn){btn.disabled=true;btn.textContent='계산 중...';}
  try{
    const r=await _seasonCall(true);
    if(!r) return;
    const rows=(r.refunds||[]).map(x=>
      `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border);font-size:.84rem;">
        <span>${escHtml(x.name)}</span><b style="color:var(--accent);">+${(x.refund||0).toLocaleString()}p</b>
      </div>`).join('')||'<div style="text-align:center;padding:14px 0;color:var(--text-muted);font-size:.82rem;">청산할 보유 주식이 없습니다</div>';
    document.getElementById('season-preview-result').innerHTML=`
      <div class="card" style="padding:14px;border:1px solid var(--primary);">
        <div style="font-size:.82rem;font-weight:700;margin-bottom:10px;"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg>미리보기 결과 (아직 실행되지 않음)</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;font-size:.8rem;">
          <div style="background:var(--bg2);border-radius:8px;padding:9px;"><div style="color:var(--text-muted);margin-bottom:3px;">청산 대상</div><b>${r.holderCount}명 · ${r.portfolioRows}건</b></div>
          <div style="background:var(--bg2);border-radius:8px;padding:9px;"><div style="color:var(--text-muted);margin-bottom:3px;">총 환급액</div><b style="color:var(--accent);">${(r.totalRefund||0).toLocaleString()}p</b></div>
        </div>
        <div style="font-size:.8rem;color:var(--text-muted);margin-bottom:8px;">시즌 ${r.currentSeason} → ${r.newSeason} · 새 컷오프 ${r.newSeasonStart}</div>
        ${r.pendingMatches?`<div style="font-size:.8rem;color:var(--danger);margin-bottom:8px;">시즌 ${r.currentSeason} 경기 ${r.pendingMatches}건이 승인 대기 중이에요. 먼저 처리해야 청산가에 반영돼요.</div>`:''}
        ${r.newSeasonMatches?`<div style="font-size:.8rem;color:var(--danger);margin-bottom:8px;">${r.newSeasonStart} 이후 경기 ${r.newSeasonMatches}건이 이미 등록돼 청산가에 섞여 있어요.</div>`:''}
        <div style="max-height:260px;overflow-y:auto;margin-bottom:14px;">${rows}</div>
        <button onclick="adminSeasonExecute()" style="width:100%;padding:12px;border-radius:10px;border:none;background:var(--danger);color:#fff;font-family:inherit;font-size:.9rem;font-weight:700;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-flag"/></svg>시즌 마감 실행 (되돌릴 수 없음)</button>
      </div>`;
  } finally {
    if(btn){btn.disabled=false;btn.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-search"/></svg>미리보기 (청산액 계산 · 실행 안 함)';}
  }
}

async function adminSeasonExecute(){
  const newStart=document.getElementById('season-new-start')?.value;
  showConfirm({icon:'🏁',title:'시즌 마감 실행',
    msg:`정말 실행할까요?\n\n· 모든 보유 주식이 청산됩니다\n· 거래내역이 초기화됩니다\n· 새 시즌(${newStart})이 시작됩니다\n\n이 작업은 되돌릴 수 없습니다.`,
    okLabel:'실행',okClass:'btn-danger',
    onOk:async function(){
      const r=await _seasonCall(false);
      if(!r) return;
      window._seasonStart=r.newSeasonStart;window._currentSeason=r.newSeason; // 즉시 반영
      // 캐시 무효화 — 다음 렌더에서 새 시즌 기준 재계산
      window._smStocksCache=null;window._smAllPortfolioCache=null;window._smAllPortfolioCacheTime=0;
      addLog('season_close',ME.id);
      toast(`시즌 ${r.currentSeason} 마감 완료 · ${r.holderCount}명 총 ${(r.totalRefund||0).toLocaleString()}p 환급`,'success');
      renderAdminSeasonClose();
    }
  });
}

/* ══════════════════════════════════════════
   📢 팝업 공지 관리
══════════════════════════════════════════ */
async function renderAdminPopupNotice(){
  const el=document.getElementById('admin-content');
  el.innerHTML=`<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:.82rem;">불러오는 중...</div>`;
  const {data}=await sb.from('app_settings').select('value').eq('key','popup_notice').maybeSingle();
  let cfg={enabled:false,title:'',body:'',startDate:'',endDate:''};
  try{cfg={...cfg,...JSON.parse(data?.value||'{}')};}catch(e){}

  // KST 기준 오늘 날짜
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});

  el.innerHTML=`
    <div style="padding-bottom:24px;">
      <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:16px;line-height:1.6;">
        로그인 시 또는 앱 진입 시 회원에게 팝업으로 표시됩니다.
      </div>

      <!-- 활성화 토글 -->
      <div class="card" style="padding:14px 16px;display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <span style="font-weight:700;font-size:.95rem;">공지 활성화</span>
        <div style="position:relative;display:inline-block;width:48px;height:26px;cursor:pointer;" onclick="
          var cb=document.getElementById('popup-enabled');
          cb.checked=!cb.checked;
          var track=document.getElementById('popup-toggle-track');
          var thumb=document.getElementById('popup-toggle-thumb');
          if(cb.checked){track.style.background='var(--primary)';thumb.style.left='24px';}
          else{track.style.background='var(--bg3)';thumb.style.left='3px';}
        ">
          <input type="checkbox" id="popup-enabled" ${cfg.enabled?'checked':''} style="display:none;">
          <div id="popup-toggle-track" style="position:absolute;inset:0;border-radius:13px;background:${cfg.enabled?'var(--primary)':'var(--bg3)'};border:1px solid var(--border);transition:.2s;pointer-events:none;">
            <div id="popup-toggle-thumb" style="position:absolute;top:3px;left:${cfg.enabled?'24px':'3px'};width:18px;height:18px;border-radius:50%;background:#fff;transition:.2s;box-shadow:0 1px 3px rgba(0,0,0,.3);pointer-events:none;"></div>
          </div>
        </div>
      </div>

      <!-- 제목 -->
      <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:5px;">제목</div>
      <input id="popup-title" type="text" value="${escHtml(cfg.title)}" placeholder="공지 제목"
        style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:inherit;font-size:.88rem;box-sizing:border-box;margin-bottom:12px;">

      <!-- 내용 -->
      <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:5px;">내용</div>
      <textarea id="popup-body" rows="5" placeholder="공지 내용을 입력하세요"
        style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:inherit;font-size:.88rem;box-sizing:border-box;resize:vertical;margin-bottom:12px;">${escHtml(cfg.body)}</textarea>

      <!-- 날짜 -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
        <div>
          <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:5px;">시작일</div>
          <input id="popup-start" type="date" value="${cfg.startDate||today}"
            style="width:100%;padding:9px 10px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:inherit;font-size:.85rem;box-sizing:border-box;">
        </div>
        <div>
          <div style="font-size:.78rem;color:var(--text-muted);margin-bottom:5px;">종료일</div>
          <input id="popup-end" type="date" value="${cfg.endDate||today}"
            style="width:100%;padding:9px 10px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:inherit;font-size:.85rem;box-sizing:border-box;">
        </div>
      </div>

      <!-- 버튼 -->
      <div style="display:grid;grid-template-columns:1fr auto;gap:8px;">
        <button onclick="adminSavePopupNotice()" style="padding:12px;border-radius:10px;border:none;background:var(--primary);color:#fff;font-family:inherit;font-size:.92rem;font-weight:700;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-save"/></svg>저장</button>
        <button onclick="adminPreviewPopup()" style="padding:12px 16px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:inherit;font-size:.88rem;cursor:pointer;">미리보기</button>
      </div>
      <button onclick="adminResetMyPopupDismiss()" style="width:100%;margin-top:8px;padding:9px;border-radius:10px;border:1px dashed var(--border);background:none;color:var(--text-muted);font-family:inherit;font-size:.78rem;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-refresh"/></svg>내 다시보지않기 초기화 (테스트용)</button>
    </div>`;


}

async function adminSavePopupNotice(){
  const enabled=document.getElementById('popup-enabled')?.checked||false;
  const title=(document.getElementById('popup-title')?.value||'').trim();
  const body=(document.getElementById('popup-body')?.value||'').trim();
  const startDate=document.getElementById('popup-start')?.value||'';
  const endDate=document.getElementById('popup-end')?.value||'';
  if(enabled&&!title){toast('제목을 입력해주세요','error');return;}
  if(enabled&&!body){toast('내용을 입력해주세요','error');return;}
  const cfg={enabled,title,body,startDate,endDate};
  await sb.from('app_settings').upsert({key:'popup_notice',value:JSON.stringify(cfg)},{onConflict:'key'});
  addLog('popup_notice_updated',ME.id);
  toast('팝업 공지가 저장됐습니다','success');
}

function adminPreviewPopup(){
  const title=(document.getElementById('popup-title')?.value||'').trim()||'(제목 없음)';
  const body=(document.getElementById('popup-body')?.value||'').trim()||'(내용 없음)';
  _showPopupNoticeModal({title,body});
}

function adminResetMyPopupDismiss(){
  localStorage.removeItem('popup_dismissed');
  toast('초기화됐습니다. 다음 앱 진입 시 팝업이 다시 표시됩니다','success');
}

/* 앱 진입 시 팝업 체크 — core.js showApp()에서 호출 */
async function checkAndShowPopupNotice(){
  try{
    const {data}=await sb.from('app_settings').select('value').eq('key','popup_notice').maybeSingle();
    let cfg={enabled:false};
    try{cfg=JSON.parse(data?.value||'{}');}catch(e){}
    if(!cfg.enabled||!cfg.title) return;
    // 날짜 범위 체크
    // KST 기준 오늘 날짜
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
    if(cfg.startDate&&today<cfg.startDate) return;
    if(cfg.endDate&&today>cfg.endDate) return;
    // 다시보지않기 체크 (dismissKey = title+startDate)
    const dismissKey='popup_dismissed_'+btoa(encodeURIComponent(cfg.title+(cfg.startDate||'')));
    if(localStorage.getItem(dismissKey)) return;
    _showPopupNoticeModal(cfg, dismissKey);
  }catch(e){console.warn('popup check err',e);}
}

function _showPopupNoticeModal(cfg, dismissKey){
  const existing=document.getElementById('popup-notice-overlay');
  if(existing) existing.remove();
  const overlay=document.createElement('div');
  overlay.id='popup-notice-overlay';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:9000;display:flex;align-items:center;justify-content:center;padding:20px;';
  overlay.innerHTML=`
    <div style="background:var(--surface,var(--bg));border-radius:20px;padding:0;width:100%;max-width:380px;box-shadow:0 12px 40px rgba(0,0,0,.5);overflow:hidden;">
      <!-- 헤더 -->
      <div style="background:var(--primary);padding:16px 20px;display:flex;align-items:center;gap:8px;">
        <span style="font-size:1.1rem;">📢</span>
        <span style="font-weight:700;font-size:.95rem;color:#fff;flex:1;">${escHtml(cfg.title)}</span>
      </div>
      <!-- 본문 -->
      <div style="padding:18px 20px;white-space:pre-wrap;font-size:.88rem;line-height:1.75;color:var(--text);">${escHtml(cfg.body)}</div>
      <!-- 푸터 -->
      <div style="padding:12px 20px 16px;display:flex;flex-direction:column;gap:8px;">
        <button onclick="document.getElementById('popup-notice-overlay').remove();"
          style="width:100%;padding:12px;border-radius:10px;border:none;background:var(--primary);color:#fff;font-family:inherit;font-size:.92rem;font-weight:700;cursor:pointer;">확인</button>
        ${dismissKey?`<button onclick="localStorage.setItem('${dismissKey}','1');document.getElementById('popup-notice-overlay').remove();"
          style="width:100%;padding:9px;border-radius:10px;border:1px dashed var(--border);background:none;color:var(--text-muted);font-family:inherit;font-size:.78rem;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-bell-off"/></svg>다시 보지 않기</button>`:''}
      </div>
    </div>`;
  document.body.appendChild(overlay);
}


/* ── 프로필 사진 용량 줄이기 (2026-11-15): 120KB 넘는 사진을 320px JPEG로 줄여 서버(api/admin/avatar-shrink)가 교체 ── */
function _shrinkImageB64(blob,max=320,q=0.85){
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(blob), img=new Image();
    img.onload=()=>{
      URL.revokeObjectURL(url);
      let w=img.width,h=img.height; const r=Math.min(1,max/Math.max(w,h)); w=Math.round(w*r); h=Math.round(h*r);
      const c=document.createElement('canvas'); c.width=w; c.height=h;
      c.getContext('2d').drawImage(img,0,0,w,h);
      resolve(c.toDataURL('image/jpeg',q).split(',')[1]);
    };
    img.onerror=reject; img.src=url;
  });
}
async function adminShrinkAvatars(btn){
  if(ME.role!=='admin') return;
  const{data:us}=await sb.from('profiles').select('id,name,avatar_url').not('avatar_url','is',null);
  const session=await sb.auth.getSession(); const token=session.data.session?.access_token;
  if(!token){toast('로그인 세션 없음','error');return;}
  if(btn){btn.disabled=true;btn.textContent='확인 중...';}
  let done=0,skip=0,fail=0,before=0,after=0;
  for(const u of us||[]){
    try{
      const blob=await (await fetch(u.avatar_url,{cache:'no-store'})).blob();
      if(blob.size<=120*1024){skip++;continue;}
      const b64=await _shrinkImageB64(blob);
      const res=await fetch('/api/admin/avatar-shrink',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({user_id:u.id,b64})});
      const j=await res.json();
      if(!res.ok||!j.ok) throw new Error(j.error||res.status);
      before+=blob.size; after+=j.bytes; done++;
      if(btn) btn.textContent=`줄이는 중 ${done}명...`;
    }catch(e){console.warn('[avatar-shrink]',u.name,e);fail++;}
  }
  window._awardAvatars=null; window._profilesCache=null;
  if(btn){btn.disabled=false;btn.textContent='사진 용량 줄이기';}
  toast(`사진 ${done}장 줄임 (${Math.round(before/1024)}KB → ${Math.round(after/1024)}KB)${skip?` · ${skip}장은 이미 작음`:''}${fail?` · 실패 ${fail}`:''}`,fail?'error':'success');
  addLog(`프로필 사진 용량 줄이기: ${done}장`,ME.id);
}
