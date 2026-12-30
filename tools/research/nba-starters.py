import io,contextlib
src=open('fit.py').read().replace("feat.pkl","feat2.pkl").split("if __name__")[0]
exec(src)
F['x_pts']=F.pm*F.rate_pts
# expected points a minute from shot volume with shooting pulled toward his career and the league (luck out)
L=lambda c:F['T_'+c]+F['L_'+c]
a3=L('t3a');m3=L('tpm');a2=L('fga')-a3;m2=L('fgm')-m3;ta=L('fta');tm=L('ftm')
p3=(m3+150*m3.sum()/a3.sum())/(a3+150);p2=(m2+150*m2.sum()/a2.sum())/(a2+150);pf=(tm+60*tm.sum()/ta.sum())/(ta+60)
K=150;w=F.M.clip(upper=900)
def sr(col,tc,lc):
    base=F.groupby('pos')[col].transform('mean');lr=np.where(F.L_fga>100,F['L_'+lc]/np.maximum(1,F.L_fga)*0,0)
    return (F[col]*w+base*K)/(w+K)
v3=sr('q_t3a','','t3a');vf=sr('fga','','fga');vt=sr('fta','','fta')
F['sx']=F.pm*(3*v3*p3+2*(vf-v3).clip(lower=0)*p2+vt*pf);F['use']=F.pm*vf
k=60;F['wadj']=np.where(F.wn>0,(F.wr*F.wn*F.wm.fillna(0)+k*F.nor)/(F.wn*F.wm.fillna(0)+k)/F.nor.clip(lower=.05)-1,0).clip(-.4,.4)
F['wfadj']=np.where(F.wn>0,(F.wf*F.wn*F.wm.fillna(0)+k*F.nof)/(F.wn*F.wm.fillna(0)+k)/F.nof.clip(lower=.05)-1,0).clip(-.4,.4)
F['fshare']=F['use']/(F.lfga+88-F.lfga).clip(lower=40)
F['ed']=F.tnet-F.onet+np.where(F.home==1,2.2,-2.2)-.35*F.lpts+.35*F.opts
F['aed']=F.ed.abs();F['fav']=F.ed.clip(lower=0);F['dog']=(-F.ed).clip(lower=0)
F['vsd']=np.where(F.nvs>0,(F.vs/F.s_pts.clip(lower=.05)-1)*F.nvs/(F.nvs+4),0).clip(-.3,.3)
x=F.x_pts
F['a1']=x*(F.def_pts-1);F['a2']=x*(F.pace-1);F['a3']=x*F.lfga/30;F['a4']=F.s_pts*F.pm;F['a5']=x*(F.opa/F.groupby('s').opa.transform('mean')-1);F['a6']=x*(F.tpf/F.groupby('s').tpf.transform('mean')-1);F['a7']=x*F.home;F['a8']=F.sx;F['a9']=F.use;F['b1']=x*F.wadj;F['b2']=x*F.wfadj;F['b3']=x*F.fav/10;F['b4']=x*F.dog/10;F['b5']=x*F.vsd;F['b6']=x*F.oout/50;F['b7']=F.pm*F.fta;F['b8']=x*(F.rest==1);F['b9']=F.lm*F.l_pts.fillna(F.s_pts)
B0=['x_pts','a1','a2','a3','a4','a5','a6','a7','a5_pts','a9','b7','pm']
def ev(Z,p): return '%.3f/%.3f'%(np.sqrt(((p-Z.pts)**2).mean()),np.abs(p-Z.pts).mean())
if __name__=='__main__':
    for nm,st in(('starters',1),('bench',0)):
        S=F[(F.st==st)&(F.s_pts*F.mS>=(7 if st else 5))];tr=S[S.s.isin((2025,2026))];te=S[S.s==2027];print(nm,len(tr),len(te),'x',ev(te,te.x_pts))
        allB=['a8','b1','b2','b3','b4','b5','b6','b8','b9']
        print(' base',ev(te,lin(tr,te,B0,'pts')[0]))
        for a in allB: print('  +',a,ev(te,lin(tr,te,B0+[a],'pts')[0]),end='')
        print();print(' all',ev(te,lin(tr,te,B0+allB,'pts')[0]))
        G=B0+allB+['m5','m20','mS','mst','out','lpts','lfga','opts','ed','wadj','wfadj','wn','rate_pts','sx','r_pts','fga','fta','q_t3a','opa','tpf','pace','def_pts','mis','rest','miss','n','m3','msd','l_pts','lm','g','c']
        ps=[]
        for sd in range(3): ps.append(lgb.LGBMRegressor(n_estimators=350,learning_rate=.02,num_leaves=12,min_child_samples=150,subsample=.7,subsample_freq=1,colsample_bytree=.4,reg_lambda=20,verbose=-1,random_state=sd).fit(tr[G],tr.pts).predict(te[G]))
        gp=np.mean(ps,0);print(' trees',ev(te,gp),'| mix',ev(te,(gp+lin(tr,te,B0+allB,'pts')[0])/2))
        # minutes known perfectly = ceiling
        print(' ceiling if minutes were known',ev(te,te['min']*te.rate_pts))
