import sys
exec(open('out.py').read().split("if __name__=='__main__':\n    te,tr")[0])
k=sys.argv[1];lo=float(sys.argv[2]);AL='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
te,tr,*_=full(k)
from scipy.stats import nbinom
a=tr[tr.p>=lo];best=[]
for c in(.0,.02,.04,.06,.08,.1,.13,.16,.2):
    s=0
    for q in(.7,.85,1,1.15,1.35):
        l=np.floor(q*a.p);r=1/max(c,1e-6);pr=np.clip(1-nbinom.cdf(l,r,r/(r+a.p)),.01,.99);s-=np.where(a[k]>l,np.log(pr),np.log(1-pr)).mean()
    best.append((round(s/5,5),c))
best.sort();print('best',best[:3],'train n',len(a))
z=te[(te.date>='2026-11-02')&(te.p>=lo)].copy();z['day']=(z.date-pd.Timestamp('2026-11-02')).dt.days
t2=te[te.date>='2026-11-02'];TD=t2.assign(day=(t2.date-pd.Timestamp('2026-11-02')).dt.days).groupby('team').day.unique().map(sorted)
print('miss',abs(z[k]-z.p).mean(),len(z))
def enc(p): return AL[int(np.clip(round(np.log(p/1.2)/np.log(1.045)),0,61))]
o=[]
for (p,t),g in z.groupby(['pid','team']):
    m=dict(zip(g.day,g.p));st=''.join(enc(m[d]) if d in m else '-' for d in TD[int(t)]).rstrip('-');v=sum((i+1)*(AL.index(c)+1) for i,c in enumerate(st) if c!='-')%100;o.append(f'{int(p)}:{int(t)}:{st}:{v}')
print(len(o),sum(len(x) for x in o))
print(';'.join(f"{int(t)}:"+''.join(map(str,[v[0]]+[b-a for a,b in zip(v,v[1:])])) for t,v in TD.items()))
print(' '.join(o))
