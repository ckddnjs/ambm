/* ══════════════════════════════════════
   실력지수 공용 계산 (2026-12-06) — 앱 화면(실력지수 랭킹)과 서버(MCP 예상 승률·팀 편성)가 같은 코드를 쓴다.
   새벽민턴·후생동TV 두 레포에 같은 파일이 있다(설정값만 호출하는 쪽에서 다르게 넘김). 한쪽을 고치면 다른 쪽도 같이.
   - 브라우저: 일반 <script>(또는 모듈 import)로 로드 → globalThis.SKILL_CORE
   - 서버: `import '../lib/skill_core.js'` 후 globalThis.SKILL_CORE
   ⚠️ export/import 없이 써야 두 환경에서 다 돈다.

   모형: 득점률 기반 베이지안 계층모형
     y = logit(A팀 득점률) = Σ실력(A, 그 달) + 궁합(A짝) − Σ실력(B, 그 달) − 궁합(B짝) + 잡음
     실력: 처음 N(0,τ²), 달마다 N(0,δ²)씩 변함 / 궁합 N(0,κ²) / 잡음 N(0, s²·4/총득점)
   τ·δ·κ·s는 경기 기록 전체로 미리 추정한 값을 호출하는 쪽에서 넘긴다(주변우도 최대화, 파이썬 bayes.py).
   사후평균·분산은 경기 수 크기 행렬의 촐레스키 분해 한 번으로 정확히 구한다(1000경기 ≈ 1초).
══════════════════════════════════════ */
(function (root) {
  'use strict';

  function phi(x) { // 표준정규 누적분포
    const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804 * Math.exp(-x * x / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - p : p;
  }
  const sigmoid = z => 1 / (1 + Math.exp(-z));

  /**
   * matches: [{match_date, a1_id,a1_name, a2_id,a2_name, b1_id,b1_name, b2_id,b2_name, score_a, score_b}]
   * opts: { par:{tau,dl,ka,s}, origin:[연,월] (월 번호 0), keyOf?(id,name) }
   * @returns { par, T, nAvg, players: Map(key → {m, v, g}) }  m·v = 마지막 달 실력의 사후평균·분산(로짓)
   */
  function fit(matches, opts) {
    const P = opts.par, O = opts.origin;
    const keyOf = opts.keyOf || ((id, nm) => id ? id : 'g:' + (nm || '?'));
    const mon = d => (+d.slice(0, 4) - O[0]) * 12 + (+d.slice(5, 7) - O[1]);
    const G = [];
    for (const m of matches) {
      const sa = +m.score_a, sb = +m.score_b, d = String(m.match_date || '').slice(0, 10);
      if (!d || !(sa + sb > 0)) continue;
      const a = [keyOf(m.a1_id, m.a1_name), keyOf(m.a2_id, m.a2_name)], b = [keyOf(m.b1_id, m.b1_name), keyOf(m.b2_id, m.b2_name)];
      const sh = (sa + .5) / (sa + sb + 1);
      G.push({ t: mon(d), a, b, pa: [...a].sort().join('|'), pb: [...b].sort().join('|'), y: Math.log(sh / (1 - sh)), n: sa + sb });
    }
    const N = G.length, out = { par: P, T: 0, nAvg: 40, players: new Map() };
    if (!N) return out;
    const tau2 = P.tau * P.tau, dl2 = P.dl * P.dl, ka2 = P.ka * P.ka;
    const kT = (t, u) => tau2 + dl2 * Math.min(t, u);
    // 공분산 C = XΣXᵀ + 잡음
    const C = new Float64Array(N * N);
    for (let i = 0; i < N; i++) { const g = G[i];
      for (let j = i; j < N; j++) { const h = G[j]; let c = 0; const k = kT(g.t, h.t);
        for (const p of g.a) { if (p === h.a[0] || p === h.a[1]) c += k; if (p === h.b[0] || p === h.b[1]) c -= k; }
        for (const p of g.b) { if (p === h.a[0] || p === h.a[1]) c -= k; if (p === h.b[0] || p === h.b[1]) c += k; }
        if (g.pa === h.pa) c += ka2; if (g.pa === h.pb) c -= ka2; if (g.pb === h.pa) c -= ka2; if (g.pb === h.pb) c += ka2;
        if (i === j) c += P.s * P.s * 4 / g.n;
        C[i * N + j] = c; C[j * N + i] = c; } }
    // 촐레스키 C = L Lᵀ (아래삼각, 제자리)
    for (let j = 0; j < N; j++) {
      let d = C[j * N + j]; for (let k = 0; k < j; k++) d -= C[j * N + k] * C[j * N + k];
      d = Math.sqrt(Math.max(d, 1e-12)); C[j * N + j] = d;
      for (let i = j + 1; i < N; i++) { let v = C[i * N + j]; for (let k = 0; k < j; k++) v -= C[i * N + k] * C[j * N + k]; C[i * N + j] = v / d; } }
    const fsolve = b => { const z = new Float64Array(N); for (let i = 0; i < N; i++) { let v = b[i]; for (let k = 0; k < i; k++) v -= C[i * N + k] * z[k]; z[i] = v / C[i * N + i]; } return z; };
    const zy = fsolve(G.map(g => g.y));
    const T = Math.max(...G.map(g => g.t));
    const cnt = new Map(); G.forEach(g => [...g.a, ...g.b].forEach(p => cnt.set(p, (cnt.get(p) || 0) + 1)));
    for (const [p, games] of cnt) {
      const kv = G.map(g => { const k = tau2 + dl2 * g.t; return (g.a.includes(p) ? k : 0) - (g.b.includes(p) ? k : 0); });
      const z = fsolve(kv); let m = 0, q = 0; for (let i = 0; i < N; i++) { m += z[i] * zy[i]; q += z[i] * z[i]; }
      out.players.set(p, { m, v: Math.max(tau2 + dl2 * T - q, 1e-12), g: games });
    }
    out.T = T; out.nAvg = G.reduce((a, g) => a + g.n, 0) / N;
    return out;
  }

  /** 한 사람 표시용: 실력 %(점·범위)와 보통 팀 상대 10판 중 승수 */
  function playerView(F, p) {
    const sd = Math.sqrt(p.v), sg = F.par.s * Math.sqrt(4 / 40), sh = z => 100 * sigmoid(z);
    return { e: sh(p.m), lo: sh(p.m - 1.96 * sd), hi: sh(p.m + 1.96 * sd), w10: 10 * phi(p.m / sg), above: phi(p.m / sd) };
  }

  /** 기록 없는 사람 = 보통(0)에서 사전분산 */
  function get(F, key) { return F.players.get(key) || { m: 0, v: F.par.tau * F.par.tau + F.par.dl * F.par.dl * F.T, g: 0 }; }

  /** A팀(키 2개)이 B팀을 이길 확률·예상 득점률 */
  function teamProb(F, A, B) {
    const ps = [...A, ...B].map(k => get(F, k));
    const mean = ps[0].m + ps[1].m - ps[2].m - ps[3].m;
    const v = ps.reduce((a, p) => a + p.v, 0) + F.par.s * F.par.s * 4 / F.nAvg;
    return { p: phi(mean / Math.sqrt(v)), share: sigmoid(mean), mean };
  }

  /** 예상 점수: 이기는 쪽이 target점, 진 쪽은 득점률 비례 */
  function expectedScore(share, target) {
    if (share >= 0.5) return [target, Math.min(target - 1, Math.round(target * (1 - share) / share))];
    return [Math.min(target - 1, Math.round(target * share / (1 - share))), target];
  }

  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  /** 4명을 2:2로 나누는 3가지 중 가장 팽팽한 것 */
  function bestSplit(F, q) {
    const opts = [[[q[0], q[1]], [q[2], q[3]]], [[q[0], q[2]], [q[1], q[3]]], [[q[0], q[3]], [q[1], q[2]]]];
    let best = null;
    for (const [A, B] of opts) { const r = teamProb(F, A, B); const c = (r.p - 0.5) ** 2; if (!best || c < best.cost) best = { A, B, p: r.p, share: r.share, cost: c }; }
    return best;
  }

  /**
   * 팀 편성. keys = 선수 키 목록.
   * mode 'matches': 4명씩 경기를 짜서 경기마다 승률이 50%에 가깝게(인원은 4의 배수)
   * mode 'two_teams': 두 편(청백전)으로 나눠 실력 합이 비슷하게(인원은 짝수)
   */
  function balance(F, keys, mode, seed) {
    const R = rng(seed || 20261206), n = keys.length;
    if (mode === 'two_teams') {
      const m = k => get(F, k).m;
      const srt = [...keys].sort((a, b) => m(b) - m(a));
      let A = [], B = []; srt.forEach((k, i) => ((i % 4 === 0 || i % 4 === 3) ? A : B).push(k));
      const diff = () => A.reduce((s, k) => s + m(k), 0) - B.reduce((s, k) => s + m(k), 0);
      let d = diff();
      for (let it = 0; it < 4000; it++) {
        const i = Math.floor(R() * A.length), j = Math.floor(R() * B.length), nd = d - 2 * m(A[i]) + 2 * m(B[j]);
        if (Math.abs(nd) < Math.abs(d)) { [A[i], B[j]] = [B[j], A[i]]; d = nd; }
      }
      return { mode, A, B, diff: d };
    }
    const groups = n / 4, cost = arr => { let c = 0, res = []; for (let g = 0; g < groups; g++) { const b = bestSplit(F, arr.slice(g * 4, g * 4 + 4)); c += b.cost; res.push(b); } return { c, res }; };
    let best = null;
    for (let rs = 0; rs < 6; rs++) {
      const arr = [...keys]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
      let cur = cost(arr);
      for (let it = 0; it < 1500 && groups > 1; it++) {
        const i = Math.floor(R() * n), j = Math.floor(R() * n); if ((i >> 2) === (j >> 2)) continue;
        [arr[i], arr[j]] = [arr[j], arr[i]]; const nx = cost(arr);
        if (nx.c <= cur.c) cur = nx; else [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      if (!best || cur.c < best.c) best = cur;
    }
    return { mode: 'matches', games: best.res };
  }

  root.SKILL_CORE = { phi, sigmoid, fit, playerView, get, teamProb, expectedScore, bestSplit, balance };
})(globalThis);
