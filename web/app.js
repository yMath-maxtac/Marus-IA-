import {forecast, usd, priceFor} from './costs.js'
import {icon as ic} from './icons.js'
import {validateTask,defaultTeam,providers as P,roles,samples,example,promptFor,MAX_TASK,MAX_REPLY} from './flow.js'

const local=document.documentElement.dataset.local==='yes'
const $=selector=>document.querySelector(selector)
const root=$('main'),dialog=$('#dialog')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const date=ms=>new Date(ms).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})
const uid=()=>crypto.randomUUID()
function guardPaste(event){
  const value=event.clipboardData?.getData('text/plain')
  const input=event.currentTarget
  if(value && value.length+input.value.length-(input.selectionEnd-input.selectionStart)>input.maxLength){
    event.preventDefault()
    toast('O texto ultrapassa '+input.maxLength.toLocaleString('pt-BR')+' caracteres. Resuma antes de colar.',true)
  }
}
const situations={pending:'Na fila',running:'Em execução',manual:'Em andamento',done:'Concluído',error:'Interrompido',cancelled:'Cancelado'}
const modes={manual:'Manual',sample:'Demonstração',api:'Automático'}
let config,timeout,observer,toastTimer,revision=0
let unavailable=false
function load(key,fallback){
  try{
    const value=JSON.parse(localStorage.getItem('marus01.'+key))
    if(key==='draft' && value && typeof value.task==='string' && value.task.length<=MAX_TASK && ['manual','api'].includes(value.mode)){
      validateTask('rascunho',value.team)
      return value
    }
    if(key==='jobs' && Array.isArray(value)){
      return value.filter(job=>{
        try{validateTask(job.task,job.team)}catch{return false}
        return typeof job.id==='string' && /^[a-f0-9-]{36}$/.test(job.id) && Number.isSafeInteger(job.created)
          && ['manual','sample'].includes(job.mode) && ['manual','done'].includes(job.status)
          && Array.isArray(job.replies) && job.replies.every(t=>typeof t==='string'&&t.trim()&&t.length<=MAX_REPLY)
          && (job.status==='done'?job.replies.length===3:job.replies.length<3)
      })
    }
    return fallback
  }
  catch{return fallback}
}
function save(key,value){
  try{localStorage.setItem('marus01.'+key,JSON.stringify(value));return true}
  catch{toast('O navegador não salvou os dados. Libere espaço ou habilite o armazenamento.',true);return false}
}
const draft=load('draft',{task:'',team:[...defaultTeam],mode:'manual'})
if(!local) draft.mode='manual'
function toast(msg,bad=false){
  const el=$('#toast');el.textContent=msg;el.className=bad?'bad':'';el.hidden=false
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4100)
}
function modal(title,body){
  dialog.innerHTML='<div class="spread"><h2 id="modalTitle">'+esc(title)+'</h2><button class="flat square" id="close" aria-label="Fechar">'+ic('X')+'</button></div>'+body
  $('#close').onclick=()=>dialog.close()
  dialog.showModal()
}
dialog.addEventListener('click',e=>{
  if(e.target!==dialog) return
  const rect=dialog.getBoundingClientRect()
  if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close()
})
const btn=(id,icon,label,cls='')=>'<button type="button" id="'+id+'" class="'+cls+'">'+ic(icon)+esc(label)+'</button>'
const ext=(url,label)=>'<a class="btn" href="'+url+'" target="_blank" rel="noopener noreferrer">'+esc(label)+ic('ExternalLink',16)+'</a>'
const homeBtn='<a class="btn primary" href="#inicio">'+ic('Plus')+'Novo fluxo</a>'
function select(id,values,chosen,label) {
  return '<div class="pick"><select id="'+id+'" aria-label="'+esc(label)+'">'+values.map(([value,text])=>'<option value="'+value+'" '+(chosen===value?'selected':'')+'>'+esc(text)+'</option>').join('')+'</select>'+ic('ChevronDown',16)+'</div>'
}
function badge(status){return '<span class="pill '+status+'">'+(situations[status]||'')+'</span>'}
async function api(route,method='GET',body){
  if(!local) throw Error('Abra o aplicativo no computador para acessar a fila.')
  let r
  try{r=await fetch('/api/'+route,{method,headers:{'X-Marus':'1','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(7000)})}
  catch{throw Error('Sem conexão com o Marus. Verifique o terminal e consulte o histórico antes de repetir.')}
  const obj=await r.json()
  if(!r.ok) throw Error(obj.error||'Falha ao abrir os dados.')
  return obj
}
function mini(p){return '<span class="emblem mini '+p+'"><img alt="" src="./'+p+'.png"></span>'}
const color={openai:'87,233,200',anthropic:'245,147,104',google:'117,153,255'}
function diagram(team,step=-1){
  const edit=step<0
  const connector=i=>'<span aria-hidden="true" class="linkline '+(i?'second':'')+'" style="--from:'+color[team[i]]+';--to:'+color[team[i+1]]+'"><i></i></span>'
  return `<section class="panel graph" aria-label="Fluxo de trabalho">
    <canvas aria-hidden="true"></canvas>
    <div class="spread"><h2>${ic('Workflow',19)}Equipe de IAs</h2>${edit?btn('edit','SlidersHorizontal','Configurar','flat small'):'<small>'+step+' de 3 concluídas</small>'}</div>
    <div class="agents">${connector(0)+connector(1)}${team.map((id,i)=>{
      const inside='<img src="./'+id+'.png" alt="">'
      return '<div class="agent">'+(edit?'<button class="emblem '+id+'" data-edit="'+i+'" aria-label="Configurar '+roles[i]+' com '+P[id].name+'">'+inside+'</button>':
        '<span class="emblem '+id+' '+(i===step?'active':i>step?'upcoming':'')+'">'+inside+(i<step?'<span class="tick">'+ic('Check',16)+'</span>':'')+'</span>')+
        '<strong>'+P[id].name+'</strong><small>'+roles[i]+'</small></div>'
    }).join('')}</div></section>`
}
// Faixas de pontos e linhas nas bordas, desenhadas no tamanho real do painel.
function draw(){
  observer?.disconnect()
  const canvas=$('.graph canvas')
  if(!canvas)return
  observer=new ResizeObserver(()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio||1)
    canvas.width=w*d;canvas.height=h*d
    const c=canvas.getContext('2d');c.scale(d,d)
    const mini=w<600
    for(let j=0;j<2;j++){
      c.save()
      if(j){c.translate(w,0);c.scale(-1,1)}
      const span=w*(mini ? .38 : .45),tone=j?'100,140,255':'43,223,189'
      const grad=c.createLinearGradient(0,0,span,0)
      grad.addColorStop(0,'rgba('+tone+ (mini?',.22)':',.40)'));grad.addColorStop(.45,'rgba('+tone+ (mini?',.065)':',.13)'));grad.addColorStop(1,'rgba('+tone+',0)')
      c.strokeStyle=grad;c.lineWidth=.8
      for(let k=0;k<37;k++){
        const v=k/36
        c.beginPath()
        for(let x=0;x<span;x+=2){
          const u=x/span
          const y=h*((mini ? .49 : .50)+v*.26+u*.28+.12*Math.sin(7*u+v*3.2+j*.7)-.21*Math.sin(11*u-1.5*v+j*.3)*Math.exp(-u*2.1))
          if(!x)c.moveTo(0,y);else c.lineTo(x,y)
        }
        c.stroke()
      }
      c.restore()
    }
  })
  observer.observe(canvas)
}
function editTeam(focus=0){
  let team=[...draft.team]
  modal('Configurar equipe','<div class="stack"><p>Escolha quem recebe cada etapa. Você pode usar a mesma IA mais de uma vez.</p>'+
    roles.map((r,i)=>'<div class="formrow"><span id="face'+i+'">'+mini(team[i])+'</span><b>'+r+'</b>'+select('sel'+i,defaultTeam.map(p=>[p,P[p].name]),team[i],r)+'</div>').join('')+
    '<div class="actions">'+btn('reset','RotateCcw','Restaurar','flat')+btn('apply','Check','Salvar equipe','primary')+'</div></div>')
  team.forEach((_,i)=>$('#sel'+i).onchange=e=>{team[i]=e.target.value;$('#face'+i).innerHTML=mini(team[i])})
  $('#sel'+focus).focus()
  $('#reset').onclick=()=>{defaultTeam.forEach((v,i)=>{$('#sel'+i).value=v;$('#sel'+i).dispatchEvent(new Event('change'))})}
  $('#apply').onclick=()=>{draft.team=team;save('draft',draft);dialog.close();home()}
}
function updateDraft(task){
  draft.task=task
  $('#task').value=task
  $('#count').textContent=task.length.toLocaleString('pt-BR')+' / 6.000'
  save('draft',draft)
}
function scheduleFields(){
  return '<label class="stack">Data e hora de início<input type="datetime-local" id="when"></label><p>Deixe em branco para começar agora. O horário segue seu dispositivo. Mantenha o servidor ativo até a conclusão.</p>'
}
function costReport(job){
  if(job.mode!=='api')return ''
  const charges=job.charges||[]
  const total=charges.reduce((r,j)=>r+j.amount,0)
  const held=charges.some(c=>c.state==='held')
  return '<details><summary>Custos deste fluxo · '+(charges.length?usd(total,6):'sem registros')+'</summary>'+
    '<div class="stack lower">'+charges.map(c=>'<div class="spread wrap"><span>'+roles[c.step]+' · '+esc(P[c.provider].name)+
    '<br><small>'+(c.state==='held'?'Reserva sem confirmação':c.input+' entrada · '+c.output+' saída · '+c.cached+' em cache')+
    '</small></span><b>'+usd(c.amount,6)+'</b></div>').join('')+
    (held?'<div class="callout warn">Há chamadas sem consumo confirmado. A reserva continua contando no saldo de hoje se tiver sido feita no mesmo dia UTC.</div>':'')+
    '<small>Valor de referência pelas tarifas da API. Confira a fatura do provedor.</small></div></details>'
}
function proposal(estimate){
  const warning=estimate===null || estimate>config.budget.perFlow || estimate>config.budget.daily
  return '<div class="callout '+(warning?'warn':'')+'"><strong>Estimativa de API · '+usd(estimate)+'</strong><br>'+
   'Limites de '+usd(config.budget.perFlow)+' por fluxo e '+usd(config.budget.daily)+' por dia (UTC). '+
   (estimate===null?'Selecione um modelo com tarifa cadastrada.':warning?'Ajuste os limites ou a equipe antes de enviar.':'O custo real varia com os tokens usados. A fila verifica o saldo antes de cada chamada.')+'</div>'
}
function balance(ledger){
  const available=Math.max(0,config.budget.daily-ledger.spent)
  return '<section class="panel space stack"><div class="spread wrap"><h2>Consumo do servidor</h2><small>'+esc(ledger.day)+' · UTC</small></div>'+
    '<div class="figures"><div><small>Uso calculado</small><strong>'+usd(ledger.spent-ledger.held)+'</strong></div>'+
    '<div><small>Em reserva</small><strong>'+usd(ledger.held)+'</strong></div>'+
    '<div><small>Saldo preventivo</small><strong>'+usd(available)+'</strong></div></div>'+
    '<progress aria-label="Fração do orçamento diário usada" max="'+Math.max(1,config.budget.daily)+'" value="'+Math.min(ledger.spent,config.budget.daily)+'"></progress>'+
    ledger.rows.map(r=>'<div class="spread wrap"><span>'+esc(P[r.provider].name)+' · '+r.calls+' chamada(s)</span><small>'+r.input+' entrada · '+r.output+' saída</small><b>'+usd(r.amount,6)+'</b></div>').join('')+
    '<small>Orçamento de '+usd(config.budget.daily)+' por dia e '+usd(config.budget.perFlow)+' por fluxo. Ajuste em .env e reinicie o servidor. As reservas sem confirmação ficam no controle do dia.</small></section>'
}
function simulator(ledger){
  const models=draft.team.map(id=>config?.providers[id].model??P[id].model)
  const limit=config?.limit??2400
  root.innerHTML=`<div class="titlebar"><h1>Custos de API</h1><a href="#inicio" class="btn">${ic('SquarePen')}Editar fluxo</a></div>
  <div class="stack">
    ${ledger?balance(ledger):''}
    <div class="budgetcols">
      <section class="panel space stack">
        <div class="spread wrap"><h2>Simular um fluxo</h2><small>Sem chamadas de API</small></div>
        <label for="estimateText">Tarefa</label>
        <textarea rows="5" id="estimateText" maxlength="${MAX_TASK}"></textarea>
        <div class="spread wrap"><label for="tokenRange">Tokens de saída por etapa</label><output id="tok" for="tokenRange"></output></div>
        <input type="range" min="256" max="8192" step="1" value="${limit}" id="tokenRange">
        <div class="spread wrap"><label for="nflows">Fluxos por dia</label><input type="number" min="1" max="1000" step="1" id="nflows" value="1"></div>
        <small>O simulador usa a equipe do editor. Os ajustes feitos aqui não alteram a tarefa nem os limites da fila.</small>
      </section>
      <section class="panel space stack quote">
        <h2>Estimativa por fluxo</h2>
        <div id="quote" aria-live="polite"></div>
        <div class="meter" id="parts" aria-hidden="true"></div>
        <div id="expenses" class="stack"></div>
        <hr><div id="daily" class="spread wrap"></div><div id="monthly" class="spread wrap"></div>
      </section>
    </div>
    <section class="panel space stack">
      <h2>Como calculamos</h2>
      <p>A simulação aproxima os tokens do pedido pelo tamanho do texto e inclui as respostas anteriores. O consumo real depende do modelo, do cache e da conta.</p>
      <details><summary>Tarifas de texto em 21/12/2026</summary>
        <p>Valores em dólares por milhão de tokens no plano pago padrão. Abra a documentação de cada modelo para conferir as condições atuais.</p>
        <div class="stack lower">${defaultTeam.map((id,i)=>{
          const p=priceFor(id,P[id].model)
          const url=['https://developers.openai.com/api/docs/models/gpt-5.4-mini','https://platform.claude.com/docs/en/models/haiku-5-5/overview','https://aistudio.google.com/docs/models/gemini-3.5-flash-lite'][i]
          return '<div class="spread wrap"><a href="'+url+'" target="_blank" rel="noopener noreferrer">'+esc(P[id].model)+'</a><small>Entrada '+usd(p.input*1e6)+' · Saída '+usd(p.output*1e6)+'</small></div>'
        }).join('')}</div>
        <p>Claude Haiku 5.5 usa tarifa maior acima de 100 mil tokens de entrada. Créditos, impostos, descontos e despesas do servidor ficam fora da simulação.</p>
      </details>
    </section>
  </div>`
  const t=$('#estimateText'),tokens=$('#tokenRange'),count=$('#nflows')
  t.value=draft.task||samples[0].task
  t.onpaste=guardPaste
  const run=()=>{
    const result=forecast(t.value,draft.team,models,Number(tokens.value))
    const n=Number(count.value),total=result.total
    $('#tok').textContent=Number(tokens.value).toLocaleString('pt-BR')
    $('#quote').textContent=usd(total)
    $('#parts').innerHTML=total?result.steps.map(s=>'<span class="'+s.id+'" style="width:'+s.cost/total*100+'%"></span>').join(''):''
    $('#expenses').innerHTML=result.steps.map((s,i)=>'<div class="spread costrow">'+mini(s.id)+
      '<div><strong>'+roles[i]+'</strong><small>'+esc(s.model)+'</small><small>~'+s.input+' entrada · '+s.output+' saída</small></div><b>'+usd(s.cost,6)+'</b></div>').join('')
    $('#daily').innerHTML='<span>Por dia</span><strong>'+(n<1||!count.validity.valid?'Use de 1 a 1.000':usd(total===null?null:total*n))+'</strong>'
    $('#monthly').innerHTML='<span>Em 30 dias</span><strong>'+(n<1||!count.validity.valid?'—':usd(total===null?null:total*n*30))+'</strong>'
  }
  for(const field of [t,tokens,count])field.oninput=run
  run()
}

function home(){
  root.innerHTML=`<div class="titlebar"><h1>Novo fluxo</h1>${btn('sample','CirclePlay','Ver demonstração','secondary')}</div>
    ${diagram(draft.team)}
    <div class="grid">
      <section class="panel space composer"><div class="spread"><h2><label for="task">Sua tarefa</label></h2>
        ${select('mode',[['manual','Modo manual'],['api','Automático']],draft.mode,'Modo de execução')}</div>
        <div class="entry"><textarea id="task" rows="5" maxlength="${MAX_TASK}" placeholder="Descreva o que você quer que as IAs façam juntas…" aria-describedby="count"></textarea><span id="count" class="counter"></span></div>
        <input type="file" hidden id="file" accept=".txt,.md,text/plain,text/markdown">
        <div class="foot">${btn('attach','Paperclip','Anexar texto','flat')}${btn('run','Play','Iniciar fluxo','primary')}</div>
      </section>
      <section class="panel space templates"><h2>${ic('Layers',19)}Modelos de tarefa</h2><div class="stack">
        ${samples.map((s,i)=>'<button type="button" data-model="'+i+'" class="template"><span class="stamp c'+i+'">'+ic(s.icon,22)+'</span><span>'+s.title+'<small>'+s.desc+'</small></span>'+ic('Plus')+'</button>').join('')}
      </div></section>
    </div>
    <div id="notice" class="note lower"></div>`
  draw()
  $('#edit').onclick=()=>editTeam()
  root.querySelectorAll('[data-edit]').forEach(el=>el.onclick=()=>editTeam(Number(el.dataset.edit)))
  $('#sample').onclick=demo
  const ta=$('#task')
  updateDraft(draft.task)
  ta.onpaste=guardPaste
  ta.oninput=()=>updateDraft(ta.value)
  ta.onkeydown=e=>{if(e.key==='Enter' && (e.metaKey||e.ctrlKey)) $('#run').click()}
  $('#attach').onclick=()=>$('#file').click()
  $('#file').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    if(f.size>24000||!(/\.(txt|md)$/i.test(f.name))) return toast('Escolha um arquivo .txt ou .md de até 6.000 caracteres.',true)
    try{
      const text=(await f.text()).trim()
      if(!text||text.includes('\0')) return toast('Escolha um arquivo de texto não vazio.',true)
      const next=[draft.task.trim(),text].filter(Boolean).join('\n\n')
      if(next.length>MAX_TASK) return toast('Texto e tarefa juntos passam de 6.000 caracteres.',true)
      if(!ta.isConnected)return
      updateDraft(next);ta.focus();toast('Texto incorporado à tarefa.')
    }catch{toast('Não consegui ler o arquivo.',true)}
  }
  root.querySelectorAll('[data-model]').forEach(el=>el.onclick=()=>{
    const choose=()=>{updateDraft(samples[Number(el.dataset.model)].task);ta.focus()}
    if(draft.task.trim()&&!samples.some(s=>s.task===draft.task)){
      modal('Substituir tarefa?','<div class="stack"><p>O modelo vai substituir o texto que você escreveu.</p><div class="actions">'+btn('keep','X','Manter','flat')+btn('replace','Check','Substituir','primary')+'</div></div>')
      $('#keep').onclick=()=>dialog.close();$('#replace').onclick=()=>{dialog.close();choose()}
    }else choose()
  })
  const sync=()=>{
    const auto=draft.mode==='api'
    $('#notice').innerHTML=ic(auto?'Server':'Lock',16)+(auto?'O servidor executa até três chamadas de API. O uso pode gerar custos.':'No modo manual, você copia os pedidos e cola as respostas. O histórico fica neste navegador.')
    $('#run').innerHTML=ic(auto?'CalendarClock':'Play')+(auto?'Revisar e agendar':'Iniciar fluxo')
  }
  $('#mode').onchange=e=>{
    if(e.target.value==='api'&&!local){e.target.value='manual';return showLocal()}
    draft.mode=e.target.value;save('draft',draft);sync()
  }
  sync()
  $('#run').onclick=()=>{
    if(!draft.task.trim()){ta.focus();toast('Escreva uma tarefa ou escolha um modelo.',true);return}
    if(draft.mode==='api')return schedule(false)
    const job={id:uid(),task:draft.task.trim(),created:Date.now(),team:[...draft.team],mode:'manual',status:'manual',replies:[],input:''}
    if(storeJob(job)) {updateDraft('');location.hash='fluxo/'+job.id}
  }
}
function storeJob(job){
  const jobs=load('jobs',[])
  const index=jobs.findIndex(j=>j.id===job.id)
  if(index!==-1)jobs[index]=job
  else jobs.unshift(job)
  return save('jobs',jobs)
}
function demo(){
  const job={id:uid(),task:samples[0].task,team:[...defaultTeam],mode:'sample',created:Date.now(),replies:example,status:'done'}
  if(storeJob(job)) location.hash='fluxo/'+job.id
}
function showLocal(){
  modal('Modo automático','<div class="stack"><p>A automação usa o servidor do projeto. Ele pode rodar no seu computador ou em um servidor na nuvem. As chaves ficam na instalação que você controla.</p>'+
    '<div class="callout">Neste painel, use o modo manual com suas contas ou abra a demonstração com respostas de exemplo.</div><div class="actions">'+btn('toSetup','Plug','Ver integrações')+btn('ok','Check','Continuar aqui','primary')+'</div></div>')
  $('#toSetup').onclick=()=>{dialog.close();location.hash='integracoes'};$('#ok').onclick=()=>dialog.close()
}
async function schedule(simulate){
  const team=simulate?defaultTeam:draft.team
  if(!simulate){
    try{config=await api('config')}catch(e){return toast(e.message,true)}
    const missing=[...new Set(team)].filter(id=>!config.providers[id].configured)
    if(missing.length){
      modal('Configure as APIs','<div class="stack"><p>Faltam chaves de '+missing.map(id=>P[id].company).join(', ')+'. Você pode trocar a equipe ou usar o modo manual.</p><a class="btn primary" id="keys" href="#integracoes">Ver integrações</a></div>')
      $('#keys').onclick=()=>dialog.close();return
    }
  }
  const models=simulate?[]:team.map(id=>config.providers[id].model)
  const estimate=simulate?null:forecast(draft.task.trim(),team,models,config.limit).total
  modal(simulate?'Testar agendamento':'Revisar execução','<div class="stack">'+
    (simulate?'<p>O Marus vai processar a missão de RPG com respostas prontas, sem chamar nenhuma API.</p>':'<p class="task">'+esc(draft.task)+'</p>'+models.map((m,i)=>'<div class="spread wrap"><span>'+roles[i]+'</span><code>'+esc(m)+'</code></div>').join(''))+
    (simulate?'':proposal(estimate))+scheduleFields()+(simulate?'':'<label class="check"><input type="checkbox" id="consent"><span>Autorizo o envio da tarefa e das respostas anteriores às APIs selecionadas. Serão até 3 chamadas, cada uma com limite de '+config.limit+' tokens de saída. Pode haver cobrança pela entrada e pela saída.</span></label>')+
    '<p id="fail" role="alert" class="danger" hidden></p><div class="actions">'+btn('confirm','CalendarClock','Confirmar execução','primary')+'</div></div>')
  if(!simulate && (estimate===null||estimate>config.budget.perFlow||estimate>config.budget.daily))$('#confirm').disabled=true
  const now=new Date()
  $('#when').min=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16)
  $('#confirm').onclick=async e=>{
    const submit=e.currentTarget,error=$('#fail')
    const fail=msg=>{error.hidden=false;error.textContent=msg;submit.disabled=false}
    const due=$('#when').value?new Date($('#when').value).getTime():null
    if(!$('#when').checkValidity()||due!==null&&!(due>Date.now())) return fail('Escolha um horário futuro ou limpe a data para começar agora.')
    if(!simulate&&!$('#consent').checked)return fail('Confirme a autorização para usar as APIs.')
    submit.disabled=true
    try{
      const job=await api('jobs','POST',simulate?{mode:'sample',due}:{mode:'api',confirm:true,models,budget:config.budget,ratesDate:config.ratesDate,limit:config.limit,team,task:draft.task,due})
      if(!simulate&&$('#task'))updateDraft('')
      dialog.close();location.hash='fila/'+job.id
    }catch(e){fail(e.message)}
  }
}
async function copyText(t){
  try{await navigator.clipboard.writeText(t);toast('Copiado.')}
  catch{
    modal('Copiar texto','<div class="stack"><p>Selecione o texto e use Copiar no seu dispositivo.</p><textarea id="tocopy" rows="9" readonly></textarea></div>')
    $('#tocopy').value=t;$('#tocopy').select()
  }
}
function download(job){
  const text=['# Marus AI',modes[job.mode]+' • '+date(job.created),'## Objetivo',job.task,
    ...job.replies.flatMap((answer,i)=>['## '+roles[i]+' • '+(job.models?.[i]||P[job.team[i]].name),answer])].join('\n\n')
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download='marus-'+job.id.slice(0,8)+'.txt';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function bindCopy(id,value){if($('#'+id))$('#'+id).onclick=()=>copyText(value)}
function stopJob(id){
  modal('Cancelar execução?','<div class="stack"><p>As etapas restantes serão canceladas. Uma chamada já enviada pode gerar cobrança.</p><div class="actions">'+btn('stop','CircleStop','Cancelar execução','danger')+'</div></div>')
  $('#stop').onclick=async()=>{
    dialog.close()
    try{await api('jobs/'+id+'/cancel','POST');route(false)}catch(e){toast(e.message,true)}
  }
}
function renderJob(job,server=false){
  const step=job.replies.length,complete=job.status==='done',exampleJob=job.mode==='sample',manual=job.status==='manual'
  const active=['running','pending'].includes(job.status)
  const p=P[job.team[step]]
  const prompt=manual?promptFor(job.task,job.replies):''
  const prev=job.replies.slice(0,complete?2:3).map((r,i)=>'<details><summary>'+roles[i]+' · '+P[job.team[i]].name+'</summary><pre>'+esc(r)+'</pre></details>').join('')
  const info=complete?'<div class="spread wrap"><h2>Resultado final</h2><div class="actions">'+btn('copyFinal','Copy','Copiar','small')+btn('download','Download','Baixar .txt','small')+'</div></div><pre class="output final">'+esc(job.replies[2])+'</pre>':
    manual?`<div class="spread wrap"><h2>${roles[step]} com ${p.name}</h2><small>Etapa ${step+1} de 3</small></div>
      <p>Copie o pedido, abra ${step===0?'a conversa':'uma nova conversa'} e cole a resposta no campo abaixo.</p>
      <details><summary>Ver pedido preparado</summary><pre>${esc(prompt)}</pre></details>
      <div class="row wrap">${btn('copy','Copy','Copiar pedido')}${ext(p.chat,'Abrir '+p.name)}</div>
      <label for="answer">Resposta de ${p.name}</label>
      <textarea class="response" id="answer" rows="6" maxlength="${MAX_REPLY}" placeholder="Cole aqui a resposta completa…">${esc(job.input)}</textarea>
      <div class="foot"><small id="saved"></small>${btn('next','Check',step===2?'Concluir fluxo':'Próxima etapa','primary')}</div>`:
    active?'<div class="row wrap">'+ic(job.status==='pending'?'CalendarClock':'Loader',22)+'<h2>'+(job.status==='pending'?'Na fila para '+date(job.due):roles[step]+' com '+(job.models?.[step]||p?.name))+'</h2></div><p>Você pode fechar a aba. O servidor deve continuar ligado e conectado.</p><div>'+btn('cancel','CircleStop','Cancelar execução','danger')+'</div>':
    '<div class="callout warn">'+esc(job.error||'Execução cancelada. As respostas já recebidas continuam disponíveis abaixo.')+'</div>'+
      '<div class="actions">'+(step?btn('download','Download','Baixar parciais'):'')+btn('repeat','RotateCcw','Voltar ao editor')+'</div>'
  root.innerHTML=`<div class="titlebar"><h1>${exampleJob?'Demonstração':complete?'Fluxo concluído':'Seu fluxo'}</h1>${homeBtn}</div>
    ${diagram(job.team,step)}
    <div class="stack lower">
      ${exampleJob?'<div class="callout">Exemplo com respostas prontas. Nenhuma API foi chamada.</div>':''}
      <section class="panel space stack">
        <div class="spread wrap"><span class="smalltext">${modes[job.mode]} · ${date(job.created)}</span>${badge(job.status)}</div>
        <details><summary>Objetivo do fluxo</summary><pre>${esc(job.task)}</pre></details>
        ${costReport(job)}<hr>${info}${prev}
        ${complete?'<div>'+btn('repeat','SquarePen','Usar tarefa no editor','secondary')+'</div>':''}
      </section>
    </div>`
  draw()
  if($('#repeat'))$('#repeat').onclick=()=>{
    const go=()=>{draft.task=job.task;draft.team=[...job.team];draft.mode=job.mode==='api'?'api':'manual';save('draft',draft);location.hash='inicio'}
    if(draft.task.trim()&&draft.task!==job.task){
      modal('Substituir rascunho?','<div class="stack"><p>Esta tarefa vai substituir o rascunho do editor.</p>'+btn('change','Check','Substituir','primary')+'</div>')
      $('#change').onclick=()=>{dialog.close();go()}
    }else go()
  }
  if($('#download'))$('#download').onclick=()=>download(job)
  bindCopy('copyFinal',job.replies[2]);bindCopy('copy',prompt)
  if($('#cancel'))$('#cancel').onclick=()=>stopJob(job.id)
  if(manual){
    const a=$('#answer')
    a.onpaste=guardPaste
    const fresh=()=>{
      const current=load('jobs',[]).find(j=>j.id===job.id)
      if(!current||current.replies.length!==step||current.input!==job.input){toast('O fluxo mudou em outra aba. Copie sua resposta antes de recarregar.',true);return false}
      return true
    }
    a.oninput=()=>{
      if(!fresh())return
      const next={...job,input:a.value}
      if(storeJob(next)){job.input=next.input;$('#saved').textContent='Rascunho salvo'}
      else $('#saved').textContent='Não salvo'
    }
    $('#next').onclick=()=>{
      if(!a.value.trim()){a.focus();return toast('Cole uma resposta para avançar.',true)}
      if(!fresh())return
      const next={...job,replies:[...job.replies,a.value.trim()],input:'',status:step===2?'done':'manual'}
      if(storeJob(next)){
        renderJob(next)
        window.scrollTo(0,0);root.focus({preventScroll:true})
      }
    }
  }
  if(server&&active)timeout=setTimeout(()=>poll(job,revision),1300)
}
async function poll(job,rev){
  if(rev!==revision)return
  try{
    const next=await api('jobs/'+job.id)
    if(rev!==revision)return
    if(next.status!==job.status || next.replies.length!==job.replies.length || unavailable){unavailable=false;renderJob(next,true)}
    else timeout=setTimeout(()=>poll(next,rev),job.status==='running'?1200:2600)
  }catch(e){
    if(rev!==revision)return
    if(!unavailable)toast(e.message,true)
    unavailable=true;timeout=setTimeout(()=>poll(job,rev),6500)
  }
}
function askDelete(id,server){
  modal('Excluir este fluxo?','<div class="stack"><p>A tarefa e as respostas serão excluídas do histórico '+(server?'deste servidor.':'deste navegador.')+'</p><div class="actions">'+btn('remove','Trash2','Excluir fluxo','danger')+'</div></div>')
  $('#remove').onclick=async()=>{
    dialog.close()
    try{
      if(server)await api('jobs/'+id,'DELETE')
      else if(!save('jobs',load('jobs',[]).filter(j=>j.id!==id)))return
      route(false)
    }catch(e){toast(e.message,true)}
  }
}
async function historyView(rev){
  let all=load('jobs',[]),msg=''
  if(local){
    try{all=[...all,...(await api('jobs')).map(j=>({...j,server:true}))]}
    catch(e){msg='<p class="callout warn">'+esc(e.message)+'</p>'}
  }
  if(rev!==revision)return
  all.sort((a,b)=>b.created-a.created)
  const hash=all.map(j=>j.id+j.status+j.step).join(',')
  if(!msg&&root.dataset.history===hash && root.dataset.view==='history' && !root.querySelector('.warn'))return
  root.dataset.history=hash;root.dataset.view='history'
  root.innerHTML='<div class="titlebar"><h1>Histórico</h1>'+homeBtn+'</div><div class="stack">'+msg+
    (all.length?all.map((j,i)=>{
      const active=['pending','running'].includes(j.status)
      const time=j.status==='pending'?'Início '+date(j.due):date(j.created)
      return '<article class="panel log"><a href="#'+(j.server?'fila':'fluxo')+'/'+j.id+'"><strong>'+esc(j.task)+'</strong><small>'+modes[j.mode]+' · '+time+'</small></a>'+badge(j.status)+'<button class="flat square" data-idx="'+i+'" aria-label="'+(active?'Cancelar':'Excluir')+' fluxo">'+ic(active?'CircleStop':'Trash2')+'</button></article>'
    }).join(''):'<div class="empty panel">'+ic('FolderClock',35)+'<h2>Nenhum fluxo ainda</h2><p>Inicie uma tarefa ou explore a demonstração.</p>'+btn('sample','CirclePlay','Ver demonstração')+'</div>')+
    '<div class="note">'+ic('Lock',16)+'O modo manual salva os textos neste navegador.'+(local?' A fila automática guarda os dados no servidor.':' Limpar os dados do site apaga o histórico.')+'</div></div>'
  if($('#sample'))$('#sample').onclick=demo
  root.querySelectorAll('[data-idx]').forEach(b=>b.onclick=()=>{
    const j=all[Number(b.dataset.idx)]
    if(['pending','running'].includes(j.status))stopJob(j.id)
    else askDelete(j.id,j.server)
  })
}
function integrations(){
  root.innerHTML=`<div class="titlebar"><h1>Integrações</h1>${homeBtn}</div>
  <div class="stack"><section class="connectors">${defaultTeam.map(id=>{
    const p=P[id],details=config?.providers[id]
    return '<div class="panel space stack"><div class="row">'+mini(id)+'<div><h2>'+p.name+'</h2><small>'+p.company+'</small></div></div>'+
      (local?'<div><code>'+esc(details?.model??p.model)+'</code></div><small>'+(details?.configured?'Chave presente · acesso não testado':'Sem chave configurada')+'</small>':'<p>Uso manual pelo navegador</p>')+
      ext(p.chat,'Abrir '+p.name)+(local?ext(p.console,'Gerenciar chaves'):'')+'</div>'
  }).join('')}</section>
  <section class="panel space stack"><div class="row">${ic('Server',22)}<h2>Automação no computador ou na nuvem</h2></div>
    ${local?'<p>Para testar a fila sem custos, agende uma demonstração. Ela usa respostas prontas.</p><div>'+btn('testSchedule','CalendarClock','Testar agendamento')+'</div><hr>':'<p>Este painel oferece o modo manual. Para automatizar as etapas, use o pacote Marus AI em um computador com Node.js 24 ou superior.</p>'}
    <div class="guide">
      <p>1. Na pasta extraída do projeto, copie <code>.env.example</code> para <code>.env</code>.</p>
      <p>2. Preencha apenas as chaves das APIs selecionadas no arquivo <code>.env</code>. Nunca cole chaves na tarefa nem envie o arquivo ao GitHub.</p>
      <p>3. Rode <code>node iniciar.mjs</code> nessa pasta. Abra o endereço indicado pelo terminal e selecione Automático. Reinicie o servidor sempre que alterar as chaves.</p>
    </div>
    <details><summary>Rodar com o computador desligado</summary><p>Instale o pacote do Marus em um servidor Linux individual, com armazenamento persistente. O guia <code>docs/NUVEM.md</code> explica a configuração via Docker Compose e o acesso por SSH. Este painel não contrata uma hospedagem.</p></details>
    <div class="callout">A API de cada empresa pode ter custos adicionais. Confira as cotas antes de iniciar. O fluxo troca textos entre as IAs e não executa código gerado.</div>
  </section></div>`
  if($('#testSchedule'))$('#testSchedule').onclick=()=>schedule(true)
}
function help(){
  modal('Guia rápido',`<div class="stack guide">
    <div><h3>Escolha uma tarefa</h3><p>Digite o objetivo, anexe texto em .txt ou .md ou use um modelo. Em Configurar, escolha as IAs e a ordem de trabalho.</p></div>
    <div><h3>Manual</h3><p>Copie o pedido, abra a IA indicada e traga a resposta. O Marus inclui o contexto nas próximas etapas. Você decide o que enviar.</p></div>
    <div><h3>Automático</h3><p>Use o servidor do projeto para agendar ou rodar com suas chaves de API. Um fluxo faz até três chamadas e pode gerar cobrança.</p></div>
    <div><h3>Custos</h3><p>Simule os valores antes de usar as APIs. No servidor, confira as reservas e o saldo diário.</p></div>
    <div><h3>Histórico</h3><p>Retome uma tarefa ou baixe as respostas em texto. O histórico manual fica neste navegador. Evite dados sensíveis e revise as respostas.</p></div>
    <div class="actions"><a class="btn" id="goConfig" href="#integracoes">Integrações</a>${btn('demoHelp','CirclePlay','Ver demonstração','primary')}</div>
  </div>`)
  $('#goConfig').onclick=()=>dialog.close();$('#demoHelp').onclick=()=>{dialog.close();demo()}
}
async function route(scroll=true){
  const rev=++revision
  clearTimeout(timeout);observer?.disconnect()
  if(dialog.open)dialog.close()
  const [view,id]=location.hash.slice(1).split('/')
  const tab=['historico','fluxo','fila'].includes(view)?'historico':['integracoes','custos'].includes(view)?view:'inicio'
  $('nav').innerHTML=[['inicio','Workflow','Fluxos'],['historico','History','Histórico'],['custos','Wallet','Custos'],['integracoes','Cable','Integrações']].map(([v,icon,label])=>'<a href="#'+v+'" '+(tab===v?'aria-current="page"':'')+'>'+ic(icon)+label+'</a>').join('')
  root.dataset.view=''
  try{
    if(view==='historico'){
      await historyView(rev)
      if(local&&rev===revision)timeout=setInterval(()=>historyView(rev),3500)
    }else if(view==='custos'){
      let ledger
      if(local) [config,ledger]=await Promise.all([api('config'),api('costs')])
      if(rev===revision)simulator(ledger)
    }else if(view==='integracoes'){
      if(local)config=await api('config')
      if(rev===revision)integrations()
    }else if(view==='fluxo'||view==='fila'){
      if(!/^[a-f0-9-]{36}$/.test(id||''))throw Error('Endereço inválido.')
      const job=view==='fila'?await api('jobs/'+id):load('jobs',[]).find(j=>j.id===id)
      if(!job)throw Error('Fluxo não encontrado neste dispositivo.')
      if(rev===revision)renderJob(job,view==='fila')
    }else home()
  }catch(e){
    if(rev===revision)root.innerHTML='<section class="panel empty"><h2>Não foi possível abrir</h2><p>'+esc(e.message)+'</p>'+homeBtn+'</section>'
  }
  if(rev===revision&&scroll){window.scrollTo(0,0);root.focus({preventScroll:true})}
}
$('#help').innerHTML=ic('CircleHelp',19)+'Guia rápido';$('#help').onclick=help
window.addEventListener('hashchange',()=>route())
route()
