import { GeminiModel, AuditMode } from "../types";
import { KZ_COPYRIGHT_LAW } from "../constants/kzLaw";

const DEFAULT_MODEL: GeminiModel = 'gemini-3-flash-preview';

const LEGAL_DATABASE_CONTEXT = `
ҚОЛЖЕТІМДІ ЗАҢДЫҚ ДЕРЕКҚОР (ҚАЗАҚСТАН):
${KZ_COPYRIGHT_LAW.map(law => `
БАП: ${law.id} - ${law.title}
МАЗМҰНЫ: ${law.content}
САРАПТАМАЛЫҚ ТҮЙІН: ${law.summary}`).join('\n')}
`;

async function callGeminiApi(action: string, payload: any, model: GeminiModel) {
  try {
    const response = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload, model })
    });
    
    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || 'API request failed');
    }
    
    return await response.json();
  } catch (error: any) {
    console.error(`${action} error:`, error);
    const errorString = JSON.stringify(error);
    if (errorString.includes("429") || errorString.includes("RESOURCE_EXHAUSTED")) {
      return { error: "QUOTA_EXCEEDED", message: "API сұраныс лимиті таусылды. Біраз уақыттан соң қайталап көріңіз (Quota Exceeded)." };
    }
    return { error: "UNKNOWN_ERROR", message: error.message || "Байланыс кезінде қате орын алды." };
  }
}

export async function generateLegalAdvice(scenario: string, model: GeminiModel = DEFAULT_MODEL) {
  const result = await callGeminiApi('generateLegalAdvice', { scenario, context: LEGAL_DATABASE_CONTEXT }, model);
  return result?.text || "Заңдық кеңес алу мүмкін болмады.";
}

export async function analyzePersonalContent(text: string, model: GeminiModel = DEFAULT_MODEL, mode: AuditMode = 'balanced', fileData?: { mimeType: string, data: string }) {
  let modeInstruction = "";
  switch(mode) {
      case 'legal': 
          modeInstruction = "Заңдық тұрғыдан өте қатаң талда. Қазақстан Республикасының заңнамасына сәйкес нақты бұзушылықтарды ізде.";
          break;
      case 'academic':
          modeInstruction = "Академиялық адалдық (plagiarism) тұрғысынан талда. Цитаталардың дұрыстығына және дереккөздерге мән бер.";
          break;
      case 'creative':
          modeInstruction = "Шығармашылық еркіндік және трансфикациялық қолдану тұрғысынан талда. Автордың өзіндік үлесін бағала.";
          break;
      default:
          modeInstruction = "Жан-жақты, заңдық және этикалық тұрғыдан теңгерімді талдау жаса.";
  }

  const result = await callGeminiApi('analyzeContent', { 
    text, 
    modeInstruction, 
    context: LEGAL_DATABASE_CONTEXT, 
    fileData 
  }, model);

  if (result?.error) {
    return { verdict: result.message || "Талдау кезінде қате орын алды.", error: true };
  }
  return result;
}

export async function generateBatchAudits(count: number = 5, strictness: number = 50, model: GeminiModel = DEFAULT_MODEL) {
  const result = await callGeminiApi('generateBatchAudits', { count, strictness }, model);
  if (result?.error) return [];
  return result;
}

export async function sendChatMessage(messages: { role: string, parts: { text: string }[] }[], model: GeminiModel = DEFAULT_MODEL) {
  const systemInstruction = `Сен Copyright Ethics AI жүйесінің көмекшісісің. Сен Қазақстан Республикасының "Авторлық құқық және сабақтас құқықтар туралы" заңына, ЖИ этикасына және халықаралық заңнамаға негізделіп қазақ тілінде кеңес бересің. 
  
  СЕНІҢ ҚОЛЖЕТІМДІ ЗАҢДЫҚ ДЕРЕКҚОРЫҢ:
  ${LEGAL_DATABASE_CONTEXT}

  Нақты заңдық мәселелерді талқылағанда әрқашан жоғарыда көрсетілген дерекқордан тиісті баптарды (цитаталарды) ұсын. Жауаптарың нақты, кәсіби және түсінікті болуы тиіс. Егер сұрақ авторлық құқыққа қатысты болмаса, сыпайы түрде бұл тақырыптан тыс екенін ескерт.`;

  const result = await callGeminiApi('chat', { messages, systemInstruction }, model);
  if (result?.error) return result.message;
  return result?.text || "Кешіріңіз, байланыс үзілді. Қайталап көріңіз.";
}

export async function generateCopyrightDilemma(userScenario?: string, model: GeminiModel = DEFAULT_MODEL) {
  const prompt = userScenario 
    ? `Келесі сценарий негізінде авторлық құқық дилеммасын жаса: "${userScenario}".`
    : "'Авторлық құқық' этикасына байланысты (мысалы, суретшілердің стилін көшіру, дерекқорды заңсыз қолдану) дилемма құрастыр.";

  const result = await callGeminiApi('generateDilemma', { prompt }, model);
  if (result?.error) {
    return { title: "Қате", description: result.message, options: [] };
  }
  return result;
}
