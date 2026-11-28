"use strict";
const fs = require("fs"), path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
class FakeSocket {
  constructor() { this.readyState=0; setTimeout(()=>{ this.readyState=1; if(this.onopen) this.onopen(); },0); }
  send(raw) { const msg=JSON.parse(raw); setTimeout(()=>{ if(this.onmessage) this.onmessage({data:JSON.stringify({req_id:msg.req_id,msg_type:'error',error:{code:'Offline',message:'mock'}})}); },0); }
  close() { this.readyState=3; if(this.onclose) this.onclose({code:1000}); }
}
const vc = new VirtualConsole();
const errors=[]; vc.on('jsdomError',e=>errors.push(e.message)); vc.on('error',(...e)=>errors.push(e.join(' ')));
const dom = new JSDOM(html,{url:'http://localhost/?app=1',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){w.WebSocket=FakeSocket; w.fetch=()=>Promise.reject(Error('disabled'));}});
const w=dom.window, ev=code=>w.eval(code), sleep=ms=>new Promise(r=>setTimeout(r,ms));
let passed=0, failed=0;
function check(name, ok) { if(ok){passed++;console.log('  PASS '+name)} else {failed++;console.log('  FAIL '+name)} }
(async()=>{
  await sleep(100);
  ev(`window.realAutoScanHistory=autoScanHistory`);
  ev(`state.auth={loginid:'VRTC_TEST',is_virtual:true};state.token='test';state.accountType='demo';state.balance=100;state.currency='USD';socket.status='open';
      marketIsTradable=sym=>sym==='R_50'; refreshProposal=()=>{}; scheduleProposal=()=>{}; scheduleAutoScan=delay=>{window.scheduled=delay};
      autoScanHistory=async()=>({digits:Array(100).fill(0),prices:Array(100).fill(10)}); Markets.ensure=async sym=>{const now=Math.floor(Date.now()/1000); Markets.seed(sym,Array(100).fill('10.0000'),Array.from({length:100},(_,i)=>now-100+i),4); const b=Markets.buf(sym); b.live=true; Markets.push(sym,{epoch:now,quote:'10.0000',pip_size:4});};
      socket.forget=()=>{}; socket.stream=(key,req,handle)=>{window.watch=handle; return Promise.resolve()};
      window.reqs=[]; socket.request=async req=>{reqs.push(req); if(req.proposal)return {proposal:{id:'quote1',ask_price:1,payout:9}}; if(req.buy)return {buy:{contract_id:123,buy_price:1,payout:9}}; return {}};
      document.getElementById('botStrategy').value='auto_scan'; document.getElementById('botStrategy').dispatchEvent(new Event('change'));`);
  check('auto-scan includes every terminal contract and valid digit barriers',ev(`['DIGITEVEN','DIGITODD','DIGITMATCH','DIGITDIFF','DIGITUNDER','DIGITOVER','CALL','PUT'].every(t=>AUTO_DEFS.some(d=>d.type===t)) && Array.from({length:9},(_,d)=>AUTO_DEFS.some(x=>x.type==='DIGITOVER'&&x.barrier===d)&&AUTO_DEFS.some(x=>x.type==='DIGITUNDER'&&x.barrier===d+1)).every(Boolean)`));
  check('momentum follows up or down moves, rejects flat or incomplete history',ev(`(()=>{const cfg={window:100}, up=Array.from({length:100},(_,i)=>100-i),down=Array.from({length:100},(_,i)=>i), flat=Array(100).fill(1), a={type:'CALL'}, b={type:'PUT'};return autoMomentum(a,up,cfg).entry && !autoMomentum(b,up,cfg).entry && autoMomentum(b,down,cfg).entry && !autoMomentum(a,flat,cfg).entry && !autoMomentum(a,up.slice(0,99),cfg).entry && !autoMomentum(a,[null,...up.slice(1)],cfg).entry})()`));
  check('momentum requires seven directional moves and aligned net change',ev(`(()=>{const c={window:100},def={type:'CALL'};const six=[6,5,4,3,2,1,0,0,0,0,0,...Array(89).fill(0)],seven=[7,6,5,4,3,2,1,0,0,0,0,...Array(89).fill(0)],opposed=[-20,-21,-22,-23,-24,-25,-26,-27,-26,-25,0,...Array(89).fill(0)];return !autoMomentum(def,six,c).entry&&autoMomentum(def,seven,c).entry&&!autoMomentum(def,opposed,c).entry})()`));
  check('ranking uses signed historical digit edge rather than rewarding a large negative edge',ev(`(()=>{let cfg={window:100,trend:50,streak:3,cold:8},d=Array(100).fill(0);return autoSignal({type:'DIGITUNDER',barrier:1},d,[],cfg).score>autoSignal({type:'DIGITOVER',barrier:0},d,[],cfg).score})()`));
  check('auto mode shows martingale controls and hides fixed market and contract',ev(`document.getElementById('autoMartingale') && document.getElementById('botMarket').closest('label').classList.contains('hidden') && document.getElementById('botContract').closest('label').classList.contains('hidden')`));
  ev(`document.getElementById('botSL').value='0'; validateBotSettings()`);
  check('zero stop loss blocks auto scan',ev(`!!validateBotSettings() && document.getElementById('btnBotStart').disabled`));
  ev(`document.getElementById('botSL').value='10';document.getElementById('botTP').value='0'; validateBotSettings()`);
  check('zero take profit blocks auto scan',ev(`!!validateBotSettings()`));
  ev(`document.getElementById('botTP').value='10';document.getElementById('autoMartingale').checked=true;validateBotSettings();document.getElementById('btnBotStart').click()`);
  check('starts on demo with 1-tick signal-only mode and scheduled scan',ev(`state.bot.running && state.bot.cfg.strategy==='auto_scan' && state.bot.cfg.ticks===1 && !state.bot.cfg.continuous && state.bot.cfg.martingale && scheduled===0`));
  await ev('autoScanCycle(state.bot.runId)');
  check('selects highest score from fresh sample and quotes selected market and digit',ev(`reqs.length===2 && reqs[0].proposal===1 && reqs[0].underlying_symbol==='R_50' && reqs[0].contract_type==='DIGITUNDER' && reqs[0].barrier==='1' && reqs[0].duration===1 && reqs[1].buy==='quote1'`));
  check('one open contract locks bot until settlement',ev(`state.bot.pendingContract===123 && state.bot.busy && !state.bot.tradeInFlight`));
  await ev('autoScanCycle(state.bot.runId)');
  check('pending contract prevents another trade',ev(`reqs.length===2`));
  ev(`watch({proposal_open_contract:{contract_id:123,is_sold:1,profit:-1,buy_price:1,payout:0}})`);
  check('loss applies martingale and schedules next scan',ev(`state.bot.running && state.bot.nextStake===2 && state.bot.step===1 && state.bot.lossStreak===1 && scheduled===5000 && !state.bot.busy`));
  ev(`state.bot.pl=-9;state.bot.nextStake=2; state.bot.pendingContract=124;state.bot.busy=true;botTrackContract(124);watch({proposal_open_contract:{contract_id:124,is_sold:1,profit:-2,buy_price:2,payout:0}})`);
  check('stop loss stops after settled loss even when martingale enabled',ev(`!state.bot.running && state.bot.pl===-11`));

  ev(`document.getElementById('autoMartingale').checked=false;document.getElementById('btnBotStart').click(); window.reqs=[]; window.resolveQuote=null; socket.request=req=>{reqs.push(req); if(req.proposal)return new Promise(r=>resolveQuote=r); return Promise.resolve({})}`);
  const delayed=ev('autoScanCycle(state.bot.runId)'); await sleep(20);
  ev(`stopBot('user stopped'); resolveQuote({proposal:{id:'q',ask_price:1}})`); await delayed;
  check('stop during proposal prevents buy',ev(`!state.bot.running && reqs.filter(r=>r.buy).length===0 && !state.bot.tradeInFlight`));

  ev(`document.getElementById('btnBotStart').click();window.reqs=[];window.resolveQuote=null;socket.request=req=>{reqs.push(req); if(req.proposal)return new Promise(r=>resolveQuote=r); return Promise.resolve({})}`);
  const stale=ev('autoScanCycle(state.bot.runId)');await sleep(20);
  ev(`Markets.buf('R_50').lastLiveAt=Date.now()-25000;resolveQuote({proposal:{id:'q',ask_price:1}})`); await stale;
  check('stale live feed after quote prevents buy and retries',ev(`state.bot.running && reqs.filter(r=>r.buy).length===0 && scheduled===5000`));
  ev(`stopBot('test');document.getElementById('btnBotStart').click();window.reqs=[];socket.request=async req=>{reqs.push(req);if(req.proposal)throw {code:'InvalidContract',message:'unsupported'};return {}}`);
  await ev('autoScanCycle(state.bot.runId)');
  check('unsupported proposal is skipped without a buy',ev(`state.bot.running && reqs.length===1 && reqs[0].proposal && scheduled===5000`));
  ev(`window.firstRejected=reqs[0].contract_type+':'+(reqs[0].barrier||'');reqs=[]`);
  await ev('autoScanCycle(state.bot.runId)');
  check('rejected proposal is temporarily skipped to allow other contracts',ev(`reqs.length===1 && reqs[0].contract_type+':'+(reqs[0].barrier||'')!==firstRejected`));

  ev(`stopBot('test');document.getElementById('btnBotStart').click();window.reqs=[];socket.request=async req=>{reqs.push(req);if(req.proposal)return {proposal:{id:'q',ask_price:1}};if(req.buy)throw {code:'TIMEOUT'};return {}}`);
  await ev('autoScanCycle(state.bot.runId)');
  check('uncertain buy stops bot and locks new orders',ev(`!state.bot.running && state.orderUncertain && state.bot.uncertainOrder && reqs.filter(r=>r.buy).length===1`));
  ev(`state.orderUncertain=false;state.bot.uncertainOrder=false;document.getElementById('btnBotStart').click();window.reqs=[];socket.request=async req=>{reqs.push(req);if(req.proposal)return {proposal:{id:'q',ask_price:1}};if(req.buy)throw {code:'Rejected',message:'buy rejected'};return {}}`);
  await ev('autoScanCycle(state.bot.runId)');
  check('a rejected buy stops rather than automatically retrying',ev(`!state.bot.running && !state.orderUncertain && reqs.filter(r=>r.buy).length===1`));
  ev(`document.getElementById('btnBotStart').click();window.reqs=[];window.resolveHistory=null;autoScanHistory=()=>new Promise(r=>resolveHistory=r);socket.request=async req=>{reqs.push(req);return {}}`);
  const waiting=ev('autoScanCycle(state.bot.runId)');await sleep(10);
  ev(`stopBot('test stop while scanning');resolveHistory({digits:Array(100).fill(0),prices:Array(100).fill(10)})`);await waiting;
  check('stop during history scan prevents any proposal or buy',ev(`!state.bot.running && !state.bot.tradeInFlight && reqs.length===0`));
  ev(`autoScanHistory=async()=>({digits:Array(99).fill(0),prices:Array(99).fill(10)});document.getElementById('btnBotStart').click();window.reqs=[]`);
  await ev('autoScanCycle(state.bot.runId)');
  check('partial history cannot produce an entry',ev(`state.bot.running && reqs.length===0 && scheduled===5000`));
  ev(`stopBot('test');autoScanHistory=async()=>({digits:Array(100).fill(0),prices:Array(100).fill(10)});document.getElementById('autoMartingale').checked=true; document.getElementById('btnBotStart').click();state.bot.step=0;state.bot.nextStake=1;state.bot.pl=0;state.bot.lossStreak=0; botOnContractClosed({contract_id:100,profit:-1});botOnContractClosed({contract_id:101,profit:2});`);
  check('martingale returns to base stake after a win',ev(`state.bot.running && state.bot.step===0 && state.bot.nextStake===1 && state.bot.lossStreak===0`));
  ev(`stopBot('test');state.market='R_50';marketIsTradable=sym=>sym==='1HZ100V';window.dir=1;
    window.pricesFor=()=>Array.from({length:101},(_,i)=>(20+dir*i/10000).toFixed(4));
    autoScanHistory=async sym=>{const raw=pricesFor().slice(-100).reverse();return {prices:raw.map(Number),digits:raw.map(p=>lastDigit(p,sym))}};
    Markets.ensure=async sym=>{const now=Math.floor(Date.now()/1000),raw=pricesFor(),buf=Markets.buf(sym);buf.ticks=[];Markets.seed(sym,raw.slice(0,100),Array.from({length:100},(_,i)=>now-100+i),4);buf.live=true;Markets.push(sym,{epoch:now,quote:raw[100],pip_size:4})};
    MARKETS['1HZ100V'].pip=4;window.reqs=[];socket.request=async req=>{reqs.push(req);if(req.proposal)return {proposal:{id:'rise',ask_price:1}};if(req.buy)return {buy:{contract_id:555,buy_price:1,payout:2}};return {}};document.getElementById('autoMartingale').checked=false;document.getElementById('btnBotStart').click()`);
  await ev('autoScanCycle(state.bot.runId)');
  check('rising market can select Rise on a market other than the chart, without a barrier',ev(`reqs.length===2 && reqs[0].underlying_symbol==='1HZ100V' && reqs[0].contract_type==='CALL' && !Object.hasOwn(reqs[0],'barrier') && reqs[0].duration===1 && reqs[1].buy==='rise' && state.market==='R_50'`));
  ev(`stopBot('test');watch({proposal_open_contract:{contract_id:555,is_sold:1,profit:1,buy_price:1,payout:2}});window.dir=-1;window.reqs=[];window.resolveQuote=null;socket.request=req=>{reqs.push(req); if(req.proposal)return new Promise(r=>resolveQuote=r);return Promise.resolve({})};document.getElementById('btnBotStart').click()`);
  const reversed=ev('autoScanCycle(state.bot.runId)');await sleep(20);
  check('falling market selects Fall without a barrier',ev(`reqs.length===1 && reqs[0].contract_type==='PUT' && !Object.hasOwn(reqs[0],'barrier')`));
  ev(`dir=1;Markets.ensure('1HZ100V');resolveQuote({proposal:{id:'fall',ask_price:1}})`);await reversed;
  check('direction reversal during the quote prevents the buy',ev(`state.bot.running && reqs.filter(r=>r.buy).length===0 && scheduled===5000`));
  ev(`stopBot('test');window.dir=1;window.reqs=[];window.resolveQuote=null;socket.request=req=>{reqs.push(req);if(req.proposal)return new Promise(r=>resolveQuote=r);return Promise.resolve({})};document.getElementById('btnBotStart').click()`);
  const switched=ev('autoScanCycle(state.bot.runId)');await sleep(20);
  ev(`state.auth.loginid='VRTC_OTHER';resolveQuote({proposal:{id:'q',ask_price:1}})`);await switched;
  check('account change during quote stops the bot and prevents buy',ev(`!state.bot.running && reqs.filter(r=>r.buy).length===0`));
  ev(`state.auth.loginid='VRTC_TEST';state.orderUncertain=false;state.bot.uncertainOrder=false;state.bot.pendingContract=null;state.bot.tradeInFlight=false;state.accountType='real';validateBotSettings();document.getElementById('btnBotStart').click()`);
  check('real account requires confirmation before scan',ev(`state.bot.starting && !state.bot.running && !document.getElementById('modalBack').classList.contains('hidden')`));
  check('real confirmation discloses automatic Rise/Fall and one-tick trading',ev(`document.getElementById('modalBody').textContent.includes('Rise/Fall') && document.getElementById('modalBody').textContent.includes('1 tick')`));
  ev(`closeModal(false)`); await sleep(10);
  check('declining real confirmation never starts',ev(`!state.bot.running && !state.bot.starting`));
  ev(`window.savedRequest=socket.request;const b=Markets.buf('R_25');b.live=false;b.primed=false;b.ticks=[];MARKETS.R_25.pip=null;socket.request=async()=>({history:{prices:Array.from({length:100},(_,i)=>(10+i/10000).toFixed(4))},pip_size:4})`);
  const history=await ev(`realAutoScanHistory('R_25',100)`);
  check('history snapshots preserve newest-first prices and tick-derived precision',history.prices.length===100 && history.prices[0]===10.0099 && history.prices[99]===10 && history.digits[0]===9 && ev(`MARKETS.R_25.pip===4`));
  ev(`socket.request=async()=>({history:{prices:['  ',null,'10.0001']},pip_size:4})`);
  const invalidHistory=await ev(`realAutoScanHistory('R_25',100)`);
  check('invalid prices are not fabricated into digits or usable momentum',invalidHistory.prices[1]===null && invalidHistory.prices[2]===null && invalidHistory.digits.length===1);
  ev(`socket.request=savedRequest`);
  const unexpected=errors.filter(e=>!/getContext|canvas|scrollTo/i.test(e));
  check('no unexpected runtime errors',unexpected.length===0);if(unexpected.length)console.log(unexpected);
  console.log(`\n${passed} passed, ${failed} failed`);w.close();process.exit(failed?1:0);
})().catch(e=>{console.error(e);w.close();process.exit(2)});
