// 샘플 데이터 생성 + 멍두타점지표 v2 로직 (파인스크립트 로직을 그대로 옮김)
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function tick(p){return p<2000?1:p<5000?5:p<20000?10:p<50000?50:p<200000?100:500}
function snap(p){const t=tick(p);return Math.round(p/t)*t}

const SQ = {len:20, mult:2, lookback:120, pct:20, dev:2, maxBox:60, t2:2};

function genBars(spec){
  const rnd=mulberry32(spec.seed);
  const gauss=()=>{let u=0;while(u===0)u=rnd();const v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)};
  let price=spec.start; const bars=[];
  for(const ph of spec.phases){
    if(ph.wave){
      // 삼각수렴 샘플: 위선·아래선 사이를 오가며 폭이 줄어드는 구간 (t0~t1: 위선, b0~b1: 아래선, 시작 가격 대비 배율)
      const w=ph.wave,p0=price;
      for(let i=0;i<ph.n;i++){
        const f=ph.n>1?i/(ph.n-1):0,top=p0*(w.t0+(w.t1-w.t0)*f),bot=p0*(w.b0+(w.b1-w.b0)*f),band=top-bot;
        const x=0.5+0.5*Math.cos(2*Math.PI*(i+(w.ph||0))/w.cyc);
        let c0=bot+band*(0.02+0.96*x)+gauss()*band*0.03;
        c0=Math.min(top-band*0.01,Math.max(bot+band*0.01,c0));
        const prev=price,c=snap(c0),o=snap(prev);
        const hi=Math.max(snap(Math.min(Math.max(o,c)*(1+rnd()*0.004),top*1.003)),o,c);
        const lo=Math.min(snap(Math.max(Math.min(o,c)*(1-rnd()*0.004),bot*0.997)),o,c);
        const vm=ph.vm+((w.vm1==null?ph.vm:w.vm1)-ph.vm)*f;
        const v=Math.round(spec.vol*vm*(0.75+rnd()*0.5)*(1+Math.abs((c-prev)/prev)*10));
        bars.push({o,h:hi,l:lo,c,v});price=c;
      }
      continue;
    }
    for(let i=0;i<ph.n;i++){
      const ret=ph.drift/100+gauss()*ph.vol/100;
      const prev=price; price=Math.max(price*(1+ret),tick(price)*3);
      const c=snap(price), o=snap(prev*(1+gauss()*ph.vol/400));
      const wick=ph.vol/100*0.5;
      const h=Math.max(snap(Math.max(o,c)*(1+rnd()*wick)),o,c);
      const l=Math.min(snap(Math.min(o,c)*(1-rnd()*wick)),o,c);
      const v=Math.round(spec.vol*ph.vm*(0.75+rnd()*0.5)*(1+Math.abs(ret)*10));
      bars.push({o,h,l,c,v}); price=c;
    }
  }
  return bars;
}
function genDates(n){
  const out=[]; const d=new Date(Date.UTC(2026,11,18));
  while(out.length<n){const w=d.getUTCDay(); if(w!==0&&w!==6) out.push(d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0')); d.setUTCDate(d.getUTCDate()-1);}
  return out.reverse();
}
// 112·224일선 계산을 위해 앞쪽에 과거 구간을 덧붙임(본 구간의 첫 시가에 가격을 맞춤)
function genHistory(spec,first){
  const rnd=mulberry32(spec.seed+7777);
  const gauss=()=>{let u=0;while(u===0)u=rnd();const v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)};
  const n0=140,cl=[1];
  for(let i=1;i<n0;i++)cl.push(cl[i-1]*(1+gauss()*0.022));
  const sc=first.o/cl[n0-1],out=[];
  for(let i=0;i<n0;i++){
    const c=snap(cl[i]*sc),o=snap((i?cl[i-1]:1)*sc*(1+gauss()*0.005));
    const w=0.012;
    out.push({o,c,h:Math.max(snap(Math.max(o,c)*(1+rnd()*w)),o,c),l:Math.min(snap(Math.min(o,c)*(1-rnd()*w)),o,c),v:Math.round(spec.vol*(0.7+rnd()*0.6)*(1+Math.abs(c-o)/o*10))});
  }
  return out;
}
function sma(a,n){const o=Array(a.length).fill(null);let s=0;for(let i=0;i<a.length;i++){s+=a[i];if(i>=n)s-=a[i-n];if(i>=n-1)o[i]=s/n}return o}
function stdev(a,n){const o=Array(a.length).fill(null);for(let i=n-1;i<a.length;i++){let s=0,q=0;for(let k=i-n+1;k<=i;k++){s+=a[k];q+=a[k]*a[k]}const m=s/n;o[i]=Math.sqrt(Math.max(q/n-m*m,0))}return o}
function percentrank(a,n){const o=Array(a.length).fill(null);for(let i=n;i<a.length;i++){if(a[i]==null)continue;let c=0,ok=true;for(let k=i-n;k<i;k++){if(a[k]==null){ok=false;break}if(a[k]<=a[i])c++}if(ok)o[i]=c/n*100}return o}

function analyze(bars){
  const n=bars.length,C=bars.map(b=>b.c),V=bars.map(b=>b.v);
  const ma5=sma(C,5),ma10=sma(C,10),ma20=sma(C,SQ.len),ma56=sma(C,56),ma112=sma(C,112),ma224=sma(C,224);
  const sd=stdev(C,SQ.len);
  const upper=ma20.map((m,i)=>m==null?null:m+SQ.mult*sd[i]);
  const lower=ma20.map((m,i)=>m==null?null:m-SQ.mult*sd[i]);
  const bbw=ma20.map((m,i)=>m==null?null:(upper[i]-lower[i])/m*100);
  const rank=percentrank(bbw,SQ.lookback);
  const dev=C.map((c,i)=>ma20[i]==null?null:Math.abs(c-ma20[i])/ma20[i]*100);
  const sq=C.map((_,i)=>rank[i]!=null&&dev[i]!=null&&rank[i]<=SQ.pct&&dev[i]<=SQ.dev);
  // 일목균형표 (전환 9 / 기준 26 / 선행스팬B 52, 구름은 26봉 앞으로 이동해서 그림)
  const Hh=bars.map(b=>b.h),Ll=bars.map(b=>b.l);
  const mid=len=>C.map((_,i)=>{if(i<len-1)return null;let hi=-Infinity,lo=Infinity;for(let k=i-len+1;k<=i;k++){if(Hh[k]>hi)hi=Hh[k];if(Ll[k]<lo)lo=Ll[k]}return(hi+lo)/2});
  const tenkan=mid(9),kijun=mid(26),senB=mid(52);
  const senA=C.map((_,i)=>tenkan[i]==null||kijun[i]==null?null:(tenkan[i]+kijun[i])/2);
  const vAvg=sma(V,20), vRatio=V.map((v,i)=>vAvg[i]?v/vAvg[i]:null);
  // 근거 박스 상태 머신 (멍두타점지표 v2)
  const boxes=[]; let cur=null, done=false;
  for(let i=0;i<n;i++){
    if(cur&&!done&&i>0&&C[i]>cur.high&&C[i-1]<=cur.high){
      done=true; const r=cur.high-cur.low;
      cur.breakout=i; cur.t1=cur.high+r; cur.t2=cur.high+r*SQ.t2; cur=null;
    }
    if(cur&&(i-cur.start)>SQ.maxBox){cur.dead=true;cur=null}
    if(sq[i]&&!cur){
      cur={start:i,end:i,high:bars[i].h,low:bars[i].l,breakout:null}; done=false; boxes.push(cur);
    } else if(sq[i]&&cur){
      cur.high=Math.max(cur.high,bars[i].h); cur.low=Math.min(cur.low,bars[i].l); cur.end=i;
    }
  }
  return {kijun,senA,senB,ma5,ma10,ma20,ma56,ma112,ma224,upper,lower,bbw,rank,dev,sq,vAvg,vRatio,boxes};
}

function summarize(bars,res){
  const pull=pullback(bars,res);
  let watch=null;
  if(!pull){watch=watchSignal(bars,res);if(watch)watch.kind='tl';else{watch=triSignal(bars,res)}}
  const n=bars.length,i=n-1,last=bars[i],prev=bars[i-1];
  let sqDays=0; for(let k=i;k>=0&&res.sq[k];k--) sqDays++;
  const lastBox=res.boxes.length?res.boxes[res.boxes.length-1]:null;
  const active=lastBox&&lastBox.breakout==null&&!lastBox.dead?lastBox:null;
  const brkBox=[...res.boxes].reverse().find(b=>b.breakout!=null&&i-b.breakout<=5)||null;
  let status='watch'; if(brkBox) status='brk'; else if(active&&res.sq[i]) status='sq';
  const box=brkBox||active||null;
  let t1=null,t2=null;
  if(brkBox){t1=brkBox.t1;t2=brkBox.t2}
  else if(active){const r=active.high-active.low;t1=active.high+r;t2=active.high+r*SQ.t2}
  // 전략 1 손절 규칙: 돌파 전=박스 시작 이후 실제 최저가 / 돌파 후=돌파봉 종가(보조선: 돌파선)
  let mg=null;
  if(brkBox)mg={stop:bars[brkBox.breakout].c,src:'돌파봉 종가',aux:brkBox.high};
  else if(active){let lo=Infinity;for(let k=active.start;k<=i;k++)lo=Math.min(lo,bars[k].l);mg={stop:lo,src:'박스 기간 최저가',aux:null}}
  if(mg){
    const c=last.c;mg.below=c<mg.stop;mg.risk=mg.below?null:(c-mg.stop)/c*100;mg.buyMax=mg.stop*1.05;mg.ok=mg.risk!=null&&mg.risk<=5;
    mg.hit1=t1!=null&&!mg.below&&c>=t1;mg.hit2=t2!=null&&!mg.below&&c>=t2;
    const tg=mg.hit1?t2:t1;mg.rrBase=mg.hit1?'2차':'1차';
    mg.rr=(tg!=null&&!mg.below&&!mg.hit2&&tg>c&&c>mg.stop)?(tg-c)/(c-mg.stop):null;
    mg.cand=(status==='sq'||status==='brk')&&!mg.hit1&&mg.ok&&mg.risk>=1&&mg.rr!=null&&mg.rr>=MIN_RR;
    mg.boxPos=active&&active.high>active.low?(c-active.low)/(active.high-active.low)*100:null;
  }
  return {mg,status,sqDays,brkAgo:brkBox?i-brkBox.breakout:null,box,t1,t2,
    close:last.c,chg:(last.c-prev.c)/prev.c*100,vr:res.vRatio[i],rank:res.rank[i],dev:res.dev[i],
    ma20:res.ma20[i],ma56:res.ma56[i],pull,watch};
}


/* ---------- 전략 2: 기준봉 후 눌림목 ---------- */
function volBins(bars,from,to){
  let lo=Infinity,hi=-Infinity;for(let k=from;k<=to;k++){lo=Math.min(lo,bars[k].l);hi=Math.max(hi,bars[k].h)}
  const nb=24,sz=(hi-lo)/nb||1,v=Array(nb).fill(0);
  for(let k=from;k<=to;k++){const b=Math.min(nb-1,Math.floor((bars[k].c-lo)/sz));v[b]+=bars[k].v}
  return v.map((x,b)=>({price:lo+(b+.5)*sz,low:lo+b*sz,vol:x})).sort((a,b)=>b.vol-a.vol);
}
const MIN_RR=2;
const PB={volX:2.5,rangeMin:6,age:40,zone:5,pullMax:12,newDays:2,depth:25,tol:0.012,touches:2,minDecl:4,brk:0.005,gapMax:40,fresh:5,near:3,recent:60};
// 하락추세선 자동 인식: 하락 중 만들어진 '스윙 고점'(양옆보다 높은 고점) 2개 이상이 한 직선 위(오차 1.2%)에 놓이고,
// 그 사이 어떤 고점도 선 위로 튀어나오지 않는 선을 찾는다. 마지막 접점 이후 종가가 선 위로 처음 올라온 날 = 이탈일.
function swingHighs(bars,from,to,w){
  const out=[];
  for(let k=Math.max(w,from);k<=to-w;k++){
    let ok=true;
    for(let q=1;q<=w;q++){if(bars[k].h<bars[k-q].h||bars[k].h<=bars[k+q].h){ok=false;break}}
    if(ok)out.push(k);
  }
  return out;
}
function trendBreaks(bars){
  const n=bars.length,found={};
  const from=Math.max(0,n-200);
  const pv=swingHighs(bars,from,n-1,2);
  let top=0;for(let k=from;k<n;k++)top=Math.max(top,bars[k].h);
  for(let x=0;x<pv.length;x++){
    for(let y=x+1;y<pv.length;y++){
      const a=pv[x],b=pv[y];
      if(b-a<4||!(bars[b].h<bars[a].h))continue;
      const slope=(bars[b].h-bars[a].h)/(b-a);
      const ln=k=>bars[a].h+slope*(k-a);
      let touches=0,L=a,bad=false;
      for(let z=x;z<pv.length;z++){
        const k=pv[z],lv=ln(k),dv=(bars[k].h-lv)/lv;
        if(dv>PB.tol)break;                      // 선 위로 올라선 이후의 고점은 이탈 구간이므로 접점 계산에서 제외
        if(Math.abs(dv)<=PB.tol){touches++;L=k}
      }
      if(bad||touches<PB.touches)continue;
      if((bars[a].h-ln(L))/bars[a].h*100<PB.minDecl)continue;   // 옆으로 누운 선(박스 상단)은 추세선이 아님
      // 첫 접점~마지막 접점 사이 모든 봉의 고가가 선(+오차) 아래여야 함
      for(let k=a;k<=L;k++){if(bars[k].h>ln(k)*(1+PB.tol)){bad=true;break}}
      if(bad)continue;
      // 이탈일: 마지막 접점 이후 종가가 선 위로 처음 올라온 날
      let t=-1;
      for(let k=L+1;k<n;k++){if(bars[k].h>ln(k)*(1+PB.tol)&&bars[k].c<=ln(k)){/*꼬리만 튀어나온 경우는 무시*/}
        if(bars[k].c>ln(k)*(1+PB.brk)){t=k;break}}
      if(t<0)continue;
      let lo=Infinity;for(let k=a;k<t;k++)lo=Math.min(lo,bars[k].l);
      if((top-lo)/top*100<PB.depth)continue;       // 충분히 하락한 뒤여야 함
      const cur={P:a,ph:bars[a].h,slope,bk:L,t,touches};
      const old=found[t];
      if(!old||touches>old.touches||(touches===old.touches&&(L-a)>(old.bk-old.P)))found[t]=cur;
    }
  }
  return Object.values(found).sort((p,q)=>p.t-q.t);
}
// 감시: 하락추세선 이탈 직후(fresh거래일 이내, 아직 선 위) 또는 이탈 임박(선 아래 near% 이내) 종목
function watchSignal(bars,res){
  const n=bars.length,i=n-1,close=bars[i].c;
  const from=Math.max(0,n-200),pv=swingHighs(bars,from,n-1,2);
  let top=0;for(let k=from;k<n;k++)top=Math.max(top,bars[k].h);
  const m112=res.ma112[i],m224=res.ma224[i];
  let best=null;
  for(let x=0;x<pv.length;x++){
    for(let y=x+1;y<pv.length;y++){
      const a=pv[x],b=pv[y];
      if(b-a<4||!(bars[b].h<bars[a].h))continue;
      const slope=(bars[b].h-bars[a].h)/(b-a);
      const ln=k=>bars[a].h+slope*(k-a);
      let touches=0,L=a;
      for(let z=x;z<pv.length;z++){
        const k=pv[z],lv=ln(k),dv=(bars[k].h-lv)/lv;
        if(dv>PB.tol)break;
        if(Math.abs(dv)<=PB.tol){touches++;L=k}
      }
      if(touches<PB.touches)continue;
      if((bars[a].h-ln(L))/bars[a].h*100<PB.minDecl)continue;
      let bad=false;for(let k=a;k<=L;k++){if(bars[k].h>ln(k)*(1+PB.tol)){bad=true;break}}
      if(bad)continue;
      let t=-1;for(let k=L+1;k<n;k++){if(bars[k].c>ln(k)*(1+PB.brk)){t=k;break}}
      let lo=Infinity;for(let k=a;k<(t>=0?t:n);k++)lo=Math.min(lo,bars[k].l);
      const depthPct=(top-lo)/top*100;
      if(depthPct<PB.depth)continue;
      const lineNow=ln(i);
      let c;
      if(t>=0){
        if(i-t>PB.fresh||close<=lineNow)continue;                 // 오래됐거나 다시 선 아래로 내려온 가짜 이탈 제외
        if(m112!=null&&m224!=null&&!(bars[t-1].c<m112&&bars[t-1].c<m224))continue;
        let sl=Infinity;for(let k=t;k<=i;k++)sl=Math.min(sl,bars[k].l);
        c={depth:depthPct,m112,m224,type:'out',P:a,ph:bars[a].h,slope,bk:L,t,touches,span:L-a,lineNow,ageB:i-t,vrB:res.vRatio[t],refStop:sl,
           risk:(close-sl)/close*100,dist:(close-lineNow)/lineNow*100};
      }else{
        const dist=(lineNow-close)/lineNow*100;
        if(!(dist>0&&dist<=PB.near)||L<n-PB.recent)continue;
        if(m112!=null&&m224!=null&&!(close<m112&&close<m224))continue;
        c={depth:depthPct,m112,m224,type:'near',P:a,ph:bars[a].h,slope,bk:L,t:-1,touches,span:L-a,lineNow,ageB:null,vrB:res.vRatio[i],refStop:null,risk:null,dist};
      }
      const better=!best||(c.type==='out'&&best.type!=='out')||(c.type===best.type&&(c.touches>best.touches||(c.touches===best.touches&&c.span>best.span)));
      if(better)best=c;
    }
  }
  return best;
}


/* ---------- 감시: 상승 뒤 삼각수렴 ---------- */
// 1차 상승(시작 고점이 직전 riseWin일 최저가보다 rise% 이상) 뒤에 위선(수평·하락)과 아래선(수평·상승)이 좁혀지는 모양.
// 모양: 대칭형(위선 하락+아래선 상승) / 상승형(위선 수평+아래선 상승) / 하락형(위선 하락+아래선 수평). 현재가는 112일선 위.
const TRI={rise:30,riseWin:60,minLen:15,maxLen:60,tol:0.015,flat:0.025,narrow:0.6,minTouch:2,recent:25,near:3,brk:0.005,fresh:5,hiNear:0.97};
function swingLows(bars,from,to,w){
  const out=[];
  for(let k=Math.max(w,from);k<=to-w;k++){
    let ok=true;
    for(let q=1;q<=w;q++){if(bars[k].l>bars[k-q].l||bars[k].l>=bars[k+q].l){ok=false;break}}
    if(ok)out.push(k);
  }
  return out;
}
function triSignal(bars,res){
  const n=bars.length,i=n-1,close=bars[i].c,m112=res.ma112[i];
  if(n<80||m112==null||!(close>m112))return null;
  const from=Math.max(0,n-TRI.maxLen-TRI.fresh-6);
  const pvH=swingHighs(bars,from,n-1,2),pvL=swingLows(bars,from,n-1,2);
  let best=null;
  for(const s of pvH){
    if(i-s<TRI.minLen||i-s>TRI.maxLen+TRI.fresh)continue;
    const hs=bars[s].h;
    let pre=0;for(let k=Math.max(0,s-20);k<=s;k++)pre=Math.max(pre,bars[k].h);
    if(hs<pre*TRI.hiNear)continue;
    let lo0=Infinity;for(let k=Math.max(0,s-TRI.riseWin);k<=s;k++)lo0=Math.min(lo0,bars[k].l);
    const rise=(hs/lo0-1)*100;
    if(rise<TRI.rise)continue;
    // 위선: 시작 고점 s에서 이어지는 수평·하락선 중 접점이 가장 많은 것
    let U=null;
    for(const b of pvH){
      if(b<s+4)continue;
      const slope=(bars[b].h-hs)/(b-s),ln=k=>hs+slope*(k-s);
      if(ln(i)>hs*(1+TRI.flat))continue;
      let tu=0,Lu=s,bad=false;
      for(const k of pvH){
        if(k<s)continue;
        const lv=ln(k),dv=(bars[k].h-lv)/lv;
        if(dv>TRI.tol)break;
        if(Math.abs(dv)<=TRI.tol){tu++;Lu=k}
      }
      if(tu<TRI.minTouch)continue;
      for(let k=s;k<=Lu;k++){if(bars[k].h>ln(k)*(1+TRI.tol)){bad=true;break}}
      if(bad)continue;
      if(!U||tu>U.tu||(tu===U.tu&&Lu>U.Lu))U={slope,tu,Lu};
    }
    if(!U)continue;
    const Uf=k=>hs+U.slope*(k-s);
    // 아래선: s 이후 저점들을 잇는 수평·상승선 중 접점이 가장 많은 것
    let Lw=null;
    for(let x=0;x<pvL.length;x++){
      const p=pvL[x];if(p<s)continue;
      for(let y=x+1;y<pvL.length;y++){
        const q=pvL[y];if(q<p+4)continue;
        const slope=(bars[q].l-bars[p].l)/(q-p),ln=k=>bars[p].l+slope*(k-p);
        if(ln(i)<bars[p].l*(1-TRI.flat))continue;
        let tl=0,Ll=p,bad=false;
        for(const k of pvL){
          if(k<p)continue;
          const lv=ln(k),dv=(bars[k].l-lv)/lv;
          if(dv<-TRI.tol)break;
          if(Math.abs(dv)<=TRI.tol){tl++;Ll=k}
        }
        if(tl<TRI.minTouch)continue;
        for(let k=p;k<=Ll;k++){if(bars[k].l<ln(k)*(1-TRI.tol)){bad=true;break}}
        if(bad)continue;
        if(!Lw||tl>Lw.tl||(tl===Lw.tl&&Ll-p>Lw.Ll-Lw.p))Lw={p,slope,tl,Ll,l0:bars[p].l};
      }
    }
    if(!Lw)continue;
    const Lf=k=>Lw.l0+Lw.slope*(k-Lw.p);
    // 돌파일: 종가가 위선을 0.5% 넘게 올라선 첫 날
    let t=-1;for(let k=s+1;k<=i;k++){if(bars[k].c>Uf(k)*(1+TRI.brk)){t=k;break}}
    const e=t>=0?t-1:i;
    if(e-s<TRI.minLen||e-s>TRI.maxLen)continue;
    if(e-Math.max(U.Lu,s)>TRI.recent||e-Lw.Ll>TRI.recent)continue;
    // 아래선을 종가로 깨면 제외
    let broke=false;for(let k=Lw.p;k<=i;k++){if(bars[k].c<Lf(k)*(1-TRI.brk)){broke=true;break}}
    if(broke)continue;
    const wS=Uf(s)-Lf(s),wE=Uf(e)-Lf(e);
    if(!(wS>0&&wE>0&&wE<=wS*TRI.narrow))continue;
    const upCh=(Uf(e)-hs)/hs,loCh=(Lf(e)-Lf(s))/Lf(s);
    const upDown=upCh<-TRI.flat,loUp=loCh>TRI.flat;
    let shape;
    if(upDown&&loUp)shape='대칭형';else if(!upDown&&loUp)shape='상승형';else if(upDown&&!loUp)shape='하락형';else continue;
    let type,dist;
    if(t>=0){
      if(i-t>TRI.fresh||close<=Uf(i))continue;   // 오래됐거나 다시 선 아래로 내려온 가짜 돌파 제외
      type='tbrk';dist=(close-Uf(i))/Uf(i)*100;
    }else{
      dist=Math.max(0,(Uf(i)-close)/Uf(i)*100);
      type=dist<=TRI.near?'tnear':'tform';
    }
    // 거래량: 삼각형 앞쪽 절반 대비 뒤쪽 절반
    const mid=s+Math.floor((e-s)/2);let v1=0,c1=0,v2=0,c2=0;
    for(let k=s;k<=e;k++){if(k<=mid){v1+=bars[k].v;c1++}else{v2+=bars[k].v;c2++}}
    const vc=(v2/c2)/(v1/c1);
    // 손절·목표 (돌파 후 매수 기준)
    const lineB=t>=0?Uf(t):Uf(i),H=wS;
    const A=Math.max(...bars.slice(Math.max(0,s-10),e+1).map(b=>b.h));
    const cands=[{v:snap(A),src:'직전 고점'},{v:snap(lineB+H),src:'삼각형 높이만큼'},{v:snap(lineB+2*H),src:'높이 2배'}].filter(o=>o.v>close*1.03).sort((a,b)=>a.v-b.v);
    const r1o=cands[0],r2o=cands.find(o=>o.v>r1o.v*1.03);
    const stop=t>=0?bars[t].l:null,risk=t>=0&&close>stop?(close-stop)/close*100:null;
    const rr=t>=0&&close>stop?(r1o.v-close)/(close-stop):null;
    const c={kind:'tri',type,shape,P:s,ph:hs,slope:U.slope,lP:Lw.p,lph:Lw.l0,lslope:Lw.slope,bk:U.Lu,t,touches:U.tu,ltouches:Lw.tl,span:e-s,e,
      lineNow:Uf(i),lowNow:Lf(i),ageB:t>=0?i-t:null,vrB:t>=0?res.vRatio[t]:res.vRatio[i],refStop:stop,risk,dist,rise,lo0,H,narrow:wE/wS,vc,volDown:vc<=0.8,
      r1:r1o.v,r1Src:r1o.src,r2:r2o?r2o.v:null,r2Src:r2o?r2o.src:null,rr,m112,m224:res.ma224[i],lineB,
      cand:t>=0&&risk!=null&&risk>=1&&risk<=5&&rr!=null&&rr>=MIN_RR};
    const score=(c.touches+c.ltouches)*1000+c.span;
    if(!best||score>best.score){best=c;best.score=score}
  }
  return best;
}

function pullback(bars,res){
  const n=bars.length,i=n-1,close=bars[i].c;
  // 1) 하락추세선 이탈 → 이탈 이후(최대 gapMax거래일) 최근 age봉 안에서 처음 나온 거래량 급증 양봉 = 기준봉
  //    여러 선이 걸리면: 가장 이른 기준봉 → 기준봉보다 먼저 이탈한 선 → 접점이 많은 선 → 더 긴 선 → 더 일찍 이탈한 선 순으로 고른다.
  let hit=null;
  const brks=trendBreaks(bars);
  for(const br of brks){
    for(let k=Math.max(br.t,n-PB.age);k<=Math.min(br.t+PB.gapMax,n-1);k++){
      const b=bars[k];
      if(!(b.c>b.o))continue;
      if(!(res.vRatio[k]>=PB.volX))continue;
      if((b.h-b.l)/b.o*100<PB.rangeMin)continue;
      if(b.c<=br.ph+br.slope*(k-br.P))continue;
      const before=br.t<k?0:1,sp=br.bk-br.P;
      const rank=(h)=>h?[h.br.t<h.bi?0:1,-h.br.touches,-(h.br.bk-h.br.P),h.br.t]:null;
      const A=[before,-br.touches,-sp,br.t],B=rank(hit);
      let better=!hit||k<hit.bi;
      if(hit&&k===hit.bi){for(let z=0;z<4;z++){if(A[z]!==B[z]){better=A[z]<B[z];break}}}
      if(better)hit={br,bi:k};
      break;
    }
  }
  if(!hit)return null;
  const {br,bi}=hit,base=bars[bi],vr=res.vRatio[bi],age=i-bi;
  const range=(base.h-base.l)/base.o*100,body=(base.c-base.o)/base.o*100;
  // 2) 기준봉 직전 종가가 112일선·224일선 아래
  const m112=res.ma112[bi-1],m224=res.ma224[bi-1],pc=bars[bi-1].c;
  if(m112==null||m224==null||!(pc<m112&&pc<m224))return null;
  const out=close<base.o;                            // 종가가 기준봉 시가 아래로 마감 = 손절가 이탈(목록엔 남김)
  let ph=0;for(let k=Math.max(0,bi-120);k<bi;k++)ph=Math.max(ph,bars[k].h);
  const dd=(ph-pc)/ph*100;
  // 3) 지지선 후보: 기준봉 시가 / 눌림 저가(확정된 것) / 매물대
  let pi=bi+1,pl=Infinity;for(let k=bi+1;k<n;k++){if(bars[k].l<pl){pl=bars[k].l;pi=k}}
  const cands=[];
  if(out)cands.push({v:base.o,src:'기준봉 시가'});
  else{if(base.o<close)cands.push({v:base.o,src:'기준봉 시가'});
  if(pi<=n-2&&pl<close)cands.push({v:pl,src:'눌림 저가'})}
  if(!cands.length)return null;
  cands.sort((a,b)=>b.v-a.v);
  const stop=cands[0].v;let stopSrc=cands[0].src;const conf=[];
  if(cands.length>1&&Math.abs(cands[0].v-cands[1].v)/stop<=0.03){stopSrc='기준봉 시가·눌림 저가';conf.push('지지선 겹침')}
  const prof=volBins(bars,Math.max(0,n-200),n-1).slice(0,3);
  const poc=prof.find(p=>Math.abs(p.price-stop)/stop<=0.04);if(poc)conf.push('과거 매물대');
  // 4) 눌림 신호 (매도세 소진)
  const v=bars.map(b=>b.v),bd=bars.map(b=>Math.abs(b.c-b.o));
  const avg=(a,f,t)=>{let s=0;for(let k=f;k<=t;k++)s+=a[k];return s/(t-f+1)};
  const volAvgDown=age>=4&&avg(v,i-2,i)<avg(v,i-5,i-3);
  const bodyShrink=age>=4&&avg(bd,i-2,i)<avg(bd,i-5,i-3);
  const volDown3=age>=3&&v[i]<v[i-1]&&v[i-1]<v[i-2];
  const dry=avg(v,Math.max(bi+1,i-4),i)/base.v;
  // 5) 1차 저항 = 기준봉 이후 최고가(기준봉 포함, 눌림 직전 고점). 이미 그 근처면 아래 후보 중 가장 가까운 것
  let hi2=base.h,hiI=bi;for(let k=bi;k<n;k++){if(bars[k].h>hi2){hi2=bars[k].h;hiI=k}}
  const a112=res.ma112[i],a224=res.ma224[i];
  const far=[];
  if(a112!=null)far.push({v:snap(a112),src:'112일선'});
  if(a224!=null)far.push({v:snap(a224),src:'224일선'});
  volBins(bars,Math.max(0,n-200),n-1).slice(0,3).forEach(p=>far.push({v:snap(p.low),src:'매물대 하단'}));
  far.sort((a,b)=>a.v-b.v);
  let r1,r1Src;
  if(hi2>close*1.01){r1=hi2;r1Src=hiI===bi?'기준봉 고점':'기준봉 이후 고점'}
  else{const f=far.find(o=>o.v>close*1.05);
    if(f){r1=f.v;r1Src=f.src}else if(ph>close*1.05){r1=ph;r1Src='이전 고점'}else{r1=close+2*(close-stop);r1Src='손익비 2:1'}}
  // 2차 = 1차 위의 다음 저항(매물대 하단·112일선·224일선 중 가장 가까운 것). 없으면 이전 고점, 그래도 없으면 1차+손절폭
  const f2=far.find(o=>o.v>r1*1.03);
  let r2,r2Src;
  if(f2){r2=f2.v;r2Src=f2.src}else if(ph>r1*1.03){r2=ph;r2Src='이전 고점'}else{r2=r1+(r1-stop);r2Src='1차+손절폭'}
  const d=(close-stop)/stop*100;
  const isNew=age<=PB.newDays;
  const state=out?'out':(isNew||d>PB.pullMax)?'wait':d>PB.zone?'pull':'zone';
  const rr=out?null:(r1-close)/(close-stop),risk=(close-stop)/close*100;
  return {bi,base,vr,body,range,dd,age,pi,pl,stop,stopSrc,conf,d,loss:(stop-close)/close*100,zoneLo:stop*1.03,zoneHi:stop*1.05,
    r1,r1Src,r2,r2Src,rr,cand:state==='zone'&&risk>=1&&rr>=MIN_RR,out,volDown3,volAvgDown,bodyShrink,dry,state,isNew,
    tl:{P:br.P,ph:br.ph,slope:br.slope,t:br.t,touches:br.touches,bk:br.bk},gap:bi-br.t,m112,m224,pc,
    score:out?-9:(state==='zone'?2:0)+conf.length+(volAvgDown?1:0)+(bodyShrink?1:0)};
}

const D=(n,drift,vol,vm)=>({n,drift,vol,vm});
const W=(n,wave,vm)=>({n,drift:0,vol:1,vm,wave});
const BASE=[D(70,0.25,3.0,1.2),D(60,-0.3,2.6,1.2),D(70,0.1,1.7,0.85)];
const PBASE=[D(50,0.3,2.8,1.2),D(100,-0.5,2.4,1.0),D(22,0.0,1.4,0.7),D(6,0.8,1.5,0.9)];
const SPECS=[
  {name:'샘플전자',code:'S00001',market:'코스닥',seed:11,start:14000,vol:420000,phases:[...BASE,D(16,0.02,0.45,0.4)]},
  {name:'샘플바이오',code:'S00002',market:'코스닥',seed:200,start:9000,vol:900000,phases:[...BASE,D(14,0.02,0.42,0.4),D(1,11,0.8,3.6)]},
  {name:'샘플화학',code:'S00003',market:'코스피',seed:33,start:52000,vol:180000,phases:[...BASE,D(12,0.02,0.4,0.4),D(1,7,0.8,3.2),D(2,1.2,0.9,1.6)]},
  {name:'샘플로보틱스',code:'S00004',market:'코스닥',seed:203,start:21000,vol:330000,phases:[...BASE,D(8,0.02,0.4,0.4)]},
  {name:'샘플소재',code:'S00005',market:'코스닥',seed:56,start:7600,vol:1100000,phases:[...BASE,D(11,0.0,0.35,0.4)]},
  {name:'샘플푸드',code:'S00006',market:'코스피',seed:223,start:34000,vol:95000,phases:[...BASE,D(5,0.0,0.3,0.4)]},
  {name:'샘플건설',code:'S00007',market:'코스피',seed:77,start:12500,vol:640000,phases:[D(200,-0.15,2.4,1),D(30,-0.5,2.6,1.1)]},
  {name:'샘플게임즈',code:'S00008',market:'코스닥',seed:88,start:28000,vol:260000,phases:[...BASE,D(18,0.02,0.44,0.4),D(1,5.8,0.8,3.0),D(3,0.6,1.0,1.3)]},
  {name:'샘플에너지',code:'S00009',market:'코스피',seed:98,start:88000,vol:120000,phases:[...BASE,D(9,0.0,0.35,0.4)]},
  {name:'샘플반도체',code:'S00010',market:'코스닥',seed:111,start:16500,vol:580000,phases:[D(120,0.3,2.8,1.1),D(60,-0.35,2.5,1.1),D(30,0.15,1.8,0.9),D(20,0.0,0.4,0.4)]},
  {name:'샘플제약',code:'S00011',market:'코스닥',seed:200,start:6200,vol:1500000,phases:[...BASE,D(13,0.02,0.4,0.4),D(1,11,0.8,3.4),D(1,2.0,0.9,2.0)]},
  {name:'샘플통신',code:'S00012',market:'코스피',seed:132,start:41000,vol:70000,phases:[D(150,0.05,1.2,1),D(80,-0.1,1.3,1)]}  ,
  {name:'샘플코스메틱',code:'S00013',market:'코스닥',seed:312,start:19000,vol:210000,phases:[...PBASE,D(1,9,1.2,6),D(2,2.0,1.4,2),D(5,0.8,1.2,0.8)]},
  {name:'샘플엔터',code:'S00014',market:'코스닥',seed:302,start:8500,vol:760000,phases:[...PBASE,D(1,10,1.2,6.5),D(1,0.5,1.0,2.0)]},
  {name:'샘플헬스',code:'S00015',market:'코스피',seed:872,start:63000,vol:110000,phases:[...PBASE,D(14,0.2,1.0,0.5),D(1,10,1.2,6),D(2,1.0,1.3,1.8),D(7,-0.9,1.2,0.55)]},
  {name:'샘플머티리얼',code:'S00016',market:'코스닥',seed:306,start:12800,vol:430000,phases:[...PBASE,D(1,11,1.2,7),D(2,1.0,1.4,2),D(12,-0.8,1.0,0.5),D(3,0.0,0.6,0.35)]},
  {name:'샘플로직',code:'S00017',market:'코스피',seed:304,start:24500,vol:310000,phases:[...PBASE,D(1,9,1.2,5.5),D(2,-0.3,1.5,1.5),D(9,-1.0,1.4,0.8),D(3,0.6,1.0,0.4)]},
  {name:'샘플물류',code:'S00018',market:'코스피',seed:302,start:15500,vol:240000,phases:[...PBASE,D(1,10,1.2,6),D(2,0.8,1.3,1.8),D(8,-1.0,1.3,0.7),D(3,-1.6,1.4,0.9)]},
  {name:'샘플해운',code:'S00019',market:'코스닥',seed:400,start:18000,vol:350000,phases:[D(50,0.3,2.8,1.2),D(100,-0.5,2.4,1.0),D(22,0.0,1.4,0.7),D(6,0.8,1.5,0.9),D(2,1.2,1.4,1.8)]},
  {name:'샘플철강',code:'S00020',market:'코스피',seed:459,start:46000,vol:160000,phases:[D(50,0.3,2.8,1.2),D(100,-0.5,2.4,1.0),D(22,0.0,1.4,0.7),D(5,0.7,1.4,0.8)]},
  {name:'샘플제지',code:'S00021',market:'코스닥',seed:414,start:9800,vol:900000,phases:[D(50,0.3,2.8,1.2),D(100,-0.5,2.4,1.0),D(22,0.0,1.4,0.7),D(4,0.5,1.3,0.7)]},
  // 삼각수렴(상승 뒤 수렴): 대칭형 돌파 임박 / 하락형 형성 중 / 상승형 돌파 후보 / 대칭형 돌파(손절폭 넓음) / 상승형 돌파 임박
  {name:'샘플디스플레이',code:'S00022',market:'코스닥',seed:9,start:15000,vol:520000,phases:[D(60,0.05,1.7,1.0),D(24,2.2,2.6,1.9),W(38,{t0:1.03,t1:0.93,b0:0.66,b1:0.88,cyc:10,vm1:0.4,ph:3},0.9)]},
  {name:'샘플배터리',code:'S00023',market:'코스피',seed:2,start:48000,vol:150000,phases:[D(60,0.05,1.7,1.0),D(20,2.4,2.4,1.9),W(44,{t0:1.03,t1:0.9,b0:0.72,b1:0.78,cyc:12,vm1:0.45},0.9)]},
  {name:'샘플방산',code:'S00024',market:'코스닥',seed:1,start:9000,vol:880000,phases:[D(60,0.05,1.7,1.0),D(24,2.0,2.4,1.8),W(30,{t0:1.03,t1:1.03,b0:0.75,b1:0.95,cyc:9,vm1:0.45},0.9),D(2,3.5,1.0,2.6)]},
  {name:'샘플조선',code:'S00025',market:'코스피',seed:3,start:33000,vol:210000,phases:[D(60,0.05,1.7,1.0),D(22,2.3,2.5,1.9),W(34,{t0:1.03,t1:0.95,b0:0.7,b1:0.9,cyc:9,vm1:0.4},0.9),D(1,4.5,0.8,3.2)]},
  {name:'샘플우주',code:'S00026',market:'코스닥',seed:4,start:21000,vol:400000,phases:[D(60,0.05,1.7,1.0),D(24,2.0,2.4,1.8),W(32,{t0:1.03,t1:1.03,b0:0.74,b1:0.96,cyc:9,vm1:0.4,ph:5},0.9)]}
];
function buildAll(){
  return SPECS.map((sp,idx)=>{
    const main=genBars(sp), bars=genHistory(sp,main[0]).concat(main), res=analyze(bars), full=genDates(bars.length);
    const dates=full.map(f=>f.slice(5).replace('-','/'));
    const amt20=avgAmt(bars),cap=Math.round(bars[bars.length-1].c*(bars.slice(-20).reduce((a,b)=>a+b.v,0)/20)*(60+(sp.seed*37)%240));  // 시총은 샘플용 가상 값
    return {id:idx+1,name:sp.name,code:sp.code,market:sp.market,bars,dates,full,res,amt20,cap,sum:summarize(bars,res)};
  });
}
// 최근 20일 평균 거래대금(원) = 종가×거래량 평균. 실제 체결대금과는 조금 다를 수 있음
function avgAmt(bars){const w=bars.slice(-20);return w.reduce((a,b)=>a+b.c*b.v,0)/w.length}
// 실제 데이터(data.js의 window.__DATA__)로 종목 목록 만들기. rows: [날짜,시가,고가,저가,종가,거래량]
function buildFromData(d){
  return d.stocks.map((s,idx)=>{
    const bars=s.rows.map(r=>({o:r[1],h:r[2],l:r[3],c:r[4],v:r[5]}));
    const full=s.rows.map(r=>r[0]),dates=full.map(f=>f.slice(5).replace('-','/'));
    const res=analyze(bars);
    return {id:idx+1,name:s.name,code:s.code,market:s.market,bars,dates,full,res,amt20:s.amt20!=null?s.amt20:avgAmt(bars),cap:s.cap!=null?s.cap:null,sum:summarize(bars,res)};
  });
}
if(typeof module!=='undefined') module.exports={buildAll,buildFromData,analyze,summarize,SQ};
