# assists-only inputs, all from games before that night (absences = regulars listed out, as in feat2.py)
import pandas as pd,numpy as np,collections
C=['game_id','season','season_type','game_date','athlete_id','team_id','minutes','field_goals_made','assists','points','starter','reason','home_away','opponent_team_id','turnovers']
D=pd.concat([pd.read_csv(f'pb_{y}.csv',usecols=C) for y in(2024,2025,2026,2027)]);D=D[D.season_type==2].copy();D['date']=pd.to_datetime(D.game_date)
for c in('minutes','field_goals_made','assists','points','turnovers'): D[c]=pd.to_numeric(D[c],errors='coerce').fillna(0)
A=collections.defaultdict(lambda:collections.defaultdict(collections.Counter))
for y in(2025,2026,2027):
    p=pd.read_csv(f'pbp_{y}.csv',usecols=['game_id','scoring_play','assist_player_id','shooter_player_id','season_type'],low_memory=False);p=p[(p.season_type==2)&p.assist_player_id.notna()&p.shooter_player_id.notna()&(p.scoring_play==True)]
    for g,a,s in zip(p.game_id,p.assist_player_id,p.shooter_player_id): A[g][int(a)][int(s)]+=1
T=collections.defaultdict(list);P=collections.defaultdict(list);PA=collections.defaultdict(collections.Counter);AR=collections.defaultdict(lambda:[0.,0.]);AW=collections.defaultdict(lambda:[0.,0.]);L=[0.,0.];rows=[]
for (dt,gid),g in D.sort_values(['date','game_id']).groupby(['date','game_id'],sort=True):
    s=int(g.season.iloc[0]);tm=list(g.team_id.unique())
    if len(tm)!=2: continue
    home=g[g.home_away=='home'].team_id.iloc[0];ab={};info={}
    for t in tm:
        q=g[g.team_id==t];pl=set(q[q.minutes>0].athlete_id);cd=set(q[(q.minutes==0)&(q.reason=="COACH'S DECISION")].athlete_id);H=T[(t,s)]
        rec=collections.defaultdict(list)
        for x in H[-10:]:
            for a,m in x['min'].items(): rec[a].append(m)
        n=min(10,len(H));out={a for a,v in rec.items() if n and a not in pl and a not in cd and sum(v)/n>=4}
        la=sum(np.mean([x['ast'][a] for x in H[-25:] if a in x['ast']]) for a in out if any(a in x['ast'] for x in H[-25:]));ab[t]=out
        info[t]=dict(la=la,fgm=np.mean([x['fgm'] for x in H]) if H else np.nan,af=sum(x['tast'] for x in H)/max(1,sum(x['fgm'] for x in H)),oa=(sum(x['oast'] for x in H)+.62*400)/(sum(x['ofgm'] for x in H)+400),of=(sum(x['ofgm'] for x in H)+42*8)/(len(H)+8))
    lg=L[0]/L[1] if L[1] else .62;ar=AR[home];arena=((ar[0]+lg*1500)/(ar[1]+1500))/lg
    for r in g.itertuples():
        if r.minutes<=0: continue
        t=r.team_id;o=r.opponent_team_id;a=r.athlete_id;h=[x for x in P[a] if x['s']==s]
        if h and len(T[(t,s)])>=5 and len(T[(o,s)])>=5:
            w=.94**np.arange(len(h)-1,-1,-1);as_=np.array([x['a'] for x in h]);ch=np.array([x['ch'] for x in h]);m=np.array([x['m'] for x in h]);prev=[x for x in P[a] if x['s']==s-1]
            pc=sum(x['ch'] for x in prev);pr=sum(x['a'] for x in prev)/pc if pc>150 else np.nan
            c=PA[a];tot=sum(c.values());now=sum(v for k,v in c.items() if k in ab[t])/tot if tot>=15 else 0
            past=np.average([sum(v for k,v in c.items() if k in x['ab'])/tot for x in h],weights=w) if tot>=15 else 0
            pla=np.average([x['la'] for x in h],weights=w);par=np.average([x['ar'] for x in h],weights=w)
            rows.append(dict(gid=gid,pid=a,ap=(w*as_).sum()/max(1e-9,(w*ch).sum()),apn=ch.sum(),app=pr,tfgm=info[t]['fgm'],taf=info[t]['af'],tout=now,dout=now-past,la=info[t]['la'],dla=info[t]['la']-pla,oaf=info[o]['oa']/lg,off=info[o]['of'],arena=arena,darena=arena/par,fgr=(w*np.array([x['fg'] for x in h])).sum()/(w*m).sum(),a10=as_[-10:].mean(),as_sd=as_.std(),tov=(w*np.array([x['to'] for x in h])).sum()/(w*m).sum(),conc=max(c.values())/tot if tot>=15 else 0))
    for t in tm:
        q=g[(g.team_id==t)&(g.minutes>0)];oq=g[(g.team_id!=t)&(g.minutes>0)];fg=q.field_goals_made.sum()
        T[(t,s)].append(dict(min=dict(zip(q.athlete_id,q.minutes)),ast=dict(zip(q.athlete_id,q.assists)),fgm=fg,tast=q.assists.sum(),oast=oq.assists.sum(),ofgm=oq.field_goals_made.sum()))
        for r in q.itertuples(): P[r.athlete_id].append(dict(s=s,m=r.minutes,a=r.assists,fg=r.field_goals_made,to=r.turnovers,ch=max(.5,fg*r.minutes/48-r.field_goals_made*1),ab=ab[t],la=info[t]['la'],ar=arena))
    q=g[g.minutes>0];AR[home]=[.9985*AR[home][0]+q.assists.sum(),.9985*AR[home][1]+q.field_goals_made.sum()];L=[.9998*L[0]+q.assists.sum(),.9998*L[1]+q.field_goals_made.sum()]
    for a,c in A.get(gid,{}).items():
        for k in PA[a]: PA[a][k]*=.985
        PA[a].update(c)
X=pd.DataFrame(rows);X.to_pickle('o/astf.pkl');print(len(X));print(X.describe().T[['mean','std','min','max']].round(3))
