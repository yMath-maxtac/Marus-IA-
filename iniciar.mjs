import {existsSync, mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {configuration} from './src/providers.mjs'
import {Queue} from './src/queue.mjs'
import {createMarus} from './src/server.mjs'

process.umask(0o077)
const root=fileURLToPath(new URL('.',import.meta.url))
const container=process.argv.includes('--container')
if(!container && !process.env.MARUS_DATA_DIR && existsSync(join(root,'.env'))) process.loadEnvFile(join(root,'.env'))
const port=Number(process.env.MARUS_PORT||4411)
if(!Number.isInteger(port)||port<1024||port>65535) throw Error('Revise MARUS_PORT.')
const config=configuration(process.env)
const dir=process.env.MARUS_DATA_DIR||join(root,'.marus')
mkdirSync(dir,{recursive:true,mode:0o700})
let queue
// Abre a base depois de obter a porta exclusiva da instância.
const server=createMarus(()=>queue)
server.on('error',()=>{console.error('Não foi possível iniciar. Confira se o Marus já está em execução.');process.exitCode=1})
// A interface de rede interna é necessária somente no contêiner isolado do Compose.
if(container && !existsSync('/.dockerenv')) throw Error('A opção --container é reservada ao Docker.')
server.listen(port,container?'0.0.0.0':'127.0.0.1',()=>{
  queue=new Queue(join(dir,'jobs.sqlite'),config)
  console.log('\n  Marus AI  •  Acesse http://127.0.0.1:'+port+' no navegador.\n  A fila funciona enquanto o servidor estiver ativo.\n')
  setInterval(()=>queue.cycle().catch(()=>{console.error('Falha no armazenamento da fila. Reinicie o Marus.');process.exit(1)}),800)
})
