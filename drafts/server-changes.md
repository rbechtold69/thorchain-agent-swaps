# Proposed changes to the THORChain MCP server

Draft, December 16, 2026. Written against `gitlab.com/thorchain/thorchain-mcp`, branch `main`, commit `56367ece` (version 1.3.2). Not an official THORChain document. Nothing here has been sent to the MCP team.

The Go snippets have not been compiled or run. They were written by reading the source through a browser, without a copy of the repository to build against. Treat them as a precise description of the change, not as a patch to apply blind.

Four changes, in order of how much they protect users.

| # | Change | Why | Size |
| --- | --- | --- | --- |
| 1 | `prepare_swap` accepts a refund address | A refund otherwise goes to whoever signed the transaction. For a smart account that is a relayer. | Small. The field already exists in the request type and is never sent. |
| 2 | `prepare_swap` checks the destination's format itself | Today it only checks that the destination is not empty, and THORNode accepts a THORName in its place. | Small |
| 3 | `prepare_swap` checks the memo it gets back | The server trusts that the memo pays the address it asked for. | Small |
| 4 | `prepare_swap` checks the router against a fixed list | The router address comes from one THORNode and is the contract the user gives spending permission to. | Small |

## 1. Refund address

### What exists today

`QuoteSwapRequest` in `internal/sources/thornode/models.go` already has the field:

```go
RefundAddress     string `json:"refund_address,omitempty"`
```

`Client.QuoteSwap` in `internal/sources/thornode/client.go` never puts it in the request, and `PrepareSwapInput` in `internal/tools/prepare.go` has no input for it.

THORNode's `/thorchain/quote/swap` accepts `refund_address` and writes it into the memo after the destination. Checked on mainnet through the Liquify gateway on December 16, 2026:

| Request | Memo returned |
| --- | --- |
| no `refund_address` | `=:f:0x77c1…BEB3:338625` |
| `refund_address=0x0000…dEaD` | `=:f:0x77c1…BEB3/0x0000…dEaD:338625` |
| `refund_address=notanaddress` | HTTP 400, "bad refund address: unable to parse address: THORName doesn't exist" |

The last row shows THORNode tries to read the value as a THORName. The server must not pass a name through.

### Why it matters

THORChain's Bifrost records the sender of an EVM deposit as the account that signed the transaction (`etypes.Sender(e.eipSigner, tx)` in `bifrost/pkg/chainclients/evm/evm_block_scanner.go`, `getTxInFromSmartContract`). A refund with no refund address goes to that sender. When a relayer submits the transaction for a smart account, the sender is the relayer.

### The change

`internal/sources/thornode/client.go`, in `QuoteSwap`, after the destination:

```go
if req.RefundAddress != "" {
	params["refund_address"] = req.RefundAddress
}
```

`refund_address` then becomes part of the cache key automatically, because the key is built from `params`.

`internal/tools/prepare.go`, new input:

```go
RefundAddress string `json:"refund_address,omitempty" jsonschema:"Optional address on the source chain that receives a refund if THORChain cannot complete the swap. Without it a refund goes to the address that signs the deposit. Set it to the user's own wallet address whenever a relayer or a smart contract account submits the transaction. Must be an address, never a THORName."`
```

Validation, added to the `validation.Validate` list:

```go
func() error { return validation.OptionalAddress("refund_address", input.RefundAddress) },
```

and pass it on:

```go
RefundAddress: input.RefundAddress,
```

`internal/resolver/prepare.go`, in `PrepareSwap`, before the quote. A refund is paid on the source chain, so for an EVM source the address must be an EVM address:

```go
if req.RefundAddress != "" {
	if chain, ok := assetChainOf(req.FromAsset); ok && thorchainEVMChains[chain] {
		if _, ok := parseEVMAddress(req.RefundAddress); !ok {
			return nil, &validation.FieldError{
				Field:   "refund_address",
				Message: "refund_address must be a 0x address on the source chain",
				Err:     validation.ErrInvalidAddress,
			}
		}
	}
}
```

After the quote, refuse a memo that does not carry the refund address that was asked for:

```go
if req.RefundAddress != "" {
	if got := memoRefundAddress(quote.Memo); !strings.EqualFold(got, req.RefundAddress) {
		return nil, fmt.Errorf("cannot prepare swap: THORChain's memo does not send refunds to the requested refund address")
	}
}
```

with the helper beside `parseMemoLimit`:

```go
// memoRefundAddress returns the refund address from a swap memo, the part
// after the slash in the destination field ("=:e:0xdest/0xrefund:limit"),
// or "" when the memo names none.
func memoRefundAddress(memo string) string {
	parts := strings.Split(memo, ":")
	if len(parts) < 3 {
		return ""
	}
	pair := strings.Split(parts[2], "/")
	if len(pair) != 2 {
		return ""
	}
	return pair[1]
}
```

Add `RefundTo string \`json:"refund_to,omitempty"\`` to `PrepareSwapResult` and set it from the memo, so an agent can read it back to the user.

### Warning wording

`signerWarning` says "any refund goes to the address that signs". With a refund address set that is no longer true. Suggested second constant, used when `req.RefundAddress != ""`:

```go
refundSetWarning = "Any refund goes to the refund address in the memo, on the source chain. Check that it is the user's own wallet."
```

The rest of the smart-contract warning should stay until the tests in `smart-account-test-plan.md` are done. A refund address fixes where a refund goes. It does not fix a deposit that Bifrost ignores, or a native payout that a contract cannot receive.

### Tests to add

- `TestPrepareSwap_RefundAddressSent`: the THORNode handler asserts `r.URL.Query().Get("refund_address")` equals the input.
- `TestPrepareSwap_RefundAddressInMemo`: handler returns `=:BTC.BTC:bc1qdest/0xrefund…:100`; result has `refund_to` set and the deposit calldata contains that memo.
- `TestPrepareSwap_RefundAddressMissingFromMemo`: handler returns a memo with no refund part; `PrepareSwap` returns an error.
- `TestPrepareSwap_RefundAddressNotEVM`: `refund_address` of `mcp` or `bc1q…` with a source on Base is refused before any request to THORNode.
- `TestParseMemoLimit` gains a case with a refund address, to pin that the limit is still read from the fourth field.

## 2. Destination format

### What exists today

`internal/tools/prepare.go` validates the destination with:

```go
func() error { return validation.Required("destination", input.Destination) },
```

Anything non-empty goes to THORNode. THORNode tries to read the value as a THORName: on December 16 both `notanaddress` and a malformed address (`0x0000000000000000000000000000dEaD00tq58lu`) came back as HTTP 400 with "bad destination address: unable to parse address: THORName doesn't exist". So a registered name in that position would be expected to build a swap that pays whatever address the name points at. That has not been tried with a real name. Either way the refusal today comes from THORNode, not from the server.

### The change

In `PrepareSwap`, before the quote, check the destination against the destination chain:

```go
if chain, ok := assetChainOf(req.ToAsset); ok && thorchainEVMChains[chain] {
	if _, ok := parseEVMAddress(req.Destination); !ok {
		return nil, &validation.FieldError{
			Field:   "destination",
			Message: "destination must be a 0x address with exactly 40 hex characters for this asset",
			Err:     validation.ErrInvalidAddress,
		}
	}
}
```

For other chains, replace `validation.Required` with `validation.Address`, which already exists and rejects a bare name. A per-chain check (Bitcoin, Litecoin, Dogecoin, and so on) would be stronger and is worth doing after this.

If THORNames as destinations are wanted, make it explicit: resolve the name in the server, return the resolved address, and tell the agent to read the address back to the user before continuing.

## 3. Memo check

After the quote, confirm the memo pays the requested destination:

```go
if got := memoDestination(quote.Memo); !strings.EqualFold(got, req.Destination) {
	return nil, fmt.Errorf("cannot prepare swap: THORChain's memo does not pay the requested destination")
}
```

```go
// memoDestination returns the destination address from a swap memo.
func memoDestination(memo string) string {
	parts := strings.Split(memo, ":")
	if len(parts) < 3 {
		return ""
	}
	return strings.Split(parts[2], "/")[0]
}
```

`EqualFold` is right for EVM addresses. For case-sensitive address formats compare exactly. THORNode may shorten a memo in some cases; if it ever returns a shortened destination this check will refuse the swap, which is the safe direction, and the test suite should pin what THORNode actually does.

## 4. Router check

`buildEVMTransactions` takes the router from the quote. The approve transaction gives that address permission to spend the user's tokens. Add a fixed list beside `evmChains` and refuse to build transactions when the quote's router is not on it:

| Chain | Router on mainnet, December 16, 2026 |
| --- | --- |
| ETH | `0xD37BbE5744D730a1d98d8DC97c42F0Ca46aD7146` |
| BASE | `0x00dc6100103BC402d490aEE3F9a5560cBd91f1d4` |
| AVAX | `0x00dc6100103BC402d490aEE3F9a5560cBd91f1d4` |
| BSC | `0xb30ec53f98ff5947ede720d32ac2da7e52a5f56b` |

Four nodes run by four companies (Liquify, Keplr, ShapeShift, THORWallet) reported these same addresses on that date.

The cost: when THORChain upgrades a router, the server refuses to build transactions for that chain until the list is updated. To soften that, make the list an environment setting with these values as the default, and have the refusal say plainly that the router changed.

## Not written yet

- Payment requests through wallet-free swaps (a deposit address in place of transactions).
- A fallback when the source chain is paused.
- A review card shown inside the chat.

These are larger and each needs a design decision first.
