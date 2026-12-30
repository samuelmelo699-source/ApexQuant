import pandas as pd,numpy as np,collections,pickle
C=['game_id','season','season_type','game_date','athlete_id','athlete_display_name','team_id','minutes','field_goals_made','free_throws_made','field_goals_attempted','three_point_field_goals_made','three_point_field_goals_attempted','free_throws_attempted','rebounds','assists','points','starter','did_not_play','reason','athlete_position_abbreviation','home_away','team_score','opponent_team_id','opponent_team_score','turnovers','offensive_rebounds','fouls']
D=pd.concat([pd.read_csv(f'pb_{y}.csv',usecols=C) for y in(2024,2025,2026,2027)]);D=D[D.season_type==2].copy()
D['date']=pd.to_datetime(D.game_date);D['minutes']=D.minutes.fillna(0);D=D.sort_values(['date','game_id'])
for c in('field_goals_made','free_throws_made','points','rebounds','assists','three_point_field_goals_made','field_goals_attempted','free_throws_attempted','three_point_field_goals_attempted','turnovers','offensive_rebounds'): D[c]=pd.to_numeric(D[c],errors='coerce').fillna(0)
POS=lambda p:{'PG':'G','SG':'G','G':'G','SF':'F','PF':'F','F':'F','C':'C'}.get(p,'F')
S=['points','rebounds','assists','three_point_field_goals_made'];sh=['pts','reb','ast','tpm']
T=D.groupby(['game_id','team_id']).agg(season=('season','first'),date=('date','first'),opp=('opponent_team_id','first'),pf=('team_score','first'),pa=('opponent_team_score','first'),fga=('field_goals_attempted','sum'),fta=('free_throws_attempted','sum'),to=('turnovers','sum'),orb=('offensive_rebounds','sum')).reset_index()
T['poss']=T.fga+.44*T.fta+T.to-T.orb
rows=[];P=collections.defaultdict(list);TE=collections.defaultdict(list);DP=collections.defaultdict(list);last={};tp=T.set_index(['game_id','team_id']).to_dict('index')
W=lambda n,d:np.power(d,np.arange(n-1,-1,-1))
LAST=collections.defaultdict(dict)   # previous-season totals
for (dt,gid),g in D.groupby(['date','game_id'],sort=True):
    sea=int(g.season.iloc[0]);teams=list(g.team_id.unique())
    if len(teams)!=2: continue
    reg={};lost={}
    for t in teams:
        # regulars absent tonight for a listed reason (known before the game), by their recent minutes
        q=g[g.team_id==t];played=set(q[q.minutes>0].athlete_id);cd=set(q[(q.minutes==0)&(q.reason=="COACH'S DECISION")].athlete_id);rec=collections.defaultdict(list)
        for x in TE[(t,sea)][-10:]:
            for a,m in x['mins'].items(): rec[a].append(m)
        n=min(10,len(TE[(t,sea)]));out={a:sum(v)/n for a,v in rec.items() if n and a not in played and a not in cd and sum(v)/n>=4}
        reg[t]=out;L=TE[(t,sea)][-25:];lost[t]={a:(np.mean([x['pts'][a] for x in L if a in x['pts']]),np.mean([x['fga'][a] for x in L if a in x['fga']])) for a in out if any(a in x['pts'] for x in L)}
    for r in g.itertuples():
        if r.minutes<=0: continue
        h=[x for x in P[r.athlete_id] if x['s']==sea];pr=LAST[sea-1].get(r.athlete_id);t=r.team_id;o=r.opponent_team_id
        th=TE[(t,sea)];oh=TE[(o,sea)]
        if len(h)>=1 and len(th)>=5 and len(oh)>=5:
            m=np.array([x['m'] for x in h]);n=len(m);w5=W(n,.8);w=W(n,.94);wm=w*m
            f=dict(gid=gid,date=dt,s=sea,pid=r.athlete_id,name=r.athlete_display_name,pos=POS(r.athlete_position_abbreviation),st=int(bool(r.starter)),home=int(r.home_away=='home'),n=n,min=r.minutes,team=t,opp=o,
              m5=(w5*m).sum()/w5.sum(),m20=wm.sum()/w.sum(),mS=m.mean(),mL=m[-1],st_rate=np.mean([x['st'] for x in h[-10:]]),
              mst=np.mean([x['m'] for x in h if x['st']==bool(r.starter)][-10:] or [np.nan]),
              out=sum(reg[t].values()),outsame=0.,rest=min(5,(dt-h[-1]['d']).days),miss=max(0,len([1 for x in th if x['d']>h[-1]['d']])),
              tpf=np.mean([x['pf'] for x in th]),tpo=np.mean([x['poss'] for x in th]),opa=np.mean([x['pa'] for x in oh]),opo=np.mean([x['poss'] for x in oh]),
              tnet=np.mean([x['pf']-x['pa'] for x in th]),onet=np.mean([x['pf']-x['pa'] for x in oh]))
            for c,k in zip(S,sh):
                v=np.array([x[k] for x in h]);f['r_'+k]=((w*v).sum()+0)/wm.sum() if wm.sum()>0 else 0;f['s_'+k]=v.sum()/max(1,m.sum());f['a5_'+k]=(w5*v).sum()/w5.sum();f['sd_'+k]=v.std() if n>3 else np.nan;f[k]=getattr(r,c)
                f['l_'+k]=pr[k]/pr['m'] if pr and pr['m']>200 else np.nan
                d=[x['def'][f['pos']][k] for x in oh if x['def'].get(f['pos'])];dm=[x['def'][f['pos']]['m'] for x in oh if x['def'].get(f['pos'])];f['d_'+k]=sum(d)/max(1,sum(dm));f['dn_'+k]=sum(dm)
            lp=[lost[t][a] for a in lost[t]];f['lpts']=sum(z[0] for z in lp);f['lfga']=sum(z[1] for z in lp);lo=[lost[o][a] for a in lost[o]];f['opts']=sum(z[0] for z in lo);f['oout']=sum(reg[o].values())
            big={a:m for a,m in reg[t].items() if m>=18};wi=np.zeros(n)
            if big:
                by={x['gid']:x['mins'] for x in th};tot=sum(big.values());wi=np.array([sum(m for a,m in big.items() if a not in by.get(x['gid'],{a:1}))/tot if x['gid'] in by else 0 for x in h])
            z=wi>.5;f['wn']=int(z.sum());pts=np.array([x['pts'] for x in h]);fg=np.array([x['fga'] for x in h]);f['wr']=pts[z].sum()/max(1,m[z].sum());f['wm']=m[z].mean() if z.any() else np.nan;f['nor']=pts[~z].sum()/max(1,m[~z].sum());f['wf']=fg[z].sum()/max(1,m[z].sum());f['nof']=fg[~z].sum()/max(1,m[~z].sum());f['nm']=m[~z].mean() if (~z).any() else np.nan
            for c in('fgm','ftm','t3a','tpm2'):
                v=np.array([x['tpm' if c=='tpm2' else c] for x in h]);f['q_'+c]=(w*v).sum()/max(1e-9,wm.sum())
            for c in('fga','fta','fgm','ftm','t3a','tpm'): f['T_'+c]=sum(x[c] for x in h);f['L_'+c]=pr[c] if pr else 0
            mg=[x for x in h if x['opp']==o];f['vs']=np.mean([x['pts']/max(1,x['m']) for x in mg]) if mg else np.nan;f['nvs']=len(mg)
            f['m3']=m[-3:].mean();f['msd']=m[-15:].std();f['top']=(w*fg).sum()/w.sum()
            f['fga']=(w*np.array([x['fga'] for x in h])).sum()/max(1e-9,wm.sum());f['fta']=(w*np.array([x['fta'] for x in h])).sum()/max(1e-9,wm.sum());f['M']=m.sum();f['lm']=pr['m']/pr['g'] if pr else np.nan
            rows.append(f)
    for t in teams:
        q=g[(g.team_id==t)&(g.minutes>0)];oq=g[(g.team_id!=t)&(g.minutes>0)];de={}
        for p,z in oq.groupby(oq.athlete_position_abbreviation.map(POS)): de[p]=dict(m=z.minutes.sum(),**{k:z[c].sum() for c,k in zip(S,sh)})
        x=tp[(gid,t)];TE[(t,sea)].append(dict(d=dt,gid=gid,pts=dict(zip(q.athlete_id,q.points)),fga=dict(zip(q.athlete_id,q.field_goals_attempted)),pf=x['pf'],pa=x['pa'],poss=x['poss'],mins=dict(zip(q.athlete_id,q.minutes)),**{'def':de}))
    for r in g.itertuples():
        if r.minutes<=0: continue
        e=dict(s=sea,d=dt,m=r.minutes,st=bool(r.starter),fga=r.field_goals_attempted,fta=r.free_throws_attempted,fgm=r.field_goals_made,ftm=r.free_throws_made,t3a=r.three_point_field_goals_attempted,gid=gid,foul=r.fouls,home=r.home_away=='home',opp=r.opponent_team_id,tm=r.team_id,**{k:getattr(r,c) for c,k in zip(S,sh)});P[r.athlete_id].append(e)
        z=LAST[sea].setdefault(r.athlete_id,dict(m=0,g=0,fga=0,fta=0,fgm=0,ftm=0,t3a=0,**{k:0 for k in sh}));z['m']+=e['m'];z['g']+=1
        for k in list(sh)+['fga','fta','fgm','ftm','t3a']: z[k]+=e[k]
F=pd.DataFrame(rows);F.to_pickle('feat2.pkl');print(F.shape,F.groupby('s').size().to_dict(),F.date.max())
