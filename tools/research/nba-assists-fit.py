import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('out.py').read().split("if __name__=='__main__':\n    te,tr")[0])
import warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import PoissonRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
import lightgbm as lgb
from scipy.stats import nbinom
E=pd.read_pickle('o/astf.pkl')
G=pd.read_pickle('feat2.pkl')[['gid','pid','m3','msd','T_fga','top','oout','opts']] 
k='ast';Z=F.merge(E,on=['gid','pid'],how='left').merge(G,on=['gid','pid'],how='left',suffixes=('','_g'))
Z['x']=Z.pm*Z['rate_ast'];Z['x1']=Z.x*(Z.def_ast-1);Z['x2']=Z.x*(Z.pace-1);Z['x3']=Z.x*Z.out/50;Z['x4']=Z.s_ast*Z.pm;Z['x5']=Z.x*(Z.opa/Z.groupby('s').opa.transform('mean')-1);Z['x6']=Z.x*(Z.tpf/Z.groupby('s').tpf.transform('mean')-1);Z['x7']=Z.x*Z.home;Z['fg']=Z.pm*Z.fga;Z['ft']=Z.pm*Z.fta
B=['x','x1','x2','x3','x4','x5','x6','x7','a5_ast','fg','ft','pm']
pri=np.where(Z.app.notna(),.75*Z.app.fillna(0)+.25*Z.pos.map(Z.groupby('pos').ap.mean()),Z.pos.map(Z.groupby('pos').ap.mean()));K=250
Z['apr']=(Z.ap*Z.apn.clip(upper=900)+pri*K)/(Z.apn.clip(upper=900)+K)
Z['y1']=Z.apr*np.clip(Z.tfgm*Z.pm/48-Z.fgr*Z.pm,.3,None)
Z['y2']=Z.y1*Z.dout;Z['y3']=Z.y1*Z.dla/5;Z['y3b']=Z.pm*Z.dla/100;Z['y4']=Z.y1*(Z.oaf-1);Z['y5']=Z.y1*(Z.off/Z.groupby('s').off.transform('mean')-1);Z['y6']=Z.y1*(Z.darena-1);Z['y7']=Z.y1*Z.conc;Z['y8']=Z.a10;Z['y9']=Z.x*Z.sw;Z['y10']=Z.x*Z.mis/10
N=['y1','y2','y3','y3b','y4','y5','y6','y8','y9','y10']
R=['m5','m20','mS','st','st_rate','out','pm','x','y1','rate_ast','apr','s_ast','a5_ast','a10','def_ast','pace','opa','tpf','fga','fta','mis','home','tfgm','taf','dout','tout','dla','la','oaf','off','darena','arena','fgr','tov','conc','as_sd','n','g','c','M','lpts','opts','rest','msd']
if 'lpts' not in Z: R.remove('lpts')
R=[r for r in R if r in Z]
def pois(tr,te):
    f=lambda z:np.c_[np.log(z.x.clip(.05)),np.log(z.y1.clip(.05)),np.log(z.a5_ast+.5),np.log(z.a10+.5),np.log(z.pm),z.dout,z.dla/5,z.oaf-1,np.log(z.off),z.def_ast-1,np.log(z.pace),z.darena-1,z.home,z.mis/10,np.log(z.tpf),z.sw,z.sb,z.out/50,z.st]
    m=make_pipeline(StandardScaler(),PoissonRegressor(alpha=1e-3,max_iter=500)).fit(f(tr),tr.ast);return m.predict(f(te)),m
def gb(tr,te,obj='poisson'):
    p=np.zeros(len(te))
    for sd in range(3): p+=lgb.LGBMRegressor(objective=obj,n_estimators=450,learning_rate=.02,num_leaves=16,min_child_samples=300,subsample=.7,subsample_freq=1,colsample_bytree=.4,reg_lambda=20,verbose=-1,seed=sd).fit(tr[R],tr.ast).predict(te[R])/3
    return p
def ll(y,p,c=.06):
    s=0;r=1/c
    for q in(.7,.85,1,1.15,1.35):
        l=np.floor(q*p0);pr=np.clip(1-nbinom.cdf(l,r,r/(r+p)),.01,.99);s-=np.where(y>l,np.log(pr),np.log(1-pr)).mean()
    return s/5
def run(tr,te,nm):
    global p0
    P={};P['now']=np.clip(lin(tr,te,B,k)[0],.3,None);P['linear+']=np.clip(lin(tr,te,B+N,k)[0],.3,None);P['poisson+'],m=pois(tr,te);P['trees']=gb(tr,te);P['mix all+']=(P['linear+']+P['poisson+']+P['trees'])/3
    sel=(P['now']>=1.3)
    for g,sub in(('all',sel),('starters <4.5',sel&(te.st==1).values&(P['now']<4.5)),('4.5+',P['now']>=4.5),('bench',sel&(te.st==0).values)):
        y=te.ast.values[sub];p0=P['now'][sub];print(nm,g,sub.sum(),' | '.join('%s %.4f %.4f %.4f bias %.2f'%(a,np.abs(p[sub]-y).mean(),np.sqrt(((p[sub]-y)**2).mean()),ll(y,p[sub]),(p[sub]-y).mean()) for a,p in P.items()))
    return P
if __name__=='__main__':
    print(Z[R+B+N].isna().sum()[lambda x:x>0]);Z=Z.fillna({c:0 for c in R+N})
    a,b,c=[Z[Z.s==s] for s in(2025,2026,2027)];print('miss, rmse, logloss')
    run(a,b,'fit25->26');run(b,a,'fit26->25');run(pd.concat([a,b]),c,'->27')
