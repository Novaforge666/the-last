# Bot Editor — functional and technical handoff for another AI

## 0. Snapshot, purpose and reading instructions

This document describes the **existing Bot Editor in Tick Extinction**, as implemented in the repository snapshot at commit [`093eda60ce9a0b0cf2d4cb5328fd926a33540f1b`][commit]. It is intended to be pasted or handed to another AI together with the source links below. It describes observed code, not a promise of profitability, a substitute for Deriv documentation, or proof that live trading works in every account or market.

**Important history:** The connection/settlement change in PR #53 was reverted in PR #54. The proposed replacement engine from `the-bot` was never integrated or deployed; it is not present in this snapshot. Do not assume the later, reverted connection and settlement fixes or the staged replacement are present. The site retains its original custom Bot Editor and runner. Check the current deployment and source again before changing or trading.

**Scope:** This is a read-only explanation, not a request to modify, deploy, log in, trade, or migrate anything. The source code and tests are authoritative if they disagree with comments, UI copy, this document, or the README. Do not put bearer tokens, account details or private environment values in a handoff.

## 1. What the tab is

The Bot Editor is a browser-side tool for importing, inspecting, configuring and running a **subset** of Deriv Bot/Blockly XML strategies. The actual implementation is `DBots`, a large vanilla-JavaScript object in the terminal's single [`index.html`][engine]. The page also owns the market-data store, WebSocket, OAuth account, manual trading, Auto Bots and Entry Points. There is no separate bot execution server. If the browser/app stops or disconnects, the automation cannot be relied on to keep running.

Its canvas is a **custom HTML visualization of parsed XML**, not a full Blockly workspace and not the separate `the-bot` React/Blockly app. Users can move visual cards and edit certain existing values; the source does not provide a general-purpose drag-and-snap toolbox for arbitrarily composing every Blockly statement. Importing a file does not mean the entire original Deriv Bot language is implemented. [Source: editor markup][ui], [DBots parser and supported blocks][parser], [canvas navigation/editing][canvas].

Navigation surfaces:

- **Free bots** opens a named template into Bot Editor. Opening a template does not itself place an order.
- **Bot Editor** provides the library, XML controls, simplified canvas, setup and checks, Run/Stop, speed switch and Results drawer.
- **Entry Points** can start one of the four matching signal-driven gallery bots after the bot and market are configured.
- **Auto Bots** are a separate engine; Auto Scan has explicit coordination with this editor.
- **Manual Trade** remains a separate flow. Its normal real/demo buy is one-click, not subject to the bot-start confirmation described below. Do not claim every real trade requires a confirmation. [Sources: UI][ui], [gallery][gallery], [signal handoff][signal], [manual buy][manual].

## 2. User-visible interface

### 2.1 Library, import and export

The left rail opens **Library**, **Block outline/Checks**, **transaction history**, **import**, **export**, zoom in/out and reset. The side drawer has Library, Setup and Checks sections. In the Library, users select or remove saved records, use the file picker or drop a file on the designated import area, and load the bundled sample. An empty state also offers import and sample buttons. The UI says the XML is parsed locally rather than uploaded.

`readFile` uses `FileReader`, checks the file size against 2 MiB and checks the extension/MIME when provided. `add` additionally limits string length, parses the XML, normalizes the filename to `.xml`, deduplicates the bundled sample or identical name/content, adds the record at the front, and caps the library at 40 entries. The library is stored in browser `localStorage` under `tickforge.dbots.v1`; storage is local to that browser/origin, not a server-side account backup. On a first visit with no library key, the embedded Over 3 sample is added. A bot can be selected or removed only subject to the code's running/busy/pending guards. Export creates a local XML Blob download of the selected record. [Sources: storage/parser][parser], [library/import/export][library], [event wiring][wiring].

The UI says the canvas can accept dropped XML, but the explicit file drag/drop handlers in this snapshot are wired to `dbotsDrop` in the Library; do not assume a drop anywhere on the canvas is implemented without checking the current code. [Source][wiring].

### 2.2 Canvas and editing

The canvas renders cards for trade parameters, initialization variables, trade options, money management, and before/during/after-purchase stacks. The lifecycle stacks are readable outlines, not a general code editor. Individual cards can be dragged visually; blank space pans, Ctrl/Cmd + wheel changes zoom, and buttons control zoom/reset. Zoom is clamped to 50–160%. `tickforge.dbots.canvas.v1` stores the selected bot ID, zoom and card positions; it is a single saved layout record, not an unlimited per-bot layout database. [Source][canvas].

Editable pills expose:

| Group | Values |
|---|---|
| Trade definition | Market, trade family, contract type, candle interval, restart buy/sell field, restart-on-error field. |
| Trade options | Duration, stake, prediction digit when enabled. |
| Runner money management | Take profit, stop loss, martingale toggle, multiplier, maximum martingale steps, maximum consecutive losses. |
| Setup drawer | Starting stake, take profit, stop loss and cooldown seconds. |

Editing parses the XML again, writes specific fields/variables/options, serializes it, saves and re-parses. Contract edits update both the definition and existing purchase-block contract fields. Stake in the canvas and Setup uses the shared per-bot saved stake, and the canvas stake edit also updates an existing recognized XML stake variable. TP/SL canvas edits update per-bot settings and mirror matching `TakeProfit`/`StopLoss` variables when present. Martingale, multiplier and maximum-step/loss settings are primarily terminal-local settings and are not guaranteed to travel with exported XML. Values such as candle and restart flags can be displayed/edited without implying that the custom interpreter implements all corresponding native Deriv Bot semantics. Editing is blocked while the selected bot is starting, running, busy or pending. [Sources: edit model and settings][editmodel], [XML mutation][editapply].

The **＋ Build bot** dialog is a four-page form built by modifying the embedded sample XML, not a general Blockly builder. It provides market and digit contract; a last-digit ≤/≥ condition and streak; duration, prediction and stake; TP/SL and restart-on-error; plus name. It creates a library record. It offers six digit contract types, condition digit 0–9, streak 1–20, duration 1–10 ticks, and a minimum stake of 0.35. It uses the sample lifecycle and therefore must be checked after generation; it does not prove an imported or generated strategy will be accepted by Deriv or earn a profit. [Sources: builder markup][ui], [builder generation][builder].

### 2.3 Checks, results and controls

- **Checks** displays parser issues, selected strategy metadata and a nested block outline. It displays up to six issue messages in the selected-bot summary. The circular **AI** button opens Checks; the inspected code does not call a generative AI service.
- **Risk Disclaimer** displays a warning about synthetic indices, independence of past ticks, and possible losses.
- **Run/Stop** starts or stops browser-run automation. The RUN indicator appears in the tab while running.
- **NORMAL** observes the configured cooldown between eligible repeat trades; **FAST** skips that gap. Neither bypasses the runner's in-flight/pending-contract checks or guarantees a trade on each tick. Signal-mode repeat handling has its own path and sets cooldown to zero.
- **Results** has Summary, Transactions and Journal. Summary shows totals from the local transaction array, wins/losses and session P/L. Transactions show purchase ID, contract, barrier, stake, payout and open/profit state. Journal shows recent log entries. The local arrays cap transactions at 100 and logs at 400; the journal renderer shows the last 120 entries. Clear empties the journal and transaction list; Reset stats resets displayed counters when not running. These views are not a definitive Deriv account statement and are not persisted as the account's complete trade history. [Sources: UI][ui], [checks/results][results], [statistics and events][wiring].

## 3. Strategy files and interpretation

### 3.1 XML parsing

`DOMParser` parses `application/xml`; parse rejects malformed XML, a non-`xml` root, no top-level `<block>`, or no top-level `trade_definition` and no `before_purchase`. `blockFromEl` turns `<block>` and `<shadow>` nodes into objects containing `type`, `fields`, `values`, `shadows`, `statements`, `mutation` and `next`. A written value block takes precedence over a shadow; `walk` visits tree branches and next chains. It builds roots for trade definition and before/during/after lifecycles. [Source][parser].

The analyzer extracts market symbol, contract, duration/unit, prediction/barrier (including common shadows/fields), a purchase contract, literal initialized variables, candle/restart flags, issues and block types. It recognizes these trade codes: `DIGITOVER`, `DIGITUNDER`, `DIGITEVEN`, `DIGITODD`, `DIGITMATCH`, `DIGITDIFF`, `CALL`, `PUT`; `RISE`/`FALL` map to `CALL`/`PUT`. A missing digit barrier defaults to 3 with a warning. It resolves a market against the terminal's current `MARKETS` catalogue; unavailable/unsupported markets stop a run. `purchaseContract` is extracted by scanning purchase blocks; do not assume multiple dynamically chosen purchase types behave as a full Blockly interpreter would. [Source][parser].

### 3.2 Executable subset

Reachable lifecycle blocks are checked against explicit allowlists. Unsupported reachable types appear in `blocking` and prevent starting. Supported expression block types are:

```
math_number, math_constant, text, variables_get, last_digit, total_profit,
math_arithmetic, math_single, math_modulo, math_round, logic_compare,
logic_operation, logic_negate, logic_boolean
```

Supported statement block types are:

```
variables_set, math_change, controls_if, controls_repeat_ext,
controls_whileUntil, purchase, trade_again, notify, text_print
```

The lists are **type-level, not a guarantee that every operator or field is implemented**. For example `math_single` supports NEG, ABS, ROOT and POW10 in this snapshot; unknown operations return `NaN`. Arithmetic supports add/subtract/multiply/divide/power; division/modulo by zero returns 0. `controls_if` handles IF/DO, else-if and else via mutation; repeat and while/until are capped at 500 iterations. `runStack` has a 5,000-statement-chain guard and value evaluation has a 100,000-step guard. `purchase` and `trade_again` return signals to the runner; notify/print add a journal entry. Inspect exact code for truthiness, shadow handling and edge cases before assuming Deriv Blockly parity. `text_join` is a display hint but is **not** in the executable allowlists. [Sources: allowlists][parser], [interpreter][interpreter].

**Critical limitation:** The parser inspects and displays `during_purchase`, and includes its reachable types in blocking checks, but this snapshot calls `runStack` for the before and after stacks—not the during stack. It does not execute arbitrary in-contract logic merely because that logic appears in the UI. Also, startup seeds `vars` from literal `variables_set` values found by the parser; it does not execute the full initialization stack as a general Blockly program. The analyzer warns that other duration units are passed through, but the order path actually uses seconds only for `s` and otherwise uses ticks. Supported-type validation alone is therefore not proof of full behavioral equivalence. Treat these as limitations when evaluating a strategy. [Sources: parser][parser], [interpreter call sites and runner][execution].

## 4. Runtime lifecycle and trading safety

### 4.1 Account and prerequisites

The bot uses the terminal's currently selected Deriv Options account, OAuth session state and authenticated WebSocket; it does not maintain a separate `the-bot` login. The terminal obtains accounts and an account-specific single-use WebSocket OTP via its Deriv REST flow. OAuth exchange and REST proxy are Vercel functions. Access tokens are session-oriented; do not copy token values or put them in a persistent bot file. The public guest WebSocket supplies market data; trading needs the authenticated account socket. [Sources: connection code][socket], [account/OTP][account], [OAuth token handler][oauthapi], [REST handler][restapi].

`DBots.start` checks account switching, selected bot, unknown-order lock, busy/pending state, Auto Scan conflict, authentication, socket status, parse errors, unsupported lifecycle blocks, presence of a purchase block in `before_purchase`, current market availability, selected signal identity/market where applicable, stake/balance and saved settings. On a **real account**, a confirmation dialog describes bot/account/market, stake, stop loss, take profit and martingale; after confirmation the code rechecks account/token, socket generation/status, market, selected bot/XML, configuration and selected conflicts. Demo start has no equivalent real-money dialog. Start initializes session counters, captures settings, ensures market data and begins waiting for ticks or a signal. [Source][start].

The account-switch guard blocks switching when order status is unknown, when relevant bots/orders are starting/running/in flight/pending, or while tracked manual/open contracts remain. It is not a substitute for querying Deriv if state is uncertain. Logout and connection-loss handlers stop a running bot. Reconnection may restore subscriptions, but bots are not silently resumed; pending/unresolved positions still need careful handling. [Sources: switch guard][accountswitch], [disconnect/logout][disconnect], [socket][socket].

### 4.2 Tick → proposal → buy → settlement

The runtime keeps variables, last digit, total profit and step count. `Markets.onChange` dispatches matching market ticks to the running DBot. `onTick` first checks running, busy, trade-in-flight, signal-in-flight, pending contract, proposal backoff, market, duplicate buffered tick and cooldown. It checks TP/SL and max losses, then evaluates `BEFORE_PURCHASE_STACK` unless it is a signal-mode repeat. A `purchase` result triggers the order flow. [Sources: runtime/interpreter][interpreter], [tick loop][tick], [listener][gallery].

Conceptually:

```text
select/import XML -> parse/check -> set bot-specific parameters
-> authenticate/select account -> Run (confirm real account)
-> receive eligible tick -> evaluate before_purchase
-> purchase signal -> request proposal once -> validate quote/stake/balance/run
-> submit buy once -> require contract_id -> watch proposal_open_contract
-> confirmed sold + profit -> record result/risk gates -> after_purchase
-> trade_again ? wait for cooldown/next eligible tick : stop
```

`placeTrade` submits a stake-basis proposal with selected contract, currency, duration, symbol and optional barrier. It rejects an unusable proposal, a quoted ask exceeding requested stake, insufficient known balance, or a stopped/changed run or unavailable market before submitting a buy. It sends the buy through the shared socket; it does **not** intentionally repeat a submitted buy. A timeout, close, socket or send error, or a buy response without a contract ID, sets an unknown-order lock and stops trading; the user is told to check Deriv positions/history before any retry or reload. An API-level rejection is different from an ambiguous transport failure. Proposal rate limiting has separate backoff handling. The lock in this snapshot is runtime state, not a durable proof of the account's positions after a page reload. [Sources: request/uncertainty][proposal], [order flow][order].

Once a contract ID is known, the runner tracks `pending`, registers a `proposal_open_contract` watcher and records a local transaction. A sold message without a valid profit is not treated as complete: it keeps the pending lock and stops the bot if still running. On complete settlement it clears pending, updates P/L, transactions, win/loss and progression, then applies risk limits. Stop does not cancel an already submitted buy or sell an open contract; the code attempts to keep the order/contract watched until resolved. Network loss, page closure, server behavior and the reverted watcher-timing fixes limit what can be guaranteed. [Source][settlement].

Risk handling: a nonnegative profit is counted as a win in this implementation. A loss increments the loss streak; optional martingale computes `baseStake * multiplier^step` with a 1,000,000 cap, stops on exhausted steps, max consecutive losses or an unaffordable next stake, and resets on a win. TP/SL are checked against realized session P/L, so a final loss or gain can cross the threshold; they are not guaranteed fill-price limits. Normal non-signal execution runs `AFTERPURCHASE_STACK` and stops if it does not return `trade_again`. Signal mode instead keeps repeating the selected signal until stopped/risk-gated, bypassing the usual after-purchase path in `onClosed`. [Source][settlement].

### 4.3 Important boundaries and mismatches

1. **Not every tick / no profit guarantee.** In-flight quote/buy, pending settlement, backoff, cooldown, socket latency, market availability and rate limits can cause missed ticks. Past digits are not a validated forecast.
2. **Not a full native DBot engine.** Some visible XML or flags may not be executed. In particular, see `during_purchase` and initialization limitations above. The parser's informational text says restart-on-error can keep a bot running, but the normal `onTick` rejection handler in this snapshot generally stops on a trade failure; proposal backoff is handled separately. Do not rely on the text alone.
3. **Not a universal one-order lock.** This editor keeps one of its own orders/contracts pending, and explicitly coordinates with Auto Scan. Other manual/other strategy flows have separate state; inspect their guards before asserting that all app trades are mutually exclusive. Unknown-order state is shared through `markOrderUncertain`.
4. **No automatic ambiguity retry.** Do not remove unknown-order guards or resume automatically on an uncertain buy. Check Deriv positions and history.
5. **UI state is not authoritative account state.** Local logs and library may be lost when browser storage is cleared; settlement and account balances come from Deriv. Page reload, logout or disconnection cannot prove an order did not execute.
6. **Snapshot-specific regression.** The recent connection and settlement timing changes were explicitly reverted; the current code logs/renders before starting the DBot contract watcher and obtains the account WebSocket URL through the provider path shown in source. Do not claim the reverted fixes remain. Any future repair should be separately designed, simulated and tested; no live-trade verification was performed for this document.

## 5. Gallery and Entry Points

The built-in [Free bots list][gallery] uses templates in `DBots.template` and the embedded [sample XML][sample]:

| Display name | Kind | Behavior in this snapshot |
|---|---|---|
| Pythia | `sample` | Bundled Volatility 100 (1s), Over 3, one tick; counts three consecutive last digits ≤3 before buying. |
| Janus | `overunder` | Signal-driven Over/Under executor; Entry Points supplies the contract/barrier. |
| Hecate | `evenodd` | Signal-driven Even/Odd executor. |
| Orpheus | `matches` | Signal-driven Differs executor. |
| Narcissus | `matchbot` | Signal-driven Matches executor. |
| Icarus | `risefall` | Defaults to Rise/CALL on Volatility 100 (1s), five ticks, on available ticks. |
| Chronos | `direct` | Defaults to Over 5 on Volatility 100 (1s), one tick, with no entry analysis. |
| Tabula Rasa | `blank` | Definition only; no purchase logic, so Run refuses it until suitable XML is supplied. |

Gallery records are reused where possible to preserve edited settings. Some signal templates and the exact old Icarus lifecycle have specific upgrade logic; do not generalize that as migration support for arbitrary bots. Entry Points requires the selected gallery bot to match the signal type and configured market, an authenticated account, live/primed feed and no relevant pending/busy/unknown state. For a valid entry it writes the selected contract, barrier and one-tick duration to the actual bot XML, starts the first trade under a busy lock and repeats according to the signal-mode flow. No signal itself establishes a predictive edge. [Sources: templates and upgrades][templates], [Entry Points][signal], [start][start].

## 6. Storage and state inventory

| Data | Location | Scope/notes |
|---|---|---|
| Bot library and XML | `localStorage["tickforge.dbots.v1"]` | Up to 40 records; browser/origin-local; explicit export is needed for a portable XML copy. |
| Per-bot money settings | `localStorage["tickforge.dbots.money.v1"]` | Keyed by bot record ID; not all settings are part of exported XML. |
| Canvas layout | `localStorage["tickforge.dbots.canvas.v1"]` | One record containing bot ID, positions and zoom. |
| Active account/OAuth session | terminal state plus session storage | Account selection and authentication are shared with the terminal; do not persist secrets in this document or bot XML. |
| Current run, pending ID, P/L, journal, transaction array, uncertainty flags | Browser memory (`DBots`, terminal `state`) | Session-local; do not equate disappearance on reload with confirmed settlement. |
| Actual balance, positions, contracts, profit history | Deriv | External source of truth; app state and timestamps may be incomplete. |

[Sources: storage][parser], [money store][editmodel], [layout][canvas], [runtime][start], [account][account].

## 7. Tests, verification and change guidance for the next AI

- The repository has a jsdom test harness under [`tests/`][tests] and an npm command defined in [`tests/package.json`][testpackage]. Relevant suites include [`bot-gallery.test.js`][gallerytests], [`entry-signal.test.js`][signaltests], [`auto-scan.test.js`][autotests], [`account-switch.test.js`][accounttests] and [`market-ui.test.js`][markettests]. They stub/simulate browser and trading behavior; passing them is not live Deriv validation.
- For this handoff, code was inspected; **no live orders, OAuth logins or production changes were performed**. Automated tests were not rerun specifically to write this document. The preceding rollback was reported as passing 523 checks.
- Preserve the existing interface and integrations unless the user explicitly authorizes a change. If modifying execution, test demo and real confirmation, changed account during confirmation/quote, market closure, duplicate/in-flight orders, timeout/closed socket/missing contract ID, pending settlement on stop/reconnect, incomplete settlement, account-switch restrictions, proposal rate limiting, gallery signals, import/export and the supported/unsupported XML boundary. Mock order APIs; do not use a real-money trade as a test.
- Validate any suspected behavior against the **current checkout and actual Deriv API documentation**. Avoid rewriting the app or promising full Blockly compatibility without implementing and testing it. The existing tick data and bot logic are not a prediction or financial advice.

## 8. Links and exact source map

These GitHub links are pinned to the inspected commit so line numbers remain meaningful:

- [Full application and Bot Editor HTML][ui]; [DBots constants, XML parser and executable block lists][parser].
- [Canvas navigation and persisted layout][canvas]; [edit model and per-bot money settings][editmodel]; [XML mutation][editapply]; [library/import/export][library].
- [Runtime expressions/statements][interpreter]; [start and real-account confirmation][start]; [tick processing][tick]; [proposal/buy][order]; [watch/settlement][settlement].
- [Free bot templates and migration logic][templates]; [Free Bots list and tick subscription][gallery]; [Entry Points handoff][signal].
- [Socket and market store][socket]; [OAuth account and OTP handling][account]; [account-switch safety][accountswitch]; [logout and disconnect][disconnect]; [proposal backoff and unknown-order handling][proposal].
- [Bundled XML sample][sample]; [project README][readme]; [test suite][tests].
- Site: <https://the-last-weld.vercel.app/>. External vendor references already used by the project: <https://deriv.com/deriv-bot>, <https://developers.deriv.com/>, <https://api.deriv.com/>, <https://deriv.com/responsible-trading/>. Vendor availability, API rules and product behavior may change independently.

[commit]: https://github.com/Novaforge666/the-last/commit/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b
[ui]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L2955-L3280
[engine]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L9015-L11800
[parser]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L9025-L9380
[canvas]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L9765-L9924
[editmodel]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L9925-L10036
[editapply]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10037-L10292
[builder]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L11404-L11452
[library]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10293-L10415
[interpreter]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10419-L10606
[execution]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10643-L11040
[start]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10643-L10795
[tick]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10796-L10872
[order]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10873-L10929
[settlement]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L10930-L11040
[templates]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L9523-L9764
[gallery]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L11800-L11898
[signal]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L7621-L7704
[results]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L11300-L11620
[wiring]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L11608-L11800
[socket]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L3908-L4300
[account]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L4600-L4760
[accountswitch]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L4761-L4850
[disconnect]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L5005-L5100
[proposal]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L5025-L5080
[manual]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/index.html#L6610-L6770
[oauthapi]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/api/deriv-oauth-token.js
[restapi]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/api/deriv-rest.js
[sample]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/bots/over3_1tick_bot.xml
[readme]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/README.md
[tests]: https://github.com/Novaforge666/the-last/tree/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/tests
[testpackage]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/tests/package.json
[gallerytests]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/tests/bot-gallery.test.js
[signaltests]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/tests/entry-signal.test.js
[autotests]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/tests/auto-scan.test.js
[accounttests]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/tests/account-switch.test.js
[markettests]: https://github.com/Novaforge666/the-last/blob/093eda60ce9a0b0cf2d4cb5328fd926a33540f1b/tests/market-ui.test.js
