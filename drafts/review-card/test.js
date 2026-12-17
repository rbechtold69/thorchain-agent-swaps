// Runs the review card in a stand-in browser and plays the host's side of the MCP Apps handshake.
// Needs jsdom: `npm install jsdom`, then `node test.js`.
// The fixture is what THORChain's server returned for prepare_swap on 2026-12-17, shortened.
const fs = require('fs'), path = require('path'), assert = require('assert')
const { JSDOM } = require('jsdom')
const html = fs.readFileSync(path.join(__dirname, 'card.html'), 'utf8')

const DEST = '0x77c148483F438C8731C75a874e635cddc4FABEB3'
const fixture = () => ({ data: {
  instruction: { send_amount: { asset: 'BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913', amount: '5' }, memo: `=:f:${DEST}:314686:mcp:0` },
  expected_out: { asset: 'BASE.ETH', amount: '0.00324419' },
  min_received: { asset: 'BASE.ETH', amount: '0.00314686' },
  estimated_time: '~8 sec', expires_at_unix: Math.floor(Date.now() / 1000) + 600,
  fees: { total_bps: 494 },
  swap_url: 'https://swap.thorchain.org/sell-BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913-buy-BASE.ETH?amount=5',
  warnings: ['SAFETY: USDC is an ERC-20 token.', 'Sign these transactions from a self-custody wallet.', '<img src=x onerror=alert(1)>'] } })

const wait = ms => new Promise(r => setTimeout(r, ms))
async function open(change, destination = DEST) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true })
  const w = dom.window, sent = []
  w.addEventListener('message', e => sent.push(e.data))
  await wait(20)
  const host = m => w.postMessage(m, '*')
  host({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2026-01-26', hostCapabilities: {}, hostInfo: { name: 'test' }, hostContext: {} } })
  host({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: { destination } } })
  const f = fixture(); if (change) change(f.data)
  host({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: f } })
  await wait(20)
  const d = w.document
  return { w, d, sent, host, button: d.getElementById('open'), status: d.getElementById('status').textContent, text: d.getElementById('rows').textContent }
}

;(async () => {
  // Handshake, then a normal swap: every line shown, every warning shown, button on.
  let c = await open()
  assert.ok(c.sent.some(m => m.method === 'ui/initialize' && m.params.protocolVersion === '2026-01-26'))
  assert.ok(c.sent.some(m => m.method === 'ui/notifications/initialized'))
  for (const s of ['5 USDC on BASE', '0.00324419 ETH on BASE', '0.00314686 ETH on BASE, or you are refunded', DEST, 'the wallet that signs', '4.94%'])
    assert.ok(c.text.includes(s), `missing: ${s}`)
  assert.strictEqual(c.d.querySelectorAll('#warnings li').length, 3)
  assert.strictEqual(c.d.querySelector('img'), null, 'a warning must never become markup')
  assert.strictEqual(c.button.disabled, false)
  c.button.click(); await wait(20)
  const opened = c.sent.filter(m => m.method === 'ui/open-link')
  assert.strictEqual(opened.length, 1)
  assert.ok(opened[0].params.url.startsWith('https://swap.thorchain.org/sell-BASE.USDC'))
  assert.ok(!opened[0].params.url.toLowerCase().includes(DEST.toLowerCase()), 'the link must not carry an address')
  // A host that refuses to open the link: the card says so.
  c.host({ jsonrpc: '2.0', id: 2, error: { code: -32000, message: 'Link opening denied by user' } }); await wait(20)
  assert.match(c.d.getElementById('status').textContent, /could not be opened/)
  // Teardown is answered.
  c.host({ jsonrpc: '2.0', id: 9, method: 'ui/resource-teardown', params: {} }); await wait(20)
  assert.ok(c.sent.some(m => m.id === 9 && m.result))
  c.w.close()

  // A refund address in the memo is shown.
  c = await open(d => { d.instruction.memo = `=:f:${DEST}/${DEST}:314686:mcp:0` })
  assert.ok(!c.text.includes('the wallet that signs')); c.w.close()

  // The swap pays a different address from the one asked for: refused.
  c = await open(null, '0x000000000000000000000000000000000000dEaD')
  assert.strictEqual(c.button.disabled, true); assert.match(c.status, /different address/); c.w.close()

  // Links the card must never open.
  for (const bad of ['https://swap.thorchain.org.evil.com/sell?amount=5', 'https://evil.com/?amount=5', 'http://swap.thorchain.org/x?amount=5',
    `https://swap.thorchain.org/x?amount=5&destination=${DEST}`, 'https://swap.thorchain.org/x?amount=5e3', 'https://user@swap.thorchain.org/x?amount=5',
    'javascript:alert(1)', undefined]) {
    c = await open(d => { d.swap_url = bad })
    assert.strictEqual(c.button.disabled, true, `opened: ${bad}`)
    c.button.click(); await wait(10)
    assert.strictEqual(c.sent.filter(m => m.method === 'ui/open-link').length, 0); c.w.close()
  }

  // Expired, or no expiry: button off.
  c = await open(d => { d.expires_at_unix = Math.floor(Date.now() / 1000) - 5 })
  assert.strictEqual(c.button.disabled, true); assert.match(c.status, /expired/); c.w.close()
  c = await open(d => { delete d.expires_at_unix })
  assert.strictEqual(c.button.disabled, true); c.w.close()

  // A failed tool call or an empty result: nothing shown, button off.
  c = await open(d => { delete d.instruction })
  assert.strictEqual(c.button.disabled, true); assert.match(c.status, /No swap details/); c.w.close()

  console.log('all card checks passed')
})().catch(e => { console.error(e); process.exit(1) })
