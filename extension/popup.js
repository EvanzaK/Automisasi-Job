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
const btnScanList = document.getElementById('btn-scan-list');
const btnAutofill = document.getElementById('btn-autofill');
const btnMarkApplied = document.getElementById('btn-mark-applied');
const inputQuestion = document.getElementById('input-question');
const btnAskAi = document.getElementById('btn-ask-ai');
const aiAnswerWrap = document.getElementById('ai-answer-wrap');
const aiAnswerText = document.getElementById('ai-answer-text');
const btnCopyAnswer = document.getElementById('btn-copy-answer');
const linkDashboard = document.getElementById('link-dashboard');

let state = { baseUrl: DEFAULT_URL, token: '', matchedJobId: null };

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

async function fetchPdfBase64(path) {
  const res = await fetch(`${state.baseUrl.replace(/\/+$/, '')}${path}`, {
    headers: state.token ? { Authorization: `Bearer ${state.token}` } : {},
  });
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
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
  state.matchedJobId = null;
  await chrome.storage.local.remove('token');
  btnMarkApplied.classList.add('hidden');
  renderAuthState();
  showStatus('Sesi ekstensi diputus.');
});

// 1. Full-form autofill + Auto-upload PDF CV + Batch AI custom question answers
btnAutofill.addEventListener('click', async () => {
  try {
    const tab = await getActiveTab();
    if (!tab?.id) throw new Error('Tab aktif tidak ditemukan.');
    showStatus('Mengambil profil terverifikasi, paket disetujui & PDF CV...');

    const payload = await apiFetch(
      `/api/w/private/autofill?url=${encodeURIComponent(tab.url || '')}`
    );

    if (payload.matchedJob?.id) {
      state.matchedJobId = payload.matchedJob.id;
      btnMarkApplied.classList.remove('hidden');
    }

    // Download real ATS PDF (job-specific if approved, else profile CV PDF)
    const pdfPath =
      payload.matchedJob?.id && payload.matchedJob?.cvApproved
        ? `/api/w/private/jobs/${payload.matchedJob.id}/cv.pdf`
        : '/api/w/private/profile/cv.pdf';
    const pdfBase64 = await fetchPdfBase64(pdfPath).catch(() => null);
    const safeName = (payload.profile?.displayName || 'CV').replace(/[^a-z0-9]+/gi, '_');
    const pdfFilename = payload.matchedJob?.title
      ? `CV_${safeName}_${payload.matchedJob.title.replace(/[^a-z0-9]+/gi, '_')}.pdf`
      : `CV_${safeName}.pdf`;

    const fillRes = await sendToTab(tab.id, {
      type: 'TEMU_AUTOFILL_FORM',
      data: { ...payload, pdfBase64, pdfFilename },
    });

    const result = fillRes?.result || {
      filledCount: 0,
      pdfAttached: 0,
      filledFields: [],
      openQuestions: [],
    };

    let aiAnsweredCount = 0;
    if (result.openQuestions && result.openQuestions.length > 0) {
      showStatus(
        `Mengisi ${result.openQuestions.length} pertanyaan custom di halaman memakai Bank Jawaban & Workers AI...`
      );
      const ext = await sendToTab(tab.id, { type: 'TEMU_EXTRACT_JOB' }).catch(() => null);
      const batchRes = await apiFetch('/api/w/private/autofill/answers-batch', {
        method: 'POST',
        body: JSON.stringify({
          jobTitle: payload.matchedJob?.title || ext?.job?.title || 'Posisi yang dilamar',
          company: payload.matchedJob?.company || ext?.job?.company || 'Perusahaan',
          questions: result.openQuestions,
        }),
      });
      const applyRes = await sendToTab(tab.id, {
        type: 'TEMU_APPLY_BATCH_ANSWERS',
        answers: batchRes.answers || [],
      });
      aiAnsweredCount = applyRes?.applied || 0;
    }

    const totalFilled = result.filledCount + aiAnsweredCount;
    if (totalFilled === 0 && result.pdfAttached === 0) {
      showStatus(
        'Tidak ditemukan kolom form kosong di halaman ini. Pastikan formulir lamaran sudah terbuka.'
      );
    } else {
      const parts = [];
      if (result.filledCount > 0) parts.push(`${result.filledCount} kolom profil/pilihan`);
      if (result.pdfAttached > 0) parts.push(`PDF CV terlampir`);
      if (aiAnsweredCount > 0) parts.push(`${aiAnsweredCount} pertanyaan custom dijawab AI`);
      showStatus(
        `Selesai mengisi: ${parts.join(', ')}. Periksa kembali lalu klik Submit sendiri.`,
        'success'
      );
    }
  } catch (err) {
    showStatus(err.message || 'Gagal mengisi form.', 'error');
  }
});

// Mark matched job applied after user submits form
btnMarkApplied.addEventListener('click', async () => {
  if (!state.matchedJobId) return;
  try {
    showStatus('Mencatat status lamaran terkirim di Temu...');
    await apiFetch(`/api/w/private/jobs/${state.matchedJobId}/apply`, {
      method: 'POST',
      body: JSON.stringify({
        mode: 'manual_confirm',
        proofNote: 'Dilamar melalui form situs dengan bantuan Temu Autofill Companion v2.',
      }),
    });
    btnMarkApplied.classList.add('hidden');
    showStatus('Lamaran tercatat terkirim di riwayat Temu!', 'success');
  } catch (err) {
    showStatus(err.message || 'Gagal mencatat lamaran.', 'error');
  }
});

// 2a. Clip single job page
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
    if (j?.id) {
      state.matchedJobId = j.id;
      btnMarkApplied.classList.remove('hidden');
    }
    if (res.deduplicated) {
      showStatus(`Lowongan "${j?.title || extracted.job.title}" sudah ada di Temu (duplikat dicegah).`);
    } else if (j) {
      const hrNote = j.hrEmail ? ` | Email HR: ${j.hrEmail}` : '';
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

// 2b. Batch scan Glints / LinkedIn / web job listing page
btnScanList.addEventListener('click', async () => {
  try {
    const tab = await getActiveTab();
    if (!tab?.id) throw new Error('Tab aktif tidak ditemukan.');
    showStatus('Memindai seluruh kartu lowongan pada halaman ini...');
    const scanned = await sendToTab(tab.id, { type: 'TEMU_SCAN_LISTING' });
    const items = scanned?.data?.items || [];
    if (items.length === 0) {
      showStatus(
        'Tidak menemukan daftar kartu lowongan di halaman ini. Buka halaman pencarian Glints/LinkedIn/web loker.'
      );
      return;
    }
    showStatus(`Mengirim ${items.length} lowongan ke Temu untuk difilter otomatis...`);
    const res = await apiFetch('/api/w/private/jobs/clip-batch', {
      method: 'POST',
      body: JSON.stringify({
        source: scanned.data.source,
        items,
      }),
    });
    showStatus(
      `Berhasil memindai ${items.length} kartu: ${res.importedCount} lowongan baru masuk & dievaluasi, ${res.duplicateCount} duplikat dilewati.`,
      'success'
    );
  } catch (err) {
    showStatus(err.message || 'Gagal memindai daftar loker.', 'error');
  }
});

// 3. Manual single AI question helper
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
