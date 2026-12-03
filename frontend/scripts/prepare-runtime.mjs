import { copyFile, mkdir, readdir } from 'node:fs/promises'
const from = new URL('../node_modules/pyodide/', import.meta.url)
const to = new URL('../public/pyodide/', import.meta.url)
await mkdir(to, { recursive: true })
const names = await readdir(from)
for (const name of names.filter(name => /\.(?:js|mjs|wasm|zip|json|data)$/.test(name) && name !== 'package.json')) {
  await copyFile(new URL(name, from), new URL(name, to))
}

