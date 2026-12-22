(function () {
  function setNativeValue(el, value) {
    if (!value) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea') {
      const proto =
        tag === 'textarea' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(el, value);
      } else {
        el.value = value;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    } else if (el.isContentEditable) {
      el.textContent = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      return false;
    }

    // Subtle visual highlight so user sees every filled field before clicking Submit
    el.style.outline = '2px solid #5e43d4';
    el.style.outlineOffset = '1px';
    return true;
  }

  function getFieldDescriptor(el) {
    const parts = [
      el.getAttribute('name'),
      el.getAttribute('id'),
      el.getAttribute('placeholder'),
      el.getAttribute('aria-label'),
      el.getAttribute('autocomplete'),
    ];
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) parts.push(label.textContent);
    }
    const closestLabel = el.closest('label');
    if (closestLabel) parts.push(closestLabel.textContent);
    const parentText = el.parentElement?.textContent?.slice(0, 140) || '';
    parts.push(parentText);
    return parts.filter(Boolean).join(' ').toLowerCase();
  }

  function extractJobFromPage() {
    const url = window.location.href;
    const host = window.location.hostname.toLowerCase();
    let source = 'manual';
    if (host.includes('linkedin.com')) source = 'linkedin';
    else if (host.includes('glints.com')) source = 'glints';

    const pickText = (selectors) => {
      for (const sel of selectors) {
        const node = document.querySelector(sel);
        const text = node?.textContent?.replace(/\s+/g, ' ').trim();
        if (text && text.length > 1) return text;
      }
      return '';
    };

    const title =
      pickText([
        '.job-details-jobs-unified-top-card__job-title h1',
        '.top-card-layout__title',
        'h1[class*="JobTitle"]',
        'h1',
      ]) || document.title.split('|')[0].split('-')[0].trim();

    const company =
      pickText([
        '.job-details-jobs-unified-top-card__company-name a',
        '.job-details-jobs-unified-top-card__company-name',
        '.topcard__org-name-link',
        '[class*="CompanyName"] a',
        '[class*="company"]',
      ]) || host.replace(/^www\./, '').split('.')[0];

    const location =
      pickText([
        '.job-details-jobs-unified-top-card__primary-description-container',
        '.topcard__flavor--bullet',
        '[class*="Location"]',
      ]) || 'Indonesia';

    const descNode =
      document.querySelector('#job-details') ||
      document.querySelector('.jobs-description__content') ||
      document.querySelector('[class*="JobDescription"]') ||
      document.querySelector('main') ||
      document.body;

    const description = (descNode?.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 8000);

    return { title, company, location, applyUrl: url, description, source };
  }

  function autofillForm(data) {
    const profile = data.profile || {};
    const matchedJob = data.matchedJob || null;
    const bank = Array.isArray(data.answerBank) ? data.answerBank : [];

    const salaryAns = bank.find((b) => b.category === 'salary')?.answerText || '';
    const availAns = bank.find((b) => b.category === 'availability')?.answerText || '';
    const motivAns =
      matchedJob?.answerDraftText ||
      bank.find((b) => b.category === 'motivation')?.answerText ||
      '';
    const coverLetter = matchedJob?.letterDraftText || matchedJob?.cvDraftText || profile.cvSummary || '';

    const inputs = Array.from(
      document.querySelectorAll(
        'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([disabled]), textarea:not([disabled]), [contenteditable="true"]'
      )
    );

    let filledCount = 0;
    const filledFields = [];

    for (const el of inputs) {
      // Skip already-filled inputs so we don't overwrite user edits
      const currentVal = el.isContentEditable ? el.textContent?.trim() : el.value?.trim();
      if (currentVal && currentVal.length > 0) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const desc = getFieldDescriptor(el);
      const isTextarea = el.tagName.toLowerCase() === 'textarea' || el.isContentEditable;
      let val = '';
      let label = '';

      if (/email|e-mail|surel/.test(desc)) {
        val = profile.email;
        label = 'Email';
      } else if (/phone|telp|telepon|mobile|whatsapp|hp\b/.test(desc)) {
        val = profile.phone;
        label = 'Nomor HP';
      } else if (/linkedin/.test(desc)) {
        val = profile.linkedinUrl;
        label = 'LinkedIn';
      } else if (/github/.test(desc)) {
        val = profile.githubUrl;
        label = 'GitHub';
      } else if (/portfolio|portofolio|website|web pribadi|personal site/.test(desc)) {
        val = profile.portfolioUrl || profile.githubUrl;
        label = 'Portofolio';
      } else if (/city|kota|domisili|location|lokasi|address|alamat/.test(desc) && !isTextarea) {
        val = profile.location;
        label = 'Domisili';
      } else if (/full\s*name|nama\s*lengkap|your\s*name|^name\b/.test(desc) && !isTextarea) {
        val = profile.displayName;
        label = 'Nama';
      } else if (/salary|gaji|kompensasi|ekspektasi/.test(desc)) {
        val = salaryAns;
        label = 'Ekspektasi gaji';
      } else if (/notice\s*period|kapan\s*bisa\s*mulai|availability|start\s*date/.test(desc)) {
        val = availAns;
        label = 'Ketersediaan';
      } else if (/cover\s*letter|surat\s*pengantar|ringkasan|about\s*you|tentang\s*anda/.test(desc) && isTextarea) {
        val = coverLetter;
        label = 'Surat pengantar / Ringkasan';
      } else if (/why|mengapa|tertarik|motivation|motivasi/.test(desc) && isTextarea) {
        val = motivAns || coverLetter;
        label = 'Motivasi';
      }

      if (val && setNativeValue(el, val)) {
        filledCount++;
        filledFields.push(label);
      }
    }

    return { filledCount, filledFields: Array.from(new Set(filledFields)) };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'TEMU_EXTRACT_JOB') {
      sendResponse({ ok: true, job: extractJobFromPage() });
      return true;
    }
    if (msg?.type === 'TEMU_AUTOFILL_FORM') {
      sendResponse({ ok: true, result: autofillForm(msg.data) });
      return true;
    }
    return false;
  });
})();
