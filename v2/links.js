// Pure helpers for version 2 of the approval page: the link the page hands to a wallet app.
// No network, no wallet. Used by the page and by the tests.
(function (root) {
  const KEEP = ['from', 'to', 'amount']
  // The page's own link, rebuilt from scratch with the pair and the amount only. Anything else that
  // was on the link (an address, a tracking tag, a fragment) is dropped, so it can never ride along
  // into a wallet app.
  function cleanLink(href) {
    const u = new URL(href)
    if (u.protocol !== 'https:') throw new Error('The page link must be https.')
    const out = new URL(u.origin + u.pathname)
    for (const k of KEEP) {
      const v = u.searchParams.get(k)
      if (v === null) throw new Error('The link is missing the pair or the amount.')
      if (!/^[A-Za-z0-9.\-]+$/.test(v)) throw new Error('The link holds a value this page does not accept.')
      out.searchParams.set(k, v)
    }
    return out.toString()
  }
  // MetaMask's documented link for opening a page in its in-app browser: link.metamask.io/dapp/{page without https://}
  function metamaskLink(href) {
    return 'https://link.metamask.io/dapp/' + cleanLink(href).replace(/^https:\/\//, '')
  }
  const isPhone = ua => /Android|iPhone|iPad|iPod/i.test(ua || '')
  root.LINKS = { cleanLink, metamaskLink, isPhone }
})(typeof window !== 'undefined' ? window : globalThis)
