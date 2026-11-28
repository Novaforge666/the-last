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
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=2});
