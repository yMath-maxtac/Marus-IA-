import {providers, promptFor} from './flow.js'

// Quantias inteiras em bilionésimos de dólar. 1.000 unidades/token = US$ 1 por milhão.
export const USD = 1_000_000_000
export const ratesDate = '2026-12-21'
export const defaults = Object.freeze({perFlow:100_000_000, daily:1_000_000_000})
const catalog = {
  openai: {'gpt-5.4-mini':{input:750, output:4500, cached:75}},
  anthropic: {'claude-haiku-5-5':{input:100, output:500, cached:10, short:125, long:200}},
  google: {'gemini-3.5-flash-lite':{input:300, output:2500, cached:30}}
}
export function priceFor(provider,model){
  if (!Object.hasOwn(catalog,provider)) return null
  const rows=catalog[provider]
  return Object.hasOwn(rows,model) ? rows[model] : null
}
export function usd(n,precision=5){
  if(n==null || !Number.isFinite(n))return 'Sem tarifa'
  const amount=n/USD
  if(amount>0 && amount<10**-precision)return '< '+usd(Math.round(USD*10**-precision),precision)
  return 'US$ '+amount.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:precision})
}
export function parseBudget(value){
  if(!/^\d{1,4}(?:[.,]\d{1,6})?$/.test(String(value)))throw Error('Use um valor de 0 a 9999,999999 em dólares.')
  return Math.round(Number(String(value).replace(',','.'))*USD)
}

export function priceUsage(id,model,usage){
  const p=priceFor(id,model)
  if(!p || !usage) return null
  const {input,output,cached=0,short=0,long=0}=usage
  if(![input,output,cached,short,long].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10_000_000) ||
     cached+short+long>input || ((short||long)&&id!=='anthropic'))return null
  const tier=(id==='anthropic'&&input>100000)?5:1
  const sum=(input-cached-short-long)*p.input+cached*p.cached+short*(p.short||0)+long*(p.long||0)+output*p.output
  return sum*tier
}
export function normalizeUsage(id,data){
  const u=id==='google'?data?.usageMetadata:data?.usage
  if(!u)return null
  let result
  if(id==='openai'){
    result={input:u.input_tokens,output:u.output_tokens,cached:u.input_tokens_details?.cached_tokens??0}
  }else if(id==='anthropic'){
    const cached=u.cache_read_input_tokens??0
    const long=u.cache_creation?.ephemeral_1h_input_tokens??0
    const write=u.cache_creation_input_tokens??((u.cache_creation?.ephemeral_5m_input_tokens??0)+long)
    if(![cached,long,write].every(Number.isSafeInteger))return null
    result={input:u.input_tokens+cached+write,output:u.output_tokens,cached,long,short:write-long}
  }else if(id==='google'){
    // Os tokens de raciocínio são faturados como saída e não fazem parte dos candidatos.
    const thoughts=u.thoughtsTokenCount??0, tools=u.toolUsePromptTokenCount??0
    if(![thoughts,tools].every(n=>Number.isSafeInteger(n)&&n>=0))return null
    result={input:u.promptTokenCount+tools,output:u.candidatesTokenCount+thoughts,cached:u.cachedContentTokenCount??0}
  }else return null
  return priceUsage(id,providers[id].model,result)===null ? null : result
}
const bytes=text=>new TextEncoder().encode(text).length
export function forecast(task,team,models,limit){
  const reference=[]
  const steps=team.map((id,i)=>{
    // O texto que cada IA ainda vai devolver é desconhecido.
    const fixed=bytes(promptFor(task,reference))-i
    const input=Math.ceil(fixed/3)+48+Math.ceil(i*limit*1.25)
    const cost=priceUsage(id,models[i],{input,output:limit})
    reference.push('x')
    return {id,model:models[i],input,output:limit,cost}
  })
  const total=steps.some(s=>s.cost===null)?null:steps.reduce((sum,s)=>sum+s.cost,0)
  return {steps,total}
}
export function reserveFor(id,model,prompt,limit){
  // Margem preventiva para a chamada imediata. Não é uma contagem exata do tokenizador.
  return priceUsage(id,model,{input:bytes(prompt)+128,output:limit})
}
