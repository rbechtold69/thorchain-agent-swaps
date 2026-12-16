// Pure helpers: build the two wallet transactions for a THORChain swap from an EVM chain.
// No network, no wallet. Used by the page and by the tests.
(function (root) {
  const SELECTOR = {
    approve: '0x095ea7b3',
    allowance: '0xdd62ed3e',
    decimals: '0x313ce567',
    balanceOf: '0x70a08231',
    depositWithExpiry: '0x44bc937b'
  }
  // The only chains and tokens this prototype will build for.
  const CHAINS = {
  // `router` is THORChain's router contract on that chain, written here on purpose: the page refuses any
  // swap whose router differs, whatever a node says. If THORChain replaces a router, this list must be updated.
    ETH: { id: 1, hex: '0x1', name: 'Ethereum', router: '0xD37BbE5744D730a1d98d8DC97c42F0Ca46aD7146' },
    BASE: { id: 8453, hex: '0x2105', name: 'Base', router: '0x00dc6100103BC402d490aEE3F9a5560cBd91f1d4' },
    AVAX: { id: 43114, hex: '0xa86a', name: 'Avalanche', router: '0x00dc6100103BC402d490aEE3F9a5560cBd91f1d4' },
    BSC: { id: 56, hex: '0x38', name: 'BNB Chain', router: '0xb30ec53f98ff5947ede720d32ac2da7e52a5f56b' }
  }
  // Display names for chains a swap can pay out on.
  const CHAIN_NAMES = { ETH: 'Ethereum', BASE: 'Base', AVAX: 'Avalanche', BSC: 'BNB Chain', BTC: 'Bitcoin', LTC: 'Litecoin', BCH: 'Bitcoin Cash', DOGE: 'Dogecoin', GAIA: 'Cosmos Hub', THOR: 'THORChain', XRP: 'XRP Ledger', TRON: 'Tron', SOL: 'Solana' }
  const chainName = c => CHAIN_NAMES[c] || c
  // How many independent THORChain nodes must answer, on top of the one that built the swap.
  const MIN_SOURCES = 2
  const SELL_TICKERS = ['USDC', 'USDT']
  const MAX_AMOUNT = 25

  const isAddress = v => /^0x[0-9a-fA-F]{40}$/.test(v || '')
  const strip = h => h.replace(/^0x/i, '').toLowerCase()
  const word = h => strip(h).padStart(64, '0')
  const uint = n => BigInt(n).toString(16).padStart(64, '0')

  // "BASE.USDC-0X8335..." -> { chain, ticker, contract }
  function parseAsset(asset) {
    const m = /^([A-Z]+)\.([A-Z0-9]+)(?:-(0X[0-9A-F]{40}))?$/i.exec(asset || '')
    if (!m) return null
    return { chain: m[1].toUpperCase(), ticker: m[2].toUpperCase(), contract: m[3] ? '0x' + m[3].slice(2).toLowerCase() : null }
  }

  // A plain positive decimal with at most `decimals` places -> integer units. Anything else throws.
  function toUnits(amount, decimals) {
    const m = /^(\d+)(?:\.(\d+))?$/.exec(String(amount))
    if (!m) throw new Error('The amount must be a plain positive number.')
    const frac = m[2] || ''
    if (frac.length > decimals) throw new Error('The amount has too many decimal places for this token.')
    const units = BigInt(m[1] + frac.padEnd(decimals, '0'))
    if (units <= 0n) throw new Error('The amount must be more than zero.')
    return units
  }

  function encodeApprove(spender, units) {
    if (!isAddress(spender)) throw new Error('Bad spender address.')
    return SELECTOR.approve + word(spender) + uint(units)
  }
  const encodeAllowance = (owner, spender) => SELECTOR.allowance + word(owner) + word(spender)
  const encodeBalanceOf = owner => SELECTOR.balanceOf + word(owner)

  function encodeDeposit(vault, token, units, memo, expiry) {
    if (!isAddress(vault) || !isAddress(token)) throw new Error('Bad vault or token address.')
    const bytes = new TextEncoder().encode(memo)
    let hex = ''
    for (const b of bytes) hex += b.toString(16).padStart(2, '0')
    const padded = hex.padEnd(Math.ceil(hex.length / 64) * 64, '0')
    return SELECTOR.depositWithExpiry + word(vault) + word(token) + uint(units) + uint(160) + uint(expiry) + uint(bytes.length) + padded
  }

  // The swap memo THORChain returned must pay the address the user confirmed, and nothing else.
  function memoDestination(memo) {
    const parts = String(memo || '').split(':')
    return parts.length >= 3 ? parts[2].split('/')[0] : null
  }
  // The address after the slash is where THORChain sends a refund. Without one, a refund goes to whoever
  // signed the transaction, which for a relayed smart-account swap is the relayer, not the user.
  function memoRefund(memo) {
    const parts = String(memo || '').split(':')
    const pair = parts.length >= 3 ? parts[2].split('/') : []
    return pair.length === 2 && pair[1] ? pair[1] : null
  }
  function memoLimit(memo) {
    const parts = String(memo || '').split(':')
    const raw = parts.length >= 4 ? parts[3].split('/')[0] : ''
    return /^\d+$/.test(raw) ? BigInt(raw) : null
  }

  // The deposit address and router from the node that built the swap must match the router written in this
  // file and every independent node that answered. `lists` holds one entry per independent node: its
  // inbound_addresses array, or null if it did not answer. Throws unless everything agrees.
  function checkSources(chain, inbound, router, lists) {
    const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase()
    const known = CHAINS[chain]
    if (!known) throw new Error('This chain is not supported here.')
    if (!isAddress(inbound) || !isAddress(router)) throw new Error('THORChain did not return a complete swap.')
    if (!same(router, known.router)) throw new Error('The router contract is not the one this page expects. Stopping for safety.')
    const answered = (lists || []).filter(Array.isArray)
    if (answered.length < MIN_SOURCES) throw new Error('Not enough independent THORChain nodes answered to double-check the deposit address. Stopping for safety. Try again in a few minutes.')
    for (const list of answered) {
      const entry = list.find(c => c && c.chain === chain)
      if (!entry) throw new Error('An independent node does not list this chain. Stopping for safety.')
      if (entry.halted || entry.chain_trading_paused || entry.global_trading_paused) throw new Error('THORChain has this chain paused.')
      if (!same(entry.address, inbound) || !same(entry.router, router)) throw new Error('The deposit address did not match an independent source. Stopping for safety.')
    }
    return answered.length
  }

  root.TX = { SELECTOR, CHAINS, chainName, MIN_SOURCES, checkSources, SELL_TICKERS, MAX_AMOUNT, isAddress, parseAsset, toUnits, encodeApprove, encodeAllowance, encodeBalanceOf, encodeDeposit, memoDestination, memoRefund, memoLimit }
})(typeof window !== 'undefined' ? window : globalThis)
