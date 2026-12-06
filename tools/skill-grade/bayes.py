"""베이지안 계층모형: 월별 실력(랜덤워크) + 파트너 궁합 + 계층 축소.
y = logit(A팀 득점률) = θA1,t + θA2,t + γ(A짝) − θB1,t − θB2,t − γ(B짝) + ε
θi,0 ~ N(0,τ²), θi,t = θi,t-1 + N(0,δ²), γ ~ N(0,κ²), ε ~ N(0, s²·4/총득점)
선형-정규 구조라 사후분포는 정확한 정규분포, τ·δ·κ·s는 주변우도 최대화(경험적 베이즈)."""
import json, math, time, numpy as np
from scipy.optimize import minimize
from scipy.linalg import cho_factor, cho_solve
from scipy.stats import norm
import rank as R
G=R.games; P=R.players; idx=R.idx; NP=len(P)
months=sorted({g['d'][:7] for g in G}); T=len(months); mi={m:i for i,m in enumerate(months)}
pairs={}
for g in G:
    for t in (g['a'],g['b']):
        k=tuple(sorted(t)); pairs.setdefault(k,len(pairs))
NQ=len(pairs); NB=NP*T
def rowvec(g):
    t=mi[g['d'][:7]]; x=np.zeros(NB+NQ)
    for p in g['a']: x[idx[p]*T+t]+=1
    for p in g['b']: x[idx[p]*T+t]-=1
    x[NB+pairs[tuple(sorted(g['a']))]]+=1; x[NB+pairs[tuple(sorted(g['b']))]]-=1
    return x
def yn(g):
    sh=(g['sa']+.5)/(g['sa']+g['sb']+1); return math.log(sh/(1-sh)), g['sa']+g['sb']
Xall=np.array([rowvec(g) for g in G]); Yall=np.array([yn(g) for g in G])
tt=np.arange(T)
def Ktheta(tau,dl): return tau**2+dl**2*np.minimum.outer(tt,tt)
def SigX(X,tau,dl,ka):
    """Σ Xᵀ 를 구조로 계산 (Σ=블록대각 I⊗K, κ²I)"""
    K=Ktheta(tau,dl); Xt=X[:,:NB].reshape(len(X),NP,T)
    A=(Xt@K).reshape(len(X),NB)
    return np.hstack([A, ka**2*X[:,NB:]])   # = X Σ
def nll(lp,X,y,n,free):
    tau,dl,ka,s=np.exp(lp)
    if 'd' not in free: dl=1e-6
    if 'k' not in free: ka=1e-6
    XS=SigX(X,tau,dl,ka); C=XS@X.T+np.diag(s**2*4/n)
    try: cf=cho_factor(C)
    except Exception: return 1e10
    a=cho_solve(cf,y); return 0.5*(y@a)+np.sum(np.log(np.diag(cf[0])))
def fit(X,y,n,free,lp0):
    r=minimize(nll,lp0,args=(X,y,n,free),method='L-BFGS-B',bounds=[(-6,1)]*4)
    return r.x
def posterior(X,y,n,lp,free):
    tau,dl,ka,s=np.exp(lp)
    if 'd' not in free: dl=1e-6
    if 'k' not in free: ka=1e-6
    XS=SigX(X,tau,dl,ka); C=XS@X.T+np.diag(s**2*4/n); cf=cho_factor(C)
    return dict(XS=XS,cf=cf,a=cho_solve(cf,y),par=(tau,dl,ka,s))
def predict(post,xs,X):
    tau,dl,ka,s=post['par']
    XSs=SigX(xs,tau,dl,ka)              # x* Σ
    mean=XSs@X.T@post['a']
    kxs=X@XSs.T                         # X Σ x*ᵀ
    prior_v=np.einsum('ij,ij->i',XSs,xs)
    v=prior_v-np.einsum('ij,ij->i',kxs.T,cho_solve(post['cf'],kxs).T)
    return mean,v,s
VARIANTS={'계층(고정 실력)':'','+실력 변화':'d','+궁합':'k','+실력 변화+궁합':'dk'}
if __name__=='__main__':
    dates=sorted({g['d'] for g in G if g['d']>='2026-06-01'})
    res={k:dict(hit=0,ll=0,br=0,ae=0,n=0) for k in ['릿지(지금)']+list(VARIANTS)}
    lpw={k:np.log([.2,.05,.05,1.0]) for k in VARIANTS}; lastm={k:None for k in VARIANTS}
    t0=time.time()
    for d in dates:
        tr=[i for i,g in enumerate(G) if g['d']<d]; te=[i for i,g in enumerate(G) if g['d']==d]
        X,y,n=Xall[tr],Yall[tr,0],Yall[tr,1]; xs=Xall[te]; yt=Yall[te,0]; nt=Yall[te,1]
        win=(yt>0).astype(float)
        b=R.rapm([G[i] for i in tr]); mr=np.array([sum(b[idx[p]] for p in G[i]['a'])-sum(b[idx[p]] for p in G[i]['b']) for i in te])
        # 릿지는 확률이 없으니 같은 잡음 크기로 확률화
        pr=norm.cdf(mr/np.sqrt(0.6**2*4/nt+0.01))
        preds={'릿지(지금)':(mr,pr)}
        for k,free in VARIANTS.items():
            if lastm[k]!=d[:7]: lpw[k]=fit(X,y,n,free,lpw[k]); lastm[k]=d[:7]
            post=posterior(X,y,n,lpw[k],free); m,v,s=predict(post,xs,X)
            preds[k]=(m,norm.cdf(m/np.sqrt(v+s**2*4/nt)))
        for k,(m,p) in preds.items():
            p=np.clip(p,1e-3,1-1e-3); r=res[k]
            r['hit']+=np.sum((m>0)==(yt>0))+0.5*np.sum(m==0); r['ll']+=-np.sum(win*np.log(p)+(1-win)*np.log(1-p))
            r['br']+=np.sum((p-win)**2); r['ae']+=np.sum(np.abs(100/(1+np.exp(-m))-100/(1+np.exp(-yt)))); r['n']+=len(te)
    print('검증 %.0f초'%(time.time()-t0))
    print('모형|승패 적중|로그손실|브라이어|득점률 오차(%p)')
    for k,r in res.items(): print(f"{k}|{r['hit']/r['n']*100:.1f}%|{r['ll']/r['n']:.4f}|{r['br']/r['n']:.4f}|{r['ae']/r['n']:.2f}")
    json.dump(res,open('bayes_cv.json','w',encoding='utf-8'),ensure_ascii=False,default=float)
    # 전체 자료로 최종 적합
    X,y,n=Xall,Yall[:,0],Yall[:,1]
    for k,free in VARIANTS.items():
        lp=fit(X,y,n,free,np.log([.2,.05,.05,1.0])); tau,dl,ka,s=np.exp(lp)
        print(k,'τ=%.3f δ=%.3f κ=%.3f s=%.2f'%(tau,dl if 'd' in free else 0,ka if 'k' in free else 0,s),'음의로그주변우도 %.2f'%nll(lp,X,y,n,free))
        if free=='dk': best=(lp,free)
    np.save('best_lp.npy',best[0])
