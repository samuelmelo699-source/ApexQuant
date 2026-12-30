# threes-only inputs, all from games before that night
import pandas as pd,numpy as np,collections
C=['game_id','season','season_type','game_date','athlete_id','team_id','minutes','field_goals_attempted','three_point_field_goals_made','three_point_field_goals_attempted','free_throws_made','free_throws_attempted','assists','reason','home_away','opponent_team_id','athlete_position_abbreviation']
D=pd.concat([pd.read_csv(f'pb_{y}.csv',usecols=C) for y in(2024,2025,2026,2027)]);D=D[D.season_type==2].copy();D['date']=pd.to_datetime(D.game_date)
D=D.rename(columns=dict(field_goals_attempted='fga',three_point_field_goals_made='m3',three_point_field_goals_attempted='a3',free_throws_made='ftm',free_throws_attempted='fta'))
for c in('minutes','fga','m3','a3','ftm','fta','assists'): D[c]=pd.to_numeric(D[c],errors='coerce').fillna(0)
D['pos']=D.athlete_position_abbreviation.map(lambda p:{'PG':'G','SG':'G','G':'G','SF':'F','PF':'F','F':'F','C':'C'}.get(p,'F'))
S=collections.defaultdict(dict)   # game → player: threes made off a pass
for y in(2025,2026,2027):
    p=pd.read_csv(f'pbp_{y}.csv',usecols=['game_id','scoring_play','score_value','assist_player_id','shooter_player_id','season_type'],low_memory=False);p=p[(p.season_type==2)&(p.scoring_play==True)&(p.score_value==3)&p.shooter_player_id.notna()]
    for (g,s),z in p.groupby(['game_id','shooter_player_id']): S[g][int(s)]=(len(z),int(z.assist_player_id.notna().sum()))
T=collections.defaultdict(list);P=collections.defaultdict(list);CR=collections.defaultdict(lambda:[0.,0.,0.,0.]);SP=collections.defaultdict(lambda:[0.,0.]);AR=collections.defaultdict(lambda:[0.,0.]);rows=[];L=collections.defaultdict(lambda:[0.,0.]);LP3=[0.,0.]
for (dt,gid),g in D.sort_values(['date','game_id']).groupby(['date','game_id'],sort=True):
    s=int(g.season.iloc[0]);tm=list(g.team_id.unique())
    if len(tm)!=2: continue
    home=g[g.home_away=='home'].team_id.iloc[0];info={}
    for t in tm:
        q=g[g.team_id==t];pl=set(q[q.minutes>0].athlete_id);cd=set(q[(q.minutes==0)&(q.reason=="COACH'S DECISION")].athlete_id);H=T[(t,s)];rec=collections.defaultdict(list)
        for x in H[-10:]:
            for a,m in x['min'].items(): rec[a].append(m)
        n=min(10,len(H));out=[a for a,v in rec.items() if n and a not in pl and a not in cd and sum(v)/n>=4]
        f=lambda k:sum(np.mean([x[k][a] for x in H[-25:] if a in x[k]]) for a in out if any(a in x[k] for x in H[-25:]))
        info[t]=dict(l3=f('a3'),la=f('as'),lf=f('fga'),t3=np.mean([x['t3'] for x in H]) if H else np.nan,o3=(sum(x['o3'] for x in H)+36*6)/(len(H)+6),opct=(sum(x['om'] for x in H)+.36*900)/(sum(x['o3'] for x in H)+900),opos={p:(sum(x['op'][p][0] for x in H)+1500*(L[p][0]/L[p][1] if L[p][1] else .16))/(sum(x['op'][p][1] for x in H)+1500)/((L[p][0]/L[p][1]) if L[p][1] else .16) for p in 'GFC'})
    lg=LP3[0]/LP3[1] if LP3[1] else .36
    for r in g.itertuples():
        if r.minutes<=0: continue
        t=r.team_id;o=r.opponent_team_id;a=r.athlete_id;h=[x for x in P[a] if x['s']==s]
        if h and len(T[(t,s)])>=5 and len(T[(o,s)])>=5:
            N=len(h);w=.94**np.arange(N-1,-1,-1);w5=.8**np.arange(N-1,-1,-1);v=lambda k:np.array([x[k] for x in h],float);m=v('m');a3=v('a3');fga=v('fga');c=CR[a];pv=[x for x in P[a] if x['s']==s-1];pm=sum(x['m'] for x in pv)
            rows.append(dict(gid=gid,pid=a,ar=(w*a3).sum()/(w*m).sum(),ar5=(w5*a3).sum()/(w5*m).sum(),arS=a3.sum()/m.sum(),arL=sum(x['a3'] for x in pv)/pm if pm>200 else np.nan,cp=(c[0]+lg*220)/(c[1]+220),cn=c[1],ftp=(c[2]+.77*60)/(c[3]+60),p20=(v('m3')[-20:].sum()+lg*150)/(a3[-20:].sum()+150),sh3=(w*a3).sum()/max(1e-9,(w*fga).sum()),asd=(SP[a][1]+.83*15)/(SP[a][0]+15),
              l3=info[t]['l3'],dl3=info[t]['l3']-np.average(v('l3'),weights=w),dla3=info[t]['la']-np.average(v('la'),weights=w),dlf=info[t]['lf']-np.average(v('lf'),weights=w),o3=info[o]['o3'],opct=info[o]['opct'],opp=info[o]['opos'][r.pos],tt3=info[t]['t3'],arn=(AR[home][0]+lg*2500)/(AR[home][1]+2500)/lg,a3m=a3[-10:].mean(),m3m=v('m3')[-10:].mean()))
    for t in tm:
        q=g[(g.team_id==t)&(g.minutes>0)];oq=g[(g.team_id!=t)&(g.minutes>0)];op={p:(oq[oq.pos==p].a3.sum(),oq[oq.pos==p].minutes.sum()) for p in 'GFC'}
        T[(t,s)].append(dict(min=dict(zip(q.athlete_id,q.minutes)),a3=dict(zip(q.athlete_id,q.a3)),fga=dict(zip(q.athlete_id,q.fga)),**{'as':dict(zip(q.athlete_id,q.assists))},t3=q.a3.sum(),o3=oq.a3.sum(),om=oq.m3.sum(),op=op))
        for p in 'GFC': L[p]=[.9998*L[p][0]+op[p][0],.9998*L[p][1]+op[p][1]]
        for r in q.itertuples():
            a=r.athlete_id;P[a].append(dict(s=s,m=r.minutes,a3=r.a3,m3=r.m3,fga=r.fga,l3=info[t]['l3'],la=info[t]['la'],lf=info[t]['lf']))
            c=CR[a];CR[a]=[.995*c[0]+r.m3,.995*c[1]+r.a3,.995*c[2]+r.ftm,.995*c[3]+r.fta];z=S.get(gid,{}).get(a)
            if z: SP[a]=[SP[a][0]+z[0],SP[a][1]+z[1]]
    AR[home]=[.998*AR[home][0]+g.m3.sum(),.998*AR[home][1]+g.a3.sum()];LP3=[.9998*LP3[0]+g.m3.sum(),.9998*LP3[1]+g.a3.sum()]
X=pd.DataFrame(rows);X.to_pickle('o/t3f.pkl');print(len(X));print(X.describe().T[['mean','std','min','max']].round(3))
