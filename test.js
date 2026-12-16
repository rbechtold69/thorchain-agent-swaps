// Checks the page's transaction builder against transactions THORChain's own server built on 2026-12-16.
require('./tx.js')
const T = globalThis.TX
const assert = require('assert')

const memo = '=:f:0x77c148483F438C8731C75a874e635cddc4FABEB3:347610:mcp:0'
const expectApprove = '0x095ea7b300000000000000000000000000dc6100103bc402d490aee3f9a5560cbd91f1d400000000000000000000000000000000000000000000000000000000004c4b40'
const expectDeposit = '0x44bc937b0000000000000000000000006fd92d79748f3b32d5a4b29f5742e3dd52009aee000000000000000000000000833589fcd6edb6e08f4c7c32d4f71b54bda0291300000000000000000000000000000000000000000000000000000000004c4b4000000000000000000000000000000000000000000000000000000000000000a0000000000000000000000000000000000000000000000000000000006b22b100000000000000000000000000000000000000000000000000000000000000003b3d3a663a3078373763313438343833463433384338373331433735613837346536333563646463344641424542333a3334373631303a6d63703a300000000000'

const units = T.toUnits('5', 6)
assert.strictEqual(units, 5000000n)
assert.strictEqual(T.encodeApprove('0x00dc6100103BC402d490aEE3F9a5560cBd91f1d4', units), expectApprove)
assert.strictEqual(T.encodeDeposit('0x6fd92d79748f3b32d5a4b29f5742e3dd52009aee', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', units, memo, 0x6b22b100), expectDeposit)

assert.strictEqual(T.memoDestination(memo), '0x77c148483F438C8731C75a874e635cddc4FABEB3')
assert.strictEqual(T.memoLimit(memo), 347610n)
assert.strictEqual(T.memoLimit('=:b:bc1qxyz:26651708/0/180:mcp:0'), 26651708n)

assert.deepStrictEqual(T.parseAsset('BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913'), { chain: 'BASE', ticker: 'USDC', contract: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' })
assert.strictEqual(T.parseAsset('evil.com/x'), null)
assert.strictEqual(T.toUnits('0.25', 6), 250000n)
for (const bad of ['-5', '5e3', '0', '1.0000001', 'abc', '']) assert.throws(() => T.toUnits(bad, 6))
// The malformed address from the December 11 incident shape must not pass.
assert.strictEqual(T.isAddress('0x0000000000000000000000000000dEaD00tq58lu'), false)
assert.strictEqual(T.isAddress('0x77c148483F438C8731C75a874e635cddc4FABEB3'), true)

// Double-check of the deposit address: the router is fixed in tx.js and at least two independent nodes must agree.
const R = '0x00dc6100103BC402d490aEE3F9a5560cBd91f1d4'
const V = '0x8f410a6999f56703f9299df5fbb7e43e07c1324e'
const good = [{ chain: 'BASE', address: V, router: R, halted: false, chain_trading_paused: false, global_trading_paused: false }]
const withEntry = change => [{ ...good[0], ...change }]
assert.strictEqual(T.checkSources('BASE', V, R, [good, good, good]), 3)
assert.strictEqual(T.checkSources('BASE', V.toUpperCase().replace('0X', '0x'), R.toLowerCase(), [good, null, good]), 2)
assert.throws(() => T.checkSources('BASE', V, R, [good, null, null]), /Not enough/)
assert.throws(() => T.checkSources('BASE', V, R, []), /Not enough/)
assert.throws(() => T.checkSources('BASE', V, R, [good, good, withEntry({ address: '0x000000000000000000000000000000000000dEaD' })]), /did not match/)
assert.throws(() => T.checkSources('BASE', V, R, [good, good, withEntry({ address: undefined })]), /did not match/)
assert.throws(() => T.checkSources('BASE', V, R, [good, withEntry({ halted: true })]), /paused/)
assert.throws(() => T.checkSources('BASE', V, R, [good, withEntry({ chain_trading_paused: true })]), /paused/)
assert.throws(() => T.checkSources('BASE', V, R, [good, [{ chain: 'ETH', address: V, router: R }]]), /does not list/)
// A router that is not the one written in tx.js is refused even if every node agrees on it.
const evil = '0x000000000000000000000000000000000000dEaD'
assert.throws(() => T.checkSources('BASE', V, evil, [withEntry({ router: evil }), withEntry({ router: evil }), withEntry({ router: evil })]), /router contract/)
assert.throws(() => T.checkSources('SOL', V, R, [good, good]), /not supported/)
assert.strictEqual(T.chainName('BASE'), 'Base'); assert.strictEqual(T.chainName('BTC'), 'Bitcoin'); assert.strictEqual(T.chainName('ZZZ'), 'ZZZ')
// Refund address: the part after the slash in the destination field.
assert.strictEqual(T.memoRefund('=:f:0xAAA/0xBBB:338625'), '0xBBB')
assert.strictEqual(T.memoDestination('=:f:0xAAA/0xBBB:338625'), '0xAAA')
assert.strictEqual(T.memoLimit('=:f:0xAAA/0xBBB:338625'), 338625n)
assert.strictEqual(T.memoRefund(memo), null)
assert.strictEqual(T.memoRefund('=:f:0xAAA/:338625'), null)
assert.strictEqual(T.memoRefund('=:f:0xAAA/0xBBB/0xCCC:1'), null)
console.log('all checks passed')
