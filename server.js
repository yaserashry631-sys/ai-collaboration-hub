require("dotenv").config();
const express = require("express");
const path = require("path");

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const catalog = [
  { id:"openai", name:"OpenAI", protocol:"openai", key:"OPENAI_API_KEY", base:"https://api.openai.com/v1", model:"gpt-4o-mini" },
  { id:"anthropic", name:"Claude", protocol:"anthropic", key:"ANTHROPIC_API_KEY", model:"claude-3-5-haiku-latest" },
  { id:"gemini", name:"Gemini", protocol:"gemini", key:"GEMINI_API_KEY", model:"gemini-2.0-flash" },
  { id:"deepseek", name:"DeepSeek", protocol:"openai", key:"DEEPSEEK_API_KEY", base:"https://api.deepseek.com/v1", model:"deepseek-chat" },
  { id:"kimi", name:"Kimi", protocol:"openai", key:"KIMI_API_KEY", base:"https://api.moonshot.cn/v1", model:"moonshot-v1-8k" },
  { id:"qwen", name:"Qwen", protocol:"openai", key:"QWEN_API_KEY", base:"https://dashscope-intl.aliyuncs.com/compatible-mode/v1", model:"qwen-plus" },
  { id:"ollama", name:"Ollama (محلي)", protocol:"ollama", base:"http://127.0.0.1:11434", model:process.env.OLLAMA_MODEL || "llama3.2" },
  { id:"custom", name:"مزود مخصص", protocol:"openai", key:"CUSTOM_API_KEY", base:process.env.CUSTOM_BASE_URL, model:process.env.CUSTOM_MODEL || "your-model" }
];

function publicCatalog() {
  return catalog.map(p => ({
    id:p.id, name:p.name, model:p.model,
    configured: p.id === "ollama" ? true : Boolean(process.env[p.key]),
    protocol:p.protocol
  }));
}
app.get("/api/providers", (_, res) => res.json(publicCatalog()));

async function callOpenAI(p, messages) {
  const response = await fetch(`${p.base}/chat/completions`, {
    method:"POST",
    headers:{ "Content-Type":"application/json", "Authorization":`Bearer ${process.env[p.key]}` },
    body:JSON.stringify({ model:p.model, messages, temperature:0.7 })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || `Provider error ${response.status}`);
  return data.choices?.[0]?.message?.content || "";
}
async function callAnthropic(p, messages) {
  const system = messages.filter(m=>m.role==="system").map(m=>m.content).join("\n");
  const conversation = messages.filter(m=>m.role!=="system").map(m=>({role:m.role==="assistant"?"assistant":"user",content:m.content}));
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method:"POST",
    headers:{
      "Content-Type":"application/json",
      "x-api-key":process.env[p.key],
      "anthropic-version":"2023-06-01"
    },
    body:JSON.stringify({ model:p.model, max_tokens:1200, system, messages:conversation })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || `Provider error ${response.status}`);
  return (data.content || []).filter(x=>x.type==="text").map(x=>x.text).join("\n");
}
async function callGemini(p, messages) {
  const prompt = messages.map(m=>`${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${p.model}:generateContent?key=${process.env[p.key]}`;
  const response = await fetch(url, {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({ contents:[{parts:[{text:prompt}]}], generationConfig:{temperature:0.7,maxOutputTokens:1200} })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || `Provider error ${response.status}`);
  return data.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("") || "";
}
async function callOllama(p, messages) {
  const response = await fetch(`${p.base}/api/chat`, {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({ model:p.model, messages, stream:false })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Ollama error ${response.status}`);
  return data.message?.content || "";
}
async function ask(providerId, messages) {
  const p = catalog.find(x=>x.id===providerId);
  if (!p) throw new Error("مزود غير معروف");
  if (p.id !== "ollama" && !process.env[p.key]) throw new Error(`أضف ${p.key} في ملف .env أولاً`);
  if (p.id === "custom" && !p.base) throw new Error("أضف CUSTOM_BASE_URL في ملف .env");
  if (p.protocol==="anthropic") return callAnthropic(p,messages);
  if (p.protocol==="gemini") return callGemini(p,messages);
  if (p.protocol==="ollama") return callOllama(p,messages);
  return callOpenAI(p,messages);
}

app.post("/api/chat", async (req,res) => {
  try {
    const { provider, messages } = req.body || {};
    if (!provider || !Array.isArray(messages)) return res.status(400).json({error:"بيانات الطلب غير مكتملة"});
    const answer = await ask(provider,messages);
    res.json({ answer });
  } catch(e) { res.status(400).json({error:e.message || "تعذر الاتصال بالنموذج"}); }
});

app.post("/api/room", async (req,res) => {
  const { participants, prompt, rounds=1, history=[] } = req.body || {};
  if (!Array.isArray(participants) || !participants.length || !prompt)
    return res.status(400).json({error:"اختر نموذجاً واحداً على الأقل واكتب موضوع النقاش"});
  const room = [...history, {role:"user", name:"مدير الغرفة", content:prompt}];
  const maxRounds = Math.max(1, Math.min(3, Number(rounds)||1));
  const transcript = [];
  for (let round=1; round<=maxRounds; round++) {
    for (const id of participants) {
      try {
        const provider = catalog.find(p=>p.id===id);
        const messages = [
          {role:"system",content:`أنت ${provider?.name || id} مشارك في غرفة نقاش متعددة النماذج. اقرأ رسائل الآخرين، ثم قدم رأيك بوضوح. لا تكرر ما قيل دون إضافة. إذا اختلفت، اشرح السبب بأدب. في النهاية اقترح خطوة عملية.`},
          ...room.slice(-18).map(m=>({role:m.role==="assistant"?"assistant":"user",content:`${m.name || m.role}: ${m.content}`}))
        ];
        const answer = await ask(id,messages);
        const item = {role:"assistant",provider:id,name:provider?.name || id,content:answer,round};
        room.push(item); transcript.push(item);
      } catch(e) {
        const item = {role:"error",provider:id,name:id,content:e.message,round};
        transcript.push(item);
      }
    }
  }
  res.json({ transcript });
});

const port = process.env.PORT || 3000;
app.listen(port, ()=>console.log(`AI Collaboration Hub running at http://localhost:${port}`));