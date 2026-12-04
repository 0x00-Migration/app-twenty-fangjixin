import { access, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const front = process.argv[2]
const icon = 'icons/android/android-launchericon-192-192.png'
await access(join(front, icon))
const entry = join(front, 'assets/index-BqUDOfxQ.js')
let code = await readFile(entry, 'utf8')

// Use the shipped Twenty artwork for both the navigation header and workspace menu.
// Uploaded workspace logos still go through the original file URL resolver.
const replacements = [
  ['"https://twentyhq.github.io/placeholder-images/workspaces/twenty-logo.png"', JSON.stringify('/' + icon)],
  ['Ik((n==null?void 0:n.logo)===null?wB:n==null?void 0:n.logo)', '((n==null?void 0:n.logo)===null?wB:Ik(n==null?void 0:n.logo))'],
  ['Ik(l.logo===null?wB:l.logo)', '(l.logo===null?wB:Ik(l.logo))'],
]
for (const [before, after] of replacements) {
  if (!code.includes(before) || code.indexOf(before) !== code.lastIndexOf(before)) {
    throw Error('Unrecognized workspace logo in the pinned Twenty frontend: ' + before)
  }
  code = code.replace(before, after)
}
await writeFile(entry, code)
