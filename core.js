/**
 * 새벽민턴 AM BADMINTON
 * app.js - 메인 애플리케이션 로직
 */

/* ── CONFIG ── */
const SUPABASE_URL  = 'https://wkclmrbdsinvliaaqjol.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndrY2xtcmJkc2ludmxpYWFxam9sIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI4NjA1MzcsImV4cCI6MjA4ODQzNjUzN30.442P3qAs4NahcXEqZ0tMAlco9bb6qnj2CsREIH21Ltc';
// SUPABASE_SERVICE 키는 제거됨 → /api/admin/* 서버리스 함수가 처리
const APP_URL = 'https://ambm.vercel.app';
// 후생동TV 앱 안에 끼워 넣기(?embed=hsdtv, 2026-10-05) — 부모(후생동TV)가 연동해 둔 로그인 정보를 넘겨받는다.
// 메시지는 후생동TV 주소에서 온 것만 받는다.
const HSDTV_ORIGIN='https://hsdtv.vercel.app';
const _EMBED_HSDTV=window.self!==window.top && new URLSearchParams(location.search).get('embed')==='hsdtv';
if(_EMBED_HSDTV) document.documentElement.classList.add('embed-hsdtv');   // 상단 여백은 후생동TV 틀이 맡는다 (app.css)

const {createClient}=supabase;
// profiles 공개 칼럼 — email은 2026-10-05부터 조회 차단(관리자는 ambm_admin_profile_emails RPC, 본인은 세션)
const PROFILE_COLS='id,name,role,status,provider,wins,losses,games,exclude_stats,created_at,updated_at,avatar_url';
const sb=createClient(SUPABASE_URL,SUPABASE_ANON,{
  auth:{
    redirectTo:APP_URL,
    autoRefreshToken:true,
    persistSession:true,
    detectSessionInUrl:true,
    storageKey:'ambm-auth-token',
    storage:window.localStorage,
  }
});

/* ── STATE ── */
let ME=null, AUTH_USER_ID=null, currentPage='', rankTab='all', sortBy='ci', sortDir=1; // sortDir: 1=내림차순, -1=오름차순
let _explicitLogout=false; // 명시적 로그아웃 여부 (네트워크 오류 구분용)
let regMatchType='doubles', adminTab='pending', editMatchId='';

let _allMatchesCache=[];window._allMatchesCache=_allMatchesCache;

/* 전체 행 조회 (2026-12-31): Supabase는 한 번에 1000행까지만 준다 — 승인 경기가 1000건을 넘어 나머지가 말없이 빠졌다.
   1000행씩 두 쪽을 동시에 받고, 더 있으면 이어서 받는다. make는 호출할 때마다 새 조회문을 만드는 함수.
   쪽 사이 중복·누락이 없도록 마지막 정렬 기준으로 id를 붙인다. 반환은 {data,error}로 일반 조회와 같다. */
async function fetchAllRows(make){
  const SIZE=1000, page=i=>make().order('id',{ascending:true}).range(i*SIZE,(i+1)*SIZE-1);
  const rows=[];
  for(let i=0;;i+=2){
    const res=await Promise.all([page(i),page(i+1)]);
    for(const r of res){
      if(r.error) return {data:null,error:r.error};
      rows.push(...r.data);
      if(r.data.length<SIZE) return {data:rows,error:null};
    }
  }
}
let commTab='all';
let _directInputA=false, _directInputB=false;

function myPlayerId(){return ME?.player_id||ME?.id||null;}

/* 홈 첫 화면이 다 그려지면 풀리는 약속 — 로딩 화면을 그때 걷는다 */
window._homeReady=new Promise(r=>{window._homeReadyDone=r;});
/* ── BOOT ── */
window.addEventListener('DOMContentLoaded',async()=>{
  // 로고 이미지 주입 (logo.js의 base64 사용)
  const _applyLogo = () => {
    if(!window.AM_LOGO_B64) return;
    ['login-logo','loading-logo'].forEach(id=>{
      const el=document.getElementById(id);
      if(el && !el.src) el.src=window.AM_LOGO_B64;
    });
  };
  _applyLogo();
  // 다크모드 토글 시 필터 재적용
  window._logoApplyFn = _applyLogo;
  let _authResolved=false;
  let _safetyTimer=null;

  const _resolveAuth=async(isNewLogin)=>{
    if(_authResolved) return;
    _authResolved=true;
    clearTimeout(_safetyTimer);
    initTheme();initFontScale();document.body.classList.add('ready');
    if(ME&&ME.status==='approved'){
      // 홈을 로딩 화면 '아래'에서 다 그린 뒤 걷어낸다 (예전엔 걷은 다음에 그리기 시작해 빈 홈이 보였다). 최대 4초까지만 기다림
      showApp();
      await Promise.race([window._homeReady,new Promise(r=>setTimeout(r,4000))]);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      await fadeOutLoading();
      if(isNewLogin) toast(`어서오세요, ${ME.name}님!`,'success');
      return;
    }
    await fadeOutLoading();
    if(!ME) showLogin();
    else if(ME.status==='pending') showPendingScreen(ME.name);
    else{await sb.auth.signOut();showLogin();}
  };

  // ── 0. 후생동TV 안이면 로그인 정보를 먼저 받는다 (최대 4초 대기 후 평소대로 진행) ──
  if(_EMBED_HSDTV){
    await new Promise(res=>{
      const t=setTimeout(res,4000);
      window.addEventListener('message',async e=>{
        if(e.origin!==HSDTV_ORIGIN||e.source!==window.parent) return;
        const d=e.data||{};
        if(d.type!=='ambm-session'||!d.access_token||!d.refresh_token) return;
        // 후생동TV의 라이트·다크 모드를 따른다 — 부팅 때 initTheme()이 이 값을 읽는다
        if(typeof d.light==='boolean') localStorage.setItem('theme',d.light?'light':'dark');
        try{
          const{data:{session:cur}}=await sb.auth.getSession();
          if(cur?.refresh_token!==d.refresh_token) await sb.auth.setSession({access_token:d.access_token,refresh_token:d.refresh_token});
        }catch(err){ console.warn('[embed] setSession',err); }
        clearTimeout(t);res();
      });
      window.parent.postMessage({type:'ambm-ready'},HSDTV_ORIGIN);
    });
    // 끼워 넣은 화면은 아이폰 홈바 높이(safe-area)를 0으로 받는다 → 부모가 잰 자기 메뉴 띄움 높이를 그대로 쓴다
    window.addEventListener('message',e=>{
      if(e.origin!==HSDTV_ORIGIN||e.source!==window.parent) return;
      const d=e.data||{};
      if(d.type==='ambm-layout'&&Number.isFinite(d.navLift)&&d.navLift>=0&&d.navLift<80) document.documentElement.style.setProperty('--nav-lift',Math.round(d.navLift)+'px');
      // 다시 열 때 후생동TV 테마가 바뀌어 있으면 맞춘다
      if(d.type==='ambm-theme-set'&&typeof d.light==='boolean'&&document.body.classList.contains('light-mode')!==d.light) toggleDarkMode();
    });
    // 라이트·다크 모드를 부모에게 알려 후생동TV 상단 줄 색을 맞춘다
    const _postTheme=()=>{
      const h=document.querySelector('.app-header');
      const cs=h?getComputedStyle(h):null;
      window.parent.postMessage({type:'ambm-theme',light:document.body.classList.contains('light-mode'),bg:cs?.backgroundColor||'',fg:cs?.color||'',line:cs?.borderBottomColor||''},HSDTV_ORIGIN);
    };
    new MutationObserver(()=>setTimeout(_postTheme,50)).observe(document.body,{attributes:true,attributeFilter:['class']});
    setTimeout(_postTheme,300);
    // 이 화면이 로그인 정보를 갱신하면 부모에게 돌려준다 (두 곳이 따로 갱신하다 충돌해 로그아웃되는 것 방지)
    sb.auth.onAuthStateChange((ev,s)=>{
      if(s&&(ev==='TOKEN_REFRESHED'||ev==='SIGNED_IN')) window.parent.postMessage({type:'ambm-session-update',access_token:s.access_token,refresh_token:s.refresh_token},HSDTV_ORIGIN);
    });
  }

  // ── 1. getSession() 즉시 호출 — PWA 재시작 시 캐시 세션 복원 핵심 ──
  try{
    const{data:{session}}=await sb.auth.getSession();
    if(session?.user){
      try{ await loadProfile(session.user); }catch(e){ console.warn('[boot] loadProfile err',e); }
      await _resolveAuth(false);
    }
  }catch(e){ console.warn('[boot] getSession err',e); }

  // ── 2. 안전장치: 5초 후에도 미해결이면 강제 표시 ──
  if(!_authResolved){
    _safetyTimer=setTimeout(async()=>{
      if(!_authResolved){
        console.warn('[AMBM] safety timeout');
        initTheme();initFontScale();document.body.classList.add('ready');
        await fadeOutLoading();
        ME?showApp():showLogin();
      }
    },5000);
  }

  // ── 3. 이후 상태 변경 감지 ──
  sb.auth.onAuthStateChange(async(event,session)=>{
    if(event==='INITIAL_SESSION'){
      if(_authResolved) return;
      if(session?.user){
        try{ await loadProfile(session.user); }catch(e){ console.warn('[auth] INITIAL_SESSION err',e); }
        await _resolveAuth(false);
      } else {
        await _resolveAuth(false);
      }
    } else if(event==='SIGNED_IN'){
      // 이메일 로그인은 doEmailLogin()이 직접 처리
      if(session?.user?.app_metadata?.provider==='email') return;
      if(_authResolved) return;
      try{
        if(session?.user) await loadProfile(session.user);
      }catch(e){ console.error('[auth] SIGNED_IN loadProfile err',e); }
      await _resolveAuth(true);
    } else if(event==='SIGNED_OUT'){
      // 명시적 로그아웃이 아니면 세션 재확인 1회 시도
      if(!_explicitLogout){
        try{
          const{data:{session:s}}=await sb.auth.getSession();
          if(s?.user){
            await loadProfile(s.user);
            if(ME?.status==='approved') return; // 세션 복원 성공 → 로그아웃 무시
          }
        }catch(e){}
      }
      _explicitLogout=false;
      _authResolved=false;
      ME=null;AUTH_USER_ID=null;
      initTheme();initFontScale();document.body.classList.add('ready');
      showLogin();
    } else if(event==='TOKEN_REFRESHED'){
      if(session?.user&&ME&&session.user.id===(AUTH_USER_ID||ME.id)) return;
      try{ if(session?.user) await loadProfile(session.user); }catch(e){}
    }
  });

  if(window.location.hash.includes('access_token')||window.location.search.includes('code=')){
    setTimeout(()=>window.history.replaceState({},'',window.location.pathname),500);
  }
});

async function fadeOutLoading(){
  // 새벽→아침 연출(1.8초)이 너무 일찍 끊기지 않게 최소 1.3초는 보여 준다 (그 전에 준비돼도 잠깐 기다림)
  const MIN=1300, shown=window.__ldShown||0, wait=shown?Math.max(0,MIN-(performance.now()-shown)):0;
  if(wait) await new Promise(r=>setTimeout(r,wait));
  return new Promise(r=>{const ls=document.getElementById('loading-screen');ls.classList.add('hidden');setTimeout(()=>{ls.style.display='none';r();},450);});
}

/* ── 카카오 신규 가입: 이름 입력 ── */
async function _promptKakaoName(authUser){
  return new Promise(resolve=>{
    // 카카오 메타데이터에서 닉네임 먼저 시도
    const overlay=document.createElement('div');
    overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
    overlay.innerHTML=`
      <div style="background:var(--surface);border-radius:20px;padding:28px 22px;width:100%;max-width:360px;box-shadow:0 8px 32px rgba(0,0,0,.4);">
        <div style="font-family:'Black Han Sans',sans-serif;font-size:1.2rem;margin-bottom:6px;">🏸 새벽민턴</div>
        <div style="font-size:.88rem;color:var(--text-muted);margin-bottom:18px;">사용할 이름을 입력해 주세요</div>
        <input id="_kakao_name_input" class="form-input" placeholder="이름 (예: 홍길동)" value="" style="margin-bottom:14px;">
        <button id="_kakao_name_btn" class="btn btn-primary" style="width:100%;padding:12px;font-size:.95rem;">확인</button>
        <div style="font-size:.72rem;color:var(--text-muted);margin-top:10px;text-align:center;">이름은 이후 설정에서 변경할 수 없습니다</div>
      </div>`;
    document.body.appendChild(overlay);
    const input=overlay.querySelector('#_kakao_name_input');
    const btn=overlay.querySelector('#_kakao_name_btn');
    input.focus();
    const confirm=()=>{
      const name=input.value.trim();
      if(!name){input.style.borderColor='var(--danger)';input.focus();return;}
      overlay.remove();
      resolve(name);
    };
    btn.onclick=confirm;
    input.onkeydown=e=>{if(e.key==='Enter')confirm();};
  });
}


async function loadProfile(authUser){
  AUTH_USER_ID=authUser.id;
  const{data:effectiveId,error:linkError}=await sb.rpc('ambm_my_player_id');
  const profileId=(!linkError&&effectiveId)||authUser.id;
  // 네트워크 불안정 대비 최대 3회 재시도
  let data,error;
  for(let _attempt=0;_attempt<3;_attempt++){
    const res=await sb.from('profiles').select(PROFILE_COLS).eq('id',profileId).single();
    data=res.data; error=res.error;
    if(!error||error.code==='PGRST116') break;
    await new Promise(r=>setTimeout(r,800*(_attempt+1)));
  }
  const pn=localStorage.getItem('kakao_pending_name');
  if(pn) localStorage.removeItem('kakao_pending_name');
  // 가입 트리거(handle_new_user)가 카카오 닉네임으로 프로필을 먼저 만들어 두므로, 적어 둔 이름은 이름 확인 팝업이 채운다
  window._kakaoNick=authUser.user_metadata?.name||authUser.user_metadata?.full_name||authUser.user_metadata?.nickname||'';
  window._kakaoPendingName=pn||'';
  if(error?.code==='PGRST116'){
    // 카카오 신규 가입: 이름 입력 팝업
    const isKakao=(authUser.app_metadata?.provider==='kakao');
    let name=pn||'';
    if(isKakao&&!name){
      name=await _promptKakaoName(authUser);
    }
    if(!name) name=authUser.user_metadata?.full_name||authUser.user_metadata?.name||authUser.user_metadata?.nickname||authUser.email?.split('@')[0]||'신규회원';
    const{data:np,error:insErr}=await sb.from('profiles').upsert({
      id:authUser.id,email:authUser.email||'',name,role:'user',status:'pending',
      provider:authUser.app_metadata?.provider||'email',
      wins:0,losses:0,games:0
    }).select(PROFILE_COLS).single();
    if(insErr) console.error('profile insert error',insErr);
    if(np) ME=np;
    addLog(`신규 가입: ${name}`);
  } else if(data){
    ME=data;
  }
  if(ME){
    ME.email=authUser.email||'';
    ME.auth_id=authUser.id;
    ME.player_id=profileId;
    ME.linked_account=profileId!==authUser.id;
  }
  // 비회원 기록 자동 연계 — 가입 순간 1회가 아니라 매 로그인마다(멱등: 이름 일치 + id null 슬롯만).
  // 가입 시점에 배포·캐시 타이밍으로 놓쳐도 다음 접속에서 자동 치유 (심재성 케이스 재발 방지)
  if(ME&&!ME.linked_account) sb.rpc('link_guest_matches').then(({data:n,error})=>{ if(!error&&n>0) console.log(`[연계] 비회원 기록 ${n}건 자동 연결`); });
}


/* ── AUTH ── */

async function _linkGuestMatchesToUser(userId, name){
  if(!name||!userId) return;
  try{
    // a1_name, a2_name, b1_name, b2_name 이 일치하고 id가 null인 경기 찾아서 연결
    const cols=[
      {nameCol:'a1_name',idCol:'a1_id'},
      {nameCol:'a2_name',idCol:'a2_id'},
      {nameCol:'b1_name',idCol:'b1_id'},
      {nameCol:'b2_name',idCol:'b2_id'},
    ];
    for(const {nameCol,idCol} of cols){
      const{data:rows}=await sb.from('matches').select('id').eq(nameCol,name).is(idCol,null);
      if(rows&&rows.length){
        const ids=rows.map(r=>r.id);
        // 한 번에 업데이트
        await sb.from('matches').update({[idCol]:userId}).in('id',ids);
      }
    }
  }catch(e){console.warn('guest link error',e);}
}

async function kakaoLoginDirect(){
  const{error}=await sb.auth.signInWithOAuth({provider:'kakao',options:{redirectTo:APP_URL,scopes:'profile_nickname,account_email',queryParams:{prompt:'select_account'},skipBrowserRedirect:false}});
  if(error) toast('카카오 로그인 오류: '+error.message,'error');
}
async function kakaoSignup(){
  if(!document.getElementById('privacy-agree')?.checked){toast('개인정보 수집·이용 동의가 필요합니다','error');return;}
  // 카카오 화면에 다녀오면 폼 값이 사라진다 → 떠나기 전에 저장
  try{
    const nm=document.getElementById('signup-name')?.value.trim()||'';
    if(nm) localStorage.setItem('kakao_pending_name',nm); else localStorage.removeItem('kakao_pending_name');
  }catch(e){}
  const{error}=await sb.auth.signInWithOAuth({provider:'kakao',options:{redirectTo:APP_URL,scopes:'profile_nickname,account_email',queryParams:{prompt:'select_account'}}});
  if(error) toast('오류: '+error.message,'error');
}
async function doEmailLogin(){
  const email=document.getElementById('login-email').value.trim();
  const pw=document.getElementById('login-pw').value;
  if(!email||!pw){toast('이메일/비밀번호 입력','error');return;}
  // 버튼 로딩 상태
  const btn=document.querySelector('#login-page .btn-primary');
  if(btn){btn.disabled=true;btn.textContent='로그인 중...';}
  try{
    const{data,error}=await sb.auth.signInWithPassword({email,password:pw});
    if(error){toast(error.message.includes('Invalid')?'이메일 또는 비밀번호 오류':error.message,'error');return;}
    await loadProfile(data.user);
    // 프로필 로드 실패 시 최대 2회 재시도
    for(let i=0;i<2&&!ME;i++){
      await new Promise(r=>setTimeout(r,800));
      await loadProfile(data.user);
    }
    if(!ME){toast('프로필 로드 실패, 다시 시도해 주세요','error');return;}
    if(ME.status==='pending'){showPendingScreen(ME.name);return;}
    if(ME.status==='rejected'){toast('이용 불가 계정','error');await sb.auth.signOut();ME=null;AUTH_USER_ID=null;return;}
    addLog(`로그인: ${ME.name}`,ME.id);
    showApp();toast(`어서오세요, ${ME.name}님!`,'success');
  } finally {
    if(btn){btn.disabled=false;btn.textContent='로그인';}
  }
}
async function doEmailSignup(){
  if(!document.getElementById('privacy-agree')?.checked){toast('개인정보 수집·이용 동의가 필요합니다','error');return;}
  const name=document.getElementById('signup-name').value.trim();
  const email=document.getElementById('signup-email').value.trim();
  const pw=document.getElementById('signup-pw').value;
  if(!name){toast('이름 입력','error');return;}
  if(!email){toast('이메일 입력','error');return;}
  if(!pw||pw.length<4){toast('비밀번호 4자 이상 입력','error');return;}
  try {
    const res=await fetch('/api/admin/signup',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email,password:pw,name})
    });
    const json=await res.json();
    if(!res.ok){toast('가입 실패: '+(json.error||res.status),'error');return;}
    toast('가입 신청 완료! 관리자 승인 후 로그인 가능합니다','success');
    ['signup-name','signup-email','signup-pw'].forEach(id=>document.getElementById(id).value='');
  } catch(e){toast('가입 실패: '+e.message,'error');}
}

/* ── 글자 크기 ── */
const _FONT_STEPS=[
  {size:15,label:'작게',    sub:'기본보다 작음'},
  {size:17,label:'보통',    sub:'기본 크기'},
  {size:19,label:'크게',    sub:'기본보다 큼'},
  {size:21,label:'매우 크게',sub:'최대 크기'},
];
let _fontStepIdx=1; // 기본 보통(17px) — 2026-10-04 한 단계씩 상향(예전 '크게'=새 '보통')
function applyFontScale(idx,save=true){
  idx=Math.max(0,Math.min(_FONT_STEPS.length-1,idx));
  _fontStepIdx=idx;
  const step=_FONT_STEPS[idx];
  document.documentElement.style.fontSize=step.size+'px';
  if(save) localStorage.setItem('font_scale_idx2',idx);
  const label=document.getElementById('font-scale-label');
  const sub=document.getElementById('font-scale-sub');
  if(label) label.textContent=step.label;
  if(sub)   sub.textContent=step.sub;
  const bar=document.getElementById('font-scale-bar');
  if(bar) bar.style.width=(idx/(_FONT_STEPS.length-1)*100)+'%';
}
function adjustFontScale(delta){ applyFontScale(_fontStepIdx+delta); }
function initFontScale(){
  let saved=localStorage.getItem('font_scale_idx2');
  if(saved===null){
    // 단계 상향 전 저장값은 한 칸 내려서 보던 크기 유지 (예전 '크게' 17px → 새 '보통' 17px)
    const old=localStorage.getItem('font_scale_idx');
    if(old!==null){
      saved=String(Math.max(0,parseInt(old)-1));
      localStorage.setItem('font_scale_idx2',saved);
      localStorage.removeItem('font_scale_idx');
    }
  }
  applyFontScale(saved!==null?parseInt(saved):1,false);
}

/* ── DARK MODE ── */
function toggleDarkMode(){
  document.body.style.transition='background .3s,color .3s';
  const isLight=document.body.classList.toggle('light-mode');
  localStorage.setItem('theme', isLight?'light':'dark');
  _updateDmUI(isLight);
  // PWA status bar 색상 동적 업데이트
  const tc=document.getElementById('meta-theme-color');
  if(tc) tc.content=isLight?'#F8FAFC':'#0A0E1A';
  const cs=document.getElementById('meta-color-scheme');
  if(cs) cs.content=isLight?'light':'dark';
  document.documentElement.style.colorScheme=isLight?'light':'dark';
  setTimeout(()=>document.body.style.transition='',350);
  if(window._logoApplyFn) setTimeout(window._logoApplyFn,10);
}
function _updateDmUI(isLight){
  const icon=document.getElementById('dm-icon'); const btn=document.getElementById('btn-darkmode');
  if(icon) icon.textContent=isLight?'☀️':'🌙';
  if(btn){btn.style.background=isLight?'rgba(255,255,255,.6)':'rgba(0,0,0,.25)';btn.style.color=isLight?'#1a202c':'#fff';btn.style.borderColor=isLight?'rgba(0,0,0,.15)':'rgba(255,255,255,.15)';}
  // 헤더 테마 버튼: 누르면 바뀔 모드를 선 아이콘으로 (라이트에선 달, 다크에선 해)
  const icon2=document.getElementById('dm-icon-app');
  if(icon2) icon2.innerHTML=`<svg class="ic" aria-hidden="true"><use href="#i-${isLight?'moon':'sun'}"/></svg>`;
}
function initTheme(){
  const saved=localStorage.getItem('theme');
  const isLight=saved==='light';
  if(isLight) document.body.classList.add('light-mode');
  _updateDmUI(isLight);
  const tc=document.getElementById('meta-theme-color');
  if(tc) tc.content=isLight?'#F8FAFC':'#0A0E1A';
  const cs=document.getElementById('meta-color-scheme');
  if(cs) cs.content=isLight?'light':'dark';
  document.documentElement.style.colorScheme=isLight?'light':'dark';
}
async function doLogout(){
  if(ME) addLog(`로그아웃: ${ME.name}`,ME.id);
  _explicitLogout=true;
  await sb.auth.signOut();ME=null;AUTH_USER_ID=null;showLogin();
}

function showLogin(){document.getElementById('pending-screen')?.remove();document.getElementById('app').style.display='none';document.getElementById('login-page').style.display='block';}
function showApp(){document.getElementById('pending-screen')?.remove();document.getElementById('login-page').style.display='none';document.getElementById('app').style.display='flex';initApp();}
function showPendingScreen(name){
  // 승인될 때까지 10초마다 상태 체크
  if(window._pendingChecker) clearInterval(window._pendingChecker);
  window._pendingChecker=setInterval(async()=>{
    if(!ME) return;
    const{data:prof}=await sb.from('profiles').select('status,role').eq('id',ME.id).single();
    if(prof?.status==='approved'){
      clearInterval(window._pendingChecker);window._pendingChecker=null;
      ME={...ME,...prof};
      document.getElementById('pending-screen')?.remove();
      showApp();toast(`어서오세요, ${ME.name}님!`,'success');
    }
  },10000);
  document.getElementById('login-page').style.display='none';document.getElementById('app').style.display='none';
  document.getElementById('pending-screen')?.remove();
  const el=document.createElement('div');el.id='pending-screen';
  el.style.cssText='position:fixed;inset:0;background:var(--bg);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:300;padding:32px 24px;text-align:center;';
  el.innerHTML=`<div style="font-size:3.5rem;margin-bottom:16px;">⏳</div>
    <div style="font-family:Black Han Sans,sans-serif;font-size:1.5rem;color:var(--primary);margin-bottom:8px;">승인 대기 중</div>
    <div style="color:var(--text-muted);font-size:.9rem;margin-bottom:24px;line-height:1.7;"><b style="color:var(--text);">${name}</b>님, 가입 신청이 완료되었습니다.<br>관리자 승인 후 서비스를 이용할 수 있어요.</div>
    <button onclick="doLogoutFromPending()" style="background:var(--bg2);border:1px solid var(--border);color:var(--text-muted);border-radius:10px;padding:10px 24px;font-family:inherit;cursor:pointer;"><svg class="ic" aria-hidden="true"><use href="#i-logout"/></svg>로그아웃</button>`;
  document.body.appendChild(el);  _confirmKakaoName();
}
/* ── 카카오 가입자 이름 확인 (2026-10-08) ──
   가입 트리거가 카카오 닉네임으로 프로필을 만들고, 폼에 적은 이름은 카카오 화면에 다녀오며 사라질 수 있다.
   승인 대기 중인 카카오 가입자에게 실명을 한 번 확인받는다. 확인하면 이 기기에선 다시 안 묻는다. */
function _confirmKakaoName(){
  if(!ME||ME.provider!=='kakao'||ME.status!=='pending') return;
  const key='name_ok_'+ME.id;
  try{ if(localStorage.getItem(key)) return; }catch(e){}
  if(document.getElementById('kakao-name-confirm')) return;
  const nick=window._kakaoNick||'';
  const pre=window._kakaoPendingName||((ME.name&&ME.name!==nick)?ME.name:'');
  const ov=document.createElement('div');ov.id='kakao-name-confirm';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;';
  ov.innerHTML=`<div style="background:var(--surface);border-radius:20px;padding:26px 22px;width:100%;max-width:360px;box-shadow:0 8px 32px rgba(0,0,0,.4);">
      <div style="font-weight:800;font-size:1.1rem;margin-bottom:6px;">이름을 확인해 주세요</div>
      <div style="font-size:.85rem;color:var(--text-muted);margin-bottom:16px;line-height:1.6;">카카오톡 닉네임 대신 동호회에서 쓸 실명을 적어 주세요.</div>
      <input id="kn-name" class="form-input" maxlength="20" placeholder="이름 (예: 홍길동)" value="${escHtml(pre)}" oninput="this.value=this.value.replace(/[0-9]/g,'')" style="width:100%;margin-bottom:12px;">
      <div id="kn-err" style="display:none;color:var(--danger);font-size:.8rem;font-weight:700;margin-bottom:10px;"></div>
      <button id="kn-ok" class="btn btn-primary" style="width:100%;padding:12px;">확인</button>
    </div>`;
  document.body.appendChild(ov);
  const $=id=>ov.querySelector('#'+id), err=m=>{const d=$('kn-err');d.textContent=m;d.style.display='block';};
  $('kn-name').focus();
  $('kn-ok').onclick=async()=>{
    const name=$('kn-name').value.trim();
    if(!name) return err('이름을 입력해 주세요');
    if(/[<>"'`&\\]/.test(name)) return err('이름에 쓸 수 없는 기호가 있어요');
    $('kn-ok').disabled=true;
    const{error}=await sb.from('profiles').update({name}).eq('id',ME.id);
    $('kn-ok').disabled=false;
    if(error) return err('저장 실패: '+error.message);
    ME={...ME,name};
    try{ localStorage.setItem(key,'1'); }catch(e){}
    window._kakaoPendingName='';
    ov.remove();
    showPendingScreen(ME.name);
  };
}
async function doLogoutFromPending(){_explicitLogout=true;await sb.auth.signOut();ME=null;AUTH_USER_ID=null;document.getElementById('pending-screen')?.remove();showLogin();}
function switchTab(t){
  document.querySelectorAll('.login-tab').forEach((el,i)=>el.classList.toggle('active',(i===0&&t==='login')||(i===1&&t==='signup')));
  document.querySelectorAll('.login-panel').forEach(p=>p.classList.remove('active'));
  document.getElementById('panel-'+t).classList.add('active');
}

/* ── INIT ── */
/* ── 날씨 (Open-Meteo fallback) ── */
const _WX_LAT=36.3543, _WX_LON=127.3782; // 대전 서구 둔산동
function _wxEmojiFromWmo(code,isDay){
  const d=(typeof isDay==='number')?isDay===1:((new Date().getHours())>=6&&(new Date().getHours())<20);
  const c=Number(code)||0;
  if(c===0) return d?'☀️':'🌙';
  if(c<=2)  return d?'🌤️':'☁️';
  if(c===3) return '☁️';
  if(c===45||c===48) return '🌫️';
  if(c>=51&&c<=57) return '🌦️';
  if(c>=61&&c<=67) return '🌧️';
  if(c>=71&&c<=77) return '🌨️';
  if(c>=80&&c<=82) return '🌧️';
  if(c>=85&&c<=86) return '🌨️';
  if(c>=95) return '⛈️';
  return d?'☀️':'🌙';
}
/* 2026-11-15 헤더 정리: 날씨는 이모지 대신 짧은 글자(맑음·구름·흐림·비·눈·안개·뇌우) */
function _wxLabelFromWmo(code){
  const c=Number(code)||0;
  if(c===0) return '맑음'; if(c<=2) return '구름'; if(c===3) return '흐림';
  if(c===45||c===48) return '안개'; if(c>=95) return '뇌우';
  if((c>=71&&c<=77)||(c>=85&&c<=86)) return '눈';
  if(c>=51) return '비'; return '';
}
async function _updateHeaderWeather(){
  const el=document.getElementById('hdr-weather');
  if(!el) return;
  try{
    const cached=JSON.parse(localStorage.getItem('wx_ambm_v1')||'null');
    if(cached&&Date.now()-cached.ts<60000&&cached.label!==undefined){
      el.innerHTML=`<span>${cached.label}</span><span style="font-weight:600;">${cached.temp}°</span>`;
      return;
    }
    const u=`https://api.open-meteo.com/v1/forecast?latitude=${_WX_LAT}&longitude=${_WX_LON}&current=temperature_2m,weathercode,is_day&timezone=Asia%2FSeoul`;
    const res=await fetch(u);
    const j=await res.json();
    const cur=j?.current;
    if(!cur) throw new Error('no data');
    const label=_wxLabelFromWmo(cur.weathercode);
    const temp=Math.round(cur.temperature_2m);
    localStorage.setItem('wx_ambm_v1',JSON.stringify({label,temp,ts:Date.now()}));
    el.innerHTML=`<span>${label}</span><span style="font-weight:600;">${temp}°</span>`;
  }catch(e){ el.textContent=''; }
}
let _wxInterval=null;
function _startWeatherInterval(){
  if(_wxInterval) clearInterval(_wxInterval);
  _wxInterval=setInterval(_updateHeaderWeather,60000);
}

function initApp(){
  refreshHeader();buildNav();
  if(typeof refreshCommBadge==='function') refreshCommBadge(); // 소식 안 읽은 글 숫자
  // 홈을 그린 뒤 쉬는 틈에 기록탭·소식탭 데이터를 미리 받아 둔다 (첫 진입 로딩 줄이기)
  setTimeout(()=>{
    const go=()=>{ if(typeof prefetchFeed==='function') prefetchFeed(); if(typeof prefetchCommunity==='function') prefetchCommunity(); };
    'requestIdleCallback' in window?requestIdleCallback(go,{timeout:3000}):go();
  },1500);
  ensureSeasonStart(); // 시즌 컷오프 미리 로드 (랭킹·주가 집계용)
  document.getElementById('reg-date').value=todayStr();
  const commWriteBtn=document.getElementById('btn-comm-write');
  if(commWriteBtn) commWriteBtn.style.display=(ME?.role==='admin'||ME?.role==='writer')?'':'none';
  const feedRegBtn=document.getElementById('btn-feed-register');
  if(feedRegBtn) feedRegBtn.style.display=ME?.role==='admin'?'':'none';
  _updateHeaderWeather();
  _startWeatherInterval();
  // 초기 히스토리 스택 설정
  // _guard 엔트리: 이것에 도달하면 앱 종료 대신 대시보드 유지
  window.history.replaceState({page:'dashboard',_guard:true},'','#dashboard');
  // 실제 대시보드 엔트리 (여기서부터 정상 동작)
  window.history.pushState({page:'dashboard'},'','#dashboard');
  goHome();
  // 팝업 공지 체크 (약간 지연 — 페이지 렌더 완료 후)
  setTimeout(()=>{if(typeof checkAndShowPopupNotice==='function') checkAndShowPopupNotice();},800);
}
function refreshHeader(){if(!ME) return; const el=document.getElementById('hdr-name'); if(el) el.textContent=ME.name;}

const NAV_ICONS={
  dashboard:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>`,
  feed:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3h-4.18C14.4 1.84 13.3 1 12 1c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-2 14l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/></svg>`,
  tournament:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5.01 5.01 0 0011 15.9V18H9v2h6v-2h-2v-2.1a5.01 5.01 0 003.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zm-2 3c0 1.65-1.35 3-3 3s-3-1.35-3-3V5h6v3zM5 8V7h2v3.87C5.86 10.43 5 9.29 5 8zm14 0c0 1.29-.86 2.43-2 2.87V7h2v1z"/></svg>`,
  community:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>`,
  balance:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z"/></svg>`,
  admin:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>`,
  settings:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96a7.02 7.02 0 00-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.37 1.04.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.57 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>`,
  register:`<svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`,
  analysis:`<svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><path d="M5 21V9h3v12H5zm5.5 0V3h3v18h-3zM16 21v-8h3v8h-3z"/></svg>`,
  stockmarket:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z"/></svg>`,
};

const USER_NAVS=[
  {id:'dashboard',label:'홈'},
  {id:'feed',label:'기록'},
  {id:'analysis',label:'분석',fab:true},
  {id:'community',label:'소식'},
  {id:'stockmarket',label:'거래소'},
];
const ADMIN_NAVS=[
  {id:'dashboard',label:'홈'},
  {id:'feed',label:'기록'},
  {id:'analysis',label:'분석',fab:true},
  {id:'community',label:'소식'},
  {id:'stockmarket',label:'거래소'},
  {id:'admin',label:'관리'},
];
/* 탭 전환 슬라이드 방향 계산용 순서 (하단 네비 순서 기준) */
const _SLIDE_ORDER=['dashboard','feed','register','analysis','community','stockmarket','stockdetail','balance','tournament','compare','settings','admin','install-guide'];

/* ── iOS PWA 하단 네비 떠오름/스크롤 보정 (hsdTV 이식): 키보드 닫힘 후 visualViewport가
   늦게 복원되며 position:fixed 요소가 화면 중간에 앵커된 채 남는 현상 → 재앵커로 리플로우 유도 ── */
if(window.visualViewport){
  let _vvT=null;
  const _vvFix=()=>{
    clearTimeout(_vvT);
    _vvT=setTimeout(()=>{
      const vv=window.visualViewport;
      if(Math.abs(window.innerHeight-vv.height-vv.offsetTop)<2) window.scrollTo(window.scrollX,window.scrollY);
    },120);
  };
  window.visualViewport.addEventListener('resize',_vvFix);
  window.visualViewport.addEventListener('scroll',_vvFix);
  document.addEventListener('focusout',_vvFix);
}

function buildNav(){
  const navs=ME.role==='admin'?ADMIN_NAVS:USER_NAVS;
  document.getElementById('bottom-nav').innerHTML=navs.map(n=>{
    if(n.fab){
      return `<button class="bottom-nav-item nav-fab" id="nav-${n.id}" onclick="navigateTo('${n.id}')">
        <div class="nav-fab-circle">${NAV_ICONS[n.id]||''}</div>
        <span>${n.label}</span>
      </button>`;
    }
    return `<button class="bottom-nav-item" id="nav-${n.id}" onclick="navigateTo('${n.id}')"><span class="nav-icon">${NAV_ICONS[n.id]||''}</span><span>${n.label}</span></button>`;
  }).join('');
}
function goHome(){navigateTo('dashboard');}
function navigateTo(page){
  const prevPage=currentPage;
  currentPage=page;
  const _overlayPages=['stockmarket','stockdetail'];
  // fixed 오버레이 페이지 닫기
  _overlayPages.forEach(id=>{
    const el=document.getElementById('page-'+id);
    if(el) el.style.display='none';
  });
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active','slide-left'));
  document.querySelectorAll('.bottom-nav-item').forEach(n=>n.classList.remove('active'));
  if(_overlayPages.includes(page)){
    // 오버레이 방식으로 열기
    const oel=document.getElementById('page-'+page);
    if(oel){oel.style.display='block';oel.scrollTop=0;}
  } else {
    const _pel=document.getElementById('page-'+page);
    if(_pel){
      // 탭 이동 방향에 따라 좌/우 슬라이드
      const _pi=_SLIDE_ORDER.indexOf(prevPage), _ni=_SLIDE_ORDER.indexOf(page);
      if(_pi>-1&&_ni>-1&&_ni<_pi) _pel.classList.add('slide-left');
      _pel.classList.add('active');
    }
  }
  document.getElementById('nav-'+page)?.classList.add('active');
  document.querySelector('.app-body').scrollTop=0;
  // 헤더 설정 버튼 활성 상태
  const hsBtn=document.getElementById('btn-header-settings');
  if(hsBtn) hsBtn.style.color=page==='settings'?'var(--primary)':'var(--text-muted)';
  if(page!=='feed' && typeof _detachFeedScroll==='function') _detachFeedScroll();
  if(window.history){
    if(page==='install-guide'){
      window.history.pushState({page:'install-guide',from:prevPage||'settings'},'','#install-guide');
    } else if(window.location.hash!=='#'+page){
      window.history.pushState({page},'','#'+page);
    } else {
      window.history.replaceState({page},'','#'+page);
    }
  }
  switch(page){
    case 'dashboard':Promise.resolve(renderDashboard()).catch(e=>console.error('[dashboard]',e)).finally(()=>window._homeReadyDone?.());break;
    case 'feed':
      window._feedAllMatches=null;
      renderFeed();
      break;
    case 'register':renderRegisterPage();break;
    case 'analysis':renderAnalysisPage();break;
    case 'admin':renderAdminPage();break;
    case 'tournament':renderTournamentPage();break;
    case 'bracket':navigateTo('tournament');break;
    case 'community':renderCommunityPage();break;
    case 'compare':renderComparePage();break;
    case 'balance':renderBalancePage();break;
    case 'settings':renderSettingsPage();break;
    case 'stockmarket':renderStockMarketPage();break;
    case 'stockdetail':renderStockDetailPage();break;
    case 'install-guide':
      const ig=document.getElementById('page-install-guide');
      if(ig){ig.style.display='block';ig.scrollTop=0;}
      break;
  }
}

// 뒤로가기 / 앞으로가기 핸들러
window.addEventListener('popstate',e=>{
  // date-summary 오버레이가 열려있으면 먼저 닫기
  const dsp=document.getElementById('page-date-summary');
  if(dsp&&dsp.style.display==='block'){
    dsp.style.display='none';
    return;
  }
  // install-guide 오버레이가 열려있으면 닫고, 이동 대상 페이지만 렌더 (pushState 없이)
  const ig=document.getElementById('page-install-guide');
  if(ig&&ig.style.display==='block'){
    ig.style.display='none';
    // e.state.page 가 이동 대상 (settings 등) — 아래 공통 렌더로 진행
  }
  // _guard 엔트리에 도달 = 히스토리 바닥 → 대시보드를 다시 쌓아 앱 종료 방지
  if(e.state&&e.state._guard){
    window.history.pushState({page:'dashboard'},'','#dashboard');
    renderDashboard();
    return;
  }
  const page=(e.state&&e.state.page)||'dashboard';
  // install-guide는 오버레이 방식 — 앞으로가기로 도달했을 때도 열어줌
  if(page==='install-guide'){
    if(ig){ig.style.display='block';ig.scrollTop=0;}
    return;
  }
  // ★ history는 절대 건드리지 않음 — 앞으로가기 보존
  currentPage=page;
  const _op2=['stockmarket','stockdetail'];
  _op2.forEach(id=>{const el=document.getElementById('page-'+id);if(el)el.style.display='none';});
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active','slide-left'));
  document.querySelectorAll('.bottom-nav-item').forEach(n=>n.classList.remove('active'));
  if(_op2.includes(page)){
    const oel=document.getElementById('page-'+page);
    if(oel){oel.style.display='block';oel.scrollTop=0;}
  } else {
    const _pel2=document.getElementById('page-'+page);
    if(_pel2){ _pel2.classList.add('slide-left'); _pel2.classList.add('active'); }   // 뒤로가기는 왼쪽에서 등장
  }
  document.getElementById('nav-'+page)?.classList.add('active');
  document.querySelector('.app-body').scrollTop=0;
  if(page!=='feed'&&typeof _detachFeedScroll==='function') _detachFeedScroll();
  switch(page){
    case 'dashboard':Promise.resolve(renderDashboard()).catch(e=>console.error('[dashboard]',e)).finally(()=>window._homeReadyDone?.());break;
    case 'feed':window._feedAllMatches=null;renderFeed();break;
    case 'register':renderRegisterPage();break;
    case 'analysis':renderAnalysisPage();break;
    case 'admin':renderAdminPage();break;
    case 'tournament':renderTournamentPage();break;
    case 'compare':renderComparePage();break;
    case 'balance':renderBalancePage();break;
    case 'community':renderCommunityPage();break;
    case 'settings':renderSettingsPage();break;
    case 'stockmarket':renderStockMarketPage();break;
    case 'stockdetail':renderStockDetailPage();break;
    default:renderDashboard();break;
  }
});

/* ── GRADE ── */
// ── profiles 캐시 헬퍼 ──
async function _getApprovedUsers(forceRefresh=false){
  if(!forceRefresh && window._profilesCache && window._profilesCache.length>0)
    return window._profilesCache;
  const{data}=await sb.from('profiles').select('id,name,exclude_stats').eq('status','approved').order('name');
  window._profilesCache=data||[];
  return window._profilesCache;
}

/* ── CI 상수 ── */
const BASE_RATING=1000, CONFIDENCE_DENOMINATOR=15, PD_WEIGHT=5,
      WR_WEIGHT=200, SYNERGY_WEIGHT=100, SYNERGY_CAP=50,
      H2H_WEIGHT=80, RECENT_WEIGHT=60, ELO_DIVISOR=400,
      GAMES_BONUS=1, GAMES_BONUS_CAP=30,     // 참가 경기 가산점 상한 (시즌1: 30점)
      GAMES_BONUS_CAP_S2=50,                 // 시즌2부터 상한 (50점)
      CLOSE_WIN_BONUS=1, CLOSE_WIN_THRESHOLD=3; // 접전 승리 가산점 (점수차 3 이내, 상한 없음)

/** 시즌별 참가경기 가산점 상한 — 시즌2 이상은 50점, 그 외(시즌1)는 30점 */
function gamesCapForSeason(season){
  return (season && season >= 2) ? GAMES_BONUS_CAP_S2 : GAMES_BONUS_CAP;
}

/** 개인 CI (Composite Index) 계산
 *  @param {number} wins      승리 수
 *  @param {number} games     총 경기 수
 *  @param {number} diff      누적 득실차
 *  @param {number} closeWins 점수차 3점 이내 접전 승리 수 (기본값 0)
 *  @param {number} [season]  집계 대상 시즌 번호 (생략 시 현재 시즌 기준 상한 적용)
 */
function calcCI(wins, games, diff, closeWins=0, season){
  if(games===0) return BASE_RATING;
  const wr = wins / games;
  // 경기수 신뢰도 (경기수가 적을수록 0에 가까움)
  const confidence = games / (games + CONFIDENCE_DENOMINATOR);
  // 신뢰도 보정 승률
  const adjustedWR = wr * confidence;
  // 경기당 평균 득실차
  const avgDiff = diff / games;
  // 각 항목을 정수로 반올림한 뒤 합산 (표시값과 일치)
  const wrScore = Math.round(adjustedWR * WR_WEIGHT);
  const diffScore = Math.round(avgDiff * PD_WEIGHT);
  const cap = gamesCapForSeason(season == null ? window._currentSeason : season);
  const gamesBonus = Math.min(games, cap) * GAMES_BONUS;
  const closeWinBonus = (closeWins||0) * CLOSE_WIN_BONUS;
  return BASE_RATING + wrScore + diffScore + gamesBonus + closeWinBonus;
}

/* ══════════════════════════════════════════
   🏁 시즌 — 날짜 컷오프 기반
   랭킹·CI·주가는 season_start(YYYY-MM-DD) 이후 승인경기만 집계.
   피드(경기 기록)는 전체 히스토리 유지 → inSeason 미적용.
   season_start가 비어있으면(''): 전체 기간 = 모든 경기 통과.
══════════════════════════════════════════ */
window._seasonStart=window._seasonStart; // undefined=미로드, ''=전체기간
async function ensureSeasonStart(){
  if(window._seasonStart!==undefined) return window._seasonStart;
  try{
    const {data}=await sb.from('app_settings').select('key,value').in('key',['season_start','current_season']);
    const map={}; (data||[]).forEach(r=>{map[r.key]=r.value;});
    window._seasonStart=map.season_start||'';
    window._currentSeason=parseInt(map.current_season||'1')||1;
  }catch(e){ window._seasonStart=''; window._currentSeason=1; }
  return window._seasonStart;
}
/** 경기가 현재 시즌(컷오프 이후)에 속하는지 — match_date는 'YYYY-MM-DD'라 문자열 비교로 충분 */
function inSeason(m){
  const ss=window._seasonStart||'';
  if(!ss) return true;
  return String(m&&m.match_date||'')>=ss;
}

/** 하위 호환: SABCD 등급 → 수치 기반 등급 표시 */
// RP 표시용: /10 반올림
const rpDisp=v=>Math.round((v||0)/10);

function ciToLabel(ci){
  if(ci>=1110) return 'S';
  if(ci>=1060) return 'A';
  if(ci>=1010) return 'B';
  if(ci>=960)  return 'C';
  return 'D';
}



/* ── 하단 메뉴 숨기기 (유튜브식, 2026-11-28 — 후생동TV와 같은 동작) ──
   빠르게 아래로 쓸면(120px 아래에서) body.nav-hide → 메뉴가 화면 아래로 미끄러져 내려감(app.css 맨 끝).
   빠르게 위로 쓸거나 맨 위(24px 이내)로 오면 다시 올라온다. 천천히 스크롤하면 그대로.
   속도 = 최근 0.12초 이동거리, 기준 NAV_V(px/ms, 0.45 = 초당 450px). 페이지 이동은 맨 위로 가므로 자동으로 보임. */
(function(){
  const body=document.querySelector('.app-body'); if(!body) return;
  const NAV_V=0.45; let on=false, samp=[];
  // 사람이 쓴 스크롤(손가락 끌기·휠·키 뒤 2초, 관성 포함)에만 반응 — 탭 이동 때 위치가 바뀌는 순간 이동을 빠른 스크롤로 읽지 않게(11/28)
  let userT=0; ['touchmove','wheel','keydown'].forEach(ev=>window.addEventListener(ev,()=>{userT=performance.now()},{capture:true,passive:true}));
  const set=v=>{ if(v!==on){ on=v; document.body.classList.toggle('nav-hide',v); } };
  const onScroll=()=>{
    const y=Math.max(body.scrollTop,window.scrollY||0), now=performance.now();
    if(now-userT>2000){ samp=[[now,y]]; if(y<24) set(false); return; }
    samp.push([now,y]); while(samp.length>2&&now-samp[0][0]>120) samp.shift();
    const dt=now-samp[0][0], v=dt>16?(y-samp[0][1])/dt:0;   // +면 아래로
    if(y<24) set(false); else if(v>NAV_V&&y>120) set(true); else if(v<-NAV_V) set(false);
  };
  body.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('scroll',onScroll,{passive:true});
})();

/* ── 헤더: 스크롤을 내리면 '새벽민턴' 글자·로고를 살짝 줄인다 (2026-11-15) ── */
(function(){
  const body=document.querySelector('.app-body'), hdr=document.querySelector('.app-header');
  if(!body||!hdr) return;
  let on=false, tick=false;
  const onScroll=()=>{
    if(tick) return; tick=true;
    requestAnimationFrame(()=>{
      tick=false;
      const want=Math.max(body.scrollTop,window.scrollY||0)>48;
      if(want!==on){on=want;hdr.classList.toggle('hdr-compact',on);}
    });
  };
  body.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('scroll',onScroll,{passive:true}); // 기기에 따라 창이 스크롤되는 경우 대비
})();
