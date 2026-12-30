import io,contextlib,sys
with contextlib.redirect_stdout(io.StringIO()): exec(open('out.py').read().rsplit("if __name__=='__main__':",1)[0])
import warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import PoissonRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
import lightgbm as lgb
from scipy.stats import nbinom
Z=F.merge(pd.read_pickle('o/t3f.pkl'),on=['gid','pid'],how='left',suffixes=('','_t'));k='tpm'
Z['x']=Z.pm*Z.rate_tpm;Z['x1']=Z.x*(Z.def_tpm-1);Z['x2']=Z.x*(Z.pace-1);Z['x3']=Z.x*Z.out/50;Z['x4']=Z.s_tpm*Z.pm;Z['x5']=Z.x*(Z.opa/Z.groupby('s').opa.transform('mean')-1);Z['x6']=Z.x*(Z.tpf/Z.groupby('s').tpf.transform('mean')-1);Z['x7']=Z.x*Z.home;Z['fg']=Z.pm*Z.fga;Z['ft']=Z.pm*Z.fta
B=['x','x1','x2','x3','x4','x5','x6','x7','a5_tpm','fg','ft','pm']
base=Z.pos.map(Z.groupby('pos').arS.mean());pri=np.where(Z.arL.notna(),.8*Z.arL.fillna(0)+.2*base,base);w=Z.M.clip(upper=900);K=130
Z['arr']=(Z.ar*w+pri*K)/(w+K);Z['ae']=Z.arr*Z.pm;Z['pct']=(Z.cp*(Z.cn+220)+.02*0)/(Z.cn+220)+.10*(Z.ftp-.77)*220/(Z.cn+220)
Z['y1']=Z.ae*Z.pct;o3=Z.o3/Z.groupby('s').o3.transform('mean')-1
Z['o3r']=o3;Z['y2']=Z.y1*o3;Z['y3']=Z.y1*(Z.opp-1);Z['y4']=Z.y1*Z.dl3/10;Z['y5']=Z.y1*Z.dla3/5;Z['y6']=Z.pm*Z.dl3/100;Z['y7']=Z.a3m*Z.pct;Z['y8']=Z.ar5*Z.pm*Z.pct;Z['y9']=Z.y1*Z.asd;Z['y10']=Z.y1*Z.sw;Z['y11']=Z.y1*(Z.tt3/36.6-1);Z['y12']=Z.y1*Z.mis/10;Z['y13']=Z.y1*Z.dlf/20
N=['y1','y2','y3','y4','y5','y6','y7','y8','y9','y10','y11','y12','y13','ae']
R=['m5','m20','mS','st','st_rate','out','pm','x','y1','ae','arr','ar5','arS','pct','cp','p20','ftp','sh3','asd','l3','dl3','dla3','dlf','o3','opct','opp','tt3','arn','a3m','m3m','a5_tpm','pace','opa','tpf','fga','fta','mis','home','n','g','c','M']
Z=Z.fillna({c:0 for c in B+N+R})
def pois(tr,te):
    f=lambda z:np.c_[np.log(z.y1.clip(.03)),np.log(z.x.clip(.03)),np.log(z.y7+.2),np.log(z.y8.clip(.02)+.1),np.log(z.pm),np.log(z.pct),z.o3r,z.opp-1,z.dl3/10,z.dla3/5,z.dlf/20,z.asd,np.log(z.pace),z.home,z.mis/10,z.sw,z.sb,z.st,z.arn-1,z.tt3/36.6-1,np.log(z.opa)]
    m=make_pipeline(StandardScaler(),PoissonRegressor(alpha=1e-3,max_iter=500)).fit(f(tr),tr.tpm);return m.predict(f(te))
def ll(y,p,p0,c=.08):
    s=0;r=1/c
    for q in(.7,.85,1,1.15,1.35):
        l=np.floor(q*p0);pr=np.clip(1-nbinom.cdf(l,r,r/(r+p)),.01,.99);s-=np.where(y>l,np.log(pr),np.log(1-pr)).mean()
    return s/5
def run(tr,te,nm):
    P={'first':np.clip(lin(tr,te,B,k)[0],.05,None)};l=np.clip(lin(tr,te,B+N,k)[0],.05,None);q=pois(tr,te);P['linear+']=l;P['poisson+']=q;P['two']=(l+q)/2
    g=np.zeros(len(te))
    for sd in range(3): g+=lgb.LGBMRegressor(objective='poisson',n_estimators=400,learning_rate=.02,num_leaves=12,min_child_samples=400,subsample=.7,subsample_freq=1,colsample_bytree=.4,reg_lambda=30,verbose=-1,seed=sd).fit(tr[R],tr.tpm).predict(te[R])/3
    P['trees']=g;P['all']=(l+q+g)/3;s=P['first']>=.7
    for gn,sub in(('all',s),('2+',P['first']>=2)):
        y=te.tpm.values[sub];p0=P['first'][sub];print(nm,gn,sub.sum(),' | '.join('%s %.4f %.4f %.4f b%.2f'%(a,abs(p[sub]-y).mean(),np.sqrt(((p[sub]-y)**2).mean()),ll(y,p[sub],p0),(p[sub]-y).mean()) for a,p in P.items()))
    return P
a,b,c=[Z[Z.s==s] for s in(2025,2026,2027)]
run(a,b,'25->26');run(b,a,'26->25');P=run(pd.concat([a,b]),c,'->27')
if len(sys.argv)>1:
    te=c.assign(p=P[sys.argv[1]])
    AL='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';z=te[(te.date>='2026-11-02')&(te.p>=.7)].copy();z['day']=(z.date-pd.Timestamp('2026-11-02')).dt.days;t2=te[te.date>='2026-11-02'];TD=t2.assign(day=(t2.date-pd.Timestamp('2026-11-02')).dt.days).groupby('team').day.unique().map(sorted)
    enc=lambda p:AL[int(np.clip(round(np.log(p/.4)/np.log(1.045)),0,61))];o=[]
    for (p,t),g in z.groupby(['pid','team']):
        m=dict(zip(g.day,g.p));st=''.join(enc(m[d]) if d in m else '-' for d in TD[int(t)]).rstrip('-');v=sum((i+1)*(AL.index(x)+1) for i,x in enumerate(st) if x!='-')%100;o.append(f'{int(p)}:{int(t)}:{st}:{v}')
    print(' '.join(o))
