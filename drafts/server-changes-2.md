# Three larger pieces for the THORChain MCP server

Draft, December 17, 2026. Not an official THORChain document. Nothing here has been sent to the MCP team.

`server-changes.md` covers four small safety changes. This file covers the three larger pieces it left open, and one gap found in testing. Each one needs a decision from the team before any code is written, so each section ends with the decision.

| # | Piece | State |
| --- | --- | --- |
| 1 | Payment requests: a swap paid by a plain transfer, with no wallet connection | Design written. Both back ends it could use already exist and are run by THORChain. |
| 2 | Routing through the THORChain API first, with the direct node path as backup | Design written. A one-line first step is possible today. |
| 4 | Swaps that start from RUNE | Found in a test on December 17. Three small fixes. |
| 3 | A review card inside the chat | Built and tested in `review-card/`. Needs wiring into the server. |

## 1. Payment requests

The server registers the swap and hands back an address and an exact amount. The user sends that amount from any wallet, including a hardware wallet. The wallet's normal send screen is the approve screen. No wallet connection, no memo.

### What already exists

THORChain already runs this two ways.

**The public memoless service**, `https://api.thorchain.org/memoless/api/v1`, no key. Its client is in the swap SDK (`@tcswap/helpers` 4.5.30, `src/api/memoless`):

| Call | Sends | Returns |
| --- | --- | --- |
| `GET /assets` | nothing | The coins it takes, each with a status |
| `POST /register` | `asset`, `memo`, `requested_in_asset_amount` | `reference`, `suggested_in_asset_amount`, `minimum_amount_to_send`, `registration_hash` |
| `POST /preflight` | `asset`, `reference`, `amount` | `inbound_address`, a QR code, `seconds_remaining`, `current_uses`, `max_uses` |

`GET /assets` answered on December 17 with 16 coins, all marked Available. `POST /register` was not called for this draft, because each call writes a real registration to THORChain that the service pays for.

**The v3 swap API**, `https://api.thorchain.org/v3`, key required. Its `THORCHAIN_MEMOLESS` provider does the same thing through the API's three calls: `rate` compares routes, `preview` picks one, `commit` registers the swap and returns the deposit address, the exact amount, and a tracking id. A QR code comes back when the preview asks for one. The swap site moved to this on November 19 and its notes say it no longer calls the public service (`docs/aggregator.md` in `swap.thorchain`).

### Limits, from THORChain's own pages

| Limit | Value | Source |
| --- | --- | --- |
| What can be sold | A chain's own coin only. No tokens such as USDC. | v3 docs, swap site code |
| Smallest amount | 0.002 of the coin (0.2 for TRX and XRP) | v3 docs |
| The amount sent | Must match exactly. Its last five digits identify the swap, so it is set up to 0.001 below the amount asked for (0.1 for TRX and XRP). | v3 docs |
| How long the address is good | 3,600 THORChain blocks, about 6 hours. The network setting `MEMOLESSTXNTTL` was unset on December 17, so the default applies. | dev.thorchain.org, Mimir |
| Uses | One per registration | dev.thorchain.org |
| Off switch | `HALTMEMOLESS` in Mimir. It was 0 (open) on December 17. | dev.thorchain.org, Mimir |
| A late deposit | A deposit that confirms after the registration expires may not be recoverable without manual help | dev.thorchain.org |

The smallest Bitcoin payment request is 0.002 BTC. THORChain quoted that at about 90 USDC on December 17.

### Three things that do not line up

1. **Which coins.** The public service lists RUNE, TCY, RUJI, SOL and ATOM. The v3 docs say no RUNE and no SOL. The swap site's code also leaves out Cosmos coins. The server should use one list, and the API team knows which is right.
2. **Status during a pause.** The public service marked ETH as Available on December 17 while Ethereum trading was paused on THORChain. Its status is not a pause check. The server has to do its own.
3. **Where agents are pointed.** The swap site's developer page and its published memoless skill still send agents to the public service, which the site itself stopped using. If the public service is being retired, those two pages need changing first.

### The design

A new tool, `prepare_payment_request`, beside `prepare_swap`.

Inputs: `from_asset`, `to_asset`, `amount`, `destination`, `refund_address`.

Output: the deposit address, the exact amount as text, the chain, a QR code, the expiry time, the guaranteed minimum, a tracking id, and warnings.

It refuses, before anything is registered, when:

- `HALTMEMOLESS` is above 0, or the source or destination chain is halted or paused.
- The source asset is a token or is not on the list.
- The amount is under the minimum.
- The destination fails the format check for its chain (change 2 in `server-changes.md`).
- No refund address is given.

After registering, and before the address is shown to anyone, it reads the registration back from a THORChain node (`/thorchain/memo/check/{asset}/{amount}`) and refuses unless the memo found there pays the destination that was asked for. This is the same idea as the memo check in `server-changes.md`.

Warnings it always returns:

- Send exactly this amount. A different amount is not matched to the swap.
- Do not send from an exchange account. A refund goes back to the sending address, which would be the exchange's wallet and not the user's account.
- Send within the hour and with a normal network fee. The address stops working after about 6 hours and a late deposit may not be recoverable.
- The address works once. Ask for a new one for another swap.

### Why the refund address is required

A plain transfer has no memo of its own, so the only place a refund address can live is the registered memo. THORChain memos take one after the destination (`DESTINATION/REFUND`). Whether the memoless services accept a memo written that way has not been tested. It needs one test registration by whoever owns the service. If they do not accept it, payment requests should stay limited to wallets the user controls, with the exchange warning shown first.

### Spam

Each registration is a write to THORChain that the service pays for. A free tool that registers on request can be flooded. Three things keep that cost low:

- Pricing and preview stay read-only. Only the last step registers, after the user has confirmed the destination.
- That last step has its own, tighter rate limit, separate from the read tools.
- Every refusal above happens before registering. The 0.002 minimum already rules out dust.

### Decision for the team

Which back end the server calls. The v3 API is the better fit: the swap site already uses it, it returns a tracking id, and the server needs no wallet of its own. It needs a key held on the server. The public service needs no key but looks like it is being left behind.

## 2. Routing through the THORChain API first

### Today

The server asks a THORChain node directly for every quote and every prepared swap. The swap site does not: the THORChain API (`https://api.thorchain.org/v3`) is its only back end. The API compares routes, puts THORChain first, and offers another provider's route when THORChain cannot do the swap.

The difference showed on December 17. Ethereum trading was paused on THORChain. `prepare_swap` for a swap from Ethereum answered:

> Trading on ETH is paused on THORChain right now, so this swap can't go ahead. This is usually temporary: wait and try again later, and don't send funds until a new quote succeeds.

That is correct and safe. It also ends the conversation, while the swap site could still complete the same swap.

### The design

The server asks the THORChain API first, with a key held on the server, and keeps the direct node path as a backup.

1. `quote_swap` and `prepare_swap` call the API's `rate` and `preview`. No provider list is sent, the same as the swap site, so the key's own order applies: THORChain first.
2. **When the route is THORChain's**, nothing about safety changes. The checks in `server-changes.md` all still run: the fixed router list, the memo paying the destination that was asked for, the refund address. The server also compares the deposit address with a THORChain node before returning it, so the API is never the only source for where funds go.
3. **When the route is another provider's**, the rules in the next section apply.
4. **When the API does not answer** (a timeout, a server error, a rate limit), the server falls back to the direct node path it uses today, for THORChain routes only.

With both paths in place, neither an API outage nor a paused chain stops an agent by itself.

### Rules for another provider's route

- **Never silent.** The first answer only says THORChain cannot do this swap right now and names the provider that can. The agent must call again with `allow_fallback: true` after the user says yes.
- **Named provider.** The result carries the provider's name. On December 16 the swap site's Ethereum fallback used a contract MetaMask labelled only as SwapProxy. An agent cannot ask a user to trust an unnamed contract.
- **Its own terms.** THORChain's guaranteed minimum and refund rules do not apply to another provider's route. The result uses that route's own minimum and says whose it is.
- **Signed transactions only, to start.** Routes where the user signs one transaction in their own wallet. Routes paid to a provider's deposit address are a separate decision.
- **Exact permission.** If the route needs a token permission, it is for the exact amount, and the result names who receives it.

The server can check THORChain's own router against a fixed list. It cannot check another provider's transaction the same way. That is the cost of offering those routes, and the reason the provider must be named and the user asked first.

### Spam

One key on the server means every agent shares it. The server needs its own limit per caller in front of the API, and should reuse a recent `rate` answer for identical requests, so a flood of requests hits the server's limit and not the key's.

### Questions for the API team

1. A key for the server, the rate limit it gets, and what the API returns when the limit is hit.
2. How a swap gets the `mcp` tag when it goes through the API. A swap made on the swap site on December 17 carried the site's own tag, `sto`.
3. Whether a THORChain route from `preview` can be signed without calling `commit`, and what `commit` costs the API. If each commit creates a record, it is the step to rate limit hardest.
4. Whether the API writes the refund address into the memo. It accepts one, but the memo of the December 17 swap from the swap site named none.
5. Which number is the guaranteed minimum: the server's own, or the API's `minBuyAmount`. The two should not both be shown.

### A small step that needs none of this

Add the swap site link to the "paused" message, with one sentence: the swap site may be able to route this through another provider, and it shows its own quote and its own terms. No new trust is added.

### Decision for the team

API first for everything, the way the swap site works, or the node first with the API only when a chain is paused. API first is one path to maintain and matches what partners are being offered. Node first changes less.

## 3. The review card

`review-card/card.html` is a working card for `prepare_swap`, written to the MCP Apps standard (version 2026-01-26). `review-card/test.js` runs it against the output the live server returned on December 17.

The swap site used to ship a card like this for quotes (`src/lib/agent/mcp-ui.ts`, removed on November 4 when the site's own server was replaced by the main one). This card reuses that file's handshake.

What it shows: what is sent, what is expected back, the guaranteed minimum, the receiving address, where a refund goes, fees, a countdown to expiry, and every warning the server returned, word for word.

What it does: one button, which asks the assistant to open the swap site link. It refuses any link that is not on `https://swap.thorchain.org/` or that carries anything besides an amount.

What it cannot do, by design: reach the network, reach a wallet, or sign. The standard gives a card no network access unless the server declares it, and this one declares none.

It stops and turns the button off when the swap pays a different address from the one the agent asked for, when the swap has expired or has no expiry, or when the result is empty.

### An open question this answers

The game plan asked whether a card inside a chat can talk to a wallet directly. The standard's only way out of the card is asking the assistant to open a link. Wallet access is not part of it. So the card is a review step, and the approve step stays on a page that can reach the wallet.

### One honest limit

The link opens the swap site, which prices the swap again. The numbers on the card are the server's. The numbers the user approves are the site's. The card says so. This goes away when the link opens a page that shows the same prepared swap, which is the approval link work in `swap-site/approval-link.md`.

### Wiring it in

- Register the page as a resource: `ui://thorchain/swap-review`, type `text/html;profile=mcp-app`, with every access list empty.
- Point `prepare_swap` at it with `_meta.ui.resourceUri`.
- Return the result as `structuredContent` as well as text.

### Decision for the team

Which assistants to test it in first. Claude and ChatGPT both support the standard.

## 4. Swaps that start from RUNE

Found on December 17, when a test user asked an agent to swap RUNE for USDC on Base.

- **`prepare_swap` cannot prepare them.** It answered "cannot prepare swap: THORChain returned no inbound address for THOR.RUNE (the source chain may be halted)". Nothing was halted. RUNE is not sent to an inbound address; it is sent as a deposit message on THORChain itself. The tool should return the memo and say how it is sent, and the error should not blame a halt.
- **No link came back.** The agent built the swap site link by hand from the site's format. Every refusal should carry the link whenever the swap site can do the swap.
- **The only memo available has no minimum.** `quote_swap` returned `=:BASE.USDC:<destination>::mcp:0`, with the minimum field empty. For other chains an agent is told to use `prepare_swap`, which sets one. For RUNE there is no `prepare_swap`, so an agent that passed this memo to a wallet would leave the user with no price protection. A memo the server hands out should always carry a minimum, or the tool should say plainly that it is for pricing only.
- **The swap completed on the swap site** with a Ledger: 11.8 RUNE became 5.006984 USDC on Base.

## Checked against

- `prepare_swap` and Mimir on the live server, December 17, 2026.
- `GET /assets` on the public memoless service, December 17, 2026.
- THORChain API v3 docs at `aggregator-d81f93.gitlab.io`: the index, execution guide, providers page and swap lifecycle guide. The index lists 31 pages; four were read for this draft.
- `swap.thorchain`, branch `develop`, commit `e2b69b3`.
- dev.thorchain.org memoless swaps page (stored copy dated December 16, 2026).
- The MCP Apps specification, version 2026-01-26 (stored copy dated October 24, 2026).
