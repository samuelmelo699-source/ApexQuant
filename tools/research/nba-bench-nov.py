exec(open('out.py').read().split("if __name__=='__main__':\n    te,tr")[0])
te,tr,*_=full('pts');a=tr[tr.p>=4];best=[]
for A in(1.2,1.4,1.6,1.8,2.0,2.2):
    for B in(.3,.35,.4,.45,.5):
        cv=np.clip(A*a.p**-B,.25,1.2);s=0
        for q in(.75,.9,1,1.1,1.25):
            l=np.floor(q*a.p)+.5;pr=np.clip(1-gamma.cdf(l,1/cv**2,scale=a.p*cv**2),.01,.99);s-=np.where(a.pts>l,np.log(pr),np.log(1-pr)).mean()
        best.append((round(s/5,5),A,B))
best.sort();_,A,B=best[0]
cv=min(max(A*25.6**-B,.25),1.2);print(A,B,1-gamma.cdf(24.5,1/cv**2,scale=25.6*cv**2))
z=te[(te.date>='2026-11-02')&(te.date<'2026-11-28')&(te.p>=5)&(te.st==0)].copy();z['day']=(z.date-pd.Timestamp('2026-11-02')).dt.days
TD=z.groupby('team').day.unique().map(sorted)
print(len(z));print(';'.join(f'{t}:'+','.join(map(str,v)) for t,v in TD.items()))
o=[]
for (p,t),g in z.groupby(['pid','team']):
    m=dict(zip(g.day,g.p));o.append(f'{p}:{t}:'+','.join('%d'%round(5*m[d]) if d in m else '' for d in TD[t]).rstrip(','))
print(';'.join(o))
