const STORAGE_KEYS = {
  user: 'qualificator.activeUser',
  filters: 'qualificator.filters',
};

const DEFAULT_USER = 'demo';
const EMPTY_STATE = { selectedVehicleId: null, vehicles: [] };

const els = {
  userForm: document.getElementById('userForm'),
  usernameInput: document.getElementById('usernameInput'),
  activeUserLabel: document.getElementById('activeUserLabel'),
  vehicleForm: document.getElementById('vehicleForm'),
  vehicleList: document.getElementById('vehicleList'),
  vehicleDetails: document.getElementById('vehicleDetails'),
  vehicleDetailsEmpty: document.getElementById('vehicleDetailsEmpty'),
  selectedVehicleLabel: document.getElementById('selectedVehicleLabel'),
  vehicleTitle: document.getElementById('vehicleTitle'),
  vehicleSubtitle: document.getElementById('vehicleSubtitle'),
  vehicleTypeBadge: document.getElementById('vehicleTypeBadge'),
  vehicleProjectCode: document.getElementById('vehicleProjectCode'),
  vehicleChassis: document.getElementById('vehicleChassis'),
  vehicleOwner: document.getElementById('vehicleOwner'),
  completionChip: document.getElementById('completionChip'),
  logForm: document.getElementById('logForm'),
  logList: document.getElementById('logList'),
  testForm: document.getElementById('testForm'),
  testList: document.getElementById('testList'),
  vehicleNotesEditor: document.getElementById('vehicleNotesEditor'),
  saveNotesBtn: document.getElementById('saveNotesBtn'),
  reportCard: document.getElementById('reportCard'),
  reportStamp: document.getElementById('reportStamp'),
  generateReportBtn: document.getElementById('generateReportBtn'),
  copyReportBtn: document.getElementById('copyReportBtn'),
  metricVehicleCount: document.getElementById('metricVehicleCount'),
  metricOpenTests: document.getElementById('metricOpenTests'),
  metricAvgCompletion: document.getElementById('metricAvgCompletion'),
  searchInput: document.getElementById('searchInput'),
  typeFilter: document.getElementById('typeFilter'),
  completionFilter: document.getElementById('completionFilter'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  importBtn: document.getElementById('importBtn'),
  importInput: document.getElementById('importInput'),
};

const vehicleItemTemplate = document.getElementById('vehicleItemTemplate');
const testItemTemplate = document.getElementById('testItemTemplate');
const logItemTemplate = document.getElementById('logItemTemplate');

const state = {
  userName: '',
  userState: structuredClone(EMPTY_STATE),
  filters: loadFilters(),
  reportText: '',
  saveTimer: null,
};

initialize().catch((error) => {
  renderEmptyError(error);
});

async function initialize() {
  bindEvents();
  els.usernameInput.value = loadStoredUserName();
  applyFiltersToInputs();
  await loadUser(els.usernameInput.value || DEFAULT_USER);
  setTodayDefaults();
  renderAll();
}

function bindEvents() {
  els.userForm.addEventListener('submit', onUserSubmit);
  els.vehicleForm.addEventListener('submit', onVehicleSubmit);
  els.logForm.addEventListener('submit', onLogSubmit);
  els.testForm.addEventListener('submit', onTestSubmit);
  els.saveNotesBtn.addEventListener('click', saveNotes);
  els.generateReportBtn.addEventListener('click', renderAll);
  els.copyReportBtn.addEventListener('click', copyReportToClipboard);
  els.searchInput.addEventListener('input', onFilterChange);
  els.typeFilter.addEventListener('change', onFilterChange);
  els.completionFilter.addEventListener('change', onFilterChange);
  els.exportJsonBtn.addEventListener('click', exportJsonBackup);
  els.exportCsvBtn.addEventListener('click', exportCsvSummary);
  els.importBtn.addEventListener('click', () => els.importInput.click());
  els.importInput.addEventListener('change', onImportFileSelected);
}

async function onUserSubmit(event) {
  event.preventDefault();
  const enteredUser = normalizeUserName(els.usernameInput.value);
  if (!enteredUser) {
    return;
  }

  await loadUser(enteredUser);
}

async function loadUser(userName) {
  const normalizedUserName = normalizeUserName(userName) || DEFAULT_USER;
  setStatus(`Yükleniyor: ${normalizedUserName}`);

  const response = await fetch(`/api/users/${encodeURIComponent(normalizedUserName)}`);
  if (!response.ok) {
    throw new Error('Kullanıcı verisi yüklenemedi.');
  }

  const payload = await response.json();
  state.userName = normalizedUserName;
  state.userState = normalizeUserState(payload.state);
  localStorage.setItem(STORAGE_KEYS.user, normalizedUserName);
  els.usernameInput.value = normalizedUserName;
  els.activeUserLabel.textContent = `Aktif kullanıcı: ${normalizedUserName}`;
  setStatus('Veri yüklendi');
  setTodayDefaults();
  renderAll();
}

async function onVehicleSubmit(event) {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const vehicle = {
    id: crypto.randomUUID(),
    name: String(formData.get('name') || '').trim(),
    projectCode: String(formData.get('projectCode') || '').trim(),
    chassisNo: String(formData.get('chassisNo') || '').trim(),
    vehicleType: String(formData.get('vehicleType') || 'Diğer'),
    owner: String(formData.get('owner') || '').trim(),
    notes: String(formData.get('notes') || '').trim(),
    tests: [],
    logs: [],
  };

  if (!vehicle.name || !vehicle.projectCode || !vehicle.chassisNo) {
    return;
  }

  state.userState.vehicles.unshift(vehicle);
  state.userState.selectedVehicleId = vehicle.id;
  event.currentTarget.reset();
  event.currentTarget.elements.vehicleType.value = 'Otobüs';
  await saveAndRender();
}

async function onLogSubmit(event) {
  event.preventDefault();
  const vehicle = getSelectedVehicle();
  if (!vehicle) {
    return;
  }

  const formData = new FormData(event.currentTarget);
  vehicle.logs.unshift({
    id: crypto.randomUUID(),
    date: String(formData.get('date') || todayISO()),
    status: String(formData.get('status') || 'Normal'),
    odometer: normalizeOdometer(formData.get('odometer')),
    note: String(formData.get('note') || '').trim(),
  });

  event.currentTarget.reset();
  setTodayDefaults();
  await saveAndRender();
}

async function onTestSubmit(event) {
  event.preventDefault();
  const vehicle = getSelectedVehicle();
  if (!vehicle) {
    return;
  }

  const formData = new FormData(event.currentTarget);
  const testName = String(formData.get('testName') || '').trim();
  if (!testName) {
    return;
  }

  vehicle.tests.unshift({
    id: crypto.randomUUID(),
    name: testName,
    required: formData.get('required') === 'yes',
    done: formData.get('done') === 'yes',
  });

  event.currentTarget.reset();
  event.currentTarget.elements.required.value = 'yes';
  event.currentTarget.elements.done.value = 'no';
  await saveAndRender();
}

async function saveNotes() {
  const vehicle = getSelectedVehicle();
  if (!vehicle) {
    return;
  }

  vehicle.notes = els.vehicleNotesEditor.value.trim();
  await saveAndRender();
}

function onFilterChange() {
  state.filters = {
    query: els.searchInput.value.trim(),
    type: els.typeFilter.value,
    completion: els.completionFilter.value,
  };
  localStorage.setItem(STORAGE_KEYS.filters, JSON.stringify(state.filters));
  renderVehicleList();
  renderMetrics();
}

async function saveAndRender() {
  await persistState();
  renderAll();
}

async function persistState() {
  if (!state.userName) {
    return;
  }

  setStatus('Kaydediliyor...');
  const response = await fetch(`/api/users/${encodeURIComponent(state.userName)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: state.userState }),
  });

  if (!response.ok) {
    setStatus('Kayıt başarısız');
    throw new Error('Kayıt güncellenemedi.');
  }

  const payload = await response.json();
  state.userState = normalizeUserState(payload.state);
  setStatus('Kaydedildi');
}

function renderAll() {
  renderMetrics();
  renderVehicleList();
  renderDetails();
  renderReport(getSelectedVehicle());
}

function renderMetrics() {
  els.metricVehicleCount.textContent = String(state.userState.vehicles.length);
  const openTests = state.userState.vehicles.reduce((sum, vehicle) => {
    return sum + vehicle.tests.filter((test) => test.required && !test.done).length;
  }, 0);
  els.metricOpenTests.textContent = String(openTests);

  const averageCompletion = state.userState.vehicles.length
    ? Math.round(
        state.userState.vehicles.reduce((sum, vehicle) => sum + completionRate(vehicle), 0) /
          state.userState.vehicles.length,
      )
    : 0;
  els.metricAvgCompletion.textContent = `${averageCompletion}%`;
}

function renderVehicleList() {
  els.vehicleList.innerHTML = '';
  const visibleVehicles = getVisibleVehicles();
  const selectedVehicle = getSelectedVehicle();
  els.selectedVehicleLabel.textContent = selectedVehicle?.name ?? 'Seçili araç yok';

  if (!visibleVehicles.length) {
    const empty = document.createElement('p');
    empty.className = 'vehicle-meta';
    empty.textContent = 'Filtreye uyan araç bulunamadı.';
    els.vehicleList.appendChild(empty);
    return;
  }

  visibleVehicles.forEach((vehicle) => {
    const card = vehicleItemTemplate.content.firstElementChild.cloneNode(true);
    const completion = completionRate(vehicle);
    card.classList.toggle('active', vehicle.id === state.userState.selectedVehicleId);
    card.querySelector('.vehicle-name').textContent = vehicle.name;
    card.querySelector('.vehicle-meta').textContent = `${vehicle.projectCode} · ${vehicle.vehicleType}`;
    card.querySelector('.vehicle-badge').textContent = `${completion}%`;
    card.addEventListener('click', () => selectVehicle(vehicle.id));
    els.vehicleList.appendChild(card);
  });
}

function renderDetails() {
  const vehicle = getSelectedVehicle();
  if (!vehicle) {
    els.vehicleDetails.classList.add('hidden');
    els.vehicleDetailsEmpty.classList.remove('hidden');
    return;
  }

  els.vehicleDetails.classList.remove('hidden');
  els.vehicleDetailsEmpty.classList.add('hidden');
  els.vehicleTitle.textContent = vehicle.name;
  els.vehicleSubtitle.textContent = `${vehicle.vehicleType} · ${vehicle.logs.length} günlük kayıt · ${vehicle.tests.length} test maddesi`;
  els.vehicleTypeBadge.textContent = vehicle.vehicleType;
  els.vehicleProjectCode.textContent = vehicle.projectCode;
  els.vehicleChassis.textContent = vehicle.chassisNo;
  els.vehicleOwner.textContent = vehicle.owner || '-';
  els.completionChip.textContent = `${completionRate(vehicle)}%`;
  els.vehicleNotesEditor.value = vehicle.notes || '';

  renderTestList(vehicle);
  renderLogList(vehicle);
}

function renderTestList(vehicle) {
  els.testList.innerHTML = '';
  if (!vehicle.tests.length) {
    els.testList.innerHTML = '<p class="vehicle-meta">Henüz test tanımı eklenmedi.</p>';
    return;
  }

  vehicle.tests.forEach((test) => {
    const item = testItemTemplate.content.firstElementChild.cloneNode(true);
    item.querySelector('.list-title').textContent = test.name;
    item.querySelector('.list-subtitle').textContent = test.required ? 'Zorunlu test' : 'Opsiyonel test';
    item.querySelector('.test-pill').textContent = test.done ? 'Tamamlandı' : 'Açık';
    item.querySelector('.test-pill').style.background = test.done ? 'rgba(103, 214, 194, 0.16)' : 'rgba(255, 200, 107, 0.16)';
    item.querySelector('.test-pill').style.color = test.done ? 'var(--accent)' : 'var(--warning)';
    els.testList.appendChild(item);
  });
}

function renderLogList(vehicle) {
  els.logList.innerHTML = '';
  if (!vehicle.logs.length) {
    els.logList.innerHTML = '<p class="vehicle-meta">Henüz günlük kayıt yok.</p>';
    return;
  }

  vehicle.logs.slice(0, 5).forEach((log) => {
    const item = logItemTemplate.content.firstElementChild.cloneNode(true);
    const odometer = log.odometer ? `${log.odometer} km` : 'Km girilmedi';
    item.querySelector('.list-title').textContent = `${log.date} · ${log.status}`;
    item.querySelector('.list-subtitle').textContent = `${odometer}${log.note ? ` · ${log.note}` : ''}`;
    els.logList.appendChild(item);
  });
}

function renderReport(vehicle) {
  if (!vehicle) {
    state.reportText = '';
    els.reportStamp.textContent = 'Hazır değil';
    els.reportCard.className = 'report-card empty-report';
    els.reportCard.innerHTML = '<p>Seçili araç için test özeti, eksik maddeler ve notlar burada oluşur.</p>';
    return;
  }

  const completion = completionRate(vehicle);
  const missingTests = vehicle.tests.filter((test) => test.required && !test.done);
  const doneRequired = vehicle.tests.filter((test) => test.required && test.done).length;
  const requiredCount = vehicle.tests.filter((test) => test.required).length;
  const latestLog = vehicle.logs[0];
  const notes = vehicle.notes?.trim() || 'Not girilmedi.';

  state.reportText = [
    `Kullanıcı: ${state.userName}`,
    `Araç: ${vehicle.name}`,
    `Proje kodu: ${vehicle.projectCode}`,
    `Şasi: ${vehicle.chassisNo}`,
    `Tamamlama oranı: ${completion}%`,
    `Zorunlu testler: ${doneRequired}/${requiredCount}`,
    `Eksik testler: ${missingTests.length ? missingTests.map((test) => test.name).join(', ') : 'Yok'}`,
    `Son günlük durum: ${latestLog ? `${latestLog.date} · ${latestLog.status}` : 'Kayıt yok'}`,
    `Notlar: ${notes}`,
  ].join('\n');

  els.reportStamp.textContent = `Güncellendi: ${new Date().toLocaleString('tr-TR')}`;
  els.reportCard.className = 'report-card';
  els.reportCard.innerHTML = `
    <section class="report-block report-summary">
      <h4>Genel durum</h4>
      <strong>${completion}%</strong>
      <p>${vehicle.name} için zorunlu testlerin ${doneRequired}/${requiredCount} adedi tamamlandı.</p>
    </section>

    <section class="report-block">
      <h4>Eksik testler</h4>
      ${renderListMarkup(
        missingTests.length
          ? missingTests.map((test) => `<li class="missing">${escapeHtml(test.name)}</li>`)
          : ['<li class="ok">Eksik zorunlu test yok.</li>'],
      )}
    </section>

    <section class="report-block">
      <h4>Önemli notlar</h4>
      <p>${escapeHtml(notes)}</p>
    </section>

    <section class="report-block">
      <h4>Son kayıt</h4>
      <p>${latestLog ? escapeHtml(`${latestLog.date} · ${latestLog.status}${latestLog.note ? ` · ${latestLog.note}` : ''}`) : 'Günlük kayıt yok.'}</p>
    </section>
  `;
}

async function copyReportToClipboard() {
  if (!state.reportText) {
    return;
  }

  try {
    await navigator.clipboard.writeText(state.reportText);
    pulseButton(els.copyReportBtn, 'Kopyalandı');
  } catch {
    pulseButton(els.copyReportBtn, 'Kopyalanamadı');
  }
}

async function exportJsonBackup() {
  const payload = {
    userName: state.userName,
    state: state.userState,
  };
  downloadText(`${slugify(state.userName)}-backup.json`, JSON.stringify(payload, null, 2), 'application/json');
}

async function exportCsvSummary() {
  const rows = [
    [
      'name',
      'projectCode',
      'chassisNo',
      'vehicleType',
      'owner',
      'notes',
      'completionRate',
      'openRequiredTests',
      'latestStatus',
      'latestDate',
    ].join(';'),
    ...state.userState.vehicles.map((vehicle) => {
      const completion = completionRate(vehicle);
      const openRequiredTests = vehicle.tests.filter((test) => test.required && !test.done).length;
      const latestLog = vehicle.logs[0];
      return [
        vehicle.name,
        vehicle.projectCode,
        vehicle.chassisNo,
        vehicle.vehicleType,
        vehicle.owner,
        vehicle.notes,
        completion,
        openRequiredTests,
        latestLog?.status || '',
        latestLog?.date || '',
      ]
        .map(escapeCsv)
        .join(';');
    }),
  ];

  downloadText(`${slugify(state.userName)}-vehicles.csv`, rows.join('\n'), 'text/csv;charset=utf-8');
}

async function onImportFileSelected(event) {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  const text = await file.text();
  const normalizedText = text.trim();

  if (file.name.toLowerCase().endsWith('.json') || normalizedText.startsWith('{') || normalizedText.startsWith('[')) {
    const parsed = JSON.parse(normalizedText);
    const importedState = normalizeUserState(parsed.state || parsed);
    state.userState = importedState;
    await saveAndRender();
    event.target.value = '';
    return;
  }

  const importedVehicles = parseVehicleCsv(normalizedText);
  if (!importedVehicles.length) {
    event.target.value = '';
    return;
  }

  mergeImportedVehicles(importedVehicles);
  await saveAndRender();
  event.target.value = '';
}

function parseVehicleCsv(text) {
  const rows = parseDelimitedText(text, ';');
  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const headerIndex = new Map(headers.map((header, index) => [header, index]));

  return rows.slice(1)
    .filter((row) => row.some((cell) => String(cell || '').trim()))
    .map((row) => ({
      id: crypto.randomUUID(),
      name: getCsvValue(row, headerIndex, 'name'),
      projectCode: getCsvValue(row, headerIndex, 'projectcode'),
      chassisNo: getCsvValue(row, headerIndex, 'chassisno'),
      vehicleType: getCsvValue(row, headerIndex, 'vehicletype') || 'Diğer',
      owner: getCsvValue(row, headerIndex, 'owner'),
      notes: getCsvValue(row, headerIndex, 'notes'),
      tests: [],
      logs: [],
    }))
    .filter((vehicle) => vehicle.name && vehicle.projectCode && vehicle.chassisNo);
}

function mergeImportedVehicles(importedVehicles) {
  importedVehicles.forEach((vehicle) => {
    const existing = state.userState.vehicles.find((item) => sameVehicleIdentity(item, vehicle));
    if (existing) {
      existing.name = vehicle.name;
      existing.projectCode = vehicle.projectCode;
      existing.chassisNo = vehicle.chassisNo;
      existing.vehicleType = vehicle.vehicleType;
      existing.owner = vehicle.owner;
      existing.notes = vehicle.notes;
      return;
    }

    state.userState.vehicles.push(vehicle);
  });

  if (!state.userState.selectedVehicleId && state.userState.vehicles[0]) {
    state.userState.selectedVehicleId = state.userState.vehicles[0].id;
  }
}

function sameVehicleIdentity(left, right) {
  const leftKey = [left.chassisNo, left.projectCode, left.name].filter(Boolean).join('|').toLowerCase();
  const rightKey = [right.chassisNo, right.projectCode, right.name].filter(Boolean).join('|').toLowerCase();
  return leftKey === rightKey;
}

function getCsvValue(row, headerIndex, headerName) {
  const value = row[headerIndex.get(headerName) ?? -1];
  return String(value || '').trim();
}

function parseDelimitedText(text, delimiter) {
  const rows = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentCell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === delimiter) {
      currentRow.push(currentCell);
      currentCell = '';
      continue;
    }

    if (char === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      continue;
    }

    if (char !== '\r') {
      currentCell += char;
    }
  }

  currentRow.push(currentCell);
  if (currentRow.some((cell) => String(cell).trim() !== '')) {
    rows.push(currentRow);
  }

  return rows;
}

function escapeCsv(value) {
  const text = String(value ?? '');
  if (/[;"\n\r]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function downloadText(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function renderEmptyError(error) {
  els.activeUserLabel.textContent = `Hata: ${error.message}`;
  els.vehicleList.innerHTML = `<p class="vehicle-meta">${escapeHtml(error.message)}</p>`;
}

function loadStoredUserName() {
  return normalizeUserName(localStorage.getItem(STORAGE_KEYS.user)) || DEFAULT_USER;
}

function loadFilters() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.filters) || 'null');
    return {
      query: String(parsed?.query || ''),
      type: String(parsed?.type || 'All'),
      completion: String(parsed?.completion || 'All'),
    };
  } catch {
    return { query: '', type: 'All', completion: 'All' };
  }
}

function applyFiltersToInputs() {
  els.searchInput.value = state.filters.query;
  els.typeFilter.value = state.filters.type;
  els.completionFilter.value = state.filters.completion;
}

function getVisibleVehicles() {
  const query = state.filters.query.toLowerCase();
  return state.userState.vehicles.filter((vehicle) => {
    const matchesText = !query || [vehicle.name, vehicle.projectCode, vehicle.chassisNo, vehicle.owner, vehicle.notes, vehicle.vehicleType]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));

    const matchesType = state.filters.type === 'All' || vehicle.vehicleType === state.filters.type;

    const completion = completionRate(vehicle);
    const matchesCompletion =
      state.filters.completion === 'All' ||
      (state.filters.completion === 'Open' && completion < 100) ||
      (state.filters.completion === 'Complete' && completion === 100);

    return matchesText && matchesType && matchesCompletion;
  });
}

function selectVehicle(vehicleId) {
  state.userState.selectedVehicleId = vehicleId;
  persistState().then(renderAll).catch(() => renderAll());
}

function getSelectedVehicle() {
  return state.userState.vehicles.find((vehicle) => vehicle.id === state.userState.selectedVehicleId) || null;
}

function normalizeUserState(rawState) {
  const sourceState = rawState && typeof rawState === 'object' ? rawState : EMPTY_STATE;
  const vehicles = Array.isArray(sourceState.vehicles)
    ? sourceState.vehicles.map(normalizeVehicle).filter(Boolean)
    : [];

  return {
    selectedVehicleId: vehicles.some((vehicle) => vehicle.id === sourceState.selectedVehicleId)
      ? sourceState.selectedVehicleId
      : vehicles[0]?.id ?? null,
    vehicles,
  };
}

function normalizeVehicle(rawVehicle) {
  if (!rawVehicle || typeof rawVehicle !== 'object') {
    return null;
  }

  const name = String(rawVehicle.name || '').trim();
  const projectCode = String(rawVehicle.projectCode || '').trim();
  const chassisNo = String(rawVehicle.chassisNo || '').trim();
  if (!name || !projectCode || !chassisNo || !String(rawVehicle.id || '').trim()) {
    return null;
  }

  return {
    id: String(rawVehicle.id),
    name,
    projectCode,
    chassisNo,
    vehicleType: String(rawVehicle.vehicleType || 'Diğer').trim() || 'Diğer',
    owner: String(rawVehicle.owner || '').trim(),
    notes: String(rawVehicle.notes || '').trim(),
    tests: Array.isArray(rawVehicle.tests) ? rawVehicle.tests.map(normalizeTest).filter(Boolean) : [],
    logs: Array.isArray(rawVehicle.logs) ? rawVehicle.logs.map(normalizeLog).filter(Boolean) : [],
  };
}

function normalizeTest(rawTest) {
  if (!rawTest || typeof rawTest !== 'object') {
    return null;
  }

  const name = String(rawTest.name || '').trim();
  if (!name) {
    return null;
  }

  return {
    id: String(rawTest.id || crypto.randomUUID()),
    name,
    required: Boolean(rawTest.required),
    done: Boolean(rawTest.done),
  };
}

function normalizeLog(rawLog) {
  if (!rawLog || typeof rawLog !== 'object') {
    return null;
  }

  const date = String(rawLog.date || '').trim();
  if (!date) {
    return null;
  }

  return {
    id: String(rawLog.id || crypto.randomUUID()),
    date,
    status: String(rawLog.status || 'Normal').trim() || 'Normal',
    odometer: normalizeOdometer(rawLog.odometer),
    note: String(rawLog.note || '').trim(),
  };
}

function normalizeOdometer(value) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) && numericValue >= 0 ? numericValue : null;
}

function normalizeUserName(value) {
  return String(value || '').trim().toLowerCase();
}

function setTodayDefaults() {
  els.logForm.elements.date.value = todayISO();
  els.logForm.elements.status.value = els.logForm.elements.status.value || 'Normal';
  els.testForm.elements.required.value = els.testForm.elements.required.value || 'yes';
  els.testForm.elements.done.value = els.testForm.elements.done.value || 'no';
}

function renderListMarkup(items) {
  return `<ul class="report-list">${items.join('')}</ul>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function completionRate(vehicle) {
  const requiredTests = vehicle.tests.filter((test) => test.required);
  if (!requiredTests.length) {
    return vehicle.tests.length ? 100 : 0;
  }

  const completed = requiredTests.filter((test) => test.done).length;
  return Math.round((completed / requiredTests.length) * 100);
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function slugify(value) {
  return String(value || 'user')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '') || 'user';
}

function pulseButton(button, label) {
  const originalLabel = button.textContent;
  button.textContent = label;
  window.setTimeout(() => {
    button.textContent = originalLabel;
  }, 1400);
}

function setStatus(message) {
  els.activeUserLabel.textContent = `Aktif kullanıcı: ${state.userName || '-'} · ${message}`;
}

async function saveNotesDebounced() {
  window.clearTimeout(state.saveTimer);
  state.saveTimer = window.setTimeout(() => {
    persistState().catch(() => null);
  }, 300);
}
