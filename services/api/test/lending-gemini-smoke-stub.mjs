// Preload only in the local HTTP smoke. All other requests use normal fetch.
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (request, options) => {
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
