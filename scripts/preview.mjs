import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const files = new Map([
  ['/', ['index.html', 'text/html']], ['/index.html', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']], ['/app.js', ['app.js', 'text/javascript']],
  ['/model.js', ['model.js', 'text/javascript']], ['/data.json', ['data.json', 'application/json']],
  ['/history.json', ['history.json', 'application/json']],
])
const port = Number(process.env.RADAR_PORT ?? 4173)
createServer(async (request, response) => {
  const entry = files.get(new URL(request.url, 'http://localhost').pathname)
  if (!entry) {
    response.writeHead(404).end()
    return
  }
  try {
    const data = await readFile(new URL(`../dist/${entry[0]}`, import.meta.url))
    response.writeHead(200, { 'Content-Type': `${entry[1]}; charset=utf-8` }).end(data)
  } catch {
    response.writeHead(503).end('Run npm run build before previewing.')
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
