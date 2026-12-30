import csv,gzip,json,collections
D=collections.defaultdict
R=[]
for y in(2023,2024,2025,2026):
    for r in csv.DictReader(gzip.open(f'/tmp/nv/pbp_{y}.csv.gz','rt')):
        if r['season_type']!='REG' or r['two_point_attempt']=='1' : continue
        try: yl=int(float(r['yardline_100']))
        except: continue
        w=int(r['week'])
        if r['rush_attempt']=='1' and r['rusher_player_id'] not in('','NA') and r['qb_kneel']!='1': R.append((y,w,r['rusher_player_id'],r['posteam'],r['defteam'],'r' if r['qb_scramble']!='1' else 's',yl,int(r['rush_touchdown']=='1' and r['td_player_id']==r['rusher_player_id']),0))
        if r['pass_attempt']=='1' and r['sack']!='1' and r['receiver_player_id'] not in('','NA'):
            try: ay=float(r['air_yards'])
            except: ay=0
            R.append((y,w,r['receiver_player_id'],r['posteam'],r['defteam'],'p',yl,int(r['pass_touchdown']=='1' and r['td_player_id']==r['receiver_player_id']),int(ay>=yl)))
B=lambda k,yl,e:(k,min([1,2,3,5,7,10,15,20,30,50,100],key=lambda b:(b<yl,b)),e)
T=D(lambda:[0,0])
for x in R:
    if x[0]<2026: t=T[B(x[5],x[6],x[8])];t[0]+=1;t[1]+=x[7]
rate={k:(v[1]+.5)/(v[0]+10) for k,v in T.items()}
for k in sorted(rate): print(k,T[k][0],round(rate[k],3))
G=D(lambda:[0,0,0,0,'','']);TM=D(float);DF=D(lambda:[0,0])
for y,w,p,t,d,k,yl,td,e in R:
    x=rate[B(k,yl,e)];g=G[f'{y}|{w}|{p}'];g[0]+=x;g[1]+=td;g[2]+=(k!='p');g[3]+=(k=='p');g[4]=t;g[5]=d;TM[f'{y}|{w}|{t}']+=x;a=DF[f'{y}|{w}|{d}'];a[0]+=x;a[1]+=td
json.dump(dict(G=G,TM=TM,DF=DF,rate={'%s|%d|%d'%k:round(v,4) for k,v in rate.items()}),open('/tmp/nv/xtd.json','w'));print(len(R),len(G))
