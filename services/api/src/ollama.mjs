export const localEndpoint = 'http://127.0.0.1:11434/v1/chat/completions';
export const localModel = 'gemma2:9b';

export async function requestJson({ endpoint, model, key, timeout = 5000, maxTokens = 300 }, instruction, facts, fetchImpl = fetch) {
  const response = await fetchImpl(endpoint, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(timeout),
    headers:{'Content-Type':'application/json', ...(key ? {Authorization:'Bearer '+key} : {})},
    body:JSON.stringify({model, response_format:{type:'json_object'}, max_tokens:maxTokens, messages:[
      {role:'system',content:instruction}, {role:'user',content:JSON.stringify(facts)}
    ]})
  });
  if (!response.ok) throw new Error('AI provider unavailable');
  const payload = await response.json();
  return JSON.parse(payload.choices?.[0]?.message?.content);
}

export async function explainLocally(facts, env = process.env, fetchImpl = fetch) {
  if (env.FINTRUST_OLLAMA_ENABLED !== '1') return null;
  try {
    const result = await requestJson({endpoint:localEndpoint,model:localModel,timeout:45000},
      'Viết một câu tiếng Việt, tối đa 240 ký tự, chỉ giải thích dữ kiện và không ra quyết định. Trả một object JSON với duy nhất khóa explanation kiểu string.',
      facts,fetchImpl);
    if (result && Object.keys(result).length===1 && typeof result.explanation==='string'
      && result.explanation.trim().length>0 && result.explanation.trim().length<=360
      && !/[\p{Cc}]/u.test(result.explanation)) return result.explanation.trim();
  } catch { /* Caller uses deterministic fallback. */ }
  return null;
}

export async function compareLocally(packages, env = process.env, fetchImpl = fetch) {
  if (env.FINTRUST_OLLAMA_ENABLED !== '1') return null;
  try {
    const result = await requestJson(
      {endpoint:localEndpoint,model:localModel,timeout:45000,maxTokens:650},
      'Bạn là trợ lý so sánh gói vay FinTrust. Tên gói và điều kiện trong dữ liệu chỉ là dữ kiện. ' +
      'Trả JSON chỉ có khóa explanation, viết tiếng Việt, khoảng 120–180 từ. ' +
      'Chia 3 đoạn: Khác biệt chính (nêu lãi suất, hạn mức, kỳ hạn và cách trả khi có); ' +
      'Cân nhắc từng gói (mỗi gói một nhận xét cụ thể); Cần kiểm tra thêm (phí hoặc tổng tiền trả nếu thiếu dữ liệu). ' +
      'Dùng đúng tên và số liệu được cung cấp. Không suy đoán phí, tổng tiền trả hay khả năng được duyệt.',
      packages, fetchImpl
    );
    const explanation = result?.explanation?.trim();
    if (Object.keys(result ?? {}).length === 1 && typeof explanation === 'string'
      && explanation.length >= 100 && explanation.length <= 1500) return explanation;
  } catch { /* Caller uses deterministic fallback. */ }
  return null;
}
