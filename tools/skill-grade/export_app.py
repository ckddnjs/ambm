"""앱용 실력 등급(베타) 데이터 생성: 현재 시즌 경기로 계층모형 → ambm/skillgrade-data.js"""
import json, math, sys, datetime, numpy as np
from collections import Counter
from scipy.stats import norm
import bayes as B
SEASON, START = 3, '2026-10-01'
OUT = sys.argv[1] if len(sys.argv)>1 else '../../skillgrade-data.js'
EXCLUDE = {'테스트','관리자','이요한'}   # profiles.exclude_stats
try: lp=np.load('best_lp.npy')
except FileNotFoundError:   # 설정값(실력 분포·변화·궁합·운) 추정 — 전체 경기, 몇 분 걸림
    lp=B.fit(B.Xall,B.Yall[:,0],B.Yall[:,1],'dk',np.log([.2,.05,.05,1.0])); np.save('best_lp.npy',lp)
S=[i for i,g in enumerate(B.G) if g['d']>=START]
X,y,n=B.Xall[S],B.Yall[S,0],B.Yall[S,1]
post=B.posterior(X,y,n,lp,'dk'); mean=post['XS'].T@post['a']; s=post['par'][3]; sg=s*math.sqrt(4/40)
games=Counter(p for i in S for p in B.G[i]['a']+B.G[i]['b'])
T=B.T; sh=lambda z:100/(1+math.exp(-z))
def grade(p): return 'S' if p>=0.975 else 'A' if p>=0.8 else 'B' if p>0.2 else 'C' if p>0.025 else 'D'
rows=[]
for p in B.P:
    if p.startswith('*') or p in EXCLUDE or games[p]<10: continue
    i=B.idx[p]; r=np.zeros((1,B.NB+B.NQ)); r[0,i*T+T-1]=1
    m=float(mean[i*T+T-1]); sd=math.sqrt(float(B.predict(post,r,X)[1][0]))
    rows.append(dict(n=p,g=games[p],e=round(sh(m),1),lo=round(sh(m-1.96*sd),1),hi=round(sh(m+1.96*sd),1),
        gr=grade(norm.cdf(m/sd)),w10=round(10*norm.cdf(m/sg),1)))
rows.sort(key=lambda r:-r['e'])
last=max(B.G[i]['d'] for i in S)
data=dict(season=SEASON,start=START,asOf=last,matches=len(S),minGames=10,
          acc=61.4,accTop=72.2,accCeil=66,accN=793,rows=rows)
open(OUT,'w',encoding='utf-8').write('/* 실력 등급(베타) 데이터 — tools/skill-grade/export_app.py로 생성. 손으로 고치지 말 것 */\nwindow.SKILL_GRADE='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n')
print(len(rows),'명',Counter(r['gr'] for r in rows),'기준일',last)
