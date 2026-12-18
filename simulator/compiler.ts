// Run this driver in a disposable module worker. Each invocation owns a fresh memfs.
const root = new URL(import.meta.env.BASE_URL + 'toolchain/', import.meta.url).href
const revision = '648c4a89997a351eef75cdaec3ef5b89d4937dec'
const asset = (name: string) => root + name + '?v=' + revision

async function download(name: string, signal: AbortSignal) {
  const response = await fetch(asset(name), { signal, cache: name === 'library.json' ? 'no-cache' : 'force-cache' })
  if (!response.ok) throw Error(`Download failed for ${name} (HTTP ${response.status})`)
  return response
}

// HTTP caches may skip large responses. Cache validated assets separately when quota permits.
async function cached<T>(name: string, signal: AbortSignal, decode: (response: Response) => Promise<T>) {
  const cache = await globalThis.caches?.open('smooth-path-compiler').catch(() => undefined)
  const url = asset(name)
  const stored = await cache?.match(url).catch(() => undefined)
  if (stored) {
    try { return await decode(stored) }
    catch { await cache?.delete(url).catch(() => false) }
  }
  const response = await download(name, signal)
  const copy = cache && response.clone()
  const value = await decode(response)
  if (copy) await cache.put(url, copy).catch(() => {})
  return value
}

async function load(signal: AbortSignal, attempt: number) {
  const [driver, library, sysroot, modules] = await Promise.all([
    import(/* @vite-ignore */ asset('driver.js') + '&attempt=' + attempt),
    download('library.json', signal).then(r => r.json() as Promise<Record<string, string>>),
    cached('sysroot.tar', signal, async r => {
      const bytes = await r.arrayBuffer()
      if (bytes.byteLength !== 9297920) throw Error('Incomplete sysroot download')
      return bytes
    }),
    Promise.all(['clang', 'lld', 'memfs'].map(async name =>
      [name, await cached(name + '.wasm', signal, r => WebAssembly.compileStreaming(r))] as const)),
  ])
  return { Driver: driver.default, library, sysroot, modules: Object.fromEntries(modules) }
}

let pending: ReturnType<typeof load> | undefined
let attempt = 0
export function preload() {
  if (pending) return pending
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout>
  // Dynamic imports and CacheStorage cannot be aborted. Race the entire load,
  // then use a fresh module URL on retry to bypass a stalled or failed import.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error('Compiler download timed out. Run to retry.')), 90_000)
  })
  pending = Promise.race([load(controller.signal, ++attempt), deadline])
    .catch(error => {
      pending = undefined
      controller.abort(error)
      throw error
    })
    .finally(() => clearTimeout(timer))
  return pending
}

export async function compile(source: string): Promise<Uint8Array<ArrayBuffer>> {
  const { Driver, library, sysroot, modules } = await preload()
  let diagnostics = ''
  const api = new Driver({
    compileStreaming: async (name: string) => modules[name],
    readBuffer: async () => sysroot,
    hostWrite: (text: string) => { if (diagnostics.length < 32768) diagnostics += text },
  })
  api.hostLog = () => {}
  api.hostLogAsync = (_: string, promise: Promise<unknown>) => promise
  await api.ready
  for (const [path, data] of Object.entries(library)) {
    api.memfs.addFile(path, Uint8Array.from(atob(data), c => c.charCodeAt(0)))
  }
  const contents = new TextEncoder().encode('#line 1 "sketch.ino"\n' + source + '\n')
  api.memfs.addFile('main.cpp', contents)
  try {
    await api.run(modules.clang, 'clang', '-cc1', '-emit-obj',
      ...api.clangCommonArgs.filter((arg: string) => arg !== '-fcolor-diagnostics'),
      '-std=c++14', '-fno-threadsafe-statics', '-O0', '-o', 'main.o', '-x', 'c++', 'main.cpp')
    await api.run(modules.lld, 'wasm-ld', '--no-threads', '--max-memory=33554432',
      '-z', 'stack-size=1048576', '-Llib/wasm32-wasi', 'lib/wasm32-wasi/crt1.o',
      'main.o', 'SmoothPath.o', 'SmoothPathPlanning.o', '-lc', '-lc++', '-lc++abi', '-o', 'main.wasm')
  } catch (error) {
    throw Error(diagnostics.replace(/\x1b\[[0-9;]*m/g, '').trim() || String(error))
  }
  return api.memfs.getFileContents('main.wasm').slice()
}

// Keep the compiler filesystem and the upstream browser/canvas imports out of user code.
export async function execute(source: string, print: (text: string) => void, onStart?: () => void): Promise<void> {
  const bytes = await compile(source)
  const decoder = new TextDecoder()
  let remaining = 8 * 1024 * 1024
  let memory: WebAssembly.Memory
  const empty = (count: number, size: number) => {
    const view = new DataView(memory.buffer)
    view.setUint32(count, 0, true)
    view.setUint32(size, 0, true)
    return 0
  }
  const exit = Error('exit')
  const { instance } = await WebAssembly.instantiate(bytes, { wasi_unstable: {
    fd_prestat_get: () => 8, fd_prestat_dir_name: () => 8,
    environ_sizes_get: empty, environ_get: () => 0,
    args_sizes_get: empty, args_get: () => 0,
    fd_fdstat_get: () => 8, fd_close: () => 8, fd_seek: () => 8,
    proc_exit(code: number) { throw code ? Error('Program exited with code ' + code) : exit },
    fd_write(fd: number, iov: number, count: number, written: number) {
      if (fd !== 1 && fd !== 2) return 8
      const view = new DataView(memory.buffer)
      let total = 0
      for (let i = 0; i < count; i++, iov += 8) {
        const ptr = view.getUint32(iov, true)
        const length = view.getUint32(iov + 4, true)
        if ((remaining -= length) < 0) throw Error('Output exceeded 8 MiB')
        print(decoder.decode(new Uint8Array(memory.buffer, ptr, length), { stream: true }))
        total += length
      }
      view.setUint32(written, total, true)
      return 0
    },
  } })
  memory = instance.exports.memory as WebAssembly.Memory
  onStart?.()
  try {
    (instance.exports._start as () => void)()
  } catch (error) {
    if (error !== exit) throw error
  }
}
