import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('fit2.py').read().split("def ev(Z,p)")[0])
R=pd.read_pickle('rot.pkl');A=pd.read_pickle('feat2.pkl')
D=pd.concat([pd.read_csv(f'pb_{y}.csv',usecols=['game_id','season','season_type','game_date','athlete_id','team_id','starter','minutes','fouls']) for y in(2025,2026,2027)]);D=D[(D.season_type==2)&(D.minutes>0)]
D=D.merge(R,left_on=['game_id','athlete_id'],right_on=['gid','pid']);D['date']=pd.to_datetime(D.game_date);D['st']=D.starter.astype(str).str.lower().eq('true')*1
D=D.sort_values(['date','game_id'])
# coach's usual minutes for his starters in close games (team, season to date) come in through t_* below
P=collections.defaultdict(list) if 'collections' in globals() else __import__('collections').defaultdict(list);TT=__import__('collections').defaultdict(list);rows=[]
dw=lambda n,d:d**np.arange(n-1,-1,-1)
def avg(v,w,k,p): return (np.dot(v,w)+k*p)/(w.sum()+k)
for (dt,g),z in D.groupby(['date','game_id'],sort=True):
    for r in z.itertuples():
        h=P[(r.athlete_id,r.season)];f=dict(gid=g,pid=r.athlete_id)
        same=[x for x in h if x['st']==r.st][-25:];use=same if len(same)>=2 else h[-25:]
        if use:
            w=dw(len(use),.9)*np.array([.25 if x['exit'] else 1 for x in use])
            for q in('q1','q2','q3'): f['c_'+q]=np.dot([x[q] for x in use],w)/w.sum()
            cl=np.array([abs(x['mg4'])<=10 for x in use]);q4=np.array([x['q4'] for x in use]);wc=w*np.where(cl,1,0)
            base4=np.dot(q4,w)/w.sum();f['c_q4c']=(np.dot(q4,wc)+1.5*base4)/(wc.sum()+1.5);bl=w*np.where(np.array([abs(x['mg4'])>=18 for x in use]),1,0);f['c_q4b']=(np.dot(q4,bl)+1.5*base4*.6)/(bl.sum()+1.5)
            f['c_reg']=sum(f['c_'+q] for q in('q1','q2','q3'))+f['c_q4c'];f['c_fs']=np.nanmean([x['fsub'] for x in use[-10:]]) if any(x['fsub']==x['fsub'] for x in use[-10:]) else np.nan
            cln=np.array([x['q1']+x['q2']+x['q3']+(x['q4'] if abs(x['mg4'])<=14 else max(x['q4'],f['c_q4c'])) for x in use]);f['c_m']=np.dot(cln,w)/w.sum();f['c_m3']=np.mean([c for c,x in zip(cln,use) if not x['exit']][-3:] or [f['c_m']]);w5=dw(len(use),.8)*np.array([.25 if x['exit'] else 1 for x in use]);f['c_m5']=np.dot(cln,w5)/w5.sum()
            f['c_f']=np.dot([x['f'] for x in use],w)/w.sum()/max(5,f['c_m'])*36;f['c_f3']=np.mean([x['f1h']>=3 for x in use]);f['c_n']=len(use);f['c_sd']=np.std(cln)
        t=TT[(r.team_id,r.season)][-12:];f['t_st']=np.mean([x for x in t]) if t else np.nan
        rows.append(f)
    for tid,zz in z.groupby('team_id'):
        s=zz[zz.st==1];TT[(tid,zz.season.iloc[0])].append((s.q1+s.q2+s.q3).mean())
    for r in z.itertuples():
        h=P[(r.athlete_id,r.season)];m=[x['box'] for x in h[-8:]];ex=len(m)>=3 and r.box<.6*np.mean(m) and r.q4<.5 and abs(r.mg4)<25
        h.append(dict(q1=r.q1,q2=r.q2,q3=r.q3,q4=r.q4,mg4=r.mg4,fsub=r.fsub,f1h=r.f1h,f=r.fouls,st=r.st,box=r.box,exit=ex))
C=pd.DataFrame(rows);F=F.merge(C,on=['gid','pid'],how='inner');F=F[F.c_m.notna()&F.t_st.notna()].copy();F['c_fs']=F.c_fs.fillna(F.c_q1)
F['blow']=1/(1+np.exp(-(F.aed-14)/5));F['z1']=F.blow*(F.c_q4c-F.c_q4b);F['z2']=F.out*F.st;F['z3']=F.sw*(F.mst-F.m20);F['z4']=F.c_f*F.c_m/36;F['z5']=F.st*F.c_m;F['z6']=F.fav*F.st;F['z7']=F.dog*F.st;F['z8']=F.lpts*F.c_m/30;F['z9']=F.out*(1-F.st);F['y1']=F.c_m*(F.rest==1);F['y2']=F.miss.clip(upper=6)
NEW=['c_q1','c_q2','c_q3','c_q4c','c_q4b','c_m','c_m3','c_m5','c_fs','c_f','c_f3','c_sd','t_st','z1','z4','z6','z7','z8','z9','y1','y2']
def go(F,cols,st=None,trees=False):
    S=F if st is None else F[F.st==st];tr=S[S.s.isin((2025,2026))&(S.m20>=(20 if st==1 else 12))];te=S[(S.s==2027)&(S.m20>=(20 if st==1 else 12))]
    if trees:
        ps=[lgb.LGBMRegressor(n_estimators=400,learning_rate=.02,num_leaves=16,min_child_samples=120,subsample=.7,subsample_freq=1,colsample_bytree=.4,reg_lambda=20,verbose=-1,random_state=i,objective='l2').fit(tr[cols],tr['min']).predict(te[cols]) for i in range(3)];p=np.mean(ps,0)
    else: p=lin(tr,te,cols,'min')[0]
    return te,p
if __name__=='__main__':
    for nm,st in(('starters',1),('bench',0)):
        for lab,cols in(('box only',MX),('+rotations',MX+NEW),('rotations only',NEW+['st_rate','out','rest','home','lm'])):
            te,p=go(F,cols,st);print(nm,lab,len(te),'miss %.3f rmse %.3f'%(np.abs(p-te['min']).mean(),np.sqrt(((p-te['min'])**2).mean())),'proj %.1f real %.1f'%(p.mean(),te['min'].mean()))
        te,p=go(F,MX+NEW+['aed','ed','lfga','n','c_n'],st,True);print(nm,'trees all miss %.3f'%np.abs(p-te['min']).mean())
        te,p=go(F,MX+['aed','ed','lfga','n'],st,True);print(nm,'trees box miss %.3f'%np.abs(p-te['min']).mean())
        print(nm,'last5 %.3f'%np.abs(te.m5-te['min']).mean(),'| in games that were close after 3: ',end='');z=te.merge(R[['gid','pid','mg4','f1h']],on=['gid','pid']);q=(z.mg4.abs()<=12).values;print('%.3f, blowouts %.3f, 3+ first-half fouls %.3f'%(np.abs(p-te['min'].values)[q].mean(),np.abs(p-te['min'].values)[~q].mean(),np.abs(p-te['min'].values)[(z.f1h>=3).values].mean()))
    # what a perfect crystal ball for each cause would be worth (starters)
    te,p=go(F,MX+NEW,1);z=te.assign(p=p).merge(R[['gid','pid','q1','q2','q3','q4','mg4','f1h','ot']],on=['gid','pid']);z=z.merge(D[['game_id','athlete_id','fouls']],left_on=['gid','pid'],right_on=['game_id','athlete_id']);e=z['min']-z.p
    print('share of the miss: blowout after 3 (15+): %d games miss %.2f avg %+.1f | close: %.2f %+.1f'%((z.mg4.abs()>=15).sum(),e[z.mg4.abs()>=15].abs().mean(),e[z.mg4.abs()>=15].mean(),e[z.mg4.abs()<15].abs().mean(),e[z.mg4.abs()<15].mean()))
    for nm,q in(('foul trouble (3+ by half)',z.f1h>=3),('overtime',z.ot>0),('left early / hurt',(z.q4<.5)&(z.mg4.abs()<15)&(z['min']<z.p-8)),('none of these',(z.f1h<3)&(z.ot<=0)&(z.mg4.abs()<15)&~((z.q4<.5)&(z['min']<z.p-8)))): print(nm,'%d (%.0f%%) miss %.2f avg %+.1f'%(q.sum(),100*q.mean(),e[q].abs().mean(),e[q].mean()))
    X2=np.c_[np.ones(len(z)),z.p,z.mg4.abs(),(z.mg4.abs()-12).clip(lower=0),z.f1h,z.fouls,z.ot];b=np.linalg.lstsq(X2,z['min'],rcond=None)[0];print('knowing margin, fouls and overtime in advance: miss %.2f'%np.abs(z['min']-X2@b).mean())
    for d in('2026-12-25',):
        q=(z.date>=d)&(z.s_pts*z.mS>=5);print('Dec 25-29 starters: new miss %.2f n%d'%(e[q].abs().mean(),q.sum()),'(live 4.24, the silent test 3.78)')
