# NBA game formula: team numbers from games before that night only, never the lines
import pandas as pd,numpy as np,collections,itertools,sys
C=['game_id','season','season_type','game_date','athlete_id','team_id','minutes','field_goals_made','field_goals_attempted','three_point_field_goals_made','three_point_field_goals_attempted','free_throws_made','free_throws_attempted','rebounds','offensive_rebounds','assists','steals','blocks','turnovers','fouls','points','starter','reason','home_away','team_score','opponent_team_id','opponent_team_score']
D=pd.concat([pd.read_csv(f'pb_{y}.csv',usecols=C) for y in(2024,2025,2026,2027)]);D=D[D.season_type==2].copy();D['date']=pd.to_datetime(D.game_date)
D.columns=[c.replace('field_goals','fg').replace('free_throws','ft').replace('three_point_fg','t3') for c in D.columns]
for c in('minutes','fg_made','fg_attempted','t3_made','t3_attempted','ft_made','ft_attempted','rebounds','offensive_rebounds','assists','steals','blocks','turnovers','fouls','points'): D[c]=pd.to_numeric(D[c],errors='coerce').fillna(0)
D['gs']=D.points+.4*D.fg_made-.7*D.fg_attempted-.4*(D.ft_attempted-D.ft_made)+.7*D.offensive_rebounds+.3*(D.rebounds-D.offensive_rebounds)+D.steals+.7*D.assists+.7*D.blocks-.4*D.fouls-D.turnovers
T=D.groupby(['game_id','team_id']).agg(s=('season','first'),date=('date','first'),opp=('opponent_team_id','first'),pf=('team_score','first'),pa=('opponent_team_score','first'),fga=('fg_attempted','sum'),fgm=('fg_made','sum'),t3m=('t3_made','sum'),t3a=('t3_attempted','sum'),fta=('ft_attempted','sum'),to=('turnovers','sum'),orb=('offensive_rebounds','sum'),mn=('minutes','sum'),home=('home_away',lambda x:x.iloc[0]=='home')).reset_index()
T['poss']=T.fga+.44*T.fta+T.to-T.orb;G=T.merge(T,on='game_id',suffixes=('','_o'));G=G[(G.team_id==G.opp_o)&G.home&(G.team_id!=G.team_id_o)].sort_values(['date','game_id']).copy()
G['ps']=(G.poss+G.poss_o)/2*240/np.maximum(240,G.mn.round(-1).clip(240,320))   # per 48
G['ot']=G.mn>245

Q={}
for k,g in D.groupby(['game_id','team_id']):
    Q[k]=(g.athlete_id.values,g.minutes.values,(g.reason=="COACH'S DECISION").values,g.gs.values,g.points.values)
def static():
    last={};TE=collections.defaultdict(list);PV={};S=[]
    for g in G.itertuples():
        x=[]
        for t in(g.team_id,g.team_id_o):
            ids,mi,cdm,gs,pt=Q[(g.game_id,t)];pl=set(ids[mi>0]);cd=set(ids[(mi==0)&cdm]);H=TE[(t,g.s)];n=min(10,len(H));rec=collections.Counter()
            for z in H[-10:]: rec.update(z[1])
            out=[a for a,v in rec.items() if n and a not in pl and a not in cd and v/n>=6]
            vo=po=0.
            for a in out:
                p=PV.get(a)
                if p: vo+=(p[1]-.28*p[0])/(p[2]+4);po+=p[3]/(p[2]+2)
            if H:
                w=.95**np.arange(len(H)-1,-1,-1);av=np.average([z[2] for z in H],weights=w);ap=np.average([z[3] for z in H],weights=w)
            else: av=ap=0
            av_=[a for a,v in rec.items() if n and a in pl|cd or (n and a not in out and v/n<6)];tm_=sum(rec[a]/n for a in av_) or 1;rv=rp=0.
            for a in av_:
                p=PV.get(a)
                if p: rv+=(p[1]/(p[0]+150))*rec[a]/n*240/tm_;rp+=(p[3]/(p[0]+60))*rec[a]/n*240/tm_
            x.append((vo,po,vo-av,po-ap,min(5,(g.date-last[t]).days) if t in last else 5,len(H),sum(1 for z in H if (g.date-z[0]).days<=6),rv,rp))
        S.append(x)
        for t,z in zip((g.team_id,g.team_id_o),x):
            ids,mi,cdm,gs,pt=Q[(g.game_id,t)];k=mi>0;TE[(t,g.s)].append((g.date,dict(zip(ids[k],mi[k])),z[0],z[1]));last[t]=g.date
            for a,m,v,p in zip(ids[k],mi[k],gs[k],pt[k]):
                q=PV.get(a,(0,0,0,0));PV[a]=(.96*q[0]+m,.96*q[1]+v,.96*q[2]+1,.96*q[3]+p)
    return S
import pickle,os
if os.path.exists('o/gs2.pkl'): ST=pickle.load(open('o/gs2.pkl','rb'))
else: ST=static();pickle.dump(ST,open('o/gs2.pkl','wb'))
GL=list(G.itertuples())
def run(kO=.055,kP=.08,carry=.7,k3=.5,kd=.35):
    O=collections.defaultdict(float);Df=collections.defaultdict(float);Pc=collections.defaultdict(float);lg=[112.,99.];sea=None;rows=[]
    for g,(h,a) in zip(GL,ST):
        if g.s!=sea:
            sea=g.s
            for d in(O,Df,Pc):
                for t in d: d[t]*=carry
        H,A=g.team_id,g.team_id_o;pace=lg[1]+Pc[H]+Pc[A];eh=lg[0]+O[H]-Df[A];ea=lg[0]+O[A]-Df[H];n=min(h[5],a[5])
        rows.append((g.game_id,g.date,g.s,H,A,eh,ea,pace,(eh-ea)*pace/100,(eh+ea)*pace/100,h[2],a[2],h[3],a[3],h[0],a[0],int(h[4]==1),int(a[4]==1),h[4],a[4],h[6]-a[6],h[6]+a[6],n,g.pf-g.pa,g.pf+g.pa,int(g.ot),h[2]-a[2],h[2]+a[2],h[3]+a[3],h[7]-a[7],h[7]+a[7],h[8]+a[8]))
        ps=g.ps;pos=(g.poss+g.poss_o)/2;rh=100*(g.pf-k3*3*(g.t3m-.36*g.t3a))/pos;ra=100*(g.pa-k3*3*(g.t3m_o-.36*g.t3a_o))/pos
        eH=rh-(eh+1.1-kd*h[2]);eA=ra-(ea-1.1-kd*a[2]);f=np.exp(-n/8);K=kO*(1+1.2*f);O[H]+=K*eH;Df[A]-=K*eH;O[A]+=K*eA;Df[H]-=K*eA
        e=ps-pace;kp=kP*(1+f)*.65;Pc[H]+=kp*e;Pc[A]+=kp*e;lg[0]+=.004*((rh+ra)/2-lg[0]);lg[1]+=.006*(ps-lg[1])
    return pd.DataFrame(rows,columns='gid date s h a eh ea pace m0 t0 dvh dva dph dpa voh voa b2h b2a rh ra g7 g7s n y tot ot dv dvs dps rv rvs rps'.split())
FM=['m0','dvh','dva','b2h','b2a','g7'];FT=['t0','pace','dvh','dva','dph','dpa','b2h','b2a','g7s']
def fit(tr,te,X,y,lam=20.):
    A=tr[X].values.astype(float);mu=A.mean(0);sd=A.std(0)+1e-9;Z=np.c_[np.ones(len(A)),(A-mu)/sd];b=np.linalg.solve(Z.T@Z+lam*np.diag([0]+[1]*len(X)),Z.T@tr[y].values);return np.c_[np.ones(len(te)),(te[X].values-mu)/sd]@b,dict(zip(X,(b[1:]/sd).round(3)))

if __name__=='__main__':
    import warnings;warnings.filterwarnings('ignore')
    from sklearn.linear_model import RidgeCV
    P=[(.045,.1,.6,.4),(.09,.1,.6,.4),(.02,.1,.8,.4)]
    R=run(*P[0])
    for i,p in enumerate(P[1:],1):
        r=run(*p);R[f'm{i}']=r.m0;R[f't{i}']=r.t0;R[f'p{i}']=r.pace
    R=R[R.n>=5].copy();R['e2']=R.m0*np.exp(-R.n/15);R['early']=np.exp(-R.n/15);R['rvp']=R.rvs*R.pace/100
    a,b,c=[R[R.s==y] for y in(2025,2026,2027)];c=c[c.date>='2026-11-02'];ab=pd.concat([a,b])
    M={'base':FM,'+roster':FM+['rv'],'+fast/slow':FM+['m1','m2'],'both':FM+['rv','m1','m2'],'all':FM+['rv','m1','m2','e2','rh','ra']}
    TT={'base':FT,'+roster':FT+['rvs','rps'],'+fast/slow':FT+['t1','t2'],'both':FT+['rvs','rps','t1','t2'],'all':FT+['rvs','rps','t1','t2','early','p1','p2']}
    for nm,dd,y in(('margin',M,'y'),('total',TT,'tot')):
        for k,X in dd.items():
            print(nm,k,' | '.join('%s %.3f bias %.2f'%(z,abs(fit(tr,te,X,y,60.)[0]-te[y]).mean(),(fit(tr,te,X,y,60.)[0]-te[y]).mean()) for z,tr,te in(('25>26',a,b),('26>25',b,a),('>27',ab,c))))
    pm=fit(ab,c,M['both'],'y',60.);print(pm[1]);print(fit(ab,c,TT['both'],'tot',60.)[1]);print(len(c),'win',((pm[0]>0)==(c.y>0)).mean(),'sd',(pm[0]-c.y).std(),'tot by season',ab.groupby('s').tot.mean().to_dict(),c.tot.mean())
    mm=fit(ab,c,M['+roster'],'y',60.)[0];tt=fit(ab,c,TT['base'],'tot',60.)[0]
    oo=pd.concat([b.assign(pm=fit(a,b,M['+roster'],'y',60.)[0],pt=fit(a,b,TT['base'],'tot',60.)[0]),a.assign(pm=fit(b,a,M['+roster'],'y',60.)[0],pt=fit(b,a,TT['base'],'tot',60.)[0])]);print('sd out of sample margin %.2f total %.2f'%((oo.pm-oo.y).std(),(oo.pt-oo.tot).std()))
    print(' '.join(f"{str(int(g))[4:]}:{round(m*10)}:{round(t*10)}" for g,m,t in zip(c.gid,mm,tt)))
