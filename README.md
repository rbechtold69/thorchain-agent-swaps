# THORChain agent swaps: approval page prototype

A prototype for testing. This is not an official THORChain product.

**The hosted page is offline.** It was taken down on December 18, 2026, after MetaMask showed a phishing warning for it. MetaMask did that because it was a new page on an address MetaMask does not know, which is correct behaviour and should never be clicked through. The address now shows a short notice that points to swap.thorchain.org. The page's code is kept here as `page.html.txt` and `v2/page.html.txt`, which a browser shows as text and does not run. To run it on your own computer, copy one to `page.html` and open it from a local web server. It is checked with a stand-in wallet that can read but never send (`v2/flow-test.js`). Real test swaps were run on swap.thorchain.org.

## What it shows

A person asks their AI agent for a swap. The agent hands back one link. The link opens this page, the page connects to the person's wallet, and the wallet shows its approve screen with the swap already built. The person reads it and approves. No agent, server or page ever holds a key.

## Safety rules it follows

- The link carries the pair and the amount only. It never carries a receiving address.
- The receiving address comes from the connected wallet, or from what the person types on the page.
- The page refuses to continue unless the swap THORChain returns pays that address.
- Every swap names the connected wallet as the refund address, and the page stops if THORChain's reply does not. A swap with no minimum amount is refused.
- The router contract must be the one written in `tx.js`. The deposit address and router must also match independent THORChain nodes run by other companies (Keplr, ShapeShift, THORWallet). At least two must answer, every one that answers must agree, and the chain must be open. Otherwise the page stops.
- The token permission is for the exact amount, never unlimited.
- Limited to USDC or USDT, 25 per swap, from Ethereum, Base, Avalanche or BNB Chain.

## Link format

    page.html?from=BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913&to=BASE.ETH&amount=5

## Files

- `page.html.txt`: the page, kept as text
- `app.js`: the flow (price, connect, prepare, check, approve)
- `tx.js`: builds the two wallet transactions
- `test.js`: checks `tx.js` against transactions built by THORChain's own MCP server (`node test.js`)

## Version 2

`v2/` is the same page with two additions: it asks for the wallet as soon as the price has loaded, and on a phone with no wallet in the browser it offers a link that reopens the page inside the MetaMask app. Every safety rule above is unchanged, and it shares `tx.js` with version 1.

    v2/page.html?from=BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913&to=BASE.ETH&amount=5

- `v2/links.js`: builds the wallet-app link from the pair and amount only (`node v2/test.js`)
- `v2/flow-test.js`: runs the whole page with a stand-in wallet that cannot send (`npm install jsdom`, then `node v2/flow-test.js`)

Version 1 stays as it is until it has been tried with a real wallet.

## Drafts

The `drafts` folder holds a draft agent skill, a draft Coinbase Wallet plugin, proposed server and swap site changes, and a review card for use inside a chat. None has been submitted anywhere. See `drafts/README.md`.
