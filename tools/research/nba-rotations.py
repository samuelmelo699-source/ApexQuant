import pandas as pd,numpy as np,collections,pickle,sys
use=['game_id','season','season_type','type_text','text','away_score','home_score','period_number','start_quarter_seconds_remaining','end_quarter_seconds_remaining','clock_display_value','team_id','athlete_id_1','athlete_id_2','home_team_id','away_team_id','game_play_number']
B=pd.concat([pd.read_csv(f'pb_{y}.csv',usecols=['game_id','athlete_id','team_id','minutes','starter','season_type','fouls']) for y in(2025,2026,2027)]);B=B[(B.season_type==2)&(B.minutes>0)]
box={g:z for g,z in B.groupby('game_id')};out=[];bad=0;ng=0
def sec(c):
    c=str(c)
    try:
        if ':' in c: a,b=c.split(':');return int(a)*60+float(b)
        return float(c)
    except: return None
for y in(2025,2026,2027):
    for ch in [pd.read_csv(f'pbp_{y}.csv',usecols=use,low_memory=False,on_bad_lines='skip')]:
        ch=ch[ch.season_type==2]
        for gid,g in ch.groupby('game_id',sort=False):
            if gid not in box: continue
            g=g.sort_values('game_play_number');bx=box[gid];tm=dict(zip(bx.athlete_id,bx.team_id));st=set(bx[bx.starter.astype(str).str.lower()=='true'].athlete_id);ng+=1
            Q=collections.defaultdict(lambda:collections.defaultdict(float));close=collections.defaultdict(float);first={};f1={};m4={};hm=int(g.home_team_id.iloc[0]);prev={}
            fl=collections.defaultdict(int);ft3=collections.defaultdict(int);end_on=set(st)
            for p,z in g.groupby('period_number',sort=True):
                p=int(p);L=720 if p<=4 else 300;ev=[]
                for r in z.itertuples():
                    t=sec(r.clock_display_value)
                    if t is None: continue
                    ev.append((L-t,r.type_text,r.athlete_id_1,r.athlete_id_2,(r.home_score or 0)-(r.away_score or 0),str(r.text)))
                started=set();seen=set()
                for t,ty,a,b,mg,tx in ev:
                    if ty=='Substitution':
                        if a==a: seen.add(int(a))
                        if b==b and int(b) not in seen: started.add(int(b));seen.add(int(b))
                    else:
                        for q in(a,b):
                            if q==q and int(q) in tm and int(q) not in seen and 'Technical' not in str(ty) and 'Ejection' not in str(ty): started.add(int(q));seen.add(int(q))
                if p==1: started=set(st)
                else:
                    for T in set(tm.values()):
                        have=[q for q in started if tm.get(q)==T]
                        if len(have)<5:
                            for q in [q for q in (end_on|st) if tm.get(q)==T and q not in seen]:
                                if len(have)<5: started.add(q);have.append(q)
                on={q:0. for q in started};mg0=ev[0][4] if ev else 0
                if p==4: m4['m']=mg0
                for t,ty,a,b,mg,tx in ev:
                    if ty=='Substitution' and a==a and b==b:
                        a=int(a);b=int(b)
                        if b in on: Q[b][p]+=t-on.pop(b)
                        if p==1 and b not in first: first[b]=t
                        on[a]=t
                    elif 'Foul' in str(ty) and 'Technical' not in str(ty) and a==a: fl[int(a)]+=1;(p<=2) and ft3.__setitem__(int(a),ft3[int(a)]+1)
                for q,t0 in on.items(): Q[q][p]+=L-t0
                end_on=set(on)
            tot=0;err=0
            for a,m in zip(bx.athlete_id,bx.minutes):
                s=sum(Q[a].values())/60;err+=abs(s-m);out.append((gid,a,Q[a][1]/60,Q[a][2]/60,Q[a][3]/60,Q[a][4]/60,sum(v for k,v in Q[a].items() if k>4)/60,first.get(a,np.nan)/60 if a in first else np.nan,m4.get('m',0)*(1 if tm[a]==hm else -1),ft3[a],s,m))
            if err/len(bx)>1.5: bad+=1
R=pd.DataFrame(out,columns=['gid','pid','q1','q2','q3','q4','ot','fsub','mg4','f1h','sum','box']);R.to_pickle('rot.pkl');print(ng,'games, off by >1.5 min a player on average:',bad,'| avg diff',(R['sum']-R.box).abs().mean());print(R.describe().loc[['mean','std']].round(2).to_string())
