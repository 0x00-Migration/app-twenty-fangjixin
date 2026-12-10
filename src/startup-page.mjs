export const startupPage = `<!doctype html><html lang="zh"><meta charset="utf-8"><title>Twenty</title>
<main><h1>Twenty</h1><p role="status">正在启动 CRM，首次打开需要准备工作区。</p></main>
<script>
if (location.pathname === '/index.html' || location.pathname === '/app/twenty/index.html') {
  history.replaceState(history.state, '', '/' + location.search + location.hash)
}
async function openTwenty() {
  const html = await fetch('/twenty-shell.html', { headers: { Accept: 'text/html' } })
  if (!html.ok) throw new Error('Cannot load Twenty')
  const next = new DOMParser().parseFromString(await html.text(), 'text/html')
  if (!next.getElementById('root')) throw new Error('Twenty is still starting')
  document.documentElement.lang = next.documentElement.lang
  for (const link of next.querySelectorAll('link')) document.head.appendChild(document.importNode(link, true))
  document.body.replaceChildren(document.importNode(next.getElementById('root'), true))
  for (const source of next.querySelectorAll('script[src]')) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.type = source.getAttribute('type') || 'text/javascript'
      script.onload = resolve
      script.onerror = reject
      script.src = source.getAttribute('src')
      document.head.appendChild(script)
    })
  }
}
async function waitForTwenty() {
  try {
    const response = await fetch('/healthz', { cache: 'no-store' })
    if (response.ok) { await openTwenty(); return }
  } catch {}
  setTimeout(waitForTwenty, 2000)
}
setTimeout(waitForTwenty, 1000)
</script></html>`
