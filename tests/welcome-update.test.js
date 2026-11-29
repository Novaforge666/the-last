'use strict';
// Checks the uploaded welcome without real API calls or authenticated trading.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) { if (ok) { passed++; console.log('  PASS ' + name); } else { failed++; console.log('  FAIL ' + name); } }
class FakeSocket { constructor() { this.readyState=0; } send() {} close() { this.readyState=3; } }
function open(url, seen) {
  const vc = new VirtualConsole();
  return new JSDOM(html, { url, runScripts:'dangerously', pretendToBeVisual:true, virtualConsole:vc,
    beforeParse(w) { w.WebSocket=FakeSocket; w.scrollTo=()=>{}; if (seen) w.sessionStorage.setItem('tf.seen','1'); } });
}
(async () => {
  const root = open('https://the-last-weld.vercel.app/');
  const doc = root.window.document;
  check('first root visit displays embedded welcome', !!doc.querySelector('#tfWelcome iframe'));
  const iframe = doc.querySelector('#tfWelcome iframe');
  check('welcome source restores valid closing script tags', iframe && !iframe.srcdoc.includes('<\\/script>') && iframe.srcdoc.includes('</script>'));
  const welcome = new JSDOM(iframe.srcdoc).window.document;
  check('welcome features the original large animated emblem', !!welcome.querySelector('.hero-art img[src="/assets/tick-extinction-gold-outline.webp"]') && welcome.querySelector('style').textContent.includes('mark-breathe'));
  check('embedded welcome logo includes a seven-second blinking eye', !!welcome.querySelector('.hero-art .living-mark .logo-eye') && /\.hero-art \.logo-eye\{[^}]*animation:logo-blink 7s/.test(welcome.querySelector('style').textContent));
  check('embedded welcome has ordered blink, glitch, star twinkle and gold arrow glints', welcome.querySelector('style').textContent.includes('7%,8%{transform:scaleY(1)}') && !!welcome.querySelector('.hero-art .logo-arrow-glitter .logo-arrow-trace') && welcome.querySelectorAll('.hero-art .logo-arrow-spark').length === 2 && welcome.querySelector('style').textContent.includes('animation:arrow-glint 3s'));
  check('embedded welcome glitch and star share the seven-second sequence', !!welcome.querySelector('.hero-art .logo-stage .logo-static') && !!welcome.querySelector('.hero-art .logo-star path') && welcome.querySelector('style').textContent.includes('animation:logo-glitch-motion 7s') && welcome.querySelector('style').textContent.includes('animation:logo-star-twinkle 7s'));
  check('embedded welcome includes the steady golden halo', !!welcome.querySelector('.hero-art .living-mark .logo-aura[aria-hidden="true"]') && welcome.querySelector('style').textContent.includes("background:url('/assets/tick-extinction-gold-outline-glow.png')"));
  check('welcome header and emblem use the gold-outlined logo', welcome.querySelector('.logo img').getAttribute('src') === '/assets/tick-extinction-gold-outline.webp' && welcome.querySelector('.hero-art .logo-eye path[stroke]').getAttribute('stroke') === '#f3b51c');
  check('welcome greeting and reduced motion support are present', welcome.body.textContent.includes('Welcome to Tick Extinction') && welcome.querySelector('style').textContent.includes('prefers-reduced-motion'));
  const signup = welcome.querySelector('a[href="https://home.deriv.com/dashboard/signup?lang=en"]');
  check('embedded welcome retains official Deriv sign-up', signup && signup.target==='_blank' && signup.relList.contains('noopener') && signup.relList.contains('noreferrer'));
  check('welcome explicitly marks animation as simulated', welcome.body.textContent.includes('simulated ticks'));
  root.window.dispatchEvent(new root.window.MessageEvent('message',{data:'tf-launch',source:iframe.contentWindow}));
  check('launch closes welcome and remembers choice', !doc.getElementById('tfWelcome') && root.window.sessionStorage.getItem('tf.seen')==='1');
  // Verify the hosted login still advances to PKCE rather than the standalone-only guard.
  root.window.eval("makePkce = () => Promise.resolve({verifier:'v',challenge:'c',state:'s'})");
  await root.window.eval('startLogin()');
  check('hosted login still initiates OAuth PKCE', root.window.eval('state.loginPending') && root.window.sessionStorage.getItem('tickforge.pkce.verifier') === 'v');
  root.window.close();
  for (const [label,url,seen] of [
    ['explicit app','https://the-last-weld.vercel.app/?app=1',false],
    ['OAuth callback','https://the-last-weld.vercel.app/?error=denied',false],
    ['return visit','https://the-last-weld.vercel.app/',true]
  ]) {
    const d = open(url,seen);
    check(label+' bypasses welcome', !d.window.document.getElementById('tfWelcome'));
    d.window.close();
  }
  // Simulate OAuth without contacting Deriv. The overlay must follow the real
  // async work and must not cover account choice, failure messages or consent.
  const auth = open('https://the-last-weld.vercel.app/?app=1', true);
  await new Promise(resolve => auth.window.document.addEventListener('DOMContentLoaded', resolve, {once:true}));
  const w = auth.window, adoc = w.document;
  function callback() {
    w.history.replaceState({}, '', '/?code=test&state=expected');
    w.sessionStorage.setItem('tickforge.pkce.verifier', 'verifier');
    w.sessionStorage.setItem('tickforge.pkce.state', 'expected');
  }
  callback();
  w.eval(`exchangeOAuthCode = () => new Promise(resolve => { window.resolveExchange = resolve; });
    fetchOptionsAccounts = () => Promise.resolve([{account_id:'R1',account_type:'real'}, {account_id:'R2',account_type:'real'}]);`);
  const pending = w.eval('handleOAuthCallback()');
  check('OAuth return does not claim authorization before token exchange', !adoc.querySelector('#tfAuthLoading'));
  w.resolveExchange({token:'fake'});
  // Allow account lookup and the real account picker to run.
  await new Promise(resolve => setTimeout(resolve, 0));
  check('account picker is never covered by welcome screen', !adoc.querySelector('#tfAuthLoading') && !adoc.querySelector('#accountPickBack').classList.contains('hidden'));
  adoc.querySelector('#accountPickDisconnect').click();
  await pending;
  callback();
  w.eval("exchangeOAuthCode = () => Promise.reject(new Error('exchange failed'))");
  await w.eval('handleOAuthCallback()');
  check('OAuth failure removes loading and preserves error', !adoc.querySelector('#tfAuthLoading') && w.eval('state.loginFailed'));
  callback();
  w.eval(`exchangeOAuthCode = () => Promise.resolve({token:'fake'});
    fetchOptionsAccounts = () => new Promise(resolve => { window.resolveAccounts = resolve; });`);
  const dismissed = w.eval('handleOAuthCallback()');
  await Promise.resolve();
  check('successful OAuth displays Tuesday greeting and watermark', !!adoc.querySelector('#tfAuthLoading .tf-auth-watermark') && adoc.querySelector('#tfAuthGreeting').textContent === 'Ah, another Tuesday, trader. Hi.');
  check('OAuth watermark and loading vector have a red iris and gold outline', adoc.querySelector('#tfAuthLoading .tf-auth-watermark').getAttribute('src') === '/assets/tick-extinction-gold-outline.webp' && !!adoc.querySelector('#tfAuthLoading .tf-auth-iris') && !!adoc.querySelector('#tfAuthLoading .tf-auth-eye-outline'));
  w.eval(`updateOAuthGreeting({nickname:'<img src=x onerror=alert(1)>'})`);
  check('nickname is displayed as text, not HTML', adoc.querySelector('#tfAuthGreeting').textContent.includes('<img') && !adoc.querySelector('#tfAuthGreeting img'));
  w.eval('updateOAuthGreeting({})');
  check('missing nickname uses friendly fallback', adoc.querySelector('#tfAuthGreeting').textContent.includes('trader'));
  adoc.querySelector('#tfAuthLoading button').click();
  check('welcome can be dismissed without cancelling OAuth', !adoc.querySelector('#tfAuthLoading'));
  w.resolveAccounts([]);
  await dismissed;
  callback();
  w.eval(`exchangeOAuthCode = () => Promise.resolve({token:'fake'});
    fetchOptionsAccounts = () => Promise.resolve([{account_id:'D1',account_type:'demo', nickname:'Nova'}]);
    connectOptionsAccount = () => Promise.resolve(true);`);
  const completed = await w.eval('handleOAuthCallback()');
  check('successful connection proceeds while greeting completes', completed && adoc.querySelector('#tfAuthGreeting').textContent === 'Ah, another Tuesday, Nova. Hi.');
  w.eval('hideOAuthLoading()');
  // Verify deadline without waiting five real seconds or depending on real OAuth.
  w.eval(`window.savedTimeout = window.setTimeout; window.savedClearTimeout = window.clearTimeout;
    window.setTimeout = (fn, ms) => { window.welcomeTimeout = {fn, ms}; return 123; };
    window.clearTimeout = () => {}; showOAuthLoading();`);
  check('welcome sequence is capped at five seconds', w.welcomeTimeout.ms === 5000);
  w.welcomeTimeout.fn();
  check('welcome automatically disappears at its deadline', !adoc.querySelector('#tfAuthLoading'));
  w.eval('window.setTimeout = window.savedTimeout; window.clearTimeout = window.savedClearTimeout');
  auth.window.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=2});
