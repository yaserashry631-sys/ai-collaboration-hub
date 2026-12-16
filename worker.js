require("dotenv").config();
const {Worker}=require("bullmq"),IORedis=require("ioredis"),{Pool}=require("pg");
const OpenAI=require("openai"),Anthropic=require("@anthropic-ai/sdk"),{GoogleGenerativeAI}=require("@google/generative-ai");
const connection=new IORedis(process.env.REDIS_URL,{maxRetriesPerRequest:null});
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.NODE_ENV==="production"?{rejectUnauthorized:false}:undefined});
const config={
openai:{model:"gpt-4o-mini",key:"OPENAI_API_KEY",base:"https://api.openai.com/v1"},
deepseek:{model:"deepseek-chat",key:"DEEPSEEK_API_KEY",base:"https://api.deepseek.com/v1"},
kimi:{model:"moonshot-v1-8k",key:"KIMI_API_KEY",base:"https://api.moonshot.cn/v1"},
qwen:{model:"qwen-plus",key:"QWEN_API_KEY",base:"https://dashscope-intl.aliyuncs.com/compatible-mode/v1"},
custom:{model:process.env.CUSTOM_MODEL||"your-model",key:"CUSTOM_API_KEY",base:process.env.CUSTOM_BASE_URL}};
const roles=[
["researcher","Researcher","Gather relevant information. Separate facts, assumptions, and unknowns."],
["analyst","Analyst","Analyze the task, compare options, and identify risks."],
["developer","Developer","Produce a practical plan or deliverable with precise steps."],
["reviewer","Reviewer","Independently inspect the work for errors, omissions, and improvements."]];
async function ask(pid,role,prompt){
const sys=`You are the ${role[1]} agent in a multi-agent team. ${role[2]} Be honest about uncertainty; never claim verification or tool use that did not happen.`;
const user=`Task:\\n${prompt}\\n\\nProvide your contribution clearly.`;
if(pid==="anthropic"){const c=new Anthropic({apiKey:process.env.ANTHROPIC_API_KEY});const r=await c.messages.create({model:"claude-3-5-haiku-latest",max_tokens:1400,system:sys,messages:[{role:"user",content:user}]});return r.content.filter(x=>x.type==="text").map(x=>x.text).join("\\n")}
if(pid==="gemini"){const c=new GoogleGenerativeAI(process.env.GEMINI_API_KEY),m=c.getGenerativeModel({model:"gemini-2.0-flash",systemInstruction:sys});return (await m.generateContent(user)).response.text()}
const p=config[pid];if(!p||!process.env[p.key])throw Error("Provider not configured: "+pid);
const c=new OpenAI({apiKey:process.env[p.key],baseURL:p.base||undefined,timeout:90000,maxRetries:1});
const r=await c.chat.completions.create({model:p.model,temperature:.4,messages:[{role:"system",content:sys},{role:"user",content:user}]});return r.choices?.[0]?.message?.content||"";
}
async function log(id,provider,role,status,content){await pool.query("INSERT INTO task_events(task_id,agent,role,status,content) VALUES($1,$2,$3,$4,$5)",[id,provider,role,status,content])}
const worker=new Worker("agent-tasks",async job=>{
const id=job.data.taskId,q=await pool.query("SELECT * FROM tasks WHERE id=$1",[id]);if(!q.rowCount)throw Error("Task not found");
const task=q.rows[0];await pool.query("UPDATE tasks SET status='running',updated_at=NOW() WHERE id=$1",[id]);
const work=roles.map((role,i)=>({role,provider:task.participants[i%task.participants.length]}));
const results=await Promise.all(work.map(async x=>{try{await log(id,x.provider,x.role[0],"running","Agent started");const content=await ask(x.provider,x.role,task.prompt);await log(id,x.provider,x.role[0],"completed",content);return{provider:x.provider,role:x.role[1],status:"completed",content}}catch(e){const msg=String(e.message||"Provider error").slice(0,500);await log(id,x.provider,x.role[0],"failed",msg);return{provider:x.provider,role:x.role[1],status:"failed",content:msg}}}));
const good=results.filter(x=>x.status==="completed");if(!good.length)throw Error("All agents failed. Check API keys and model availability.");
const result={agents:results,summary:good.map(x=>`## ${x.role} (${x.provider})\\n${x.content}`).join("\\n\\n")};
await pool.query("UPDATE tasks SET status='completed',result=$2,updated_at=NOW() WHERE id=$1",[id,JSON.stringify(result)]);return{id,status:"completed"};
},{connection,concurrency:3});
worker.on("failed",async(job,e)=>{if(job?.data?.taskId)await pool.query("UPDATE tasks SET status='failed',error=$2,updated_at=NOW() WHERE id=$1",[job.data.taskId,String(e.message).slice(0,500)]).catch(()=>{})});
worker.on("error",e=>console.error("Worker error:",e.message));console.log("Background worker started");
