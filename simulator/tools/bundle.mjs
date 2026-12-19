import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const revision = '648c4a89997a351eef75cdaec3ef5b89d4937dec'
const hashes = {
  clang: '2a466f0e990329d3230b869d04fc20803eae96a7feb3a3f6c93e25a77b8aed1d',
  lld: '36419ed202011765222098d7701218378b67f634d50f0a4625059ae2c9860f48',
  memfs: '2c72ee42bd9430029dda8c6bafc9f37143f6fe88d5f1ea950a70259ab748bcfe',
  'sysroot.tar': '2435a7b549af30c2be7ec249c405bc2e911ab0c6003012f0909ec3c131bff867',
  'shared.js': '4de0be862bda1a7571c1f0632abe3c62c47a56e734cc6b703155805a4b160b1c',
  LICENSE: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
  'LICENSE.llvm': 'ebcd9bbf783a73d05c53ba4d586b8d5813dcdf3bbec50265860ccc885e606f47',
}
const dir = new URL('../public/toolchain/', import.meta.url)
await mkdir(dir, { recursive: true })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const files = {}
for (const [name, hash] of Object.entries(hashes)) {
  const target = new URL(name.includes('.') || name === 'LICENSE' ? name : name + '.wasm', dir)
  let data = await readFile(target).catch(() => null)
  if (!data || sha(data) !== hash) {
    const response = await fetch(`https://raw.githubusercontent.com/binji/wasm-clang/${revision}/${name}`)
    if (!response.ok) throw Error(`${name}: HTTP ${response.status}`)
    data = Buffer.from(await response.arrayBuffer())
    if (sha(data) !== hash) throw Error(`Invalid SHA-256 for ${name}`)
    await writeFile(target, data)
  }
  files[name] = data
}

// Keep upstream notices and source intact. Expose the compiler driver as an ES module.
await writeFile(new URL('driver.js', dir), files['shared.js'] + '\n// Local modification: ES module export\nexport default API\n')
await writeFile(new URL('NOTICE.txt', dir), `https://github.com/binji/wasm-clang/tree/${revision}
Copyright 2020 WebAssembly Community Group participants (LICENSE)
Clang, LLD and LLVM runtime components (LICENSE.llvm)
`)
const { default: Driver } = await import(new URL('driver.js', dir))
const api = new Driver({
  compileStreaming: name => WebAssembly.compile(files[name]),
  readBuffer: name => files[name],
  hostWrite: text => process.stdout.write(text),
})
await api.ready
api.clangCommonArgs.push('-std=c++14', '-fno-threadsafe-statics')
const library = {}
for (const name of ['SmoothPath', 'SmoothPathPlanning']) {
  const header = await readFile(new URL(`../../src/${name}.h`, import.meta.url))
  api.memfs.addFile('include/' + name + '.h', header)
  library['include/' + name + '.h'] = header.toString('base64')
}
for (const name of ['SmoothPath', 'SmoothPathPlanning']) {
  const contents = await readFile(new URL(`../../src/${name}.cpp`, import.meta.url))
  const obj = name + '.o'
  await api.compile({ input: name + '.cpp', contents, obj })
  library[obj] = Buffer.from(api.memfs.getFileContents(obj)).toString('base64')
}
await writeFile(new URL('library.json', dir), JSON.stringify(library))
