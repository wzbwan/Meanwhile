import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
const mode = process.argv[2]
const python = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python'
const apiPort = process.env.API_PORT || '8121'
if (!existsSync(python)) throw Error('请先根据 README 创建项目虚拟环境 .venv')
const children = []
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const proc of children) proc.kill('SIGTERM')
  process.exitCode = code
}
function run(cmd, args) {
  const proc = spawn(cmd, args, { stdio: 'inherit' })
  children.push(proc)
  proc.on('error', (err) => {
    console.error(err)
    stop(1)
  })
  proc.on('exit', (code) => stop(code ?? 1))
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(0))
run(python, ['-m', 'uvicorn', 'api.main:app', '--host', '127.0.0.1', '--port', apiPort])
for (let i = 0; i < 300 && !stopping; i++) {
  const response = await fetch('http://127.0.0.1:' + apiPort + '/health').catch(() => null)
  if (response?.ok && (await response.json()).app === 'meanwhile') {
    run(process.execPath, [
      'node_modules/next/dist/bin/next',
      mode,
      '--hostname',
      '127.0.0.1',
      '--port',
      process.env.PORT || '3000',
      ...process.argv.slice(3),
    ])
    break
  }
  await new Promise((resolve) => setTimeout(resolve, 200))
}
if (children.length < 2) stop(1)
