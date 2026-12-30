import warnings;warnings.filterwarnings('ignore')
from importlib import import_module as _i;globals().update(vars(_i("nba-game"))) # *
R=run(.045,.1,.6,.4);R=R[R.n>=5].copy()
a,b,c=[R[R.s==y].copy() for y in(2025,2026,2027)];c=c[c.date>='2026-11-02'];ab=pd.concat([a,b])
a['pm']=fit(b,a,FM+['rv'],'y',60.)[0];a['pt']=fit(b,a,FT,'tot',60.)[0]
b['pm']=fit(a,b,FM+['rv'],'y',60.)[0];b['pt']=fit(a,b,FT,'tot',60.)[0]
c['pm']=fit(ab,c,FM+['rv'],'y',60.)[0];c['pt']=fit(ab,c,FT,'tot',60.)[0]
A=pd.concat([a,b])
for X in(A,c):
    X['b2']=X.b2h+X.b2a;X['out']=X.voh+X.voa;X['mo']=X.date.dt.month
    m=X.groupby('s').pace.transform('mean');X['fp']=X.pace-m;X['pq']=X.pt-X.groupby('s').pt.transform('mean')
    X['defout']=X.dv
q=A.pace.sub(A.groupby('s').pace.transform('mean')).quantile([.25,.75]).values
S={'both b2b':lambda x:x.b2==2,'one b2b':lambda x:x.b2==1,'no b2b':lambda x:x.b2==0,'3rd in 4ish (g7s>=6)':lambda x:x.g7s>=6,'both rested 2+':lambda x:(x.rh>=2)&(x.ra>=2),'long rest 3+ either':lambda x:(x.rh>=3)|(x.ra>=3),
'fast pace':lambda x:x.fp>=q[1],'slow pace':lambda x:x.fp<=q[0],'proj total low':lambda x:x.pq<=-6,'proj total high':lambda x:x.pq>=6,'close (|m|<3)':lambda x:x.pm.abs()<3,'big fav 10+':lambda x:x.pm.abs()>=10,'fav 8+':lambda x:x.pm.abs()>=8,
'pts out <-15 (healthy)':lambda x:x.dps<=-10,'pts out 0-20':lambda x:x.dps.between(0,20),'pts out 20+':lambda x:x.dps>=20,'pts out 35+':lambda x:x.dps>=35,'Nov':lambda x:x.mo==11,'Dec':lambda x:x.mo==12}
for k,f in S.items():
    r=[]
    for X in(a,b,c):
        X2=(A if X is not c else c);X2=X2[X2.s==X.s.iloc[0]];z=X2[f(X2)];e=z.tot-z.pt;r.append('%4d %+5.1f (se %.1f)'%(len(z),e.mean()-(X2.tot-X2.pt).mean(),18.3/max(1,len(z))**.5))
    print('%-24s'%k,' | '.join(r))
print(' '.join(f"{str(int(g.gid))[4:]}:{round(g.fp*10)}:{int(g.b2)}:{int(g.g7s)}:{round(g.dps)}:{round(g.pm)}:{int(min(g.rh,g.ra))}" for g in c.itertuples()))
