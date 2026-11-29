"use strict";
/* Manual-order safety checks against the actual page using a fake Deriv socket.
   Run with: cd tests && npm ci && npm test */
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("  PASS " + name); }
  else { failed++; console.log("  FAIL " + name + (extra ? " — " + extra : "")); }
}

/* ---------------- fake Deriv WebSocket ---------------- */
const frames = [];
let buyCount = 0, subSeq = 0, settleNext = false;
class FakeWebSocket {
  constructor(url) { this.url = url; this.readyState = 0;
    setTimeout(() => { this.readyState = 1; if (this.onopen) this.onopen(); }, 0); }
  send(data) {
    const msg = JSON.parse(data); frames.push(msg);
    const reqId = msg.req_id;
    const respond = (obj) => setTimeout(() => { obj.req_id = reqId; if (this.onmessage) this.onmessage({ data: JSON.stringify(obj) }); }, 0);
    if (msg.ticks_history) { const p=[],t=[]; for (let i=0;i<50;i++){p.push("1000."+(i%10));t.push(1700000000+i);}
      respond({ msg_type:"history", history:{prices:p,times:t} }); }
    else if (msg.ticks) respond({ msg_type:"tick", tick:{epoch:1700000050,quote:"1000.0005",symbol:msg.ticks}, subscription:{id:"st"+(++subSeq)} });
    else if (msg.proposal) respond({ msg_type:"proposal", proposal:{id:"prop-"+Math.random().toString(36).slice(2,8),ask_price:"1.00",payout:"1.95",contract_type:msg.contract_type,spot:"1000.5",symbol:msg.underlying_symbol||msg.symbol,longcode:"q"} });
    else if (msg.buy) { buyCount++;
      respond({ msg_type:"buy", buy:{contract_id:900000+buyCount,contract_type:"DIGITOVER",buy_price:1,payout:1.95,start_time:1700000051,purchase_time:1700000050,longcode:"bought",shortcode:"DIGITOVER_R_50"} }); }
    else if (msg.ping) respond({ msg_type:"ping", ping:"pong" });
    else if (msg.balance) respond({ msg_type:"balance", balance:{balance:100,currency:"USD"}, subscription:{id:"sb"+(++subSeq)} });
    else if (msg.proposal_open_contract) { const sold = settleNext; settleNext = false;
      respond({ msg_type:"proposal_open_contract", proposal_open_contract:{contract_id:msg.contract_id,contract_type:"DIGITOVER",status:sold?"won":"open",buy_price:1,payout:1.95,current_spot:1000.5,entry_spot:1000.5,underlying_symbol:"R_50",is_sold:sold?1:0,profit:sold?0.95:0}, subscription:{id:"sp"+(++subSeq)} }); }
    else if (msg.forget) respond({ msg_type:"forget", forget:1 });
    else respond({ msg_type:"unknown" });
  }
  close() { this.readyState = 3; if (this.onclose) this.onclose({code:1000}); }
}

/* ---------------- page setup ---------------- */
const vc = new VirtualConsole();
const jsdomErrors = [];
vc.on("jsdomError", e => jsdomErrors.push(String((e && e.message) || e)));
vc.on("error", (...a) => jsdomErrors.push(a.join(" ")));

const dom = new JSDOM(html, {
  url: "http://localhost/?app=1",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    window.WebSocket = FakeWebSocket;
    window.fetch = () => Promise.reject(new Error("fetch disabled in test"));
  }
});
const { window } = dom;
const ev = (code) => window.eval(code);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < (timeoutMs || 4000)) {
    if (fn()) return true;
    await sleep(10);
  }
  return false;
}
(async () => {
  await waitFor(() => ev('socket.ws && socket.ws.readyState===1'));
  await sleep(150);
  ev(`switchTab('manual');state.auth={loginid:'VRTC_TEST',is_virtual:true,currency:'USD'}; state.token='test'; state.accountType='demo'; state.balance=100; state.currency='USD';
      window.realSubscribeOpenContract=subscribeOpenContract; window.realLoadProfitTable=loadProfitTable; window.realLoadMoreTrades=loadMoreTrades;
      scheduleProposal=()=>{}; subscribeOpenContract=()=>{}; loadProfitTable=()=>{};
      state.market='R_50'; state.stake=1; document.getElementById('ct').value='DIGITOVER'; document.getElementById('barrier').value='4'; document.getElementById('dur').value='1';
      window.reqs=[]; socket.request=req=>{reqs.push(req); if(req.proposal)return Promise.resolve({proposal:{id:'fresh',contract_type:req.contract_type,ask_price:req.amount,payout:2}}); if(req.buy)return Promise.resolve({buy:{contract_id:777,contract_type:'DIGITOVER',buy_price:1,payout:2}});return Promise.resolve({});};`);

  // A disconnected socket must never queue a buy for some future connection.
  ev(`window.disconnected=new DerivSocket('wss://fake',false); window.notSent=null;
      disconnected.request({buy:'old',price:1},100).catch(e=>notSent=e.code)`);
  await waitFor(()=>ev('notSent!==null'));
  check('a buy is rejected instead of waiting for a future socket', ev(`notSent==='SOCKET' && !disconnected.ws`));
  ev(`state.proposalAt=Date.now(); ticketDirty=false; Markets.push('R_50',{epoch:1999999000,quote:12.34,pip_size:2})`);
  check('each new tick marks ticket prices for refresh', ev('ticketDirty'));

  ev(`document.getElementById('barrier').value='9'; updateBuyState()`);
  check('Over 9 is disabled without disabling valid Under 9', ev(`document.getElementById('btnBuy').disabled && !document.getElementById('btnBuyAlt').disabled`));
  ev(`document.getElementById('barrier').value='0'; updateBuyState()`);
  check('Under 0 is disabled without disabling valid Over 0', ev(`!document.getElementById('btnBuy').disabled && document.getElementById('btnBuyAlt').disabled`));
  ev(`document.getElementById('barrier').value='4'; updateBuyState()`);

  ev(`document.getElementById('stake').value='2.75'; document.getElementById('stake').dispatchEvent(new Event('input',{bubbles:true}))`);
  check('typing a stake immediately updates the executable amount without changing the field', ev(`state.stake===2.75 && document.getElementById('stake').value==='2.75' && ticketRequestFor('DIGITOVER').amount==='2.75'`));
  ev(`state.stake=1; document.getElementById('stake').value='1'`);

  // Quotes are cached for speed only when every contract parameter still matches.
  ev(`window.oldReq=ticketRequestFor('DIGITOVER'); state.proposal={id:'old',contract_type:'DIGITOVER',ask_price:1,payout:2,__request:JSON.stringify(oldReq),__account:state.auth.loginid,__generation:socket.generation}; state.stake=3;`);
  await ev(`instantBuy('up')`);
  check('changed stake rejects stale cached quote and requests correct parameters', ev(`reqs[0].proposal===1 && reqs[0].amount==='3.00' && reqs[1].buy==='fresh'`));
  ev(`window.reqs=[]; window.sameReq=ticketRequestFor('DIGITOVER'); state.proposal={id:'cached',ask_price:3,payout:4,__request:JSON.stringify(sameReq),__account:state.auth.loginid,__generation:socket.generation}`);
  ev(`renderProposal()`);
  check('documented quote without contract_type renders the correct payout and label', ev(`document.getElementById('ovPayout').textContent!=='—' && document.getElementById('pvSub').textContent.includes('Over')`));
  ev(`window.beforeSeq=state.proposalSeq; window.refreshRequests=0; scheduleProposal=()=>{refreshRequests++}`);
  await ev(`instantBuy('up')`);
  check('successful buy invalidates older quote batches and requests an immediate refresh', ev(`state.proposalSeq===beforeSeq+1 && refreshRequests===1`));
  ev(`scheduleProposal=()=>{}`);
  check('matching cached quote still buys without an extra proposal round trip', ev(`reqs.length===1 && reqs[0].buy==='cached'`));

  // The visible digit reference in Even/Odd must never enter a real proposal.
  ev(`document.getElementById('ct').value='DIGITEVEN';document.getElementById('ct').dispatchEvent(new Event('change'));document.querySelector('#digitPick [data-d="8"]').click();state.proposal=null;state.proposalAlt=null;window.reqs=[];socket.request=req=>{reqs.push(req);if(req.proposal)return Promise.resolve({proposal:{id:'parity-'+req.contract_type,ask_price:3,payout:5}});if(req.buy)return Promise.resolve({buy:{contract_id:780,buy_price:3,payout:5}});return Promise.resolve({})}`);
  await ev(`instantBuy('up')`);
  check('Even buy quotes and submits the parity contract without a reference barrier', ev(`reqs.length===2 && reqs[0].contract_type==='DIGITEVEN' && !('barrier' in reqs[0]) && reqs[1].buy==='parity-DIGITEVEN'`));
  ev(`window.reqs=[];state.proposal=null;state.proposalAlt=null;document.querySelector('#digitPick [data-d="1"]').click()`);
  await ev(`instantBuy('down')`);
  check('Odd buy quotes and submits the parity contract without a reference barrier', ev(`reqs.length===2 && reqs[0].contract_type==='DIGITODD' && !('barrier' in reqs[0]) && reqs[1].buy==='parity-DIGITODD'`));
  ev(`document.getElementById('ct').value='DIGITOVER';document.getElementById('ct').dispatchEvent(new Event('change')); document.getElementById('barrier').value='4'`);

  ev(`state.proposal=null; window.reqs=[]; window.finishQuote=null; socket.request=req=>{reqs.push(req); if(req.proposal)return new Promise(resolve=>finishQuote=resolve); return Promise.resolve({});}; window.pendingBuy=instantBuy('up')`);
  await waitFor(()=>ev('finishQuote!==null'));
  ev(`state.market='R_100'; finishQuote({proposal:{id:'q',contract_type:'DIGITOVER',ask_price:3}})`);
  await ev('pendingBuy');
  check('market changes during manual pricing cancel the buy', ev(`reqs.filter(r=>r.buy).length===0`));

  // A response from an old quote batch must never overwrite the new ticket.
  ev(`state.market='R_50'; state.proposal=null; state.proposalAlt=null; window.quoteResolvers=[]; window.reqs=[];
      socket.request=req=>{reqs.push(req); if(req.proposal)return new Promise(resolve=>quoteResolvers.push({resolve,req})); return Promise.resolve({})};
      window.batch=refreshProposal(true);`);
  await waitFor(()=>ev('quoteResolvers.length===2'));
  ev(`state.stake=5; quoteResolvers.forEach(x=>x.resolve({proposal:{id:'stale',contract_type:x.req.contract_type,ask_price:3,payout:4}}))`);
  await ev('batch');
  check('late quote batch cannot overwrite a changed ticket', ev(`state.proposal===null && state.proposalAlt===null`));
  // Let the queued refresh complete on the current parameters.
  ev(`ticketPreviewAt=0;socket.request=req=>Promise.resolve({proposal:{id:'new',contract_type:req.contract_type,ask_price:req.amount,payout:7}})`);
  await sleep(100);
  check('queued refresh displays only the current ticket quote', ev(`state.proposal && state.proposal.__request===JSON.stringify(ticketRequestFor('DIGITOVER')) && Number(state.proposal.ask_price)===5`));

  ev(`ticketPreviewAt=0;document.getElementById('barrier').value='9'; state.proposal=null; state.proposalAlt=null;
      socket.request=req=>req.contract_type==='DIGITOVER' ? Promise.reject({code:'InvalidBarrier',message:'Invalid barrier'}) : Promise.resolve({proposal:{id:'valid-under',contract_type:req.contract_type,ask_price:req.amount,payout:6,spot:12.34}});
      window.partialBatch=refreshProposal(true)`);
  await ev('partialBatch');
  check('a failed side quote does not hide the valid opposite payout', ev(`!state.proposal && state.proposalAlt && document.getElementById('unPayout').textContent!=='—'`));
  ev(`document.getElementById('barrier').value='4'; state.proposal=null; state.proposalAlt=null`);

  ev(`window.reqs=[]; state.proposal=null; socket.request=req=>{reqs.push(req);return Promise.resolve({proposal:{contract_type:req.contract_type,ask_price:5}})}; window.badQuote=instantBuy('up')`);
  await ev('badQuote');
  check('a malformed quote never results in a buy', ev(`reqs.length===1 && reqs[0].proposal && !state.orderUncertain`));

  // PriceMoved is a definite rejection, but changing payout/price requires a new click.
  ev(`state.proposal=null; window.reqs=[]; socket.request=req=>{reqs.push(req); if(req.buy)return Promise.reject({code:'PriceMoved',message:'Price moved'});
      if(req.proposal)return Promise.resolve({proposal:{id:'initial',ask_price:5,payout:7}});return Promise.resolve({});}`);
  await ev(`instantBuy('up')`);
  check('price movement never silently submits a second buy', ev(`reqs.filter(r=>r.buy).length===1 && !state.orderUncertain`));
  ev(`state.proposal=null; window.reqs=[]; socket.request=req=>{reqs.push(req); return Promise.resolve({proposal:{id:'expensive',ask_price:5.01,payout:7}})}`);
  await ev(`instantBuy('up')`);
  check('an unseen quote above the requested stake cannot buy', ev(`reqs.filter(r=>r.buy).length===0`));

  ev(`state.market='R_50'; state.stake=1; state.proposal=null; window.reqs=[]; window.qResolve=null;
      socket.request=req=>{reqs.push(req); if(req.proposal)return new Promise(resolve=>qResolve=resolve); return Promise.resolve({})};
      window.quick=quickTrade({def:{type:'DIGITMATCH',barrier:7,label:'Matches 7'}},null)`);
  await waitFor(()=>ev('qResolve!==null'));
  ev(`state.market='R_100'; qResolve({proposal:{id:'quick',ask_price:1,payout:2}})`);
  await ev('quick');
  check('quick quote cannot prompt or buy after a market change', ev(`reqs.filter(r=>r.buy).length===0 && document.getElementById('modalBack').classList.contains('hidden')`));

  ev(`state.market='R_50'; window.reqs=[]; socket.request=req=>{reqs.push(req); if(req.proposal)return Promise.resolve({proposal:{id:'quick2',ask_price:1,payout:2}});return Promise.resolve({})};
      window.quick=quickTrade({def:{type:'DIGITMATCH',barrier:7,label:'Matches 7'}},null)`);
  await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`));
  ev(`quickTrade({def:{type:'DIGITMATCH',barrier:7,label:'Matches 7'}},null)`);
  check('concurrent quick clicks cannot create overlapping confirmations', ev(`reqs.filter(r=>r.proposal).length===1`));
  ev(`state.auth.loginid='VRTC_OTHER'; closeModal(true)`);
  await ev('quick');
  check('quick confirmation cannot buy on a changed account', ev(`reqs.filter(r=>r.buy).length===0`));
  ev(`state.auth.loginid='VRTC_TEST'`);

  ev(`state.accountType='real'; validateBotSettings(); document.getElementById('btnBotStart').click()`);
  const autoConfirmation = await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`));
  check('Auto Bot real-account confirmation opens', autoConfirmation);
  ev(`socket.generation++; closeModal(true)`);
  await sleep(20);
  check('connection replacement during confirmation cancels Auto Bot start', ev(`!state.bot.running`));
  ev(`state.accountType='demo'`);

  ev(`window.firstModal=confirmDialog('First','first','OK',false); window.secondModal=confirmDialog('Second','second','OK',false)`);
  check('a second confirmation cannot replace the first', !(await ev('secondModal')) && ev(`document.getElementById('modalTitle').textContent==='First'`));
  ev('closeModal(true)');
  check('the original confirmation still resolves', await ev('firstModal'));

  ev(`socket.request=req=>Promise.resolve({profit_table:{next_cursor:'page2',transactions:[{contract_id:55,contract_type:'CALL',shortcode:'CALL_R_100_19.55_123',buy_price:10,sell_price:19.55,payout:19.55}]}})`);
  await ev('realLoadProfitTable()');
  check('trade history uses documented contract_type rather than a shortcode fragment', ev(`state.trades[0].contract_type==='CALL' && document.getElementById('tradesBody').textContent.includes('Rise')`));
  await ev('realLoadMoreTrades()');
  check('older trade history also retains the documented contract type', ev(`state.trades.length===2 && state.trades[1].contract_type==='CALL'`));
  ev(`socket.stream=(key,req,handler)=>{window.manualWatch=handler;return Promise.resolve()}; socket.forget=()=>{}; realSubscribeOpenContract(778,'DIGITDIFF'); manualWatch({proposal_open_contract:{contract_id:778,is_sold:0,profit:'0',buy_price:1,payout:2}})`);
  check('open contract uses purchased request type when Deriv omits it', ev(`state.openContract.contract_type==='DIGITDIFF' && document.getElementById('openContract').textContent.includes('Differs')`));
  ev(`window.prevTrades=state.localTrades.length; manualWatch({proposal_open_contract:{contract_id:778,is_sold:1,profit:null,buy_price:1,payout:2}})`);
  check('incomplete manual settlement does not fabricate a zero-profit win', ev(`state.localTrades.length===prevTrades && state.openContract && document.getElementById('openContract').textContent.includes('—')`));
  check('incomplete settlement is identified as pending', ev(`document.getElementById('openHint').textContent==='Settlement pending'`));
  ev(`manualWatch({proposal_open_contract:{contract_id:778,is_sold:1,profit:1,buy_price:1,payout:2}})`);
  check('manual settlement immediately clears the position and live badge', ev(`!state.openContract && document.getElementById('openHint').textContent==='No open position' && document.getElementById('mtDrawerCount').classList.contains('hidden') && state.localTrades.length===prevTrades+1`));
  ev(`realSubscribeOpenContract(779,'CALL'); manualWatch({proposal_open_contract:{contract_id:778,is_sold:1,profit:1}})`);
  check('manual watcher ignores a frame for another contract', ev(`state.localTrades.length===prevTrades+1 && !state.openContract`));

  // Inspect the toast timers without waiting in real time; warnings/errors remain
  // readable and routine messages cannot displace them during rapid trading.
  ev(`window.realTimer=window.setTimeout; window.toastTimers=[]; window.setTimeout=(fn,delay)=>{toastTimers.push({fn,delay});return 1}; document.getElementById('toasts').innerHTML=''; toast('Bought','confirmed','ok');`);
  check('routine notices appear immediately and start fading after 2.2 seconds', ev(`document.querySelector('#toasts .toast').textContent.includes('Bought') && toastTimers[0].delay===2200`));
  ev(`toastTimers[0].fn()`);
  check('routine notice fades quickly and is removed', ev(`document.querySelector('#toasts .toast').style.opacity==='0' && toastTimers[1].delay===130`));
  ev(`toastTimers[1].fn(); toast('Warning','check positions','warn');toast('Error','check account','err')`);
  check('warnings and errors have longer reading time', ev(`toastTimers[2].delay===5000 && toastTimers[3].delay===7000`));
  ev(`toast('routine 1','x','ok');toast('routine 2','x','ok')`);
  check('routine notices cannot evict safety messages', ev(`document.querySelector('#toasts .warn') && document.querySelector('#toasts .err') && document.querySelectorAll('#toasts .toast').length===3`));
  ev(`window.setTimeout=realTimer; document.getElementById('toasts').innerHTML=''`);


  // Picker path previously referenced a missing function. Unknown types fail closed.
  ev(`window.pick=chooseOptionsAccount([{account_id:'CR_ONE',account_type:'real',currency:'USD'},{account_id:'CR_TWO',account_type:'real',currency:'USD'}],'token','oauth')`);
  check('multiple real accounts open the picker', ev(`!document.getElementById('accountPickBack').classList.contains('hidden') && document.querySelectorAll('#accountPickList button').length===2`));
  ev(`document.querySelectorAll('#accountPickList button')[1].click()`);
  check('selected real account still requires explicit confirmation', (await ev('pick')).account.account_id==='CR_TWO' && !(await ev('pick')).skipRealConfirm);
  check('unknown account type is rejected without connecting', !(await ev(`connectOptionsAccount({account_id:'UNKNOWN'},'token','oauth',{})`)));
  ev(`tradeFromSignal({def:{type:'DIGITDIFF',barrier:7,label:'Differs 7'}})`);
  check('signal prefill updates direction buttons and selected barrier', ev(`document.getElementById('btnBuy').dataset.dir==='DIGITMATCH' && document.getElementById('btnBuyAlt').dataset.dir==='DIGITDIFF' && document.getElementById('barrier').value==='7' && document.querySelector('#digitPick button.active').dataset.d==='7'`));
  ev(`document.getElementById('ct').value='DIGITOVER'; document.getElementById('barrier').value='4'; state.stake=1;`);

  // Painting ticks must not secretly request another forced quote: that used to
  // bypass the preview limiter and continued even while Analysis was open.
  ev(`window.paintScheduleCalls=[];scheduleProposal=force=>paintScheduleCalls.push(force);state.tab='analysis';renderTickPanel(state.market)`);
  check('painting a tick never schedules a forced proposal',ev(`paintScheduleCalls.length===0`));
  ev(`Markets.push('R_50',{epoch:1999999995,quote:'10.0001',pip_size:4})`);
  check('hidden manual ticket does not schedule previews on live ticks',ev(`paintScheduleCalls.length===0`));
  ev(`state.tab='manual';Markets.push('R_50',{epoch:1999999996,quote:'10.0002',pip_size:4})`);
  check('visible ticket schedules one non-forced refresh per tick',ev(`paintScheduleCalls.length===1 && !paintScheduleCalls[0]`));

  // Live ticket previews are unnecessary while bots run, and are paced when idle.
  ev(`clearTimeout(proposalDebounce);state.tab='manual';state.bot.running=false;DBots.running=false;state.bot.tradeInFlight=false;state.bot.pendingContract=null;DBots.pending=null;proposalBackoffUntil=0;ticketPreviewAt=0;ticketDirty=true;window.previewReqs=[];socket.request=req=>{previewReqs.push(req);return Promise.resolve({proposal:{id:'preview',contract_type:req.contract_type,ask_price:1,payout:2}})}`);
  await ev(`refreshProposal()`);
  ev(`ticketDirty=true`); await ev(`refreshProposal()`);
  check('live preview requests are paced instead of repeated for each tick',ev(`previewReqs.length===2 && ticketDirty`));
  ev(`clearTimeout(proposalDebounce);state.bot.running=true;ticketPreviewAt=0`);await ev(`refreshProposal(true)`);
  check('manual previews pause while an Auto Bot is running',ev(`previewReqs.length===2`));
  ev(`state.bot.running=false;DBots.running=true`);await ev(`refreshProposal(true)`);
  check('manual previews pause while a DBot is running',ev(`previewReqs.length===2`));
  ev(`DBots.running=false;state.tab='signals'`);await ev(`refreshProposal(true)`);
  check('manual previews pause when the ticket is not visible',ev(`previewReqs.length===2`));
  ev(`state.tab='manual';ticketPreviewAt=0;socket.request=req=>{previewReqs.push(req);return Promise.reject({code:'RateLimit',message:'You have reached the rate limit for proposal.'})}`);await ev(`refreshProposal(true)`);
  check('preview rate limit starts backoff without a retry storm',ev(`previewReqs.length===4 && proposalBackoffRemaining()>14000`));
  await ev(`refreshProposal(true)`);check('backoff blocks forced preview refreshes',ev(`previewReqs.length===4`));
  ev(`clearTimeout(proposalDebounce);proposalDebounce=null;proposalBackoffUntil=0;proposalRateStrikes=0;proposalRateLast=0;ticketPreviewAt=0;ticketDirty=true;window.previewReqs=[];socket.request=req=>{previewReqs.push(req);return Promise.resolve({proposal:{id:'p',ask_price:1,payout:2}})}`);
  await ev(`refreshProposal(true)`); await ev(`refreshProposal(true)`);
  check('rapid forced preview changes are also paced', ev(`previewReqs.length===2 && ticketDirty`));
  ev(`clearTimeout(proposalDebounce);proposalDebounce=null; state.proposal=null;state.proposalAlt=null;window.limitReqs=[];window.savedToast=toast;window.rateNotices=[];toast=(title,msg)=>rateNotices.push({title,msg});socket.request=req=>{limitReqs.push(req);return Promise.reject({code:'RateLimit',message:'You have reached the rate limit for proposal.'})}`);
  await ev(`instantBuy('up')`);
  check('manual proposal limit starts shared backoff without sending a buy',ev(`limitReqs.length===1 && !limitReqs.some(r=>r.buy) && proposalBackoffRemaining()>29000 && rateNotices.some(n=>n.title==='Pricing paused')`));
  await ev(`instantBuy('up')`);await ev(`quickTrade({def:{type:'DIGITMATCH',barrier:7,label:'Matches 7'}},null)`);
  check('manual and quick pricing honor the same active backoff',ev(`limitReqs.length===1 && !limitReqs.some(r=>r.buy)`));
  ev(`proposalBackoffUntil=0;proposalRateStrikes=0;proposalRateLast=0;window.rateNotices=[]`);
  await ev(`quickTrade({def:{type:'DIGITMATCH',barrier:7,label:'Matches 7'}},null)`);
  check('quick proposal limits activate backoff and never submit a buy',ev(`limitReqs.length===2 && proposalBackoffRemaining()>29000 && !limitReqs.some(r=>r.buy) && rateNotices.some(n=>n.title==='Pricing paused')`));
  ev(`window.rateNotices=[];socket.emit('error',{label:'quick proposal',code:'RateLimit',message:'rate limit for proposal'});`);
  check('quick proposal limit does not also create a generic API popup',ev(`rateNotices.length===0`));
  ev(`socket._lastErrToast=0;socket.emit('error',{label:'quick buy',code:'RateLimit',message:'rate limit for buy'});`);
  check('buy errors are not hidden by proposal popup suppression',ev(`rateNotices.some(n=>n.title==='Deriv API')`));
  ev(`toast=savedToast;clearTimeout(proposalDebounce);proposalDebounce=null;proposalBackoffUntil=0;proposalRateStrikes=0;proposalRateLast=0;`);

  ev(`window.reqs=[]; state.proposal=null; state.bot.running=true; state.bot.tradeInFlight=false; state.bot.pendingContract=null;
      DBots.running=true; DBots.pending=null; DBots.signalTradeInFlight=false; DBots.tradeInFlight=false;
      socket.request=req=>{reqs.push(req); if(req.proposal)return Promise.resolve({proposal:{id:'unknown',contract_type:req.contract_type,ask_price:1}}); if(req.buy)return Promise.reject({code:'CLOSED',message:'connection lost'});return Promise.resolve({})}`);
  await ev(`instantBuy('up')`);
  check('unknown manual buy stops both bots and locks all new orders', ev(`state.orderUncertain && !state.bot.running && !DBots.running && document.getElementById('btnBuy').disabled`));
  ev(`window.before=reqs.length; instantBuy('up'); quickTrade({def:{type:'DIGITMATCH',barrier:7,label:'Matches 7'}},null); document.getElementById('btnBotStart').click(); DBots.start()`);
  await sleep(20);
  check('unknown order blocks manual, quick, Auto Bot and DBot restarts', ev(`reqs.length===before && !state.bot.running && !DBots.running`));

  const errors=jsdomErrors.filter(e=>!/HTMLCanvasElement|navigation|not implemented/i.test(e));
  if(errors.length) check('no unexpected page errors',false,errors.join('; '));
  console.log(`\n${passed} passed, ${failed} failed`);
  dom.window.close();
  process.exitCode=failed?1:0;
})().catch(err=>{console.error(err);dom.window.close();process.exitCode=2});
