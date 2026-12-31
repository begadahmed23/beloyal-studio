/* Offline integration tests: temporary certificates only; no Neon, Redis, or APNs requests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const root = path.resolve(__dirname, '..');

function loader(mocks = {}) {
  const cache = new Map();
  function load(filename) {
    filename = path.resolve(root, filename);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
    }}).outputText;
    const customRequire = (id) => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (id.startsWith('@/')) return load(id.slice(2) + '.ts');
      if (id.startsWith('.')) return load(path.resolve(path.dirname(filename), id) + '.ts');
      return require(id);
    };
    vm.runInThisContext(`(function(require,module,exports){${source}\n})`, { filename })(customRequire, module, module.exports);
    return module.exports;
  }
  return load;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'beloyal-wallet-'));
execFileSync('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-keyout',`${tmp}/key.pem`,'-out',`${tmp}/cert.pem`,'-days','1','-subj','/CN=Offline Wallet Test'], { stdio: 'ignore' });
Object.assign(process.env, {
  APPLE_WALLET_ENABLED: 'true', APPLE_WALLET_TEAM_ID: 'TESTTEAM12',
  APPLE_WALLET_PASS_TYPE_ID: 'pass.com.example.test', APPLE_WALLET_SITE_URL: 'https://example.com',
  APPLE_WALLET_CERT_PATH: `${tmp}/cert.pem`, APPLE_WALLET_KEY_PATH: `${tmp}/key.pem`,
  APPLE_WALLET_WWDR_PATH: `${tmp}/cert.pem`, APPLE_WALLET_AUTH_SECRET: 'offline-test-secret-'.repeat(3),
  APPLE_WALLET_WEB_SERVICE_URL: 'https://example.com/api/wallet/service',
});
const load = loader();
const config = load('lib/wallet/config.ts');
const member = { id: 'member123', publicToken: 'a'.repeat(48), name: 'Begad أحمد', memberNumber: 'BL-001',
  stamps: 3, rewardEarnedAt: null, updatedAt: new Date('2026-11-11T10:00:00Z'),
  cafe: { name: 'Loretto', slug: 'loretto', businessType: 'CAFE', theme: 'DARK_LUXURY',
    rewardTarget: 7, rewardName: 'Free drink', primaryColor: '#000000', backgroundColor: '#000000', updatedAt: new Date('2026-11-10') } };

// Read the ZIP central directory using Node built-ins (stored/deflated entries).
const strFromU8 = (value) => Buffer.from(value).toString();
function unzipSync(input) {
  const bytes = Buffer.from(input), result = {};
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  assert.ok(end >= 0);
  const count = bytes.readUInt16LE(end + 10);
  let entry = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(bytes.readUInt32LE(entry), 0x02014b50);
    const method = bytes.readUInt16LE(entry+10), length = bytes.readUInt32LE(entry+20);
    const nameLength = bytes.readUInt16LE(entry+28), extra = bytes.readUInt16LE(entry+30), comment = bytes.readUInt16LE(entry+32);
    const name = bytes.subarray(entry+46,entry+46+nameLength).toString();
    const local = bytes.readUInt32LE(entry+42);
    const start = local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);
    const data = bytes.subarray(start,start+length);
    result[name] = method === 8 ? require('node:zlib').inflateRawSync(data) : data;
    entry += 46+nameLength+extra+comment;
  }
  return result;
}
test('Gourmeal signs its shaker artwork, native progress and existing scanner QR', async () => {
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const { renderGourmealIcon, renderGourmealStrip } = load('lib/wallet/gourmeal-artwork.ts');
  const sharp = require('sharp');
  const gourmand = {
    ...member,
    cafe: { ...member.cafe, name: 'Gourmeal', slug: 'goumeal', rewardTarget: 8, rewardName: 'Free Drink' },
  };
  const strips = [];
  const icon = await renderGourmealIcon(114);
  const googleStampPanel = await sharp(await renderGourmealStrip(3, 7, 'google')).ensureAlpha().raw().toBuffer();
  const panelPixel = (x, y) => [...googleStampPanel.subarray((y * 1032 + x) * 4, (y * 1032 + x) * 4 + 4)];
  assert.deepEqual(panelPixel(62, 46), [41, 75, 56, 255]);
  assert.deepEqual(panelPixel(516, 46), [221, 209, 193, 255]);
  for (const [stamps, rewardEarnedAt, label, progress] of [
    [0, null, 'STAMPS', '0/7'],
    [3, null, 'STAMPS', '3/7'],
    [6, new Date(), 'REWARD READY', '7/7'],
  ]) {
    const zip = unzipSync(await createAppleWalletPass({ ...gourmand, stamps, rewardEarnedAt }));
    const pass = JSON.parse(strFromU8(zip['pass.json']));
    assert.deepEqual(zip['icon@3x.png'], icon);
    assert.equal(pass.organizationName, 'Gourmeal');
    assert.equal(pass.logoText, undefined);
    assert.equal(pass.backgroundColor, 'rgb(41, 75, 56)');
    assert.equal(pass.foregroundColor, 'rgb(233, 232, 228)');
    assert.equal(pass.storeCard.headerFields[0].label, label);
    assert.equal(pass.storeCard.headerFields[0].value, progress);
    assert.equal(pass.storeCard.auxiliaryFields[0].value, 'Free Drink');
    assert.equal(pass.barcodes[0].message, `BL:${member.publicToken}`);
    assert.equal(pass.webServiceURL, process.env.APPLE_WALLET_WEB_SERVICE_URL);
    assert.equal(pass.authenticationToken, config.walletAuthToken(member.id));
    for (const [suffix, scale] of [['', 1], ['@2x', 2], ['@3x', 3]]) {
      for (const [asset, width, height] of [['strip', 375, 123], ['logo', 118, 42], ['icon', 38, 38]]) {
        const meta = await sharp(zip[`${asset}${suffix}.png`]).metadata();
        assert.equal(meta.width, width * scale);
        assert.equal(meta.height, height * scale);
      }
    }
    const manifest = JSON.parse(strFromU8(zip['manifest.json']));
    for (const [name, hash] of Object.entries(manifest)) {
      assert.equal(require('node:crypto').createHash('sha1').update(zip[name]).digest('hex'), hash);
    }
    fs.writeFileSync(`${tmp}/gourmeal-signature`, zip.signature);
    fs.writeFileSync(`${tmp}/gourmeal-manifest`, zip['manifest.json']);
    execFileSync('openssl', ['smime', '-verify', '-inform', 'DER', '-in', `${tmp}/gourmeal-signature`,
      '-content', `${tmp}/gourmeal-manifest`, '-noverify'], { stdio: 'ignore' });
    strips.push(zip['strip@3x.png']);
    if (process.env.WALLET_PREVIEW_DIR) {
      fs.writeFileSync(path.join(process.env.WALLET_PREVIEW_DIR, `gourmeal-strip-${stamps}.png`), zip['strip@3x.png']);
    }
  }
  assert.equal(new Set(strips.map(strip => strip.toString('base64'))).size, 3);
});

test('Kato and Loretto sign branded Apple artwork and expose matching Google stamp progress', async () => {
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const { GET } = load('app/api/wallet/artwork/[businessType]/route.ts');
  const { demoCafeCards } = load('lib/business/demo-cafe-cards.ts');
  const { renderDemoCafeIcon, renderDemoCafeStrip } = load('lib/wallet/demo-cafe-artwork.ts');
  const sharp = require('sharp');
  for (const [name, slug, background] of [
    ['KATŌ', 'kato', 'rgb(13, 37, 66)'],
    ['Loretto', 'loretto', 'rgb(233, 228, 216)'],
  ]) {
    const branded = { ...member, cafe: { ...member.cafe, name, slug } };
    const zip = unzipSync(await createAppleWalletPass(branded));
    const pass = JSON.parse(strFromU8(zip['pass.json']));
    assert.equal(pass.logoText, name);
    assert.equal(pass.backgroundColor, background);
    assert.equal(pass.storeCard.headerFields[0].value, '3/6');
    assert.equal(pass.barcodes[0].message, `BL:${member.publicToken}`);
    assert.deepEqual(zip['icon@3x.png'], await renderDemoCafeIcon(demoCafeCards[slug], 87));
    assert.deepEqual(zip['strip@3x.png'], await renderDemoCafeStrip(demoCafeCards[slug], 3, 6));
    const readyZip = unzipSync(await createAppleWalletPass({ ...branded, rewardEarnedAt: new Date() }));
    const readyPass = JSON.parse(strFromU8(readyZip['pass.json']));
    assert.equal(readyPass.storeCard.headerFields[0].value, '6/6');
    assert.deepEqual(readyZip['strip@3x.png'], await renderDemoCafeStrip(demoCafeCards[slug], 6, 6));
    const response = await GET(new Request(`https://example.com/api/wallet/artwork/${slug}?asset=google-strip&stamps=3&target=6`), {
      params: Promise.resolve({ businessType: slug }),
    });
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    const png = Buffer.from(await response.arrayBuffer());
    const { width, height } = await sharp(png).metadata();
    assert.deepEqual([width, height], [1032, 336]);
    assert.deepEqual(png, await renderDemoCafeStrip(demoCafeCards[slug], 3, 6, 'google'));
  }
});

test('signed artwork, stamp progress, auth and existing scanner payload', async () => {
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const bytes = await createAppleWalletPass(member);
  const zip = unzipSync(bytes); const pass = JSON.parse(strFromU8(zip['pass.json']));
  assert.equal(pass.serialNumber, member.id);
  assert.equal(pass.storeCard.backFields.find(f => f.key === 'member-message').changeMessage, '%@');
  assert.equal(pass.barcodes[0].message, `BL:${member.publicToken}`);
  assert.equal(pass.backgroundColor, 'rgb(233, 228, 216)');
  assert.equal(pass.storeCard.headerFields[0].value, '3/6');
  assert.equal(pass.storeCard.secondaryFields[0].value, member.name);
  assert.equal(pass.webServiceURL, process.env.APPLE_WALLET_WEB_SERVICE_URL);
  assert.equal(pass.authenticationToken, config.walletAuthToken(member.id));
  assert.ok(zip['strip@3x.png'].length > 500);
  if (process.env.WALLET_PREVIEW_DIR) fs.writeFileSync(path.join(process.env.WALLET_PREVIEW_DIR, 'loretto-strip.png'), zip['strip@3x.png']);
  const manifest = JSON.parse(strFromU8(zip['manifest.json']));
  for (const [name, hash] of Object.entries(manifest)) assert.equal(require('crypto').createHash('sha1').update(zip[name]).digest('hex'), hash);
  fs.writeFileSync(`${tmp}/signature`,zip.signature); fs.writeFileSync(`${tmp}/manifest`,zip['manifest.json']);
  execFileSync('openssl',['smime','-verify','-inform','DER','-in',`${tmp}/signature`,'-content',`${tmp}/manifest`,'-noverify','-out',process.platform === 'win32' ? 'NUL' : '/dev/null'], { stdio:'ignore' });
  const reward = JSON.parse(strFromU8(unzipSync(await createAppleWalletPass({ ...member, stamps: 7, rewardEarnedAt: new Date() }))['pass.json']));
  assert.equal(reward.storeCard.headerFields[0].value, '6/6');
  assert.equal(reward.storeCard.headerFields[0].label, 'REWARD READY');
  const barber = JSON.parse(strFromU8(unzipSync(await createAppleWalletPass({ ...member, cafe: { ...member.cafe, businessType: 'BARBERSHOP' } }))['pass.json']));
  assert.equal(barber.storeCard.headerFields[0].value, '3/6');
  const walidZip = unzipSync(await createAppleWalletPass({ ...member, stamps: 2, cafe: { ...member.cafe,
    name: 'Waleed saad', slug: 'walid-saad', businessType: 'BARBERSHOP', rewardTarget: 3,
    rewardName: 'Free Haircut', primaryColor: '#9B6546', backgroundColor: '#0E1513' } }));
  const walid = JSON.parse(strFromU8(walidZip['pass.json']));
  assert.equal(walid.storeCard.headerFields[0].label, 'REWARD READY');
  assert.equal(walid.storeCard.headerFields[0].value, '2/2');
  assert.equal(walid.backgroundColor, 'rgb(14, 21, 19)');
  assert.equal(walid.foregroundColor, 'rgb(242, 238, 231)');
  assert.equal(walid.storeCard.auxiliaryFields[0].value, 'Free Haircut');
  assert.equal(walid.barcodes[0].message, `BL:${member.publicToken}`);
  assert.equal(walid.locations[0].latitude, 31.2299403);
  assert.equal(walid.locations[0].longitude, 29.9547298);
  assert.equal(walid.maxDistance, 150);
  assert.match(walid.locations[0].relevantText, /Near Waleed Saad/);
  assert.equal(walid.storeCard.backFields.find(f => f.key === 'walid-reward-status').changeMessage, '%@');
  assert.equal(pass.locations, undefined);
  const readyWalid = JSON.parse(strFromU8(unzipSync(await createAppleWalletPass({ ...member,
    stamps: 3, rewardEarnedAt: new Date(), cafe: { ...member.cafe, name: 'Waleed saad',
    slug: 'walid-saad', businessType: 'BARBERSHOP', rewardTarget: 7, rewardName: 'Free Haircut' } }))['pass.json']));
  assert.match(readyWalid.storeCard.backFields.find(f => f.key === 'walid-reward-status').value, /reward is ready/);

  if (process.env.WALLET_PREVIEW_DIR) {
    fs.writeFileSync(path.join(process.env.WALLET_PREVIEW_DIR, 'walid-strip.png'), walidZip['strip@3x.png']);
    fs.writeFileSync(path.join(process.env.WALLET_PREVIEW_DIR, 'walid-logo.png'), walidZip['logo@3x.png']);
  }

});

test('authentication is bound to serial, rejects malformed tokens, HTTPS required', () => {
  assert.equal(config.validWalletAuth(member.id, `ApplePass ${config.walletAuthToken(member.id)}`), true);
  assert.equal(config.validWalletAuth('another', `ApplePass ${config.walletAuthToken(member.id)}`), false);
  assert.equal(config.validWalletAuth(member.id, 'ApplePass no'), false);
  assert.equal(config.validWalletAuth(member.id, config.walletAuthToken(member.id)), false);
  const saved = process.env.APPLE_WALLET_WEB_SERVICE_URL;
  process.env.APPLE_WALLET_WEB_SERVICE_URL = 'http://localhost:3000';
  assert.equal(config.walletUpdatesEnabled(), false);
  process.env.APPLE_WALLET_WEB_SERVICE_URL = saved;
});

test('Wallet registration, idempotency, update discovery, authorization, and download', async () => {
  const registrations = new Set(); let push; let reads = 0; let walletMessage = null;
  const route = loader({
    '@/lib/wallet/messages': { getWalletMessage: async () => walletMessage },
    '@/lib/prisma': { prisma: {
      customer: { findFirst: async () => { reads++; return member; }, findMany: async () => [member] },
    } },
    '@/lib/public-api-security': { publicApiRateLimiters: { card: 'card' }, applyPublicRateLimit: async () => null },
    '@/lib/wallet/updates': {
      deviceKey: (id) => id, walletRedis: () => ({ smembers: async () => [...registrations] }),
      registerWalletDevice: async (_device, serial, token) => { push = token; const n = registrations.has(serial) ? 0 : 1; registrations.add(serial); return n; },
      unregisterWalletDevice: async (_device, serial) => { registrations.delete(serial); },
    },
  })('app/api/wallet/service/v1/[...path]/route.ts');
  const auth = { authorization: `ApplePass ${config.walletAuthToken(member.id)}` };
  const type = process.env.APPLE_WALLET_PASS_TYPE_ID;
  const registration = ['devices','device123','registrations',type,member.id];
  const request = (method, parts, headers = {}, body, query = '') => route[method](new NextRequest(`https://example.com/api/wallet/service/v1/${parts.join('/')}${query}`, {
    method, headers, ...(body ? { body: JSON.stringify(body) } : {}),
  }), { params: Promise.resolve({ path: parts }) });
  assert.equal((await request('POST', registration, {}, { pushToken: 'f'.repeat(64) })).status,401);
  assert.equal(reads,0);
  assert.equal((await request('POST', registration, auth, { pushToken: 'f'.repeat(64) })).status,201);
  assert.equal((await request('POST', registration, auth, { pushToken: 'e'.repeat(64) })).status,200);
  assert.equal(push,'e'.repeat(64));
  const listing = registration.slice(0,4);
  const discovery = await request('GET',listing);
  assert.equal(discovery.status,200);
  const data = await discovery.json(); assert.deepEqual(data.serialNumbers,[member.id]);
  assert.equal((await request('GET',listing,{},null,`?passesUpdatedSince=${data.lastUpdated}`)).status,204);
  walletMessage = { text: 'Your Loretto card is connected', updatedAt: Number(data.lastUpdated) + 1000 };
  assert.equal((await request('GET',listing,{},null,`?passesUpdatedSince=${data.lastUpdated}`)).status,200);
  member.updatedAt = new Date(member.updatedAt.getTime() + 1);
  assert.equal((await request('GET',listing,{},null,`?passesUpdatedSince=${data.lastUpdated}`)).status,200);
  const download = await request('GET',['passes',type,member.id],auth);
  const updatedPass = JSON.parse(unzipSync(Buffer.from(await download.clone().arrayBuffer()))['pass.json']);
  assert.equal(updatedPass.storeCard.backFields.find(f => f.key === 'provider').value, 'BeLoyal');
  assert.equal(updatedPass.storeCard.backFields.find(f => f.key === 'member-message').value, walletMessage.text);
  assert.equal(updatedPass.storeCard.headerFields[0].value, '3/6');
  const readMessageField = async () => {
    const response = await request('GET', ['passes', type, member.id], auth);
    const signed = JSON.parse(unzipSync(Buffer.from(await response.arrayBuffer()))['pass.json']);
    assert.equal(signed.serialNumber, member.id);
    assert.equal(signed.passTypeIdentifier, type);
    return signed.storeCard.backFields.find(f => f.key === 'member-message');
  };
  walletMessage = { text: 'Happy birthday! 50% from Loretto 🎂', updatedAt: walletMessage.updatedAt + 1000, campaignId: 'first' };
  const firstField = await readMessageField();
  assert.deepEqual(await readMessageField(), firstField);
  const firstCursor = (await (await request('GET', listing)).json()).lastUpdated;
  walletMessage = { ...walletMessage, updatedAt: walletMessage.updatedAt + 1, campaignId: 'second' };
  assert.equal((await request('GET', listing, {}, null, `?passesUpdatedSince=${firstCursor}`)).status, 200);
  const secondField = await readMessageField();
  assert.notEqual(secondField.value, firstField.value);
  for (const field of [firstField, secondField]) {
    assert.equal(field.changeMessage, '%@');
    assert.equal(field.value.replace(/[\u200B\u2060]+$/, ''), walletMessage.text);
  }
  assert.equal(download.status,200); assert.equal(download.headers.get('content-type'),'application/vnd.apple.pkpass');
  assert.equal((await request('POST',registration,auth,{pushToken:'invalid'})).status,400);
  assert.equal((await request('POST',registration,auth,{pushToken:'f'.repeat(4000)})).status,413);
  assert.equal((await request('GET',['passes','wrong',member.id],auth)).status,404);
  assert.equal((await request('DELETE',registration,auth)).status,200);
  assert.equal((await request('GET',listing)).status,204);
});

process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

test('a dedicated business signs and updates its own Apple passes while existing passes still work', async (t) => {
  const passType = 'pass.app.getbeloyal.gourmeal';
  const env = {
    APPLE_WALLET_BUSINESS_PASS_TYPES: JSON.stringify({ goumeal: passType }),
    APPLE_WALLET_BUSINESS_GOUMEAL_CERT_PATH: `${tmp}/gourmeal-cert.pem`,
    APPLE_WALLET_BUSINESS_GOUMEAL_KEY_PATH: `${tmp}/gourmeal-key.pem`,
  };
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout',
    env.APPLE_WALLET_BUSINESS_GOUMEAL_KEY_PATH, '-out', env.APPLE_WALLET_BUSINESS_GOUMEAL_CERT_PATH,
    '-days', '1', '-subj', '/CN=Gourmeal Offline Test'], { stdio: 'ignore' });
  Object.assign(process.env, env);
  t.after(() => Object.keys(env).forEach(key => delete process.env[key]));

  const gourmand = { ...member, id: 'gourmeal-member', cafe: { ...member.cafe, name: 'Gourmeal', slug: 'goumeal' } };
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const shared = process.env.APPLE_WALLET_PASS_TYPE_ID;
  assert.notDeepEqual(await config.walletCredential('CERT', passType), await config.walletCredential('CERT', shared));
  const newPass = JSON.parse(unzipSync(await createAppleWalletPass(gourmand))['pass.json']);
  assert.equal(newPass.passTypeIdentifier, passType);
  assert.equal(newPass.serialNumber, gourmand.id);
  assert.equal(newPass.authenticationToken, config.walletAuthToken(gourmand.id, passType));
  assert.notEqual(newPass.authenticationToken, config.walletAuthToken(gourmand.id));

  const registrations = [];
  const route = loader({
    '@/lib/wallet/messages': { getWalletMessage: async () => null },
    '@/lib/prisma': { prisma: { customer: {
      findFirst: async ({ where }) => where.id === gourmand.id ? gourmand : member,
      findMany: async () => [gourmand, member],
    } } },
    '@/lib/public-api-security': { publicApiRateLimiters: { card: 'card' }, applyPublicRateLimit: async () => null },
    '@/lib/wallet/updates': {
      deviceKey: (device, type) => `${type}:${device}`,
      walletRedis: () => ({ smembers: async key => key === `${passType}:device` ? [gourmand.id, member.id] : [member.id] }),
      registerWalletDevice: async (...args) => { registrations.push(args); return 1; },
    },
  })('app/api/wallet/service/v1/[...path]/route.ts');
  const request = (method, path, token, body) => route[method](new NextRequest(`https://example.com/api/wallet/service/v1/${path.join('/')}`, {
    method, headers: token ? { authorization: `ApplePass ${token}` } : {}, ...(body ? { body: JSON.stringify(body) } : {}),
  }), { params: Promise.resolve({ path }) });
  const payload = { pushToken: 'a'.repeat(64) };
  const registration = ['devices', 'device', 'registrations', passType, gourmand.id];
  assert.equal((await request('POST', registration, config.walletAuthToken(gourmand.id), payload)).status, 401);
  assert.equal((await request('POST', registration, newPass.authenticationToken, payload)).status, 201);
  assert.deepEqual(registrations[0], ['device', gourmand.id, payload.pushToken, passType]);
  assert.equal((await request('GET', ['passes', passType, member.id], config.walletAuthToken(member.id, passType))).status, 404);
  const listing = await request('GET', registration.slice(0, 4));
  assert.deepEqual((await listing.json()).serialNumbers, [gourmand.id]);
  for (const type of [passType, shared]) {
    const download = await request('GET', ['passes', type, gourmand.id], config.walletAuthToken(gourmand.id, type));
    assert.equal(download.status, 200);
    const updated = JSON.parse(unzipSync(Buffer.from(await download.arrayBuffer()))['pass.json']);
    assert.equal(updated.passTypeIdentifier, type);
  }

  const { EventEmitter } = require('node:events');
  const topics = [];
  const dedicatedCert = await config.walletCredential('CERT', passType);
  const update = loader({
    '@/lib/prisma': { prisma: {} },
    '@upstash/redis': { Redis: class {
      async hgetall(key) { return key === update.passKey(gourmand.id, passType) ? { device: payload.pushToken } : null; }
    } },
    'node:http2': { connect: (_url, credentials) => {
      assert.deepEqual(credentials.cert, dedicatedCert);
      const session = new EventEmitter();
      session.destroy = () => {};
      session.request = headers => {
        topics.push(headers['apns-topic']);
        const req = new EventEmitter();
        req.end = () => queueMicrotask(() => { req.emit('response', { ':status': 200 }); req.emit('end'); });
        return req;
      };
      queueMicrotask(() => session.emit('connect'));
      return session;
    } },
  })('lib/wallet/updates.ts');
  assert.notEqual(update.passKey(gourmand.id), update.passKey(gourmand.id, passType));
  assert.deepEqual(await update.notifyWalletMember(gourmand.id, false, gourmand.cafe.slug), { registered: 1, accepted: 1, failed: 0 });
  assert.deepEqual(topics, [passType]);
});

test('push runs after response, removes expired device tokens, and contains delivery failures', async () => {
  const { EventEmitter } = require('node:events');
  const pending = [], removals = [], requests = [];
  let registrations, missedUpdate = false;
  const update = loader({
    'next/server': { after: (callback) => pending.push(callback) },
    '@upstash/redis': { Redis: class {
      async hgetall() { return registrations; }
      async eval(script, keys, args) {
        if (script.includes("HGETALL")) {
          const entries = Object.entries(registrations ?? {});
          if (!entries.length) missedUpdate = true;
          return entries.flat();
        }
        if (script.includes("SADD")) {
          const pending = Number(missedUpdate);
          missedUpdate = false;
          registrations ??= {};
          const added = Number(!registrations[args[1]]);
          registrations[args[1]] = args[2];
          return [added, pending];
        }
        removals.push({ script, keys, args });
        return 1;
      }
    } },
    'node:http2': { connect: (_url, credentials) => {
      assert.ok(credentials.cert.length); assert.ok(credentials.key.length);
      const session = new EventEmitter(); session.destroy = () => {};
      session.request = (headers) => {
        requests.push(headers); const request = new EventEmitter();
        request.end = (payload) => {
          assert.equal(payload, '{}');
          queueMicrotask(() => {
            if (headers[':path'].endsWith('c'.repeat(64))) request.emit('error', new Error('offline simulated failure'));
            else { request.emit('response', { ':status': headers[':path'].endsWith('b'.repeat(64)) ? 410 : 200 }); request.emit('end'); }
          });
        };
        return request;
      };
      queueMicrotask(() => session.emit('connect')); return session;
    } },
  })('lib/wallet/updates.ts');
  registrations = { active: 'a'.repeat(64), expired: 'b'.repeat(64) };
  update.scheduleWalletUpdate(member.id);
  assert.equal(requests.length,0); assert.equal(pending.length,1);
  await pending[0]();
  assert.equal(requests.length,2); assert.equal(removals.length,1);
  assert.deepEqual(removals[0].args,[member.id,'expired']);
  assert.equal(requests[0]['apns-topic'],process.env.APPLE_WALLET_PASS_TYPE_ID);
  const original = process.env.APPLE_WALLET_WEB_SERVICE_URL;
  const firstKey = update.passKey(member.id);
  process.env.APPLE_WALLET_WEB_SERVICE_URL = 'https://another.example.com/api/wallet/service';
  assert.notEqual(firstKey,update.passKey(member.id));
  process.env.APPLE_WALLET_WEB_SERVICE_URL = original;
  registrations = { broken: 'c'.repeat(64) };
  await assert.doesNotReject(() => update.notifyWalletMember(member.id));

  // First stamp committed before the initial device registration.
  registrations = {};
  update.scheduleWalletUpdate(member.id);
  await pending[1]();
  assert.equal(missedUpdate, true);
  assert.equal(await update.registerWalletDevice('first', member.id, 'd'.repeat(64)), 1);
  assert.equal(await update.registerWalletDevice('first', member.id, 'd'.repeat(64)), 0);
  assert.equal(pending.length, 3);
  await pending[2]();
  assert.ok(requests.at(-1)[':path'].endsWith('d'.repeat(64)));
});

 test('Wallet test requires super-admin access before reading members or sending', async () => {
  const route = loader({ '@/lib/require-super-admin': { requireSuperAdmin: async () => null },
    '@/lib/prisma': { prisma: { customer: { findFirst: () => { throw new Error('Unauthorized database access'); } } } },
  })('app/api/studio/wallet-test/route.ts');
  assert.equal((await route.POST(new NextRequest('https://example.com/api/studio/wallet-test', { method: 'POST' }))).status, 403);
 });

 test('custom Wallet notification adds only a suffix and keeps the signed reward and progress correct', async () => {
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const readyMember = { ...member, stamps: 6, rewardEarnedAt: new Date(), cafe: {...member.cafe, rewardName: 'Free Cookie'} };
  const bytes = await createAppleWalletPass(readyMember, { text: 'Existing campaign message', updatedAt: 1 }, {stampSuffix:'Thank you',rewardSuffix:'Enjoy it!'});
  const pass = JSON.parse(unzipSync(bytes)['pass.json']);
  assert.equal(pass.storeCard.headerFields[0].value,'6/6');
  assert.equal(pass.storeCard.backFields.find(f=>f.key==="balance").changeMessage,'Your loyalty progress is now %@. Your reward is ready: Free Cookie. Enjoy it!');
  assert.equal(pass.storeCard.auxiliaryFields.find(f=>f.key==='reward').value,'Free Cookie');
  assert.equal(pass.storeCard.backFields.find(f=>f.key==='member-message').value,'Existing campaign message');
  assert.equal(pass.barcodes[0].message,`BL:${member.publicToken}`);
  const reset = JSON.parse(unzipSync(await createAppleWalletPass({...readyMember, stamps:0, rewardEarnedAt:null}, undefined, {stampSuffix:'One step closer!',rewardSuffix:'Enjoy!'}))['pass.json']);
  assert.equal(reset.storeCard.headerFields[0].value,'0/6');
  assert.equal(reset.storeCard.backFields.find(f=>f.key==="balance").changeMessage,'Your loyalty progress is now %@. A fresh start towards your next reward ✨');
 });

 test('nearby pass uses the saved business location and message only when enabled', async () => {
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const settings = {stampSuffix:'',rewardSuffix:'',nearbyEnabled:true,nearbyMessage:'Store nearby on Main Street',nearbyLatitude:31.2,nearbyLongitude:29.9,nearbyMaxDistance:150};
  const pass = JSON.parse(unzipSync(await createAppleWalletPass(member,undefined,settings))['pass.json']);
  assert.equal(pass.locations[0].latitude,31.2);
  assert.equal(pass.locations[0].longitude,29.9);
  assert.equal(pass.locations[0].relevantText,'Store nearby on Main Street');
  assert.equal(pass.maxDistance,150);
  const disabled = JSON.parse(unzipSync(await createAppleWalletPass(member,undefined,{...settings,nearbyEnabled:false}))['pass.json']);
  assert.equal(disabled.locations,undefined);
  const unconfigured = JSON.parse(unzipSync(await createAppleWalletPass(member,undefined,{...settings,nearbyLatitude:null}))['pass.json']);
  assert.equal(unconfigured.locations,undefined);
 });

test('the four business types have distinct pass strips and public Google artwork', async () => {
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const { GET } = load('app/api/wallet/artwork/[businessType]/route.ts');
  const apple = new Set();
  const google = new Set();
  for (const businessType of ['CAFE', 'BARBERSHOP', 'VAPE', 'OTHER']) {
    const zip = unzipSync(await createAppleWalletPass({ ...member, cafe: {
      ...member.cafe, slug: 'sample', name: 'Sample', businessType,
      primaryColor: '#426453', secondaryColor: '#819788', backgroundColor: '#eef1e9',
    }}));
    apple.add(require('crypto').createHash('sha256').update(zip['strip@3x.png']).digest('hex'));
    const response = await GET(new Request('https://example.com/api/wallet/artwork/' + businessType), {
      params: Promise.resolve({ businessType }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 400);
    google.add(require('crypto').createHash('sha256').update(png).digest('hex'));
  }
  assert.equal(apple.size, 4);
  assert.equal(google.size, 4);
  const invalid = await GET(new Request('https://example.com'), { params: Promise.resolve({ businessType: 'constructor' }) });
  assert.equal(invalid.status, 404);
});


test('MB Vape pass uses the brand logo and device stamps without changing the scanner barcode', async () => {
  const { createAppleWalletPass } = load('lib/wallet/apple.ts');
  const { GET } = load('app/api/wallet/artwork/[businessType]/route.ts');
  const fixture = { ...member, stamps: 2, cafe: { ...member.cafe, name: 'MB Vape', slug: 'mb-vape',
    businessType: 'VAPE', theme: 'COFFEE_CLASSIC', primaryColor: '#7B4F35', secondaryColor: '#6F4A35', backgroundColor: '#F3EDE5' } };
  const pass = unzipSync(await createAppleWalletPass(fixture));
  const metadata = JSON.parse(strFromU8(pass['pass.json']));
  assert.equal(metadata.backgroundColor, 'rgb(247, 242, 233)');
  assert.equal(metadata.logoText, 'MB Store');
  assert.equal(metadata.organizationName, 'MB Store');
  assert.equal(metadata.description, 'MB Store loyalty card');
  assert.equal(pass['logo.png'].readUInt32BE(16), 60);
  assert.equal(metadata.storeCard.headerFields[0].value, '2/6');
  assert.equal(metadata.barcodes[0].message, `BL:${member.publicToken}`);
  assert.equal(pass['strip@3x.png'].readUInt32BE(20), 432);
  const emptyPass = unzipSync(await createAppleWalletPass({ ...fixture, stamps: 0 }));
  assert.notDeepEqual(pass['strip@3x.png'], emptyPass['strip@3x.png']);
  const googleArt = async query => GET(new Request(`https://example.com/api/wallet/artwork/mb-vape?${query}`), {
    params: Promise.resolve({ businessType: 'mb-vape' }),
  });
  const webLogo = Buffer.from(await (await googleArt('asset=logo&v=2')).arrayBuffer());
  const logo = Buffer.from(await (await googleArt('asset=icon')).arrayBuffer());
  assert.equal(logo.readUInt32BE(16), 720);
  assert.equal(logo.readUInt32BE(20), 720);
  const wideLogo = Buffer.from(await (await googleArt('asset=google-logo')).arrayBuffer());
  const { data, info } = await require('sharp')(wideLogo).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 1280);
  assert.equal(info.height, 400);
  assert.equal(info.channels, 4);
  assert.equal(data[3], 0);
  const opaqueColumns = new Set();
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 128) opaqueColumns.add(((i - 3) / 4) % info.width);
  }
  assert.ok(Math.abs((Math.min(...opaqueColumns) + Math.max(...opaqueColumns)) / 2 - info.width / 2) < 12);
  // The monogram is wider than the complete mark with its descriptor underneath.
  for (const image of [webLogo, pass['logo@3x.png'], logo, wideLogo]) {
    const { data: pixels, info: dimensions } = await require('sharp')(image)
      .flatten({ background: 'white' }).raw().toBuffer({ resolveWithObject: true });
    let left = dimensions.width, right = -1, top = dimensions.height, bottom = -1;
    for (let y = 0; y < dimensions.height; y++) {
      for (let x = 0; x < dimensions.width; x++) {
        if (pixels[(y * dimensions.width + x) * dimensions.channels] >= 128) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    const ratio = (right - left + 1) / (bottom - top + 1);
    assert.ok(ratio > 1.65 && ratio < 1.85, `Unexpected MB mark aspect ratio: ${ratio}`);
  }
  const artwork = Buffer.from(await (await googleArt('stamps=2&target=6')).arrayBuffer());
  assert.equal(artwork.readUInt32BE(16), 1032);
  assert.equal(artwork.readUInt32BE(20), 812);
  const webStrip = Buffer.from(await (await googleArt('asset=strip&stamps=2&target=6')).arrayBuffer());
  assert.deepEqual(webStrip, pass['strip@3x.png']);
  assert.notDeepEqual(artwork, Buffer.from(await (await googleArt('stamps=3&target=6')).arrayBuffer()));
  assert.equal((await googleArt('stamps=7&target=6')).status, 400);
});

test("Firey Nash signs a points pass with flame artwork and the existing checkout QR", async () => {
  const { default: sharp } = await import("sharp");
  const { createAppleWalletPass } = load("lib/wallet/apple.ts");
  const zip = unzipSync(await createAppleWalletPass({ ...member, pointsTransactions: [{kind:"PURCHASE"}], marketingConsentAt: new Date(), pointsBalance: "109.9", cafe: {
    ...member.cafe, name: "Firey Nash", slug: "firey-nash", businessType: "RESTAURANT",
    loyaltyMode: "POINTS", pointsPerHundred: "10", backgroundColor: "#171717",
  } }, null, { stampSuffix:"", rewardSuffix:"", pointsMessages:{PURCHASE:"100% delicious"}, nearbyEnabled:true,
    nearbyLocations:[
      {name:"سيدي جابر", latitude:31.2304878, longitude:29.9438382, message:"سيدي جابر"},
      {name:"النقل والهندسة", latitude:31.2178516, longitude:29.9524809, message:"النقل والهندسة"},
    ] }));
  const pass = JSON.parse(strFromU8(zip["pass.json"]));
  assert.equal(pass.storeCard.backFields.find(f=>f.key==="balance").changeMessage, "Your flame balance is now %@. 100%% delicious");
  assert.deepEqual(pass.locations.map(location => location.relevantText), ["سيدي جابر","النقل والهندسة"]);
  assert.match(pass.storeCard.secondaryFields.find(f => f.key === "rewards-hint").value, /Pass Details/);
  assert.ok(pass.storeCard.backFields.find(f => f.key === "progress").value.endsWith("/card/" + member.publicToken));
  assert.match(pass.storeCard.backFields.find(f => f.key === "instructions").value, /timed QR/);
  assert.equal(pass.storeCard.headerFields[0].label, "FLAMES");
  assert.equal(pass.storeCard.headerFields[0].value, "109.9");
  assert.equal(pass.logoText, undefined);
  assert.equal(pass.backgroundColor, "rgb(24, 23, 22)");
  assert.equal((await sharp(zip["logo@3x.png"]).metadata()).width, 318);
  assert.doesNotMatch(JSON.stringify(pass), /per EGP|earning-rate|pointsPerHundred/i);
  assert.equal(pass.barcodes[0].message, `BL:${member.publicToken}`);
  const strip = await sharp(zip["strip@3x.png"]).stats();
  assert.ok(strip.channels[0].max > strip.channels[0].min);
});

test('the one-time production Wallet refresh is authenticated, tenant-scoped, and deduplicated', async () => {
  const { createHash } = require('node:crypto');
  const pending = [], updated = [], classes = [];
  const token = 'a'.repeat(64);
  const digest = createHash('sha256').update(token).digest('hex');
  const vars = { VERCEL_ENV: process.env.VERCEL_ENV, DEMO_WALLET_RELEASE_AUTH: process.env.DEMO_WALLET_RELEASE_AUTH };
  let status;
  const { GET } = loader({
    'next/server': { after: callback => pending.push(callback) },
    '@/lib/prisma': { prisma: { cafe: {
      async findMany({ where }) {
        assert.deepEqual(where, { slug: { in: ['kato', 'loretto'] }, businessType: 'CAFE', loyaltyMode: 'STAMPS' });
        return where.slug.in.map(slug => ({ id: slug, slug }));
      },
      async update({ where }) { updated.push(where.id); },
    } } },
    '@/lib/wallet/config': { walletUpdatesEnabled: () => true },
    '@/lib/wallet/google': {
      googleWalletEnabled: () => true,
      async updateGoogleWalletClass(cafe) { classes.push(cafe.slug); },
    },
    '@/lib/wallet/notification-settings': { getWalletNotificationSettings: async () => ({}) },
    '@/lib/wallet/updates': {
      walletRedis: () => ({
        async set(_key, value, options) { if (options.nx && status) return null; status = value; return 'OK'; },
        async get() { return status; },
      }),
      async refreshBusinessWalletMembers() { return { appleAccepted: 1, googleUpdated: 1 }; },
    },
  })('app/api/wallet/release-refresh/route.ts');
  const request = (value = token) => new Request(`https://example.com/api/wallet/release-refresh?run=${value}`);

  try {
    process.env.DEMO_WALLET_RELEASE_AUTH = `${digest}:${Date.now() + 60000}`;
    process.env.VERCEL_ENV = 'preview';
    assert.equal((await GET(request())).status, 404);
    process.env.VERCEL_ENV = 'production';
    assert.equal((await GET(request('b'.repeat(64)))).status, 404);
    assert.equal((await GET(request())).status, 202);
    assert.equal((await (await GET(request())).json()).state, 'running');
    assert.equal(pending.length, 1);
    await pending.shift()();
    assert.deepEqual(updated, ['kato', 'loretto']);
    assert.deepEqual(classes, ['kato', 'loretto']);
    assert.equal((await (await GET(request())).json()).state, 'finished');
    process.env.DEMO_WALLET_RELEASE_AUTH = `${digest}:${Date.now() - 1000}`;
    assert.equal((await GET(request())).status, 404);
  } finally {
    for (const [name, value] of Object.entries(vars)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("only the verified pharmacy Apple pass carries medication names and the staff pass contains a generic reminder", async () => {
  const pharmacy = { ...member, cafe: { ...member.cafe, name: "Test Pharmacy", slug: "test-pharmacy",
    businessType: "PHARMACY", backgroundColor: "#FFF6E7", primaryColor: "#651E35", secondaryColor: "#AD864A" } };
  const medicationName = "دواء اختبار XR 5mg";
  const { createAppleWalletPass } = load("lib/wallet/apple.ts");
  const { createPrivatePharmacyApplePass, staffPharmacyNotice } = load("lib/pharmacy/apple.ts");
  const ordinary = unzipSync(await createAppleWalletPass(pharmacy));
  assert.equal(JSON.stringify(JSON.parse(ordinary["pass.json"].toString())).includes(medicationName), false);
  const replacedAt = new Date("2026-11-30T00:00:00Z");
  const retired = JSON.parse(unzipSync(await createAppleWalletPass(pharmacy, undefined, undefined, undefined,
    undefined, replacedAt))["pass.json"]);
  assert.equal(retired.serialNumber, pharmacy.id);
  assert.equal(retired.voided, true);
  assert.equal(retired.expirationDate, replacedAt.toISOString());
  assert.equal(Object.hasOwn(retired, "barcodes"), false);
  const serial = "pharmacy-member-test";
  const verified = unzipSync(await createAppleWalletPass(pharmacy, undefined, undefined, undefined,
    { serial, notice: `غير متوفر / Missing: ${medicationName}`, monthlyMedications: [medicationName, "Test Capsule 2"] }));
  const verifiedPass = JSON.parse(verified["pass.json"]);
  assert.equal(verifiedPass.serialNumber, serial);
  assert.notEqual(verifiedPass.authenticationToken, JSON.parse(ordinary["pass.json"]).authenticationToken);
  assert.equal(verifiedPass.sharingProhibited, true);
  assert.ok(verified["strip.png"]);
  assert.equal(verifiedPass.storeCard.secondaryFields.find(field => field.key === "member").value, pharmacy.name);
  assert.ok(verifiedPass.storeCard.auxiliaryFields.find(field => field.key === "reward"));
  assert.equal(verifiedPass.storeCard.auxiliaryFields.some(field => field.key === "pharmacy-stamp-progress"), false);
  assert.match(verifiedPass.storeCard.backFields.find(field => field.key === "balance").changeMessage, /pharmacy/);
  const artwork = load("lib/wallet/pharmacy-artwork.ts");
  const names = Array.from({ length: 24 }, (_, index) => `Test medication ${index + 1} XR 5 mg`);
  const layout = artwork.pharmacyMedicationLayout(names);
  assert.deepEqual(layout.map(cell => cell.name), names);
  assert.ok(layout.every(cell => cell.left + cell.width <= 1125 && cell.top >= 57 && cell.top + cell.height <= 345));
  assert.ok((await artwork.renderPharmacyMedicationStrip(names, "#FFF6E7", "#111111", 3, 7)).length > 0);
  const notification = verifiedPass.storeCard.backFields.find(field => field.key === "pharmacy-availability");
  assert.equal(notification.changeMessage, "%@");
  assert.match(notification.value, /دواء اختبار XR 5mg/);
  const monthly = verifiedPass.storeCard.backFields.find(field => field.key === "pharmacy-monthly-medications");
  assert.equal(monthly.value, `${medicationName}\nTest Capsule 2`);
  assert.equal(Object.hasOwn(monthly, "changeMessage"), false);
  assert.equal(verifiedPass.barcodes[0].message, `BL:${pharmacy.publicToken}`);
  assert.equal(verifiedPass.barcodes[0].format, "PKBarcodeFormatQR");
  assert.equal(JSON.stringify(verifiedPass.barcodes).includes(medicationName), false);
  assert.ok(verified["strip@3x.png"]);

  const keyBefore = process.env.PHARMACY_ENCRYPTION_KEY;
  process.env.PHARMACY_ENCRYPTION_KEY = "34".repeat(32);
  try {
    const scope = { cafeId: "tenant-test", customerId: pharmacy.id };
    const recurring = { id: "recurring-test", encryptedName: load("lib/pharmacy/medications.ts").encryptMedication(medicationName, { ...scope, id: "recurring-test" }) };
    const db = {
      pharmacyMedication: { findMany: async ({ where }) => {
        assert.deepEqual(where, { ...scope, archivedAt: null });
        return [recurring];
      } },
      pharmacyMissingMedication: { findMany: async ({ where }) => {
        assert.deepEqual(where, { ...scope, resolvedAt: null });
        return [];
      } },
      pharmacyAudit: { create: async ({ data }) => assert.equal(JSON.stringify(data).includes(medicationName), false) },
    };
    const consented = { ...pharmacy, pharmacyConsentVersion: "pharmacy-medications-wallet-v1",
      pharmacyConsentAt: new Date(), pharmacyWalletConsentAt: new Date(), pharmacyIdentityVerifiedAt: new Date(),
      pharmacyConsentWithdrawnAt: null };
    const pass = { ...scope, customer: consented, noticeIds: ["missing-test"] };
    const current = unzipSync(await createPrivatePharmacyApplePass({ kind: "customer", pass, serial }, undefined, db));
    const details = JSON.parse(current["pass.json"]).storeCard.backFields;
    assert.equal(details.find(field => field.key === "pharmacy-monthly-medications").value, medicationName);
    assert.equal(Object.hasOwn(details.find(field => field.key === "pharmacy-availability"), "changeMessage"), false);
    const withdrawn = { ...pass, customer: { ...consented, pharmacyConsentWithdrawnAt: new Date() } };
    const clean = JSON.parse(unzipSync(await createPrivatePharmacyApplePass({ kind: "customer", pass: withdrawn, serial },
      undefined, {}))["pass.json"]);
    assert.equal(clean.serialNumber, serial);
    assert.equal(clean.barcodes[0].message, `BL:${pharmacy.publicToken}`);
    assert.equal(JSON.stringify(clean).includes(medicationName), false);
    assert.equal(clean.storeCard.headerFields[0].value, verifiedPass.storeCard.headerFields[0].value);
  } finally {
    if (keyBefore === undefined) delete process.env.PHARMACY_ENCRYPTION_KEY;
    else process.env.PHARMACY_ENCRYPTION_KEY = keyBefore;
  }

  const staff = unzipSync(await createPrivatePharmacyApplePass({ kind: "staff", serial: "pharmacy-staff-test",
    pass: { cafe: pharmacy.cafe, noticeId: "abcdefgh-staff-id" } }));
  const staffPass = JSON.parse(staff["pass.json"]);
  assert.equal(staffPass.generic.backFields[0].value, staffPharmacyNotice("abcdefgh-staff-id"));
  assert.equal(staffPass.generic.backFields[0].changeMessage, "%@");
  assert.match(staffPass.generic.backFields[1].value, /\/dashboard\/missing-medications$/);
  assert.equal(JSON.stringify(staffPass).includes(medicationName), false);
  assert.equal(JSON.stringify(staffPass).includes(member.name), false);
  assert.equal(Object.hasOwn(staffPass, "barcodes"), false);
});

test("Alma prescription rows regenerate on the same verified pass with a complete native list", async () => {
  const { createAppleWalletPass } = load("lib/wallet/apple.ts");
  const { ALMA_CAFE_ID } = load("lib/pharmacy/alma.ts");
  const pharmacy = { ...member, cafe: { ...member.cafe, id: ALMA_CAFE_ID, slug: "alma-pharmacy", businessType: "PHARMACY" } };
  const names = ["دواء XR 5 mg", "Name <A> & B", "دواء", "Example ".repeat(15).trim(),
    ...Array.from({ length: 6 }, (_, i) => `Example ${i}`)];
  const serial = "pharmacy-member-test-alma";
  const build = async (list, person = pharmacy) => unzipSync(await createAppleWalletPass(person,
    undefined, undefined, undefined, { serial, monthlyMedications: list }));
  let token;
  let previous;
  for (const list of [[], names.slice(0, 1), names.slice(0, 5), names, [names[3]], ["Edited"], []]) {
    const files = await build(list);
    const pass = JSON.parse(files["pass.json"]);
    assert.equal(pass.storeCard.backFields.find(f => f.key === "pharmacy-monthly-medications").value,
      list.join("\n") || "No monthly medications recorded.");
    assert.equal(pass.serialNumber, serial);
    token ??= pass.authenticationToken;
    assert.equal(pass.authenticationToken, token);
    assert.equal(pass.barcodes[0].message, `BL:${pharmacy.publicToken}`);
    assert.equal(pass.storeCard.secondaryFields.find(f => f.key === "member").value, member.name);
    assert.ok(!previous?.equals(files["strip.png"]));
    previous = files["strip.png"];
    assert.equal((await require("sharp")(previous).metadata()).height, 144);
  }
  const short = ["كتافلام ٥٠ مجم", "نيكسيوم ٤٠ مجم", "Med C", "Med D", "Med E", "Med F"];
  const six = await build(short);
  for (const index of [2, 3, 4, 5]) {
    const changed = await build(short.map((name, i) => i === index ? "Edited" : name));
    assert.ok(!six["strip.png"].equals(changed["strip.png"]), `visible medication ${index + 1}`);
  }
  const mixedWidths = [short[0], "Long formulation ".repeat(7), ...short.slice(1)];
  const afterLong = await build(mixedWidths);
  const changedLast = await build([...mixedWidths.slice(0, -1), "Changed"]);
  assert.ok(!afterLong["strip.png"].equals(changedLast["strip.png"]));
  const baseline = await build(names.slice(0, 1));
  const other = await build(names.slice(0, 1), { ...pharmacy, cafe: { ...pharmacy.cafe, id: "other" } });
  assert.ok(!other["strip.png"].equals(baseline["strip.png"]));
  const stamped = await build(names.slice(0, 1), { ...pharmacy, stamps: pharmacy.stamps + 1 });
  assert.ok(!stamped["strip.png"].equals(baseline["strip.png"]));
  const redacted = await build(undefined);
  assert.ok(!JSON.parse(redacted["pass.json"]).storeCard.backFields.some(f => f.key === "pharmacy-monthly-medications"));
});

test("Alma updates the count silently when a missing-medication alert takes priority", async () => {
  const { createAppleWalletPass } = load("lib/wallet/apple.ts");
  const { ALMA_CAFE_ID } = load("lib/pharmacy/alma.ts");
  const cafe = { ...member.cafe, id: ALMA_CAFE_ID, slug: "alma-pharmacy", name: "Alma Pharmacy",
    businessType: "PHARMACY", rewardTarget: 8, rewardName: "Pharmacy Reward" };
  const serial = "pharmacy-member-test-alert";
  const render = async (stamps, notice, settings, campaign, priorNotice = false) => {
    const files = unzipSync(await createAppleWalletPass({ ...member, cafe, stamps }, campaign, settings,
      undefined, { serial, monthlyMedications: ["Test A"], notice, priorNotice }));
    const pass = JSON.parse(files["pass.json"]);
    assert.equal(pass.serialNumber, serial);
    assert.equal(pass.barcodes[0].message, `BL:${member.publicToken}`);
    const [header] = pass.storeCard.headerFields;
    assert.equal(header.value, `${stamps}/7`);
    assert.equal(header.changeMessage, undefined);
    return pass.storeCard;
  };
  const alerts = (before, after) => {
    const old = new Map(Object.values(before).flat().map(f => [f.key, f.value]));
    return Object.values(after).flat().filter(f => f.changeMessage && old.has(f.key) && old.get(f.key) !== f.value)
      .map(f => f.changeMessage.replace(/%%|%@/g, match => match === "%%" ? "%" : f.value));
  };
  const five = await render(5);
  const six = await render(6);
  const expected = "Your pharmacy visit has been recorded. Loyalty stamps: 6/7.";
  const installed = { headerFields: [{ key: "balance", value: "5/7" }], backFields: five.backFields.filter(f => f.key !== "balance") };
  assert.deepEqual(alerts(installed, five), []);
  assert.deepEqual(alerts(installed, six), [expected]);
  assert.notEqual(five.headerFields[0].key, six.headerFields[0].key);
  assert.deepEqual(alerts(five, six), [expected]);
  assert.deepEqual(alerts(six, await render(6)), []);
  const missing = load("lib/wallet/notification-text.ts").pharmacyCustomerMessage(
    { pharmacyMissingMessage: "Contact the pharmacy." }, ["Test A", "دواء تجريبي"]);
  const withMissing = await render(6, missing);
  assert.deepEqual(alerts(five, withMissing), ["Contact the pharmacy.\nTest A · دواء تجريبي"]);
  assert.equal(withMissing.backFields.find(f => f.key === "pharmacy-availability").changeMessage, "%@");
  assert.equal(withMissing.backFields.find(f => f.key === "balance").value, "6/7");
  const earlier = await render(5, missing);
  const stillMissing = await render(6, missing, undefined, undefined, true);
  assert.deepEqual(alerts(earlier, stillMissing), [expected]);
  assert.deepEqual(alerts(withMissing, six), []);
  assert.deepEqual(alerts(withMissing, await render(6, missing)), []);
  const settings = { stampSuffix: "شكراً 100%", rewardSuffix: "Enjoy!", resetSuffix: "Start again." };
  assert.deepEqual(alerts(five, await render(6, undefined, settings)), [expected + " شكراً 100%"]);
  const ready = await render(7, undefined, settings);
  assert.deepEqual(alerts(six, await render(7, missing, settings)), [missing]);
  assert.deepEqual(alerts(six, ready), ["Your pharmacy reward is ready. Loyalty stamps: 7/7. Enjoy!"]);
  assert.deepEqual(alerts(ready, await render(0, undefined, settings)), ["Your loyalty progress is now 0/7. Start again."]);
  assert.deepEqual(alerts(six, await render(6, undefined, undefined, { text: "Campaign", updatedAt: 1 })), ["Campaign"]);
});
test('Hybrid signs both tiers with same serial, QR, update service and custom message',async()=>{
 for(const gold of [false,true]){
 const h={studioNote:gold?'For 650 pts, get a free pair of grip socks':undefined,title:gold?'OJA Gold Club':'OJA Standard Club',paper:gold?'#EBD5A5':'#FFFFEB',ink:gold?'#213F35':'#486A59',logo:'/brands/oja/logo.jpg',gold,value:gold?'680':'4 / 10',label:gold?'Points':'Stamps',target:10,stamps:4,rewards:[3,5,8,10].map(stamp=>({stamp})),pack:gold?{sessions:8,used:1,start:1}:undefined,detail:gold?'7 sessions left':'Stamp 5 · Free pair of grip socks',message:'Visit recorded',expiryLabel:gold?'Validity':'Expires',expiry:gold?'Paused':'1 Jan'}
 const {createAppleWalletPass}=loader({'@/lib/hybrid/store':{walletData:async()=>h}})('lib/wallet/apple.ts')
 const files=unzipSync(await createAppleWalletPass({...member,cafe:{...member.cafe,slug:'oja-demo',businessType:'PILATES',loyaltyMode:'HYBRID'}}))
 const pass=JSON.parse(files['pass.json'])
 assert.equal(pass.serialNumber,member.id);assert.equal(pass.barcodes[0].message,'BL:'+member.publicToken)
 // The satin strip, not the rest of the pass, matches the actual OJA logo.
 const stripPixel=await require("sharp")(files["strip@3x.png"]).extract({left:550,top:2,width:1,height:1}).removeAlpha().raw().toBuffer()
 const logoOlive=[72,106,89]
 assert.ok(logoOlive.every((value,index)=>Math.abs(stripPixel[index]-value)<=16), "OJA satin must match logo olive: "+Array.from(stripPixel))
 const mask=await require("sharp")(files["logo@3x.png"]).stats()
 assert.equal(mask.channels[3].min,0)
 assert.equal(mask.channels[3].max,255)
 assert.equal(pass.logoText,undefined)
 assert.equal(pass.storeCard.headerFields[0].label,gold?'GOLD CLUB':'STANDARD CLUB')
 assert.equal(pass.storeCard.headerFields[0].value,gold?'680 pts':'4 / 10 stamps')
 assert.equal(pass.storeCard.secondaryFields[1].value,h.expiry)
 assert.equal(pass.storeCard.secondaryFields[1].label,h.expiryLabel.toUpperCase())
 assert.equal(pass.storeCard.backFields.find(f=>f.key==="club").changeMessage,'%@');assert.equal(pass.storeCard.backFields.find(f=>f.key==="club").value,h.message)
 assert.ok(pass.webServiceURL)
 assert.equal(pass.storeCard.backFields.find(f=>f.key==='online').label,'Rewards & Referrals')
 if(!gold){
   Object.assign(h,{value:"0 / 10",stamps:0,rewards:[3,5,8,10].map(stamp=>({stamp})),detail:"Stamp 3 · 10% off your first package"})
   const render=async()=>unzipSync(await createAppleWalletPass({...member,cafe:{...member.cafe,slug:'oja',businessType:'PILATES',loyaltyMode:'HYBRID'}}))["strip@3x.png"]
   const returning=await render()
   h.rewards.shift()
   assert.notDeepEqual(await render(),returning)
   if(process.env.OJA_ART_DIR)fs.writeFileSync(path.join(process.env.OJA_ART_DIR,'returning.png'),returning)
 }
 if(process.env.OJA_ART_DIR)fs.writeFileSync(path.join(process.env.OJA_ART_DIR,gold?'gold.png':'standard.png'),files['strip@3x.png'])
 }
})

test('OJA Gold shows pending activation in expiry and keeps the strip free of visit markers',async()=>{
 const h={title:'OJA Gold Club',paper:'#EBD5A5',ink:'#213F35',logo:'/brands/oja/logo.jpg',gold:true,value:'440',target:10,stamps:0,rewards:[],expiryLabel:'Expires',message:'Club update'}
 let unused
 for(const [sessions,used] of [[8,0],[12,1],[8,3],[24,13]]){
   const state={...h,pack:{sessions,used,start:used?1:0,days:30},detail:(sessions-used)+' sessions left',studioNote:used===1?'For 500 pts, get 50% off a friend’s first session':'For 400 pts, get EGP 200 off your next package',expiry:used?'16 Jan 2027':'Awaiting activation'}
   const {createAppleWalletPass}=loader({'@/lib/hybrid/store':{walletData:async()=>state}})('lib/wallet/apple.ts')
   const files=unzipSync(await createAppleWalletPass({...member,cafe:{...member.cafe,slug:'oja',businessType:'PILATES',loyaltyMode:'HYBRID'}}))
   const card=JSON.parse(files['pass.json']).storeCard
   assert.equal(card.secondaryFields[1].value,state.expiry)
   assert.equal(card.secondaryFields[1].label,'EXPIRES')
   const art=files['strip@3x.png']
   if(!used){
     assert.ok(card.backFields.some(f=>f.key==='activation' && f.value==='30 days from first session'))
     unused=art
   }else assert.notDeepEqual(art,unused)
   if(process.env.OJA_ART_DIR)fs.writeFileSync(path.join(process.env.OJA_ART_DIR,'visits-'+used+'.png'),art)
 }
})

test("CUT N’ SHAVE signed pass replaces the fifth badge after redemption",async()=>{
 const {createAppleWalletPass}=load("lib/wallet/apple.ts");
 const cafe={...member.cafe,slug:"cut-n-shave",name:"CUT N’ SHAVE",businessType:"BARBERSHOP",theme:"BLACK_GOLD",rewardTarget:11,milestoneAt:5,milestoneLabel:"20%",milestoneReward:"20% discount"};
 const strips=[];
 for(const milestoneUsed of [false,true]){
   const zip=unzipSync(await createAppleWalletPass({...member,cafe,stamps:5,milestoneUsed}));
   const pass=JSON.parse(strFromU8(zip["pass.json"]));
   assert.equal(pass.storeCard.headerFields[0].value,"5/10");
   assert.equal(pass.storeCard.backFields.find(f=>f.key==="milestone").value,"20% discount · "+(milestoneUsed?"Used":"Available"));
   strips.push(zip["strip@3x.png"]);
 }
 assert.notDeepEqual(strips[0],strips[1]);
});

test("CUT N’ SHAVE signed pass shows both rewards and updates the midpoint", async () => {
  const { createAppleWalletPass } = load("lib/wallet/apple.ts");
  const cafe = {...member.cafe,slug:"cut-n-shave",businessType:"BARBERSHOP",rewardTarget:11,
    rewardName:"Free Express Facial · 15 JOD",milestoneAt:5,milestoneLabel:"20%",milestoneReward:"20% discount"};
  for (const milestoneUsed of [false,true]) {
    const zip = unzipSync(await createAppleWalletPass({...member,cafe,stamps:5,milestoneUsed}));
    const fields = JSON.parse(strFromU8(zip["pass.json"])).storeCard.auxiliaryFields;
    assert.equal(fields[0].label,milestoneUsed?"05 · USED":"05 · READY");
    assert.equal(fields[0].value,"20% discount");
    assert.match(fields[1].value,/Express Facial/);
    // Preserve a 120px safe area at both sides of the 1125px artwork.
    for (const left of [0,1005]) {
      const edge = await require("sharp")(zip["strip@3x.png"])
        .extract({left,top:0,width:120,height:369}).removeAlpha().raw().toBuffer();
      // Only the strap should reach the edges, with no stamp outlines.
      for (let y=42;y<327;y++) {
        assert.ok(edge.subarray(y*360,y*360+360).every(v=>v<80));
      }
    }
    assert.equal((await require("sharp")(zip["strip@3x.png"]).metadata()).width,1125);
  }
});

test("owner edits reach the saved Apple pass for barber and accessories shop", async () => {
  const {createAppleWalletPass}=load("lib/wallet/apple.ts");
  for (const [slug,businessType,label,reward] of [
    ["cut-n-shave","BARBERSHOP","30%","30% discount"],
    ["luxurious-phone","OTHER","🎁","Free phone case"]
  ]) {
    const cafe={...member.cafe,slug,businessType,rewardTarget:9,rewardName:"New final reward",milestoneAt:3,milestoneLabel:label,milestoneReward:reward};
    const zip=unzipSync(await createAppleWalletPass({...member,cafe,stamps:3}));
    const fields=JSON.parse(strFromU8(zip["pass.json"])).storeCard.auxiliaryFields;
    assert.equal(fields[0].label,"03 · READY");
    assert.equal(fields[0].value,reward);
    assert.match(fields[1].label,/^08 /);
    assert.equal(fields[1].value,"New final reward");
  }
});

test("POINT branded header and P notification icon ship at every Apple scale", async () => {
  const sharp = require("sharp");
  const mock = loader({"@/lib/prisma":{prisma:{cafe:{findUniqueOrThrow:async()=>({pointsPerHundred:100,pointsRewards:[]})}}}});
  const {createAppleWalletPass}=mock("lib/wallet/apple.ts");
  const zip=unzipSync(await createAppleWalletPass({...member,pointsBalance:"300",cafe:{
    ...member.cafe,slug:"point",name:"POINT",businessType:"OTHER",loyaltyMode:"POINTS"
  }},null,{stampSuffix:"",rewardSuffix:"",nearbyEnabled:false}));
  const pass=JSON.parse(strFromU8(zip["pass.json"]));
  assert.equal(pass.organizationName,"POINT CAR SERVICE");
  assert.equal(pass.storeCard.headerFields[0].label,"POINTS");
  for(const [name,w,h] of [["logo",160,36],["icon",29,29]]){
    for(const scale of [1,2,3]){
      const file=zip[name+(scale===1?"":"@"+scale+"x")+".png"];
      const meta=await sharp(file).metadata();
      assert.deepEqual([meta.width,meta.height],[w*scale,h*scale]);
    }
    const expected=await sharp("public/brands/point/apple-"+(name==="logo"?"header":"icon")+".png").raw().toBuffer();
    assert.deepEqual(await sharp(zip[name+"@3x.png"]).raw().toBuffer(),expected);
  }
});
