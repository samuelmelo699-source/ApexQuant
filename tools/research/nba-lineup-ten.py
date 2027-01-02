# Who makes the 10 projected NBA players? Replays this season's games with the lineup engine's bench rule (index.html nbaFillLineup), old rule and 'max' = the live one since Jan 2 2027.
# Data: sportsdataverse player_box_<season>.parquet (ESPN box scores). Never lines. Usage: python3 nba-lineup-ten.py player_box_2027.parquet
import sys,collections,pandas as pd
D=pd.read_parquet(sys.argv[1]);D=D[D.season_type==2].copy();D['d']=pd.to_datetime(D.game_date)
D['m']=D.minutes.fillna(0).astype(float);D['cd']=D.did_not_play.fillna(False)&D.reason.fillna('').str.contains('coach',case=False)&(D.m==0)
T=collections.defaultdict(list)
for (t,d,g),x in D.groupby(['team_id','d','game_id']):
    if (x.m>0).sum()<7: continue
    T[t].append(dict(d=d,min={r.athlete_id:r.m for r in x.itertuples() if r.m>0},st={r.athlete_id for r in x.itertuples() if r.starter and r.m>0},cd={r.athlete_id for r in x.itertuples() if r.cd}))
NM=dict(zip(D.athlete_id,D.athlete_display_name));PO=dict(zip(D.athlete_id,D.athlete_position_abbreviation.fillna('')))
IX={'PG':0,'SG':1,'G':.5,'SF':2,'F':2.5,'PF':3,'C':4}
def usage(G):
    per=collections.defaultdict(list)
    for g in reversed(G[-8:]):
        for a,m in g['min'].items(): per[a].append((m,a in g['st'],True))
        for a in g['cd']: per[a].append((0,False,False))
    U={}
    for a,L in per.items():
        L=L[:3];n=sum(x[2] for x in L)
        if not n: continue
        W=[4,2,1][:len(L)];sw=sum(w for w,x in zip(W,L) if x[1]);tot=sum(x[0] for x in L)
        U[a]=dict(score=sw/sum(W)*3000+tot/len(L),min=tot/n,st=sw/sum(W),app=n/len(L))
    for a in {a for g in G for a in g['min']}-set(U):
        ms=[g['min'][a] for g in reversed(G) if a in g['min']][:3]
        if len(ms)==3 and sum(ms)/3>=12: v=sum(ms)/3;U[a]=dict(score=(3000 if v>=26 else 0)+v*.9,min=v*.9,st=1. if v>=26 else 0.,app=1.)
    return U
def ten(G,play,rule):
    U=usage(G);usual=sorted([a for a in U if U[a]['st']>=.5],key=lambda a:-U[a]['score'])[:5];out=[a for a in usual if a in play];miss=[a for a in usual if a not in play]
    def without(x):
        i=next((i for i,g in enumerate(G) if x in g['min']),None);return [] if i is None else [j for j in range(i+1,len(G)) if x not in G[j]['min']]
    W={x:without(x) for x in miss}
    for x in miss:
        pool=[a for a in U if a in play and a not in out and a not in usual];c=collections.Counter(a for j in W[x] for a in G[j]['st'] if a in pool);n=len(W[x])
        b=max(c,key=lambda a:(c[a],U[a]['min']),default=None)
        if not(b and (n==1 or c[b]>=2 and c[b]/n>=.4)):
            q=[(U[a]['min']+(8 if PO[a]==PO[x] else 0),a) for a in pool if abs(IX.get(PO[a],2)-IX.get(PO[x],2))<2];b=max(q)[1] if q else None
        if b: out.append(b)
    gw=sorted({j for x in miss for j in W[x]});n=len(gw)
    def val(a):
        u=U[a]
        if not miss and rule!='max': return u['score']
        if not n or rule=='recent': return u['min']*(u['app'] if rule!='old' else 1)
        f=next((i for i,g in enumerate(G) if a in g['min']),0);js=[j for j in gw if j>=f]
        if rule=='old': ms=[G[j]['min'].get(a,0) for j in js]
        else: ms=[G[j]['min'][a] for j in js if a in G[j]['min']]
        k=len(ms)/(len(ms)+3);v=k*(sum(ms)/len(ms) if ms else 0)+(1-k)*u['min']
        return v if rule=='old' else max(v,u['min'])*u['app'] if rule=='max' else v*u['app']
    rest=sorted([a for a in U if a in play and a not in out],key=lambda a:-val(a));return out+rest[:10-len(out)],bool(miss),U
R={r:collections.Counter() for r in('old','new','recent','max')};EX=[]
for t,L in T.items():
    for i in range(8,len(L)):
        g=L[i];play=set(g['min'])|g['cd']
        for r in R:
            P,ms,U=ten(L[:i],play,r);big=[a for a,m in g['min'].items() if m>=15 and a in U];lost=[a for a in big if a not in P];c=R[r];tag='out' if ms else 'full'
            c[tag+' games']+=1;c[tag+' 15+ min']+=len(big);c[tag+' left out']+=len(lost);c[tag+' left out 20+']+=sum(g['min'][a]>=20 for a in lost)
            c['recent 16+ left out']+=sum(U[a]['min']*U[a]['app']>=16 for a in lost);c[tag+' top8 kept']+=sum(a in P for a in sorted(g['min'],key=lambda a:-g['min'][a])[:8])
            if r=='old': old=set(lost)
            if r=='max' and ms: EX+=[(str(g['d'])[:10],NM[a],g['min'][a],a in lost) for a in old]
for r,c in R.items(): print(r,dict(c))
fix=[e for e in EX if not e[3]];print('fixed',len(fix));[print(e[:3]) for e in sorted(fix,key=lambda e:e[0])[-25:]]
# tonight: who changes for each team with usual starters missing from its last game
if len(sys.argv)>2:
    for t,L in T.items():
        play=set(L[-1]['min'])|L[-1]['cd'];a,b=ten(L,play,'old')[0],ten(L,play,'max')[0]
        if set(a)!=set(b): print(t,'in',[NM[x] for x in b if x not in a],'out',[NM[x] for x in a if x not in b])
