import csv,json,math,collections,itertools,numpy as np
D=collections.defaultdict;J=json.load(open('/tmp/nv/xtd.json'));G,TM,DF=J['G'],J['TM'],J['DF']
P={};E={}
for r in csv.DictReader(open('/tmp/nv/players.csv')):
    if r['pfr_id'] not in('','NA'): P[r['pfr_id']]=r['gsis_id']
    E[r['gsis_id']]=(r['espn_id'],r['display_name'])
fix={'LA':'LA','LAR':'LA','OAK':'LV'}
H=D(lambda:D(dict))   # H[pid][y][w]=(x,td,share,snap%)
rows=[]
for y in(2023,2024,2025,2026):
    for r in csv.DictReader(open(f'/tmp/nv/snap_{y}.csv')):
        if r['game_type']!='REG' or r['position'] not in('QB','RB','FB','WR','TE','HB') or float(r['offense_snaps'] or 0)<1: continue
        pid=P.get(r['pfr_player_id'])
        if not pid: continue
        w=int(r['week']);t=fix.get(r['team'],r['team']);o=fix.get(r['opponent'],r['opponent']);g=G.get(f'{y}|{w}|{pid}');x,td=(g[0],g[1]) if g else (0,0)
        tm=TM.get(f'{y}|{w}|{t}',0) or 2.4
        H[pid][y][w]=(x,td,x/tm,float(r['offense_pct']));rows.append((y,w,pid,t,o,{'FB':'RB','HB':'RB'}.get(r['position'],r['position']),td,float(r['offense_pct'])))
LGx=np.mean(list(TM.values()));PM={}
for p in('QB','RB','WR','TE'): PM[p]=np.mean([H[r[2]][r[0]][r[1]][2] for r in rows if r[5]==p])
print('team xTD',LGx,'share by pos',PM,len(rows))
def feat(y,w,pid,t,o,pos,d=.88,k=2,kt=5,kd=6,ks=5):
    h=[H[pid][y][q] for q in sorted(H[pid][y]) if q<w];l=list(H[pid].get(y-1,{}).values())
    if not h and not l: return None
    n=len(h);ws=[d**(n-1-i) for i in range(n)];sw=sum(ws);ls=(sum(a[2] for a in l)+4*PM[pos]*.6)/(len(l)+4) if l else PM[pos]*.6
    sh=(sum(a*b[2] for a,b in zip(ws,h))+k*ls)/(sw+k)
    v=[TM[f'{y}|{q}|{t}'] for q in range(1,w) if f'{y}|{q}|{t}' in TM];tx=(sum(v)+kt*LGx)/(len(v)+kt)
    a=[DF[f'{y}|{q}|{o}'] for q in range(1,w) if f'{y}|{q}|{o}' in DF];df=(sum(z[0] for z in a)*.6+sum(z[1] for z in a)*.4+kd*LGx)/(len(a)+kd)/LGx
    X=sum(b[0] for b in h)+.5*sum(b[0] for b in l);Tt=sum(b[1] for b in h)+.5*sum(b[1] for b in l);fin=(Tt+ks)/(X+ks)
    sn=(sum(a*b[3] for a,b in zip(ws,h))+k*.4)/(sw+k)
    return dict(sh=sh,tx=tx,df=df,fin=fin,sn=sn)
def data(ys,**kw):
    out=[]
    for y,w,pid,t,o,pos,td,sp in rows:
        if y in ys and w>=3:
            f=feat(y,w,pid,t,o,pos,**kw)
            if f and f['sh']*f['tx']>=.03: out.append((f,td,pos,(y,w,pid)))
    return out
def X(R): return np.array([[1,math.log(f['sh']*f['tx']),math.log(f['tx']/LGx),math.log(f['df']),math.log(f['fin']),math.log(f['sn']+.05),pos=='QB',pos=='WR',pos=='TE'] for f,_,pos,_ in R],float)
def fit(R,lam=3):
    A=X(R);y=np.array([r[1] for r in R],float);b=np.zeros(A.shape[1]);b[1]=1;b0=b.copy()
    for _ in range(40): m=np.exp(A@b);b=b+np.linalg.solve((A*m[:,None]).T@A+lam*np.eye(len(b)),A.T@(y-m)-lam*(b-b0))
    return b
def ll(p,R): y=np.array([r[1]>0 for r in R]);p=np.clip(p,.005,.97);return -np.mean(np.where(y,np.log(p),np.log(1-p)))
if __name__=='__main__':
    best=[]
    for d,k,ks in itertools.product((.8,.88,.95),(1,2,4),(3,8)):
        R=data((2024,2025),d=d,k=k,ks=ks);b=fit(R);best.append((ll(1-np.exp(-np.exp(X(R)@b)),R),d,k,ks))
    best.sort();print(best[:3],best[-1]);_,d,k,ks=best[0]
    R=data((2024,2025),d=d,k=k,ks=ks);b=fit(R);Q=data((2026,),d=d,k=k,ks=ks);p=1-np.exp(-np.exp(X(Q)@b));print('coef',np.round(b,3))
    base=[]
    for f,td,pos,(y,w,pid) in Q:
        h=[H[pid][y][q][1] for q in H[pid][y] if q<w];base.append(1-math.exp(-((sum(h)+4*.22)/(len(h)+4))))
    print('2026',len(Q),'ll own TD rate %.4f new %.4f'%(ll(np.array(base),Q),ll(p,Q)))
    y=np.array([r[1]>0 for r in Q])
    for a,c in((0,.1),(.1,.2),(.2,.3),(.3,.4),(.4,.5),(.5,.6),(.6,1)):
        m=(p>=a)&(p<c)
        if m.sum(): print(a,m.sum(),'said %.3f hit %.3f'%(p[m].mean(),y[m].mean()))
    json.dump(dict(b=list(b),d=d,k=k,ks=ks),open('atd.json','w'))
