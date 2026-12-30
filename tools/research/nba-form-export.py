# Saves the tested NBA formulas (weights) and where every player and team stood at the end of last season, for the site's daily table
# (netlify/functions/_nbaform.mjs). Yearly: October, after moving the seasons on. Needs the other nba-*.py scripts' files in this folder.
import io,contextlib,json,sys,warnings;warnings.filterwarnings('ignore')
import pandas as pd,numpy as np
Y=2026  # last finished season
cut=lambda f,s:open(f).read().rsplit(s,1)[0]
class quiet_:
    def __enter__(s): s.o=sys.stdout;sys.stdout=io.StringIO()
    def __exit__(s,*a): sys.stdout=s.o
quiet=quiet_()
r=lambda v,n=6:[round(float(x),n) for x in np.ravel(v)]
def plain(b,mu,sd): w=b[1:]/sd;return [float(b[0]-(w*mu).sum())]+[float(x) for x in w]
OUT={}
G1={}
with quiet: exec(cut('out.py',"if __name__=='__main__':\n    te,tr"),G1)
F=G1['F'];T=F[F.s.isin((2025,2026))]
OUT['LG']={k:float(v) for k,v in G1['LG'].items()}
OUT['posRate']={k:{p:float(z[k].sum()/z['min'].sum()) for p,z in F.groupby('pos')} for k in('pts','reb','ast','tpm')}
tr=F[F.s.isin((2025,2026))];_,b,mu,sd=G1['lin'](tr,tr,G1['MX'],'min');OUT['MIN']=dict(x=G1['MX'],w=plain(b,mu,sd))
for k in('pts','reb'):
    te,tr2,b,mu,sd,X=G1['full'](k);OUT[k]=dict(x=[c.replace('_'+k,'') for c in X],w=plain(b,mu,sd))
def poisw(m,n):
    s,p=m[0],m[1];w=p.coef_/s.scale_;return [float(p.intercept_-(w*s.mean_).sum())]+[float(x) for x in w]
GA={}
with quiet: exec(cut('astfit.py',"\nif __name__=='__main__':")+"\nZ=Z.fillna({c:0 for c in R+N})",GA)
Z=GA['Z'];ab=Z[Z.s.isin((2025,2026))];_,b,mu,sd=GA['lin'](ab,ab,GA['B']+GA['N'],'ast');_,m=GA['pois'](ab,ab)
OUT['ast']=dict(x=GA['B']+GA['N'],w=plain(b,mu,sd),q=poisw(m,0),apPos={p:float(v) for p,v in Z.groupby('pos').ap.mean().items()},offm=float(Z[Z.s==2027].off.mean()))
GT={}
with quiet: exec(cut('t3fit.py','def run(tr,te,nm)').replace("return m.predict(f(te))","return m.predict(f(te)),m"),GT)
Z3=GT['Z'];ab=Z3[Z3.s.isin((2025,2026))];_,b,mu,sd=GT['lin'](ab,ab,GT['B']+GT['N'],'tpm');_,m=GT['pois'](ab,ab)
OUT['tpm']=dict(x=GT['B']+GT['N'],w=plain(b,mu,sd),q=poisw(m,0),arPos={p:float(v) for p,v in Z3.groupby('pos').arS.mean().items()})
OUT['combo']=dict(PRA=[.349,.974,1.01,1.008],PR=[.255,.982,1.008],PA=[.262,.982,1.007],RA=[.152,.99,.975])
# game formula
GG={}
with quiet: exec(cut('game.py',"if __name__=='__main__':"),GG)
R=GG['run'](.045,.1,.6,.4);R=R[R.n>=5];ab=R[R.s.isin((2025,2026))]
def fw(X,y,lam=60.):
    A=ab[X].values.astype(float);mu=A.mean(0);sd=A.std(0)+1e-9;q=np.c_[np.ones(len(A)),(A-mu)/sd];b=np.linalg.solve(q.T@q+lam*np.diag([0]+[1]*len(X)),q.T@ab[y].values);return plain(b,mu,sd)
OUT['margin']=dict(x=GG['FM']+['rv'],w=fw(GG['FM']+['rv'],'y'));OUT['total']=dict(x=GG['FT'],w=fw(GG['FT'],'tot'))
# --- where things stood at the end of last season
g0=GG['G'];g0=g0[g0.s<=Y];src=open('game.py').read();src=src.split("if __name__=='__main__':")[0].replace("if os.path.exists('o/gs2.pkl'): ST=pickle.load(open('o/gs2.pkl','rb'))\nelse: ST=static();pickle.dump(ST,open('o/gs2.pkl','wb'))","G=G[G.s<=%d]\nST=static()"%Y).replace("    return S\n","    globals()['PVX']=PV;return S\n").replace("    return pd.DataFrame(rows","    globals()['STX']=(O,Df,Pc,lg);return pd.DataFrame(rows")
GP={}
with quiet: exec(src,GP);GP['run'](.045,.1,.6,.4)
O,Df,Pc,lg=GP['STX'];OUT['gp']=dict(lg=r(lg),t={str(int(t)):r([O[t],Df[t],Pc[t]],4) for t in set(O)|set(Pc)})
A1={}
with quiet: exec(open('astfeat.py').read().replace('(2024,2025,2026,2027)','(2024,2025,2026)').replace('(2025,2026,2027)','(2025,2026)').split("X=pd.DataFrame(rows);")[0],A1)
B1={}
with quiet: exec(open('t3feat.py').read().replace('(2024,2025,2026,2027)','(2024,2025,2026)').replace('(2025,2026,2027)','(2025,2026)').split("X=pd.DataFrame(rows);")[0],B1)
OUT['L']=dict(ast=r(A1['L'],2),lp3=r(B1['LP3'],2),lpos={p:r(v,2) for p,v in B1['L'].items()},arA={str(int(t)):r(v,2) for t,v in A1['AR'].items()},ar3={str(int(t)):r(v,2) for t,v in B1['AR'].items()})
# last season's totals: m g pts reb ast tpm | chances, assists | threes tried
C=pd.read_csv(f'pb_{Y}.csv',usecols=['season_type','athlete_id','minutes','points','rebounds','assists','three_point_field_goals_made','three_point_field_goals_attempted']);C=C[(C.season_type==2)&(pd.to_numeric(C.minutes,errors='coerce')>0)]
last={a:[z.minutes.sum(),len(z),z.points.sum(),z.rebounds.sum(),z.assists.sum(),z.three_point_field_goals_made.sum(),z.three_point_field_goals_attempted.sum()] for a,z in C.groupby('athlete_id')}
P={}
for a in set(last)|set(GP['PVX'])|set(B1['CR']):
    if a not in last and GP['PVX'].get(a,(0,0,0,0))[0]<200: continue
    pv=[x for x in A1['P'].get(a,[]) if x['s']==Y];pc=sum(x['ch'] for x in pv);pa=A1['PA'].get(a);tot=sum(pa.values()) if pa else 0
    P[str(int(a))]=[r(last.get(a,[]),0),r([pc],1)+r([sum(x['a'] for x in pv)],0),r(B1['CR'].get(a,[0]*4),2),r(B1['SP'].get(a,[0,0]),0),r(GP['PVX'].get(a,(0,0,0,0)),2),[[str(int(k)),round(v,2)] for k,v in pa.most_common(40) if v>=.05] if tot else []]
OUT['p']=P;OUT['season']=Y
json.dump(OUT,open('prior.json','w'),separators=(',',':'));print(len(json.dumps(OUT)),len(P));print({k:OUT[k] for k in('MIN','pts','margin','total','gp')} and {k:(OUT[k]['x'],[round(x,4) for x in OUT[k]['w']]) for k in('MIN','pts','margin','total')})
# answers to check the site's version against
c=F[F.s==2027];chk=c[['gid','pid','team','date','st']].copy();chk['pm']=c.pm
for k in('pts','reb'): chk[k]=G1['full'](k)[0]['p']
z=Z[Z.s==2027];ab=Z[Z.s.isin((2025,2026))];q=(np.clip(GA['lin'](ab,z,GA['B']+GA['N'],'ast')[0],.3,None)+GA['pois'](ab,z)[0])/2;chk=chk.merge(z[['gid','pid']].assign(ast=q),on=['gid','pid'])
z=Z3[Z3.s==2027];ab=Z3[Z3.s.isin((2025,2026))];q=(np.clip(GT['lin'](ab,z,GT['B']+GT['N'],'tpm')[0],.05,None)+GT['pois'](ab,z)[0])/2;chk=chk.merge(z[['gid','pid']].assign(tpm=q),on=['gid','pid'])
chk['date']=chk.date.dt.strftime('%Y-%m-%d');chk.to_json('check.json',orient='records',double_precision=4)
c=R[R.s==2027];pd.DataFrame(dict(gid=c.gid,m=GG['fit'](R[R.s.isin((2025,2026))],c,GG['FM']+['rv'],'y',60.)[0],t=GG['fit'](R[R.s.isin((2025,2026))],c,GG['FT'],'tot',60.)[0])).to_json('checkg.json',orient='records',double_precision=4)
print(len(chk),len(c))
