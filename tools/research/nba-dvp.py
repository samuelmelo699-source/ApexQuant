import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('fit2.py').read().split("if __name__=='__main__'")[0])
# how much of an opponent's DvP so far shows up in tonight's points per minute (starters)
S=F[(F.st==1)&(F.s_pts*F.mS>=7)].copy();S['raw']=S.d_pts/S.groupby(['s','pos']).d_pts.transform('mean');S['act']=S.pts/S.x_pts
for s,Z in(('two seasons',S[S.s.isin((2025,2026))]),('this season',S[S.s==2027])):
    q=pd.qcut(Z.raw,5,labels=False);print(s,[('%.2f'%Z.raw[q==i].mean(),'%.3f'%(Z.pts[q==i].sum()/Z.x_pts[q==i].sum())) for i in range(5)])
tr=S[S.s.isin((2025,2026))];te=S[S.s==2027]
for k in(0,500,1500,4000,1e9):
    for Z in(tr,te):pass
    f=lambda Z:1+(Z.raw-1)*Z.dn_pts/(Z.dn_pts+k);a=tr.assign(a1=tr.x_pts*(f(tr)-1));b=te.assign(a1=te.x_pts*(f(te)-1));print('shrink',k,ev(b,lin(a,b,B0,'pts')[0]))
