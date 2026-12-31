# Drafts

Working drafts. Nothing here has been submitted anywhere, and nothing here is an official THORChain or Coinbase document.

| Draft | What it is | Status |
| --- | --- | --- |
| `skill/thorchain-swap-handoff/SKILL.md` | An agent skill that takes a user from "I want to swap" to the approve screen in their own wallet. Version 0.2.0 adds what two real swaps on December 17 showed: swaps that start from RUNE, paused chains, and six checks an agent runs itself before the user sees anything. It works with the server as it is today. Version 0.2.1 adds what to do when the agent has no live THORChain tools. Version 0.2.2 adds two small fixes from a test in ChatGPT on December 18, which the skill passed. Version 0.2.3 drops the old note that the server refuses swaps from RUNE and explains the swap site's address box. Version 0.2.4 closes the gaps found by a security review on December 31. | Written. Not reviewed by the THORChain team. Not published anywhere. |
| `coinbase-plugin/thorchain.md` | A plugin spec for the Coinbase Wallet MCP skill, so an assistant connected to a Coinbase Wallet can build a THORChain swap and get one approval for it. | Written to Coinbase's plugin spec. Blocked: see below. |
| `smart-account-test-plan.md` | Six small tests on Base that decide whether a smart account (Coinbase Wallet, MetaMask Smart Account) can swap on THORChain safely, with what THORChain's code already shows. | Written. No test has been run. |
| `server-changes.md` | Four proposed changes to the THORChain MCP server: a refund address on `prepare_swap`, a format check on the destination, a check of the memo it gets back, and a fixed router list. | Written against version 1.3.2. Code snippets not compiled. Not sent to the MCP team. |
| `server-changes-2.md` | The three larger server pieces: payment requests paid by a plain transfer, a fallback when a chain is paused, and a review card inside the chat. Each ends with the decision the team has to make. | Written December 17. Not sent to the MCP team. |
| `review-card/` | A working review card for `prepare_swap`, to the MCP Apps standard, with tests. It shows the swap and every warning, and its one button opens the swap site link. It cannot reach the network or a wallet. | Passes its tests in a stand-in browser. Not tried inside a real assistant. |
| `swap-site/approval-link.md` | The three changes that turn the swap link into an approval link, with a safety verdict on each. Two are safe and are tried in `../v2/`. The third, one approval for both steps, should wait. | Written December 17. |
| `swap-site/` | Four patches for swap.thorchain.org: check the sending wallet for smart-contract code, show the wallets that can sign first, a clearer Ledger error, and the wallet dialog on arrival from a swap link. | All type-checked against `develop`. None run in a browser. No pull request opened. |

## What blocks the Coinbase plugin

Coinbase Wallet accounts are smart contract accounts. THORChain's MCP server warns against signing a swap from one: a refund goes to the address that signs, and native coin payouts carry limited gas. Nobody has tested what THORChain records as the sender when the deposit comes from such an account, or whether a refund or a native payout arrives. Until that test is done with small amounts, the plugin stays a draft.

## Where each would go

- The skill: a pull request to `github.com/thorchain/swap.thorchain`, added to `src/lib/agent/skills.ts`, which serves skills at `/.well-known/agent-skills/<name>/SKILL.md`.
- The plugin: a pull request adding one file to Coinbase's skills repository. Coinbase's docs name the folder two ways (`skills/wallet-mcp/plugins/` in `github.com/coinbase/agents`, and `skills/base-mcp/plugins/` in the plugin spec), so the path needs checking against the repository on the day.

Both are public and under a person's name, so both wait for a yes from Randy.

## Checked against

- The live output of `prepare_swap` on December 16, 2026 (field names, transaction order, warnings).
- Coinbase's Wallet MCP plugin specification and custom plugin guide at docs.cdp.coinbase.com (stored copy dated October 27, 2026 for the spec).
- The skills in `src/lib/agent/skills.ts` of `github.com/thorchain/swap.thorchain`.
