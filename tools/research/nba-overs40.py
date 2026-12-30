exec(open('out.py').read().split("if __name__=='__main__':\n    te,tr")[0])
W={q.split(':')[0]:list(map(int,q.split(':')[1].split(','))) for q in open('pairs.txt').read().strip().split(';')}
P={}
for k in('pts','reb','ast','tpm'):
    te=full(k)[0]
    for i,d,p in zip(te.pid,te.date,te.p): P.setdefault((str(int(i)),(d-pd.Timestamp('2026-11-28')).days),{})[k]=p
o=[];miss=0
for p,ds in W.items():
    v=[]
    for d in ds:
        z=P.get((p,d))
        if not z: miss+=1;v.append('');continue
        v.append('.'.join(['%d'%round(z['pts']*2)]+['%d'%round(z[k]*10) for k in('reb','ast','tpm')]))
    o.append(p+':'+','.join(v))
print('miss',miss);print(';'.join(o))
