// Preload only in the local HTTP smoke. All other requests use normal fetch.
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (request, options) => {
  if (process.env.FINTRUST_OLLAMA_SMOKE_STUB==='1' && request==='http://127.0.0.1:11434/v1/chat/completions') {
    const payload = JSON.parse(options.body);
    const facts = JSON.parse(payload.messages[1].content);
    if (Array.isArray(facts)) {
      return Response.json({choices:[{message:{content:JSON.stringify({
        explanation:'Hai gói có kỳ hạn và hạn mức theo dữ kiện công khai. Khách hàng có thể so sánh các điều kiện hiển thị trước khi chọn gói.'
      })}}]});
    }
    const allowed = ['components','minFhs','outcome','reasonCodes','score','thresholds'];
    if (Object.keys(facts).sort().join() !== allowed.join()) return new Response('',{status:400});
    await new Promise(resolve=>setTimeout(resolve,1200));
    if (facts.reasonCodes.includes('FHS_FLOOR')) return new Response('',{status:503});
    return Response.json({choices:[{message:{content:JSON.stringify({
      explanation:'Dữ kiện được đối chiếu với các quy tắc của gói.'
    })}}]});
  }
  if (request !== 'https://generativelanguage.googleapis.com/v1beta/models/gemini-smoke:generateContent') {
    return fetchOriginal(request, options);
  }
  const payload = JSON.parse(options.body);
  const assessment = JSON.parse(payload.contents[0].parts[0].text);
  if (assessment.outcome === 'FLOOR_NOT_MET') return new Response('', { status: 429 });
  return Response.json({ candidates: [{ finishReason: 'STOP',
    content: { parts: [{ text: JSON.stringify({ summary: 'Đã phân tích hồ sơ mô phỏng.' }) }] }
  }] });
};
