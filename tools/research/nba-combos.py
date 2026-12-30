exec(open('astenc.py').read().split("te=c.assign(p=p2)")[0])
from scipy.stats import gamma
def mk(tr_s,te_s):
    pass
# out-of-season predictions for the training seasons, so the spread isn't fitted on seen games
def pred(kk,tr,te):
    global k
    if kk=='ast': return two(tr,te)[0]
    Z2=Z
    q=lambda D:D
    X=['x_'+kk,'x1_'+kk,'x2_'+kk,'x3_'+kk,'x4_'+kk,'x5_'+kk,'x6_'+kk,'x7_'+kk,'a5_'+kk,'fg','ft','pm']
    return np.clip(lin(tr,te,X,kk)[0],.3,None)
for kk in('pts','reb'):
    x=Z.pm*Z['rate_'+kk];Z['x_'+kk]=x;Z['x1_'+kk]=x*(Z['def_'+kk]-1);Z['x2_'+kk]=x*(Z.pace-1);Z['x3_'+kk]=x*Z.out/50;Z['x4_'+kk]=Z['s_'+kk]*Z.pm;Z['x5_'+kk]=x*(Z.opa/Z.groupby('s').opa.transform('mean')-1);Z['x6_'+kk]=x*(Z.tpf/Z.groupby('s').tpf.transform('mean')-1);Z['x7_'+kk]=x*Z.home
Z=Z.fillna({c:0 for c in Z.columns if c.startswith('x')})
a,b,c=[Z[Z.s==s] for s in(2025,2026,2027)]
o=[]
for tr,te in((a,b),(b,a)):
    o.append(te.assign(P=pred('pts',tr,te),R_=pred('reb',tr,te),A_=pred('ast',tr,te)))
O=pd.concat(o);ab=pd.concat([a,b]);C=c.assign(P=pred('pts',ab,c),R_=pred('reb',ab,c),A_=pred('ast',ab,c))
CB={'pra':(['P','R_','A_'],['pts','reb','ast'],10),'pr':(['P','R_'],['pts','reb'],8),'pa':(['P','A_'],['pts','ast'],8),'ra':(['R_','A_'],['reb','ast'],4)}
for n,(pp,yy,lo) in CB.items():
    m=O[pp].sum(axis=1);y=O[yy].sum(axis=1);s=m>=lo;m=m[s];y=y[s];best=[]
    # does adding up need a correction? regress real on the parts
    Xx=np.c_[np.ones(s.sum()),O.loc[s,pp].values];co=np.linalg.lstsq(Xx,y.values,rcond=None)[0]
    for A in np.arange(.8,2.41,.1):
        for B in(.2,.25,.3,.35,.4,.45,.5):
            cv=np.clip(A*m**-B,.15,1.2);t=0
            for q in(.75,.9,1,1.1,1.25):
                l=np.floor(q*m)+.5;pr=np.clip(1-gamma.cdf(l,1/cv**2,scale=m*cv**2),.01,.99);t-=np.where(y>l,np.log(pr),np.log(1-pr)).mean()
            best.append((round(t/5,5),round(A,1),B))
    best.sort();_,A,B=best[0];m2=C[pp].sum(axis=1);y2=C[yy].sum(axis=1);s2=m2>=lo;m2=m2[s2];y2=y2[s2];cv=np.clip(A*m2**-B,.15,1.2);l=np.floor(m2)+.5
    print(n,best[:2],'parts',co.round(3),'| 2027 n',s2.sum(),'miss %.3f bias %.2f'%(abs(m2-y2).mean(),(m2-y2).mean()),'cal@m %.3f/%.3f'%((1-gamma.cdf(l,1/cv**2,scale=m2*cv**2)).mean(),(y2>l).mean()))
AL='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
z=C[(C.date>='2026-11-02')&(C.P>=4)].copy();z['day']=(z.date-pd.Timestamp('2026-11-02')).dt.days;t2=c[c.date>='2026-11-02'];TD=t2.assign(day=(t2.date-pd.Timestamp('2026-11-02')).dt.days).groupby('team').day.unique().map(sorted)
enc=lambda p:AL[int(np.clip(round(np.log(p/4)/np.log(1.0425)),0,61))];o=[]
for (p,t),g in z.groupby(['pid','team']):
    m=dict(zip(g.day,g.P));st=''.join(enc(m[d]) if d in m else '-' for d in TD[int(t)]).rstrip('-');v=sum((i+1)*(AL.index(x)+1) for i,x in enumerate(st) if x!='-')%100;o.append(f'{int(p)}:{int(t)}:{st}:{v}')
print(len(o),sum(map(len,o)));print(' '.join(o))
