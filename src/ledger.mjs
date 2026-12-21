import {priceUsage, reserveFor, usd} from '../web/costs.js'

export const dayUTC=ms=>new Date(ms).toISOString().slice(0,10)
export class Ledger {
  constructor(db){
    this.db=db
    // Mantém contadores sem cópia de prompts, respostas ou credenciais.
    db.exec(`CREATE TABLE IF NOT EXISTS charges (
        job TEXT NOT NULL, step INTEGER NOT NULL, day TEXT NOT NULL,
        provider TEXT NOT NULL, model TEXT NOT NULL, amount INTEGER NOT NULL,
        state TEXT NOT NULL, input INTEGER, output INTEGER, cached INTEGER,
        PRIMARY KEY (job, step)
      );
      CREATE INDEX IF NOT EXISTS charges_day ON charges(day);`)
  }
  list(id){
    return this.db.prepare('SELECT step, day, provider, model, amount, state, input, output, cached FROM charges WHERE job=? ORDER BY step').all(id)
  }
  summary(day=dayUTC(Date.now())){
    const rows=this.db.prepare(`SELECT provider, count(*) AS calls, sum(amount) AS amount,
        sum(CASE WHEN state='held' THEN amount ELSE 0 END) AS held,
        sum(coalesce(input,0)) AS input, sum(coalesce(output,0)) AS output
        FROM charges WHERE day=? GROUP BY provider`).all(day)
    return {day,rows,spent:rows.reduce((sum,r)=>sum+r.amount,0),held:rows.reduce((sum,r)=>sum+r.held,0)}
  }
  reserve(job,step,prompt,day){
    const id=job.team[step],model=job.models[step]
    const amount=reserveFor(id,model,prompt,job.limit)
    if(amount===null)throw Error('Modelo sem tarifa. Selecione um modelo com preço cadastrado.')
    const flow=this.list(job.id).reduce((sum,r)=>sum+r.amount,0)
    const daily=this.summary(day).spent
    if(flow+amount>job.budget.perFlow)throw Error('Limite por fluxo atingido. A próxima etapa precisaria reservar '+usd(amount)+'.')
    if(daily+amount>job.budget.daily)throw Error('Limite diário atingido. A próxima etapa precisaria reservar '+usd(amount)+'.')
    this.db.prepare(`INSERT INTO charges (job,step,day,provider,model,amount,state)
      VALUES (?,?,?,?,?,?,'held')`).run(job.id,step,day,id,model,amount)
  }
  settle(job,step,usage){
    const amount=priceUsage(job.team[step],job.models[step],usage)
    if(amount===null)return
    this.db.prepare(`UPDATE charges SET amount=?,state='reported',input=?,output=?,cached=?
      WHERE job=? AND step=? AND state='held'`).run(amount,usage.input,usage.output,usage.cached||0,job.id,step)
  }
}
