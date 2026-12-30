exec(open('astfit.py').read().rsplit("if __name__=='__main__':",1)[0])
Z=Z.fillna({c:0 for c in R+N});a,b,c=[Z[Z.s==s] for s in(2025,2026,2027)]
def two(tr,te):
    l=np.clip(lin(tr,te,B+N,k)[0],.3,None);q,_=pois(tr,te);return (l+q)/2,l,q
for nm,tr,te in(('25->26',a,b),('26->25',b,a),('->27',pd.concat([a,b]),c)):
    p2,l,q=two(tr,te);p0=np.clip(lin(tr,te,B,k)[0],.3,None);s=p0>=1.3;pp=p0;p0=pp[s];y=te.ast.values[s];print(nm,'now %.4f %.4f | two %.4f %.4f'%(abs(pp[s]-y).mean(),ll(y,pp[s]),abs(p2[s]-y).mean(),ll(y,p2[s])))
te=c.assign(p=p2);t0=te
AL='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
z=te[(te.date>='2026-11-02')&(te.p>=1.3)].copy();z['day']=(z.date-pd.Timestamp('2026-11-02')).dt.days;t2=te[te.date>='2026-11-02']
TD=t2.assign(day=(t2.date-pd.Timestamp('2026-11-02')).dt.days).groupby('team').day.unique().map(sorted)
enc=lambda p:AL[int(np.clip(round(np.log(p/1.2)/np.log(1.045)),0,61))];o=[]
for (p,t),g in z.groupby(['pid','team']):
    m=dict(zip(g.day,g.p));st=''.join(enc(m[d]) if d in m else '-' for d in TD[int(t)]).rstrip('-');v=sum((i+1)*(AL.index(x)+1) for i,x in enumerate(st) if x!='-')%100;o.append(f'{int(p)}:{int(t)}:{st}:{v}')
print(';'.join(f"{int(t)}:"+''.join(map(str,[v[0]]+[b-a for a,b in zip(v,v[1:])])) for t,v in TD.items())[:200])
print(' '.join(o))
