import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));

const ai = new GoogleGenAI({ 
  apiKey: process.env.GEMINI_API_KEY || "",
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// API routes
app.post("/api/gemini", async (req, res) => {
  const { action, payload, model = 'gemini-3-flash-preview' } = req.body;
  
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not set" });
  }

  try {
    switch (action) {
      case 'generateLegalAdvice': {
        const { scenario, context } = payload;
        const result = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text: `Сен Авторлық құқық және ЖИ саласындағы заңгер-кеңесшісің. 
            Дереккөз ретінде мына заңдарды қолдан:
            ${context}

            Келесі жағдайға байланысты қазақ тілінде қысқаша заңдық және этикалық кеңес бер: ${scenario}.
            Жауап 3 сөйлемнен аспасын. Нақты баптарға сілтеме жаса.` }] }],
        });
        return res.json({ text: result.text });
      }

      case 'analyzeContent': {
        const { text, modeInstruction, context, fileData } = payload;
        const parts: any[] = [
          { text: `Сен Авторлық құқық жөніндегі жоғары деңгейлі сарапшысың. Мына режимде жұмыс істе: ${modeInstruction}.
          Дереккөз ретінде мына заңдық базаны қолдан:
          ${context}` }
        ];

        if (fileData) {
          parts.push({
            inlineData: {
              mimeType: fileData.mimeType,
              data: fileData.data
            }
          });
          parts.push({ text: `Қосымша мәтін немесе сипаттама: "${text.substring(0, 1000)}"` });
        } else {
          parts.push({ text: `Келесі мәтінді мұқият талда: "${text.substring(0, 3000)}".` });
        }

        parts.push({ text: `Маған келесі JSON форматында жауап бер:
          {
            "similarity": 0-100 арасындағы сан (ұқсастық пайызы),
            "transformation": 0-100 арасындағы сан (өзгеру деңгейі),
            "risk": "Төмен" немесе "Орташа" немесе "Жоғары",
            "verdict": "Қысқаша қорытынды (2 сөйлем)",
            "legalRisk": "Маңызды: Нақты осы мазмұнға қатысты заңдық қауіптер мен мүмкін болатын құқықтық салдарлар (мысалы: ҚР ҚК немесе ӘҚБтК нақты баптарына сілтеме жасай отырып, егер бұзушылық болса). Шаблондық сөздерден қаш.",
            "ethicalNote": "Этикалық тұрғыдан талдау (авторлық ар-ождан, плагиат)",
            "citations": ["Сілтеме жасалған заң баптары немесе дереккөздер тізімі"]
          }` });

        const result = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: { responseMimeType: "application/json" }
        });
        return res.json(JSON.parse(result.text || "{}"));
      }

      case 'generateBatchAudits': {
        const { count, strictness } = payload;
        const result = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text: `Маған авторлық құқық аудиттерінің ${count} данасын JSON форматында жасап бер. 
            Қатаңдық деңгейі: ${strictness}/100.
            
            Әр аудит келесі құрылымда болуы тиіс:
            {
              "id": "AUD-XXX",
              "type": "Мәтін", "Цифрлық Өнер", "Музыка" немесе "Код",
              "similarityScore": 0-100,
              "originalSource": "Дереккөз атауы",
              "isInfringement": boolean,
              "legalRisk": "Мүмнім болатын заңдық салдарлар",
              "transformationLevel": 0-100,
              "risk": "Төмен", "Орташа" немесе "Жоғары",
              "verdict": "Қорытынды",
              "ethicalNote": "Этикалық ескертпе"
            }
            
            Жауапты тек массив ретінде қайтар. Деректер барынша шынайы, әр түрлі болсын.` }] }],
          config: { responseMimeType: "application/json" }
        });
        return res.json(JSON.parse(result.text || "[]"));
      }

      case 'chat': {
        const { messages, systemInstruction } = payload;
        const result = await ai.models.generateContent({
          model,
          contents: messages,
          config: {
            systemInstruction
          }
        });
        return res.json({ text: result.text });
      }

      case 'generateDilemma': {
        const { prompt } = payload;
        const result = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text: `${prompt} 
            Жауапты келесі JSON форматында бер:
            {
              "title": "Тақырыбы",
              "description": "Жағдайдың сипаттамасы",
              "options": [
                {"label": "1-нұсқа", "impact": "Этикалық салдары", "legalNote": "Заңдық салдары"},
                {"label": "2-нұсқа", "impact": "Этикалық салдары", "legalNote": "Заңдық салдары"}
              ]
            }` }] }],
          config: { responseMimeType: "application/json" }
        });
        return res.json(JSON.parse(result.text || "{}"));
      }

      default:
        return res.status(400).json({ error: "Invalid action" });
    }
  } catch (error: any) {
    console.error("Gemini API error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
});

// Vite middleware for development
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
