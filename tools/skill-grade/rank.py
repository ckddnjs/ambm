import json, math, numpy as np
from collections import defaultdict
M=json.load(open('matches.json',encoding='utf-8'))
P={p['id']:p['name'] for p in json.load(open('profiles.json',encoding='utf-8'))}
S3='2026-10-01'
games=[]
for m in M:
    def k(i,n): return (P.get(m[i]) or m[n]) if m[i] else '*'+m[n]
    a=[k('a1_id','a1_name'),k('a2_id','a2_name')]; b=[k('b1_id','b1_name'),k('b2_id','b2_name')]
    games.append(dict(d=m['match_date'],a=a,b=b,sa=m['score_a'],sb=m['score_b']))
players=sorted({p for g in games for p in g['a']+g['b']})
idx={p:i for i,p in enumerate(players)}

def rapm(gs,lam=4.0):
    X=np.zeros((len(gs),len(players))); y=np.zeros(len(gs)); w=np.zeros(len(gs))
    for r,g in enumerate(gs):
        for p in g['a']: X[r,idx[p]]+=1
        for p in g['b']: X[r,idx[p]]-=1
        sh=(g['sa']+.5)/(g['sa']+g['sb']+1); y[r]=math.log(sh/(1-sh)); w[r]=g['sa']+g['sb']
    W=w/w.mean()
    A=X.T@(X*W[:,None])+lam*np.eye(len(players)); return np.linalg.solve(A,X.T@(W*y))

def elo_run(gs,K=24,init=1500,hook=None):
    R=defaultdict(lambda:init)
    for g in gs:
        ra=(R[g['a'][0]]+R[g['a'][1]])/2; rb=(R[g['b'][0]]+R[g['b'][1]])/2
        e=1/(1+10**((rb-ra)/400))
        if hook: hook(g,ra-rb)
        s=1.0 if g['sa']>g['sb'] else 0.0
        for p in g['a']: R[p]+=K*(s-e)
        for p in g['b']: R[p]-=K*(s-e)
    return R

def ci_table(gs,season=3):
    st=defaultdict(lambda:dict(g=0,w=0,d=0,c=0))
    for g in gs:
        for side,opp,sf,so in ((g['a'],g['b'],g['sa'],g['sb']),(g['b'],g['a'],g['sb'],g['sa'])):
            for p in side:
                s=st[p]; s['g']+=1; s['d']+=sf-so
                if sf>so: s['w']+=1; s['c']+= abs(sf-so)<=3
    out={}
    for p,s in st.items():
        conf=s['g']/(s['g']+15); out[p]=1000+round(s['w']/s['g']*conf*200)+round(s['d']/s['g']*5)+min(s['g'],50)+s['c']
    return out,st

s3=list(games)  # 전 경기
beta3=rapm(s3); betaAll=rapm(games)
R=elo_run(games)
ci,st=ci_table(s3)

# 예측 시험: 시즌3 경기 날짜별로 그 이전 자료만 써서 승패 예측
dates=sorted({g['d'] for g in s3 if g['d']>='2026-06-01'})  # 6월부터 예측(앞 한 달은 학습만)
res={'CI':[0,0],'Elo':[0,0],'득점모델':[0,0]}
for d in dates:
    prior=[g for g in games if g['d']<d]; today=[g for g in s3 if g['d']==d]
    b=rapm(prior); Rp=elo_run(prior); c,_=ci_table(prior)
    for g in today:
        win=1 if g['sa']>g['sb'] else -1
        for name,val in (('CI',sum(c.get(p,1000) for p in g['a'])-sum(c.get(p,1000) for p in g['b'])),
                         ('Elo',sum(Rp[p] for p in g['a'])-sum(Rp[p] for p in g['b'])),
                         ('득점모델',sum(b[idx[p]] for p in g['a'])-sum(b[idx[p]] for p in g['b']))):
            if val==0: res[name][0]+=.5
            elif (val>0)==(win>0): res[name][0]+=1
            res[name][1]+=1

def share(x): return 100/(1+math.exp(-x))
rows=[]
for p in players:
    if p.startswith('*') or st[p]['g']<10: continue
    s=st[p]; rows.append(dict(name=p,g=s['g'],w=s['w'],l=s['g']-s['w'],diff=s['d'],ci=ci[p],elo=R[p],r3=beta3[idx[p]],rall=betaAll[idx[p]]))
def rk(key): 
    o=sorted(rows,key=lambda r:-r[key]); return {r['name']:i+1 for i,r in enumerate(o)}
rci,relo,rr=rk('ci'),rk('elo'),rk('r3')
rows.sort(key=lambda r:-r['r3'])
print('예측',{k:f"{v[0]}/{v[1]}={v[0]/v[1]*100:.1f}%" for k,v in res.items()})
print('n',len(rows),'s3games',len(s3))
print('순위|이름|경기|승-패|득점모델 득점률|Elo|CI순위|Elo순위|전체기간 득점률')
for r in rows:
    print(f"{rr[r['name']]}|{r['name']}|{r['g']}|{r['w']}-{r['l']}|{share(r['r3']):.1f}|{r['elo']:.0f}|{rci[r['name']]}|{relo[r['name']]}|{share(r['rall']):.1f}")
from numpy import corrcoef
import scipy.stats as ss
print('spearman 득점-Elo',ss.spearmanr([r['r3'] for r in rows],[r['elo'] for r in rows])[0],' 득점-CI',ss.spearmanr([r['r3'] for r in rows],[r['ci'] for r in rows])[0])

# ── 시각화용 JSON 내보내기 ──
if __name__=='__main__':
    code=open(__file__,encoding='utf-8').read()
    meta=[dict(label='rank.py',value=code,type='code',lang='python'),
          dict(label='입력',value='새벽민턴 승인 경기 933건 전체(2026-05-01~12-06). 예측 시험은 6/1 이후 경기'),
          dict(label='기준일',value='2026-12-06')]
    out=[]
    for r in rows:
        s=share(r['r3'])/100; e=r['elo']
        out.append(dict(name=r['name'],games=r['g'],wins=r['w'],losses=r['l'],
            share=round(s*100,1), opp21=round(21*(1-s)/s,1),
            elo=round(e), elo_winp=round(100/(1+10**((1500-(e+1500)/2)/400)),1),
            ci=r['ci'], rank_share=rr[r['name']], rank_elo=relo[r['name']], rank_ci=rci[r['name']]))
    json.dump(dict(rows=out,meta=meta),open('players.json','w',encoding='utf-8'),ensure_ascii=False)
    acc=[dict(metric=k,hit=v[0],total=v[1],pct=round(v[0]/v[1]*100,1)) for k,v in res.items()]
    json.dump(dict(rows=acc,meta=meta),open('accuracy.json','w',encoding='utf-8'),ensure_ascii=False)
