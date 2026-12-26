"use strict";
// Exercise gallery and Auto Bot strategies using mocked orders only.
const fs = require('fs'), path = require('path');
const {JSDOM, VirtualConsole} = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
class FakeSocket { constructor(){this.readyState=0;setTimeout(()=>{this.readyState=1;this.onopen?.()},0)} send(){} close(){this.readyState=3} }
const errors=[]; const vc=new VirtualConsole(); vc.on('jsdomError',e=>{if(!e.message.includes('HTMLCanvasElement'))errors.push(e.message)});vc.on('error',(...e)=>errors.push(e.join(' ')));
const dom=new JSDOM(html,{url:'http://localhost/?app=1',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){w.WebSocket=FakeSocket;w.scrollTo=()=>{};w.fetch=()=>Promise.reject(Error('disabled'))}});
const w=dom.window, ev=code=>w.eval(code), sleep=ms=>new Promise(r=>setTimeout(r,ms));
let passed=0,failed=0; const check=(name,ok)=>{if(ok){passed++;console.log('  PASS '+name)}else{failed++;console.log('  FAIL '+name)}};
async function waitFor(fn){for(let i=0;i<200;i++){if(fn())return true;await sleep(10)}return false}
(async()=>{
 await sleep(100);
 ev(`state.auth={loginid:'VRTC_TEST',is_virtual:true};state.token='test';state.accountType='demo';state.balance=1000;state.currency='USD';socket.status='open';marketIsTradable=()=>true;Markets.ensure=()=>Promise.resolve();socket.forget=()=>{};scheduleProposal=()=>{};
 window.reqs=[];window.nextId=100;socket.request=async req=>{reqs.push(req);if(req.proposal)return {proposal:{id:'quote',ask_price:Number(req.amount),payout:Number(req.amount)*1.9}};if(req.buy)return {buy:{contract_id:++nextId,buy_price:req.price,payout:req.price*1.9}};return {}};socket.stream=(key,req,fn)=>{window.watch=fn;return Promise.resolve()};`);
 // An edited canvas stake must override older Setup values, survive selection and reach a real request.
 ev(`openFreeBot('matchbot');DBots.applyEdit('market','R_50'); document.getElementById('dbotsStake').value='1';document.getElementById('dbotsStake').dispatchEvent(new Event('change')); DBots.applyEdit('stake',10); window.matchId=DBots.selectedId;`);
 check('canvas stake overrides a previously saved setup stake everywhere',ev(`Number(dbotsStake.value)===10 && DBots.moneyFor(matchId).stake===10 && DBots.cfg.vars.Stake===10 && DBots.editModel().stake.value===10 && document.getElementById('blkStake').textContent.includes('10')`));
 ev(`DBots.select(matchId); DBots.save(); DBots.load(); DBots.loadMoneyStore(); DBots.select(matchId);`);
 check('canvas stake survives reload and reselection',ev(`Number(dbotsStake.value)===10 && DBots.moneyFor(matchId).stake===10 && DBots.cfg.vars.Stake===10`));
 ev(`state.market='R_50';let b=Markets.buf('R_50');b.live=true;b.primed=true;window.reqs=[];runSignalBot({def:{type:'DIGITMATCH',barrier:7,label:'Matches 7'},entry:true},null)`);
 await waitFor(()=>ev('DBots.pending != null'));
 check('Matches first proposal and buy use the edited stake and entry digit',ev(`reqs[0].contract_type==='DIGITMATCH' && reqs[0].barrier==='7' && reqs[0].amount==='10.00' && reqs[1].price===10`));
 ev(`DBots.stop('test');watch({proposal_open_contract:{contract_id:DBots.pending,is_sold:1,profit:0,buy_price:10,payout:10}})`);
 ev(`document.getElementById('dbotsStake').value='6';document.getElementById('dbotsStake').dispatchEvent(new Event('change'));`);
 check('setup stake updates the value displayed on the canvas',ev(`DBots.moneyFor(matchId).stake===6 && DBots.editModel().stake.value===6 && document.getElementById('blkStake').textContent.includes('6')`));
 // Every signal executor must wait for an explicit matching signal and match its description.
 for(const [kind,type,digit] of [['overunder','DIGITUNDER',4],['evenodd','DIGITODD',null],['matches','DIGITDIFF',8],['matchbot','DIGITMATCH',5]]){
  ev(`openFreeBot(${JSON.stringify(kind)});DBots.applyEdit('market','R_50');DBots.applyEdit('stake',10);window.reqs=[];state.market='R_50';DBots.start()`);
  check(kind+' manual Run requires an entry signal',ev('!DBots.running && reqs.length===0'));
  ev(`runSignalBot({def:{type:${JSON.stringify(type)},barrier:${JSON.stringify(digit)},label:'test'},entry:true},null)`);
  await waitFor(()=>ev('DBots.pending != null'));
  check(kind+' buys the selected contract with the edited stake',ev(`reqs[0] && reqs[0].contract_type===${JSON.stringify(type)} && reqs[0].amount==='10.00' && reqs[0].duration===1 && ${digit===null?"!('barrier' in reqs[0])":`reqs[0].barrier==='${digit}'`}`));
  ev(`DBots.stop('test');watch({proposal_open_contract:{contract_id:DBots.pending,is_sold:1,profit:0,buy_price:10,payout:10}})`);
 }
 // Blank bots cannot run or imply they are analysing; direct bots don't analyse.
 ev(`openFreeBot('blank');window.reqs=[];DBots.start()`);
 check('Tabula Rasa refuses to run without purchase logic',ev(`!DBots.running && reqs.length===0 && DBots.cfg.issues.some(i=>i.text.includes('No purchase block')) && Array.from(document.querySelectorAll('#toasts .toast')).some(x=>x.textContent.includes('No purchase logic'))`));
 for(const [kind,contract,barrier,duration] of [['direct','DIGITOVER','5',1],['risefall','CALL',null,5]]){
  ev(`openFreeBot(${JSON.stringify(kind)});DBots.applyEdit('stake',10);window.reqs=[];DBots.start()`);
  check(kind+' starts without a conditional entry',ev(`DBots.running && DBots.cfg.trees.before.statements.BEFORE_PURCHASE_STACK.type==='purchase'`));
  ev(`Markets.push(DBots.cfg.market,{epoch:2300000000+nextId,quote:'1000.0009',pip_size:4})`);
  await waitFor(()=>ev('DBots.pending != null'));
  check(kind+' buys immediately on the next tick with configured stake and parameters',ev(`reqs[0] && reqs[0].contract_type===${JSON.stringify(contract)} && reqs[0].amount==='10.00' && reqs[0].duration===${duration} && ${barrier===null?"!('barrier' in reqs[0])":`reqs[0].barrier==='${barrier}'`}`));
  ev(`watch({proposal_open_contract:{contract_id:DBots.pending,is_sold:1,profit:0,buy_price:10,payout:10}})`); await sleep(0);
  check(kind+' stays running after settlement',ev('DBots.running && DBots.pending===null'));
  ev(`Markets.push(DBots.cfg.market,{epoch:2300000010+nextId,quote:'1000.0009',pip_size:4})`);await waitFor(()=>ev('DBots.pending != null'));
  check(kind+' repeats on the next tick without a streak condition',ev(`reqs.filter(x=>x.proposal).length===2 && reqs.filter(x=>x.proposal)[1].amount==='10.00'`));
  ev(`DBots.stop('test');watch({proposal_open_contract:{contract_id:DBots.pending,is_sold:1,profit:0,buy_price:10,payout:10}})`);
 }
 // Chronos exposes editable execution variables that match its actual request.
 ev(`openFreeBot('direct');DBots.applyEdit('duration',3);DBots.applyEdit('prediction',7);window.reqs=[];DBots.start();Markets.push(DBots.cfg.market,{epoch:2399999999,quote:'1000.0009',pip_size:4})`);
 await waitFor(()=>ev('DBots.pending != null'));
 check('Chronos editable duration and prediction variables match its proposal',ev(`DBots.cfg.vars.Duration===3 && DBots.cfg.vars.Prediction===7 && document.querySelector('#blkInit [data-edit="duration"]') && document.querySelector('#blkInit [data-edit="prediction"]') && reqs[0].duration===3 && reqs[0].barrier==='7'`));
 ev(`DBots.stop('test');watch({proposal_open_contract:{contract_id:DBots.pending,is_sold:1,profit:0,buy_price:10,payout:10}})`);
 // Pythia must wait exactly for three consecutive low digits and reset on a high digit.
 ev(`openFreeBot('sample');DBots.applyEdit('stake',10);window.reqs=[];DBots.start()`);
 for (const [i,d] of [[0,1],[1,2],[2,7],[3,1],[4,2]]) ev(`Markets.push(DBots.cfg.market,{epoch:${2400000000+i},quote:'1000.000${d}',pip_size:4})`);
 check('Pythia waits for three consecutive low digits and resets on a high digit',ev('DBots.running && reqs.length===0 && DBots.vars.LowStreak===2'));
 ev(`Markets.push(DBots.cfg.market,{epoch:2400000005,quote:'1000.0003',pip_size:4})`);await waitFor(()=>ev('DBots.pending != null'));
 check('Pythia buys Over 3 on the third low digit',ev(`reqs[0].contract_type==='DIGITOVER' && reqs[0].barrier==='3' && reqs[0].duration===1 && reqs[0].amount==='10.00'`));
 ev(`watch({proposal_open_contract:{contract_id:DBots.pending,is_sold:1,profit:0,buy_price:10,payout:10}})`);
 check('Pythia resets its streak after settlement and keeps running',ev(`DBots.running && DBots.pending===null && DBots.vars.LowStreak===0`));
 ev(`DBots.stop('test')`);
 // Reopening gallery templates must not replace the edited bot or reset its saved stake.
 for (const kind of ['sample','risefall','direct','blank']) {
   ev(`openFreeBot(${JSON.stringify(kind)});DBots.applyEdit('stake',7);window.savedId=DBots.selectedId;DBots.save();DBots.load();DBots.loadMoneyStore();openFreeBot(${JSON.stringify(kind)})`);
   check(kind+' retains its identity and edited stake on reopening after reload',ev(`DBots.selectedId===savedId && Number(dbotsStake.value)===7 && DBots.moneyFor(savedId).stake===7`));
 }
 // Upgrade only the unchanged old Icarus stacks, not a user's customized strategy.
 ev(`window.legacyDoc=new DOMParser().parseFromString(DBots.template('risefall').xml,'application/xml');Array.from(legacyDoc.documentElement.children).filter(e=>e.localName==='block'&&['before_purchase','after_purchase','during_purchase'].includes(e.getAttribute('type'))).forEach(e=>e.remove());let old=DBots.templateLifecycle('sample').replace(/(<block type="purchase"[\\s\\S]*?<field name="PURCHASE_LIST">)DIGITOVER(<\\/field>)/,'$1CALL$2');let doc2=new DOMParser().parseFromString('<xml xmlns="http://www.w3.org/1999/xhtml">'+old+'</xml>','application/xml');Array.from(doc2.documentElement.children).forEach(e=>legacyDoc.documentElement.appendChild(legacyDoc.importNode(e,true)));window.legacy={id:'legacy',name:'rise_fall_bot.xml',xml:new XMLSerializer().serializeToString(legacyDoc)};window.custom=Object.assign({},legacy,{id:'custom',xml:legacy.xml.replace('b_cmp_low','b_cmp_low').replace('<field name="NUM">3</field>','<field name="NUM">8</field>')});`);
 ev(`window.customBefore=custom.xml;window.upgraded=DBots.upgradeLegacyRise(legacy);window.customUpgraded=DBots.upgradeLegacyRise(custom)`);
 check('legacy Icarus upgrade repairs only the original lifecycle',ev(`upgraded && DBots.parse(legacy.xml).trees.before.statements.BEFORE_PURCHASE_STACK.type==='purchase' && !customUpgraded && custom.xml===customBefore`));
 // Auto Bot strategies: verify the actual direction/threshold gates, not just descriptions.
 check('streak fade and ride use the trigger direction regardless of selected contract',ev(`(()=>{let c={strategy:'streak',mode:'above',triggerBarrier:6,barrier:6,n:2,contract:'DIGITUNDER',action:'reversal'};let a=botEvaluate(c,[9,8,0]);c.action='continuation';let b=botEvaluate(c,[9,8,0]);c.mode='below';c.action='reversal';let d=botEvaluate(c,[1,2,9]);c.action='continuation';let e=botEvaluate(c,[1,2,9]);return a.fire&&a.contract==='DIGITUNDER'&&b.contract==='DIGITOVER'&&d.contract==='DIGITOVER'&&e.contract==='DIGITUNDER'&&!botEvaluate(c,[8,1]).fire})()`));
 check('frequency triggers only when the configured hot or cold threshold is met',ev(`(()=>{let c={strategy:'frequency',window:4,digit:7,condition:'hot',threshold:50,contract:'DIGITMATCH',barrier:7};return botEvaluate(c,[7,7,1,2]).fire&&!botEvaluate(c,[7,1,2,3]).fire&&(c.condition='cold',botEvaluate(c,[7,1,2,3]).fire)})()`));
 check('Even/Odd chooses the configured majority or underdog side',ev(`(()=>{let c={strategy:'evenodd',window:4,imbalance:10,side:'underdog',contract:'DIGITEVEN'};let a=botEvaluate(c,[2,4,6,1]);c.side='majority';let b=botEvaluate(c,[2,4,6,1]);return a.contract==='DIGITODD'&&b.contract==='DIGITEVEN'&&!botEvaluate(c,[2,4,3,1]).fire})()`));
 check('martingale entry requires the configured number of losing digit ticks',ev(`(()=>{let c={strategy:'martingale',n:2,contract:'DIGITMATCH',barrier:5};return botEvaluate(c,[1,2,5]).fire&&!botEvaluate(c,[1,5,2]).fire})()`));
 // Exercise each fixed Auto Bot end-to-end through its actual proposal and buy.
 for(const [strategy,contract,digits,want] of [
   ['streak','DIGITOVER',[9,8,7,9,0],'DIGITUNDER'],
   ['frequency','DIGITMATCH',Array(100).fill(0),'DIGITMATCH'],
   ['evenodd','DIGITEVEN',Array(100).fill(2),'DIGITODD'],
   ['martingale','DIGITOVER',[1,2,8],'DIGITOVER']
 ]){
   ev(`document.getElementById('botStrategy').value=${JSON.stringify(strategy)};document.getElementById('botContract').value=${JSON.stringify(contract)};renderStrategyParams();document.getElementById('botMarket').value='R_50';document.getElementById('botStake').value='10';document.getElementById('botTP').value='50';document.getElementById('botSL').value='50';document.getElementById('botMode').value='continuous';Markets.buf('R_50').primed=true;Markets.digits=()=>${JSON.stringify(digits)};window.reqs=[];document.getElementById('btnBotStart').click();botOnTick('R_50')`);
   await waitFor(()=>ev('state.bot.pendingContract != null'));
   check(strategy+' Auto Bot places the described contract at the configured stake',ev(`state.bot.running && reqs[0] && reqs[0].contract_type===${JSON.stringify(want)} && reqs[0].amount==='10.00' && reqs[1].price===10`));
   ev(`watch({proposal_open_contract:{contract_id:state.bot.pendingContract,is_sold:1,profit:-1,buy_price:10,payout:0}})`);
   check(strategy+' applies the expected loss progression',ev(`${JSON.stringify(strategy)}==='martingale' ? state.bot.nextStake===20 : state.bot.nextStake===10`));
   ev(`stopBot('test')`);
 }
 ev(`document.getElementById('botStrategy').value='evenodd';renderStrategyParams();document.getElementById('botContract').value='DIGITOVER';renderStrategyParams()`);
 check('incompatible Auto Bot strategy and contract is blocked with an explanation',ev(`validateBotSettings().includes('Even or Odd') && document.getElementById('btnBotStart').disabled && document.getElementById('botSettingsProblem').textContent.includes('Even or Odd')`));
 // Quote requests must be sent before synchronous journal rendering, but
 // stopping while the quote is pending must still prevent any purchase.
 ev(`window.timing=[];window.origReq=socket.request;window.origLog=pushLog;window.origDBLog=DBots.log;
     socket.request=req=>{if(req.proposal){timing.push('quote');return new Promise(resolve=>window.releaseQuote=resolve)};timing.push('buy');return Promise.resolve({})};
     pushLog=(kind,msg)=>{timing.push('journal')};
     state.bot.running=true;state.bot.runId=900;state.bot.nextStake=1;state.bot.tradeInFlight=true;state.bot.pendingContract=null;
     window.speedRun=placeBotTrade({strategy:'streak',market:'R_50',contract:'DIGITOVER',ticks:1,barrier:3},{reason:'test'}).catch(()=>{});`);
 check('Auto Bot sends quote before journal rendering',ev(`timing[0]==='quote' && timing[1]==='journal'`));
 ev(`state.bot.running=false;releaseQuote({proposal:{id:'q',ask_price:1}})`);await ev('speedRun');
 check('fast Auto Bot quote still cannot buy after stop',ev(`!timing.includes('buy')`));
 ev(`timing=[];DBots.log=()=>timing.push('journal');DBots.cfg=DBots.parse(DBots.template('direct').xml);DBots.running=true;DBots.runId=901;DBots.purchaseContract='DIGITOVER';
     window.speedRun=DBots.placeTrade(1,'test').catch(()=>{});`);
 check('DBot sends quote before journal rendering',ev(`timing[0]==='quote' && timing[1]==='journal'`));
 ev(`DBots.running=false;releaseQuote({proposal:{id:'q',ask_price:1}})`);await ev('speedRun');
 check('fast DBot quote still cannot buy after stop',ev(`!timing.includes('buy')`));
 ev(`socket.request=origReq;pushLog=origLog;DBots.log=origDBLog;`);
 // Acknowledged buys must start their settlement watcher before rendering,
 // so browser work does not delay the next safe opportunity to trade.
 ev(`socket.request=origReq;pushLog=origLog;DBots.log=origDBLog;
     window.origStream=socket.stream;window.origShow=showBotPurchase;window.origTxRender=DBots.renderTransactions;
     window.speedOrder=[];socket.request=req=>Promise.resolve(req.proposal?{proposal:{id:'q',ask_price:1}}:{buy:{contract_id:999,buy_price:1,payout:2}});
     socket.stream=()=>{speedOrder.push('watch');return Promise.resolve()};showBotPurchase=()=>speedOrder.push('purchase-render');
     state.bot.running=true;state.bot.runId=902;state.bot.nextStake=1;state.bot.tradeInFlight=true;state.bot.pendingContract=null;state.bot.subscriptions=[];
     window.speedRun=placeBotTrade({strategy:'streak',market:'R_50',contract:'DIGITOVER',ticks:1,barrier:3},{reason:'test'});`);
 await ev('speedRun');
 check('Auto Bot starts settlement watch before purchase rendering',ev(`speedOrder.indexOf('watch')>=0 && speedOrder.indexOf('watch')<speedOrder.indexOf('purchase-render') && state.bot.pendingContract===999`));
 ev(`state.bot.running=false;state.bot.pendingContract=null;speedOrder=[];DBots.renderTransactions=()=>speedOrder.push('ledger-render');
     DBots.cfg=DBots.parse(DBots.template('direct').xml);DBots.running=true;DBots.runId=903;DBots.purchaseContract='DIGITOVER';DBots.pending=null;
     window.speedRun=DBots.placeTrade(1,'test');`);
 await ev('speedRun');
 check('DBot records purchase and starts watch before rendering',ev(`DBots.txs[0].id===999 && DBots.pending===999 && speedOrder.indexOf('watch')>=0 && speedOrder.indexOf('watch')<speedOrder.indexOf('purchase-render') && speedOrder.indexOf('watch')<speedOrder.indexOf('ledger-render')`));
 ev(`DBots.running=false;DBots.pending=null;socket.request=origReq;socket.stream=origStream;showBotPurchase=origShow;DBots.renderTransactions=origTxRender;`);
 check('no unexpected page script errors',errors.length===0);
 console.log(`\n${passed} passed, ${failed} failed`);dom.window.close();process.exit(failed?1:0);
})().catch(e=>{console.error(e);dom.window.close();process.exit(1)});
