"use strict";
// Simulated Options accounts and orders only; no network or real money.
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
let passed=0, failed=0, next=0, buys=[];
function check(name, ok) { if(ok) { passed++; console.log('  PASS '+name); } else { failed++; console.log('  FAIL '+name); } }
const sleep = ms => new Promise(r=>setTimeout(r,ms));
async function waitFor(fn) { for(let i=0;i<400;i++) { if(fn()) return true; await sleep(10); } return false; }
class FakeWebSocket {
  constructor(url) { this.url=url; this.readyState=0; setTimeout(()=>{ this.readyState=1; if(this.onopen)this.onopen(); },0); }
  send(data) {
    const m=JSON.parse(data), real=this.url.includes('CR123'); let out={};
    if(m.balance) out={balance:{balance:real?250:500,currency:real?'EUR':'USD'},subscription:{id:'sub'+(++next)}};
    else if(m.profit_table) out={profit_table:{transactions:[{contract_id:real?222:111,buy_price:1,sell_price:2}],next_cursor:null}};
    else if(m.portfolio) out={portfolio:{contracts:[]}};
    else if(m.proposal) out={proposal:{id:'quote',ask_price:1,payout:1.9}};
    else if(m.buy) { buys.push({url:this.url,body:m}); out={buy:{contract_id:500+buys.length,buy_price:1,payout:1.9}}; }
    else if(m.proposal_open_contract) out={proposal_open_contract:{contract_id:m.contract_id,is_sold:0,buy_price:1,payout:1.9},subscription:{id:'sub'+(++next)}};
    else if(m.ticks_history) out={history:{prices:['100.1','100.2'],times:[1700000000,1700000001]}};
    else if(m.ticks) out={tick:{quote:'100.1',epoch:1700000001,symbol:m.ticks},subscription:{id:'sub'+(++next)}};
    else if(m.ping) out={ping:'pong'};
    setTimeout(()=>{ if(this.onmessage) this.onmessage({data:JSON.stringify({...out,req_id:m.req_id})}); },0);
  }
  close(){this.readyState=3;if(this.onclose)this.onclose({code:1000});}
}
const vc=new VirtualConsole();
const dom=new JSDOM(html,{url:'http://localhost/?app=1',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){w.WebSocket=FakeWebSocket;w.fetch=()=>Promise.reject(Error('disabled'));}});
const ev=s=>dom.window.eval(s);
(async()=>{
 await waitFor(()=>ev('socket.status=== "open"')); await sleep(50);
 ev(`window.accounts=[{account_id:'VRTC123',account_type:'demo',currency:'USD',balance:500,status:'active'},{account_id:'CR123',account_type:'real',currency:'EUR',balance:250,status:'active'}];
   fetchOptionsAccounts=async()=>accounts; window.otpRequests=[]; fetchOptionsWsUrl=async id=>{otpRequests.push(id); return 'wss://api.derivws.com/'+id};
   storeSession('oauth','fake-token','VRTC123',Date.now()+3600000); state.optionsAccount=accounts[0]; state.optionsApplied=false; applyOptionsAuth();
   scheduleProposal=()=>{}; state.market='R_50';`);
 await sleep(50);
 check('switch button visible when logged in',ev(`!document.getElementById('btnSwitchAccount').classList.contains('hidden')`));
 ev(`window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`));
 check('picker displays both accounts and disables the current account',ev(`document.querySelectorAll('#accountPickList button').length===2 && document.querySelector('#accountPickList button').disabled`));
 check('picker locks trading and logout',ev(`state.accountSwitching && document.getElementById('btnBuy').disabled && document.getElementById('btnLogout').disabled`));
 ev(`document.getElementById('accountPickDisconnect').click()`); await ev('sw');
 check('picker cancel keeps demo session',ev(`state.auth.loginid==='VRTC123' && !state.accountSwitching && getSessionAccountId('oauth')==='VRTC123'`));
 ev(`window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`));
 ev(`document.querySelectorAll('#accountPickList button')[1].click()`); await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`));
 check('real account confirmation warns about real money',ev(`document.getElementById('modalBack').textContent.includes('real-money')`));
 ev('closeModal(false)'); await ev('sw');
 check('rejecting real confirmation preserves demo',ev(`state.auth.loginid==='VRTC123' && getSessionAccountId('oauth')==='VRTC123'`));
 ev(`window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`));
 ev(`document.querySelectorAll('#accountPickList button')[1].click()`); await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`));
 ev('closeModal(true)'); await ev('sw'); await waitFor(()=>ev(`state.auth && state.auth.loginid==='CR123'`)); await sleep(60);
 check('demo to real uses account-specific OTP socket',ev(`state.auth.loginid==='CR123' && state.accountType==='real' && socket.ws.url.endsWith('/CR123') && getSessionAccountId('oauth')==='CR123'`));
 check('new account balance and history are isolated',ev(`state.balance===250 && state.currency==='EUR' && state.trades.length===1 && state.trades[0].contract_id===222 && state.localTrades.length===0`));
 check('real-account switch consumes exactly one freshly minted OTP',ev(`otpRequests.filter(id=>id==='CR123').length===1`));
 // A genuine drop still stops bots, restores account streams with a fresh OTP,
 // and re-primes history before any new signal or bot entry is allowed.
 ev(`window.realSocket=socket.ws;socket.ws.close();socket.connect()`);
 await waitFor(()=>ev(`socket.ws!==realSocket && socket.status==='open' && Markets.buf('R_50').primed`)); await sleep(50);
 check('real-account reconnect mints one new OTP and retains the account',ev(`otpRequests.filter(id=>id==='CR123').length===2 && state.auth.loginid==='CR123' && socket.ws.url.endsWith('/CR123')`));
 check('restored real-account tick stream re-primes history',ev(`Markets.buf('R_50').live && Markets.buf('R_50').primed && Markets.buf('R_50').ticks.length>=2`));
 ev(`window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`)); ev(`document.querySelectorAll('#accountPickList button')[0].click()`); await ev('sw'); await waitFor(()=>ev(`state.auth && state.auth.loginid==='VRTC123'`)); await sleep(60);
 check('real to demo reconnects without real confirmation',ev(`state.accountType==='demo' && socket.ws.url.endsWith('/VRTC123') && state.balance===500 && state.trades[0].contract_id===111`));
 // Explicitly exercise each local safety blocker before any discovery happens.
 const blockers=['state.orderUncertain','state.bot.uncertainOrder','DBots.uncertainOrder','buyInFlight','signalBotStarting','state.bot.running','state.bot.starting','state.bot.tradeInFlight','DBots.running','DBots.starting','DBots.busy','DBots.tradeInFlight','DBots.signalTradeInFlight'];
 for(const b of blockers) { ev(`${b}=true`); check('blocks switch: '+b,ev(`!!accountSwitchProblem()`)); ev(`${b}=false`); }
 for(const b of ['state.bot.pendingContract','DBots.pending']) { ev(`${b}=42`); check('blocks switch: '+b,ev('!!accountSwitchProblem()')); ev(`${b}=null`); }
 ev(`window.handlers={}; window.oldStream=socket.stream; window.oldForget=socket.forget; socket.stream=(k,r,fn)=>{handlers[k]=fn;return Promise.resolve()}; socket.forget=()=>{}; subscribeOpenContract(901,'CALL'); subscribeOpenContract(902,'PUT');`);
 check('multiple manual contracts independently block switching',ev(`state.manualContracts.size===2 && !!accountSwitchProblem()`));
 ev(`handlers['poc:902']({proposal_open_contract:{contract_id:902,is_sold:1,profit:1,buy_price:1,payout:2}})`);
 check('settling latest contract keeps older contract tracked',ev(`state.manualContracts.size===1 && !!accountSwitchProblem()`));
 ev(`handlers['poc:901']({proposal_open_contract:{contract_id:901,is_sold:1,profit:null}})`);
 check('incomplete settlement remains blocked',ev(`state.manualContracts.size===1 && !!accountSwitchProblem()`));
 ev(`handlers['poc:901']({proposal_open_contract:{contract_id:901,is_sold:1,profit:1,buy_price:1,payout:2}}); socket.stream=oldStream;socket.forget=oldForget;`);
 check('confirmed settlements release all manual watches',ev(`state.manualContracts.size===0 && !state.openContract`));
 // Discovery and OTP failures leave the original account untouched.
 ev(`fetchOptionsAccounts=async()=>{throw {message:'lookup failed'}};window.sw=switchOptionsAccount()`); await ev('sw');
 check('account lookup failure keeps original session',ev(`state.auth.loginid==='VRTC123' && !state.accountSwitching`));
 ev(`fetchOptionsAccounts=async()=>accounts; fetchOptionsWsUrl=async()=>{throw {message:'otp failed'}};window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`)); ev(`document.querySelectorAll('#accountPickList button')[1].click()`); await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`)); ev('closeModal(true)'); await ev('sw');
 check('OTP failure keeps original session',ev(`state.auth.loginid==='VRTC123' && getSessionAccountId('oauth')==='VRTC123'`));
 ev(`fetchOptionsWsUrl=async id=>'wss://api.derivws.com/'+id; window.realRequest=socket.request.bind(socket);socket.request=(r,...a)=>r.portfolio?Promise.resolve({portfolio:{contracts:[{contract_id:1}]}}):realRequest(r,...a);window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`)); ev(`document.querySelectorAll('#accountPickList button')[1].click()`); await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`)); ev('closeModal(true)'); await ev('sw');
 check('server open portfolio prevents switching',ev(`state.auth.loginid==='VRTC123' && !state.accountSwitching`));
 ev(`socket.request=(r,...a)=>r.portfolio?Promise.reject({message:'portfolio unavailable'}):realRequest(r,...a);window.sw=switchOptionsAccount()`);
 await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`)); ev(`document.querySelectorAll('#accountPickList button')[1].click()`); await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`)); ev('closeModal(true)'); await ev('sw');
 check('failed portfolio verification preserves session',ev(`state.auth.loginid==='VRTC123' && !state.accountSwitching`));
 ev(`socket.request=realRequest; window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`));
 const before=buys.length;
 await ev(`instantBuy('up')`); await ev(`quickTrade({def:{type:'CALL',label:'Rise'}},null)`); await ev(`runSignalBot({def:{type:'CALL'}},null)`); ev(`document.getElementById('btnBotStart').click()`); await ev(`DBots.start()`);
 check('switching blocks manual, quick, Entry Now and bot starts',buys.length===before && ev(`!state.bot.running && !DBots.running && !signalBotStarting`));
 ev(`document.getElementById('accountPickDisconnect').click()`); await ev('sw');
 // Concurrent switches cannot open duplicate pickers, and stale discovery cannot commit.
 ev(`window.discoveryCalls=0; window.discoveryResolve=null;fetchOptionsAccounts=()=>{discoveryCalls++;return new Promise(r=>discoveryResolve=r)};window.sw=switchOptionsAccount();window.sw2=switchOptionsAccount()`);
 await ev('sw2'); check('concurrent switch is ignored',ev(`discoveryCalls===1 && state.accountSwitching`));
 ev(`socket.generation++; discoveryResolve(accounts)`); await ev('sw');
 check('connection change during discovery aborts switch',ev(`state.auth.loginid==='VRTC123' && !state.accountSwitching && document.getElementById('accountPickBack').classList.contains('hidden')`));
 ev(`fetchOptionsAccounts=async()=>accounts`);
 // A delayed history response cannot overwrite a newly switched account.
 ev(`window.pendingHistory=null;socket.request=(r,...a)=>r.profit_table?new Promise(resolve=>pendingHistory=resolve):realRequest(r,...a);window.historyJob=loadProfitTable()`); await waitFor(()=>ev('pendingHistory!==null')); ev(`window.oldHistoryResolve=pendingHistory`);
 ev(`window.sw=switchOptionsAccount()`); await waitFor(()=>ev(`!document.getElementById('accountPickBack').classList.contains('hidden')`)); ev(`document.querySelectorAll('#accountPickList button')[1].click()`); await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`)); ev('closeModal(true)'); await ev('sw'); await waitFor(()=>ev(`state.auth && state.auth.loginid==='CR123'`));
 ev(`oldHistoryResolve({profit_table:{transactions:[{contract_id:999,buy_price:1,sell_price:2}]}})`); await ev('historyJob');
 check('stale demo history cannot overwrite real account',ev(`!state.trades.some(t=>t.contract_id===999)`));
 // Mock a real quick trade and verify price and account context; no real order is sent.
 ev(`socket.request=realRequest;state.balance=250;state.currency='EUR';window.trade=quickTrade({def:{type:'CALL',label:'Rise'}},null)`); await waitFor(()=>ev(`!document.getElementById('modalBack').classList.contains('hidden')`));
 check('real quick trade displays explicit real money confirmation',ev(`document.getElementById('modalBack').textContent.includes('REAL MONEY')`)); ev('closeModal(true)'); await ev('trade');
 check('simulated real buy uses the real socket and confirmed price',buys.length===before+1 && buys[buys.length-1].url.endsWith('/CR123') && buys[buys.length-1].body.price===1);
 // Manual buttons remain intentionally one-click on real accounts, with a visible warning.
 ev(`state.stake=1;document.getElementById('stake').value='1';document.getElementById('ct').value='CALL';state.proposal=null;state.proposalAlt=null;window.manualJob=instantBuy('up')`); await ev('manualJob');
 check('simulated real manual order uses the selected account',buys.length===before+2 && buys[buys.length-1].url.endsWith('/CR123'));
 check('real account warning states manual buttons buy immediately',ev(`document.body.textContent.includes('Manual trade buttons buy immediately')`));
 console.log(`\n${passed} passed, ${failed} failed`); dom.window.close(); if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
