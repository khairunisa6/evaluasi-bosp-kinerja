/**
 * ============================================================================
 * FRONTEND STATIS GITHUB PAGES — Dashboard Evaluasi Pelaksanaan BOSP Kinerja
 * File: scripts.js
 * ============================================================================
 * GANTI nilai API_URL di bawah dengan URL Aplikasi Web (`/exec`) dari
 * project Google Apps Script AKUN GMAIL UTAMA (BUKAN URL relay belajar.id!).
 *
 * URL ini aman berada di frontend publik karena seluruh aksi Admin tetap
 * dilindungi PIN Admin & token sesi CacheService di server Google Apps Script.
 */
const API_URL = 'https://script.google.com/macros/s/AKfycbzQbHDuB5sgOxf80zhltDB0FJv6Oncq-0uHdA9Lc0RElUnnWmRn4CR-O03-cbI103mr/exec';

const APP_STATE = {
  materiOptions: [],
  masterPeserta: [],
  masterPenyusun: [],
  questions: [],
  uploadConfig: { MAX_FILE_SIZE_MB: 10, MAX_TOTAL_SIZE_MB: 25, MAX_FILES: 5 },
  selectedFiles: [],
  pnSelectedFiles: [],
  pnAutoFilledEmail: false,
  pnAutoFilledMateri: false,
  autoTrigger: { active: false, hour: 7 },
  emailMode: 'gmail',
  adminToken: sessionStorage.getItem('BOSP_ADMIN_TOKEN') || '',
  adminSubTab: 'peserta',
  adminStats: null,
  adminAutoTrigger: null,
  adminQuotaReserve: 2,
  adminPesertaRows: [],
  adminPenyusunRows: [],
  adminSettings: {}
};

/* ==================== HELPER PEMANGGILAN API JSON (fetch) ==================== */
function isApiConfigured() {
  return Boolean(
    API_URL &&
    /^https:\/\/script\.google\.com\/macros\//i.test(API_URL) &&
    API_URL.indexOf('GANTI_DENGAN_') === -1
  );
}

/**
 * Memanggil endpoint `doPost(e)` Google Apps Script dengan `Content-Type: text/plain;charset=utf-8`
 * agar browser tidak mengirim request CORS preflight (`OPTIONS`) yang ditolak Apps Script.
 * @param {string} action Nama aksi backend.
 * @param {Object} params Parameter payload tambahan.
 * @return {Promise<*>} Data balasan dari field `json.data`.
 */
async function callGasApi(action, params) {
  if (!isApiConfigured()) {
    throw new Error('URL API Backend (API_URL) belum diatur pada file scripts.js.');
  }

  const payload = Object.assign({ action: action }, params || {});
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payload),
    redirect: 'follow'
  });

  const rawText = await response.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch (parseErr) {
    throw new Error(
      'Respons server bukan JSON yang valid (HTTP ' + response.status + '). ' +
      'Pastikan Web App backend akun Gmail di-deploy dengan akses "Siapa saja" (Anyone) dan API_URL berakhiran /exec.'
    );
  }

  if (!response.ok || !json || json.ok === false) {
    throw new Error((json && json.error) || ('Permintaan ke server gagal (HTTP ' + response.status + ').'));
  }

  return json.data;
}

document.addEventListener('DOMContentLoaded', function () {
  setupDropzone();
  setupPnDropzone();
  populateTriggerHourOptions();

  if (!isApiConfigured()) {
    const banner = document.getElementById('apiConfigBanner');
    if (banner) {
      banner.innerHTML =
        '<strong>Konfigurasi Diperlukan:</strong> Isi variabel <code>API_URL</code> di baris paling atas file ' +
        '<code>scripts.js</code> dengan URL Aplikasi Web (<code>/exec</code>) dari project Google Apps Script akun Gmail utama, ' +
        'lalu unggah ulang <code>scripts.js</code> ke repositori GitHub Anda.';
      banner.classList.remove('hidden');
    }
    document.getElementById('questionsContainer').innerHTML =
      '<div class="alert alert-warning">Menunggu konfigurasi <code>API_URL</code> di <code>scripts.js</code>.</div>';
    return;
  }

  loadInitialForm();
});

/* ==================== NAVIGASI VIEW ==================== */
function switchView(view) {
  document.getElementById('viewPeserta').classList.toggle('hidden', view !== 'peserta');
  document.getElementById('viewPenyusun').classList.toggle('hidden', view !== 'penyusun');
  document.getElementById('viewAdmin').classList.toggle('hidden', view !== 'admin');

  document.getElementById('tabBtnPeserta').classList.toggle('active', view === 'peserta');
  document.getElementById('tabBtnPenyusun').classList.toggle('active', view === 'penyusun');
  document.getElementById('tabBtnAdmin').classList.toggle('active', view === 'admin');

  if (view === 'admin') {
    if (APP_STATE.adminToken) {
      document.getElementById('adminLoginCard').classList.add('hidden');
      document.getElementById('adminContent').classList.remove('hidden');
      loadAdminDashboard();
    } else {
      document.getElementById('adminLoginCard').classList.remove('hidden');
      document.getElementById('adminContent').classList.add('hidden');
    }
  }
}

function switchAdminSubTab(tab) {
  APP_STATE.adminSubTab = tab === 'penyusun' ? 'penyusun' : 'peserta';
  document.getElementById('adminSubTabPeserta').classList.toggle('active', APP_STATE.adminSubTab === 'peserta');
  document.getElementById('adminSubTabPenyusun').classList.toggle('active', APP_STATE.adminSubTab === 'penyusun');

  const syncBtn = document.getElementById('btnSyncPending');
  if (APP_STATE.adminSubTab === 'penyusun') {
    syncBtn.textContent = 'Kirim Tertunda (Penyusun/Narasumber)';
  } else {
    syncBtn.textContent = 'Kirim Tertunda (Peserta Fasnas)';
  }

  renderAdminKpis();
  renderAdminTable();
}

/* ==================== LOAD DATA AWAL, MASTER & PERTANYAAN ==================== */
async function loadInitialForm() {
  try {
    const data = await callGasApi('getInitialData');
    if (!data) return;

    if (data.appTitle) {
      document.title = data.appTitle;
      document.getElementById('headerTitle').textContent = data.appTitle;
    }
    if (data.appSubtitle) {
      document.getElementById('headerSubtitle').textContent = data.appSubtitle;
    }

    APP_STATE.materiOptions = data.materiOptions || [];
    APP_STATE.masterPeserta = data.masterPeserta || [];
    APP_STATE.masterPenyusun = data.masterPenyusun || [];
    APP_STATE.questions = data.questions || [];
    APP_STATE.emailMode = data.emailMode || 'gmail';
    if (data.autoTrigger) {
      APP_STATE.autoTrigger = data.autoTrigger;
    }

    if (data.uploadConfig) {
      APP_STATE.uploadConfig = data.uploadConfig;
      const maxFiles = data.uploadConfig.MAX_FILES || 5;
      const maxFileMb = data.uploadConfig.MAX_FILE_SIZE_MB || 10;
      const maxTotalMb = data.uploadConfig.MAX_TOTAL_SIZE_MB || 25;

      document.getElementById('dropzoneSub').textContent =
        'Maksimal ' + maxFiles + ' file, maks ' + maxFileMb + ' MB/file (total maks ' + maxTotalMb + ' MB)';

      const pnSub = document.getElementById('pnDropzoneSub');
      if (pnSub) {
        pnSub.textContent =
          'Format: PDF, DOC, atau DOCX \u2022 Maksimal ' + maxFiles + ' file, maks ' + maxFileMb + ' MB/file (total maks ' + maxTotalMb + ' MB)';
      }
    }

    populateMateriSelects();
    populateMasterDropdownsInitial();
    initPenyusunFields();

    const masterAlert = document.getElementById('masterDataAlert');
    if (APP_STATE.masterPeserta.length === 0) {
      masterAlert.innerHTML =
        '<strong>Perhatian:</strong> Tabel <code>Master_Peserta_Fasnas</code> pada Google Spreadsheet masih kosong. ' +
        'Silakan isi daftar <em>Nama_Satker</em> dan <em>Nama_Peserta</em> terlebih dahulu agar pilihan muncul pada formulir.';
      masterAlert.classList.remove('hidden');
    } else {
      masterAlert.classList.add('hidden');
    }

    document.getElementById('dynamicFormTitle').textContent = data.formTitle || 'Instrumen Pertanyaan Evaluasi';
    document.getElementById('dynamicFormDesc').textContent =
      data.formDescription || 'Jawab seluruh pertanyaan evaluasi di bawah ini dengan lengkap.';

    const banner = document.getElementById('formLoadBanner');
    if (data.warning) {
      banner.textContent = data.warning;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }

    renderQuestions(APP_STATE.questions);
  } catch (err) {
    document.getElementById('questionsContainer').innerHTML =
      '<div class="alert alert-danger">Gagal memuat formulir: ' + escapeHtml(err.message) + '</div>';
  }
}

function populateMateriSelects() {
  const pesertaSel = document.getElementById('idMateriFokus');
  const pnSel = document.getElementById('pnMateriFokus');
  const filterSel = document.getElementById('adminFilterMateri');

  const prevPeserta = pesertaSel.value;
  const prevPn = pnSel.value;
  const prevFilter = filterSel.value;

  const optionsHtml = APP_STATE.materiOptions.map(function (m) {
    return '<option value="' + escapeAttr(m) + '">' + escapeHtml(m) + '</option>';
  }).join('');

  pesertaSel.innerHTML = '<option value="">-- Pilih Materi/Fokus Pendampingan --</option>' + optionsHtml;
  pnSel.innerHTML = '<option value="">-- Pilih Materi/Fokus Pendampingan --</option>' + optionsHtml;
  filterSel.innerHTML = '<option value="ALL">Semua Materi/Fokus</option>' + optionsHtml;

  if (prevPeserta && APP_STATE.materiOptions.indexOf(prevPeserta) !== -1) pesertaSel.value = prevPeserta;
  if (prevPn && APP_STATE.materiOptions.indexOf(prevPn) !== -1) pnSel.value = prevPn;
  if (prevFilter && (prevFilter === 'ALL' || APP_STATE.materiOptions.indexOf(prevFilter) !== -1)) filterSel.value = prevFilter;
}

function normKey(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/* ==================== DROPDOWN BERJENJANG PESERTA FASNAS ==================== */
function populateMasterDropdownsInitial() {
  renderSatkerOptions('');
  renderPesertaOptions('', '');
}

function renderSatkerOptions(selectedMateri, preserveSatker) {
  const satkerSel = document.getElementById('idNamaSatker');
  const materiNorm = normKey(selectedMateri);

  if (APP_STATE.masterPeserta.length === 0) {
    satkerSel.innerHTML = '<option value="">-- Tabel Master_Peserta_Fasnas masih kosong --</option>';
    satkerSel.disabled = true;
    return;
  }

  satkerSel.disabled = false;
  const seen = {};
  const satkers = [];
  APP_STATE.masterPeserta.forEach(function (item) {
    if (materiNorm && item.materiFokus && normKey(item.materiFokus) !== materiNorm) {
      return;
    }
    const key = normKey(item.namaSatker);
    if (!seen[key]) {
      seen[key] = true;
      satkers.push(item.namaSatker);
    }
  });

  satkers.sort(function (a, b) { return a.localeCompare(b, 'id'); });

  let html = '<option value="">-- Pilih Nama Satuan Kerja --</option>';
  if (satkers.length === 0) {
    html = '<option value="">-- Tidak ada Satker terdaftar untuk Materi ini --</option>';
  } else {
    satkers.forEach(function (s) {
      html += '<option value="' + escapeAttr(s) + '">' + escapeHtml(s) + '</option>';
    });
  }

  satkerSel.innerHTML = html;
  if (preserveSatker && satkers.indexOf(preserveSatker) !== -1) {
    satkerSel.value = preserveSatker;
  }
}

function renderPesertaOptions(selectedMateri, selectedSatker, preservePeserta) {
  const pesertaSel = document.getElementById('idNamaPeserta');
  if (APP_STATE.masterPeserta.length === 0) {
    pesertaSel.innerHTML = '<option value="">-- Tabel Master_Peserta_Fasnas masih kosong --</option>';
    pesertaSel.disabled = true;
    return;
  }

  if (!selectedSatker) {
    pesertaSel.innerHTML = '<option value="">-- Pilih Satuan Kerja terlebih dahulu --</option>';
    pesertaSel.disabled = true;
    return;
  }

  const materiNorm = normKey(selectedMateri);
  const satkerNorm = normKey(selectedSatker);
  const matches = [];

  APP_STATE.masterPeserta.forEach(function (item, idx) {
    if (normKey(item.namaSatker) !== satkerNorm) return;
    if (materiNorm && item.materiFokus && normKey(item.materiFokus) !== materiNorm) return;
    matches.push({ item: item, idx: idx });
  });

  matches.sort(function (a, b) { return a.item.namaPeserta.localeCompare(b.item.namaPeserta, 'id'); });
  pesertaSel.disabled = matches.length === 0;

  let html = '<option value="">-- Pilih Nama Lengkap Peserta --</option>';
  if (matches.length === 0) {
    html = '<option value="">-- Tidak ada Peserta untuk Satker &amp; Materi ini --</option>';
  } else {
    matches.forEach(function (entry) {
      const label = entry.item.namaPeserta + (entry.item.materiFokus && !materiNorm ? ' [' + entry.item.materiFokus + ']' : '');
      html +=
        '<option value="' + escapeAttr(entry.item.namaPeserta) + '" data-master-idx="' + entry.idx + '">' +
          escapeHtml(label) +
        '</option>';
    });
  }

  pesertaSel.innerHTML = html;
  if (preservePeserta) {
    const hasOpt = Array.from(pesertaSel.options).some(function (o) { return o.value === preservePeserta; });
    if (hasOpt) pesertaSel.value = preservePeserta;
  }
}

function handleMateriChange() {
  const materi = document.getElementById('idMateriFokus').value;
  const prevSatker = document.getElementById('idNamaSatker').value;
  const prevPeserta = document.getElementById('idNamaPeserta').value;

  renderSatkerOptions(materi, prevSatker);
  const activeSatker = document.getElementById('idNamaSatker').value;
  renderPesertaOptions(materi, activeSatker, activeSatker ? prevPeserta : '');
}

function handleSatkerChange() {
  const materi = document.getElementById('idMateriFokus').value;
  const satker = document.getElementById('idNamaSatker').value;
  renderPesertaOptions(materi, satker, '');
}

function handlePesertaChange() {
  const pesertaSel = document.getElementById('idNamaPeserta');
  const selectedOpt = pesertaSel.options[pesertaSel.selectedIndex];
  if (!selectedOpt) return;

  const rawIdx = selectedOpt.getAttribute('data-master-idx');
  if (rawIdx === null || rawIdx === '') return;

  const rec = APP_STATE.masterPeserta[Number(rawIdx)];
  if (!rec) return;

  const materiSel = document.getElementById('idMateriFokus');
  if (!materiSel.value && rec.materiFokus) {
    const matchOption = APP_STATE.materiOptions.find(function (m) { return normKey(m) === normKey(rec.materiFokus); });
    if (matchOption) materiSel.value = matchOption;
  }

  if (rec.nip) document.getElementById('idNip').value = rec.nip;
  if (rec.jabatan) document.getElementById('idJabatan').value = rec.jabatan;
  if (rec.email) document.getElementById('idEmail').value = rec.email;
}

/* ==================== DROPDOWN BERJENJANG PENYUSUN / NARASUMBER ==================== */
function normalizePeranKey(peran) {
  const pLower = String(peran || '').toLowerCase();
  if (pLower.indexOf('nara') !== -1) return 'narasumber';
  if (pLower.indexOf('penyusun') !== -1) return 'penyusun';
  return '';
}

function getPairedMasterPenyusun() {
  return APP_STATE.masterPenyusun.filter(function (p) {
    return String(p.satuanKerja || '').trim() !== '' && String(p.namaLengkap || '').trim() !== '';
  });
}

function getFilteredMasterPenyusun(selectedPeran) {
  const paired = getPairedMasterPenyusun();
  const peranKey = normalizePeranKey(selectedPeran);
  if (!peranKey) return paired;

  return paired.filter(function (p) {
    const rowRole = normalizePeranKey(p.peran);
    return !rowRole || rowRole === peranKey;
  });
}

function isPnManualMode() {
  if (getPairedMasterPenyusun().length === 0) return true;
  const toggle = document.getElementById('pnManualMode');
  return Boolean(toggle && toggle.checked);
}

function initPenyusunFields() {
  const pairedCount = getPairedMasterPenyusun().length;
  const toggleWrap = document.getElementById('pnManualToggleWrap');
  const toggleEl = document.getElementById('pnManualMode');

  if (toggleWrap && toggleEl) {
    if (pairedCount > 0) {
      toggleWrap.classList.remove('hidden');
    } else {
      toggleWrap.classList.add('hidden');
      toggleEl.checked = false;
    }
  }

  syncPnFieldModeUi();
}

function syncPnFieldModeUi(carryValues) {
  const manual = isPnManualMode();
  const pairedCount = getPairedMasterPenyusun().length;

  const satkerSelect = document.getElementById('pnSatuanKerjaSelect');
  const satkerInput = document.getElementById('pnSatuanKerjaInput');
  const namaSelect = document.getElementById('pnNamaLengkapSelect');
  const namaInput = document.getElementById('pnNamaLengkapInput');
  const satkerLabel = document.getElementById('pnSatkerLabel');
  const namaLabel = document.getElementById('pnNamaLabel');
  const satkerHelp = document.getElementById('pnSatkerHelp');
  const activePeran = document.getElementById('pnPeran').value;

  if (manual) {
    satkerSelect.classList.add('hidden');
    satkerSelect.required = false;
    namaSelect.classList.add('hidden');
    namaSelect.required = false;

    satkerInput.classList.remove('hidden');
    satkerInput.required = true;
    namaInput.classList.remove('hidden');
    namaInput.required = true;

    if (satkerLabel) satkerLabel.setAttribute('for', 'pnSatuanKerjaInput');
    if (namaLabel) namaLabel.setAttribute('for', 'pnNamaLengkapInput');
    if (satkerHelp) {
      satkerHelp.textContent = 'Isi Satuan Kerja terlebih dahulu agar kolom Nama Lengkap dapat diisi.';
    }

    if (carryValues && typeof carryValues.satker === 'string') {
      satkerInput.value = carryValues.satker;
    }
    updatePnManualNamaState(carryValues && typeof carryValues.nama === 'string' ? carryValues.nama : undefined);
    updatePnMasterNote(activePeran, pairedCount === 0);
  } else {
    satkerInput.classList.add('hidden');
    satkerInput.required = false;
    namaInput.classList.add('hidden');
    namaInput.required = false;

    satkerSelect.classList.remove('hidden');
    satkerSelect.required = true;
    namaSelect.classList.remove('hidden');
    namaSelect.required = true;

    if (satkerLabel) satkerLabel.setAttribute('for', 'pnSatuanKerjaSelect');
    if (namaLabel) namaLabel.setAttribute('for', 'pnNamaLengkapSelect');
    if (satkerHelp) {
      satkerHelp.textContent = 'Pilih Satuan Kerja terlebih dahulu untuk membuka pilihan Nama Lengkap sesuai padanan di spreadsheet.';
    }

    const preserveSatker = carryValues ? (carryValues.satker || '') : satkerSelect.value;
    const preserveNama = carryValues ? (carryValues.nama || '') : namaSelect.value;
    renderPnSatkerOptions(activePeran, preserveSatker);
    const activeSatker = satkerSelect.value;
    renderPnNamaOptions(activePeran, activeSatker, activeSatker ? preserveNama : '', '');
    updatePnMasterNote(activePeran, false);
  }
}

function updatePnMasterNote(activePeran, isTableEmpty) {
  const noteEl = document.getElementById('pnMasterNote');
  if (!noteEl) return;

  const pairedAll = getPairedMasterPenyusun();
  if (isTableEmpty || pairedAll.length === 0) {
    noteEl.textContent = 'Tabel Master_Penyusun_Narasumber belum berisi pasangan Satuan Kerja & Nama Lengkap. Silakan isi Satuan Kerja terlebih dahulu lalu ketik Nama Lengkap secara manual.';
    noteEl.classList.remove('hidden');
    return;
  }

  const incompleteCount = Math.max(0, APP_STATE.masterPenyusun.length - pairedAll.length);
  const incompleteNote = incompleteCount > 0
    ? ' (' + incompleteCount + ' baris diabaikan karena Satuan Kerja kosong).'
    : '';

  if (isPnManualMode()) {
    noteEl.textContent = 'Mode ketik manual aktif. Pastikan Nama Lengkap dan Satuan Kerja sesuai dengan nama file sertifikat (Nama Lengkap-Satuan Kerja.pdf).';
    noteEl.classList.remove('hidden');
    return;
  }

  const sourceList = getFilteredMasterPenyusun(activePeran);
  const satkerSeen = {};
  let satkerCount = 0;
  sourceList.forEach(function (p) {
    const sk = normKey(p.satuanKerja);
    if (sk && !satkerSeen[sk]) {
      satkerSeen[sk] = true;
      satkerCount++;
    }
  });

  if (activePeran) {
    if (sourceList.length > 0) {
      noteEl.textContent =
        'Tersedia ' + satkerCount + ' Satuan Kerja & ' + sourceList.length +
        ' padanan Nama Lengkap untuk peran ' + activePeran + ' dari tabel Master_Penyusun_Narasumber.' +
        ' Pilih Satuan Kerja untuk membuka pilihan Nama Lengkap.' + incompleteNote;
    } else {
      noteEl.textContent =
        'Belum ada padanan data untuk peran ' + activePeran + ' pada tabel Master_Penyusun_Narasumber.' +
        ' Centang opsi ketik manual di bawah jika data Anda belum terdaftar.' + incompleteNote;
    }
  } else {
    noteEl.textContent =
      'Tersedia ' + satkerCount + ' Satuan Kerja & ' + pairedAll.length +
      ' padanan Nama Lengkap dari tabel Master_Penyusun_Narasumber.' +
      ' Pilih Peran & Satuan Kerja untuk menampilkan daftar Nama Lengkap yang sesuai.' + incompleteNote;
  }
  noteEl.classList.remove('hidden');
}

function renderPnSatkerOptions(selectedPeran, preserveSatker) {
  const satkerSel = document.getElementById('pnSatuanKerjaSelect');
  const sourceList = getFilteredMasterPenyusun(selectedPeran);

  if (getPairedMasterPenyusun().length === 0) {
    satkerSel.innerHTML = '<option value="">-- Tabel Master_Penyusun_Narasumber masih kosong --</option>';
    satkerSel.disabled = true;
    return;
  }

  const seen = {};
  const satkers = [];
  sourceList.forEach(function (item) {
    const key = normKey(item.satuanKerja);
    if (!key || seen[key]) return;
    seen[key] = true;
    satkers.push(item.satuanKerja);
  });

  satkers.sort(function (a, b) { return a.localeCompare(b, 'id'); });
  satkerSel.disabled = satkers.length === 0;

  let html = '<option value="">-- Pilih Satuan Kerja --</option>';
  if (satkers.length === 0) {
    html = '<option value="">-- Tidak ada Satuan Kerja terdaftar untuk peran ini --</option>';
  } else {
    satkers.forEach(function (s) {
      html += '<option value="' + escapeAttr(s) + '">' + escapeHtml(s) + '</option>';
    });
  }

  satkerSel.innerHTML = html;

  const preserveNorm = normKey(preserveSatker);
  if (preserveNorm) {
    const matchedOpt = satkers.find(function (s) { return normKey(s) === preserveNorm; });
    if (matchedOpt) satkerSel.value = matchedOpt;
  }
}

function renderPnNamaOptions(selectedPeran, selectedSatker, preserveNama, preserveMasterIdx) {
  const namaSel = document.getElementById('pnNamaLengkapSelect');
  if (getPairedMasterPenyusun().length === 0) {
    namaSel.innerHTML = '<option value="">-- Tabel Master_Penyusun_Narasumber masih kosong --</option>';
    namaSel.disabled = true;
    return;
  }

  const satkerNorm = normKey(selectedSatker);
  if (!satkerNorm) {
    namaSel.innerHTML = '<option value="">-- Pilih Satuan Kerja terlebih dahulu --</option>';
    namaSel.disabled = true;
    return;
  }

  const peranKey = normalizePeranKey(selectedPeran);
  const matches = [];
  const nameCounts = {};

  APP_STATE.masterPenyusun.forEach(function (item, idx) {
    if (!item.satuanKerja || !item.namaLengkap) return;
    if (normKey(item.satuanKerja) !== satkerNorm) return;
    const rowRole = normalizePeranKey(item.peran);
    if (peranKey && rowRole && rowRole !== peranKey) return;

    const nk = normKey(item.namaLengkap);
    nameCounts[nk] = (nameCounts[nk] || 0) + 1;
    matches.push({ item: item, idx: idx });
  });

  matches.sort(function (a, b) {
    const cmpNama = a.item.namaLengkap.localeCompare(b.item.namaLengkap, 'id');
    if (cmpNama !== 0) return cmpNama;
    const cmpMateri = String(a.item.materiFokus || '').localeCompare(String(b.item.materiFokus || ''), 'id');
    if (cmpMateri !== 0) return cmpMateri;
    return String(a.item.peran || '').localeCompare(String(b.item.peran || ''), 'id');
  });

  namaSel.disabled = matches.length === 0;

  let html = '<option value="">-- Pilih Nama Lengkap --</option>';
  if (matches.length === 0) {
    html = '<option value="">-- Tidak ada Nama Lengkap untuk Satuan Kerja &amp; Peran ini --</option>';
  } else {
    matches.forEach(function (entry) {
      const nk = normKey(entry.item.namaLengkap);
      const extras = [];
      if (nameCounts[nk] > 1) {
        if (!peranKey && entry.item.peran) extras.push(entry.item.peran);
        if (entry.item.materiFokus) extras.push(entry.item.materiFokus);
      }
      const label = entry.item.namaLengkap + (extras.length > 0 ? ' [' + extras.join(' - ') + ']' : '');
      html +=
        '<option value="' + escapeAttr(entry.item.namaLengkap) + '" data-master-idx="' + entry.idx + '">' +
          escapeHtml(label) +
        '</option>';
    });
  }

  namaSel.innerHTML = html;

  if (preserveMasterIdx !== undefined && preserveMasterIdx !== null && preserveMasterIdx !== '') {
    const idxStr = String(preserveMasterIdx);
    const exactIdxOpt = Array.from(namaSel.options).find(function (o) {
      return o.getAttribute('data-master-idx') === idxStr;
    });
    if (exactIdxOpt) {
      exactIdxOpt.selected = true;
      return;
    }
  }

  const preserveNorm = normKey(preserveNama);
  if (preserveNorm) {
    const matchedOpt = Array.from(namaSel.options).find(function (o) {
      return o.value && normKey(o.value) === preserveNorm;
    });
    if (matchedOpt) matchedOpt.selected = true;
  }
}

function updatePnManualNamaState(forceNamaValue) {
  const satkerInput = document.getElementById('pnSatuanKerjaInput');
  const namaInput = document.getElementById('pnNamaLengkapInput');
  if (!satkerInput || !namaInput) return;

  const hasSatker = satkerInput.value.trim() !== '';
  if (!hasSatker) {
    namaInput.disabled = true;
    namaInput.value = '';
    namaInput.placeholder = 'Isi Satuan Kerja terlebih dahulu...';
  } else {
    namaInput.disabled = false;
    namaInput.placeholder = 'Ketik Nama Lengkap sesuai sertifikat...';
    if (typeof forceNamaValue === 'string') {
      namaInput.value = forceNamaValue;
    }
  }
}

function handlePnManualModeChange() {
  const manual = Boolean(document.getElementById('pnManualMode').checked);
  const carry = manual
    ? {
      satker: document.getElementById('pnSatuanKerjaSelect').value,
      nama: document.getElementById('pnNamaLengkapSelect').value
    }
    : {
      satker: document.getElementById('pnSatuanKerjaInput').value.trim(),
      nama: document.getElementById('pnNamaLengkapInput').value.trim()
    };

  if (manual) {
    APP_STATE.pnAutoFilledEmail = false;
    APP_STATE.pnAutoFilledMateri = false;
  }

  syncPnFieldModeUi(carry);
}

function handlePnPeranChange(skipNamaAutoSync) {
  const peran = document.getElementById('pnPeran').value;
  const materiSel = document.getElementById('pnMateriFokus');
  const reqTag = document.getElementById('pnMateriReqTag');
  const uploadSection = document.getElementById('pnUploadSection');
  const pnDropzone = document.getElementById('pnDropzone');
  const pnError = document.getElementById('pnUploadError');
  const isNara = peran === 'Narasumber';

  materiSel.required = isNara;
  if (isNara) {
    reqTag.className = 'req';
    reqTag.style.fontWeight = '700';
    reqTag.textContent = '*';
    uploadSection.classList.remove('hidden');
  } else {
    reqTag.className = 'help-text';
    reqTag.style.fontWeight = '500';
    reqTag.textContent = '(Opsional)';
    uploadSection.classList.add('hidden');
    APP_STATE.pnSelectedFiles = [];
    const pnInput = document.getElementById('pnFileInput');
    if (pnInput) pnInput.value = '';
    renderPnSelectedFiles();
  }

  if (pnDropzone) pnDropzone.classList.remove('invalid');
  if (pnError) {
    pnError.textContent = '';
    pnError.classList.add('hidden');
  }

  if (isPnManualMode()) {
    updatePnManualNamaState();
    updatePnMasterNote(peran, getPairedMasterPenyusun().length === 0);
    return;
  }

  const satkerSel = document.getElementById('pnSatuanKerjaSelect');
  const namaSel = document.getElementById('pnNamaLengkapSelect');
  const prevSatker = satkerSel.value;
  const prevNama = namaSel.value;
  const prevOpt = namaSel.selectedIndex >= 0 ? namaSel.options[namaSel.selectedIndex] : null;
  const prevIdx = prevOpt ? prevOpt.getAttribute('data-master-idx') : '';

  renderPnSatkerOptions(peran, prevSatker);
  const activeSatker = satkerSel.value;
  renderPnNamaOptions(peran, activeSatker, activeSatker ? prevNama : '', activeSatker ? prevIdx : '');
  updatePnMasterNote(peran, false);

  if (!skipNamaAutoSync) {
    if (namaSel.value) {
      applyPnMasterRecordFromSelect(false);
    } else if (APP_STATE.pnAutoFilledMateri) {
      materiSel.value = '';
      APP_STATE.pnAutoFilledMateri = false;
    }
  }
}

function handlePnSatkerChange() {
  const peran = document.getElementById('pnPeran').value;
  const satker = document.getElementById('pnSatuanKerjaSelect').value;

  renderPnNamaOptions(peran, satker, '', '');

  if (APP_STATE.pnAutoFilledMateri) {
    document.getElementById('pnMateriFokus').value = '';
    APP_STATE.pnAutoFilledMateri = false;
  }
  if (APP_STATE.pnAutoFilledEmail) {
    document.getElementById('pnEmail').value = '';
    APP_STATE.pnAutoFilledEmail = false;
  }
}

function handlePnSatkerInput() {
  updatePnManualNamaState();
}

function applyPnMasterRecordFromSelect(allowAutoRole) {
  const namaSel = document.getElementById('pnNamaLengkapSelect');
  const selectedOpt = namaSel.selectedIndex >= 0 ? namaSel.options[namaSel.selectedIndex] : null;
  const rawIdx = selectedOpt ? selectedOpt.getAttribute('data-master-idx') : '';

  if (rawIdx === null || rawIdx === '') {
    if (APP_STATE.pnAutoFilledMateri) {
      document.getElementById('pnMateriFokus').value = '';
      APP_STATE.pnAutoFilledMateri = false;
    }
    if (APP_STATE.pnAutoFilledEmail) {
      document.getElementById('pnEmail').value = '';
      APP_STATE.pnAutoFilledEmail = false;
    }
    return;
  }

  const rec = APP_STATE.masterPenyusun[Number(rawIdx)];
  if (!rec) return;

  const emailEl = document.getElementById('pnEmail');
  if (rec.email && (!emailEl.value.trim() || APP_STATE.pnAutoFilledEmail)) {
    emailEl.value = rec.email;
    APP_STATE.pnAutoFilledEmail = true;
  }

  const materiSel = document.getElementById('pnMateriFokus');
  if (rec.materiFokus) {
    const mOpt = APP_STATE.materiOptions.find(function (m) { return normKey(m) === normKey(rec.materiFokus); });
    if (mOpt) {
      materiSel.value = mOpt;
      APP_STATE.pnAutoFilledMateri = true;
    }
  } else if (APP_STATE.pnAutoFilledMateri) {
    materiSel.value = '';
    APP_STATE.pnAutoFilledMateri = false;
  }

  const peranSel = document.getElementById('pnPeran');
  if (allowAutoRole && !peranSel.value && rec.peran) {
    const pKey = normalizePeranKey(rec.peran);
    if (pKey === 'narasumber') {
      peranSel.value = 'Narasumber';
      handlePnPeranChange(true);
    } else if (pKey === 'penyusun') {
      peranSel.value = 'Penyusun Materi';
      handlePnPeranChange(true);
    }
  }
}

function handlePnNamaSelectChange() {
  applyPnMasterRecordFromSelect(true);
}

/* ==================== RENDER PERTANYAAN DINAMIS ==================== */
function renderQuestions(questions) {
  const container = document.getElementById('questionsContainer');
  if (!questions || questions.length === 0) {
    container.innerHTML = '<div class="alert alert-info">Belum ada daftar pertanyaan yang dikonfigurasi.</div>';
    return;
  }

  let html = '';
  questions.forEach(function (q, idx) {
    if (q.type === 'SECTION') {
      html +=
        '<div class="q-section-divider">' +
          '<h4>' + escapeHtml(q.title) + '</h4>' +
          (q.helpText ? '<p>' + escapeHtml(q.helpText) + '</p>' : '') +
        '</div>';
      return;
    }

    if (q.type === 'FILE_NOTE') {
      html +=
        '<div class="alert alert-info">' +
          '<strong>' + escapeHtml(q.title) + '</strong><br>' +
          'Silakan unggah dokumen pada bagian <strong>3. Unggah Dokumen Hasil Monitoring</strong> di bawah.' +
        '</div>';
      return;
    }

    const reqMark = q.required ? '<span class="req">*</span>' : '';
    const helpHtml = q.helpText ? '<div class="help-text">' + escapeHtml(q.helpText) + '</div>' : '';

    html += '<div class="q-block" id="qblock_' + idx + '" data-qidx="' + idx + '">';
    html += '<label class="field-label">' + escapeHtml(q.title) + reqMark + '</label>';
    html += helpHtml;

    switch (q.type) {
      case 'TEXT':
        html += '<input type="text" id="qinput_' + idx + '" placeholder="Ketik jawaban Anda...">';
        break;

      case 'PARAGRAPH':
        html += '<textarea id="qinput_' + idx + '" placeholder="Tuliskan uraian jawaban Anda..."></textarea>';
        break;

      case 'DATE':
        html += '<input type="date" id="qinput_' + idx + '">';
        break;

      case 'TIME':
        html += '<input type="time" id="qinput_' + idx + '">';
        break;

      case 'DATETIME':
        html += '<input type="datetime-local" id="qinput_' + idx + '">';
        break;

      case 'DROPDOWN':
        html += '<select id="qinput_' + idx + '"><option value="">-- Pilih Jawaban --</option>';
        (q.choices || []).forEach(function (c) {
          html += '<option value="' + escapeAttr(c) + '">' + escapeHtml(c) + '</option>';
        });
        html += '</select>';
        break;

      case 'MULTIPLE_CHOICE':
        html += '<div class="choice-list">';
        (q.choices || []).forEach(function (c) {
          html +=
            '<label class="choice-item">' +
              '<input type="radio" name="qradio_' + idx + '" value="' + escapeAttr(c) + '">' +
              '<span>' + escapeHtml(c) + '</span>' +
            '</label>';
        });
        if (q.hasOther) {
          html +=
            '<label class="choice-item">' +
              '<input type="radio" name="qradio_' + idx + '" value="__OTHER__">' +
              '<span>Lainnya:</span>' +
              '<input type="text" id="qother_' + idx + '" placeholder="Sebutkan..." style="flex:1; padding:6px 10px;" onclick="this.previousElementSibling.previousElementSibling.checked=true">' +
            '</label>';
        }
        html += '</div>';
        break;

      case 'CHECKBOX':
        html += '<div class="choice-list">';
        (q.choices || []).forEach(function (c) {
          html +=
            '<label class="choice-item">' +
              '<input type="checkbox" name="qcheck_' + idx + '" value="' + escapeAttr(c) + '">' +
              '<span>' + escapeHtml(c) + '</span>' +
            '</label>';
        });
        if (q.hasOther) {
          html +=
            '<label class="choice-item">' +
              '<input type="checkbox" name="qcheck_' + idx + '" value="__OTHER__">' +
              '<span>Lainnya:</span>' +
              '<input type="text" id="qother_' + idx + '" placeholder="Sebutkan..." style="flex:1; padding:6px 10px;">' +
            '</label>';
        }
        html += '</div>';
        break;

      case 'SCALE': {
        const low = Number(q.lowerBound || 1);
        const high = Number(q.upperBound || 5);
        html += '<div class="scale-wrap">';
        if (q.leftLabel) html += '<span class="scale-label">' + escapeHtml(q.leftLabel) + '</span>';
        html += '<div class="scale-options">';
        for (let n = low; n <= high; n++) {
          html +=
            '<label class="scale-pill">' +
              '<input type="radio" name="qscale_' + idx + '" value="' + n + '">' +
              '<span>' + n + '</span>' +
            '</label>';
        }
        html += '</div>';
        if (q.rightLabel) html += '<span class="scale-label">' + escapeHtml(q.rightLabel) + '</span>';
        html += '</div>';
        break;
      }

      case 'GRID':
      case 'CHECKBOX_GRID': {
        const inputType = q.type === 'GRID' ? 'radio' : 'checkbox';
        html += '<div class="matrix-wrap"><table class="matrix-table"><thead><tr><th>Item</th>';
        (q.columns || []).forEach(function (col) {
          html += '<th>' + escapeHtml(col) + '</th>';
        });
        html += '</tr></thead><tbody>';
        (q.rows || []).forEach(function (rowLabel, rIdx) {
          html += '<tr><td>' + escapeHtml(rowLabel) + '</td>';
          (q.columns || []).forEach(function (colLabel) {
            html += '<td><input type="' + inputType + '" name="qgrid_' + idx + '_' + rIdx + '" value="' + escapeAttr(colLabel) + '"></td>';
          });
          html += '</tr>';
        });
        html += '</tbody></table></div>';
        break;
      }

      default:
        html += '<input type="text" id="qinput_' + idx + '" placeholder="Ketik jawaban Anda...">';
        break;
    }

    html += '</div>';
  });

  container.innerHTML = html;
}

/* ==================== FILE DROPZONE & UPLOAD (PESERTA FASNAS) ==================== */
function setupDropzone() {
  const dz = document.getElementById('dropzone');
  if (!dz) return;
  ['dragenter', 'dragover'].forEach(function (evt) {
    dz.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dz.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach(function (evt) {
    dz.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dz.classList.remove('dragover');
    });
  });
  dz.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files) {
      handleFilesSelected(e.dataTransfer.files);
    }
  });
}

function handleFilesSelected(fileList) {
  const maxFiles = APP_STATE.uploadConfig.MAX_FILES || 5;
  const maxBytes = (APP_STATE.uploadConfig.MAX_FILE_SIZE_MB || 10) * 1024 * 1024;
  const maxTotalBytes = (APP_STATE.uploadConfig.MAX_TOTAL_SIZE_MB || 25) * 1024 * 1024;
  const errors = [];

  Array.from(fileList).forEach(function (file) {
    if (APP_STATE.selectedFiles.length >= maxFiles) {
      errors.push('Maksimal hanya dapat mengunggah ' + maxFiles + ' file.');
      return;
    }
    if (file.size > maxBytes) {
      errors.push('File "' + file.name + '" melebihi batas ukuran ' + APP_STATE.uploadConfig.MAX_FILE_SIZE_MB + ' MB.');
      return;
    }
    const currentTotal = APP_STATE.selectedFiles.reduce(function (sum, f) { return sum + f.size; }, 0);
    if (currentTotal + file.size > maxTotalBytes) {
      errors.push('Total ukuran seluruh file melebihi batas ' + (APP_STATE.uploadConfig.MAX_TOTAL_SIZE_MB || 25) + ' MB.');
      return;
    }
    const alreadyExists = APP_STATE.selectedFiles.some(function (f) {
      return f.name === file.name && f.size === file.size;
    });
    if (!alreadyExists) {
      APP_STATE.selectedFiles.push(file);
    }
  });

  document.getElementById('fileInput').value = '';
  renderSelectedFiles();

  if (errors.length > 0) {
    showNotice(errors.join('\n'), 'Validasi Dokumen');
  }
}

function removeSelectedFile(index) {
  APP_STATE.selectedFiles.splice(index, 1);
  renderSelectedFiles();
}

function renderSelectedFiles() {
  const listEl = document.getElementById('selectedFilesList');
  if (APP_STATE.selectedFiles.length === 0) {
    listEl.innerHTML = '';
    return;
  }

  listEl.innerHTML = APP_STATE.selectedFiles.map(function (file, i) {
    const kb = Math.max(1, Math.round(file.size / 1024));
    const sizeText = kb >= 1024 ? (kb / 1024).toFixed(2) + ' MB' : kb + ' KB';
    return (
      '<div class="file-item">' +
        '<div class="file-meta">' +
          '<span>&#128196;</span>' +
          '<span class="file-name">' + escapeHtml(file.name) + '</span>' +
          '<span class="file-size">(' + sizeText + ')</span>' +
        '</div>' +
        '<button type="button" class="btn btn-danger-ghost" onclick="removeSelectedFile(' + i + ')">Hapus</button>' +
      '</div>'
    );
  }).join('');
}

/* ==================== FILE DROPZONE & UPLOAD (NARASUMBER: PDF / WORD ONLY) ==================== */
function isAllowedPdfOrWord(file) {
  if (!file || !file.name) return false;
  const cleanName = String(file.name).trim().toLowerCase();
  const mime = String(file.type || '').trim().toLowerCase();
  const extMatch = cleanName.match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  const rules = {
    pdf: ['application/pdf', 'application/x-pdf'],
    doc: ['application/msword', 'application/vnd.ms-word', 'application/x-msword'],
    docx: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
      'application/x-zip-compressed'
    ]
  };

  const allowedMimes = rules[ext];
  if (!allowedMimes) return false;
  if (mime && mime !== 'application/octet-stream' && allowedMimes.indexOf(mime) === -1) {
    return false;
  }
  return true;
}

function setupPnDropzone() {
  const dz = document.getElementById('pnDropzone');
  if (!dz) return;
  ['dragenter', 'dragover'].forEach(function (evt) {
    dz.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dz.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach(function (evt) {
    dz.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dz.classList.remove('dragover');
    });
  });
  dz.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files) {
      handlePnFilesSelected(e.dataTransfer.files);
    }
  });
}

function setPnUploadError(msg) {
  const errEl = document.getElementById('pnUploadError');
  const dz = document.getElementById('pnDropzone');
  if (msg) {
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
    if (dz) dz.classList.add('invalid');
  } else {
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    if (dz) dz.classList.remove('invalid');
  }
}

function handlePnFilesSelected(fileList) {
  const maxFiles = APP_STATE.uploadConfig.MAX_FILES || 5;
  const maxBytes = (APP_STATE.uploadConfig.MAX_FILE_SIZE_MB || 10) * 1024 * 1024;
  const maxTotalBytes = (APP_STATE.uploadConfig.MAX_TOTAL_SIZE_MB || 25) * 1024 * 1024;
  const errors = [];

  Array.from(fileList).forEach(function (file) {
    if (!isAllowedPdfOrWord(file)) {
      errors.push('File "' + file.name + '" ditolak. Hanya dokumen PDF (.pdf) atau Word (.doc, .docx) yang diperbolehkan.');
      return;
    }
    if (file.size === 0) {
      errors.push('File "' + file.name + '" kosong dan tidak dapat diunggah.');
      return;
    }
    if (APP_STATE.pnSelectedFiles.length >= maxFiles) {
      errors.push('Maksimal hanya dapat mengunggah ' + maxFiles + ' file.');
      return;
    }
    if (file.size > maxBytes) {
      errors.push('File "' + file.name + '" melebihi batas ukuran ' + (APP_STATE.uploadConfig.MAX_FILE_SIZE_MB || 10) + ' MB.');
      return;
    }
    const currentTotal = APP_STATE.pnSelectedFiles.reduce(function (sum, f) { return sum + f.size; }, 0);
    if (currentTotal + file.size > maxTotalBytes) {
      errors.push('Total ukuran seluruh file melebihi batas ' + (APP_STATE.uploadConfig.MAX_TOTAL_SIZE_MB || 25) + ' MB.');
      return;
    }
    const alreadyExists = APP_STATE.pnSelectedFiles.some(function (f) {
      return f.name === file.name && f.size === file.size;
    });
    if (!alreadyExists) {
      APP_STATE.pnSelectedFiles.push(file);
    }
  });

  const pnInput = document.getElementById('pnFileInput');
  if (pnInput) pnInput.value = '';
  renderPnSelectedFiles();

  if (errors.length > 0) {
    setPnUploadError(errors.join(' '));
    showNotice(errors.join('\n'), 'Format atau Ukuran Dokumen Tidak Sesuai');
  } else if (APP_STATE.pnSelectedFiles.length > 0) {
    setPnUploadError('');
  }
}

function removePnSelectedFile(index) {
  APP_STATE.pnSelectedFiles.splice(index, 1);
  renderPnSelectedFiles();
  if (APP_STATE.pnSelectedFiles.length > 0) {
    setPnUploadError('');
  }
}

function renderPnSelectedFiles() {
  const listEl = document.getElementById('pnSelectedFilesList');
  if (!listEl) return;
  if (APP_STATE.pnSelectedFiles.length === 0) {
    listEl.innerHTML = '';
    return;
  }

  listEl.innerHTML = APP_STATE.pnSelectedFiles.map(function (file, i) {
    const kb = Math.max(1, Math.round(file.size / 1024));
    const sizeText = kb >= 1024 ? (kb / 1024).toFixed(2) + ' MB' : kb + ' KB';
    const isPdf = /\.pdf$/i.test(file.name);
    const badgeLabel = isPdf ? 'PDF' : 'Word';
    return (
      '<div class="file-item">' +
        '<div class="file-meta">' +
          '<span class="badge" style="background:' + (isPdf ? '#fee2e2;color:#b91c1c' : '#dbeafe;color:#1d4ed8') + ';font-size:10.5px;padding:2px 7px;">' + badgeLabel + '</span>' +
          '<span class="file-name">' + escapeHtml(file.name) + '</span>' +
          '<span class="file-size">(' + sizeText + ')</span>' +
        '</div>' +
        '<button type="button" class="btn btn-danger-ghost" onclick="removePnSelectedFile(' + i + ')">Hapus</button>' +
      '</div>'
    );
  }).join('');
}

function readFileAsBase64(file) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64Data = commaIdx !== -1 ? result.substring(commaIdx + 1) : result;
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data: base64Data
      });
    };
    reader.onerror = function () {
      reject(new Error('Gagal membaca file ' + file.name));
    };
    reader.readAsDataURL(file);
  });
}

/* ==================== SUBMIT PESERTA FASNAS ==================== */
function collectQuestionAnswers() {
  const answers = [];
  let firstInvalidBlock = null;
  let invalidCount = 0;

  APP_STATE.questions.forEach(function (q, idx) {
    if (q.type === 'SECTION' || q.type === 'FILE_NOTE') return;

    const block = document.getElementById('qblock_' + idx);
    if (block) block.classList.remove('invalid');

    let val = '';
    let isMissing = false;

    switch (q.type) {
      case 'MULTIPLE_CHOICE': {
        const checked = document.querySelector('input[name="qradio_' + idx + '"]:checked');
        if (checked) {
          if (checked.value === '__OTHER__') {
            const otherVal = (document.getElementById('qother_' + idx)?.value || '').trim();
            val = otherVal ? 'Lainnya: ' + otherVal : '';
          } else {
            val = checked.value;
          }
        }
        isMissing = q.required && !String(val).trim();
        break;
      }

      case 'CHECKBOX': {
        const checkedNodes = Array.from(document.querySelectorAll('input[name="qcheck_' + idx + '"]:checked'));
        const selectedValues = [];
        checkedNodes.forEach(function (node) {
          if (node.value === '__OTHER__') {
            const otherVal = (document.getElementById('qother_' + idx)?.value || '').trim();
            if (otherVal) selectedValues.push('Lainnya: ' + otherVal);
          } else {
            selectedValues.push(node.value);
          }
        });
        val = selectedValues;
        isMissing = q.required && selectedValues.length === 0;
        break;
      }

      case 'SCALE': {
        const checked = document.querySelector('input[name="qscale_' + idx + '"]:checked');
        val = checked ? checked.value : '';
        isMissing = q.required && !val;
        break;
      }

      case 'GRID': {
        const rows = q.rows || [];
        const rowResults = [];
        let missingAnyRow = false;
        rows.forEach(function (rowLabel, rIdx) {
          const checked = document.querySelector('input[name="qgrid_' + idx + '_' + rIdx + '"]:checked');
          if (checked) {
            rowResults.push(rowLabel + ': ' + checked.value);
          } else {
            missingAnyRow = true;
          }
        });
        val = rowResults.join('; ');
        isMissing = q.required && (missingAnyRow || rowResults.length === 0);
        break;
      }

      case 'CHECKBOX_GRID': {
        const rows = q.rows || [];
        const rowResults = [];
        let missingAnyRow = false;
        rows.forEach(function (rowLabel, rIdx) {
          const checkedNodes = Array.from(document.querySelectorAll('input[name="qgrid_' + idx + '_' + rIdx + '"]:checked'));
          if (checkedNodes.length > 0) {
            const cols = checkedNodes.map(function (n) { return n.value; }).join(', ');
            rowResults.push(rowLabel + ': ' + cols);
          } else {
            missingAnyRow = true;
          }
        });
        val = rowResults.join('; ');
        isMissing = q.required && (missingAnyRow || rowResults.length === 0);
        break;
      }

      case 'TEXT':
      case 'PARAGRAPH':
      case 'DATE':
      case 'TIME':
      case 'DATETIME':
      case 'DROPDOWN':
      default: {
        const inputEl = document.getElementById('qinput_' + idx);
        val = inputEl ? String(inputEl.value || '').trim() : '';
        isMissing = q.required && !val;
        break;
      }
    }

    if (isMissing) {
      invalidCount++;
      if (block) {
        block.classList.add('invalid');
        if (!firstInvalidBlock) firstInvalidBlock = block;
      }
    }

    answers.push({
      id: q.id || ('Q_' + idx),
      title: q.title || ('Pertanyaan ' + (idx + 1)),
      value: val
    });
  });

  return {
    answers: answers,
    firstInvalidBlock: firstInvalidBlock,
    invalidCount: invalidCount
  };
}

async function handleFormSubmit(e) {
  e.preventDefault();

  const identity = {
    materiFokus: document.getElementById('idMateriFokus').value.trim(),
    namaSatker: document.getElementById('idNamaSatker').value.trim(),
    namaPeserta: document.getElementById('idNamaPeserta').value.trim(),
    nip: document.getElementById('idNip').value.trim(),
    jabatan: document.getElementById('idJabatan').value.trim(),
    email: document.getElementById('idEmail').value.trim()
  };

  if (!identity.materiFokus) {
    showNotice('Mohon pilih Materi/Fokus Pendampingan BOSP Kinerja terlebih dahulu.', 'Data Belum Lengkap');
    document.getElementById('idMateriFokus').focus();
    return;
  }
  if (!identity.namaSatker) {
    showNotice('Mohon pilih Nama Satuan Kerja (Satker).', 'Data Belum Lengkap');
    document.getElementById('idNamaSatker').focus();
    return;
  }
  if (!identity.namaPeserta) {
    showNotice('Mohon pilih Nama Lengkap Peserta sesuai daftar Master.', 'Data Belum Lengkap');
    document.getElementById('idNamaPeserta').focus();
    return;
  }
  if (!identity.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email)) {
    showNotice('Mohon masukkan alamat email aktif yang valid untuk pengiriman sertifikat PDF.', 'Validasi Email');
    document.getElementById('idEmail').focus();
    return;
  }

  const qResult = collectQuestionAnswers();
  if (qResult.invalidCount > 0) {
    if (qResult.firstInvalidBlock) {
      qResult.firstInvalidBlock.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    showNotice('Terdapat ' + qResult.invalidCount + ' pertanyaan wajib yang belum dijawab. Mohon lengkapi kotak yang ditandai merah.', 'Pertanyaan Wajib Belum Lengkap');
    return;
  }

  if (APP_STATE.selectedFiles.length === 0) {
    document.getElementById('dropzone').scrollIntoView({ behavior: 'smooth', block: 'center' });
    showNotice('Mohon unggah minimal 1 dokumen hasil monitoring pada Bagian 3.', 'Dokumen Monitoring Wajib');
    return;
  }

  showLoading('Mengunggah dokumen monitoring, menyimpan evaluasi & mengirim sertifikat PDF...');

  try {
    const filesBase64 = await Promise.all(APP_STATE.selectedFiles.map(readFileAsBase64));
    const res = await callGasApi('submitEvaluasi', {
      data: {
        identity: identity,
        answers: qResult.answers,
        files: filesBase64
      }
    });
    hideLoading();
    showSuccessResult(res, identity.email);
  } catch (err) {
    hideLoading();
    showNotice('Gagal mengirim evaluasi: ' + err.message, 'Terjadi Kesalahan');
  }
}

function formatTriggerHour(hour) {
  const h = Number(hour);
  const safeH = (!isNaN(h) && h >= 0 && h <= 23) ? h : 7;
  return String(safeH).padStart(2, '0') + ':00 WIB';
}

function getStatusBadgeClass(status) {
  if (status === 'Terkirim') return 'badge-success';
  if (status === 'Menunggu Antrian') return 'badge-queue';
  if (status === 'Menunggu Sertifikat') return 'badge-warning';
  return 'badge-danger';
}

function updateResultCardStatus(prefix, res, defaultSuccessTitle) {
  const iconEl = document.getElementById(prefix ? prefix + 'ResStatusIcon' : 'resStatusIcon');
  const headingEl = document.getElementById(prefix ? prefix + 'ResStatusHeading' : 'resStatusHeading');
  const badgeEl = document.getElementById(prefix ? prefix + 'ResStatusBadge' : 'resStatusBadge');
  const status = res.emailStatus || '';

  if (status === 'Terkirim') {
    if (iconEl) iconEl.innerHTML = '&#9989;';
    if (headingEl) {
      headingEl.textContent = defaultSuccessTitle;
      headingEl.style.color = 'var(--success)';
    }
    if (badgeEl) {
      badgeEl.className = 'status-pill-lg badge-success';
      badgeEl.textContent = 'Sertifikat Terkirim';
    }
  } else if (status === 'Menunggu Antrian') {
    if (iconEl) iconEl.innerHTML = '&#9203;';
    if (headingEl) {
      headingEl.textContent = 'Data Tersimpan — Sertifikat Menunggu Antrian';
      headingEl.style.color = '#c2410c';
    }
    if (badgeEl) {
      badgeEl.className = 'status-pill-lg badge-queue';
      badgeEl.textContent = 'Menunggu Antrian Otomatis';
    }
  } else if (status === 'Menunggu Sertifikat') {
    if (iconEl) iconEl.innerHTML = '&#128196;';
    if (headingEl) {
      headingEl.textContent = 'Data Tersimpan — Menunggu Sertifikat PDF';
      headingEl.style.color = 'var(--warning)';
    }
    if (badgeEl) {
      badgeEl.className = 'status-pill-lg badge-warning';
      badgeEl.textContent = 'Menunggu Sertifikat';
    }
  } else {
    if (iconEl) iconEl.innerHTML = '&#9888;&#65039;';
    if (headingEl) {
      headingEl.textContent = 'Data Tersimpan — Sertifikat Tidak Dapat Terkirim';
      headingEl.style.color = 'var(--danger)';
    }
    if (badgeEl) {
      badgeEl.className = 'status-pill-lg badge-danger';
      badgeEl.textContent = status || 'Gagal Kirim';
    }
  }
}

function renderEmailResultAlert(boxEl, res, email) {
  const triggerInfo = res.autoTrigger || APP_STATE.autoTrigger || { active: false, hour: 7 };
  const scheduleText = triggerInfo.active
    ? 'Sistem akan memproses antrian secara otomatis setiap hari sekitar pukul <strong>' + escapeHtml(formatTriggerHour(triggerInfo.hour)) + '</strong>.'
    : 'Tim BOSP akan segera memproses pengiriman antrian sertifikat Anda.';

  boxEl.className = 'alert';
  if (res.emailStatus === 'Terkirim') {
    boxEl.classList.add('alert-info');
    const folderInfo = res.certFolderName
      ? 'dari folder <strong>' + escapeHtml(res.certFolderName) + '</strong> '
      : (res.materiFokus ? 'dari folder <strong>' + escapeHtml(res.materiFokus) + '</strong> ' : '');
    boxEl.innerHTML =
      '<strong>Sertifikat PDF Terkirim!</strong><br>' +
      'File <code>' + escapeHtml(res.certFileName) + '</code> ' + folderInfo +
      'telah dikirim ke email <strong>' + escapeHtml(email) + '</strong>. Silakan periksa Kotak Masuk atau folder Spam.';
  } else if (res.emailStatus === 'Menunggu Antrian') {
    boxEl.classList.add('alert-queue');
    boxEl.innerHTML =
      '<strong>Status Sertifikat: Menunggu Antrian Pengiriman</strong><br>' +
      'Kuota pengiriman email harian saat ini telah mencapai batas. ' +
      (res.certFileName ? 'File sertifikat <code>' + escapeHtml(res.certFileName) + '</code> sudah siap. ' : '') +
      'Data Anda telah tersimpan aman dan <strong>tidak perlu mengirim ulang</strong>.<br>' +
      scheduleText + ' Tujuan email: <strong>' + escapeHtml(email) + '</strong>.';
  } else if (res.emailStatus === 'Menunggu Sertifikat') {
    boxEl.classList.add('alert-warning');
    boxEl.innerHTML =
      '<strong>Status Sertifikat: Menunggu Sinkronisasi File PDF</strong><br>' +
      escapeHtml(res.emailNote || 'File PDF sertifikat belum ditemukan di folder sertifikat terkait.') + '<br>' +
      'Data Anda telah aman tersimpan dan <strong>tidak perlu mengirim ulang</strong>. ' +
      scheduleText + ' Tujuan email: <strong>' + escapeHtml(email) + '</strong>.';
  } else {
    boxEl.classList.add('alert-danger');
    boxEl.innerHTML =
      '<strong>Sertifikat Belum Dapat Terkirim (' + escapeHtml(res.emailStatus || 'Gagal Kirim') + ')</strong><br>' +
      escapeHtml(res.emailNote || 'Terjadi kendala saat memproses atau mengirim sertifikat.') + '<br>' +
      'Data Anda sudah tersimpan aman. Anda tidak perlu mengisi ulang; ' +
      'Tim BOSP akan menindaklanjuti atau sistem akan mencoba ulang ke <strong>' + escapeHtml(email) + '</strong>.';
  }
}

function showSubmissionStatusPopup(res, email, roleLabel) {
  if (!res || res.emailStatus === 'Terkirim') return;

  const triggerInfo = res.autoTrigger || APP_STATE.autoTrigger || { active: false, hour: 7 };
  const schedulePlain = triggerInfo.active
    ? 'Sistem akan memeriksa dan mengirim otomatis setiap hari sekitar pukul ' + formatTriggerHour(triggerInfo.hour) + '.'
    : 'Tim BOSP akan segera memproses pengiriman ulang sertifikat Anda.';

  let title = 'Pemberitahuan Status Sertifikat (' + roleLabel + ')';
  let msg = '';

  if (res.emailStatus === 'Menunggu Antrian') {
    title = 'Sertifikat Menunggu Antrian (' + roleLabel + ')';
    msg =
      'Data Anda telah berhasil disimpan, namun sertifikat PDF belum dapat dikirim detik ini karena kuota pengiriman email harian telah habis / mencapai batas cadangan.\n\n' +
      '\u2022 Status: Menunggu Antrian\n' +
      (res.certFileName ? '\u2022 File Sertifikat Siap: ' + res.certFileName + '\n' : '') +
      '\u2022 Email Tujuan: ' + email + '\n\n' +
      'Anda TIDAK perlu mengisi atau mengunggah ulang. ' + schedulePlain;
  } else if (res.emailStatus === 'Menunggu Sertifikat') {
    title = 'Menunggu Sinkronisasi Sertifikat (' + roleLabel + ')';
    msg =
      'Data Anda telah berhasil disimpan, namun file PDF sertifikat atas nama Anda belum ditemukan di folder sertifikat terkait.\n\n' +
      '\u2022 Status: Menunggu Sertifikat\n' +
      '\u2022 Email Tujuan: ' + email + '\n' +
      (res.emailNote ? '\u2022 Keterangan: ' + res.emailNote + '\n' : '') + '\n' +
      'Anda TIDAK perlu mengisi atau mengunggah ulang. ' + schedulePlain;
  } else {
    title = 'Sertifikat Tidak Dapat Terkirim (' + roleLabel + ')';
    msg =
      'Data Anda telah berhasil disimpan, namun sertifikat PDF tidak dapat dikirim saat ini.\n\n' +
      '\u2022 Status: ' + (res.emailStatus || 'Gagal Kirim') + '\n' +
      '\u2022 Email Tujuan: ' + email + '\n' +
      '\u2022 Keterangan: ' + (res.emailNote || 'Terjadi kendala teknis saat pengiriman email.') + '\n\n' +
      'Anda TIDAK perlu mengisi ulang formulir. Mohon tunggu pengiriman ulang otomatis atau hubungi Tim BOSP.';
  }

  showNotice(msg, title);
}

function showSuccessResult(res, email) {
  if (res.autoTrigger) APP_STATE.autoTrigger = res.autoTrigger;
  document.getElementById('evaluasiForm').classList.add('hidden');
  document.getElementById('successCard').classList.remove('hidden');

  document.getElementById('resSubmisiId').textContent = res.submissionId || '-';
  document.getElementById('resSubmitTime').textContent = res.submitTime || '-';
  document.getElementById('resMateriFokus').textContent = res.materiFokus || '-';

  const filesUl = document.getElementById('resFilesUl');
  filesUl.innerHTML = (res.uploadedFiles || []).map(function (f) {
    return '<li>' + escapeHtml(f.name) + '</li>';
  }).join('');

  updateResultCardStatus('', res, 'Evaluasi Peserta Fasnas Berhasil Disimpan!');
  renderEmailResultAlert(document.getElementById('resEmailAlert'), res, email);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  showSubmissionStatusPopup(res, email, 'Peserta Fasnas');
}

function resetEvaluasiForm() {
  document.getElementById('evaluasiForm').reset();
  APP_STATE.selectedFiles = [];
  renderSelectedFiles();
  populateMasterDropdownsInitial();
  document.querySelectorAll('.q-block.invalid').forEach(function (el) { el.classList.remove('invalid'); });
  document.getElementById('successCard').classList.add('hidden');
  document.getElementById('evaluasiForm').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== SUBMIT PENYUSUN / NARASUMBER ==================== */
async function handlePenyusunSubmit(e) {
  e.preventDefault();

  const manualMode = isPnManualMode();
  const satkerEl = document.getElementById(manualMode ? 'pnSatuanKerjaInput' : 'pnSatuanKerjaSelect');
  const namaEl = document.getElementById(manualMode ? 'pnNamaLengkapInput' : 'pnNamaLengkapSelect');

  const payload = {
    email: document.getElementById('pnEmail').value.trim(),
    peran: document.getElementById('pnPeran').value.trim(),
    satuanKerja: satkerEl.value.trim(),
    namaLengkap: namaEl.value.trim(),
    materiFokus: document.getElementById('pnMateriFokus').value.trim(),
    useManual: manualMode,
    files: []
  };

  if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
    showNotice('Format alamat email tidak valid atau masih kosong.', 'Validasi Email');
    document.getElementById('pnEmail').focus();
    return;
  }

  if (!payload.peran) {
    showNotice('Mohon pilih Peran (Penyusun Materi atau Narasumber).', 'Data Belum Lengkap');
    document.getElementById('pnPeran').focus();
    return;
  }

  if (!payload.satuanKerja) {
    showNotice(
      manualMode
        ? 'Mohon isi Satuan Kerja terlebih dahulu sebelum mengisi Nama Lengkap.'
        : 'Mohon pilih Satuan Kerja terlebih dahulu. Jika belum terdaftar, centang opsi ketik manual.',
      'Satuan Kerja Wajib'
    );
    if (!satkerEl.disabled) {
      satkerEl.focus();
    } else {
      const toggleEl = document.getElementById('pnManualMode');
      if (toggleEl) toggleEl.focus();
    }
    return;
  }

  if (!payload.namaLengkap) {
    showNotice(
      manualMode
        ? 'Mohon ketik Nama Lengkap sesuai yang tercantum pada sertifikat.'
        : 'Mohon pilih Nama Lengkap sesuai padanan Satuan Kerja pada spreadsheet.',
      'Nama Lengkap Wajib'
    );
    if (!namaEl.disabled) namaEl.focus();
    return;
  }

  const isNarasumber = payload.peran === 'Narasumber';
  if (isNarasumber) {
    if (!payload.materiFokus) {
      showNotice('Untuk peran Narasumber, mohon pilih Materi/Fokus Pendampingan BOSP Kinerja.', 'Materi Wajib');
      document.getElementById('pnMateriFokus').focus();
      return;
    }

    if (APP_STATE.pnSelectedFiles.length === 0) {
      setPnUploadError('Wajib mengunggah minimal 1 Dokumen Hasil Monitoring dalam format PDF atau Word (.pdf, .doc, .docx).');
      document.getElementById('pnUploadSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
      showNotice(
        'Untuk peran Narasumber, pertanyaan Unggah Dokumen Hasil Monitoring wajib diisi.\nSilakan unggah dokumen dalam format PDF (.pdf) atau Word (.doc, .docx).',
        'Dokumen Monitoring Wajib Diisi'
      );
      return;
    }

    const invalidFile = APP_STATE.pnSelectedFiles.find(function (f) { return !isAllowedPdfOrWord(f); });
    if (invalidFile) {
      setPnUploadError('File "' + invalidFile.name + '" tidak diperbolehkan. Hanya format PDF (.pdf) atau Word (.doc, .docx).');
      document.getElementById('pnUploadSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
      showNotice('File "' + invalidFile.name + '" bukan dokumen PDF atau Word (.pdf, .doc, .docx).', 'Format File Tidak Diizinkan');
      return;
    }

    setPnUploadError('');
  }

  const loadingMsg = isNarasumber
    ? 'Mengunggah dokumen monitoring & mengirim sertifikat PDF Narasumber pada folder "' + payload.materiFokus + '"...'
    : 'Mencari sertifikat PDF Penyusun Materi & mengirim email...';
  showLoading(loadingMsg);

  try {
    if (isNarasumber) {
      payload.files = await Promise.all(APP_STATE.pnSelectedFiles.map(readFileAsBase64));
    }

    const res = await callGasApi('submitPenyusunNarasumber', { data: payload });
    hideLoading();
    if (res.autoTrigger) APP_STATE.autoTrigger = res.autoTrigger;
    const roleLabel = payload.peran === 'Narasumber' ? 'Narasumber' : 'Penyusun Materi';

    document.getElementById('penyusunForm').classList.add('hidden');
    document.getElementById('pnSuccessCard').classList.remove('hidden');
    document.getElementById('pnResSubmisiId').textContent = res.submissionId || '-';
    document.getElementById('pnResSubmitTime').textContent = res.submitTime || '-';
    document.getElementById('pnResMateriFokus').textContent = res.materiFokus || '-';
    document.getElementById('pnResMateriRow').classList.toggle('hidden', !res.materiFokus);

    const filesBox = document.getElementById('pnResFilesBox');
    const filesUl = document.getElementById('pnResFilesUl');
    if (Array.isArray(res.uploadedFiles) && res.uploadedFiles.length > 0) {
      filesUl.innerHTML = res.uploadedFiles.map(function (f) {
        return '<li>' + escapeHtml(f.name) + '</li>';
      }).join('');
      filesBox.classList.remove('hidden');
    } else {
      filesUl.innerHTML = '';
      filesBox.classList.add('hidden');
    }

    updateResultCardStatus('pn', res, 'Permintaan Sertifikat ' + roleLabel + ' Berhasil Diproses!');
    renderEmailResultAlert(document.getElementById('pnResEmailAlert'), res, payload.email);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showSubmissionStatusPopup(res, payload.email, roleLabel);
  } catch (err) {
    hideLoading();
    showNotice('Gagal memproses sertifikat: ' + err.message, 'Terjadi Kesalahan');
  }
}

function resetPenyusunForm() {
  document.getElementById('penyusunForm').reset();
  APP_STATE.pnSelectedFiles = [];
  APP_STATE.pnAutoFilledEmail = false;
  APP_STATE.pnAutoFilledMateri = false;
  const pnInput = document.getElementById('pnFileInput');
  if (pnInput) pnInput.value = '';
  renderPnSelectedFiles();
  setPnUploadError('');
  handlePnPeranChange(true);
  initPenyusunFields();
  const filesBox = document.getElementById('pnResFilesBox');
  const filesUl = document.getElementById('pnResFilesUl');
  if (filesBox) filesBox.classList.add('hidden');
  if (filesUl) filesUl.innerHTML = '';
  document.getElementById('pnSuccessCard').classList.add('hidden');
  document.getElementById('penyusunForm').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== ADMIN DASHBOARD ==================== */
async function handleAdminLogin(e) {
  e.preventDefault();
  const pin = document.getElementById('adminPinInput').value;
  const errEl = document.getElementById('adminPinError');
  errEl.classList.add('hidden');
  showLoading('Memverifikasi PIN Admin...');

  try {
    const res = await callGasApi('verifyAdminPin', { pin: pin });
    hideLoading();
    if (res && res.valid) {
      APP_STATE.adminToken = res.token;
      sessionStorage.setItem('BOSP_ADMIN_TOKEN', res.token);
      document.getElementById('adminPinInput').value = '';
      document.getElementById('adminLoginCard').classList.add('hidden');
      document.getElementById('adminContent').classList.remove('hidden');
      loadAdminDashboard();
    } else {
      errEl.textContent = (res && res.message) || 'PIN tidak valid.';
      errEl.classList.remove('hidden');
    }
  } catch (err) {
    hideLoading();
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

function adminLogout() {
  APP_STATE.adminToken = '';
  sessionStorage.removeItem('BOSP_ADMIN_TOKEN');
  document.getElementById('adminContent').classList.add('hidden');
  document.getElementById('adminLoginCard').classList.remove('hidden');
}

async function loadAdminDashboard() {
  showLoading('Memuat data rekapitulasi...');
  try {
    const data = await callGasApi('getAdminDashboardData', { token: APP_STATE.adminToken });
    hideLoading();

    APP_STATE.adminPesertaRows = data.pesertaRows || [];
    APP_STATE.adminPenyusunRows = data.penyusunRows || [];
    APP_STATE.adminStats = data.stats || null;
    APP_STATE.adminAutoTrigger = data.autoTrigger || null;
    APP_STATE.adminQuotaReserve = (data.stats && typeof data.stats.quotaReserve === 'number') ? data.stats.quotaReserve : 2;
    APP_STATE.adminSettings = data.settings || {};

    if (Array.isArray(data.materiOptions) && data.materiOptions.length > 0) {
      APP_STATE.materiOptions = data.materiOptions;
      populateMateriSelects();
    }

    document.getElementById('masterInfoBadge').textContent =
      'Master Peserta: ' + (data.stats.masterPesertaCount || 0) +
      ' | Master Penyusun: ' + (data.stats.masterPenyusunCount || 0);

    document.getElementById('linkSpreadsheet').href = data.links.spreadsheetUrl || '#';
    document.getElementById('linkMonitoringFolder').href = data.links.monitoringFolderUrl || '#';
    document.getElementById('linkCertFolder').href = data.links.certificateFolderUrl || '#';
    document.getElementById('linkNarasumberCertFolder').href = data.links.narasumberCertificateFolderUrl || '#';
    document.getElementById('linkPenyusunCertFolder').href = data.links.penyusunCertificateFolderUrl || '#';

    const formLink = document.getElementById('linkGoogleForm');
    if (data.links.googleFormUrl) {
      formLink.href = data.links.googleFormUrl;
      formLink.classList.remove('hidden');
    } else {
      formLink.classList.add('hidden');
    }

    renderAdminKpis();
    renderAutoTriggerPanel();
    renderAdminTable();
  } catch (err) {
    hideLoading();
    if (String(err.message).indexOf('Sesi Admin') !== -1) {
      adminLogout();
    }
    showNotice(err.message, 'Gagal Memuat Dashboard');
  }
}

function renderAdminKpis() {
  if (!APP_STATE.adminStats) return;
  const isPenyusun = APP_STATE.adminSubTab === 'penyusun';
  const stat = isPenyusun ? APP_STATE.adminStats.penyusun : APP_STATE.adminStats.peserta;
  const antrian = stat.antrian || 0;
  const menunggu = stat.menunggu || 0;
  const gagal = stat.gagal || 0;

  document.getElementById('kpiTotalLabel').textContent = isPenyusun ? 'Total Penyusun/Narasumber' : 'Total Peserta Fasnas';
  document.getElementById('kpiTotal').textContent = stat.total || 0;
  document.getElementById('kpiTerkirim').textContent = stat.terkirim || 0;
  document.getElementById('kpiPending').textContent = antrian + menunggu + gagal;
  document.getElementById('kpiPendingDetail').textContent =
    'Antrian Kuota: ' + antrian + ' \u2022 PDF: ' + menunggu + ' \u2022 Gagal: ' + gagal;

  const qVal = APP_STATE.adminStats.remainingQuota;
  const qSource = APP_STATE.adminStats.quotaSource || (APP_STATE.adminStats.emailRelayEnabled ? 'belajar.id' : 'gmail');
  const qError = APP_STATE.adminStats.quotaError || '';

  document.getElementById('kpiQuota').textContent = (qVal !== null && qVal !== undefined) ? qVal : '-';
  document.getElementById('kpiQuotaDetail').textContent = qError
    ? qError
    : ('Batas cadangan antrian: ' + APP_STATE.adminQuotaReserve + ' email');

  const chip = document.getElementById('kpiQuotaSourceChip');
  if (chip) {
    if (qSource === 'belajar.id') {
      if (qVal !== null && qVal !== undefined) {
        chip.className = 'quota-source-chip relay-ok';
        chip.textContent = 'Relay: belajar.id';
      } else {
        chip.className = 'quota-source-chip relay-err';
        chip.textContent = 'Relay Error';
      }
    } else {
      chip.className = 'quota-source-chip';
      chip.textContent = 'Akun: Gmail';
    }
  }
}

async function handleTestRelay() {
  showLoading('Menguji koneksi ke Relay belajar.id...');
  try {
    const res = await callGasApi('testEmailRelayConnection', { token: APP_STATE.adminToken });
    hideLoading();
    showNotice(res.message, res.ok ? 'Tes Relay Berhasil' : 'Tes Relay Gagal');
    loadAdminDashboard();
  } catch (err) {
    hideLoading();
    showNotice('Gagal menguji relay: ' + err.message, 'Tes Relay Gagal');
  }
}

function populateTriggerHourOptions() {
  const sel = document.getElementById('triggerHourSelect');
  if (!sel) return;
  let html = '';
  for (let h = 0; h < 24; h++) {
    html += '<option value="' + h + '">' + String(h).padStart(2, '0') + ':00 WIB</option>';
  }
  sel.innerHTML = html;
  sel.value = '7';
}

function renderAutoTriggerPanel() {
  const badgeEl = document.getElementById('triggerStatusBadge');
  const infoEl = document.getElementById('triggerScheduleInfo');
  const lastRunEl = document.getElementById('triggerLastRunInfo');
  const errEl = document.getElementById('triggerErrorAlert');
  const hourSel = document.getElementById('triggerHourSelect');
  const btnDisable = document.getElementById('btnDisableTrigger');
  if (!badgeEl) return;

  const tr = APP_STATE.adminAutoTrigger || { active: false, hour: 7, quotaReserve: 2, lastRun: null, error: '' };
  if (hourSel && tr.hour !== undefined && tr.hour !== null) {
    hourSel.value = String(tr.hour);
  }

  if (tr.error) {
    badgeEl.className = 'badge badge-danger';
    badgeEl.textContent = 'Perlu Izin';
    errEl.textContent = tr.error;
    errEl.classList.remove('hidden');
  } else if (tr.active) {
    badgeEl.className = 'badge badge-success';
    badgeEl.textContent = 'Aktif (' + formatTriggerHour(tr.hour) + ')';
    errEl.classList.add('hidden');
  } else {
    badgeEl.className = 'badge badge-warning';
    badgeEl.textContent = 'Nonaktif';
    errEl.classList.add('hidden');
  }

  if (btnDisable) btnDisable.disabled = !tr.active;

  infoEl.textContent = tr.active
    ? 'Berjalan otomatis setiap hari sekitar pukul ' + formatTriggerHour(tr.hour) +
      ' untuk Peserta Fasnas, Narasumber & Penyusun Materi (cadangan kuota: ' + (tr.quotaReserve || 0) + ' email).'
    : 'Trigger harian belum aktif. Aktifkan agar sertifikat Menunggu Antrian & Menunggu Sertifikat diproses otomatis setiap hari.';

  if (tr.lastRun && tr.lastRun.runAt) {
    const lr = tr.lastRun;
    lastRunEl.textContent =
      'Terakhir berjalan: ' + lr.runAt + ' (' + (lr.source || '-') + ') — ' +
      'Terkirim: ' + (lr.sent || 0) +
      ', Antrian: ' + (lr.queued || 0) +
      ', Menunggu PDF: ' + (lr.stillMissing || 0) +
      ', Gagal: ' + (lr.failed || 0) +
      (lr.skipped ? ', Tertunda ke jadwal berikutnya: ' + lr.skipped : '') +
      (lr.note ? ' \u2022 ' + lr.note : '');
  } else {
    lastRunEl.textContent = 'Belum ada riwayat eksekusi antrian otomatis.';
  }
}

async function handleSaveTrigger(action) {
  const hourVal = Number(document.getElementById('triggerHourSelect').value || 7);
  const loadingMsg = action === 'disable'
    ? 'Menonaktifkan trigger otomatis harian...'
    : 'Memasang trigger otomatis harian pukul ' + formatTriggerHour(hourVal) + '...';
  showLoading(loadingMsg);

  try {
    const res = await callGasApi('configureDailyQueueTrigger', {
      token: APP_STATE.adminToken,
      triggerAction: action,
      hour: hourVal
    });
    hideLoading();
    APP_STATE.adminAutoTrigger = res.autoTrigger || null;
    if (res.autoTrigger) {
      APP_STATE.autoTrigger = { active: Boolean(res.autoTrigger.active), hour: res.autoTrigger.hour };
    }
    renderAutoTriggerPanel();
    showNotice(res.message, 'Pengaturan Trigger Harian');
  } catch (err) {
    hideLoading();
    showNotice('Gagal mengatur trigger otomatis: ' + err.message, 'Gagal Mengatur Trigger');
  }
}

function handleRunAutoQueueNow() {
  document.getElementById('detailModalTitle').textContent = 'Jalankan Antrian Sertifikat Otomatis';
  document.getElementById('detailModalBody').innerHTML =
    '<div style="font-size:14px; line-height:1.6;">' +
      'Sistem akan memproses seluruh sertifikat yang berstatus <strong>Menunggu Antrian</strong>, <strong>Gagal</strong>, dan <strong>Menunggu Sertifikat</strong> ' +
      'pada <strong>Peserta Fasnas</strong> sekaligus <strong>Penyusun/Narasumber</strong> dengan tetap menjaga batas cadangan kuota email harian (' +
      escapeHtml(String(APP_STATE.adminQuotaReserve)) + ' email). Lanjutkan?' +
    '</div>' +
    '<div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px;">' +
      '<button type="button" class="btn btn-outline btn-sm" onclick="closeModal(\'detailModal\')">Batal</button>' +
      '<button type="button" class="btn btn-success btn-sm" onclick="executeRunAutoQueueNow()">Jalankan Sekarang</button>' +
    '</div>';
  document.getElementById('detailModal').classList.add('show');
}

async function executeRunAutoQueueNow() {
  closeModal('detailModal');
  showLoading('Menjalankan antrian otomatis lintas Peserta & Penyusun/Narasumber...');

  try {
    const res = await callGasApi('runAutoQueueNow', { token: APP_STATE.adminToken });
    hideLoading();
    showQueueResultNotice(res, 'Hasil Eksekusi Antrian Otomatis');
    loadAdminDashboard();
  } catch (err) {
    hideLoading();
    showNotice('Gagal menjalankan antrian: ' + err.message, 'Gagal Eksekusi Antrian');
  }
}

function showQueueResultNotice(res, title) {
  if (res.busy) {
    showNotice(res.note || 'Antrian sedang diproses oleh eksekusi lain.', 'Antrian Sedang Berjalan');
    return;
  }
  const lines = [
    'Diproses: ' + (res.processed || 0),
    'Berhasil Terkirim: ' + (res.sent || 0),
    'Menunggu Antrian (kuota): ' + (res.queued || 0),
    'PDF Masih Belum Ditemukan: ' + (res.stillMissing || 0),
    'Gagal Kirim/Pencarian: ' + (res.failed || 0)
  ];
  if (res.skipped) lines.push('Ditunda ke jadwal berikutnya: ' + res.skipped);
  if (res.remainingQuotaAfter !== null && res.remainingQuotaAfter !== undefined) {
    lines.push('Sisa Kuota Email (' + (res.quotaSource || '-') + '): ' + res.remainingQuotaAfter);
  }
  if (res.note) lines.push('\nCatatan: ' + res.note);
  showNotice(lines.join('\n'), title || 'Sinkronisasi Selesai');
}

function renderAdminTable() {
  const thead = document.getElementById('adminTableHead');
  const tbody = document.getElementById('adminTableBody');
  const q = (document.getElementById('adminSearchInput').value || '').toLowerCase().trim();
  const filterMateri = document.getElementById('adminFilterMateri').value;
  const filterStatus = document.getElementById('adminFilterStatus').value;
  const isPenyusun = APP_STATE.adminSubTab === 'penyusun';

  if (isPenyusun) {
    thead.innerHTML =
      '<tr>' +
        '<th>Waktu &amp; ID</th>' +
        '<th>Nama Lengkap &amp; Peran</th>' +
        '<th>Satuan Kerja, Materi &amp; Email</th>' +
        '<th>Dokumen Monitoring</th>' +
        '<th>Status Sertifikat PDF</th>' +
        '<th>Aksi</th>' +
      '</tr>';

    const filtered = APP_STATE.adminPenyusunRows.filter(function (row) {
      if (filterStatus !== 'ALL' && row.statusEmail !== filterStatus) return false;
      if (filterMateri !== 'ALL' && row.materiFokus !== filterMateri) return false;
      if (!q) return true;
      return (
        row.namaLengkap.toLowerCase().indexOf(q) !== -1 ||
        row.satuanKerja.toLowerCase().indexOf(q) !== -1 ||
        row.materiFokus.toLowerCase().indexOf(q) !== -1 ||
        row.email.toLowerCase().indexOf(q) !== -1 ||
        row.peran.toLowerCase().indexOf(q) !== -1
      );
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--muted);">Belum ada data Penyusun/Narasumber yang cocok.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (row) {
      const badgeClass = getStatusBadgeClass(row.statusEmail);
      const fileCount = row.daftarFile ? row.daftarFile.split('\n').filter(Boolean).length : 0;

      return (
        '<tr>' +
          '<td><strong>' + escapeHtml(row.idSubmisi) + '</strong><br><span style="color:var(--muted); font-size:12px;">' + escapeHtml(row.waktuSubmit) + '</span></td>' +
          '<td><strong>' + escapeHtml(row.namaLengkap) + '</strong><br><span style="color:var(--muted); font-size:12px;">' + escapeHtml(row.peran) + '</span></td>' +
          '<td>' +
            '<strong>' + escapeHtml(row.satuanKerja) + '</strong><br>' +
            (row.materiFokus ? '<span class="materi-chip">' + escapeHtml(row.materiFokus) + '</span><br>' : '') +
            '<span style="font-size:12.5px;">' + escapeHtml(row.email) + '</span>' +
          '</td>' +
          '<td>' +
            (row.folderUrl
              ? '<a href="' + escapeAttr(row.folderUrl) + '" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Buka Drive (' + fileCount + ' file)</a>'
              : '<span style="color:var(--muted);">-</span>') +
          '</td>' +
          '<td>' +
            '<span class="badge ' + badgeClass + '">' + escapeHtml(row.statusEmail || '-') + '</span>' +
            (row.fileSertifikat ? '<div style="font-size:12px; margin-top:4px; color:var(--text);">' + escapeHtml(row.fileSertifikat) + '</div>' : '') +
            (row.catatanEmail ? '<div style="font-size:11.5px; margin-top:2px; color:var(--muted);">' + escapeHtml(row.catatanEmail) + '</div>' : '') +
          '</td>' +
          '<td>' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="openResendModal(' + row.rowIndex + ', \'penyusun\')">Kirim Ulang PDF</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
    return;
  }

  thead.innerHTML =
    '<tr>' +
      '<th>Waktu &amp; ID</th>' +
      '<th>Peserta (By Name)</th>' +
      '<th>Satker, Materi &amp; Email</th>' +
      '<th>Dokumen Monitoring</th>' +
      '<th>Status Sertifikat PDF</th>' +
      '<th>Aksi</th>' +
    '</tr>';

  const filtered = APP_STATE.adminPesertaRows.filter(function (row) {
    if (filterStatus !== 'ALL' && row.statusEmail !== filterStatus) return false;
    if (filterMateri !== 'ALL' && row.materiFokus !== filterMateri) return false;
    if (!q) return true;
    return (
      row.namaPeserta.toLowerCase().indexOf(q) !== -1 ||
      row.namaSatker.toLowerCase().indexOf(q) !== -1 ||
      row.nip.toLowerCase().indexOf(q) !== -1 ||
      row.email.toLowerCase().indexOf(q) !== -1 ||
      row.materiFokus.toLowerCase().indexOf(q) !== -1
    );
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--muted);">Tidak ada data evaluasi Peserta Fasnas yang cocok.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(function (row) {
    const badgeClass = getStatusBadgeClass(row.statusEmail);
    const fileCount = row.daftarFile ? row.daftarFile.split('\n').filter(Boolean).length : 0;

    return (
      '<tr>' +
        '<td><strong>' + escapeHtml(row.idSubmisi) + '</strong><br><span style="color:var(--muted); font-size:12px;">' + escapeHtml(row.waktuSubmit) + '</span></td>' +
        '<td><strong>' + escapeHtml(row.namaPeserta) + '</strong><br><span style="color:var(--muted); font-size:12px;">' + (row.nip ? 'NIP/ID: ' + escapeHtml(row.nip) + ' &bull; ' : '') + escapeHtml(row.jabatan) + '</span></td>' +
        '<td>' +
          '<strong>' + escapeHtml(row.namaSatker) + '</strong><br>' +
          (row.materiFokus ? '<span class="materi-chip">' + escapeHtml(row.materiFokus) + '</span><br>' : '') +
          '<span style="font-size:12.5px;">' + escapeHtml(row.email) + '</span>' +
        '</td>' +
        '<td>' +
          (row.folderUrl
            ? '<a href="' + escapeAttr(row.folderUrl) + '" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Buka Drive (' + fileCount + ' file)</a>'
            : '-') +
        '</td>' +
        '<td>' +
          '<span class="badge ' + badgeClass + '">' + escapeHtml(row.statusEmail || '-') + '</span>' +
          (row.fileSertifikat ? '<div style="font-size:12px; margin-top:4px; color:var(--text);">' + escapeHtml(row.fileSertifikat) + '</div>' : '') +
          (row.catatanEmail ? '<div style="font-size:11.5px; margin-top:2px; color:var(--muted);">' + escapeHtml(row.catatanEmail) + '</div>' : '') +
        '</td>' +
        '<td>' +
          '<div style="display:flex; flex-direction:column; gap:6px;">' +
            '<button type="button" class="btn btn-outline btn-sm" onclick="openDetailModal(' + row.rowIndex + ')">Detail Jawaban</button>' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="openResendModal(' + row.rowIndex + ', \'peserta\')">Kirim Ulang PDF</button>' +
          '</div>' +
        '</td>' +
      '</tr>'
    );
  }).join('');
}

function openDetailModal(rowIndex) {
  const row = APP_STATE.adminPesertaRows.find(function (r) { return r.rowIndex === rowIndex; });
  if (!row) return;

  document.getElementById('detailModalTitle').textContent = row.namaPeserta + ' — ' + row.namaSatker;
  let html =
    '<div style="margin-bottom:14px; font-size:13px; color:var(--muted);">' +
      'Submisi: ' + escapeHtml(row.idSubmisi) + ' &bull; ' + escapeHtml(row.waktuSubmit) +
      (row.materiFokus ? '<br>Materi/Fokus: <strong>' + escapeHtml(row.materiFokus) + '</strong>' : '') +
    '</div>';

  if (row.daftarFile) {
    html += '<div style="margin-bottom:14px; padding:10px 12px; background:#f8fafc; border:1px solid var(--border); border-radius:8px; font-size:13px;"><strong>File Monitoring:</strong><br>' +
      escapeHtml(row.daftarFile).replace(/\n/g, '<br>') + '</div>';
  }

  html += '<div style="display:flex; flex-direction:column; gap:10px;">';
  (row.answers || []).forEach(function (a) {
    html +=
      '<div style="padding:10px 12px; border:1px solid var(--border); border-radius:8px;">' +
        '<div style="font-weight:600; font-size:13px; color:var(--primary-dark);">' + escapeHtml(a.question) + '</div>' +
        '<div style="font-size:13.5px; margin-top:4px;">' + escapeHtml(a.answer || '-') + '</div>' +
      '</div>';
  });
  html += '</div>';

  document.getElementById('detailModalBody').innerHTML = html;
  document.getElementById('detailModal').classList.add('show');
}

function openResendModal(rowIndex, recordType) {
  const isPenyusun = recordType === 'penyusun';
  const row = isPenyusun
    ? APP_STATE.adminPenyusunRows.find(function (r) { return r.rowIndex === rowIndex; })
    : APP_STATE.adminPesertaRows.find(function (r) { return r.rowIndex === rowIndex; });
  if (!row) return;

  document.getElementById('resendRowIndex').value = rowIndex;
  document.getElementById('resendRecordType').value = isPenyusun ? 'penyusun' : 'peserta';
  document.getElementById('resendSchoolInfo').innerHTML = isPenyusun
    ? ('<strong>' + escapeHtml(row.namaLengkap) + '</strong> (' + escapeHtml(row.satuanKerja) + ')' +
      ' &bull; <em>' + escapeHtml(row.peran) + '</em>' +
      (row.materiFokus ? '<br><span class="materi-chip">' + escapeHtml(row.materiFokus) + '</span>' : ''))
    : ('<strong>' + escapeHtml(row.namaPeserta) + '</strong> (' + escapeHtml(row.namaSatker) + ')<br><span class="materi-chip">' + escapeHtml(row.materiFokus || '-') + '</span>');
  document.getElementById('resendEmailInput').value = row.email;
  document.getElementById('resendModal').classList.add('show');
}

async function handleResendSubmit(e) {
  e.preventDefault();
  const rowIndex = Number(document.getElementById('resendRowIndex').value);
  const recordType = document.getElementById('resendRecordType').value || 'peserta';
  const email = document.getElementById('resendEmailInput').value.trim();

  closeModal('resendModal');
  showLoading('Mencocokkan sertifikat PDF & mengirim email...');

  try {
    const res = await callGasApi('resendCertificateForRow', {
      token: APP_STATE.adminToken,
      rowIndex: rowIndex,
      overrideEmail: email,
      recordType: recordType
    });
    hideLoading();
    const lines = [
      'Status: ' + (res.status || '-'),
      'Email Tujuan: ' + email
    ];
    if (res.certFileName) lines.push('File Sertifikat: ' + res.certFileName);
    if (res.sentTimeStr) lines.push('Waktu Kirim: ' + res.sentTimeStr);
    if (res.note) lines.push('Keterangan: ' + res.note);
    showNotice(lines.join('\n'), 'Hasil Kirim Ulang Sertifikat');
    loadAdminDashboard();
  } catch (err) {
    hideLoading();
    showNotice('Gagal: ' + err.message, 'Gagal Mengirim');
  }
}

function handleSyncPending() {
  const isPenyusun = APP_STATE.adminSubTab === 'penyusun';
  const label = isPenyusun ? 'Penyusun/Narasumber' : 'Peserta Fasnas';
  document.getElementById('detailModalTitle').textContent = 'Konfirmasi Kirim Sertifikat Tertunda';
  document.getElementById('detailModalBody').innerHTML =
    '<div style="font-size:14px; line-height:1.6;">' +
      'Sistem akan mencari file PDF sertifikat yang belum terkirim pada rekap <strong>' + escapeHtml(label) + '</strong> ' +
      'dan langsung mengirim email ke penerima terkait (dengan tetap menjaga batas cadangan kuota ' +
      escapeHtml(String(APP_STATE.adminQuotaReserve)) + ' email). Lanjutkan?' +
    '</div>' +
    '<div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px;">' +
      '<button type="button" class="btn btn-outline btn-sm" onclick="closeModal(\'detailModal\')">Batal</button>' +
      '<button type="button" class="btn btn-success btn-sm" onclick="executeSyncPending()">Lanjutkan Kirim</button>' +
    '</div>';
  document.getElementById('detailModal').classList.add('show');
}

async function executeSyncPending() {
  const recordType = APP_STATE.adminSubTab === 'penyusun' ? 'penyusun' : 'peserta';
  closeModal('detailModal');
  showLoading('Menyinkronkan & mengirim sertifikat tertunda...');

  try {
    const res = await callGasApi('syncAndSendPendingCertificates', {
      token: APP_STATE.adminToken,
      recordType: recordType
    });
    hideLoading();
    showQueueResultNotice(res, 'Sinkronisasi Selesai');
    loadAdminDashboard();
  } catch (err) {
    hideLoading();
    showNotice('Gagal sinkronisasi: ' + err.message, 'Gagal Sinkronisasi');
  }
}

function renderMateriScanSection(sec) {
  let html = '<div style="margin-bottom:18px;">';
  html += '<h4 style="margin:0 0 8px; color:var(--primary-dark);">' + escapeHtml(sec.label) + '</h4>';
  if (!sec.ok) {
    html += '<div class="alert alert-danger" style="font-size:12.5px;">Gagal mengakses folder: ' + escapeHtml(sec.error) + '</div></div>';
    return html;
  }
  html +=
    '<p style="margin:0 0 8px; font-size:13px;">Folder Utama: <strong>' + escapeHtml(sec.rootFolderName) + '</strong> (' + sec.totalFiles + ' total PDF) ' +
    '&bull; <a href="' + escapeAttr(sec.rootFolderUrl) + '" target="_blank" rel="noopener">Buka Folder Drive</a></p>';

  (sec.folders || []).forEach(function (fd) {
    html += '<div class="folder-scan-card">';
    html += '<div class="folder-scan-head">';
    html += '<strong>' + escapeHtml(fd.materiFokus) + '</strong>';
    if (fd.found) {
      html += '<span><span class="badge badge-success">' + fd.count + ' PDF</span> &bull; <a href="' + escapeAttr(fd.folderUrl) + '" target="_blank" rel="noopener" style="font-size:12.5px;">Buka Folder</a></span>';
    } else {
      html += '<span class="badge badge-danger">Folder Belum Ditemukan</span>';
    }
    html += '</div>';

    if (!fd.found) {
      html += '<div style="font-size:12.5px; color:var(--danger);">Buat subfolder <code>' + escapeHtml(fd.materiFokus) + '</code> di dalam folder utama ini (atau jalankan <code>setupSistemAwal</code>).</div>';
    } else if (fd.count === 0) {
      html += '<div style="font-size:12.5px; color:var(--muted);">Belum ada file PDF di dalam folder ini.</div>';
    } else {
      html += '<ul style="margin:6px 0 0; padding-left:18px; font-size:12.5px; max-height:130px; overflow:auto;">';
      fd.files.forEach(function (f) {
        const pathLabel = f.path ? '<span style="color:var(--muted);">[' + escapeHtml(f.path) + ']</span> ' : '';
        html += '<li>' + pathLabel + '<a href="' + escapeAttr(f.url) + '" target="_blank" rel="noopener">' + escapeHtml(f.name) + '</a> <span style="color:var(--muted);">(' + f.sizeKb + ' KB)</span></li>';
      });
      html += '</ul>';
    }
    html += '</div>';
  });

  if (sec.rootPdfFiles && sec.rootPdfFiles.length > 0) {
    html += '<div class="alert alert-warning" style="font-size:12.5px;"><strong>Catatan:</strong> Ditemukan <strong>' + sec.rootPdfFiles.length + '</strong> file PDF di luar subfolder Materi/Fokus. Pindahkan ke subfolder Materi/Fokus agar terbaca otomatis.</div>';
  }
  html += '</div>';
  return html;
}

async function openCertScanModal() {
  document.getElementById('certScanBody').innerHTML = 'Memindai ke-3 folder sertifikat (Peserta, Narasumber, Penyusun)...';
  document.getElementById('certScanModal').classList.add('show');

  try {
    const res = await callGasApi('scanCertificateFolder', { token: APP_STATE.adminToken });
    let html = '';
    html += renderMateriScanSection(res.peserta);
    html += renderMateriScanSection(res.narasumber);

    const p = res.penyusun;
    html += '<div style="margin-bottom:8px;">';
    html += '<h4 style="margin:0 0 8px; color:#0f766e;">' + escapeHtml(p.label) + ' (Tanpa Subfolder Materi)</h4>';
    if (!p.ok) {
      html += '<div class="alert alert-danger" style="font-size:12.5px;">Gagal mengakses folder: ' + escapeHtml(p.error) + '</div>';
    } else {
      html += '<div class="folder-scan-card">';
      html += '<div class="folder-scan-head">';
      html += '<strong>' + escapeHtml(p.rootFolderName) + '</strong>';
      html += '<span><span class="badge badge-success">' + p.totalFiles + ' PDF</span> &bull; <a href="' + escapeAttr(p.rootFolderUrl) + '" target="_blank" rel="noopener" style="font-size:12.5px;">Buka Folder</a></span>';
      html += '</div>';
      if (p.totalFiles === 0) {
        html += '<div style="font-size:12.5px; color:var(--muted);">Belum ada file PDF di dalam folder sertifikat Penyusun.</div>';
      } else {
        html += '<ul style="margin:6px 0 0; padding-left:18px; font-size:12.5px; max-height:160px; overflow:auto;">';
        p.files.forEach(function (f) {
          const pathLabel = f.path ? '<span style="color:var(--muted);">[' + escapeHtml(f.path) + ']</span> ' : '';
          html += '<li>' + pathLabel + '<a href="' + escapeAttr(f.url) + '" target="_blank" rel="noopener">' + escapeHtml(f.name) + '</a> <span style="color:var(--muted);">(' + f.sizeKb + ' KB)</span></li>';
        });
        html += '</ul>';
      }
      html += '</div>';
    }
    html += '</div>';

    document.getElementById('certScanBody').innerHTML = html;
  } catch (err) {
    document.getElementById('certScanBody').innerHTML = '<div class="alert alert-danger">' + escapeHtml(err.message) + '</div>';
  }
}

function openSettingsModal() {
  const s = APP_STATE.adminSettings || {};
  document.getElementById('cfgGoogleFormId').value = s.googleFormId || '';
  document.getElementById('cfgMonitoringFolderId').value = s.monitoringRootFolderId || '';
  document.getElementById('cfgCertFolderId').value = s.certificateFolderId || '';
  document.getElementById('cfgNarasumberCertFolderId').value = s.narasumberCertificateFolderId || '';
  document.getElementById('cfgPenyusunCertFolderId').value = s.penyusunCertificateFolderId || '';
  document.getElementById('cfgSpreadsheetId').value = s.spreadsheetId || '';

  document.getElementById('cfgEmailRelayEnabled').checked = Boolean(s.emailRelayEnabled);
  document.getElementById('cfgEmailRelayUrl').value = s.emailRelayUrl || '';
  const relayTokenEl = document.getElementById('cfgEmailRelaySecretToken');
  relayTokenEl.value = '';
  relayTokenEl.placeholder = s.emailRelayTokenConfigured
    ? 'Sudah tersimpan (kosongkan jika tidak diubah)'
    : 'Masukkan SECRET_TOKEN yang sama dengan Relay_BelajarId.gs';
  document.getElementById('cfgEmailRelayFallback').checked = Boolean(s.emailRelayFallbackToGmail);

  document.getElementById('cfgQuotaReserve').value = (s.quotaReserve !== undefined && s.quotaReserve !== null) ? s.quotaReserve : 2;
  document.getElementById('cfgAutoTriggerHour').value = (s.autoTriggerHour !== undefined && s.autoTriggerHour !== null) ? s.autoTriggerHour : 7;
  document.getElementById('cfgNewPin').value = '';
  document.getElementById('settingsModal').classList.add('show');
}

async function handleSaveSettings(e) {
  e.preventDefault();
  const payload = {
    googleFormId: document.getElementById('cfgGoogleFormId').value.trim(),
    monitoringRootFolderId: document.getElementById('cfgMonitoringFolderId').value.trim(),
    certificateFolderId: document.getElementById('cfgCertFolderId').value.trim(),
    narasumberCertificateFolderId: document.getElementById('cfgNarasumberCertFolderId').value.trim(),
    penyusunCertificateFolderId: document.getElementById('cfgPenyusunCertFolderId').value.trim(),
    spreadsheetId: document.getElementById('cfgSpreadsheetId').value.trim(),
    emailRelayEnabled: Boolean(document.getElementById('cfgEmailRelayEnabled').checked),
    emailRelayUrl: document.getElementById('cfgEmailRelayUrl').value.trim(),
    emailRelaySecretToken: document.getElementById('cfgEmailRelaySecretToken').value.trim(),
    emailRelayFallbackToGmail: Boolean(document.getElementById('cfgEmailRelayFallback').checked),
    quotaReserve: document.getElementById('cfgQuotaReserve').value.trim(),
    autoTriggerHour: document.getElementById('cfgAutoTriggerHour').value.trim(),
    newAdminPin: document.getElementById('cfgNewPin').value.trim()
  };

  closeModal('settingsModal');
  showLoading('Memverifikasi akses Form, Folder Drive, Spreadsheet & menyimpan pengaturan...');

  try {
    const res = await callGasApi('saveAdminSettings', {
      token: APP_STATE.adminToken,
      settings: payload
    });
    hideLoading();
    showNotice(res.message, 'Pengaturan Tersimpan');
    loadInitialForm();
    loadAdminDashboard();
  } catch (err) {
    hideLoading();
    showNotice('Gagal menyimpan pengaturan: ' + err.message, 'Gagal Menyimpan');
  }
}

/* ==================== HELPERS ==================== */
function showNotice(msg, title) {
  document.getElementById('detailModalTitle').textContent = title || 'Informasi';
  document.getElementById('detailModalBody').innerHTML =
    '<div style="font-size:14px; line-height:1.6; white-space:pre-line;">' + escapeHtml(msg) + '</div>' +
    '<div style="display:flex; justify-content:flex-end; margin-top:16px;">' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="closeModal(\'detailModal\')">Mengerti</button>' +
    '</div>';
  document.getElementById('detailModal').classList.add('show');
}

function showLoading(msg) {
  document.getElementById('loadingText').textContent = msg || 'Memproses...';
  document.getElementById('loadingOverlay').classList.add('show');
}

function hideLoading() {
  document.getElementById('loadingOverlay').classList.remove('show');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('show');
}

function closeModalOnBackdrop(event, id) {
  if (event.target && event.target.id === id) {
    closeModal(id);
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(str) {
  return escapeHtml(str);
}