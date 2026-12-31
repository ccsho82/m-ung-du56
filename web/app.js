(function(){
const REAL=typeof window!=='undefined'&&!!window.__DATA__;
const STOCKS=REAL?buildFromData(window.__DATA__):buildAll();
let LOGSCALE=true;try{LOGSCALE=localStorage.getItem('scale')!=='lin'}catch(e){}
const $=id=>document.getElementById(id);
const fmt=n=>Math.round(n).toLocaleString('ko-KR');
const won=n=>n==null?'–':n>=1e12?(n/1e12).toFixed(n>=1e13?0:1)+'조':n>=1e8?Math.round(n/1e8).toLocaleString('ko-KR')+'억':Math.round(n/1e4).toLocaleString('ko-KR')+'만';
const capTxt=S=>`시총 ${won(S.cap)} · 20일 평균 거래대금 ${won(S.amt20)}`;
const pct=(a,b)=>(a-b)/b*100;
const sgn=v=>(v>0?'+':'')+v.toFixed(2)+'%';
const STATUS={sq:'스퀴즈 중',brk:'박스 돌파',watch:'관찰'};
let filter='all',strategy='mung';

/* ---------- 목록 ---------- */
function pillText(S){
  const m=S.sum;
  if(m.status==='sq')return `스퀴즈 ${m.sqDays}일째`;
  if(m.status==='brk')return m.brkAgo===0?'오늘 박스 돌파':`박스 돌파 ${m.brkAgo}일 전`;
  return '관찰';
}
function spark(S){
  const c=S.bars.slice(-40).map(b=>b.c),lo=Math.min(...c),hi=Math.max(...c);
  const pts=c.map((v,i)=>(i/(c.length-1)*88).toFixed(1)+','+(26-(v-lo)/(hi-lo||1)*24).toFixed(1)).join(' ');
  const col=c[c.length-1]>=c[0]?'var(--up)':'var(--down)';
  return `<svg width="92" height="28" viewBox="-2 -1 92 28" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
function room(S){const m=S.sum;return m.t1?pct(m.t1,m.close):-999}
function posText(p){return p<0?'박스 하단 아래':p>100?'박스 상단 위':'박스 안 '+Math.round(p)+'%'}
function card(S){
  const m=S.sum,mg=m.mg,cls=m.chg>=0?'u':'d';
  const tg=[];
  if(mg&&mg.cand)tg.push(['good','매수 후보']);
  if(mg){
    if(mg.below)tg.push(['wide','손절가 이탈']);
    else tg.push([mg.risk<1?'wide':mg.ok?'good':'wide',`손절폭 ${mg.risk.toFixed(1)}% ${mg.risk<1?'(너무 가까움)':mg.ok?'양호':'넓음'}`]);
    if(mg.boxPos!=null)tg.push(['',posText(mg.boxPos)]);
  }
  if(mg&&mg.hit1)tg.push(['good',mg.hit2?'2차 목표 달성':'1차 목표 달성']);
  tg.push(['',`거래량 ${m.vr.toFixed(1)}배`]);
  const t=(mg&&mg.hit1)?`<span class="chg u">${mg.hit2?'1·2차 달성':'달성'}</span> <small>${fmt(m.t1)}</small>`:m.t1?`${fmt(m.t1)} <span class="chg ${room(S)>=0?'u':'d'}">(${room(S)>=0?'+':''}${room(S).toFixed(1)}%)</span>`:'–';
  return `<li><a class="card" href="#s-${S.id}" data-id="${S.id}">
    <div class="c-top"><div><b class="nm">${S.name}</b><span class="cd">${S.code} · ${S.market}</span><span class="cd num">${capTxt(S)}</span></div>
    <div class="px num"><b>${fmt(m.close)}</b><span class="chg ${cls}">${sgn(m.chg)}</span></div></div>
    <div class="c-mid"><span class="pill ${m.status}">${pillText(S)}</span>${spark(S)}</div>
    <dl class="c-stats num"><div><dt>손절가</dt><dd>${mg?fmt(mg.stop):'–'}${mg?`<small> ${mg.src}</small>`:''}</dd></div><div><dt>1차 목표</dt><dd>${t}</dd></div><div><dt>손익비</dt><dd>${mg&&mg.rr!=null?mg.rr.toFixed(1)+' : 1':'–'}${mg&&mg.hit1&&mg.rr!=null?'<small> 2차 기준</small>':''}</dd></div></dl>
    <div class="tags">${tg.map(([c,x])=>`<span class="tg ${c}">${x}</span>`).join('')}</div>
  </a></li>`;
}
const FILTERS={watch:[['all','전체'],['near','추세선 이탈 임박'],['out','추세선 막 이탈'],['tri','삼각수렴'],['tnear','삼각 돌파 임박'],['tbrk','삼각 돌파']],mung:[['all','전체'],['sq','스퀴즈 중'],['brk','박스 돌파'],['watch','관찰'],['ok','손절폭 5% 이내'],['cand','매수 후보']],pull:[['all','전체'],['new','신규 기준봉'],['wait','눌림 대기'],['pull','눌림 진행 중'],['zone','매수 구간'],['cand','매수 후보'],['out','손절 이탈']]};
const SORTS={watch:[['prio','추천 순'],['dist','선까지 거리 순'],['vol','거래량 배수 순'],['amt','거래대금 큰 순'],['cap','시총 큰 순']],mung:[['prio','추천 순'],['days','스퀴즈 지속일 순'],['vol','거래량 배수 순'],['room','목표가 여유 순'],['risk','손절폭 작은 순'],['amt','거래대금 큰 순'],['cap','시총 큰 순']],pull:[['prio','바닥 가능성 순'],['near','손절선 가까운 순'],['rr','손익비 순'],['amt','거래대금 큰 순'],['cap','시총 큰 순']]};
const FOOT={
  watch:'하락추세선 이탈 감시(샘플 데이터). 추세선 = 하락 중 스윙 고점 2개 이상을 잇는 직선(오차 1.2%). 막 이탈 = 종가가 선을 0.5% 넘게 올라선 지 5거래일 이내이고 아직 선 위. 이탈 임박 = 아직 선 아래 3% 이내. 하락 깊이 25% 이상, 112일선·224일선 아래 조건을 적용합니다. 이탈만으로는 매수 근거가 약해서 거래량 급증 양봉(기준봉)이 나오면 눌림목 탭으로 넘어갑니다. 삼각수렴 = 1차 상승(시작 고점이 직전 60일 최저가보다 30% 이상 높음) 뒤 15~60거래일 동안 위선(수평·하락)과 아래선(수평·상승)이 좁혀지고(폭이 시작의 60% 이하), 현재가가 112일선 위인 종목입니다. 모양은 대칭형·상승형·하락형으로 나누고, 위선을 종가로 0.5% 넘게 올라서면 돌파, 아래선을 종가로 깨면 감시에서 뺍니다. 매수는 돌파 후를 기준으로 보고 손절은 돌파봉 저가, 1차 목표는 직전 고점(없으면 삼각형 높이만큼), 2차는 그 위의 다음 목표입니다. 선은 자동 계산이라 직접 그으신 선과 다를 수 있고 모든 숫자는 실제 데이터로 조정할 예정입니다. 참고용이며 투자 조언이 아닙니다.',
  mung:'샘플 종목은 가상 데이터이며 실제 종목과 무관합니다. 스퀴즈·박스·목표가는 멍두타점지표 v2와 같은 규칙입니다. 손절가는 돌파 전에는 박스 시작 이후 실제 최저가, 돌파 후에는 돌파봉 종가이고, 종가가 그 아래로 마감하면 손절로 봅니다. 매수 후보 = 스퀴즈 중이거나 돌파 후(1차 목표 미달성) + 손절폭 1~5% + 손익비 2:1 이상. 1차 목표를 이미 넘긴 종목은 “달성”으로 표시하고 손익비는 2차 목표 기준입니다. 참고용이며 투자 조언이 아닙니다.',
  pull:'흐름: 하락추세선(하락 중 스윙 고점 3개 이상을 잇는 직선, 오차 1.2%) 이탈 → 이탈 이후(최대 40거래일 안에) 처음 나온 거래량 2.5배 이상 양봉(고가−저가 6% 이상)을 기준봉으로 보고 → 눌림을 지켜보다가 → 손절선 위 5% 이내(매수 구간)에서 매수 후보로 올립니다. 기준봉 직전 종가가 112일선·224일선 아래여야 하고, 기준봉은 최근 40거래일 이내여야 합니다. 손절선 = 기준봉 시가와 눌림 저가 중 현재가에 가까운 쪽(종가가 기준봉 시가 아래로 마감하면 목록에는 남기되 “손절가 이탈”로 표시). 매수 후보 = 매수 구간 + 손익비 2:1 이상(손절폭 1% 미만 제외). 1차 저항 = 기준봉 이후 최고가(눌림 직전 고점), 2차 = 그 위의 다음 저항(매물대 하단·112일선·224일선 중 가장 가까운 것, 없으면 이전 고점). 기본 정렬(바닥 가능성 순)은 손절선에 가깝고, 지지선 겹침·과거 매물대가 있고, 거래량·캔들 몸통이 줄어든 종목일수록 위에 옵니다(손절 이탈은 맨 아래). 추세선은 자동 계산이라 직접 그으신 선과 다를 수 있습니다. 샘플 데이터이며 참고용입니다.'
};
if(REAL){
  const clean=t=>t.replace('샘플 종목은 가상 데이터이며 실제 종목과 무관합니다. ','').replace('(샘플 데이터)','').replace('샘플 데이터이며 참고용입니다.','참고용입니다.').replace('모든 숫자는 실제 데이터로 조정할 예정입니다. ','숫자 기준은 실제 결과를 보며 조정할 예정입니다. ');
  Object.keys(FOOT).forEach(k=>{FOOT[k]=clean(FOOT[k])});
  FILTERS.mung=FILTERS.mung.filter(f=>f[0]!=='watch');
  const m=window.__DATA__.meta||{};
  const a=document.getElementById('asof'),b=document.getElementById('badge');
  if(a)a.textContent='기준 '+(m.asof||'')+' 종가 · KRX 일봉'+(m.updated?` · 업데이트 ${m.updated}`:'')+(m.universe?` · ${m.universe.toLocaleString('ko-KR')}종목 분석, ${STOCKS.length}개 표시`:'');
  if(b)b.textContent='실데이터';
  const f=document.querySelector('#view-detail .foot:last-child');if(f)f.textContent='전일 종가 기준 자동 분석 결과입니다. 참고용이며 투자 조언이 아닙니다.';
}
{const sb=document.getElementById('scale-btn');if(sb)sb.textContent=LOGSCALE?'눈금: 로그':'눈금: 선형'}
function buildControls(){
  $('filters').innerHTML=FILTERS[strategy].map(([k,t],i)=>`<button class="chip" data-f="${k}" aria-pressed="${i===0}">${t}</button>`).join('');
  $('sort').innerHTML=SORTS[strategy].map(([k,t])=>`<option value="${k}">${t}</option>`).join('');
  filter='all';$('foot-list').textContent=FOOT[strategy];
}
const STATE_TXT={wait:'눌림 대기',pull:'눌림 진행 중',zone:'매수 구간',out:'손절가 이탈'};
const rrTxt=p=>p.rr==null?'–':p.rr.toFixed(1)+' : 1';
function pullCard(S){
  const m=S.sum,p=m.pull,cls=m.chg>=0?'u':'d';
  const tg=[];
  const tg0=p.cand?'<span class="tg good">매수 후보</span>':'';
  if(p.out)tg.unshift('기준봉 시가 아래로 마감');
  if(p.isNew)tg.push('신규 기준봉');else tg.push(`기준봉 ${p.age}일 전`);
  if(p.volAvgDown)tg.push('거래량 감소');if(p.bodyShrink)tg.push('몸통 축소');p.conf.forEach(c=>tg.push(c));
  const r1p=(p.r1-m.close)/m.close*100;
  return `<li><a class="card" href="#s-${S.id}" data-id="${S.id}">
    <div class="c-top"><div><b class="nm">${S.name}</b><span class="cd">${S.code} · ${S.market}</span><span class="cd num">${capTxt(S)}</span></div>
    <div class="px num"><b>${fmt(m.close)}</b><span class="chg ${cls}">${sgn(m.chg)}</span></div></div>
    <div class="c-mid"><span class="pill ${p.state}">${STATE_TXT[p.state]} · ${p.out?'손절선 아래 '+Math.abs(p.d).toFixed(1)+'%':'손절선 위 '+p.d.toFixed(1)+'%'}</span>${spark(S)}</div>
    <dl class="c-stats num"><div><dt>손절선</dt><dd>${fmt(p.stop)}<small> ${p.stopSrc}</small></dd></div><div><dt>1차 저항</dt><dd>${fmt(p.r1)} <span class="chg u">(+${r1p.toFixed(1)}%)</span></dd></div><div><dt>손익비</dt><dd>${rrTxt(p)}</dd></div></dl>
    ${(tg.length||tg0)?`<div class="tags">${tg0}${tg.map(t=>`<span class="tg">${t}</span>`).join('')}</div>`:''}
  </a></li>`;
}
function triCard(S){
  const m=S.sum,w=m.watch,cls=m.chg>=0?'u':'d',brk=w.type==='tbrk';
  const pill=brk?`삼각 돌파 · ${w.ageB===0?'오늘':w.ageB+'일 전'}`:w.type==='tnear'?`돌파 임박 · 위선 아래 ${w.dist.toFixed(1)}%`:`형성 중 · 위선까지 ${w.dist.toFixed(1)}%`;
  const pc=brk?'brk':w.type==='tnear'?'zone':'near';
  const r1p=(w.r1-m.close)/m.close*100;
  const tg=[];
  if(w.cand)tg.push(['good','매수 후보']);
  tg.push(['',w.shape+' 삼각수렴']);
  tg.push(['',`접점 위${w.touches}·아래${w.ltouches}`]);
  tg.push(['',`${w.span}거래일`]);
  tg.push(['',`1차 상승 +${w.rise.toFixed(0)}%`]);
  if(w.volDown)tg.push(['','거래량 감소']);
  if(brk&&w.vrB>=2)tg.push(['good',`돌파 거래량 ${w.vrB.toFixed(1)}배`]);
  if(brk&&w.risk!=null&&w.risk>5)tg.push(['','손절폭 넓음']);
  if(brk&&w.risk==null)tg.push(['','돌파봉 저가 이탈']);
  if(w.shape==='하락형'&&!brk)tg.push(['','종가 돌파 확인 필요']);
  const mid=brk?`<div><dt>손절(돌파봉 저가)</dt><dd>${fmt(w.refStop)}${w.risk!=null?`<small> ${w.risk.toFixed(1)}%</small>`:''}</dd></div>`:`<div><dt>아래선(오늘)</dt><dd>${fmt(Math.round(w.lowNow))}</dd></div>`;
  return `<li><a class="card" href="#s-${S.id}" data-id="${S.id}">
    <div class="c-top"><div><b class="nm">${S.name}</b><span class="cd">${S.code} · ${S.market}</span><span class="cd num">${capTxt(S)}</span></div>
    <div class="px num"><b>${fmt(m.close)}</b><span class="chg ${cls}">${sgn(m.chg)}</span></div></div>
    <div class="c-mid"><span class="pill ${pc}">${pill}</span>${spark(S)}</div>
    <dl class="c-stats num"><div><dt>위선(오늘)</dt><dd>${fmt(Math.round(w.lineNow))}</dd></div>${mid}<div><dt>1차 목표</dt><dd>${fmt(w.r1)} <span class="chg u">(+${r1p.toFixed(1)}%)</span></dd></div></dl>
    <div class="tags">${tg.map(([c,t])=>`<span class="tg ${c}">${t}</span>`).join('')}</div>
  </a></li>`;
}
function watchCard(S){
  const m=S.sum,w=m.watch,cls=m.chg>=0?'u':'d',out=w.type==='out';
  if(w.kind==='tri')return triCard(S);
  const pill=out?`막 이탈 · ${w.ageB===0?'오늘':w.ageB+'일 전'}`:`이탈 임박 · 선 아래 ${w.dist.toFixed(1)}%`;
  const tg=[`접점 ${w.touches}개`,out?`이탈일 거래량 ${w.vrB.toFixed(1)}배`:`거래량 ${w.vrB.toFixed(1)}배`];
  if(out&&w.vrB>=2)tg.unshift('거래량 동반');
  return `<li><a class="card" href="#s-${S.id}" data-id="${S.id}">
    <div class="c-top"><div><b class="nm">${S.name}</b><span class="cd">${S.code} · ${S.market}</span><span class="cd num">${capTxt(S)}</span></div>
    <div class="px num"><b>${fmt(m.close)}</b><span class="chg ${cls}">${sgn(m.chg)}</span></div></div>
    <div class="c-mid"><span class="pill ${out?'brk':'near'}">${pill}</span>${spark(S)}</div>
    <dl class="c-stats num"><div><dt>추세선(오늘)</dt><dd>${fmt(Math.round(w.lineNow))}</dd></div><div><dt>${out?'선 위':'선까지'}</dt><dd>${out?'+':''}${Math.abs(w.dist).toFixed(1)}%</dd></div><div><dt>참고 손절</dt><dd>${w.refStop!=null?fmt(w.refStop)+'<small> 이탈 후 최저가</small>':'–'}</dd></div></dl>
    <div class="tags">${tg.map((t,i)=>`<span class="tg${out&&i===0&&w.vrB>=2?' good':''}">${t}</span>`).join('')}</div>
  </a></li>`;
}
function renderTiles(){
  if(strategy==='watch'){
    const L=STOCKS.filter(x=>x.sum.watch),n=k=>L.filter(x=>x.sum.watch.kind===k).length;
    $('tiles').innerHTML=`<div class="tile"><span>추세선 감시</span><b class="num">${n('tl')}</b></div><div class="tile zone"><span>삼각수렴</span><b class="num">${n('tri')}</b></div><div class="tile"><span>감시 합계</span><b class="num">${L.length}</b></div>`;
  }else if(strategy==='mung'){
    const n=s=>STOCKS.filter(x=>x.sum.status===s).length;
    $('tiles').innerHTML=`<div class="tile sq"><span>스퀴즈 중</span><b class="num">${n('sq')}</b></div><div class="tile brk"><span>박스 돌파</span><b class="num">${n('brk')}</b></div>`+(REAL?`<div class="tile zone"><span>매수 후보</span><b class="num">${STOCKS.filter(x=>x.sum.mg&&x.sum.mg.cand).length}</b></div>`:`<div class="tile"><span>관찰</span><b class="num">${n('watch')}</b></div>`);
  }else{
    const L=STOCKS.filter(x=>x.sum.pull),n=s=>L.filter(x=>x.sum.pull.state===s).length;
    $('tiles').innerHTML=`<div class="tile"><span>눌림 대기</span><b class="num">${n('wait')}</b></div><div class="tile brk"><span>눌림 진행 중</span><b class="num">${n('pull')}</b></div><div class="tile zone"><span>매수 구간</span><b class="num">${n('zone')}</b></div>`;
  }
}
function renderList(){
  const q=$('q').value.trim().toLowerCase(),sort=$('sort').value;
  const hit=S=>!q||S.name.toLowerCase().includes(q)||S.code.toLowerCase().includes(q);
  let list,key,draw1;
  if(strategy==='watch'){
    list=STOCKS.filter(S=>S.sum.watch&&(filter==='all'||(filter==='tri'?S.sum.watch.kind==='tri':S.sum.watch.type===filter))&&hit(S));
    const WP={out:w=>w.ageB,tbrk:w=>w.ageB+0.5,tnear:w=>100+w.dist,near:w=>100+w.dist+0.5,tform:w=>200+w.dist};
    key={prio:S=>WP[S.sum.watch.type](S.sum.watch),dist:S=>Math.abs(S.sum.watch.dist),vol:S=>-S.sum.watch.vrB,amt:S=>-(S.amt20||0),cap:S=>-(S.cap||0)};
    draw1=watchCard;
  }else if(strategy==='mung'){
    list=STOCKS.filter(S=>(!REAL||S.sum.status!=='watch')&&(filter==='all'||(filter==='ok'?(S.sum.mg&&S.sum.mg.ok):filter==='cand'?(S.sum.mg&&S.sum.mg.cand):S.sum.status===filter))&&hit(S));
    const prio={brk:0,sq:1,watch:2};
    key={prio:S=>(S.sum.mg&&S.sum.mg.cand?-5000:0)+prio[S.sum.status]*1000+(S.sum.status==='brk'?S.sum.brkAgo:-S.sum.sqDays),days:S=>-S.sum.sqDays,vol:S=>-S.sum.vr,room:S=>-room(S),risk:S=>S.sum.mg&&S.sum.mg.risk!=null?S.sum.mg.risk:999,amt:S=>-(S.amt20||0),cap:S=>-(S.cap||0)};
    draw1=card;
  }else{
    list=STOCKS.filter(S=>S.sum.pull&&(filter==='all'||(filter==='cand'?S.sum.pull.cand:filter==='new'?S.sum.pull.isNew:S.sum.pull.state===filter))&&hit(S));
    key={prio:S=>(S.sum.pull.out?5000:0)+(S.sum.pull.cand?-500:0)-S.sum.pull.score*10+S.sum.pull.d/100,near:S=>S.sum.pull.out?999:S.sum.pull.d,rr:S=>S.sum.pull.rr==null?999:-S.sum.pull.rr,amt:S=>-(S.amt20||0),cap:S=>-(S.cap||0)};
    draw1=pullCard;
  }
  list.sort((a,b)=>key[sort](a)-key[sort](b));
  $('cards').innerHTML=list.length?list.map(draw1).join(''):'<li class="empty">조건에 맞는 종목이 없어요</li>';
}
$('q').addEventListener('input',renderList);
$('sort').addEventListener('change',renderList);
$('filters').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  filter=b.dataset.f;
  document.querySelectorAll('#filters .chip').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
  renderList();
});
$('seg').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  strategy=b.dataset.s;
  document.querySelectorAll('#seg button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
  buildControls();renderTiles();renderList();
});

/* ---------- 상세 ---------- */
const LAYERS=[
  {k:'ma5',n:'5일',col:'#e5383b',on:true},{k:'ma10',n:'10일',col:'#fa8072',on:true},
  {k:'ma20',n:'20일',col:'#f08c00',on:true},{k:'ma56',n:'56일',col:'#8bc34a',on:true},
  {k:'ma112',n:'112일',col:'#2e9e4f',on:true},{k:'ma224',n:'224일',col:'#2f4fb3',on:true},
  {k:'tl',n:'추세선',col:'#8a63d2',on:true},{k:'bb',n:'볼린저밴드',col:'#8a94a3',on:true},{k:'box',n:'박스·목표가',col:'#c99700',on:true},{k:'dot',n:'스퀴즈 표시',col:'#e6128a',on:true},{k:'pb',n:'지지·매수구간',col:'#0b7a75',on:true},{k:'ichi',n:'일목 구름대',col:'#7a8f6a',on:false},{k:'fc',n:'예상선(참고)',col:'#0b7a75',on:false}
];
let cur=null,sel=null,selY=null;
function S0(){return cur&&cur.sum.pull}
function legendUI(){
  $('legend').innerHTML=LAYERS.slice(0,6).map(l=>`<span><i style="border-color:${l.col}"></i>${l.n}</span>`).join('')+(viewStrat()==='mung'?'<span><i style="border-color:var(--box)"></i>근거 박스</span>':viewStrat()==='pull'?'<span><b class="sw" style="background:var(--accent);opacity:.5"></b>매수 구간</span>':'')+(viewStrat()==='watch'?(cur.sum.watch.kind==='tri'?'<span><b class="sw" style="background:var(--ink)"></b>손절</span><span><b class="sw" style="background:var(--t1)"></b>1차</span><span><b class="sw" style="background:var(--t2)"></b>2차</span><span>(오른쪽 가격표 색)</span>':'<span><b class="sw" style="background:var(--ink)"></b>참고 손절</span><span>(오른쪽 가격표 색)</span>'):'<span><b class="sw" style="background:var(--ink)"></b>손절</span><span><b class="sw" style="background:var(--t1)"></b>1차</span><span><b class="sw" style="background:var(--t2)"></b>2차</span><span>(오른쪽 가격표 색)</span>')+(viewStrat()!=='mung'?(viewStrat()==='watch'&&cur.sum.watch.kind==='tri'?'<span><i style="border-color:#8a63d2"></i>삼각 위·아래선(○ 돌파일)</span>':'<span><i style="border-color:#8a63d2"></i>자동 추세선(○ 이탈일)</span>'):'')+(LAYERS.find(l=>l.k==='fc').on?'<span><i style="border-color:#0b7a75;border-top-style:dashed"></i>예상선(추세 연장·참고)</span>':'')+(LAYERS.find(l=>l.k==='ichi').on?'<span><i style="border-color:#8d4b3a"></i>기준선</span><span><b class="sw" style="background:#d9363e;opacity:.5"></b>양운</span><span><b class="sw" style="background:#2e9e4f;opacity:.5"></b>음운</span>':'');
}
const ONLY={box:'mung',dot:'mung',pb:'pull',tl:'watch'};
const lyOK=k=>!ONLY[k]||ONLY[k]===viewStrat();
function viewStrat(){return (strategy==='pull'&&cur&&cur.sum.pull)?'pull':(strategy==='watch'&&cur&&cur.sum.watch)?'watch':'mung'}
function layersUI(){
  $('layers').innerHTML=LAYERS.filter(l=>lyOK(l.k)).map(l=>`<button class="chip" data-k="${l.k}" aria-pressed="${l.on}">${l.n}</button>`).join('');
  legendUI();
}
$('layers').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const l=LAYERS.find(x=>x.k===b.dataset.k);l.on=!l.on;b.setAttribute('aria-pressed',String(l.on));if(l.k==='fc'&&l.on){OFF=0;clampView()}if(l.k==='ichi'){legendUI();if(sel!=null){clearCross()}}readout();draw();
});
const tok=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
let N=90,OFF=0;const EXTRA=3,PAD_R=54,PAD_L=4,PAD_T=8,MIN_N=20,MAX_N=180;
function clampView(){const len=cur?cur.bars.length:200;N=Math.max(MIN_N,Math.min(Math.min(MAX_N,len-60),Math.round(N)));OFF=Math.max(0,Math.min(len-N-1,Math.round(OFF)))}
function extraBars(){return LAYERS.find(l=>l.k==='ichi').on?26:(LAYERS.find(l=>l.k==='fc').on&&OFF===0?FC_N+2:EXTRA)}
const FC_N=10;
// 참고용 예상선: 최근 20일 종가 추세(회귀 기울기)를 이어 그린 선 + 최근 20일 일간 변동성(σ)으로 만든 ±1σ 범위. 예측이 아니라 '지금 추세가 계속될 때의 대략적 범위'
function fcalc(S){const b=S.bars,L=b.length;if(L<30)return null;const m=20,ys=[];for(let i=L-m;i<L;i++)ys.push(b[i].c);
  const mx=(m-1)/2,my=ys.reduce((a,c)=>a+c,0)/m;let sxy=0,sxx=0;ys.forEach((y,i)=>{sxy+=(i-mx)*(y-my);sxx+=(i-mx)*(i-mx)});const sl=sxy/sxx;
  const rt=[];for(let i=L-m+1;i<L;i++)rt.push(b[i].c/b[i-1].c-1);const mr=rt.reduce((a,c)=>a+c,0)/rt.length,sd=Math.sqrt(rt.reduce((a,c)=>a+(c-mr)*(c-mr),0)/rt.length);
  const c0=b[L-1].c,pts=[];for(let k=1;k<=FC_N;k++){const mid=Math.max(c0+sl*k,c0*.3),w=c0*sd*Math.sqrt(k);pts.push({k,mid,hi:mid+w,lo:Math.max(mid-w,1)})}return {c0,sl,sd,pts}}
function geom(cv){
  const W=cv.clientWidth,H=cv.clientHeight,volH=Math.round(H*.17),bottom=18,gap=10;
  return {W,H,volH,priceH:H-volH-bottom-gap-PAD_T,gap,bottom,step:(W-PAD_L-PAD_R)/(N+extraBars()),s:cur.bars.length-OFF-N};
}
function draw(){
  if(!cur)return;
  const cv=$('cv'),dpr=window.devicePixelRatio||1,G=geom(cv),{W,H,volH,priceH,gap,step,s}=G;
  if(!W)return;
  cv.width=W*dpr;cv.height=H*dpr;
  const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
  const S=cur,R=S.res,n=S.bars.length-OFF,on=k=>LAYERS.find(l=>l.k===k).on&&lyOK(k);
  const accent=tok('--accent'),ink=tok('--ink'),bgc=tok('--surface'),up=tok('--up'),dn=tok('--down'),mut=tok('--muted'),line=tok('--line'),sqc=tok('--sq'),boxc=tok('--box'),t1c=tok('--t1'),t2c=tok('--t2');
  const X=i=>PAD_L+(i-s+.5)*step;
  let lo=Infinity,hi=-Infinity;
  for(let i=s;i<n;i++){lo=Math.min(lo,S.bars[i].l);hi=Math.max(hi,S.bars[i].h)}
  const vis=R.boxes.filter(b=>b.start<n&&(b.end>=s||(b.breakout!=null&&b.breakout>=s)));
  if(on('box'))vis.forEach(b=>{lo=Math.min(lo,b.low);hi=Math.max(hi,b.high);if(b.breakout!=null&&b.breakout>=s&&b.breakout<n){hi=Math.max(hi,b.t1,b.t2)}});
  // 가격 범위: 증권플러스처럼 켜 둔 이평선·볼린저밴드·일목 선도 범위에 포함
  ['5','10','20','56','112','224'].forEach(m=>{if(on('ma'+m)){const a=R['ma'+m];for(let i=s;i<n;i++)if(a[i]!=null){lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i])}}});
  if(on('bb'))for(let i=s;i<n;i++)if(R.upper[i]!=null&&R.lower[i]!=null){hi=Math.max(hi,R.upper[i]);lo=Math.min(lo,R.lower[i])}
  if(on('ichi')){
    for(let i=s;i<n;i++)if(R.kijun[i]!=null){lo=Math.min(lo,R.kijun[i]);hi=Math.max(hi,R.kijun[i])}
    const lastI=S.bars.length-1,jE=Math.min(n-1+extraBars(),lastI+26);
    for(let j=s;j<=jE;j++){const k=j-26;if(k>=0&&k<=lastI&&R.senA[k]!=null&&R.senB[k]!=null){lo=Math.min(lo,R.senA[k],R.senB[k]);hi=Math.max(hi,R.senA[k],R.senB[k])}}
  }
  const fc=on('fc')&&OFF===0?fcalc(S):null;
  if(fc){fc.pts.forEach(p=>{hi=Math.max(hi,p.hi);lo=Math.min(lo,p.lo)})}
  const pbk=S.sum.pull&&on('pb')&&strategy==='pull'?S.sum.pull:null;
  if(pbk){lo=Math.min(lo,pbk.stop);hi=Math.max(hi,pbk.r1)}
  const wbk=S.sum.watch&&on('tl')&&strategy==='watch'?S.sum.watch:null;
  const wLine=wbk?wbk.ph+wbk.slope*(n-1-wbk.P):0;
  if(wbk){lo=Math.min(lo,wLine,wbk.refStop!=null?wbk.refStop:wLine,wbk.kind==='tri'?wbk.lowNow:wLine);hi=Math.max(hi,wLine);if(wbk.kind==='tri'&&wbk.type!=='tform')hi=Math.max(hi,wbk.r1)}
  lo=Math.max(lo,1);
  const fw=LOGSCALE?Math.log:(v=>v),fi=LOGSCALE?Math.exp:(v=>v);
  let flo=fw(lo),fhi=fw(hi);const padv=(fhi-flo)*.05;flo-=padv;fhi+=padv;lo=fi(flo);hi=fi(fhi);
  const Y=p=>PAD_T+(fhi-fw(Math.max(p,1e-9)))/(fhi-flo)*priceH;
  g.font='11px "Noto Sans KR",sans-serif';g.textBaseline='middle';
  // 격자 + 가격 축
  g.strokeStyle=line;g.lineWidth=1;g.fillStyle=mut;g.textAlign='left';const gridLbl=[];
  for(let k=0;k<=4;k++){const p=fi(flo+(fhi-flo)*k/4),y=Math.round(Y(p))+.5;g.beginPath();g.moveTo(PAD_L,y);g.lineTo(W-PAD_R,y);g.stroke();gridLbl.push({txt:fmt(p),y})}
  // 스퀴즈 배경
  if(on('dot')){g.fillStyle=sqc;g.globalAlpha=.1;for(let i=s;i<n;i++)if(R.sq[i])g.fillRect(X(i)-step/2,PAD_T,step,priceH);g.globalAlpha=1}
  // 볼린저밴드
  if(on('bb')){
    g.beginPath();let st=false;
    for(let i=s;i<n;i++){const x=X(i),y=Y(R.upper[i]);st?g.lineTo(x,y):g.moveTo(x,y);st=true}
    for(let i=n-1;i>=s;i--)g.lineTo(X(i),Y(R.lower[i]));
    g.closePath();g.fillStyle='#8a94a3';g.globalAlpha=.07;g.fill();g.globalAlpha=1;
    g.strokeStyle='#8a94a3';g.globalAlpha=.3;g.lineWidth=1;
    [R.upper,R.lower].forEach(a=>{g.beginPath();for(let i=s;i<n;i++){const x=X(i),y=Y(a[i]);i===s?g.moveTo(x,y):g.lineTo(x,y)}g.stroke()});g.globalAlpha=1;
  }
  // 일목균형표: 기준선 + 구름대(26봉 앞으로 이동), 연하게
  if(on('ichi')){
    g.save();g.beginPath();g.rect(PAD_L,PAD_T,W-PAD_L-PAD_R,priceH);g.clip();
    const last=S.bars.length-1,jEnd=Math.min(n-1+extraBars(),last+26);
    const cl=j=>{const k=j-26;return k>=0&&k<=last&&R.senA[k]!=null&&R.senB[k]!=null?[R.senA[k],R.senB[k]]:null};
    for(let j=s;j<jEnd;j++){
      const p=cl(j),q=cl(j+1);if(!p||!q)continue;
      g.beginPath();g.moveTo(X(j),Y(p[0]));g.lineTo(X(j+1)+.6,Y(q[0]));g.lineTo(X(j+1)+.6,Y(q[1]));g.lineTo(X(j),Y(p[1]));g.closePath();
      g.fillStyle=(p[0]+q[0])>=(p[1]+q[1])?'#d9363e':'#2e9e4f';g.globalAlpha=.10;g.fill();
    }
    g.globalAlpha=.3;g.lineWidth=1;
    [[0,'#d9363e'],[1,'#2e9e4f']].forEach(([w,col])=>{g.strokeStyle=col;g.beginPath();let st=false;
      for(let j=s;j<=jEnd;j++){const p=cl(j);if(!p){st=false;continue}const x=X(j),y=Y(p[w]);st?g.lineTo(x,y):g.moveTo(x,y);st=true}g.stroke()});
    g.globalAlpha=.65;g.strokeStyle='#8d4b3a';g.lineWidth=1.2;g.beginPath();let sk=false;
    for(let i=s;i<n;i++){if(R.kijun[i]==null)continue;const x=X(i),y=Y(R.kijun[i]);sk?g.lineTo(x,y):g.moveTo(x,y);sk=true}g.stroke();
    g.restore();g.globalAlpha=1;
  }
  // 박스 + 목표가
  if(on('box'))vis.forEach(b=>{
    const x1=X(Math.max(b.start,s))-step/2,endI=b.breakout==null&&!b.dead?n-1:Math.min(b.end,n-1),x2=Math.min(X(endI)+step/2,W-PAD_R);
    g.fillStyle=boxc;g.globalAlpha=.16;g.fillRect(x1,Y(b.high),x2-x1,Y(b.low)-Y(b.high));g.globalAlpha=1;
    g.strokeStyle=boxc;g.lineWidth=1.2;g.strokeRect(x1,Y(b.high),x2-x1,Y(b.low)-Y(b.high));
  });
  const tags=[];const addTag=(p,col)=>{if(p>=lo&&p<=hi)tags.push({y:Y(p),txt:fmt(p),col})};
  // 눌림목: 기준봉, 매수 구간, 손절선, 저항
  if(pbk){
    const xr=W-PAD_R,x0=Math.max(PAD_L,X(Math.max(pbk.bi,s))-step/2);
    if(pbk.bi>=s&&pbk.bi<n){g.fillStyle=boxc;g.globalAlpha=.14;g.fillRect(X(pbk.bi)-step/2,PAD_T,step,priceH);g.globalAlpha=1;
      g.fillStyle=boxc;g.textAlign='center';g.fillText('기준봉',Math.min(Math.max(X(pbk.bi),22),W-PAD_R-22),Math.max(Y(pbk.base.h)-9,PAD_T+6));g.textAlign='left'}
    {const tl=pbk.tl,xa=Math.max(tl.P,s),xb=n-1;
      if(xb>=s&&tl.P<n){g.save();g.beginPath();g.rect(PAD_L,PAD_T,W-PAD_L-PAD_R,priceH);g.clip();g.strokeStyle='#8a63d2';g.globalAlpha=.7;g.lineWidth=1.1;g.beginPath();g.moveTo(X(xa),Y(tl.ph+tl.slope*(xa-tl.P)));g.lineTo(X(xb),Y(tl.ph+tl.slope*(xb-tl.P)));g.stroke();g.restore();g.globalAlpha=1;
        if(tl.t>=s&&tl.t<n){g.save();g.strokeStyle='#8a63d2';g.fillStyle=bgc;g.lineWidth=1.6;g.beginPath();g.arc(X(tl.t),Y(S.bars[tl.t].c),4,0,7);g.fill();g.stroke();g.restore()}}}
    g.fillStyle=accent;g.globalAlpha=.16;g.fillRect(x0,Y(pbk.zoneHi),xr-x0,Y(pbk.zoneLo)-Y(pbk.zoneHi));g.globalAlpha=1;
    if(pbk.r2<=hi)addTag(pbk.r2,t2c);
    g.textAlign='left';
    addTag(pbk.stop,ink);addTag(pbk.r1,t1c);
    addTag(pbk.zoneHi,accent);
  }
  if(wbk){
    const tl=wbk,xa=Math.max(tl.P,s),xb=n-1;
    if(xb>=s&&tl.P<n){g.save();g.beginPath();g.rect(PAD_L,PAD_T,W-PAD_L-PAD_R,priceH);g.clip();
      if(tl.kind==='tri'){
        // 삼각형 안쪽을 연하게 칠하고(시작~끝), 위·아래선을 오른쪽 끝까지 그림
        const Uv=k=>tl.ph+tl.slope*(k-tl.P),Lv=k=>tl.lph+tl.lslope*(k-tl.lP),ea=Math.min(tl.e,n-1);
        if(ea>=s){const x1=Math.max(tl.P,s);g.beginPath();g.moveTo(X(x1),Y(Uv(x1)));g.lineTo(X(ea),Y(Uv(ea)));g.lineTo(X(ea),Y(Lv(ea)));g.lineTo(X(x1),Y(Lv(x1)));g.closePath();g.fillStyle='#8a63d2';g.globalAlpha=.08;g.fill()}
        g.globalAlpha=.85;g.strokeStyle='#8a63d2';g.lineWidth=1.2;
        g.beginPath();g.moveTo(X(xa),Y(Uv(xa)));g.lineTo(X(xb),Y(Uv(xb)));g.stroke();
        const xl=Math.max(tl.lP,s);g.beginPath();g.moveTo(X(xl),Y(Lv(xl)));g.lineTo(X(xb),Y(Lv(xb)));g.stroke();
      }else{
        g.strokeStyle='#8a63d2';g.globalAlpha=.8;g.lineWidth=1.2;g.beginPath();g.moveTo(X(xa),Y(tl.ph+tl.slope*(xa-tl.P)));g.lineTo(X(xb),Y(tl.ph+tl.slope*(xb-tl.P)));g.stroke();
      }
      g.restore();g.globalAlpha=1;
      if(tl.t>=s&&tl.t<n){g.save();g.strokeStyle='#8a63d2';g.fillStyle=bgc;g.lineWidth=1.6;g.beginPath();g.arc(X(tl.t),Y(S.bars[tl.t].c),4,0,7);g.fill();g.stroke();g.restore()}}
    g.textAlign='left';addTag(wLine,'#8a63d2');
    if(tl.kind==='tri'){addTag(tl.lowNow,'#8a63d2');if(tl.refStop!=null)addTag(tl.refStop,ink);if(tl.type!=='tform'){addTag(tl.r1,t1c);if(tl.r2!=null&&tl.r2<=hi)addTag(tl.r2,t2c)}}
    else if(wbk.refStop!=null)addTag(wbk.refStop,ink);
  }
  if(strategy==='mung'&&on('box')&&S.sum.mg&&!S.sum.mg.below)addTag(S.sum.mg.stop,ink);
  vis.forEach(b=>{if(!on('box'))return;if(b.breakout!=null&&b.breakout>=s&&b.breakout<n&&b===vis[vis.length-1]){addTag(b.t1,t1c);addTag(b.t2,t2c)}else if(b.breakout==null&&!b.dead&&b===vis[vis.length-1])addTag(b.high,boxc)});
  // 이동평균선 (가격창 밖으로 나가지 않게 잘라서 그림, 112·224일선은 얇고 흐리게)
  g.save();g.beginPath();g.rect(PAD_L,PAD_T,W-PAD_L-PAD_R,priceH);g.clip();
  LAYERS.slice(0,6).forEach(l=>{if(!l.on)return;const a=R[l.k],long=l.k==='ma112'||l.k==='ma224';
    g.strokeStyle=l.col;g.lineWidth=long?0.9:(l.k==='ma20'?2:1.3);g.globalAlpha=long?0.6:1;g.beginPath();let st=false;
    for(let i=s;i<n;i++){if(a[i]==null)continue;const x=X(i),y=Y(a[i]);st?g.lineTo(x,y):g.moveTo(x,y);st=true}g.stroke()});
  g.restore();g.globalAlpha=1;
  // 참고용 예상선 (점선 + ±1σ 범위)
  if(fc){g.save();g.beginPath();g.rect(PAD_L,PAD_T,W-PAD_L-PAD_R,priceH);g.clip();
    const x0=X(n-1),y0=Y(fc.c0);g.beginPath();g.moveTo(x0,y0);fc.pts.forEach(p=>g.lineTo(X(n-1+p.k),Y(p.hi)));for(let q=fc.pts.length-1;q>=0;q--){const p=fc.pts[q];g.lineTo(X(n-1+p.k),Y(p.lo))}g.closePath();
    g.fillStyle='#0b7a75';g.globalAlpha=.12;g.fill();g.globalAlpha=1;
    g.setLineDash([5,4]);g.strokeStyle='#0b7a75';g.lineWidth=1.6;g.beginPath();g.moveTo(x0,y0);fc.pts.forEach(p=>g.lineTo(X(n-1+p.k),Y(p.mid)));g.stroke();g.setLineDash([]);
    const e=fc.pts[fc.pts.length-1];g.fillStyle='#0b7a75';g.font='10px sans-serif';g.textAlign='right';g.fillText('참고용 ±1σ',X(n-1+e.k),Math.max(PAD_T+10,Y(e.hi)-4));g.restore()}
  // 캔들
  for(let i=s;i<n;i++){
    const b=S.bars[i],col=b.c>=b.o?up:dn,x=X(i),bw=Math.max(1,step*.66);
    g.strokeStyle=col;g.fillStyle=col;g.lineWidth=1;
    g.beginPath();g.moveTo(Math.round(x)+.5,Y(b.h));g.lineTo(Math.round(x)+.5,Y(b.l));g.stroke();
    const y1=Y(Math.max(b.o,b.c)),y2=Y(Math.min(b.o,b.c));g.fillRect(x-bw/2,y1,bw,Math.max(1,y2-y1));
  }
  if(on('dot')){g.fillStyle=sqc;for(let i=s;i<n;i++)if(R.sq[i]){g.beginPath();g.arc(X(i),Y(S.bars[i].l)+8,2.4,0,7);g.fill()}}
  // 거래량
  const vy0=PAD_T+priceH+gap;let vmax=0;for(let i=s;i<n;i++)vmax=Math.max(vmax,S.bars[i].v,R.vAvg[i]||0);
  const VY=v=>vy0+volH-v/vmax*volH;
  for(let i=s;i<n;i++){const b=S.bars[i];g.fillStyle=b.c>=b.o?up:dn;g.globalAlpha=.55;const bw=Math.max(1,step*.66);g.fillRect(X(i)-bw/2,VY(b.v),bw,vy0+volH-VY(b.v));g.globalAlpha=1}
  g.strokeStyle='#f08c00';g.lineWidth=1.4;g.beginPath();let st2=false;
  for(let i=s;i<n;i++){if(R.vAvg[i]==null)continue;const x=X(i),y=VY(R.vAvg[i]);st2?g.lineTo(x,y):g.moveTo(x,y);st2=true}g.stroke();
  g.fillStyle=mut;g.textAlign='left';g.fillText('거래량',W-PAD_R+6,vy0+8);g.fillText('20일 평균',W-PAD_R+6,vy0+22);
  // 날짜
  g.textAlign='center';for(let k=0;k<5;k++){const i=s+Math.round((N-1)*k/4);g.fillText(S.dates[i],X(i),H-8)}
  // 오른쪽 가격표: 목표가·손절가·현재가
  addTag(S.bars[n-1].c,S.bars[n-1].c>=S.bars[n-1].o?up:dn);
  tags.sort((a,b)=>a.y-b.y);let lastY=-99;
  g.textAlign='left';g.textBaseline='middle';
  tags.forEach(t=>{if(t.y-lastY<16)t.y=lastY+16;lastY=t.y;g.fillStyle=t.col;g.fillRect(W-PAD_R+2,t.y-8,PAD_R-3,16);g.fillStyle=t.col===ink?bgc:'#fff';g.fillText(t.txt,W-PAD_R+5,t.y)});
  g.fillStyle=mut;gridLbl.forEach(l=>{if(!tags.some(t=>Math.abs(t.y-l.y)<10))g.fillText(l.txt,W-PAD_R+6,l.y)});
  // 선택선
  if(sel!=null&&selY!=null){
    const cx=Math.round(X(sel))+.5,cy=Math.round(Math.max(PAD_T,Math.min(vy0+volH,selY)))+.5;
    g.setLineDash([]);g.strokeStyle=ink;g.globalAlpha=.6;g.lineWidth=1;
    g.beginPath();g.moveTo(cx,PAD_T);g.lineTo(cx,vy0+volH);g.moveTo(PAD_L,cy);g.lineTo(W-PAD_R,cy);g.stroke();g.globalAlpha=1;
    let lab=null;
    if(cy<=PAD_T+priceH)lab=fmt(fi(fhi-(cy-PAD_T)/priceH*(fhi-flo)));
    else if(cy>=vy0)lab=fmt(vmax*(vy0+volH-cy)/volH);
    g.textBaseline='middle';
    if(lab){g.fillStyle=ink;g.fillRect(W-PAD_R+2,cy-8,PAD_R-3,16);g.fillStyle=bgc;g.textAlign='left';g.fillText(lab,W-PAD_R+5,cy)}
    const dt=S.full[sel],dw=g.measureText(dt).width+14;
    const dx=Math.max(1,Math.min(W-PAD_R-dw,cx-dw/2));
    g.fillStyle=ink;g.fillRect(dx,H-17,dw,16);g.fillStyle=bgc;g.textAlign='center';g.fillText(dt,dx+dw/2,H-9);g.textAlign='left';
  }
}
function bottomPad(){return 18}
function readout(){
  const S=cur,i=sel==null?S.bars.length-1:sel,b=S.bars[i],r=S.res.vRatio[i];
  $('maline').innerHTML=LAYERS.slice(0,4).filter(l=>l.on).map(l=>{const v=S.res[l.k][i];return `<span><i class="dot" style="background:${l.col}"></i>${l.n} ${v==null?'-':fmt(v)}</span>`}).join('');
  $('readout').textContent=`${S.dates[i]}  시 ${fmt(b.o)}  고 ${fmt(b.h)}  저 ${fmt(b.l)}  종 ${fmt(b.c)}  거래량 ${fmt(b.v)}${r?` (${r.toFixed(1)}배)`:''}`;
}
function pickXY(px,py){
  const G=geom($('cv')),i=Math.floor((px-PAD_L)/G.step)+G.s;
  sel=Math.max(G.s,Math.min(G.s+N-1,i));selY=Math.max(0,Math.min(G.H,py));readout();touchMode();draw();
}
function pick(e){const r=$('cv').getBoundingClientRect();pickXY(e.clientX-r.left,e.clientY-r.top)}
/* 확대·이동: 버튼, 두 손가락 벌리기, 가로 드래그, 마우스 휠 */
const ptrs=new Map();let gesture=null;
function setView(n,o){N=n;OFF=o;clampView();draw()}
function zoom(f){const mid=OFF+N/2;const nn=Math.round(N*f);const no=mid-nn/2+0;setView(nn,no<0?0:no)}
function touchMode(){$('cv').style.touchAction=sel!=null?'none':'pan-y'}
function clearCross(){sel=null;selY=null;readout();touchMode()}
$('cv').addEventListener('pointerdown',e=>{
  $('cv').setPointerCapture&&$('cv').setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===2){const [a,b]=[...ptrs.values()];gesture={type:'pinch',d:Math.hypot(a.x-b.x,a.y-b.y),n:N};clearCross();draw()}
  else if(ptrs.size===1){const G=geom($('cv'));
    gesture={type:'one',x:e.clientX,y:e.clientY,off:OFF,moved:false,cross:sel!=null,cx:sel!=null?PAD_L+(sel-G.s+.5)*G.step:0,cy:selY}}
});
$('cv').addEventListener('pointermove',e=>{
  if(!ptrs.has(e.pointerId))return;
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(gesture&&gesture.type==='pinch'&&ptrs.size===2){
    const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);
    if(gesture.d>10){const mid=OFF+N/2;N=gesture.n*gesture.d/d;const nn=Math.round(N);OFF=mid-nn/2;clampView();draw()}
  }else if(gesture&&gesture.type==='one'){
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    if(!gesture.moved&&Math.hypot(dx,dy)>6)gesture.moved=true;
    if(!gesture.moved)return;
    if(gesture.cross)pickXY(gesture.cx+dx,gesture.cy+dy);       // 십자선이 있으면 손가락이 움직인 만큼만 십자선을 이동(손가락 밑으로 오지 않음)
    else{OFF=gesture.off+dx/geom($('cv')).step;clampView();draw()} // 없으면 차트를 이동
  }
});
function endPtr(e,cancel){
  const g=gesture;ptrs.delete(e.pointerId);
  if(ptrs.size===0){
    if(!cancel&&g&&g.type==='one'&&!g.moved){
      if(g.cross){clearCross();draw()}   // 십자선이 있을 때 다시 터치하면 사라짐
      else pick(e);                      // 없을 때 터치하면 생김
    }
    gesture=null;
  }else if(ptrs.size===1){const p=[...ptrs.values()][0];gesture={type:'one',x:p.x,y:p.y,off:OFF,moved:true,cross:false}}
}
$('cv').addEventListener('pointerup',e=>endPtr(e,false));
$('cv').addEventListener('pointercancel',e=>endPtr(e,true));
$('cv').addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.15:0.87)},{passive:false});
$('zoombar').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const a=b.dataset.z;
  if(a==='in')zoom(0.75);else if(a==='out')zoom(1.35);
  else if(a==='left')setView(N,OFF+Math.max(3,Math.round(N/4)));
  else if(a==='right')setView(N,OFF-Math.max(3,Math.round(N/4)));
  else if(a==='scale'){LOGSCALE=!LOGSCALE;try{localStorage.setItem('scale',LOGSCALE?'log':'lin')}catch(e){}b.textContent=LOGSCALE?'눈금: 로그':'눈금: 선형'}
  else if(a==='tall'){const t=$('cv').classList.toggle('tall');b.textContent=t?'↕ 작게':'↕ 크게';if(t)setTimeout(()=>$('cv').scrollIntoView({block:'center',behavior:'smooth'}),30)}
  else setView(+a,0);
  sel=null;selY=null;readout();touchMode();draw();
});

function kv(label,val,sub,c){return `<div class="kv ${c||''}"><span>${label}</span><b class="num">${val}</b> ${sub?`<small class="num">${sub}</small>`:''}</div>`}
function renderDetail(S){
  const m=S.sum,i=S.bars.length-1,R=S.res,mg=m.mg;
  const showPull=strategy==='pull'&&!!m.pull,showWatch=strategy==='watch'&&!!m.watch;
  $('mung-panel').hidden=showPull||showWatch;$('mung-checks').hidden=showPull||showWatch;
  $('ttl').textContent='종목 상세';
  $('d-name').textContent=S.name;$('d-code').textContent=`${S.code} · ${S.market}`;$('d-meta').textContent=capTxt(S);
  $('d-px').textContent=fmt(m.close);const c=$('d-chg');c.textContent=sgn(m.chg);c.className='chg num '+(m.chg>=0?'u':'d');
  let sum='';
  if(m.status==='sq')sum=`스퀴즈 ${m.sqDays}일째입니다. 볼린저밴드 폭이 최근 120일 중 하위 ${Math.max(1,Math.round(m.rank))}% 구간이고, 종가가 20일선과 ${m.dev.toFixed(1)}% 이내로 붙어 있어요. 박스 ${fmt(m.box.low)}~${fmt(m.box.high)} 상단을 종가로 넘으면 1차 ${fmt(m.t1)}, 2차 ${fmt(m.t2)}이 목표가로 잡혀요.`;
  else if(m.status==='brk')sum=`${m.brkAgo===0?'어제 종가 기준 오늘':m.brkAgo+'일 전'} 박스 상단 ${fmt(m.box.high)}을 종가로 돌파했어요. 현재 거래량은 20일 평균의 ${m.vr.toFixed(1)}배입니다. 1차 목표 ${fmt(m.t1)}까지 ${mg&&mg.hit1?'이미 달성했고':room(S).toFixed(1)+'% 남았고'}, 2차 목표는 ${fmt(m.t2)}${mg&&mg.hit2?'까지도 달성했어요':'이에요'}.`;
  else sum=`지금은 스퀴즈 조건에 해당하지 않아요. 밴드폭은 최근 120일 중 하위 ${Math.round(m.rank)}%, 종가와 20일선 이격은 ${m.dev.toFixed(1)}%입니다.${m.box?` 진행 중인 박스 ${fmt(m.box.low)}~${fmt(m.box.high)}을 지켜볼 수 있어요.`:''}`;
  $('d-sum').textContent=sum;
  
  $('d-kv').innerHTML=
    kv('손절가',mg?fmt(mg.stop):'–',mg?mg.src:'')+
    kv('손절폭',mg?(mg.below?'이탈':mg.risk.toFixed(1)+'%'):'–',mg&&!mg.below?(mg.risk<1?'너무 가까움':mg.ok?'양호':'넓음'):'')+
    kv('매수 상한(손절폭 5%)',mg?fmt(mg.buyMax):'–',mg?'이하에서 매수':'')+
    kv('손익비',mg&&mg.rr!=null?mg.rr.toFixed(1)+' : 1':'–',mg?(mg.rrBase+' 목표 기준'):'')+
    kv('박스 하단',m.box?fmt(m.box.low):'–')+kv('박스 상단(돌파선)',m.box?fmt(m.box.high):'–')+
    kv('1차 목표',m.t1?fmt(m.t1):'–',mg&&mg.hit1?'달성':m.t1?`${room(S)>=0?'+':''}${room(S).toFixed(1)}%`:'','t1')+
    kv('2차 목표',m.t2?fmt(m.t2):'–',mg&&mg.hit2?'달성':m.t2?`${pct(m.t2,m.close)>=0?'+':''}${pct(m.t2,m.close).toFixed(1)}%`:'','t2')+
    kv('박스 안 위치',mg&&mg.boxPos!=null?posText(mg.boxPos).replace('박스 안 ',''):'–','하단 0% ~ 상단 100%')+
    kv('거래량(20일 평균 대비)',m.vr.toFixed(1)+'배');
  const ck=(label,ok,val)=>`<li><span>${label}</span><span class="${ok?'ok':'no'} num">${ok?'충족':'미충족'} · ${val}</span></li>`;
  const brkOn=m.status==='brk';
  $('d-checks').innerHTML=
    ck('밴드폭 하위 20% 이내',m.rank<=20,`하위 ${Math.round(m.rank)}%`)+
    ck('종가가 20일선 2% 이내',m.dev<=2,m.dev.toFixed(1)+'%')+
    ck('박스 상단 종가 돌파',brkOn,brkOn?(m.brkAgo===0?'오늘':m.brkAgo+'일 전'):'대기')+
    ck('돌파 시 거래량 20일 평균 이상',m.vr>=1,m.vr.toFixed(1)+'배')+
    ck('손절폭 5% 이내',!!(mg&&mg.ok),mg&&!mg.below?mg.risk.toFixed(1)+'%':'–')+
    ck('손익비 2:1 이상',!!(mg&&mg.rr!=null&&mg.rr>=2),mg&&mg.rr!=null?mg.rr.toFixed(1)+' : 1':'–')+
    ck('매수 후보 (스퀴즈·돌파 + 손절폭 5%/손익비 2:1)',!!(mg&&mg.cand),'')+
    ck('종가가 56일선 위',m.close>m.ma56,fmt(m.ma56));
  renderPull(S);renderWatch(S);
  sel=null;selY=null;touchMode();cur=S;N=90;OFF=0;clampView();readout();
}

function renderWatch(S){
  const w=S.sum.watch,panel=$('watch-panel');
  if(!w||strategy!=='watch'){panel.hidden=true;return}
  panel.hidden=false;const m=S.sum,out=w.type==='out';
  if(w.kind==='tri'){renderTri(S,w);return}
  const lineNow=Math.round(w.lineNow);
  $('w-sum').textContent=out
    ?`${S.dates[w.P]} 고점부터 이어진 하락추세선(고점 ${w.touches}개 연결)을 ${S.dates[w.t]}에 종가로 넘었어요(${w.ageB===0?'오늘':w.ageB+'거래일 전'}). 이탈일 거래량은 20일 평균의 ${w.vrB.toFixed(1)}배이고, 지금은 선 위 ${w.dist.toFixed(1)}%에 있어요. 아직 거래량 급증 양봉(기준봉)은 나오지 않아서 감시 대상이에요. 기준봉이 나오면 눌림목 탭으로 넘어가요.`
    :`${S.dates[w.P]} 고점부터 이어진 하락추세선(고점 ${w.touches}개 연결)에 가까워졌어요. 현재가는 선(${fmt(lineNow)}) 아래 ${w.dist.toFixed(1)}%이고, 종가로 선을 0.5% 넘게 올라서면 이탈로 봅니다.`;
  $('w-kv').innerHTML=
    kv('추세선(오늘 값)',fmt(lineNow),'접점 '+w.touches+'개')+
    kv(out?'선 대비':'선까지 거리',(out?'+':'-')+Math.abs(w.dist).toFixed(1)+'%',out?'선 위':'선 아래')+
    kv('이탈일',out?S.dates[w.t]:'아직',out?(w.ageB===0?'오늘':w.ageB+'거래일 전'):'')+
    kv(out?'이탈일 거래량':'오늘 거래량',w.vrB.toFixed(1)+'배','20일 평균 대비')+
    kv('참고 손절',w.refStop!=null?fmt(w.refStop):'–',w.refStop!=null?'이탈 후 최저가 · 손절폭 '+w.risk.toFixed(1)+'%':'이탈 전이라 없음')+
    kv('하락 깊이','-'+w.depth.toFixed(0)+'%','고점 대비');
  const ck=(label,ok,val)=>`<li><span>${label}</span><span class="${ok?'ok':'no'} num">${ok?'충족':'미충족'} · ${val}</span></li>`;
  $('w-checks').innerHTML=
    ck('하락추세선(스윙 고점 2개 이상 연결)',true,w.touches+'개 접점')+
    ck(out?'종가가 선 위(이탈 후 5거래일 이내)':'선 아래 3% 이내',true,out?'+'+w.dist.toFixed(1)+'%':w.dist.toFixed(1)+'%')+
    ck('하락 깊이 25% 이상',w.depth>=25,'-'+w.depth.toFixed(0)+'%')+
    ck('112일선·224일선 아래',true,w.m112!=null?fmt(Math.round(w.m112))+' / '+fmt(Math.round(w.m224)):'–')+
    ck('거래량 동반(이탈일 2배 이상)',out&&w.vrB>=2,w.vrB.toFixed(1)+'배')+
    ck('기준봉 발생(눌림목 탭으로 이동)',false,'아직 없음');
}
function renderTri(S,w){
  const m=S.sum,brk=w.type==='tbrk',r1p=(w.r1-m.close)/m.close*100,r2p=w.r2!=null?(w.r2-m.close)/m.close*100:null;
  const head=`${S.dates[w.P]} 고점에서 시작한 ${w.shape} 삼각수렴이에요. 시작 고점은 그 전 60일 최저가보다 ${w.rise.toFixed(0)}% 높고, ${w.span}거래일 동안 위선(접점 ${w.touches}개)과 아래선(접점 ${w.ltouches}개)이 시작 폭의 ${(w.narrow*100).toFixed(0)}%까지 좁혀졌어요. `;
  const vol=w.volDown?'수렴 구간 뒤쪽 거래량은 앞쪽의 '+(w.vc*100).toFixed(0)+'%로 줄었어요. ':'';
  const tail=brk
    ?`${S.dates[w.t]}에 위선을 종가로 넘었어요(${w.ageB===0?'오늘':w.ageB+'거래일 전'}). 돌파일 거래량은 20일 평균의 ${w.vrB.toFixed(1)}배예요. 손절은 돌파봉 저가 ${fmt(w.refStop)}${w.risk!=null?`(손절폭 ${w.risk.toFixed(1)}%${w.risk>5?', 5% 넘음':''})`:'(종가가 이미 그 아래)'}이고, 1차 목표 ${fmt(w.r1)}(${w.r1Src}, +${r1p.toFixed(1)}%)${w.rr!=null?`까지 손익비는 ${w.rr.toFixed(1)} : 1이에요.`:'예요.'}`
    :`현재가는 위선(오늘 ${fmt(Math.round(w.lineNow))}) 아래 ${w.dist.toFixed(1)}%에 있어요. 종가로 위선을 0.5% 넘게 올라서면 돌파로 보고, 아래선(오늘 ${fmt(Math.round(w.lowNow))})을 종가로 깨면 감시에서 빠져요. 돌파하면 1차 목표는 ${fmt(w.r1)}(${w.r1Src}, +${r1p.toFixed(1)}%)이에요.${w.shape==='하락형'?' 하락형은 아래로 이탈하는 경우도 많아서 종가 돌파를 확인한 뒤에 판단하세요.':''}`;
  $('w-sum').textContent=head+vol+tail;
  $('w-kv').innerHTML=
    kv('위선(오늘 값)',fmt(Math.round(w.lineNow)),'접점 '+w.touches+'개')+
    kv('아래선(오늘 값)',fmt(Math.round(w.lowNow)),'접점 '+w.ltouches+'개')+
    kv(brk?'위선 대비':'위선까지 거리',(brk?'+':'-')+Math.abs(w.dist).toFixed(1)+'%',brk?'선 위':'선 아래')+
    kv('모양',w.shape,w.span+'거래일')+
    kv(brk?'손절(돌파봉 저가)':'손절(돌파 후)',brk?fmt(w.refStop):'돌파봉 저가',brk&&w.risk!=null?'손절폭 '+w.risk.toFixed(1)+'%':'')+
    kv('손익비',w.rr!=null?w.rr.toFixed(1)+' : 1':'–','1차 목표 기준')+
    kv('1차 목표',fmt(w.r1),w.r1Src+' · +'+r1p.toFixed(1)+'%','t1')+
    kv('2차 목표',w.r2!=null?fmt(w.r2):'–',w.r2!=null?w.r2Src+' · +'+r2p.toFixed(1)+'%':'','t2')+
    kv('1차 상승',`+${w.rise.toFixed(0)}%`,'직전 60일 최저가 대비')+
    kv(brk?'돌파일 거래량':'오늘 거래량',w.vrB.toFixed(1)+'배','20일 평균 대비');
  const ck=(label,ok,val)=>`<li><span>${label}</span><span class="${ok?'ok':'no'} num">${ok?'충족':'미충족'} · ${val}</span></li>`;
  $('w-checks').innerHTML=
    ck('1차 상승 30% 이상(시작 고점 vs 직전 60일 최저가)',w.rise>=30,'+'+w.rise.toFixed(0)+'%')+
    ck('위선(수평·하락) 접점 2개 이상',w.touches>=2,w.touches+'개')+
    ck('아래선(수평·상승) 접점 2개 이상',w.ltouches>=2,w.ltouches+'개')+
    ck('수렴 기간 15~60거래일',w.span>=15&&w.span<=60,w.span+'거래일')+
    ck('폭이 시작의 60% 이하로 좁아짐',w.narrow<=0.6,(w.narrow*100).toFixed(0)+'%')+
    ck('현재가가 112일선 위',m.close>w.m112,fmt(Math.round(w.m112)))+
    ck('수렴 구간 거래량 감소(뒤쪽/앞쪽 80% 이하)',w.volDown,(w.vc*100).toFixed(0)+'%')+
    ck('위선 종가 돌파(0.5% 이상)',brk,brk?(w.ageB===0?'오늘':w.ageB+'일 전'):'대기')+
    ck('돌파 거래량 20일 평균 2배 이상',brk&&w.vrB>=2,brk?w.vrB.toFixed(1)+'배':'–')+
    ck('손절폭 5% 이내',brk&&w.risk!=null&&w.risk<=5,w.risk!=null?w.risk.toFixed(1)+'%':'–')+
    ck('손익비 2:1 이상',w.rr!=null&&w.rr>=2,w.rr!=null?w.rr.toFixed(1)+' : 1':'–')+
    ck('매수 후보 (돌파 + 손절폭 5%/손익비 2:1)',w.cand,'');
}
function renderPull(S){
  const p=S.sum.pull,panel=$('pull-panel');
  if(!p||strategy!=='pull'){panel.hidden=true;return}
  panel.hidden=false;const m=S.sum;
  const r1p=(p.r1-m.close)/m.close*100,r2p=(p.r2-m.close)/m.close*100;
  const sig=[];if(p.volAvgDown)sig.push('최근 3일 평균 거래량이 그 앞 3일보다 적고');if(p.bodyShrink)sig.push('캔들 몸통이 작아지고 있고');
  const stage={out:'종가가 기준봉 시가(손절선) 아래로 마감해서 손절가 이탈 상태예요. 지금은 매수 대상이 아니고, 시가 위로 다시 올라오는지만 지켜보세요.',wait:p.isNew?'기준봉이 막 나온 상태라 눌림을 기다리는 단계예요.':'아직 손절선에서 많이 떨어져 있어 눌림을 기다리는 단계예요.',pull:'눌림이 진행 중이고 아직 매수 구간 위예요.',zone:'손절선 위 5% 이내, 매수 구간에 들어왔어요.'}[p.state];
  $('p-sum').textContent=`${S.dates[p.tl.t]}에 하락추세선을 종가로 넘었고, ${p.gap===0?'같은 날':p.gap+'거래일 뒤인 '+S.dates[p.bi]+'에'} 거래량이 20일 평균의 ${p.vr.toFixed(1)}배인 양봉(변동폭 ${p.range.toFixed(1)}%)이 나와 기준봉으로 봤어요. 손절선은 ${fmt(p.stop)}(${p.stopSrc})이고 현재가는 그 ${p.out?'아래 '+Math.abs(p.d).toFixed(1):'위 '+p.d.toFixed(1)}%예요. ${stage} ${sig.length?sig.join(' ')+' 매도세가 줄어드는 모양이에요. ':''}1차 저항은 ${fmt(p.r1)}(${p.r1Src}, +${r1p.toFixed(1)}%)${p.out?'이에요.':'이고, 손익비는 '+p.rr.toFixed(1)+' : 1이에요.'}`;
  $('p-kv').innerHTML=
    kv('손절선',fmt(p.stop),p.stopSrc)+kv(p.out?'손절선 대비':'손절 시 손실',p.out?p.d.toFixed(1)+'%':p.loss.toFixed(1)+'%',p.out?'종가 이탈':'현재가 기준')+
    kv('매수 구간(손절선 +3~5%)',fmt(p.zoneLo)+'~'+fmt(p.zoneHi))+kv('손익비',rrTxt(p),'1차 저항 기준')+
    kv('1차 저항',fmt(p.r1),'+'+r1p.toFixed(1)+'%','t1')+kv('2차 목표',fmt(p.r2),p.r2Src+' · +'+r2p.toFixed(1)+'%','t2');
  const ck=(label,ok,val)=>`<li><span>${label}</span><span class="${ok?'ok':'no'} num">${ok?'충족':'미충족'} · ${val}</span></li>`;
  $('p-checks').innerHTML=
    ck('하락추세선 이탈 후 기준봉',true,'고점 '+p.tl.touches+'개 연결선 · 이탈 '+S.dates[p.tl.t]+' → '+(p.gap===0?'당일':p.gap+'거래일 뒤')+' 기준봉')+
    ck('기준봉 직전 종가가 112·224일선 아래',true,fmt(p.pc)+' < '+fmt(p.m112)+' / '+fmt(p.m224))+
    ck('기준봉 거래량 20일 평균의 2.5배 이상',p.vr>=2.5,p.vr.toFixed(1)+'배')+
    ck('기준봉 변동폭(고가−저가) 6% 이상',p.range>=6,p.range.toFixed(1)+'%')+
    ck('기준봉이 최근 40거래일 이내',true,p.age+'거래일 전')+
    ck('기준봉 이전 하락폭',true,'고점 대비 -'+p.dd.toFixed(0)+'%')+
    ck('손절선 위 5% 이내(매수 구간)',p.state==='zone',p.out?'손절선 이탈':p.d.toFixed(1)+'%')+
    ck('매수 후보 (매수 구간 + 손익비 2:1 이상)',p.cand,rrTxt(p))+
    ck('최근 거래량 감소(3일 평균 비교)',p.volAvgDown,'기준봉 대비 '+(p.dry*100).toFixed(0)+'%')+
    ck('캔들 몸통 축소',p.bodyShrink,p.bodyShrink?'작아지는 중':'아직')+
    ck('지지선 겹침(기준봉 시가·눌림 저가)',p.conf.includes('지지선 겹침'),'')+
    ck('과거 매물대와 일치',p.conf.includes('과거 매물대'),'')+
    ck('손익비 2 : 1 이상',p.rr!=null&&p.rr>=2,rrTxt(p));
}
let shown=null,listScroll=0;
function showDetailView(S){
  cur=S;try{layersUI()}catch(e){}
  try{listScroll=window.scrollY||0}catch(e){}
  $('view-list').hidden=true;$('view-detail').hidden=false;cur=S;renderDetail(S);
  try{window.scrollTo(0,0)}catch(e){}
  requestAnimationFrame(draw);
}
function showListView(){
  $('view-list').hidden=false;$('view-detail').hidden=true;$('ttl').textContent='멍두 스크리너';cur=null;
  try{window.scrollTo(0,listScroll)}catch(e){}
}
function openId(id){
  const S=STOCKS.find(x=>x.id===id);if(!S)return;
  shown=id;showDetailView(S);
  try{location.hash='s-'+id}catch(e){}
}
function closeDetail(){
  shown=null;showListView();
  try{if(location.hash)history.replaceState(null,'',location.pathname+location.search)}catch(e){try{location.hash=''}catch(e2){}}
}
function route(){
  const mt=/^#s-(\d+)$/.exec(location.hash),S=mt&&STOCKS.find(x=>x.id===+mt[1]);
  if(S){if(shown!==S.id){shown=S.id;showDetailView(S)}}
  else if(shown!==null){shown=null;showListView()}
}
$('cards').addEventListener('click',e=>{
  const c=e.target.closest('a.card');if(!c)return;
  e.preventDefault();openId(+c.dataset.id);
});
$('back').addEventListener('click',closeDetail);
window.addEventListener('hashchange',route);
window.addEventListener('resize',draw);
if(window.matchMedia)matchMedia('(prefers-color-scheme: dark)').addEventListener('change',draw);
new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});

layersUI();buildControls();renderTiles();renderList();route();
})();
