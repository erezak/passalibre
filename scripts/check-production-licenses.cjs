const { readFileSync } = require('node:fs')

// Each additional license needs an attribution and distribution review.
const reviewed = new Set(['MIT'])
const inventory = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const groups = Object.entries(inventory)
if (!groups.length || groups.some(([, packages]) => !Array.isArray(packages) || !packages.length)) {
  throw new Error('Expected a nonempty pnpm production license inventory.')
}
for (const [license, packages] of groups) {
  if (reviewed.has(license)) continue
  console.error(`Review production license ${license} for ${packages.map(({ name }) => name).join(', ')}.`)
  process.exitCode = 1
}
