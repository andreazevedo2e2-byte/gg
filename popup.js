// popup.js - Prompt Maker v2

// ─── Model definitions ────────────────────────────────────────────────────────

const MODEL_OPTIONS = {
  openai: [
    { value: 'gpt-4o',       label: 'GPT-4o' },
    { value: 'gpt-4o-mini',  label: 'GPT-4o Mini' },
    { value: 'gpt-4-turbo',  label: 'GPT-4 Turbo' },
    { value: 'gpt-3.5-turbo',label: 'GPT-3.5 Turbo' }
  ],
  gemini: [
    { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    { value: 'gemini-1.5-pro',   label: 'Gemini 1.5 Pro' },
    { value: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' }
  ],
  groq: [
    { value: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
    { value: 'llama-3.1-8b-instant',    label: 'Llama 3.1 8B Instant' },
    { value: 'llama3-70b-8192',         label: 'Llama 3 70B' },
    { value: 'llama3-8b-8192',          label: 'Llama 3 8B' },
    { value: 'mixtral-8x7b-32768',      label: 'Mixtral 8x7B' },
    { value: 'gemma2-9b-it',            label: 'Gemma 2 9B' }
  ]
};

// ─── App state ────────────────────────────────────────────────────────────────

let state = {
  settings: {
    provider: 'openai',
    model: 'gpt-4o-mini',
    apiKey: '',
    supabaseUrl: '',
    supabaseKey: '',
    redisUrl: '',
    redisToken: '',
    systemPrompt: '',
    currentChatId: null
  },
  chats: [],           // [{id, title, created_at, provider, model}]
  messages: [],        // [{id, chat_id, role, content, created_at}] for current chat
  sending: false
};

// ─── DOM refs ─────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

const dom = {
  // sidebar
  btnSettings:         $('btn-settings'),
  btnNewChat:          $('btn-new-chat'),
  chatList:            $('chat-list'),
  btnClearMemory:      $('btn-clear-memory'),
  // chat panel
  chatPanel:           $('chat-panel'),
  chatTitleLabel:      $('chat-title-label'),
  providerBadge:       $('provider-badge'),
  messagesList:        $('messages-list'),
  loadingIndicator:    $('loading-indicator'),
  systemPromptToggle:  $('system-prompt-toggle'),
  spChevron:           $('sp-chevron'),
  systemPromptBody:    $('system-prompt-body'),
  systemPromptInput:   $('system-prompt-input'),
  userInput:           $('user-input'),
  btnSend:             $('btn-send'),
  // settings panel
  settingsPanel:       $('settings-panel'),
  btnSettingsBack:     $('btn-settings-back'),
  settingProvider:     $('setting-provider'),
  settingModel:        $('setting-model'),
  settingApikey:       $('setting-apikey'),
  settingSupabaseUrl:  $('setting-supabase-url'),
  settingSupabaseKey:  $('setting-supabase-key'),
  settingRedisUrl:     $('setting-redis-url'),
  settingRedisToken:   $('setting-redis-token'),
  btnSaveSettings:     $('btn-save-settings'),
  settingsSaveMsg:     $('settings-save-msg')
};

// ─── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  bindEvents();
  populateModelDropdown(dom.settingProvider.value, dom.settingModel, state.settings.model);
  updateProviderBadge();
  await loadChatList();
  await ensureCurrentChat();
  await loadMessages(state.settings.currentChatId);
});

// ─── Settings persistence ─────────────────────────────────────────────────────

async function loadSettings() {
  return new Promise(resolve => {
    chrome.storage.sync.get([
      'provider', 'model', 'apiKey',
      'supabaseUrl', 'supabaseKey',
      'redisUrl', 'redisToken',
      'systemPrompt', 'currentChatId'
    ], items => {
      state.settings.provider      = items.provider      || 'openai';
      state.settings.model         = items.model         || 'gpt-4o-mini';
      state.settings.apiKey        = items.apiKey        || '';
      state.settings.supabaseUrl   = items.supabaseUrl   || '';
      state.settings.supabaseKey   = items.supabaseKey   || '';
      state.settings.redisUrl      = items.redisUrl      || '';
      state.settings.redisToken    = items.redisToken    || '';
      state.settings.systemPrompt  = items.systemPrompt  || '';
      state.settings.currentChatId = items.currentChatId || null;

      // Populate settings panel fields
      dom.settingProvider.value    = state.settings.provider;
      dom.settingApikey.value      = state.settings.apiKey;
      dom.settingSupabaseUrl.value = state.settings.supabaseUrl;
      dom.settingSupabaseKey.value = state.settings.supabaseKey;
      dom.settingRedisUrl.value    = state.settings.redisUrl;
      dom.settingRedisToken.value  = state.settings.redisToken;
      dom.systemPromptInput.value  = state.settings.systemPrompt;

      resolve();
    });
  });
}

async function saveSettings() {
  return new Promise(resolve => {
    chrome.storage.sync.set({
      provider:     state.settings.provider,
      model:        state.settings.model,
      apiKey:       state.settings.apiKey,
      supabaseUrl:  state.settings.supabaseUrl,
      supabaseKey:  state.settings.supabaseKey,
      redisUrl:     state.settings.redisUrl,
      redisToken:   state.settings.redisToken,
      systemPrompt: state.settings.systemPrompt,
      currentChatId:state.settings.currentChatId
    }, resolve);
  });
}

async function saveCurrentChatId(id) {
  state.settings.currentChatId = id;
  return new Promise(resolve => {
    chrome.storage.sync.set({ currentChatId: id }, resolve);
  });
}

async function saveSystemPrompt(value) {
  state.settings.systemPrompt = value;
  return new Promise(resolve => {
    chrome.storage.sync.set({ systemPrompt: value }, resolve);
  });
}

// ─── Event bindings ───────────────────────────────────────────────────────────

function bindEvents() {
  // Sidebar
  dom.btnNewChat.addEventListener('click', handleNewChat);
  dom.btnClearMemory.addEventListener('click', handleClearMemory);
  dom.btnSettings.addEventListener('click', openSettings);

  // Chat input
  dom.btnSend.addEventListener('click', handleSend);
  dom.userInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });
  dom.userInput.addEventListener('input', autoResizeTextarea);

  // System prompt toggle
  dom.systemPromptToggle.addEventListener('click', () => {
    const hidden = dom.systemPromptBody.classList.toggle('hidden');
    dom.spChevron.classList.toggle('open', !hidden);
  });

  dom.systemPromptInput.addEventListener('input', () => {
    saveSystemPrompt(dom.systemPromptInput.value);
  });

  // Settings panel
  dom.btnSettingsBack.addEventListener('click', closeSettings);
  dom.settingProvider.addEventListener('change', () => {
    const p = dom.settingProvider.value;
    populateModelDropdown(p, dom.settingModel, '');
  });
  dom.btnSaveSettings.addEventListener('click', handleSaveSettings);

  // Eye toggle buttons (all of them)
  document.querySelectorAll('.btn-eye').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.target;
      const input = document.getElementById(targetId);
      if (!input) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.querySelector('.eye-show').classList.toggle('hidden', isHidden);
      btn.querySelector('.eye-hide').classList.toggle('hidden', !isHidden);
    });
  });
}

// ─── UI helpers ───────────────────────────────────────────────────────────────

function openSettings() {
  dom.chatPanel.classList.add('hidden');
  dom.settingsPanel.classList.remove('hidden');
}

function closeSettings() {
  dom.settingsPanel.classList.add('hidden');
  dom.chatPanel.classList.remove('hidden');
}

function updateProviderBadge() {
  const { provider, model } = state.settings;
  if (provider && model) {
    const labels = { openai: 'OpenAI', gemini: 'Gemini', groq: 'Groq' };
    dom.providerBadge.textContent = `${labels[provider] || provider} · ${model}`;
  } else {
    dom.providerBadge.textContent = '—';
  }
}

function populateModelDropdown(provider, selectEl, selectedModel) {
  selectEl.innerHTML = '';
  const options = MODEL_OPTIONS[provider] || [];
  options.forEach(opt => {
    const el = document.createElement('option');
    el.value = opt.value;
    el.textContent = opt.label;
    selectEl.appendChild(el);
  });
  if (selectedModel && options.find(o => o.value === selectedModel)) {
    selectEl.value = selectedModel;
  } else if (options.length > 0) {
    selectEl.value = options[0].value;
  }
}

function autoResizeTextarea() {
  const el = dom.userInput;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function showSettingsSaveMsg(msg, type) {
  dom.settingsSaveMsg.textContent = msg;
  dom.settingsSaveMsg.className = type;
  clearTimeout(dom.settingsSaveMsg._t);
  dom.settingsSaveMsg._t = setTimeout(() => {
    dom.settingsSaveMsg.textContent = '';
    dom.settingsSaveMsg.className = 'hidden';
  }, 3000);
}

function setLoading(on) {
  state.sending = on;
  dom.loadingIndicator.classList.toggle('hidden', !on);
  dom.btnSend.disabled = on;
  if (on) scrollToBottom();
}

function scrollToBottom() {
  const area = document.getElementById('messages-area');
  area.scrollTop = area.scrollHeight;
}

function formatDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// ─── Settings handler ─────────────────────────────────────────────────────────

async function handleSaveSettings() {
  const provider = dom.settingProvider.value;
  const model    = dom.settingModel.value;
  const apiKey   = dom.settingApikey.value.trim();

  if (!provider || !model || !apiKey) {
    showSettingsSaveMsg('Provider, model, and API key are required.', 'error');
    return;
  }

  state.settings.provider     = provider;
  state.settings.model        = model;
  state.settings.apiKey       = apiKey;
  state.settings.supabaseUrl  = dom.settingSupabaseUrl.value.trim().replace(/\/$/, '');
  state.settings.supabaseKey  = dom.settingSupabaseKey.value.trim();
  state.settings.redisUrl     = dom.settingRedisUrl.value.trim().replace(/\/$/, '');
  state.settings.redisToken   = dom.settingRedisToken.value.trim();

  await saveSettings();
  updateProviderBadge();
  showSettingsSaveMsg('Settings saved!', 'success');
}

// ─── Chat list rendering ──────────────────────────────────────────────────────

function renderChatList() {
  dom.chatList.innerHTML = '';
  if (state.chats.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'padding:10px 8px;font-size:11.5px;color:#555;text-align:center;';
    empty.textContent = 'No chats yet';
    dom.chatList.appendChild(empty);
    return;
  }
  state.chats.forEach(chat => {
    const item = document.createElement('div');
    item.className = 'chat-item' + (chat.id === state.settings.currentChatId ? ' active' : '');
    item.dataset.id = chat.id;

    const info = document.createElement('div');
    info.className = 'chat-item-info';

    const title = document.createElement('div');
    title.className = 'chat-item-title';
    title.textContent = chat.title || 'Untitled';

    const date = document.createElement('div');
    date.className = 'chat-item-date';
    date.textContent = formatDate(chat.created_at);

    info.appendChild(title);
    info.appendChild(date);

    const btnDel = document.createElement('button');
    btnDel.className = 'btn-delete-chat';
    btnDel.title = 'Delete chat';
    btnDel.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="3 6 5 6 21 6"/>
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
      <path d="M10 11v6"/><path d="M14 11v6"/>
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
    </svg>`;

    btnDel.addEventListener('click', e => {
      e.stopPropagation();
      handleDeleteChat(chat.id);
    });

    item.appendChild(info);
    item.appendChild(btnDel);

    item.addEventListener('click', () => handleSelectChat(chat.id));
    dom.chatList.appendChild(item);
  });
}

// ─── Messages rendering ───────────────────────────────────────────────────────

function renderMessages() {
  dom.messagesList.innerHTML = '';

  if (state.messages.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      </svg>
      <span>Start a new conversation</span>`;
    dom.messagesList.appendChild(empty);
    return;
  }

  state.messages.forEach(msg => {
    appendMessageBubble(msg.role, msg.content, msg.created_at);
  });

  scrollToBottom();
}

function appendMessageBubble(role, content, createdAt) {
  // Remove empty state if present
  const emptyState = dom.messagesList.querySelector('.empty-state');
  if (emptyState) emptyState.remove();

  const row = document.createElement('div');
  row.className = `msg-row ${role}`;

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = content;

  const time = document.createElement('div');
  time.className = 'msg-time';
  time.textContent = formatDate(createdAt || new Date().toISOString());

  row.appendChild(bubble);
  row.appendChild(time);
  dom.messagesList.appendChild(row);
  scrollToBottom();
}

function appendErrorBubble(msg) {
  const el = document.createElement('div');
  el.className = 'error-msg';
  el.textContent = msg;
  dom.messagesList.appendChild(el);
  scrollToBottom();
}

// ─── Supabase helpers ─────────────────────────────────────────────────────────

function isSupabaseConfigured() {
  return !!(state.settings.supabaseUrl && state.settings.supabaseKey);
}

async function supabase(method, path, body, query) {
  const result = await chrome.runtime.sendMessage({
    type: 'SUPABASE_CALL',
    payload: {
      supabaseUrl: state.settings.supabaseUrl,
      anonKey:     state.settings.supabaseKey,
      method,
      path,
      body,
      query
    }
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

// ─── Redis helpers ────────────────────────────────────────────────────────────

function isRedisConfigured() {
  return !!(state.settings.redisUrl && state.settings.redisToken);
}

async function redisGet(key) {
  const result = await chrome.runtime.sendMessage({
    type: 'REDIS_CALL',
    payload: {
      redisUrl:  state.settings.redisUrl,
      token:     state.settings.redisToken,
      operation: 'GET',
      key
    }
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

async function redisSet(key, value) {
  const result = await chrome.runtime.sendMessage({
    type: 'REDIS_CALL',
    payload: {
      redisUrl:  state.settings.redisUrl,
      token:     state.settings.redisToken,
      operation: 'SET',
      key,
      value
    }
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

async function redisDel(key) {
  const result = await chrome.runtime.sendMessage({
    type: 'REDIS_CALL',
    payload: {
      redisUrl:  state.settings.redisUrl,
      token:     state.settings.redisToken,
      operation: 'DEL',
      key
    }
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

// ─── Local storage fallback (no Supabase) ────────────────────────────────────

async function localGetChats() {
  return new Promise(resolve => {
    chrome.storage.local.get(['chats'], items => {
      resolve(items.chats || []);
    });
  });
}

async function localSaveChats(chats) {
  return new Promise(resolve => {
    chrome.storage.local.set({ chats }, resolve);
  });
}

async function localGetMessages(chatId) {
  return new Promise(resolve => {
    chrome.storage.local.get([`messages_${chatId}`], items => {
      resolve(items[`messages_${chatId}`] || []);
    });
  });
}

async function localSaveMessages(chatId, messages) {
  return new Promise(resolve => {
    chrome.storage.local.set({ [`messages_${chatId}`]: messages }, resolve);
  });
}

async function localDeleteChat(chatId) {
  const chats = await localGetChats();
  const updated = chats.filter(c => c.id !== chatId);
  await localSaveChats(updated);
  return new Promise(resolve => {
    chrome.storage.local.remove([`messages_${chatId}`], resolve);
  });
}

// ─── Chat loading ─────────────────────────────────────────────────────────────

async function loadChatList() {
  try {
    if (isSupabaseConfigured()) {
      const data = await supabase('GET', 'chats', null, 'select=*&order=created_at.desc');
      state.chats = Array.isArray(data) ? data : [];
    } else {
      state.chats = await localGetChats();
      // Keep local list in most-recent-first order
      state.chats.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
  } catch (err) {
    console.error('loadChatList error:', err);
    state.chats = await localGetChats();
  }
  renderChatList();
}

async function ensureCurrentChat() {
  // If we have a currentChatId that exists in the list, keep it
  if (state.settings.currentChatId) {
    const found = state.chats.find(c => c.id === state.settings.currentChatId);
    if (found) {
      dom.chatTitleLabel.textContent = found.title || 'Untitled';
      return;
    }
  }
  // Otherwise, use the most recent chat or create a new one
  if (state.chats.length > 0) {
    await handleSelectChat(state.chats[0].id);
  } else {
    await handleNewChat();
  }
}

async function loadMessages(chatId) {
  if (!chatId) return;
  try {
    if (isSupabaseConfigured()) {
      const data = await supabase('GET', 'messages', null,
        `chat_id=eq.${chatId}&select=*&order=created_at.asc`);
      state.messages = Array.isArray(data) ? data : [];
    } else {
      state.messages = await localGetMessages(chatId);
    }
  } catch (err) {
    console.error('loadMessages error:', err);
    state.messages = await localGetMessages(chatId);
  }
  renderMessages();
}

// ─── New chat ─────────────────────────────────────────────────────────────────

async function handleNewChat() {
  const newChat = {
    id:         crypto.randomUUID(),
    title:      'New Chat',
    created_at: new Date().toISOString(),
    provider:   state.settings.provider,
    model:      state.settings.model
  };

  try {
    if (isSupabaseConfigured()) {
      await supabase('POST', 'chats', {
        id:       newChat.id,
        title:    newChat.title,
        provider: newChat.provider,
        model:    newChat.model
      });
    } else {
      const chats = await localGetChats();
      chats.unshift(newChat);
      await localSaveChats(chats);
    }
  } catch (err) {
    console.error('handleNewChat error:', err);
    // Store locally as fallback
    const chats = await localGetChats();
    chats.unshift(newChat);
    await localSaveChats(chats);
  }

  state.chats.unshift(newChat);
  state.messages = [];
  await saveCurrentChatId(newChat.id);
  dom.chatTitleLabel.textContent = newChat.title;
  renderChatList();
  renderMessages();
}

// ─── Select chat ──────────────────────────────────────────────────────────────

async function handleSelectChat(chatId) {
  const chat = state.chats.find(c => c.id === chatId);
  if (!chat) return;

  await saveCurrentChatId(chatId);
  dom.chatTitleLabel.textContent = chat.title || 'Untitled';

  renderChatList();
  await loadMessages(chatId);
}

// ─── Delete chat ──────────────────────────────────────────────────────────────

async function handleDeleteChat(chatId) {
  try {
    if (isSupabaseConfigured()) {
      // Delete messages first (may not have cascade)
      await supabase('DELETE', 'messages', null, `chat_id=eq.${chatId}`);
      await supabase('DELETE', 'chats',    null, `id=eq.${chatId}`);
    } else {
      await localDeleteChat(chatId);
    }
  } catch (err) {
    console.error('handleDeleteChat error:', err);
    await localDeleteChat(chatId);
  }

  // Clear Redis context
  if (isRedisConfigured()) {
    try { await redisDel(`chat:${chatId}:context`); } catch (_) {}
  }

  state.chats = state.chats.filter(c => c.id !== chatId);

  // If deleted the active chat, switch to another or create new
  if (state.settings.currentChatId === chatId) {
    state.messages = [];
    if (state.chats.length > 0) {
      await handleSelectChat(state.chats[0].id);
    } else {
      await saveCurrentChatId(null);
      dom.chatTitleLabel.textContent = 'New Chat';
      renderMessages();
      await handleNewChat();
    }
  } else {
    renderChatList();
  }
}

// ─── Clear memory ─────────────────────────────────────────────────────────────

async function handleClearMemory() {
  const chatId = state.settings.currentChatId;
  if (!chatId) return;

  if (!isRedisConfigured()) {
    appendErrorBubble('Redis is not configured. Memory uses in-session context only.');
    return;
  }

  try {
    await redisDel(`chat:${chatId}:context`);
    // Visual feedback
    const btn = dom.btnClearMemory;
    const orig = btn.innerHTML;
    btn.textContent = 'Memory cleared';
    setTimeout(() => { btn.innerHTML = orig; }, 1500);
  } catch (err) {
    appendErrorBubble('Failed to clear memory: ' + err.message);
  }
}

// ─── Context retrieval ────────────────────────────────────────────────────────

async function getContext(chatId) {
  // Try Redis first
  if (isRedisConfigured()) {
    try {
      const data = await redisGet(`chat:${chatId}:context`);
      if (Array.isArray(data) && data.length > 0) {
        return data.slice(-14); // up to 7 exchanges = 14 messages
      }
    } catch (err) {
      console.warn('Redis GET failed, falling back to Supabase messages', err);
    }
  }

  // Fallback: last 7 messages from state (already loaded from Supabase/local)
  return state.messages.slice(-7).map(m => ({ role: m.role, content: m.content }));
}

async function updateContext(chatId, userMsg, aiMsg) {
  if (!isRedisConfigured()) return;

  try {
    // Get existing context
    let context = [];
    try {
      const data = await redisGet(`chat:${chatId}:context`);
      if (Array.isArray(data)) context = data;
    } catch (_) {}

    context.push({ role: 'user',      content: userMsg });
    context.push({ role: 'assistant', content: aiMsg   });

    // Keep last 14 messages (7 exchanges)
    if (context.length > 14) context = context.slice(-14);

    await redisSet(`chat:${chatId}:context`, context);
  } catch (err) {
    console.warn('updateContext error:', err);
  }
}

// ─── Auto-title ───────────────────────────────────────────────────────────────

async function autoTitleChat(chatId, firstMessage) {
  const title = firstMessage.slice(0, 40).trim() || 'Untitled';

  // Update in-memory list
  const chat = state.chats.find(c => c.id === chatId);
  if (chat) chat.title = title;

  dom.chatTitleLabel.textContent = title;
  renderChatList();

  try {
    if (isSupabaseConfigured()) {
      await supabase('PATCH', 'chats', { title }, `id=eq.${chatId}`);
    } else {
      const chats = await localGetChats();
      const c = chats.find(x => x.id === chatId);
      if (c) { c.title = title; await localSaveChats(chats); }
    }
  } catch (err) {
    console.warn('autoTitleChat error:', err);
  }
}

// ─── Save message ─────────────────────────────────────────────────────────────

async function persistMessage(chatId, role, content) {
  const msg = {
    id:         crypto.randomUUID(),
    chat_id:    chatId,
    role,
    content,
    created_at: new Date().toISOString()
  };

  state.messages.push(msg);

  try {
    if (isSupabaseConfigured()) {
      await supabase('POST', 'messages', {
        id:      msg.id,
        chat_id: msg.chat_id,
        role:    msg.role,
        content: msg.content
      });
    } else {
      await localSaveMessages(chatId, state.messages);
    }
  } catch (err) {
    console.warn('persistMessage error:', err);
    // Still save locally as backup
    await localSaveMessages(chatId, state.messages);
  }

  return msg;
}

// ─── Send message ─────────────────────────────────────────────────────────────

async function handleSend() {
  if (state.sending) return;

  const text = dom.userInput.value.trim();
  if (!text) return;

  const { provider, model, apiKey, systemPrompt } = state.settings;
  if (!apiKey) {
    appendErrorBubble('API key not set. Open Settings to configure.');
    return;
  }

  let chatId = state.settings.currentChatId;
  if (!chatId) {
    await handleNewChat();
    chatId = state.settings.currentChatId;
  }

  const isFirstMessage = state.messages.length === 0;

  // Clear input
  dom.userInput.value = '';
  dom.userInput.style.height = 'auto';

  // Show user bubble immediately
  appendMessageBubble('user', text, new Date().toISOString());

  // Persist user message
  await persistMessage(chatId, 'user', text);

  // Auto-title on first message
  if (isFirstMessage) {
    await autoTitleChat(chatId, text);
  }

  // Start loading
  setLoading(true);

  try {
    // Build context
    const contextMessages = await getContext(chatId);

    // Make sure the very last user message is included in context
    // (it should be from getContext, but if Redis was stale, add it explicitly)
    const hasCurrentMsg = contextMessages.some(
      m => m.role === 'user' && m.content === text
    );
    if (!hasCurrentMsg) {
      contextMessages.push({ role: 'user', content: text });
    }

    // Call AI via background.js
    const result = await chrome.runtime.sendMessage({
      type: 'API_CALL',
      payload: { provider, model, apiKey, messages: contextMessages, systemPrompt }
    });

    if (!result.success) throw new Error(result.error);

    const aiText = result.data;

    // Persist AI response
    await persistMessage(chatId, 'assistant', aiText);

    // Show AI bubble
    appendMessageBubble('assistant', aiText, new Date().toISOString());

    // Update Redis context
    await updateContext(chatId, text, aiText);

  } catch (err) {
    appendErrorBubble('Error: ' + err.message);
  } finally {
    setLoading(false);
  }
}
