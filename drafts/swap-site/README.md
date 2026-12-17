# Proposed change to swap.thorchain.org

Draft, December 16, 2026. Written against `github.com/thorchain/swap.thorchain`, branch `develop`, commit `e2b69b3`. Not an official THORChain document. No pull request has been opened.

## The gap

The swap site already refuses a **receiving** address that is a smart contract or an EIP-7702 delegated account (`src/hooks/use-address-code.ts`, used in `src/components/swap/swap-recipient.tsx`). It does not look at the **sending** wallet.

THORChain records the sender of a deposit as whoever signed the transaction, and refunds to that address (`getTxInFromSmartContract` in `bifrost/pkg/chainclients/evm/evm_block_scanner.go`, thornode `develop`, read December 16, 2026). So:

| Sending wallet | Who signs | Where a refund goes |
| --- | --- | --- |
| Plain wallet | The wallet | The wallet |
| Smart contract account submitted by a relayer (ERC-4337) | The relayer | The relayer |
| Multi-signature wallet such as Safe | One of the owners | That owner, not the Safe |
| EIP-7702 delegated account | The account itself | The account, but a refund of the chain's own coin arrives with limited gas and can bounce |

The site's own comment in `swap-recipient.tsx` says the same about refunds: "THORChain and Maya refund to the sender whatever is sent here."

Whether a wallet a user can connect on the site today actually reaches this path has not been tested. The table is what the code says would happen.

## The change

`0001-check-the-sending-wallet-for-contract-code.patch`, 21 lines added across two files.

- Reuses the existing `useAddressCode` hook on the connected sending wallet.
- Applies only to THORChain and Maya routes. Providers paid through a deposit address refund to an address the user names, so they are left alone.
- A smart contract account as sender: the Next button stays off and a message explains why.
- An EIP-7702 delegated account as sender: blocked only when selling the chain's own coin (ETH, BNB, AVAX), because that is the only case where the refund would be a native coin. Selling a token from such an account is still allowed.
- Two new English strings in `src/i18n/messages/en.json`. The other languages come from the repository's translator (`npm run i18n:translate`), as its localization document asks.

## What it does not catch

An account contract that has not been deployed yet has no code on chain and looks like a plain wallet. Some smart accounts deploy on their first transaction.

## A decision for the maintainers

Blocking is the safe default and matches how the receiving address is handled. The cost is that people with smart accounts are turned away. The alternative is to let them through with a refund address written into the memo, which THORChain supports (`DESTINATION/REFUND`). That fixes where a refund goes. It does not fix the other risks in `../smart-account-test-plan.md`, so it should wait for those tests.

## Checks run

| Check | With the patch | Without the patch |
| --- | --- | --- |
| `npx tsc --noEmit` | Passes | Not run separately |
| `npm run test:i18n` | Passes | Not run separately |
| `npm run i18n:check` | 5 strings to translate | 3 strings to translate |
| `npm run test:agent-contracts` | 18 failures | 18 failures |
| `npm run test:colors` | 4 findings | 4 findings |
| `npx eslint` | Configuration error before any file is read | Same error |

The patch applies cleanly to `develop` at `e2b69b3`. It has not been run in a browser with a wallet connected.

## Three more patches, December 17

Written after two test swaps on the live site, against the same commit of `develop`. Each is its own patch and can be taken alone. `approval-link.md` explains the reasons.

| Patch | What it changes | Files |
| --- | --- | --- |
| `0002` Show the wallets that can sign on the chain being sold first | The connect dialog opens for the chain the swap sells. Wallets that support it now lead their group, and a group holding a wallet that is ready to use leads the list. For a RUNE sell, Ledger was below the first screen of the list. Opened with no chain, the order is unchanged. | `connect-wallet.tsx` |
| `0003` Say what to check when a Ledger cannot be read | "Failed to get addresses for LEDGER" becomes a message naming the three things to check: unlocked, the right app open, no other tab or app using it. A refusal on the device keeps its own message. | `ledger.tsx`, `en.json` |
| `0004` Offer the wallet dialog on arrival from a swap link | A link with a pair and an amount opens the site's own wallet dialog once, when the first quote is in, if the swap needs a wallet that is not connected. Never on a plain visit, in the widget, or when the swap can be paid without a wallet. | `swap-button.tsx`, `use-url-params.ts`, new `link-arrival-store.ts` |

| Check | Result with all four patches |
| --- | --- |
| `npx tsc --noEmit` | Passes |
| `npm run test:i18n` | Passes |
| `npm run i18n:check` | One more string to translate than before, as expected |
| Patch `0001` applied on top of `0002` to `0004` | Applies cleanly |
| In a browser | Not run. The site needs its API key to load a quote, and the arrival dialog waits for one. |

Dependencies were installed with `npm ci --ignore-scripts`, because one package's setup script downloads a file this workspace cannot reach.

## Not written

One approval for both steps of a token swap. It is held on purpose: see `approval-link.md`.
