# Turning the swap link into an approval link

Draft, December 17, 2026. Written against `github.com/thorchain/swap.thorchain`, branch `develop`, commit `e2b69b3`. Not an official THORChain document. No pull request has been opened.

Today an agent can hand a user a link to the swap site with the pair and amount filled in. The user then connects, moves through the form, and approves. The game plan asks for three changes so the link goes almost straight to the wallet's approve screen. This note covers each one: what it is, whether it is safe, and what was built to try it.

| # | Change | Verdict | Tried in the prototype |
| --- | --- | --- | --- |
| 1 | Ask for the wallet on arrival | Safe to build | Yes, `v2/`, and as patch `0004` for the site |
| 2 | A link that opens the page inside a wallet app on a phone | Safe to build | Yes, MetaMask only, `v2/`. Not yet a patch for the site |
| 3 | One approval for both steps of a token swap | **Do not build yet.** It collides with a safety check the site already has. | No, on purpose |

## 1. Ask for the wallet on arrival

When the page opens from a link that names a pair and an amount, it asks the wallet to connect as soon as the price has loaded. A wallet that connected before answers without a prompt. If the user declines, the Connect button is still there.

Safety: connecting shares an address and nothing else. Nothing can be sent without a separate approval in the wallet. The one thing to hold to is that this happens only on arrival from a swap link, never on an ordinary visit, so the site does not teach people to accept prompts they did not ask for.

The site already fills the receiving address from a connected wallet when that wallet covers the payout chain, so that part of the game plan is mostly there.

## 2. Wallet-app links

On a phone, a link opened from a chat lands in the phone's normal browser, where no wallet is present. The page then offers a button that reopens the same page inside the wallet app's own browser.

MetaMask documents the format: `https://link.metamask.io/dapp/` followed by the page address without `https://`. The prototype builds it from scratch with the pair and the amount only, so nothing else on the incoming link can ride along (`v2/links.js`, checked by `v2/test.js`).

Not yet done: the same for other wallet apps. Each has its own documented format, and each should be added from the maker's own page, one at a time. Nothing here has been tried on a real phone.

The site's existing WalletConnect option already covers the other common case, a computer browser with the wallet on a phone.

## 3. One approval for both steps: why it should wait

A token swap needs two approvals today: permission for the router to take the token, then the swap. Wallets that support batching (the `wallet_sendCalls` standard) can show both as one.

MetaMask only batches from a smart account. Its documentation says that when a plain account asks for a batch, MetaMask offers to upgrade the account, and if the user accepts, the account is upgraded under EIP-7702 and the batch runs.

That upgrade is the problem.

- The site already refuses to pay out to an upgraded account. `src/hooks/use-address-code.ts` explains why in its own words: THORChain pays a chain's own coin with limited gas, so an upgraded account "reverts and the payout bounces back to the vault".
- With batching, the upgrade happens inside the same transaction as the deposit. The site checks the receiving address before the user approves, when the account is still plain, so the check passes. By the time THORChain pays out, the account is an upgraded one.
- The user's most likely receiving address is the wallet they just connected. A user swapping USDC for ETH to their own wallet would hit exactly this.
- The account stays upgraded afterwards unless the user switches it back. Later swaps to it would be refused by the site's own check, and the user would not know why.

So the convenience feature would walk users around a protection the site added on purpose. Whether MetaMask's smart account can in fact receive a payout within the gas THORChain sends is not known. That is test 6 in `../smart-account-test-plan.md`. Until it passes, batching should stay off.

If it does pass, the rule for turning it on is narrow: batch only when the wallet reports the account is already a smart account, never when the wallet says an upgrade would be offered. The site should not be the reason someone's account gets upgraded.

What can be done now without batching: when the router already has permission for the amount, the swap is one approval. The prototype checks this and tells the user up front whether to expect one approval or two.

## Found in the December 17 tests

Two swaps were completed on the live swap site from links an agent handed over: a Ledger selling RUNE, and MetaMask selling USDC on Base. Four things came out of them.

- **MetaMask flags an approval page on an unknown address.** Pressing Connect wallet on the prototype in this repository brought up MetaMask's warning: "This site shows signs of phishing or wallet-draining activity." It came at the connect step, before any transaction. The same swap on swap.thorchain.org showed a normal prompt, with the spender named THORChain_Router and marked as verified. An approval page has to live on THORChain's own site. A page anywhere else will be flagged for every MetaMask user.
- **The wallet list does not start with wallets that can sign.** For a swap selling RUNE, the user was first sent toward MetaMask, which cannot sign it. Ledger was below the first screen of the list. The link carries the pair, so the page knows which wallets fit and can show those first.
- **A busy Ledger gives no hint.** With another browser tab holding the device, the site said only "Failed to get addresses for LEDGER". Saying that another tab or app may be using the device would have saved the stall.
- **Swaps from links are tagged `sto`.** They do not count toward the `mcp` tag, so the `mcp` number undercounts what agents drive.

## What was built

`v2/` in this repository is the approval page prototype with changes 1 and 2 added. Version 1 at the top level is untouched, so the first test with a real wallet runs on the same code that was checked on December 16.

| Check | Result |
| --- | --- |
| `node v2/test.js` | Passes. The wallet-app link carries the pair and amount only, and odd values are refused. |
| `node v2/flow-test.js` | Passes. With a stand-in wallet that cannot send: the page connects on arrival and reaches the summary with no click, a declined connection leaves the Connect button, a short balance keeps Approve off, a phone with no wallet gets the MetaMask link, and nothing is ever sent without a press on Approve. |
| A real wallet | Not tried. Same as version 1: the wallet prompt is the untested step. |

## For the maintainers, when this goes to them

Changes 1 and 2 are small and have no effect on funds. Change 3 is the one to talk about, and the answer today is no.

Patch `0004` does change 1 the careful way: it opens the site's own wallet dialog, where the prototype asks the wallet directly. The user still picks the wallet. Patches `0002` and `0003` fix the two stalls from the December 17 tests. All are in this folder, with the checks that were run in `README.md`.
