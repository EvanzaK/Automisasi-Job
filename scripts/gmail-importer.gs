/**
 * Temu - Google Apps Script (Modul 1 + Modul 3)
 * 1. Menarik notifikasi email LinkedIn & Glints (HTML + plain text) setiap 15 menit.
 * 2. Memproses antrean Outbox Email HR: membuat lampiran PDF CV ATS-friendly & mengirim langsung lewat Gmail Anda.
 *
 * Script Properties wajib:
 * - TEMU_API_URL = https://temu-asisten-lamaran.autopelamaran.workers.dev/api/import/email
 * - TEMU_IMPORT_TOKEN = <IMPORT_WEBHOOK_SECRET>
 *
 * Catatan: base URL untuk outbox otomatis diturunkan dari TEMU_API_URL (menghapus "/api/import/email").
 */

var LABEL_SOURCE = 'Temu/Lowongan';
var LABEL_PROCESSED = 'Temu/Terproses';

function syncJobNotifications() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    Logger.log('Sinkronisasi sebelumnya masih berjalan; melewati pemicu ini.');
    return;
  }

  try {
    var props = PropertiesService.getScriptProperties();
    var apiUrl = props.getProperty('TEMU_API_URL');
    var importToken = props.getProperty('TEMU_IMPORT_TOKEN');
    if (!apiUrl || !importToken) {
      throw new Error('Atur Script Properties TEMU_API_URL dan TEMU_IMPORT_TOKEN terlebih dahulu.');
    }

    var baseUrl = apiUrl.replace(/\/api\/import\/email\/?$/, '');

    // 1. Impor email notifikasi LinkedIn & Glints (HTML + plain text)
    importIncomingNotifications_(apiUrl, importToken);

    // 2. Kirim email HR yang sudah disetujui dan mengantre di Outbox
    processEmailOutbox_(baseUrl, importToken);
  } finally {
    lock.releaseLock();
  }
}

function importIncomingNotifications_(apiUrl, importToken) {
  var sourceLabel = GmailApp.getUserLabelByName(LABEL_SOURCE);
  if (!sourceLabel) {
    Logger.log('Label Gmail "' + LABEL_SOURCE + '" belum dibuat.');
    return;
  }

  var processedLabel =
    GmailApp.getUserLabelByName(LABEL_PROCESSED) || GmailApp.createLabel(LABEL_PROCESSED);

  var threads = sourceLabel.getThreads(0, 20);
  for (var i = 0; i < threads.length; i++) {
    var thread = threads[i];
    var messages = thread.getMessages();
    var allMessagesSynced = true;

    for (var j = 0; j < messages.length; j++) {
      var msg = messages[j];
      var from = (msg.getFrom() || '').toLowerCase();
      var subject = msg.getSubject() || '';
      var plainBody = msg.getPlainBody() || '';
      var htmlBody = msg.getBody() || '';
      var source = detectSource_(from, subject, plainBody + ' ' + htmlBody);
      if (!source) {
        continue;
      }

      var payload = {
        workspace: 'private',
        source: source,
        messageId: msg.getId(),
        subject: subject,
        bodyText: plainBody.substring(0, 14000),
        // Modul 1: kirim potongan HTML agar kartu lowongan asli LinkedIn & Glints terbaca akurat
        bodyHtml: htmlBody.substring(0, 45000),
      };

      var response = UrlFetchApp.fetch(apiUrl, {
        method: 'post',
        contentType: 'application/json',
        headers: {
          'X-Temu-Import-Token': importToken,
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
      });

      var code = response.getResponseCode();
      if (code < 200 || code >= 300) {
        allMessagesSynced = false;
        Logger.log('Gagal impor pesan ' + msg.getId() + ': HTTP ' + code + ' ' + response.getContentText());
      }
    }

    if (allMessagesSynced) {
      thread.addLabel(processedLabel);
      thread.removeLabel(sourceLabel);
    }
  }
}

/**
 * Modul 3: Ambil email HR yang sudah disetujui di Outbox, buat lampiran PDF CV, dan kirim via Gmail.
 */
function processEmailOutbox_(baseUrl, importToken) {
  var pendingRes = UrlFetchApp.fetch(baseUrl + '/api/outbox/pending', {
    method: 'get',
    headers: { 'X-Temu-Import-Token': importToken },
    muteHttpExceptions: true,
  });

  if (pendingRes.getResponseCode() !== 200) {
    Logger.log('Gagal membaca outbox: HTTP ' + pendingRes.getResponseCode());
    return;
  }

  var parsed = JSON.parse(pendingRes.getContentText());
  var items = parsed.items || [];
  if (items.length === 0) return;

  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    try {
      var pdfBlob = Utilities.newBlob(item.cvHtml, 'text/html', item.cvFilename.replace(/\.pdf$/i, '.html'))
        .getAs('application/pdf')
        .setName(item.cvFilename || 'CV.pdf');

      GmailApp.sendEmail(item.toEmail, item.subject, item.bodyText, {
        attachments: [pdfBlob],
      });

      // Cari ID pesan terkirim terakhir untuk bukti pengiriman
      var sentThreads = GmailApp.search('to:' + item.toEmail + ' in:sent', 0, 1);
      var gmailMsgId = null;
      if (sentThreads.length > 0) {
        var sentMsgs = sentThreads[0].getMessages();
        gmailMsgId = sentMsgs[sentMsgs.length - 1].getId();
      }

      reportOutboxResult_(baseUrl, importToken, item.id, {
        status: 'sent',
        gmailMessageId: gmailMsgId,
        errorMessage: null,
      });
      Logger.log('Outbox terkirim ke ' + item.toEmail + ' (' + item.id + ')');
    } catch (err) {
      reportOutboxResult_(baseUrl, importToken, item.id, {
        status: 'failed',
        gmailMessageId: null,
        errorMessage: String(err),
      });
      Logger.log('Outbox gagal ' + item.id + ': ' + String(err));
    }
  }
}

function reportOutboxResult_(baseUrl, importToken, outboxId, payload) {
  UrlFetchApp.fetch(baseUrl + '/api/outbox/' + outboxId + '/result', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-Temu-Import-Token': importToken },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
}

function detectSource_(from, subject, body) {
  var header = (from + ' ' + subject).toLowerCase();
  if (header.indexOf('linkedin') !== -1) return 'linkedin';
  if (header.indexOf('glints') !== -1) return 'glints';
  var snippet = (body || '').substring(0, 6000).toLowerCase();
  if (snippet.indexOf('linkedin.com') !== -1 || snippet.indexOf('linkedin') !== -1) return 'linkedin';
  if (snippet.indexOf('glints.com') !== -1 || snippet.indexOf('glints') !== -1) return 'glints';
  return null;
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncJobNotifications') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('syncJobNotifications').timeBased().everyMinutes(15).create();
  Logger.log('Pemicu tiap 15 menit berhasil dipasang!');
}
