const DEFAULT_URL = 'https://temu-asisten-lamaran.autopelamaran.workers.dev';

const viewLogin = document.getElementById('view-login');
const viewMain = document.getElementById('view-main');
const connBadge = document.getElementById('conn-badge');
const btnLogout = document.getElementById('btn-logout');
const statusBox = document.getElementById('status-box');
const inputUrl = document.getElementById('input-url');
const inputPassword = document.getElementById('input-password');
const btnLogin = document.getElementById('btn-login');
const btnClip = document.getElementById('btn-clip');
const btnAutofill = document.getElementById('btn-autofill');
const inputQuestion = document.getElementById('input-question');
const btnAskAi = document.getElementById('btn-ask-ai');
const aiAnswerWrap = document.getElementById('ai-answer-wrap');
const aiAnswerText = document.getElementById('ai-answer-text');
const btnCopyAnswer = document.getElementById('btn-copy-answer');
const linkDashboard = document.getElementById('link-dashboard');

let state = { baseUrl: DEFAULT_URL, token: '' };

function showStatus(msg, kind = 'info') {
  statusBox.textContent = msg;
  statusBox.className = `status ${kind === 'error' ? 'error' : kind === 'success' ? 'success' : ''}`;
  statusBox.classList.remove('hidden');
}

function renderAuthState() {
  const authed = Boolean(state.token);
  viewLogin.classList.toggle('hidden', authed);
  viewMain.classList.toggle('hidden', !authed);
  btnLogout.classList.toggle('hidden', !authed);
  connBadge.textContent = authed ? 'Terhubung · Mode Pribadi' : 'Belum terhubung';
  linkDashboard.href = state.baseUrl;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function sendToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return await chrome.tabs.sendMessage(tabId, message);
  }
}

async function apiFetch(path, init = {}) {
  const res = await fetch(`${state.baseUrl.replace(/\/+$/, '')}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Gagal (${res.status})`);
  }
  return data;
}

chrome.storage.local.get(['baseUrl', 'token'], (saved) => {
  state.baseUrl = saved.baseUrl || DEFAULT_URL;
  state.token = saved.token || '';
  inputUrl.value = state.baseUrl;
  renderAuthState();
});

btnLogin.addEventListener('click', async () => {
  const baseUrl = inputUrl.value.trim().replace(/\/+$/, '');
  const password = inputPassword.value;
  if (!baseUrl || !password) {
    showStatus('Isi URL server Temu dan kata sandi Mode Pribadi.', 'error');
    return;
  }
  try {
    showStatus('Menghubungkan ke server Temu...');
    state.baseUrl = baseUrl;
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    state.token = res.token;
    await chrome.storage.local.set({ baseUrl, token: res.token });
    inputPassword.value = '';
    renderAuthState();
    showStatus('Berhasil terhubung ke Mode Pribadi Temu.', 'success');
  } catch (err) {
    showStatus(err.message || 'Gagal masuk.', 'error');
  }
});

btnLogout.addEventListener('click', async () => {
  state.token = '';
  await chrome.storage.local.remove('token');
  renderAuthState();
  showStatus('Sesi ekstensi diputus.');
});

btnClip.addEventListener('click', async () => {
  try {
    const tab = await getActiveTab();
    if (!tab?.id) throw new Error('Tab aktif tidak ditemukan.');
    showStatus('Membaca halaman lowongan & menjalankan screening AI...');
    const extracted = await sendToTab(tab.id, { type: 'TEMU_EXTRACT_JOB' });
    if (!extracted?.ok) throw new Error('Gagal membaca konten halaman.');

    const res = await apiFetch('/api/w/private/jobs/clip', {
      method: 'POST',
      body: JSON.stringify(extracted.job),
    });

    const j = res.job;
    if (res.deduplicated) {
      showStatus(`Lowongan "${j?.title || extracted.job.title}" sudah ada di Temu (duplikat dicegah).`);
    } else if (j) {
      const hrNote = j.hrEmail ? ` | Email HR terdeteksi: ${j.hrEmail}` : '';
      showStatus(
        `Tersimpan! ${j.title} (${j.company}) · Skor ${j.score}% · Status: ${j.statusLabel}${hrNote}`,
        'success'
      );
    } else {
      showStatus('Lowongan berhasil dikirim ke Temu.', 'success');
    }
  } catch (err) {
    showStatus(err.message || 'Gagal menangkap lowongan.', 'error');
  }
});

btnAutofill.addEventListener('click', async () => {
  try {
    const tab = await getActiveTab();
    if (!tab?.id) throw new Error('Tab aktif tidak ditemukan.');
    showStatus('Mengambil profil terverifikasi & paket Temu...');
    const payload = await apiFetch(
      `/api/w/private/autofill?url=${encodeURIComponent(tab.url || '')}`
    );
    const res = await sendToTab(tab.id, { type: 'TEMU_AUTOFILL_FORM', data: payload });
    const count = res?.result?.filledCount || 0;
    const fields = res?.result?.filledFields || [];
    if (count === 0) {
      showStatus(
        'Tidak ditemukan kolom input kosong yang cocok di halaman ini. Pastikan form lamaran sudah terbuka.'
      );
    } else {
      showStatus(
        `Berhasil mengisi ${count} kolom (${fields.join(', ')}). Periksa kembali lalu klik Submit sendiri.`,
        'success'
      );
    }
  } catch (err) {
    showStatus(err.message || 'Gagal mengisi form.', 'error');
  }
});

btnAskAi.addEventListener('click', async () => {
  const question = inputQuestion.value.trim();
  if (!question) {
    showStatus('Tempel pertanyaan formulir terlebih dahulu.', 'error');
    return;
  }
  try {
    const tab = await getActiveTab();
    let jobTitle = 'Posisi yang dilamar';
    let company = 'Perusahaan';
    if (tab?.id) {
      const ext = await sendToTab(tab.id, { type: 'TEMU_EXTRACT_JOB' }).catch(() => null);
      if (ext?.job) {
        jobTitle = ext.job.title || jobTitle;
        company = ext.job.company || company;
      }
    }
    showStatus('Menyusun jawaban berbasis fakta terverifikasi...');
    const res = await apiFetch('/api/w/private/autofill/answer', {
      method: 'POST',
      body: JSON.stringify({ question, jobTitle, company }),
    });
    aiAnswerText.textContent = res.answer;
    aiAnswerWrap.classList.remove('hidden');
    showStatus(`Draf jawaban siap (${res.provider}). Periksa sebelum menempel.`, 'success');
  } catch (err) {
    showStatus(err.message || 'Gagal membuat jawaban AI.', 'error');
  }
});

btnCopyAnswer.addEventListener('click', async () => {
  await navigator.clipboard.writeText(aiAnswerText.textContent || '');
  showStatus('Jawaban disalin ke clipboard.', 'success');
});
