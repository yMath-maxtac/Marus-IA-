import {providers, defaultTeam, MAX_REPLY} from '../web/flow.js'

import {parseBudget,defaults,normalizeUsage,ratesDate} from '../web/costs.js'

const codes={openai:'OPENAI', anthropic:'ANTHROPIC', google:'GEMINI'}
export function configuration(env) {
  const result={}
  for (const id of defaultTeam) {
    const label=codes[id]
    const model=env[label+'_MODEL']?.trim() || providers[id].model
    const isCredential=/^(sk-|AIza|ghp_|github_pat_)/.test(model) || Object.values(codes).some(name=>env[name+'_API_KEY']?.trim()===model)
    if(isCredential || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(model)) throw Error('Revise '+label+'_MODEL no arquivo .env.')
    result[id]={key:env[label+'_API_KEY']?.trim()||'', model}
  }
  const limit=Number(env.MARUS_OUTPUT_TOKENS||2400)
  if(!Number.isInteger(limit)||limit<256||limit>8192) throw Error('MARUS_OUTPUT_TOKENS deve ficar entre 256 e 8192.')
  const budget={
    perFlow:env.MARUS_FLOW_USD ? parseBudget(env.MARUS_FLOW_USD) : defaults.perFlow,
    daily:env.MARUS_DAILY_USD ? parseBudget(env.MARUS_DAILY_USD) : defaults.daily
  }
  return {providers:result,limit,budget,ratesDate}
}
export function publicConfig(config) {
  return {limit:config.limit,budget:config.budget,ratesDate,providers:Object.fromEntries(defaultTeam.map(id=>[id,{
    configured:!!config.providers[id].key, model:config.providers[id].model
  }]))}
}

const urls={
  openai:'https://api.openai.com/v1/responses',
  anthropic:'https://api.anthropic.com/v1/messages',
  google:'https://generativelanguage.googleapis.com/v1beta/models/'
}
function buildRequest(id,{key,model},prompt,limit) {
  const headers={'Content-Type':'application/json'}
  const url=urls[id]
  switch (id) {
    case 'openai': return {url,headers:{...headers,Authorization:'Bearer '+key},body:{model,input:prompt,max_output_tokens:limit,store:false}}
    case 'anthropic': return {url,headers:{...headers,'x-api-key':key,'anthropic-version':'2026-10-21'},body:{model,max_tokens:limit,messages:[{role:'user',content:prompt}]}}
    case 'google': return {url:url+encodeURIComponent(model)+':generateContent',headers:{...headers,'x-goog-api-key':key},body:{
      contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:limit}
    }}
    default: throw Error('Serviço desconhecido.')
  }
}
function extractText(id,json) {
  let parts=[], incomplete=false
  if (id==='openai') {
    parts=json.output?.filter(item=>item.type==='message' && item.role==='assistant').flatMap(item=>item.content||[]).filter(p=>p.type==='output_text')||[]
    incomplete=json.status!=='completed'
  } else if(id==='anthropic') {
    parts=json.content?.filter(p=>p.type==='text')||[]
    incomplete=!['end_turn','stop_sequence'].includes(json.stop_reason)
  } else {
    const choice=json.candidates?.[0]
    parts=choice?.content?.parts?.filter(p=>!p.thought)||[]
    incomplete=choice?.finishReason!=='STOP'
  }
  const value=parts.map(p=>typeof p.text==='string'?p.text:'').join('\n').trim()
  if(!value || incomplete || value.length>MAX_REPLY) return null
  return value
}

function failure(code) {
  if([401,403].includes(code)) return 'Confira a chave, as permissões e o acesso ao modelo.'
  if(code===429) return 'Verifique a cota, os créditos e os limites de uso.'
  if(code===400 || code===404) return 'Confira o modelo e os parâmetros disponíveis na sua conta.'
  return 'O serviço não conseguiu atender à solicitação.'
}
export async function ask(id,prompt,config,signal,request=fetch) {
  const entry=config.providers[id]
  if(!entry?.key) throw Error('Falta a chave da API.')
  const {url,headers,body}=buildRequest(id,entry,prompt,config.limit)
  const timeout=AbortSignal.timeout(150000)
  const combined=AbortSignal.any([signal,timeout])
  let result, value, usage
  try {
    result=await request(url,{method:'POST',body:JSON.stringify(body),headers,signal:combined,redirect:'error'})
    if(result.ok){
      const data=await result.json()
      usage=normalizeUsage(id,data)
      value=extractText(id,data)
    }
  } catch {
    // Conteúdo do erro de rede ou do provedor pode conter segredos.
    if(signal.aborted) throw Error('Execução cancelada.')
    if(timeout.aborted) throw Error('O tempo de resposta passou de 150 s. Confira o uso antes de tentar novamente.')
    throw Error('Falha de conexão ou resposta inválida. Confira a rede e o uso antes de tentar novamente.')
  }
  if(!result.ok) throw Error('HTTP '+result.status+'. '+failure(result.status))
  if(!value){
    const error=Error('Resposta ausente, bloqueada, incompleta ou muito longa. Revise o pedido e o limite de saída.')
    error.usage=usage
    throw error
  }
  return {text:value,usage}
}
