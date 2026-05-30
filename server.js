const http = require('http');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const SAMPLE_VEHICLES = [
  {
    name: 'CityBus 12m',
    projectCode: 'BUS-2026-01',
    chassisNo: 'VIN-TR-12001',
    vehicleType: 'Otobüs',
    owner: 'Şasi / E&E',
    notes: 'Saha dayanım testi öncelikli. Kabin ergonomisi ve yazılım revizyonları izlenmeli.',
    tests: [
      { name: 'Fren performansı', required: true, done: true },
      { name: 'Termal dayanım', required: true, done: false },
      { name: 'Kapı çevrim testi', required: true, done: false },
      { name: 'Gürültü ölçümü', required: false, done: true },
    ],
    logs: [
      {
        date: todayISO(),
        status: 'Testte',
        odometer: 1820,
        note: 'Fren testinde tekrar koşusu planlandı. Titreşim verileri toplandı.',
      },
    ],
  },
  {
    name: 'CargoMax 18T',
    projectCode: 'TRK-2026-02',
    chassisNo: 'VIN-TR-88021',
    vehicleType: 'Kamyon',
    owner: 'Powertrain / Test',
    notes: 'Batarya yazılımı ve yük çevrimi için ek saha penceresi gerekli.',
    tests: [
      { name: 'Yük altında çekiş', required: true, done: true },
      { name: 'Sıcak iklim sürüşü', required: true, done: true },
      { name: 'Şarj döngüsü doğrulama', required: true, done: false },
    ],
    logs: [
      {
        date: todayISO(),
        status: 'Beklemede',
        odometer: 941,
        note: 'Şarj istasyonu uygunluk kontrolü bekleniyor.',
      },
    ],
  },
];

let store = { users: {} };

async function main() {
  store = await loadStore();
  const server = http.createServer(requestHandler);

  server.listen(PORT, () => {
    console.log(`Qualificator server running at http://localhost:${PORT}`);
  });
}

async function requestHandler(req, res) {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);
    if (requestUrl.pathname.startsWith('/api/')) {
      await handleApi(req, res, requestUrl);
      return;
    }

    await serveStatic(req, res, requestUrl.pathname);
  } catch (error) {
    respondJson(res, 500, { error: 'Internal server error', details: error.message });
  }
}

async function handleApi(req, res, requestUrl) {
  const userName = normalizeUserName(requestUrl.pathname.split('/')[3]);
  if (!userName) {
    respondJson(res, 400, { error: 'User name is required.' });
    return;
  }

  if (requestUrl.pathname === `/api/users/${encodeURIComponent(userName)}` || requestUrl.pathname === `/api/users/${userName}`) {
    if (req.method === 'GET') {
      const userState = await ensureUser(userName);
      respondJson(res, 200, { userName, state: userState });
      return;
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const normalized = normalizeUserState(body?.state, userName);
      store.users[userName] = normalized;
      await saveStore();
      respondJson(res, 200, { userName, state: normalized });
      return;
    }
  }

  respondJson(res, 404, { error: 'API route not found.' });
}

async function serveStatic(req, res, pathname) {
  const normalizedPath = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(normalizedPath).replace(/^([.]{2}[\/])+/, '');
  const absolutePath = path.join(ROOT_DIR, safePath);

  if (!absolutePath.startsWith(ROOT_DIR)) {
    respondText(res, 400, 'Bad request');
    return;
  }

  try {
    const stat = await fs.stat(absolutePath);
    if (!stat.isFile()) {
      respondText(res, 404, 'Not found');
      return;
    }

    const body = await fs.readFile(absolutePath);
    const contentType = MIME_TYPES[path.extname(absolutePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': body.length });
    res.end(body);
  } catch {
    respondText(res, 404, 'Not found');
  }
}

async function ensureUser(userName) {
  if (!store.users[userName]) {
    store.users[userName] = buildInitialState(userName);
    await saveStore();
  }

  return clone(store.users[userName]);
}

function buildInitialState(userName) {
  const vehicles = SAMPLE_VEHICLES.map((vehicle) => createVehicle(vehicle));
  return {
    userName,
    selectedVehicleId: vehicles[0]?.id ?? null,
    vehicles,
    updatedAt: new Date().toISOString(),
  };
}

function createVehicle(vehicle) {
  return {
    id: crypto.randomUUID(),
    name: vehicle.name,
    projectCode: vehicle.projectCode,
    chassisNo: vehicle.chassisNo,
    vehicleType: vehicle.vehicleType,
    owner: vehicle.owner,
    notes: vehicle.notes,
    tests: vehicle.tests.map((test) => ({ id: crypto.randomUUID(), ...test })),
    logs: vehicle.logs.map((log) => ({ id: crypto.randomUUID(), ...log })),
  };
}

function normalizeUserState(inputState, userName) {
  const sourceState = inputState && typeof inputState === 'object' ? inputState : {};
  const vehicles = Array.isArray(sourceState.vehicles)
    ? sourceState.vehicles.map(normalizeVehicle).filter(Boolean)
    : [];
  const selectedVehicleId = vehicles.some((vehicle) => vehicle.id === sourceState.selectedVehicleId)
    ? sourceState.selectedVehicleId
    : vehicles[0]?.id ?? null;

  return {
    userName,
    selectedVehicleId,
    vehicles,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeVehicle(inputVehicle) {
  if (!inputVehicle || typeof inputVehicle !== 'object') {
    return null;
  }

  const name = String(inputVehicle.name || '').trim();
  const projectCode = String(inputVehicle.projectCode || '').trim();
  const chassisNo = String(inputVehicle.chassisNo || '').trim();
  if (!name || !projectCode || !chassisNo) {
    return null;
  }

  return {
    id: String(inputVehicle.id || crypto.randomUUID()),
    name,
    projectCode,
    chassisNo,
    vehicleType: String(inputVehicle.vehicleType || 'Diğer').trim() || 'Diğer',
    owner: String(inputVehicle.owner || '').trim(),
    notes: String(inputVehicle.notes || '').trim(),
    tests: Array.isArray(inputVehicle.tests)
      ? inputVehicle.tests.map(normalizeTest).filter(Boolean)
      : [],
    logs: Array.isArray(inputVehicle.logs)
      ? inputVehicle.logs.map(normalizeLog).filter(Boolean)
      : [],
  };
}

function normalizeTest(inputTest) {
  if (!inputTest || typeof inputTest !== 'object') {
    return null;
  }

  const name = String(inputTest.name || '').trim();
  if (!name) {
    return null;
  }

  return {
    id: String(inputTest.id || crypto.randomUUID()),
    name,
    required: Boolean(inputTest.required),
    done: Boolean(inputTest.done),
  };
}

function normalizeLog(inputLog) {
  if (!inputLog || typeof inputLog !== 'object') {
    return null;
  }

  const date = String(inputLog.date || '').trim();
  if (!date) {
    return null;
  }

  const odometer = inputLog.odometer === null || inputLog.odometer === undefined || inputLog.odometer === ''
    ? null
    : Number(inputLog.odometer);

  return {
    id: String(inputLog.id || crypto.randomUUID()),
    date,
    status: String(inputLog.status || 'Normal').trim() || 'Normal',
    odometer: Number.isFinite(odometer) ? odometer : null,
    note: String(inputLog.note || '').trim(),
  };
}

function normalizeUserName(value) {
  return String(value || '').trim().toLowerCase();
}

async function loadStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && parsed.users ? parsed : { users: {} };
  } catch {
    return { users: {} };
  }
}

async function saveStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${STORE_FILE}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(store, null, 2), 'utf8');
  await fs.rename(tempFile, STORE_FILE);
}

async function readJsonBody(req) {
  const chunks = [];
  let totalLength = 0;

  for await (const chunk of req) {
    totalLength += chunk.length;
    if (totalLength > 2_000_000) {
      throw new Error('Request body too large.');
    }
    chunks.push(chunk);
  }

  if (!chunks.length) {
    return null;
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  return JSON.parse(rawBody);
}

function respondJson(res, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload, null, 2));
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
  });
  res.end(body);
}

function respondText(res, statusCode, text) {
  const body = Buffer.from(text);
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
  });
  res.end(body);
}

function clone(value) {
  return structuredClone(value);
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
