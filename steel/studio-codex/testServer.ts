import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

export default async function setup() {
  const server = await createServer({ configFile: fileURLToPath(new URL('./vite.config.ts', import.meta.url)),
    server: { host:'127.0.0.1', port:5198, strictPort:true } })
  await server.listen()
  return async () => { await server.close() }
}
