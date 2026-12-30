import pandas as pd,numpy as np,lightgbm as lgb,sys
F=pd.read_pickle('feat.pkl');F=F[F.n>=3].copy()
LG={k:F[k].sum()/F['min'].sum() for k in('pts','reb','ast','tpm')}
for k in LG:
    K={'pts':250,'reb':250,'ast':250,'tpm':500}[k];pl=F.groupby('pos').apply(lambda z:z[k].sum()/z['min'].sum());base=F.pos.map(pl)
    pri=np.where(F['l_'+k].notna(),.75*F['l_'+k].fillna(0)+.25*base,base);w=F.M.clip(upper=900)
    F['rate_'+k]=(F['r_'+k]*w+pri*K)/(w+K);dl=F.groupby(['s','pos']).apply(lambda z:z['d_'+k].mean());F['def_'+k]=[(d*n+l*1500)/(n+1500)/l for d,n,l in zip(F['d_'+k],F['dn_'+k],[dl[(a,b)] for a,b in zip(F.s,F.pos)])]
F['mst']=F.mst.fillna(F.m20);F['lm']=F.lm.fillna(F.m20)
F['pace']=(F.tpo+F.opo)/2/F.groupby('s').tpo.transform('mean');F['mis']=abs(F.tnet-F.onet);F['g']=(F.pos=='G')*1;F['c']=(F.pos=='C')*1
# minutes: ridge on simple, known-before-tip inputs
MX=['m5','m20','mS','mL','mst','st','st_rate','out','rest','miss','mis','lm','home']
def lin(tr,te,cols,y,w=None,lam=5.):
    A=tr[cols].values.astype(float);mu=A.mean(0);sd=A.std(0)+1e-9;Z=np.c_[np.ones(len(A)),(A-mu)/sd];b=np.linalg.solve(Z.T@Z+lam*np.diag([0]+[1]*len(cols)),Z.T@tr[y].values)
    return np.c_[np.ones(len(te)),(te[cols].values-mu)/sd]@b,b,mu,sd
F['sw']=F.st*(1-F.st_rate);F['sb']=(1-F.st)*F.st_rate;F['o_st']=F.out*F.st;F['m2']=F.m20**2/30;F['msw']=F.sw*(F.mst-F.m20);MX+=['sw','sb','o_st','m2','msw']
tr=F[F.s.isin((2025,2026))];te=F[F.s==2027]
F['pm']=np.nan;F.loc[te.index,'pm']=lin(tr,te,MX,'min')[0]
for a,b in((2025,2026),(2026,2025)): F.loc[F.s==a,'pm']=lin(F[F.s==b],F[F.s==a],MX,'min')[0]
F['pm']=F.pm.clip(3,40);tr=F[F.s.isin((2025,2026))];te=F[F.s==2027]
ma=lambda a,b:np.abs(a-b).mean()
q=te.m20>=15
print('minutes miss: last5 %.2f season %.2f new %.2f (15+ min players)'%(ma(te.m5[q],te['min'][q]),ma(te.mS[q],te['min'][q]),ma(te.pm[q],te['min'][q])),'starters proj %.1f real %.1f'%(te.pm[q&(te.st==1)].mean(),te['min'][q&(te.st==1)].mean()))
if __name__=='__main__':
    for k in('pts','reb','ast','tpm'):
        for Z in(F,): Z['x_'+k]=Z.pm*Z['rate_'+k]
        tr=F[F.s.isin((2025,2026))].copy();te=F[F.s==2027].copy()
        for Z in(tr,te):
            Z['x1']=Z['x_'+k]*(Z['def_'+k]-1);Z['x2']=Z['x_'+k]*(Z.pace-1);Z['x3']=Z['x_'+k]*Z.out/50;Z['x4']=Z['s_'+k]*Z.pm;Z['x5']=Z['x_'+k]*(Z.opa/Z.opa.mean()-1);Z['x6']=Z['x_'+k]*(Z.tpf/Z.tpf.mean()-1);Z['x7']=Z['x_'+k]*Z.home;Z['fg']=Z.pm*Z.fga;Z['ft']=Z.pm*Z.fta
        X=['x_'+k,'x1','x2','x3','x4','x5','x6','x7','a5_'+k,'fg','ft','pm'];p,b,mu,sd=lin(tr,te,X,k)
        G=['m5','m20','mS','mL','mst','st','st_rate','out','rest','miss','mis','lm','home','pm','x_'+k,'rate_'+k,'r_'+k,'s_'+k,'l_'+k,'a5_'+k,'def_'+k,'pace','opa','tpf','fga','fta','tnet','onet','n','g','c','M']
        m=lgb.LGBMRegressor(n_estimators=500,learning_rate=.02,num_leaves=24,min_child_samples=200,subsample=.8,subsample_freq=1,colsample_bytree=.6,reg_lambda=10,verbose=-1).fit(tr[G],tr[k]);gp=m.predict(te[G])
        sel={'pts':6,'reb':2.5,'ast':1.5,'tpm':.8}[k];s=te['s_'+k]*te.mS>=sel;y=te[k][s];f=lambda z:'%.3f/%.3f'%(np.sqrt(((z[s]-y)**2).mean()),np.abs(z[s]-y).mean())
        print(k,s.sum(),'rmse/miss: season avg',f(te['s_'+k]*te.mS),'| last5',f(te['a5_'+k]),'| rate x min',f(te['x_'+k]),'| linear',f(pd.Series(p,te.index)),'| trees',f(pd.Series(gp,te.index)),'| mean %.2f real %.2f'%(p[s].mean(),y.mean()))
