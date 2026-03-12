// background.js - Service worker for API calls, Supabase proxy, and Redis proxy

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'API_CALL') {
    handleApiCall(message.payload)
      .then(response => sendResponse({ success: true, data: response }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.type === 'SUPABASE_CALL') {
    handleSupabaseCall(message.payload)
      .then(response => sendResponse({ success: true, data: response }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.type === 'REDIS_CALL') {
    handleRedisCall(message.payload)
      .then(response => sendResponse({ success: true, data: response }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
});

// ─── AI API routing ──────────────────────────────────────────────────────────

async function handleApiCall(payload) {
  const { provider, model, apiKey, messages, systemPrompt } = payload;

  switch (provider) {
    case 'openai':
      return await callOpenAI(apiKey, model, messages, systemPrompt);
    case 'gemini':
      return await callGemini(apiKey, model, messages, systemPrompt);
    case 'groq':
      return await callGroq(apiKey, model, messages, systemPrompt);
    default:
      throw new Error(`Unknown provider: ${provider}`);
  }
}

async function callOpenAI(apiKey, model, messages, systemPrompt) {
  if (!apiKey) throw new Error('OpenAI API key is not set. Please configure it in the extension settings.');

  const builtMessages = [];
  if (systemPrompt && systemPrompt.trim()) {
    builtMessages.push({ role: 'system', content: systemPrompt.trim() });
  }
  builtMessages.push(...messages);

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      messages: builtMessages,
      temperature: 0.7,
      max_tokens: 2048
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `OpenAI API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('No content in OpenAI response');
  return content;
}

async function callGemini(apiKey, model, messages, systemPrompt) {
  if (!apiKey) throw new Error('Gemini API key is not set. Please configure it in the extension settings.');

  const geminiModel = model || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`;

  const contents = messages.map(msg => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }]
  }));

  const requestBody = { contents };

  if (systemPrompt && systemPrompt.trim()) {
    requestBody.systemInstruction = {
      parts: [{ text: systemPrompt.trim() }]
    };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Gemini API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) throw new Error('No content in Gemini response');
  return content;
}

async function callGroq(apiKey, model, messages, systemPrompt) {
  if (!apiKey) throw new Error('Groq API key is not set. Please configure it in the extension settings.');

  const builtMessages = [];
  if (systemPrompt && systemPrompt.trim()) {
    builtMessages.push({ role: 'system', content: systemPrompt.trim() });
  }
  builtMessages.push(...messages);

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model || 'llama-3.3-70b-versatile',
      messages: builtMessages,
      temperature: 0.7,
      max_tokens: 2048
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Groq API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('No content in Groq response');
  return content;
}

// ─── Supabase proxy ──────────────────────────────────────────────────────────

async function handleSupabaseCall(payload) {
  const { supabaseUrl, anonKey, method, path, body, query } = payload;

  let url = `${supabaseUrl}/rest/v1/${path}`;
  if (query) url += `?${query}`;

  const headers = {
    'apikey': anonKey,
    'Authorization': `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=representation'
  };

  const options = { method: method || 'GET', headers };
  if (body && method !== 'GET') {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);

  // DELETE and some PATCHes return 204 with no body
  if (response.status === 204) return null;

  const text = await response.text();
  if (!response.ok) {
    let msg = `Supabase error: ${response.status}`;
    try { msg = JSON.parse(text)?.message || msg; } catch (_) {}
    throw new Error(msg);
  }

  if (!text) return null;
  return JSON.parse(text);
}

// ─── Upstash Redis proxy ──────────────────────────────────────────────────────

async function handleRedisCall(payload) {
  const { redisUrl, token, operation, key, value } = payload;

  const headers = { 'Authorization': `Bearer ${token}` };

  if (operation === 'SET') {
    const response = await fetch(`${redisUrl}/set/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(value)
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Redis SET error: ${response.status} ${text}`);
    }
    return await response.json();
  }

  if (operation === 'GET') {
    const response = await fetch(`${redisUrl}/get/${encodeURIComponent(key)}`, {
      method: 'GET',
      headers
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Redis GET error: ${response.status} ${text}`);
    }
    const data = await response.json();
    // Upstash returns { result: "stringified-value" }
    if (data.result === null || data.result === undefined) return null;
    try { return JSON.parse(data.result); } catch (_) { return data.result; }
  }

  if (operation === 'DEL') {
    const response = await fetch(`${redisUrl}/del/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Redis DEL error: ${response.status} ${text}`);
    }
    return await response.json();
  }

  throw new Error(`Unknown Redis operation: ${operation}`);
}
