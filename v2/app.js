// Approval page prototype, version 2. Same checks as version 1 (../app.js). Two things are added: the page
// asks for the wallet as soon as the price has loaded, and on a phone with no wallet in the browser it offers
// a link that reopens this page inside the wallet app.
// A link carries the pair and the amount only. The receiving address comes from the
// connected wallet, or from what the user types on this page. It is never read from the link.
const T = window.TX
const L = window.LINKS
const NODE_A = 'https://gateway.liquify.com/chain/thorchain_api'
// Independent THORChain nodes, each run by a different company, used only to double-check the deposit address.
const CHECK_NODES = ['https://lcd-thorchain.keplr.app', 'https://api.thorchain.shapeshift.com/lcd', 'https://thornode.thorwallet.org']
const $ = id => document.getElementById(id)
const state = { connecting: false, from: null, to: null, amount: null, account: null, provider: null, dest: null, quote: null, units: null, needsApprove: false }

const say = (text, kind) => { const s = $('status'); s.textContent = text; s.className = 'status ' + (kind || '') }
const row = (label, value) => {
  const li = document.createElement('li'); const a = document.createElement('span'); const b = document.createElement('strong')
  a.textContent = label; b.textContent = value; li.append(a, b); return li
}
const fmt = (units, decimals, places = 8) => {
  const s = units.toString().padStart(decimals + 1, '0'); const whole = s.slice(0, -decimals) || '0'
  const frac = s.slice(-decimals).slice(0, places).replace(/0+$/, ''); return frac ? `${whole}.${frac}` : whole
}
async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error((body && (body.message || body.error)) || `Request failed (${res.status})`)
  return body
}
const paused = message => /halt|paus/i.test(message || '')

function readLink() {
  const q = new URLSearchParams(location.search)
  const from = T.parseAsset(q.get('from')); const to = T.parseAsset(q.get('to')); const amount = q.get('amount')
  if (!from || !to) throw new Error('This link does not name two assets this page understands.')
  if (!T.CHAINS[from.chain] || !from.contract || !T.SELL_TICKERS.includes(from.ticker)) throw new Error('This prototype only sells USDC or USDT from Ethereum, Base, Avalanche or BNB Chain.')
  T.toUnits(amount, 6)
  if (Number(amount) > T.MAX_AMOUNT) throw new Error(`This prototype is limited to ${T.MAX_AMOUNT} ${from.ticker} per swap.`)
  state.from = { ...from, id: q.get('from').toUpperCase() }; state.to = { ...to, id: q.get('to').toUpperCase() }; state.amount = amount
}
const quoteUrl = dest => {
  const p = new URLSearchParams({ from_asset: state.from.id, to_asset: state.to.id, amount: T.toUnits(state.amount, 8).toString() })
  // A refund always names the connected wallet, so it cannot go to a relayer that submitted the transaction.
  if (dest) { p.set('destination', dest); p.set('refund_address', state.account); p.set('liquidity_tolerance_bps', '300') }
  return `${NODE_A}/thorchain/quote/swap?${p}`
}

async function estimate() {
  $('ask').textContent = `Swap ${state.amount} ${state.from.ticker} on ${T.CHAINS[state.from.chain].name} for ${state.to.ticker} on ${T.chainName(state.to.chain)}`
  try {
    const q = await getJson(quoteUrl())
    const list = $('estimate'); list.replaceChildren(
      row('You would receive about', `${fmt(BigInt(q.expected_amount_out), 8)} ${state.to.ticker}`),
      row('Fees', `${(Number(q.fees.total_bps) / 100).toFixed(2)}%`),
      row('Time', `about ${q.total_swap_seconds} seconds`))
    say('Connect your wallet to continue. Nothing is sent until you approve in your wallet.')
    $('connect').disabled = false
    arrive()
  } catch (e) {
    say(paused(e.message) ? 'THORChain has trading paused for this pair right now. Nothing can be sent. Try again later.' : `No price available: ${e.message}`, 'bad')
  }
}

function findProvider() {
  return new Promise(resolve => {
    const found = []
    const on = e => found.push(e.detail)
    window.addEventListener('eip6963:announceProvider', on)
    window.dispatchEvent(new Event('eip6963:requestProvider'))
    setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', on)
      const metamask = found.find(d => d.info && d.info.rdns === 'io.metamask')
      resolve((metamask || found[0] || {}).provider || window.ethereum || null)
    }, 300)
  })
}
const call = (to, data) => state.provider.request({ method: 'eth_call', params: [{ to, data }, 'latest'] })

// On arrival: find the wallet and ask it to connect straight away, so the person does not have to press
// Connect first. Connecting only shares the wallet's address. Nothing can be sent without a separate approval.
async function arrive() {
  state.provider = await findProvider()
  if (!state.provider) return noWallet()
  // A wallet that connected to this page before answers without showing a prompt.
  const known = await state.provider.request({ method: 'eth_accounts' }).catch(() => [])
  say(known && known.length ? 'Reconnecting to your wallet...' : 'Your wallet is asking to connect. Connecting only shares your address.')
  connect()
}
function noWallet() {
  if (L.isPhone(navigator.userAgent)) {
    try { $('openMetaMask').href = L.metamaskLink(location.href); $('walletAppBox').hidden = false } catch (e) { /* a link this page cannot rebuild is not offered */ }
    $('connect').hidden = true
    return say('This browser has no wallet. Open this page inside your wallet app with the button below.')
  }
  say('No wallet found in this browser. Open this page in a browser that has your wallet installed.', 'bad')
}

async function connect() {
  // One connection request at a time: a second one while the wallet's prompt is open would be refused.
  if (state.connecting) return
  state.connecting = true
  try {
    if (!state.provider) state.provider = await findProvider()
    if (!state.provider) return noWallet()
    const [account] = await state.provider.request({ method: 'eth_requestAccounts' })
    if (!T.isAddress(account)) return say('The wallet did not return a usable address.', 'bad')
    state.account = account
    const chain = T.CHAINS[state.from.chain]
    await state.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: chain.hex }] })
    $('account').textContent = account
    $('connect').hidden = true
    if (T.CHAINS[state.to.chain]) { state.dest = account; await prepare() }
    else { $('destBox').hidden = false; say(`Type the ${T.chainName(state.to.chain)} address that should receive your ${state.to.ticker}, then press Continue.`) }
  } catch (e) {
    say(e && e.code === 4001 ? 'You declined the connection. Press Connect wallet when you are ready.' : `Wallet connection was not completed: ${e.message || e}`, e && e.code === 4001 ? '' : 'bad')
  } finally { state.connecting = false }
}

async function getList(node) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000)
  try {
    const res = await fetch(`${node}/thorchain/inbound_addresses`, { headers: { accept: 'application/json' }, signal: ctl.signal })
    return res.ok ? await res.json() : null
  } catch (e) { return null } finally { clearTimeout(timer) }
}
async function crossCheck(q) {
  // The router must be the one written in tx.js, the deposit address and router must match every independent
  // node that answers, at least two must answer, and the chain must be open. Anything else stops the swap.
  const lists = await Promise.all(CHECK_NODES.map(getList))
  return T.checkSources(state.from.chain, q.inbound_address, q.router, lists)
}

async function prepare() {
  try {
    say('Preparing your swap and checking the details...')
    // Start clean every time, so an earlier swap can never be approved after a later check fails.
    $('approve').disabled = true; $('summaryBox').hidden = true; state.quote = null
    const dest = state.dest
    const q = await getJson(quoteUrl(dest))
    if (!q.memo || !T.isAddress(q.inbound_address) || !T.isAddress(q.router)) throw new Error('THORChain did not return a complete swap.')
    if (String(T.memoDestination(q.memo)).toLowerCase() !== dest.toLowerCase()) throw new Error('The swap does not pay the address you confirmed. Stopping for safety.')
    if (String(T.memoRefund(q.memo)).toLowerCase() !== state.account.toLowerCase()) throw new Error('The swap does not send refunds to your wallet. Stopping for safety.')
    if (!T.memoLimit(q.memo)) throw new Error('The swap has no minimum amount set, so it would have no price protection. Stopping for safety.')
    const sources = await crossCheck(q)
    const token = state.from.contract
    const decimals = Number(BigInt(await call(token, T.SELECTOR.decimals)))
    const units = T.toUnits(state.amount, decimals)
    const balance = BigInt(await call(token, T.encodeBalanceOf(state.account)))
    const allowance = BigInt(await call(token, T.encodeAllowance(state.account, q.router)))
    Object.assign(state, { quote: q, units, needsApprove: allowance < units })
    const limit = T.memoLimit(q.memo)
    $('summary').replaceChildren(
      row('You send', `${state.amount} ${state.from.ticker} on ${T.CHAINS[state.from.chain].name}`),
      row('You receive about', `${fmt(BigInt(q.expected_amount_out), 8)} ${state.to.ticker}`),
      row('And no less than', `${fmt(limit, 8)} ${state.to.ticker}, or you are refunded`),
      row('Paid to', dest),
      row('Refunds go to', state.account),
      row('Fees', `${(Number(q.fees.total_bps) / 100).toFixed(2)}%`),
      row('Valid until', new Date(q.expiry * 1000).toLocaleTimeString()),
      row('Wallet approvals', state.needsApprove ? 'Two: permission for this exact amount, then the swap' : 'One: the swap'))
    $('summaryBox').hidden = false
    if (balance < units) return say(`This wallet holds ${fmt(balance, decimals, 4)} ${state.from.ticker} on ${T.CHAINS[state.from.chain].name}, which is less than the swap needs.`, 'bad')
    $('approve').disabled = false
    say(`Checked: the swap pays your address, refunds go to your wallet, and the deposit address matches ${sources} independent THORChain nodes. Read the summary, then approve in your wallet.`, 'good')
  } catch (e) {
    say(paused(e.message) ? 'THORChain has trading paused for this pair right now. Nothing can be sent.' : `Could not prepare the swap: ${e.message}`, 'bad')
  }
}

async function waitFor(hash) {
  for (let i = 0; i < 60; i++) {
    const r = await state.provider.request({ method: 'eth_getTransactionReceipt', params: [hash] })
    if (r) { if (r.status === '0x1') return; throw new Error('The transaction failed on the network.') }
    await new Promise(res => setTimeout(res, 3000))
  }
  throw new Error('Still waiting for the network after 3 minutes.')
}

async function approve() {
  const q = state.quote
  if (!q) return say('There is no checked swap to approve. Reload the page.', 'bad')
  try {
    $('approve').disabled = true
    if (Date.now() / 1000 > q.expiry - 60) throw new Error('This swap has expired. Reload the page for a fresh one.')
    if (state.needsApprove) {
      say('Step 1 of 2: confirm the permission in your wallet. It covers this exact amount and nothing more.')
      const h = await state.provider.request({ method: 'eth_sendTransaction', params: [{ from: state.account, to: state.from.contract, value: '0x0', data: T.encodeApprove(q.router, state.units) }] })
      say('Permission sent. Waiting for the network...'); await waitFor(h)
    }
    say('Confirm the swap in your wallet.')
    const hash = await state.provider.request({ method: 'eth_sendTransaction', params: [{ from: state.account, to: q.router, value: '0x0', data: T.encodeDeposit(q.inbound_address, state.from.contract, state.units, q.memo, q.expiry) }] })
    $('hash').textContent = hash; $('doneBox').hidden = false
    say('Swap sent. Give the transaction ID below to your agent to track it.', 'good')
  } catch (e) {
    $('approve').disabled = false
    say(e && e.code === 4001 ? 'You cancelled in your wallet. Nothing was sent.' : `Not sent: ${e.message || e}`, 'bad')
  }
}

window.addEventListener('DOMContentLoaded', () => {
  $('connect').addEventListener('click', connect)
  $('approve').addEventListener('click', approve)
  $('destGo').addEventListener('click', () => {
    const v = $('dest').value.trim()
    if (v.length < 20 || /\s/.test(v)) return say('That does not look like a full address. Paste it again.', 'bad')
    state.dest = v; prepare()
  })
  try { readLink(); estimate() } catch (e) { say(e.message, 'bad') }
})
