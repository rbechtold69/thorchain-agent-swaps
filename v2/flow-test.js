// Runs the version 2 page end to end in a stand-in browser with a stand-in wallet that can read but
// never send. Needs jsdom: `npm install jsdom`, then `node v2/flow-test.js`.
const fs = require('fs'), path = require('path'), assert = require('assert')
const { JSDOM } = require('jsdom')
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8')
const html = read('page.html.txt')
  .replace('<script src="../tx.js?v=3"></script>', () => `<script>${read('../tx.js')}</script>`)
  .replace('<script src="links.js?v=1"></script>', () => `<script>${read('links.js')}</script>`)
  .replace('<script src="app.js?v=1"></script>', () => `<script>${read('app.js')}</script>`)
assert.ok(!html.includes('<script src='), 'every script must be inlined for the test')

const ME = '0x77c148483F438C8731C75a874e635cddc4FABEB3'
const VAULT = '0x8f410a6999f56703f9299df5fbb7e43e07c1324e', ROUTER = '0x00dc6100103BC402d490aEE3F9a5560cBd91f1d4'
const URL_ = 'https://rbechtold69.github.io/thorchain-agent-swaps/v2/index.html?from=BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913&to=BASE.ETH&amount=5'
const word = n => '0x' + BigInt(n).toString(16).padStart(64, '0')
const wait = ms => new Promise(r => setTimeout(r, ms))

function wallet({ known = [], decline = false, balance = 6000000n } = {}) {
  const calls = []
  return { calls, request: async ({ method, params }) => {
    calls.push(method)
    if (method === 'eth_accounts') return known
    if (method === 'eth_requestAccounts') { if (decline) throw Object.assign(new Error('User rejected'), { code: 4001 }); return [ME] }
    if (method === 'wallet_switchEthereumChain') return null
    if (method === 'eth_call') {
      const sel = params[0].data.slice(0, 10)
      return sel === '0x313ce567' ? word(6) : sel === '0x70a08231' ? word(balance) : word(0)
    }
    throw new Error('The stand-in wallet cannot do this: ' + method)
  } }
}
function net(requests) {
  const json = body => ({ ok: true, status: 200, json: async () => body })
  return async url => {
    requests.push(String(url)); const u = new URL(url)
    if (u.pathname.endsWith('/quote/swap')) {
      const dest = u.searchParams.get('destination'), refund = u.searchParams.get('refund_address')
      return json({ expected_amount_out: '324419', fees: { total_bps: 494 }, total_swap_seconds: 8, expiry: Math.floor(Date.now() / 1000) + 900,
        inbound_address: VAULT, router: ROUTER, memo: dest ? `=:f:${dest}/${refund}:314686` : undefined })
    }
    if (u.pathname.endsWith('/inbound_addresses')) return json([{ chain: 'BASE', address: VAULT, router: ROUTER, halted: false, chain_trading_paused: false, global_trading_paused: false }])
    return { ok: false, status: 404, json: async () => ({}) }
  }
}
async function open({ provider, ua } = {}) {
  const requests = []
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: URL_, beforeParse(w) {
    w.fetch = net(requests); if (provider) w.ethereum = provider
    if (ua) Object.defineProperty(w.navigator, 'userAgent', { value: ua })
  } })
  await wait(700)
  const d = dom.window.document
  return { dom, d, requests, status: d.getElementById('status').textContent }
}

;(async () => {
  // 1. Wallet present: the page connects on arrival and reaches the summary with no click.
  let w = wallet(); let p = await open({ provider: w })
  assert.ok(w.calls.includes('eth_requestAccounts'))
  assert.strictEqual(p.d.getElementById('summaryBox').hidden, false)
  assert.strictEqual(p.d.getElementById('approve').disabled, false)
  assert.match(p.status, /deposit address matches 3 independent/)
  assert.ok(p.d.getElementById('summary').textContent.includes(ME))
  assert.ok(!w.calls.includes('eth_sendTransaction'), 'nothing may be sent without a press on Approve')
  const quoteWithDest = p.requests.find(r => r.includes('destination='))
  assert.ok(quoteWithDest.includes('refund_address=' + ME), 'every swap names the connected wallet as refund address')
  p.dom.window.close()

  // 2. The person declines the connection: no summary, the Connect button stays, nothing is marked as an error.
  w = wallet({ decline: true }); p = await open({ provider: w })
  assert.strictEqual(p.d.getElementById('summaryBox').hidden, true)
  assert.strictEqual(p.d.getElementById('connect').hidden, false)
  assert.match(p.status, /declined the connection/)
  p.dom.window.close()

  // 3. The wallet holds too little: the summary shows, Approve stays off.
  w = wallet({ balance: 1000000n }); p = await open({ provider: w })
  assert.strictEqual(p.d.getElementById('approve').disabled, true)
  assert.match(p.status, /less than the swap needs/)
  p.dom.window.close()

  // 4. Phone with no wallet in the browser: a MetaMask link back to this page, carrying the pair and amount only.
  p = await open({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15' })
  assert.strictEqual(p.d.getElementById('walletAppBox').hidden, false)
  const href = p.d.getElementById('openMetaMask').getAttribute('href')
  assert.strictEqual(href, 'https://link.metamask.io/dapp/' + URL_.replace('https://', ''))
  p.dom.window.close()

  // 5. Computer with no wallet: plain message, no wallet-app link.
  p = await open({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })
  assert.strictEqual(p.d.getElementById('walletAppBox').hidden, true)
  assert.match(p.status, /No wallet found/)
  p.dom.window.close()

  console.log('all version 2 flow checks passed')
})().catch(e => { console.error(e); process.exit(1) })
