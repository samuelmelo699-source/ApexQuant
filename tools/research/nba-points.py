import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('fit.py').read().replace("if __name__=='__main__':","if False:"))
from scipy.stats import gamma
def full(k):
    Z=F.copy();Z['x_'+k]=Z.pm*Z['rate_'+k];Z['x1']=Z['x_'+k]*(Z['def_'+k]-1);Z['x2']=Z['x_'+k]*(Z.pace-1);Z['x3']=Z['x_'+k]*Z.out/50;Z['x4']=Z['s_'+k]*Z.pm;Z['x5']=Z['x_'+k]*(Z.opa/Z.groupby('s').opa.transform('mean')-1);Z['x6']=Z['x_'+k]*(Z.tpf/Z.groupby('s').tpf.transform('mean')-1);Z['x7']=Z['x_'+k]*Z.home;Z['fg']=Z.pm*Z.fga;Z['ft']=Z.pm*Z.fta
    X=['x_'+k,'x1','x2','x3','x4','x5','x6','x7','a5_'+k,'fg','ft','pm'];tr=Z[Z.s.isin((2025,2026))];te=Z[Z.s==2027];p,b,mu,sd=lin(tr,te,X,k);p0=lin(tr,tr,X,k)[0];return te.assign(p=np.clip(p,.3,None)),tr.assign(p=np.clip(p0,.3,None)),b,mu,sd,X
if __name__=='__main__':
    te,tr,*_=full('pts');best=[]
    a=tr[tr.p>=4]
    for A in(1.2,1.4,1.6,1.8,2.0,2.2):
        for B in(.3,.35,.4,.45,.5):
            cv=np.clip(A*a.p**-B,.25,1.2);s=0
            for q in(.75,.9,1,1.1,1.25):
                l=np.floor(q*a.p)+.5;pr=np.clip(1-gamma.cdf(l,1/cv**2,scale=a.p*cv**2),.01,.99);s-=np.where(a.pts>l,np.log(pr),np.log(1-pr)).mean()
            best.append((round(s/5,5),A,B))
    best.sort();print(best[:3]);_,A,B=best[0]
    for lo,hi in((4,8),(8,12),(12,18),(18,25),(25,40)):
        for nm,Z in(('tr',tr),('te',te)):
            z=Z[(Z.p>=lo)&(Z.p<hi)];cv=np.clip(A*z.p**-B,.25,1.2);print(nm,lo,len(z),['%.3f/%.3f'%((1-gamma.cdf(np.floor(q*z.p)+.5,1/cv**2,scale=z.p*cv**2)).mean(),(z.pts>np.floor(q*z.p)+.5).mean()) for q in(.8,.9,1,1.1,1.25)])
    z=te[(te.date>='2026-11-28')&(te.p>=5)].copy();z['day']=(z.date-pd.Timestamp('2026-11-28')).dt.days;ab=te.groupby('team').day.unique() if 'day' in te else None
    TD=te[te.date>='2026-11-28'].assign(day=lambda q:(q.date-pd.Timestamp('2026-11-28')).dt.days).groupby('team').day.unique().map(sorted)
    d1=';'.join(f'{t}:'+','.join(map(str,v)) for t,v in TD.items());out=[]
    for (p,t),g in z.groupby(['pid','team']): m=dict(zip(g.day,g.p));out.append(f'{p}:{t}:'+','.join('%d'%round(5*m[d]) if d in m else '' for d in TD[t]))
    print(len(z),len(out));print(d1);s=';'.join(out);print(len(s));open('pts.txt','w').write(s);print(s)
