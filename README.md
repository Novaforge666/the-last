# Tick Extinction — Deriv Trading Terminal

A zero-build trading terminal for Deriv markets, including synthetic indices and other available markets. The whole UI lives
in **`index.html`** (HTML + CSS + vanilla JS inline): no frameworks, no
bundler, no mock data. The only server-side code is two small Vercel Functions:
`api/deriv-oauth-token.js` (the OAuth 2.0 code → token exchange Deriv requires a
backend to do) and `api/deriv-rest.js` (a narrow same-origin relay used only
when the browser cannot read Deriv's REST responses because of CORS).

The chart's top-left market selector and the Entry Points **Market to scan** selector share the selected chart, manual-trade and signal market. Bot markets are configured separately. The selectors load the current `active_symbols` list from Deriv, grouped by market. The ten original volatility indices remain available as a fallback if discovery fails. Closed and suspended markets are labelled and trading is blocked until refreshed as open. Contract types, durations and symbols vary by account and market; Deriv's proposal remains the authority. The existing all-market signal scan still covers the original ten volatility indices.

Market data, quotes, proposals, balances and trades come from Deriv's official
Options API:

| Purpose | Endpoint |
| --- | --- |
| Guest market data | `wss://api.derivws.com/trading/v1/options/ws/public` |
| Authenticated trading | `wss://api.derivws.com/trading/v1/options/ws/demo\|real?otp=…` (single-use OTP) |
| REST (accounts, OTP) | `https://api.derivws.com/trading/v1/options/…` |
| OAuth authorize | `https://auth.deriv.com/oauth2/auth` |
| OAuth token exchange | `https://auth.deriv.com/oauth2/token` (server-side only) |

## What's inside

| Tab | Contents |
| --- | --- |
| **Manual Trade** | Live tick and canvas chart, plus a last-digit strip: a green cursor marks the latest live digit on both the chart strip and the Last Digit Prediction grid, gold shows the most frequent digit(s), and blue shows the least frequent digit(s) in the selected window. Tied extremes share a color; a perfectly even distribution has no high/low color. The barrier selection remains independent. Contract ticket (Over / Under / Even / Odd / Matches / Differs / Rise / Fall), live `proposal` preview, Buy via `buy`, open-contract panel (`proposal_open_contract`) and recent trades (`profit_table`). |
| **Auto Bots** | Auto scan plus four existing strategies — digit streak, digit frequency threshold, even/odd imbalance, martingale recovery. Digit streak requires Over/Under and chooses fade or continuation based on the above/below trigger; Even/Odd requires an Even/Odd contract and martingale's losing-tick entry requires a digit contract. Incompatible selections are blocked with an explanation. **Auto scan** samples up to five randomly chosen open catalogue markets per cycle and ranks digit signals across Even/Odd, Matches/Differs, Over 0–8 and Under 1–9 alongside Rise/Fall. Rise/Fall uses an unvalidated price-momentum heuristic: at least 7 of the last 10 changes in the same direction, with net movement agreeing; flat changes do not count. These eight terminal contract types are not every contract offered by Deriv. It checks a fresh live feed and revalidates the initial entry after the quote, then repeats the selected 1-tick contract on the next available ticks without rescanning; unavailable contracts are skipped. Auto Scan allows only one of its own orders or open contracts at a time, so network and settlement delays can cause missed ticks. Other manual trades are separate. Set stake, positive take profit and stop loss, max consecutive losses and optional bounded martingale. The score describes past ticks and has not been validated as a reliable prediction. Stop loss and take profit are checked after settlement and can be exceeded; martingale can rapidly multiply losses. Leave the app connected and monitor it; the bot stops on connection loss or an uncertain order. Test with a demo account first. Settings for market, contract, stake, take profit, stop loss, max consecutive losses, cooldown and execution mode. **Continuous** (default): once an entry point is found the bot stays armed and repeats the same contract on the next available ticks with no cooldown, until take profit / stop loss / max losses stops it. **Signal only** keeps the old behaviour — re-arm and wait for the next entry point after every trade. Live log, session P/L and win rate. Demo by default; a real account needs an explicit confirmation. |
| **Free bots** | Pythia, Janus, Hecate, Orpheus, Narcissus, Icarus, Chronos and Tabula Rasa. Janus (Over/Under), Hecate (Even/Odd), Orpheus (Differs) and Narcissus (Matches) are signal-driven executors: configure market, stake, TP, SL and optional martingale in DBots, then start them only via a matching **Entry now** signal. Pythia buys Over 3 after three consecutive digits at or below 3; Icarus buys Rise for five ticks on the next available ticks; Chronos buys Over 5 on the next available ticks. Tabula Rasa is a blank template with no purchase logic and cannot run until purchase blocks are added. All strategies are subject to their configured risk limits and order/settlement locks. |
| **Bot Editor** | Editing and parameters only: the block canvas, the **My bots** library (drag and drop, file picker, or the bundled sample), and the Run settings (stake, take profit, stop loss, cooldown). The canvas Stake editor and Setup stake use the same saved starting amount. Stake progression may change later purchases if martingale or a bot's own supported logic changes the stake. Each bot is parsed into its trade definition (market, contract, barrier, duration), variables, before / during / after purchase stacks and full block tree, then stored in `localStorage`. The runner evaluates the supported block subset on eligible live ticks, buys through `proposal` + `buy`, watches the contract, applies take profit / stop loss and logs everything. The **Execution speed** switch is real: **FAST** checks the next available ticks with no cooldown gap; a quote, buy, or unsettled contract still blocks the next order; **NORMAL** applies the configured cooldown. Unsupported blocks are listed and **block the run** rather than being emulated. Export downloads the XML again. |
| **Analysis** | Last 1000 ticks loaded with `ticks_history` and kept live, digit distribution bars with a 25/50/100/250/500/1000 window switch, even/odd ratio, Over/Under probability table for every barrier, Matches/Differs probability table for every digit (plus the rate at which the newest digit repeats the previous one), colour-coded last-digit strip, hot/cold digits and streaks. |
| **Entry Points** | Over/Under, Matches/Differs and Even/Odd families display signal cards based on recent streaks and, for digit contracts, hot/cold zones. Configure the matching bot and market first; press **Entry now** on that same market to set the bot's contract and prediction from the signal and buy immediately. The bot then repeats the same 1-tick contract on the next available ticks without further analysis, with one order at a time, until stopped or TP, SL, max losses or a martingale limit is reached. Settings and saved bot identity are preserved, including when older saved bots are upgraded. Real accounts require confirmation. Entry signals are descriptive, not predictions, and martingale can magnify losses. “Trade this” opens a manual ticket; “Quick” quotes a single 1-tick trade. |

Proposal usage: automatic manual-ticket previews are paced to at most one pair every 30 seconds on ticks, with changes coalesced to at most one pair every 3 seconds. Previews pause when the ticket is hidden or a bot is active; a manual buy can still request a quote. When Deriv rate-limits a **proposal**, preview, manual, quick-trade and bot pricing share a pause with increasing delays (30, 60, up to 120 seconds). Bots resume on an eligible tick or scan; a warning is logged. Other clients can share Deriv's limits, so this cannot guarantee rejection-free operation. A submitted buy is never automatically retried; an uncertain buy response stops trading until positions are checked. Rate-limit pauses can cause missed ticks, and an automatically resumed bot still risks losses—stop it if you do not want it to continue.

Core plumbing: a WebSocket helper with `req_id` request/response matching,
auto-reconnect with backoff, a 30-second ping heartbeat, subscription restore
after a reconnect, **OAuth 2.0 login (Authorization Code + PKCE)**, an optional
**API-token login** (PAT → REST account discovery → single-use OTP WebSocket),
an account picker for logins with several Options accounts, REST calls that fall
back to a same-origin relay when CORS blocks the direct read, and a header with
Demo/Real badge, live `balance` subscription and logout. After login, the top-left three-dot control opens a full-height drawer for theme, language and logout. Guests can change theme or language in the header. English, Spanish, French and Kiswahili are available for navigation and account controls; trading, confirmation and risk details remain in English. The language preference is saved locally.

## 1. Register the application

Everything is driven by one constant at the top of the `<script>` block:

```js
const APP_ID = "350V848Kr6DwMKS6qzG73";   // <- client_id of the registered app
```

That app must be registered in the [Deriv developer dashboard](https://developers.deriv.com)
as an **OAuth 2.0 application** with:

- **Redirect URI:** `https://the-last-weld.vercel.app/` — byte-for-byte, including
  `https`, the host and the trailing slash. Deriv compares it exactly; a mismatch
  fails authorization with `redirect_uri` mismatch and the token exchange with
  `invalid_grant`.
- **Scope:** `trade`. The page requests `scope=trade` only. Asking for a scope the
  app does not have produces `invalid_scope`.
- **Client id:** the same value as `APP_ID`.

For the fallback **API token** button, create a PAT with the `trade` scope. PATs
must come from a PAT-type application; keep the app id and the token from the
same kind of application.

If `APP_ID` is left as the placeholder, the page still streams live ticks but
shows a banner and refuses to start login — there is no silent fallback to a
public app id.

## 2. How the OAuth login works

1. **Generate PKCE.** A random 64-byte `code_verifier` (base64url) and
   `code_challenge = BASE64URL(SHA256(verifier))`, plus a random `state`. The
   verifier and state are kept in `sessionStorage` for this tab only.
2. **Redirect** to
   `https://auth.deriv.com/oauth2/auth?response_type=code&client_id=…&redirect_uri=…&scope=trade&state=…&code_challenge=…&code_challenge_method=S256`.
3. Deriv shows its own login/consent screens and returns to the registered
   redirect URI with `?code=…&state=…` (or `?error=…&error_description=…`).
4. **Verify `state`** against the stored value. A mismatch aborts the login.
   `code`, `state` and any error parameters are then stripped from the address
   bar with `history.replaceState`, so a refresh cannot replay the code.
5. **Exchange the code** with a same-origin `POST /api/deriv-oauth-token`. The
   Function validates the body (code length, PKCE verifier shape, client id,
   redirect-URI allowlist) and forwards a form-encoded request to
   `https://auth.deriv.com/oauth2/token`. It stores and logs nothing.
6. **Pick an account.** The access token is used as a Bearer token against
   `GET https://api.derivws.com/trading/v1/options/accounts`. The page restores
   the account used before, otherwise prefers a demo account, otherwise uses the
   only account, otherwise opens the account picker. Selecting a real account
   requires confirmation; restoring a previously selected account skips that
   connection confirmation. Manual trading remains one-click on real accounts.
   Once logged in, use **Switch account** in the header to select another active
   demo or real Options account returned by Deriv. Switching to real money asks
   for confirmation. Cancelling keeps the current session. Trading is paused
   during the switch; stop bots and wait for locally tracked orders and positions
   to settle. The current account's portfolio must also be successfully checked
   and empty. An unknown order must be checked in Deriv before reloading. The
   switch then obtains an account-specific OTP and reconnects; balance, quotes,
   positions and displayed trade history are reset for the selected account.
   If Deriv does not list a real Options account, this app cannot create or
   enable one for you. A network error after reconnection starts may require
   waiting for the socket to reconnect or logging in again.
7. **Connect the trading socket.** `POST …/accounts/{id}/otp` returns a
   single-use WebSocket URL. That socket is already authenticated, so the page
   never sends an `authorize` message. OTP URLs expire, so every reconnect mints
   a fresh one through the stored token.

REST calls (`GET /accounts`, `POST /otp`) go to `https://api.derivws.com`
directly. If the browser cannot read that response (a CORS preflight rejection
surfaces as a plain network error in `fetch`), the same call is retried once
through `POST /api/deriv-rest`. That relay accepts only those two Options paths,
forwards the caller's Bearer token (and `Deriv-App-ID` for PATs) verbatim,
stores and logs nothing, and returns Deriv's status and body unchanged.

Properties:

- Tokens live in `sessionStorage` only. Closing the tab forgets them.
- OAuth Bearer tokens are sent **without** a `Deriv-App-ID` header; PAT requests
  include it.
- **No refresh token.** Deriv does not issue them to third-party apps. When
  `expires_in` elapses (or any REST call returns `401`), the page clears the
  session and asks the user to log in again — which reruns the PKCE flow.

## 3. API-token login (removed)

**This section no longer describes working UI.** Login is OAuth-only: the
"API token" button, paste field and account finder were removed, so there is no
way to sign in with a PAT from the page. The PAT helpers
(`PAT_TOKEN_KEY`, `isPat()`, `getStoredPatToken()`) and the `authKind === "pat"`
branch in `api/deriv-rest.js` still exist but are unreachable from the UI.

The original instructions are kept below only as reference for anyone who wants
to restore the feature.

### Original API-token flow (not currently reachable)

1. Create a PAT with the `trade` scope in the developer dashboard.
2. Click **API token** (top right), paste it, press **Find accounts**.
3. Pick an account. Demo connects immediately; real asks first.
4. The token is kept in `sessionStorage` for this tab and sent only to Deriv. It
   is never written to the repository, the page source, analytics or logs.

Under the hood this is `GET /trading/v1/options/accounts` with
`Authorization: Bearer …` + `Deriv-App-ID: …`, then `POST …/{account_id}/otp`,
then the returned `wss://…/ws/demo|real?otp=…` URL.

## 3a. Building a bot without XML

The DBots rail has a **＋ Build bot** button that opens a four-step builder
(Trade parameters · Purchase conditions · Trade options · Sell & restart).
It does not invent a new file format: it loads the bundled template, rewrites
the fields you chose into that XML, and imports the result through the same
`add()` path as a pasted file. So anything you build is a real, inspectable,
exportable DBot file, and it inherits the same block-subset limits.

The **Run panel** beside the canvas has three tabs — Summary, Transactions,
Journal — instead of stacked panels. Summary leads with six stat tiles (total
stake, total payout, runs, contracts lost, contracts won, total P/L) and a
**Reset stats** button that is disabled while a bot is running.

## 3b. DBots — running Deriv Bot `.xml` files

Deriv Bot saves a strategy as a Blockly XML file (`<xml is_dbot="true">` with
`trade_definition`, `before_purchase`, `during_purchase` and `after_purchase`
blocks). The **DBots** tab reads that format directly:

1. **Import** — drop the `.xml` on the drop zone, click it, or press
   *Load sample* to load `over3_1tick_bot.xml` (Over 3 on Volatility 100 (1s),
   1 tick, entry after three digits ≤ 3 in a row). The file is parsed in the
   browser and kept in `localStorage`; nothing is uploaded.
2. **Inspect** — the panel shows what was understood: market, contract,
   barrier, duration, every variable with its initial value, a warning list,
   and the full block tree. Anything the parser could not resolve is stated
   explicitly (for example a contract type it cannot trade).
3. **Run** — *Run settings* overrides Stake, Take profit, Stop loss and
   Cooldown; the file's own `Stake` / `TakeProfit` / `StopLoss` variables are
   used as defaults. On a **real** account a confirmation dialog is required
   first. The bot needs a login (OAuth or API token) but nothing else.
4. **Export** — *Download XML* saves the stored file back out unchanged.

### Supported block subset

| Area | Blocks |
| --- | --- |
| Trade definition | `trade_definition_market`, `trade_definition_tradetype`, `trade_definition_contracttype`, `trade_definition_tradeoptions` (duration, prediction/barrier, amount), restart-on-error |
| Before / after purchase | `variables_set`, `variables_get`, `math_change`, `controls_if` (including `elseif` / `else`), `controls_repeat_ext`, `controls_whileUntil`, `purchase`, `trade_again`, `notify`, `text_print` |
| Expressions | `math_number`, `math_constant`, `text`, `logic_boolean`, `last_digit`, `total_profit`, `math_arithmetic`, `math_single`, `math_modulo`, `math_round`, `logic_compare`, `logic_operation`, `logic_negate` |

Contracts map straight across: Digit Over / Under / Even / Odd / Matches /
Differs and Rise / Fall. The Over/Under digit is read from the `PREDICTION`
value (or the trade-option field, or a purchase-block field), including the
`<shadow>` blocks DBot writes there.

### Deliberate limits

- The runner is **not** a Blockly VM. A file that uses a block outside the
  table above is flagged in the warning list and the start button stays
  disabled — it will never trade on a guess.
- `controls_repeat_ext` and `controls_whileUntil` are capped (500 iterations,
  5 000 statements per evaluation) so a bad loop cannot hang the tab.
- Trading is driven by the ticks this tab already streams; the tab must stay
  open. Closing it stops the bot (no server-side copy runs).
- A DBot file describes a strategy, not a guarantee. Every file is shown with
  the same risk language as the rest of the terminal.
- `bots/over3_1tick_bot.xml` is the copy that ships with the page (it is also
  embedded in `index.html` for the zero-request first load).

## 3c. Landing page and the OAuth gate

`index.html` contains a welcome screen shown once per tab session. Its animated
prices are illustrative simulations; the terminal uses Deriv's live data.
`landing.html` remains available as a separate landing page.

| Visitor arrives at | What happens |
| --- | --- |
| `/` without a session | the embedded welcome appears; Launch opens the terminal |
| `/` after Launch in the same tab, or with a session | the terminal |
| `/?app=1` | the terminal directly |
| `/?code=…`, `/?state=…` or `/?error=…` | the terminal, allowing OAuth callback processing |

The welcome screen includes a link to Deriv's official sign-up page, opened in
a new tab. Existing `landing.html` links to `/?app=1`. Both paths keep
`location.pathname` at `/` so the registered OAuth redirect URI remains
`https://the-last-weld.vercel.app/`. OAuth login requires the hosted serverless
endpoints; the standalone offline copy is guest-only.

## 4. Deploy

The repository is deployed on Vercel with no build step:

- `index.html` is served from the repository root.
- `api/deriv-oauth-token.js` and `api/deriv-rest.js` are picked up automatically
  as Node.js Functions (plain `module.exports = handler(req, res)`, global
  `fetch`, no dependencies, no environment variables required).

To deploy your own copy:

1. Import the repository into Vercel (framework preset **Other**, empty build
   command, empty output directory).
2. Register the resulting `https://<project>.vercel.app/` URL as the OAuth
   redirect URI and update `APP_ID` if you use a different client id.
3. Push. Vercel redeploys `main` automatically.

Any static host can serve the guest view, but OAuth login needs an equivalent
same-origin POST endpoint that forwards the exchange to
`https://auth.deriv.com/oauth2/token` (and, for browsers that block Deriv's
CORS, a relay equivalent to `api/deriv-rest.js`). A purely static host has
nowhere to keep the token exchange off the browser, so the **API token** path is
the fallback there.

The repository is deployed at **<https://the-last-weld.vercel.app>**, with the
domain `the-last-weld.vercel.app` attached to the project.

For local development, `vercel dev` serves both the page and the Function at
`http://localhost:3000/`. The Function's redirect-URI allowlist accepts
`http://localhost` and `https://*.vercel.app` only.

## Risk warning

Trading Deriv products carries a high risk of losing money rapidly. Signals, hit rates and bots on this site describe
past ticks only and **do not guarantee profit**. This is an independent
third-party client, not affiliated with or endorsed by Deriv.

Deriv Bot `.xml` files imported on the DBots tab are third-party strategies.
The importer shows exactly which blocks it understood and refuses to start a
bot that uses blocks it cannot execute; that is a safety limit, not an
endorsement of the strategy.

## Fixed defects worth remembering

- **DBots never traded.** Two independent bugs, both silent:
  1. `DBots.runtime()` called `lastDigit(t.quote, sym)` but `sym` was never
     declared or passed — every evaluation threw `ReferenceError`. Because
     `Markets.push()` wraps listeners in `try/catch` to protect the feed, the
     failure produced no message at all: the bot logged "Streaming…", showed as
     running, and never traded.
  2. `DBots.start()` shadowed the global `money()` formatter with
     `const money = this.moneyFor(...)` and then called `money(stake)` a few
     lines later. The `TypeError` was thrown from `begin()` **after**
     `this.running = true`, so the bot reported itself as running while never
     subscribing to ticks.
  Both are fixed, the local is now `mm`, and a runner-level failure in the tick
  handler is reported and stops the bot instead of vanishing.
- **Digit percentages and feed precision.** The analysis and ticket default to
  the last 1000 ticks, with synchronized window controls. Last digits use the
  decimal precision returned by the tick/history API; each percentage is the
  actual digit count divided by the available window, independently rounded for
  display. Rounded labels need not sum to exactly 100%. A direct comparison
  requires the same symbol, sample, timing, precision and rounding; visual
  agreement with Deriv Trader or Deriv Bot has not been verified here.
- **Disconnects and uncertain orders.** Bots stop when the connection is lost;
  the tick buffer is reloaded before signals can be used again. An already-sent
  buy cannot be cancelled, so its contract stays tracked after stopping. If the
  buy response is lost, new manual, Quick and bot orders are locked for that
  page session and running bots are stopped: check Deriv's positions and history
  before reloading or placing another trade. TP and SL are checked on settlement,
  not guaranteed execution prices or loss caps.
- **Manual ticket safety.** Cached prices are used only for the same account,
  connection, contract and ticket parameters. An old quote response cannot
  replace the current ticket. If a price moves or a proposal expires, the manual
  order is not silently retried: review the refreshed quote and click again.
  Manual and automated stake-based quotes above the requested stake are rejected.
  Quick confirmations are cancelled if the account or market changes, and
  purchases are never queued across a reconnect. If a bot settlement lacks a
  numeric profit, it stops and keeps the contract locked until a complete
  settlement arrives; check Deriv positions and history before proceeding.
  Automated runners stop on a trade error instead of repeatedly submitting on
  successive ticks. Distinct tick events are processed even when they share a
  timestamp; execution can still be delayed or missed while an order is in flight.
- **Tab and signal usability.** Arrow keys, Home and End navigate the primary
  tabs. Entry Now rechecks the latest buffered ticks when clicked, while the
  all-market scan is a dated snapshot, not a continuously refreshed signal.

## Known limits

- **No token refresh.** Re-login is required when the access token expires or a
  request returns `401`. Deriv does not offer refresh tokens to third-party apps.
- **Exact redirect URI.** Trailing slash, scheme and host must match the
  dashboard entry. Preview deployments on other `*.vercel.app` hosts will pass
  the Function's allowlist but still be rejected by Deriv unless that URL is
  registered too.
- **One account at a time.** Switching accounts restarts the socket with a fresh
  OTP; open contracts stay on Deriv and reappear in the trades table.
- **Rate limits.** `ticks_history` and `profit_table` are throttled by Deriv; the
  market scan batches five markets per request and the trades table pages 25 rows
  at a time.
- **Never paste a token into chat or a commit.** If a token was shared anywhere
  outside Deriv, revoke and rotate it in the dashboard.
- **Login is real, not simulated.** If Deriv rejects the app (`invalid_client`,
  redirect mismatch, `invalid_scope`), the banner shows the provider's error text
  as-is.

## Theme

Two references are combined:

- **THE VERT** (the-vert-eight.vercel.app) supplies the identity — night-black
  surfaces (`#070707`), rounded cards, Syne display type, Inter body copy,
  JetBrains Mono for numbers, pill controls, and one hot yellow signal colour
  (`#facc15`) that is only ever used for live state and the primary action.
- **DBTraders** supplies the layout language of a trading product — a compact
  dark shell, a tab rail, a grid of bordered cards with soft elevation, a
  ticker/readout band, green/red market semantics (`#22c55e` / `#ef4444`), and
  pill-shaped status chips.

Concretely: the header brand is Syne `TICK *EXTINCTION*` with its gold occult-tech emblem;
tabs are a segmented pill rail with the active tab filled yellow; every panel
is a 16 px rounded card with a subtle inner highlight; panel titles are Syne
with a glowing yellow tick; market numbers, balances and tables use JetBrains
Mono with tabular figures; the price chart is emerald when rising and red when
falling; form controls are rounded with a yellow focus ring. A readout pill row
under the tabs shows connection, market, last quote, last digit, account and
balance.

### Simulated integration tests

Run `cd tests && npm ci && npm test` with Node.js 22.22.2 or newer in the 22.x line (or a jsdom-supported newer release). The tests cover dynamic market discovery, signal-driven bots, market data, tab controls and manual-order safety with a simulated WebSocket; they do not connect to Deriv or place real trades.

## Usability and device testing

The terminal keeps its existing horizontal, scrollable navigation, trading flows and bot controls. On smaller screens the Manual Trade workspace includes a shortcut to the ticket; the market selector remains in the chart above it. The theme preference is shared by the terminal and welcome pages. Inline messages explain the existing stake adjustment and Auto Bot validation; they do not alter trading rules.

See [UX-TEST-CHECKLIST.md](UX-TEST-CHECKLIST.md) for phone, tablet, desktop, keyboard, theme and demo-only checks. The automated tests mock Deriv and do not verify live execution.
