// Checks the wallet-app link builder (`node v2/test.js`).
require('./links.js')
const L = globalThis.LINKS
const assert = require('assert')
const page = 'https://rbechtold69.github.io/thorchain-agent-swaps/v2/index.html'
const q = '?from=BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913&to=BASE.ETH&amount=5'

assert.strictEqual(L.cleanLink(page + q), page + q)
// Anything beyond the pair and the amount is dropped: an address, a tag, a fragment.
assert.strictEqual(L.cleanLink(page + q + '&destination=0x000000000000000000000000000000000000dEaD&ref=x#frag'), page + q)
assert.strictEqual(L.metamaskLink(page + q + '&to_address=0xabc'), 'https://link.metamask.io/dapp/rbechtold69.github.io/thorchain-agent-swaps/v2/index.html' + q)
assert.ok(!L.metamaskLink(page + q + '&x=0x000000000000000000000000000000000000dEaD').includes('dEaD'))
// Values that are not a plain asset name or number are refused, so nothing odd is passed to a wallet app.
for (const bad of ['?from=a&to=b', '?from=a&to=b&amount=5%26x%3D1', '?from=a%2F..%2Fevil&to=b&amount=5', '?from=a&to=b&amount=<5>', ''])
  assert.throws(() => L.cleanLink(page + bad), undefined, bad)
assert.throws(() => L.cleanLink('http://example.com/' + q))
assert.strictEqual(L.isPhone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), true)
assert.strictEqual(L.isPhone('Mozilla/5.0 (Linux; Android 15; Pixel 9)'), true)
assert.strictEqual(L.isPhone('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), false)
console.log('all link checks passed')
