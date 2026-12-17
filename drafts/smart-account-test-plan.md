# Smart-account test plan

Draft, December 16, 2026. Not an official THORChain document.

A smart account is a wallet that is itself a contract: Coinbase Wallet (Base Account), MetaMask Smart Accounts, Safe. This plan answers one question: can a user with a smart account swap on THORChain without losing funds? Until it is answered, the Coinbase Wallet plugin in this folder stays a draft.

## What THORChain's code already tells us

Read from `gitlab.com/thorchain/thornode`, branch `develop`, on December 16, 2026. These are facts from the code, not test results.

| Finding | Where | What it means |
| --- | --- | --- |
| The sender of a deposit is the account that signed the transaction, not the account that called the router. | `bifrost/pkg/chainclients/evm/evm_block_scanner.go`, `getTxInFromSmartContract` | When a relayer submits the transaction for a smart account, THORChain records the relayer as the sender. A refund with no refund address in the memo goes to the sender, so it would go to the relayer. |
| A deposit that arrives through another contract is read only while the network setting `EVMDISABLECONTRACTWHITELIST` is 1. It was 1 on December 16. | same file, the `disableWhitelist` branch | If node operators set it back to 0, a deposit that reaches the router through a smart account is ignored unless that contract is on THORChain's list. The tokens would sit in the router uncredited. |
| A transaction that goes through another contract is ignored if it has more logs than `max_contract_tx_logs`. The default config sets 200 on the EVM chains. | `bifrost/pkg/chainclients/shared/evm/smartcontract_log_parser.go`, `GetTxInItem`; `config/default.yaml` | A relayer can pack many users' actions into one transaction. A very large bundle could pass the limit, and the deposit inside it would be ignored. |
| If one transaction holds two router deposits with different memos or vaults, the whole transaction is ignored. | `smartcontract_log_parser.go`, `GetTxInItem` | If a relayer packs two users' THORChain swaps into the same transaction, neither is credited. |
| Native coin payouts carry limited gas: 2,300 on Ethereum and BNB Chain, 30,000 on Avalanche and Base. | `prepare_swap` warning text | A contract that needs more gas than that to receive coins does not get the payout. |

A THORChain memo can name a refund address after the destination, written `DESTINATION/REFUND`. That is the fix for the first row.

## What is still unknown

1. Whether Coinbase Wallet and MetaMask submit a smart account's calls through a relayer or from the user's own key. This decides who THORChain records as the sender.
2. Whether a refund to a smart account arrives when the memo names it.
3. Whether a native coin payout to a smart account arrives within the gas limit on Base.
4. How often relayers bundle more than one user's action into a transaction on Base. This decides how real the last two code findings are.

## The tests

All on Base, where fees are lowest and the payout gas limit is highest. Each uses about $6. The user approves every transaction in their own wallet. Nobody shares a key or seed phrase.

Needed: a Coinbase Wallet test account with about $25 of USDC and $3 of ETH on Base, and a plain wallet address to receive payouts.

| # | Test | How | Pass | Fail means |
| --- | --- | --- | --- | --- |
| 1 | Who is recorded as the sender | Swap 6 USDC on Base to ETH on Base, paid to the plain wallet. Then look up the deposit in `get_swap_status` and on BaseScan. | The swap completes, and we learn whether the recorded sender is the smart account or a relayer. | If the deposit is not picked up at all, stop. Smart accounts cannot be supported. The 6 USDC is likely lost. |
| 2 | Refund with a refund address | Same swap, memo names the smart account as refund address, minimum received set impossibly high so THORChain must refund. | The USDC, less fees, returns to the smart account. | Refunds to smart accounts do not work. The plugin can only pay refunds to a plain wallet the user names. |
| 3 | Native payout to the smart account | Swap 6 USDC to ETH on Base, paid to the smart account itself. | The ETH arrives. | Payouts of native coins must go to a plain wallet. Token payouts may still be fine: test 4. |
| 4 | Token payout to the smart account | Swap 0.003 ETH on Base to USDC on Base, paid to the smart account. | The USDC arrives. | Smart accounts cannot receive from THORChain at all. |
| 5 | Repeat 1 to 4 with a MetaMask Smart Account | Same steps from a MetaMask account with smart account features switched on. | Same as above. | Same as above, for MetaMask. |
| 6 | A plain MetaMask account that gets upgraded by a batched approval | Added December 17. From a plain MetaMask account, send the permission and the swap as one batch (6 USDC on Base to ETH on Base, paid to that same account). MetaMask offers to upgrade the account to a smart account; accept. | The swap completes and the ETH arrives at the account. | One approval for both steps cannot be offered: the upgrade happens in the same transaction as the deposit, after the receiving address was checked, and the payout bounces. See `swap-site/approval-link.md`. Run this one last, because the test account stays upgraded afterwards. |

Run them in order and stop at the first failure of test 1. Test 6 needs a page that sends a batch, which nothing in this repository does yet. Test 2 needs a hand-built memo, because `prepare_swap` does not accept a refund address or an impossible minimum yet. The encoder in this repository (`tx.js`) can build it.

Do not run a test that forces a refund without a refund address. The code already says where that refund goes, and it would only lose the money.

## What each outcome leads to

- **Sender is a relayer (expected for Coinbase Wallet):** every swap from a smart account must carry a refund address. The server change "refund address on every swap" becomes a requirement before the plugin ships, and the plugin must refuse to build a swap without one.
- **Tests 2, 3 and 4 pass:** the plugin can ship for Base, with a refund address on every swap. Ethereum and BNB Chain stay closed for native payouts to smart accounts until tested, because their gas limit is far lower.
- **Test 3 fails, 4 passes:** the plugin ships with a rule that native coin payouts go to a plain wallet.
- **Any result:** the bundling risks in the code findings are not covered by these tests. They need an answer from THORChain's developers: is a deposit inside a relayer bundle safe, and should the router record the caller instead of the signer? One question, when convenient, not urgent.

## What this plan does not cover

Safe and other multi-signature wallets, exchange withdrawal addresses, Ethereum mainnet and BNB Chain, and swaps larger than test size.
