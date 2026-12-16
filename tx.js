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
    ETH: { id: 1, hex: '0x1', name: 'Ethereum' },
    BASE: { id: 8453, hex: '0x2105', name: 'Base' },
    AVAX: { id: 43114, hex: '0xa86a', name: 'Avalanche' },
    BSC: { id: 56, hex: '0x38', name: 'BNB Chain' }
  }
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
  function memoLimit(memo) {
    const parts = String(memo || '').split(':')
    const raw = parts.length >= 4 ? parts[3].split('/')[0] : ''
    return /^\d+$/.test(raw) ? BigInt(raw) : null
  }

  root.TX = { SELECTOR, CHAINS, SELL_TICKERS, MAX_AMOUNT, isAddress, parseAsset, toUnits, encodeApprove, encodeAllowance, encodeBalanceOf, encodeDeposit, memoDestination, memoLimit }
})(typeof window !== 'undefined' ? window : globalThis)
