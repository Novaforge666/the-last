"use strict";
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");
const html = fs.readFileSync(path.join(__dirname, "..", "landing.html"), "utf8");
const dom = new JSDOM(html, { url: "https://the-last-weld.vercel.app/landing.html" });
const doc = dom.window.document;
let passed = 0, failed = 0;
function check(name, value) {
  if (value) { passed++; console.log("  PASS " + name); }
  else { failed++; console.log("  FAIL " + name); }
}
const login = doc.getElementById("loginBtn"), signup = doc.getElementById("signupBtn");
check("standalone landing logo blinks in a seven-second loop and respects reduced motion", !!doc.querySelector('.hero-mark .living-mark .logo-eye') && /\.hero-mark \.logo-eye\{[^}]*animation:logo-blink 7s/.test(html) && html.includes('prefers-reduced-motion:reduce'));
check("standalone logo has ordered blink, glitch, star twinkle and gold arrow glints", html.includes('7%,8%{transform:scaleY(1)}') && !!doc.querySelector('.hero-mark .logo-arrow-glitter .logo-arrow-trace') && doc.querySelectorAll('.hero-mark .logo-arrow-spark').length === 2 && html.includes('animation:arrow-glint 3s'));
check("standalone glitch and star use the same seven-second loop", !!doc.querySelector('.hero-mark .logo-stage .logo-static') && !!doc.querySelector('.hero-mark .logo-star path') && html.includes('animation:logo-glitch-motion 7s') && html.includes('animation:logo-star-twinkle 7s') && html.includes('0%,14%,23%,100%{opacity:0'));
check("standalone logo includes the steady golden halo", !!doc.querySelector('.hero-mark .living-mark .logo-aura[aria-hidden="true"]') && html.includes("background:url('/assets/tick-extinction-gold-outline-glow.png')"));
check("standalone header and emblem use the gold-outlined logo and matching favicon", Array.from(doc.querySelectorAll('.brand img, .hero-mark .living-mark img')).length === 2 && Array.from(doc.querySelectorAll('.brand img, .hero-mark .living-mark img')).every(img => img.getAttribute("src") === "/assets/tick-extinction-gold-outline.webp") && doc.querySelector('.logo-eye path[stroke]').getAttribute("stroke") === "#f3b51c" && doc.querySelector('link[rel="icon"]').getAttribute("href") === "/assets/tick-extinction-gold-outline-icon.png");
check("sign-up is immediately next to the login button", !!login && login.nextElementSibling === signup);
check("login still opens the terminal OAuth entry point", login && login.getAttribute("href") === "/?app=1");
check("sign-up links directly to Deriv's official registration page", signup && signup.href === "https://home.deriv.com/dashboard/signup?lang=en");
check("external sign-up opens safely in a new tab", signup && signup.target === "_blank" && signup.relList.contains("noopener") && signup.relList.contains("noreferrer"));
check("visitors are told to return and log in after signing up", doc.querySelector(".hint").textContent.includes("return here to log in"));
check("guest terminal access is preserved", !!doc.querySelector('.cta a[href="/?app=1"]:not(#loginBtn)'));
console.log(`\n${passed} passed, ${failed} failed`);
dom.window.close();
process.exit(failed ? 1 : 0);
