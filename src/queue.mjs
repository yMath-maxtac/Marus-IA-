import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {ask} from './providers.mjs'
import {promptFor, providers, validateTask, roles, example, defaultTeam, samples} from '../web/flow.js'

import {forecast, ratesDate} from '../web/costs.js'
import {Ledger,dayUTC} from './ledger.mjs'

export class InputError extends Error {}

export class Queue {
  constructor(file,config,send=ask) {
    this.config=config
    this.send=send
    this.db=new DatabaseSync(file)
    this.db.exec(`PRAGMA secure_delete=ON;
      PRAGMA locking_mode=EXCLUSIVE;
      BEGIN EXCLUSIVE; COMMIT;
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, created INTEGER NOT NULL, due INTEGER NOT NULL,
        status TEXT NOT NULL, payload TEXT NOT NULL
      )`)
    this.ledger=new Ledger(this.db)
    // Uma chamada pode ter sido cobrada antes do desligamento.
    for(const row of this.db.prepare("SELECT id FROM jobs WHERE status='running'").all()){
      this.save({...this.get(row.id),status:'error',error:'Servidor interrompido. Não houve nova tentativa automática.'})
    }
  }
  get(id){
    const row=this.db.prepare('SELECT payload FROM jobs WHERE id=?').get(id)
    return row ? JSON.parse(row.payload) : null
  }
  detail(id){
    const job=this.get(id)
    if(!job)return null
    return {...job,charges:this.ledger.list(id)}
  }
  list(){
    return this.db.prepare(`SELECT id,created,due,status,
      json_extract(payload,'$.task') AS task, json_extract(payload,'$.mode') AS mode,
      json_array_length(payload,'$.replies') AS step FROM jobs ORDER BY created DESC`).all()
  }
  save(job) {
    this.db.prepare('UPDATE jobs SET status=?, payload=? WHERE id=?').run(job.status,JSON.stringify(job),job.id)
    return job
  }
  snapshot(team){
    return {models:team.map(id=>this.config.providers[id].model),limit:this.config.limit,
      budget:{...this.config.budget},ratesDate}
  }
  validateTeam(team){
    const missing=team.find(id=>!this.config.providers[id].key)
    if(missing) throw new InputError('Configure a chave de '+providers[missing].company+' antes de iniciar.')
  }
  add(data,now=Date.now()){
    if (!data || !['api','sample'].includes(data.mode)) throw new InputError('Modo inválido.')
    const demo=data.mode==='sample'
    const task=demo?samples[0].task:data.task
    const team=demo?defaultTeam:data.team
    try{validateTask(task,team)}catch(e){throw new InputError(e.message)}
    let estimate
    if(!demo){
      this.validateTeam(team)
      const expected=this.snapshot(team)
      if(data.budget?.daily!==expected.budget.daily || data.budget?.perFlow!==expected.budget.perFlow ||
         data.ratesDate!==ratesDate) throw new InputError('A tarifa ou o orçamento mudou. Confira os valores novamente.')
      estimate=forecast(task.trim(),team,expected.models,expected.limit).total
      if(estimate===null) throw new InputError('Modelo sem tarifa cadastrada. Use um dos modelos de referência ou o modo manual.')
      if(estimate>expected.budget.perFlow||estimate>expected.budget.daily) throw new InputError('Estimativa acima do orçamento por fluxo ou por dia.')
      if(data.confirm!==true || data.limit!==expected.limit || JSON.stringify(data.models)!==JSON.stringify(expected.models)) throw new InputError('Confira os modelos, os limites e a autorização para usar as APIs.')
    }
    const due=data.due??now
    if(!Number.isSafeInteger(due)||due<now-5000 || due>now+366*86400000) throw new InputError('Escolha um horário futuro dentro de um ano.')
    if(!demo&&this.ledger.summary(dayUTC(due)).spent+estimate>this.config.budget.daily)
      throw new InputError('A estimativa ultrapassa o saldo do dia em UTC.')
    if(this.db.prepare("SELECT count(*) AS n FROM jobs WHERE status IN ('pending','running')").get().n>=20) throw new InputError('A fila já tem 20 fluxos. Aguarde ou cancele um deles.')
    const job={id:randomUUID(),task:task.trim(),team:[...team],mode:data.mode,status:'pending',created:now,due,replies:[],estimate,...(demo?{}:this.snapshot(team))}
    this.db.prepare('INSERT INTO jobs (id,created,due,status,payload) VALUES (?,?,?,?,?)').run(job.id,now,due,job.status,JSON.stringify(job))
    return job
  }
  cancel(id){
    const job=this.get(id)
    if(!job || !['pending','running'].includes(job.status)) throw new InputError('Esse fluxo não está ativo.')
    if(this.active?.id===id) this.active.controller.abort()
    return this.save({...job,status:'cancelled'})
  }
  remove(id){
    const job=this.get(id)
    if(!job || ['pending','running'].includes(job.status)) throw new InputError('Cancele um fluxo ativo antes de apagá-lo.')
    this.db.prepare('DELETE FROM jobs WHERE id=?').run(id)
  }
  async cycle(now=Date.now()){
    if(this.active) return
    const row=this.db.prepare("SELECT id FROM jobs WHERE status='pending' AND due<=? ORDER BY due, created LIMIT 1").get(now)
    if(!row) return
    const job=this.get(row.id)
    const controller=new AbortController()
    this.active={id:job.id,controller}
    const {signal}=controller
    try {
      this.save({...job,status:'running'})
      if(job.mode==='api'){
        if(now-job.due>15*60*1000) throw new InputError('A execução atrasou mais de 15 minutos. Reagende para autorizar o uso das APIs.')
        this.validateTeam(job.team)
        const current=this.snapshot(job.team)
        if(current.limit!==job.limit || current.models.some((m,i)=>job.models[i]!==m)
          || job.ratesDate!==ratesDate || job.budget?.perFlow!==current.budget.perFlow || job.budget?.daily!==current.budget.daily)
          throw new InputError('Configuração alterada. Revise os modelos e o orçamento e inicie novamente.')
        if(this.ledger.summary(dayUTC(now)).spent+job.estimate>job.budget.daily)
          throw new InputError('O saldo diário não cobre a estimativa deste fluxo.')
      }
      for (const id of job.team){
        const step=job.replies.length
        const prompt=promptFor(job.task,job.replies)
        let answer
        if(job.mode==='sample'){
          answer=await delay(850,example[step],{signal})
        }else{
          this.ledger.reserve(job,step,prompt,dayUTC(step===0?now:Date.now()))
          let reply
          try{
            reply=await this.send(id,prompt,this.config,signal)
          }catch(error){
            this.ledger.settle(job,step,error.usage)
            throw error
          }
          this.ledger.settle(job,step,reply.usage)
          answer=typeof reply==='string'?reply:reply.text
        }
        if(signal.aborted) return
        job.replies.push(answer)
        this.save({...job,status:job.replies.length===3?'done':'running'})
      }
    }catch(error){
      if(!signal.aborted){
        const message=error instanceof InputError ? error.message : roles[job.replies.length]+'. '+error.message
        this.save({...job,status:'error',error:message})
      }
    }finally{this.active=null}
  }
}
