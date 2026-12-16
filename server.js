require("dotenv").config();
const express=require("express"),path=require("path"),http=require("http");
const {Pool}=require("pg"),IORedis=require("ioredis"),{Queue}=require("bullmq");
const {Server}=require("socket.io"),{randomUUID}=require("crypto");
const app=express(),server=http.createServer(app),io=new Server(server);
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.NODE_ENV==="production"?{rejectUnauthorized:false}:undefined});
const redis=new IORedis(process.env.REDIS_URL,{maxRetriesPerRequest:null});
const queue=new Queue("agent-tasks",{connection:redis});
app.use(express.json({limit:"64kb"}));app.use(express.static(path.join(__dirname,"public")));
const providers=[
{id:"openai",name:"OpenAI",model:"gpt-4o-mini",key:"OPENAI_API_KEY",kind:"openai",base:"https://api.openai.com/v1"},
{id:"anthropic",name:"Claude",model:"claude-3-5-haiku-latest",key:"ANTHROPIC_API_KEY",kind:"anthropic"},
{id:"gemini",name:"Gemini",model:"gemini-2.0-flash",key:"GEMINI_API_KEY",kind:"gemini"},
{id:"deepseek",name:"DeepSeek",model:"deepseek-chat",key:"DEEPSEEK_API_KEY",kind:"openai",base:"https://api.deepseek.com/v1"},
{id:"kimi",name:"Kimi",model:"moonshot-v1-8k",key:"KIMI_API_KEY",kind:"openai",base:"https://api.moonshot.cn/v1"},
{id:"qwen",name:"Qwen",model:"qwen-plus",key:"QWEN_API_KEY",kind:"openai",base:"https://dashscope-intl.aliyuncs.com/compatible-mode/v1"},
{id:"custom",name:"Custom",model:process.env.CUSTOM_MODEL||"your-model",key:"CUSTOM_API_KEY",kind:"openai",base:process.env.CUSTOM_BASE_URL}];
app.use("/api",(req,res,next)=>{const token=process.env.APP_ACCESS_TOKEN;if(!token)return next();if((req.headers.authorization||"").replace(/^Bearer\\s+/i,"")!==token)return res.status(401).json({error:"Unauthorized"});next()});
async function init(){await pool.query(`CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,title TEXT NOT NULL,prompt TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued',participants JSONB NOT NULL,result JSONB,error TEXT,created_at TIMESTAMPTZ DEFAULT NOW(),updated_at TIMESTAMPTZ DEFAULT NOW());CREATE TABLE IF NOT EXISTS task_events(id BIGSERIAL PRIMARY KEY,task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,agent TEXT,role TEXT,status TEXT,content TEXT,created_at TIMESTAMPTZ DEFAULT NOW());`)}
app.get("/api/health",async(_,res)=>{try{await pool.query("SELECT 1");await redis.ping();res.json({ok:true,database:"connected",queue:"connected"})}catch{res.status(503).json({ok:false})}});
app.get("/api/providers",(_,res)=>res.json(providers.map(p=>({id:p.id,name:p.name,model:p.model,configured:!!process.env[p.key]}))));
app.get("/api/tasks",async(_,res)=>{try{res.json((await pool.query("SELECT id,title,status,created_at,updated_at FROM tasks ORDER BY created_at DESC LIMIT 50")).rows)}catch{res.status(500).json({error:"Could not load tasks"})}});
app.get("/api/tasks/:id",async(req,res)=>{try{const t=await pool.query("SELECT * FROM tasks WHERE id=$1",[req.params.id]);if(!t.rowCount)return res.status(404).json({error:"Task not found"});const e=await pool.query("SELECT agent,role,status,content,created_at FROM task_events WHERE task_id=$1 ORDER BY id",[req.params.id]);res.json({task:t.rows[0],events:e.rows})}catch{res.status(500).json({error:"Could not load task"})}});
app.post("/api/tasks",async(req,res)=>{const {prompt,participants,title}=req.body||{};if(typeof prompt!=="string"||!prompt.trim()||prompt.length>12000)return res.status(400).json({error:"Enter a task (max 12,000 characters)"});if(!Array.isArray(participants)||!participants.length||participants.length>4)return res.status(400).json({error:"Choose 1 to 4 providers"});const chosen=participants.map(id=>providers.find(p=>p.id===id));if(chosen.some(p=>!p))return res.status(400).json({error:"Unknown provider"});const missing=chosen.filter(p=>!process.env[p.key]);if(missing.length)return res.status(400).json({error:"Missing API key: "+missing.map(p=>p.name).join(", ")});const id=randomUUID(),name=(title||prompt.trim().slice(0,70)).slice(0,120);try{await pool.query("INSERT INTO tasks(id,title,prompt,participants) VALUES($1,$2,$3,$4)",[id,name,prompt.trim(),JSON.stringify(participants)]);await queue.add("run-task",{taskId:id},{attempts:2,backoff:{type:"exponential",delay:5000},removeOnComplete:100,removeOnFail:100});io.emit("task:update",{id,status:"queued",title:name});res.status(202).json({id,status:"queued"})}catch{res.status(503).json({error:"Queue unavailable. Check PostgreSQL and Redis."})}});
io.on("connection",s=>s.emit("connected",{ok:true}));
const port=Number(process.env.PORT||3000);
init().then(()=>server.listen(port,()=>console.log("Hub listening on "+port))).catch(e=>{console.error("Startup failed:",e.message);process.exit(1)});
