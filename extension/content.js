(function () {
  function markHighlight(el) {
    el.style.outline = '2px solid #5e43d4';
    el.style.outlineOffset = '1px';
  }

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

    markHighlight(el);
    return true;
  }

  function setSelectByKeywords(selectEl, keywords) {
    const options = Array.from(selectEl.options || []);
    for (const kw of keywords) {
      const re = kw instanceof RegExp ? kw : new RegExp(kw, 'i');
      const match = options.find((opt) => opt.value && (re.test(opt.text) || re.test(opt.value)));
      if (match) {
        selectEl.value = match.value;
        selectEl.dispatchEvent(new Event('input', { bubbles: true }));
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        markHighlight(selectEl);
        return true;
      }
    }
    return false;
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
    const groupContainer = el.closest('fieldset, .field, .form-group, [role="group"], [class*="question"]');
    if (groupContainer) {
      const heading = groupContainer.querySelector('legend, label, h3, h4, p');
      if (heading) parts.push(heading.textContent);
    }
    const parentText = el.parentElement?.textContent?.slice(0, 140) || '';
    parts.push(parentText);
    return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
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

  /**
   * Modul 2 v2: Scan multiple job cards on Glints, LinkedIn, or web job listing pages.
   */
  function scanJobListingCards() {
    const host = window.location.hostname.toLowerCase();
    const source = host.includes('linkedin.com')
      ? 'linkedin'
      : host.includes('glints.com')
        ? 'glints'
        : 'manual';

    const seen = new Set();
    const items = [];

    const anchors = Array.from(
      document.querySelectorAll(
        'a[href*="/jobs/view/"], a[href*="/opportunities/jobs/"], a[href*="/job/"], a[href*="/careers/"]'
      )
    );

    for (const a of anchors) {
      if (items.length >= 20) break;
      const href = a.href;
      if (!href || seen.has(href)) continue;

      const title = (a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!title || title.length < 3 || title.length > 140) continue;
      if (/^(lihat|view|apply|lamar|next|previous|sign in|masuk)/i.test(title)) continue;

      const card = a.closest('li, article, [class*="JobCard"], [class*="job-card"], [class*="CompactOpportunityCard"], div') || a.parentElement;
      const cardLines = (card?.innerText || '')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 1 && l !== title);

      const company = cardLines[0]?.slice(0, 100) || host.replace(/^www\./, '');
      const location =
        cardLines.find((l) => /jakarta|semarang|bandung|surabaya|yogyakarta|indonesia|remote|hybrid/i.test(l)) ||
        cardLines[1] ||
        'Indonesia';
      const description = cardLines.slice(0, 8).join(' ').slice(0, 600);

      seen.add(href);
      items.push({ title, company, location, applyUrl: href, description });
    }

    return { source, items };
  }

  /**
   * Modul 2 v2: Attach a real PDF File object to visible <input type="file"> using DataTransfer API.
   */
  function attachPdfToFileInputs(pdfBase64, filename) {
    if (!pdfBase64) return 0;
    const binary = atob(pdfBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const file = new File([bytes], filename || 'CV.pdf', { type: 'application/pdf' });

    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]:not([disabled])'));
    let attached = 0;
    for (const input of fileInputs) {
      const accept = (input.getAttribute('accept') || '').toLowerCase();
      const desc = getFieldDescriptor(input).toLowerCase();
      // Skip explicit image/avatar-only upload inputs
      if (accept && accept.includes('image/') && !accept.includes('pdf') && !/cv|resume/.test(desc)) {
        continue;
      }
      if (input.files && input.files.length > 0) continue;

      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        markHighlight(input.parentElement || input);
        attached++;
      } catch {
        // Ignore protected shadow/custom file inputs
      }
    }
    return attached;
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
    const coverLetter =
      matchedJob?.letterDraftText || matchedJob?.cvDraftText || profile.cvSummary || '';

    const filledFields = [];
    let filledCount = 0;

    // 1. Attach PDF CV if provided
    const pdfAttached = attachPdfToFileInputs(data.pdfBase64, data.pdfFilename);
    if (pdfAttached > 0) {
      filledFields.push(`PDF CV (${data.pdfFilename || 'CV.pdf'})`);
    }

    // 2. Fill text, email, tel, url, textarea, contenteditable
    const inputs = Array.from(
      document.querySelectorAll(
        'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([disabled]), textarea:not([disabled]), [contenteditable="true"]'
      )
    );

    const openQuestions = [];
    let qSeq = 0;

    for (const el of inputs) {
      const currentVal = el.isContentEditable ? el.textContent?.trim() : el.value?.trim();
      if (currentVal && currentVal.length > 0) continue;
      if (!isVisible(el)) continue;

      const rawDesc = getFieldDescriptor(el);
      const desc = rawDesc.toLowerCase();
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
        label = 'Surat pengantar';
      } else if (/why|mengapa|tertarik|motivation|motivasi/.test(desc) && isTextarea) {
        val = motivAns || coverLetter;
        label = 'Motivasi';
      }

      if (val && setNativeValue(el, val)) {
        filledCount++;
        filledFields.push(label);
      } else if (
        (isTextarea || /\?|mengapa|why|ceritakan|describe|tell us|pengalaman|experience|proyek|project/.test(desc)) &&
        rawDesc.length >= 6 &&
        openQuestions.length < 8
      ) {
        const qid = `temu-q-${++qSeq}`;
        el.setAttribute('data-temu-qid', qid);
        openQuestions.push({ fieldId: qid, question: rawDesc.slice(0, 260) });
      }
    }

    // 3. Fill <select> dropdowns (country, education, work mode)
    const selects = Array.from(document.querySelectorAll('select:not([disabled])'));
    for (const sel of selects) {
      if (!isVisible(sel) || sel.selectedIndex > 0) continue;
      const desc = getFieldDescriptor(sel).toLowerCase();
      if (/country|negara|location|lokasi|wilayah/.test(desc)) {
        if (setSelectByKeywords(sel, [/indonesia/i, /\+62/])) {
          filledCount++;
          filledFields.push('Negara/Lokasi');
        }
      } else if (/education|pendidikan|degree|gelar/.test(desc)) {
        if (setSelectByKeywords(sel, [/bachelor|sarjana|s1|undergraduate/i])) {
          filledCount++;
          filledFields.push('Pendidikan');
        }
      } else if (/work\s*mode|pola\s*kerja|arrangement|remote/.test(desc)) {
        if (setSelectByKeywords(sel, [/remote|hybrid|hibrida/i])) {
          filledCount++;
          filledFields.push('Pola kerja');
        }
      }
    }

    // 4. Fill radio buttons for common Indonesia / work authorization / availability questions
    const radioGroups = new Map();
    for (const radio of Array.from(document.querySelectorAll('input[type="radio"]:not([disabled])'))) {
      if (!isVisible(radio) || !radio.name) continue;
      if (!radioGroups.has(radio.name)) radioGroups.set(radio.name, []);
      radioGroups.get(radio.name).push(radio);
    }
    for (const [, radios] of radioGroups) {
      if (radios.some((r) => r.checked)) continue;
      const groupText = getFieldDescriptor(radios[0]).toLowerCase();
      if (/indonesia|authorized|izin kerja|bersedia|available|relocate/.test(groupText)) {
        const yesRadio = radios.find((r) => {
          const rLabel = getFieldDescriptor(r).toLowerCase();
          return /\b(ya|yes|indonesia|bersedia)\b/.test(rLabel);
        });
        if (yesRadio) {
          yesRadio.click();
          markHighlight(yesRadio.parentElement || yesRadio);
          filledCount++;
          filledFields.push('Pilihan radio');
        }
      }
    }

    return {
      filledCount,
      pdfAttached,
      filledFields: Array.from(new Set(filledFields)),
      openQuestions,
    };
  }

  function applyBatchAnswers(answers) {
    let applied = 0;
    for (const item of answers || []) {
      const el = document.querySelector(`[data-temu-qid="${CSS.escape(item.fieldId)}"]`);
      if (el && item.answer && setNativeValue(el, item.answer)) {
        applied++;
      }
    }
    return applied;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'TEMU_EXTRACT_JOB') {
      sendResponse({ ok: true, job: extractJobFromPage() });
      return true;
    }
    if (msg?.type === 'TEMU_SCAN_LISTING') {
      sendResponse({ ok: true, data: scanJobListingCards() });
      return true;
    }
    if (msg?.type === 'TEMU_AUTOFILL_FORM') {
      sendResponse({ ok: true, result: autofillForm(msg.data) });
      return true;
    }
    if (msg?.type === 'TEMU_APPLY_BATCH_ANSWERS') {
      sendResponse({ ok: true, applied: applyBatchAnswers(msg.answers) });
      return true;
    }
    return false;
  });
})();
