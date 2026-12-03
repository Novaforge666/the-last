# Device and accessibility checklist

Use a **demo account** for trade and bot checks. Do not place a real-money order just to test the interface.

- **Phone (320–430 px):** Swipe the horizontal navigation, open each workspace, and check that the page does not scroll sideways. In Manual Trade, try **Jump to trade ticket**, change a digit and stake, and open/close Positions. Check that the fixed Results and Run controls don't cover their content in Bot Editor.
- **Tablet (around 768 px):** Rotate the device, scroll the navigation and each workspace, and check the chart, ticket and editor controls remain reachable.
- **Desktop (1024–1440 px):** Check navigation, chart/ticket layout, scrollable analysis tables, and that Bot Editor Results opens over the right side and closes without stopping a running demo bot.
- **Keyboard and screen reader:** Use the skip link, arrow keys on the main navigation, Tab/Shift+Tab and Escape in the account/contract/confirmation dialogs. Check visible focus and the announced labels, selection and validation messages.
- **Themes and motion:** Switch between dark and light on the welcome screen and terminal; reload to check the preference. Check focus, warning and disabled states in both. Enable reduced motion in the OS and repeat navigation.
- **Forms and feedback:** Enter a manual stake below 0.35 and observe the existing minimum adjustment; enter an invalid Auto Bot stake or zero Auto Scan limit and check its inline message. Restore valid values. Check connecting/loading and error messages when offline.
- **Demo-only regression:** In a demo session, verify the account badge and balance, quotes, positions/history and the bot library/import/editor. Test account switch cancellation; if another demo account is available, switch and confirm its balance and history are separate. Test bot behavior only with a demo account and review all settings first.

Automated suite: `npm ci --prefix tests` followed by `npm test --prefix tests`. These mocked tests do not prove live Deriv connectivity or real-money execution.
