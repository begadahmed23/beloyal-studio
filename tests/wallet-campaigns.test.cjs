/* Offline campaign tests; no databases, live Redis, or actual notifications. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const root = path.resolve(__dirname, '..');
function loader(mocks = {}) {
  const cache = new Map();
  function load(filename) {
    filename = path.resolve(root, filename);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const req = id => Object.hasOwn(mocks, id) ? mocks[id] : id.startsWith('@/') ? load(id.slice(2) + '.ts') : id.startsWith('.') ? load(path.resolve(path.dirname(filename), id) + '.ts') : require(id);
    vm.runInThisContext(`(function(require,module,exports){${source}\n})`, { filename })(req, module, module.exports);
    return module.exports;
  }
  return load;
}
const segments = loader()('lib/wallet/campaign-segments.ts');
test("birthday targeting is absent for all businesses", () => {
  assert.ok(!segments.campaignSegments.some(({id}) => id.startsWith("birthday_")));
});
test('inactivity boundaries use visits, or joining for members with no visit', () => {
  const now = new Date('2026-11-13T12:00:00Z');
  const daysAgo = d => new Date(+now - d * 86400000);
  const get = (created, visit) => segments.memberSegments(daysAgo(created), visit === null ? null : daysAgo(visit), now);
  assert.ok(!get(100, 13.999).segments.includes('inactive_14'));
  assert.ok(get(100, 14).segments.includes('inactive_14'));
  assert.ok(!get(100, 29.999).segments.includes('inactive_30'));
  assert.ok(get(100, 30).segments.includes('inactive_30'));
  assert.ok(!get(1, null).segments.includes('inactive_14'));
  assert.ok(get(30, null).segments.includes('inactive_30'));
});
test('audience lists saved cards with consent status and keeps Apple available on Google failure', async () => {
  let query, failGoogle = false;
  const base = { stamps: 0, rewardEarnedAt: null, cafe: { businessType: 'CAFE', rewardTarget: 7 }, birthday: new Date('2000-01-01'), createdAt: new Date('2020-01-01'), transactions: [], name: 'Member', memberNumber: '1' };
  const rows = [
    { ...base, id: 'installed', marketingConsentAt: new Date(), joinLocation: { name: 'فرع الزيتون' } },
    { ...base, id: 'missing' },
    { ...base, id: 'withdrawn', marketingConsentAt: new Date(), marketingWithdrawnAt: new Date() },
    { ...base, id: 'google', marketingConsentAt: new Date() },
    { ...base, id: 'removed' },
  ];
  const lib = loader({
    '@/lib/prisma': { prisma: { customer: { findMany: async q => { query = q; return rows; } }, cafe: { findUnique: async () => ({ slug: 'loretto' }) } } },
    './config': { walletUpdatesEnabled: () => true, walletPassTypesForBusiness: () => [undefined] },
    './google': { googleWalletObjectId: id => id, googleWalletSavedObjects: async () => {
      if (failGoogle) throw new Error('unavailable');
      return new Set(['google']);
    } },
    './updates': { passKey: x => x, walletRedis: () => ({ pipeline: () => ({ hlen() {}, exec: async () => [2, 1, 1, 0, 0] }) }) },
  })('lib/wallet/campaigns.ts');
  const result = await lib.walletAudience("cafe1");
  assert.equal(query.where.cafeId, 'cafe1');
  assert.equal(query.select.transactions.take, 1);
  assert.match(JSON.stringify(query.select.transactions.where), /Feedback/);
  assert.equal(result.totalMembers, 5);
  assert.equal(result.walletMembers, 4);
  assert.equal(result.googleUnavailable, false);
  assert.deepEqual(result.members.map(({ id, offersStatus }) => [id, offersStatus]), [
    ['installed', 'enabled'], ['missing', 'missing'], ['withdrawn', 'withdrawn'], ['google', 'enabled'],
  ]);
  assert.equal(result.members[0].devices, 2);
  assert.equal(result.members[0].joinLocationName, 'فرع الزيتون');
  failGoogle = true;
  const fallback = await lib.walletAudience("cafe1");
  assert.equal(fallback.googleUnavailable, true);
  assert.deepEqual(fallback.members.map(member => member.id), ['installed', 'missing', 'withdrawn']);
});
function routeFor(auth, extra = {}) {
  return loader({ '@/lib/require-auth': { requireAuth: async () => auth },
    '@/lib/require-active-cafe': { requireActiveCafe: async () => ({ allowed: true }) },
    '@/lib/wallet/config': { walletUpdatesEnabled: () => true },
    '@/lib/prisma': { prisma: { cafe: { findFirst: async () => ({ id: 'cafe1', name: 'Loretto', timezone: 'Africa/Cairo' }) } } },
    ...extra,
  })('app/api/wallet/campaigns/route.ts');
}
const admin = { user: { id: 'admin1', role: 'CAFE_ADMIN' }, cafeId: 'cafe1', isSuperAdmin: false, isCashier: false };
const studioAdmin = { ...admin, isSuperAdmin: true, user: { id: 'studio1', role: 'SUPER_ADMIN' } };
const post = body => new NextRequest('https://example.com/api/wallet/campaigns', { method: 'POST', headers: { origin: 'https://example.com', 'content-type': 'application/json' }, body: JSON.stringify(body) });
test('cashiers and cross-business access are rejected before audience access', async () => {
  assert.equal((await routeFor({ ...admin, isCashier: true }).GET(new NextRequest('https://example.com/api/wallet/campaigns?cafeId=cafe1'))).status, 403);
  assert.equal((await routeFor(admin).GET(new NextRequest('https://example.com/api/wallet/campaigns?cafeId=other'))).status, 403);
  assert.equal((await routeFor(null).POST(post({}))).status, 403);
});
test('preview rejects stale/unregistered selections; preview never sends a push', async () => {
  let previews = 0;
  const lookedUp = [];
  const route = routeFor(admin, { '@/lib/wallet/campaigns': { walletAudience: async (businessId, _now, selectedIds) => {
    assert.equal(businessId, 'cafe1');
    lookedUp.push(selectedIds);
    return { members: [
      { id: 'yes', name: 'Begad', memberNumber: '1', offersStatus: 'enabled', segments: ['all'] },
      { id: 'no', name: 'Test', memberNumber: '2', offersStatus: 'missing', segments: ['all'] },
    ].filter(member => selectedIds.includes(member.id)) };
  },
    createCampaign: async data => { previews++; return data; }, sendCampaign: () => { throw Error('Preview sent a notification'); } } });
  assert.equal((await route.POST(post({ action: 'preview', cafeId: 'cafe1', segment: 'all', message: 'Hello', customerIds: ['removed'] }))).status, 409);
  assert.equal((await route.POST(post({ action: 'preview', cafeId: 'cafe1', segment: 'all', message: 'Hello', customerIds: ['no'] }))).status, 409);
  assert.equal(previews, 0);
  const reviewed = await route.POST(post({ action: 'preview', cafeId: 'cafe1', segment: 'all', message: ' Hello ', customerIds: ['yes'] }));
  assert.equal(reviewed.status, 200);
  const { campaign } = await reviewed.json();
  assert.equal(campaign.message, 'Hello');
  assert.equal(campaign.createdBy, admin.user.id);
  assert.deepEqual(campaign.recipients.map(member => member.id), ['yes']);
  assert.deepEqual(lookedUp, [['removed'], ['no'], ['yes']]);
  assert.equal(previews, 1);
  assert.equal((await route.POST(post({ action: 'preview', cafeId: 'cafe1', segment: 'all', message: ' ', customerIds: ['yes'] }))).status, 400);
});
test('manual and birthday template campaigns dispatch repeated text, while send retries stay idempotent', async (t) => {
  t.mock.method(Date, 'now', () => 1795642415965);
  const records = new Map(), pushes = [], google = [];
  let rejectApple = false, rejectGoogle = false;
  const redis = {
    set: async (key, value, opts) => {
      if (opts?.nx && records.has(key)) return null;
      records.set(key, structuredClone(value));
      return 'OK';
    },
    get: async key => records.get(key),
    zadd: async () => 1,
    zremrangebyrank: async () => 0,
    hlen: async key => key.includes('removed') ? 0 : 1,
    eval: async (script, [key], [input]) => {
      if (script.includes('cjson.decode')) {
        const value = JSON.parse(input);
        value.updatedAt = Math.max(value.updatedAt, (records.get(key)?.updatedAt ?? 0) + 1);
        records.set(key, value);
        return 'OK';
      }
      assert.match(script, /redis.call\('GET', KEYS\[1\]\) == ARGV\[1\]/);
      if (records.get(key) === input) return Number(records.delete(key));
      return 0;
    },
  };
  const originalGoogle = process.env.GOOGLE_WALLET_CAMPAIGNS_ENABLED;
  process.env.GOOGLE_WALLET_CAMPAIGNS_ENABLED = 'true';
  t.after(() => {
    if (originalGoogle === undefined) delete process.env.GOOGLE_WALLET_CAMPAIGNS_ENABLED;
    else process.env.GOOGLE_WALLET_CAMPAIGNS_ENABLED = originalGoogle;
  });
  const load = loader({
    '@/lib/prisma': { prisma: { customer: { findFirst: async ({ where }) => {
      assert.equal(where.cafeId, 'cafe1');
      assert.equal(where.marketingWithdrawnAt, null);
      assert.deepEqual(where.marketingConsentAt, { not: null });
      return { cafe: { slug: 'goumeal', timezone: 'Africa/Cairo' } };
    } } } },
    './config': { walletUpdatesEnabled: () => true, walletPassTypesForBusiness: () => [undefined] },
    './google': { googleWalletEnabled: () => true, sendGoogleWalletMessage: async (member, id, name, message) => {
      if (member === 'removed') return false;
      google.push({ member, id, name, message });
      if (rejectGoogle) throw new Error('provider rejected');
      return true;
    } },
    './updates': { passKey: id => id, walletRedis: () => redis, notifyWalletMember: async (id, catchUp, slug) => {
      assert.equal(catchUp, false);
      assert.equal(slug, 'goumeal');
      pushes.push(records.get(id + ':message'));
      return rejectApple ? { accepted: 0, failed: 1 } : { accepted: 1, failed: 0 };
    } },
  });
  const lib = load('lib/wallet/campaigns.ts');
  const { birthdayWishMessage, walletCampaignFieldValue } = load('lib/wallet/notification-text.ts');
  const draft = { id: 'manual', cafeId: 'cafe1', business: 'Gourmeal', createdBy: 'admin1', segment: 'all',
    message: 'A manually typed message', createdAt: Date.now(), status: 'draft',
    recipients: ['ok', 'removed', 'no-longer-eligible'].map(id => ({ id, name: id, memberNumber: id, status: 'pending' })) };
  const eligible = new Set(['ok', 'removed']);
  const result = await lib.sendCampaign(structuredClone(draft), eligible);
  assert.deepEqual(result.recipients.map(r => r.status), ['accepted', 'skipped', 'skipped']);
  assert.equal(result.recipients[0].acceptedDevices, 2);
  const retry = await lib.sendCampaign(structuredClone(draft), eligible);
  assert.equal(retry.status, 'complete');
  assert.equal(pushes.length, 1);

  for (const arabic of [false, true]) {
    const message = birthdayWishMessage('Gourmeal', arabic);
    assert.match(message, /Gourmeal/);
    const birthday = { ...structuredClone(draft), id: 'template-' + arabic, message };
    assert.equal((await lib.sendCampaign(birthday, eligible)).recipients[0].status, 'accepted');
    const repeated = { ...structuredClone(draft), id: birthday.id + '-repeat', message };
    assert.equal((await lib.sendCampaign(repeated, eligible)).recipients[0].status, 'accepted');
    const [first, next] = pushes.slice(-2);
    assert.equal(next.updatedAt, first.updatedAt + 1);
    assert.notEqual(walletCampaignFieldValue(next), walletCampaignFieldValue(first));
    assert.equal(next.text, first.text);
    assert.deepEqual(google.slice(-2).map(({ id, message }) => [id, message]), [
      [birthday.id, message], [repeated.id, message],
    ]);
  }

  const message = birthdayWishMessage('Gourmeal', false);
  const birthday = { ...structuredClone(draft), id: 'birthday-failed', message, segment: 'birthday_today',
    recipients: [structuredClone(draft.recipients[0])] };
  for (const segment of ["birthday_today", "birthday_week"]) {
    await assert.rejects(lib.sendCampaign({ ...birthday, segment }, eligible), /disabled/);
  }
});

test('external birthday reminder and day callbacks record only tenant-scoped automation results', async (t) => {
  const originalSecret = process.env.N8N_AUTOMATION_SECRET;
  process.env.N8N_AUTOMATION_SECRET = 'offline-automation-secret';
  t.after(() => {
    if (originalSecret === undefined) delete process.env.N8N_AUTOMATION_SECRET;
    else process.env.N8N_AUTOMATION_SECRET = originalSecret;
  });
  const records = new Map(), key = ({ customerId, year, messageType }) => [customerId, year, messageType].join(':');
  const route = loader({
    '@/lib/prisma': { prisma: {
      cafe: { findUnique: async () => ({ id: 'cafe1', isActive: true }) },
      customer: { findFirst: async ({ where }) => where.cafeId === 'cafe1' && where.id === 'member1' ? { id: where.id } : null },
      birthdayMessageSend: {
        findUnique: async ({ where }) => records.get(key(where.customerId_year_messageType)),
        create: async ({ data }) => {
          assert.equal(data.cafeId, 'cafe1');
          const record = { sentAt: new Date() };
          records.set(key(data), record);
          return record;
        },
      },
    } },
    '@/lib/wallet/campaigns': { sendCampaign: () => assert.fail('The callback only records externally sent messages') },
  })('app/api/integrations/n8n/customers/route.ts');
  const request = (messageType, customerId = 'member1', secret = 'offline-automation-secret') =>
    route.POST(new NextRequest('https://example.com/api/integrations/n8n/customers', {
      method: 'POST',
      headers: { 'x-beloyal-automation-secret': secret },
      body: JSON.stringify({ slug: 'goumeal', customerId, year: 2026, messageType }),
    }));
  assert.equal((await request('PRE_BIRTHDAY', 'member1', 'invalid')).status, 401);
  assert.equal((await request('PRE_BIRTHDAY', 'another-tenant')).status, 404);
  for (const messageType of ['PRE_BIRTHDAY', 'PRE_BIRTHDAY_CATCHUP', 'BIRTHDAY_TODAY']) {
    assert.equal((await request(messageType)).status, 201);
    assert.equal((await (await request(messageType)).json()).alreadyRecorded, true);
  }
  assert.equal(records.size, 3);
});

test('business admins can read their own history and audience', async () => {
  const route = routeFor({ ...admin, cafeId: 'other' }, {
    '@/lib/prisma': { prisma: { cafe: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'other', isActive: true });
      return { id: 'other', name: 'Other business', timezone: 'Africa/Cairo' };
    } } } },
    '@/lib/wallet/campaigns': {
      walletAudience: async id => {
        assert.equal(id, 'other');
        return { members: [], totalMembers: 0, walletMembers: 0 };
      },
      campaignHistory: async (id) => {
        assert.equal(id, 'other');
        return [{ id: 'sent' }];
      },
    },
  });
  const response = await route.GET(new NextRequest('https://example.com/api/wallet/campaigns?cafeId=other'));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).history, [{ id: 'sent' }]);
  for (const action of ['preview', 'send']) {
    assert.equal((await route.POST(post({ action, cafeId: 'cafe1' }))).status, 403);
  }
});

test('MB Vape business admins can preview and send only their own campaigns', async () => {
  const id = 'bcf5013e-ca92-432d-b70e-816720568e53';
  const member = { id: 'member', name: 'Member', memberNumber: '1', offersStatus: 'enabled', segments: ['all'] };
  let campaign;
  let sends = 0;
  const route = routeFor(admin, {
    '@/lib/prisma': { prisma: { cafe: { findFirst: async () => ({
      id: 'cafe1', slug: 'mb-vape', businessType: 'VAPE', name: 'MB Vape', timezone: 'Africa/Cairo',
    }) } } },
    '@/lib/wallet/updates': {
      passKey: key => key,
      walletRedis: () => ({ set: async () => 'OK', eval: async () => true }),
    },
    '@/lib/wallet/campaigns': {
      walletAudience: async () => ({ members: [member] }),
      campaignHistory: async () => [],
      createCampaign: async data => (campaign = { ...data, id, status: 'draft' }),
      getCampaign: async () => campaign,
      sendCampaign: async (draft, eligibleIds) => {
        assert.ok(eligibleIds.has(member.id));
        sends++;
        return { ...draft, status: 'complete' };
      },
    },
  });
  const response = await route.GET(new NextRequest('https://example.com/api/wallet/campaigns?cafeId=cafe1'));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).members.length, 1);
  assert.equal((await route.POST(post({
    action: 'preview', cafeId: 'cafe1', segment: 'all', message: 'Hello', customerIds: [member.id],
  }))).status, 200);
  assert.equal(sends, 0);
  assert.equal((await route.POST(post({ action: 'send', cafeId: 'other', campaignId: id }))).status, 403);
  campaign.createdBy = 'another-admin';
  assert.equal((await route.POST(post({ action: 'send', cafeId: 'cafe1', campaignId: id }))).status, 404);
  campaign.createdBy = admin.user.id;
  assert.equal((await route.POST(post({ action: 'send', cafeId: 'cafe1', campaignId: id }))).status, 200);
  assert.equal(sends, 1);
});

test('Studio and the owning business admin can delete completed history entries', async () => {
  const id = 'bcf5013e-ca92-432d-b70e-816720568e53';
  const operations = [];
  let campaign = { id, cafeId: 'other', status: 'complete' };
  const transaction = {
    zrem: (...args) => { operations.push(args); return transaction; },
    del: (...args) => { operations.push(args); return transaction; },
    exec: async () => { campaign = null; },
  };
  const mocks = {
    '@/lib/prisma': { prisma: { cafe: { findFirst: async ({ where }) => ({ id: where.id, name: 'Business', timezone: 'Africa/Cairo' }) } } },
    './updates': { passKey: key => key, walletRedis: () => ({ get: async () => campaign, multi: () => transaction }) },
  };
  const route = routeFor(studioAdmin, mocks);
  const owner = routeFor({ ...admin, cafeId: 'other' }, mocks);
  const remove = (cafeId, handler = route) => handler.POST(post({ action: 'delete', cafeId, campaignId: id }));
  assert.equal((await remove('other', routeFor(admin, mocks))).status, 403);
  assert.equal((await remove('other', routeFor({ ...admin, cafeId: 'other', isCashier: true }, mocks))).status, 403);
  assert.equal((await remove('cafe1', owner)).status, 403);
  assert.equal((await remove('cafe1')).status, 404);
  campaign.status = 'sending';
  assert.equal((await remove('other', owner)).status, 409);
  assert.deepEqual(operations, []);
  campaign.status = 'complete';
  assert.equal((await remove('other', owner)).status, 200);
  assert.deepEqual(operations, [['campaigns:history:other', id], ['campaigns:item:' + id]]);
  assert.equal((await remove('other')).status, 404);
  campaign = { id, cafeId: 'other', status: 'complete' };
  assert.equal((await remove('other')).status, 200);
});

 test('reward-ready audience matches cafe/barber targets and excludes redeemed rewards', async () => {
  const base = {name:'Member',memberNumber:'1',birthday:new Date('2000-01-01'),createdAt:new Date('2020-01-01'),transactions:[],rewardEarnedAt:null};
  const cafe = {businessType:'CAFE',rewardTarget:7};
  const barber = {businessType:'BARBERSHOP',rewardTarget:3};
  const rows = [
    {...base,id:'cafe5',cafe,stamps:5}, {...base,id:'cafe6',cafe,stamps:6},
    {...base,id:'earned',cafe,stamps:0,rewardEarnedAt:new Date()},
    {...base,id:'redeemed',cafe,stamps:0},
    {...base,id:'barber1',cafe:barber,stamps:1}, {...base,id:'barber2',cafe:barber,stamps:2},
  ];
  const lib = loader({ '@/lib/prisma': {prisma:{customer:{findMany:async()=>rows},cafe:{findUnique:async()=>null}}},
    './config': {walletUpdatesEnabled:()=>true, walletPassTypesForBusiness:()=>[undefined]},
    './updates':{passKey:id=>id,walletRedis:()=>({pipeline:()=>({hlen(){},exec:async()=>rows.map(()=>1)})})}
  })('lib/wallet/campaigns.ts');
  const audience = await lib.walletAudience("cafe1");
  assert.deepEqual(audience.members.filter(m=>m.segments.includes('reward_ready')).map(m=>m.id),['cafe6','earned','barber2']);
 });
 test('notification text protects progress and uses the configured reward with safe optional text', () => {
  const text = loader()('lib/wallet/notification-text.ts');
  const settings = { stampSuffix: 'Thanks — 100% you!', rewardSuffix: 'Enjoy your treat %@@' };
  assert.equal(text.walletProgressChangeMessage(false, 'Free Cookie', {stampSuffix:'',rewardSuffix:''}), 'Your loyalty progress is now %@.');
  assert.equal(text.walletNotificationPreview('3/6', false, 'Free Cookie', settings), 'Your loyalty progress is now 3/6. Thanks — 100% you!');
  const ready = text.walletProgressChangeMessage(true, 'Free Haircut', settings);
  assert.ok(ready.startsWith('Your loyalty progress is now %@. Your reward is ready: Free Haircut.'));
  assert.ok(ready.includes('%%@@'));
  assert.equal((ready.match(/(?<!%)%@/g)||[]).length, 1);
  assert.ok(!ready.includes('Free drink'));
 });
 test('notification settings reject cashiers, wrong businesses, and attempts to change reward/count fields', async () => {
  let saved = 0;
  function route(auth) { return loader({
    '@/lib/require-auth': {requireAuth: async()=>auth},
    '@/lib/require-active-cafe': {requireActiveCafe: async()=>({allowed:true})},
    '@/lib/wallet/config': {walletUpdatesEnabled:()=>true},
    '@/lib/prisma': {prisma:{cafe:{findFirst:async()=>({rewardName:'Free Cookie',rewardTarget:7,businessType:'CAFE'})}}},
    '@/lib/wallet/notification-settings': {getWalletNotificationSettings:async()=>({stampSuffix:'',rewardSuffix:''}),saveWalletNotificationSettings:async()=>{saved++; return true;}},
  })('app/api/wallet/notifications/route.ts'); }
  const studio = { ...admin, isSuperAdmin: true, user: { ...admin.user, role: 'SUPER_ADMIN' } };
  const req = body => new NextRequest('https://example.com/api/wallet/notifications',{method:'POST',headers:{origin:'https://example.com','content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await route({...admin,isCashier:true}).POST(req({cafeId:'cafe1'}))).status,403);
  assert.equal((await route(admin).POST(req({cafeId:'other',stampSuffix:'hi',rewardSuffix:'enjoy'}))).status,403);
  assert.equal((await route(admin).POST(req({cafeId:'cafe1',stampSuffix:'hi',rewardSuffix:'enjoy',stamps:999,rewardName:'Wrong'}))).status,400);
  assert.equal((await route(studio).POST(req({cafeId:'cafe1',stampSuffix:'',rewardSuffix:'',nearbyEnabled:true,nearbyMessage:'Store nearby',nearbyLatitude:null,nearbyLongitude:null}))).status,400);
  assert.equal((await route(studio).POST(req({cafeId:'cafe1',stampSuffix:'',rewardSuffix:'',nearbyEnabled:true,nearbyMessage:'Store nearby',nearbyLatitude:100,nearbyLongitude:29}))).status,400);
  assert.equal(saved,0);
  const response = await route(admin).POST(req({cafeId:'cafe1',stampSuffix:'hi',rewardSuffix:'enjoy'}));
  assert.equal(response.status,200); assert.equal(saved,1);
  const data=await response.json();assert.equal(data.rewardName,'Free Cookie');assert.equal(data.target,6);
 });

 test('start-over message preserves count, supports custom or blank text, and keeps reward readiness priority', () => {
  const text = loader()('lib/wallet/notification-text.ts');
  const settings = {stampSuffix:'Stamp earned!',rewardSuffix:'Enjoy!',resetSuffix:'Here we go again — 100% ready!'};
  assert.equal(text.walletProgressChangeMessage(false,'Free Cookie',settings,true),'Your loyalty progress is now %@. Here we go again — 100%% ready!');
  assert.equal(text.walletNotificationPreview('0/6',false,'Free Cookie',settings),'Your loyalty progress is now 0/6. Here we go again — 100% ready!');
  assert.equal(text.walletProgressChangeMessage(false,'Free Cookie',{...settings,resetSuffix:''},true),'Your loyalty progress is now %@.');
  assert.ok(text.walletProgressChangeMessage(true,'Free Cookie',settings,true).endsWith('Enjoy!'));
  assert.ok(!text.walletProgressChangeMessage(false,'Free Cookie',settings,true).includes('Stamp earned!'));
 });

test('wallet notification settings remain scoped to each business', async (t) => {
  const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.com';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'mock';
  t.after(() => {
    if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
    if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
  });
  const lib = loader({
    '../prisma': { prisma: { cafe: { findUnique: async () => ({ walletNotificationSettings: null }) } } },
    './campaign-access': { WALLET_CAMPAIGN_PILOT_CAFE_ID: 'pilot' },
    './updates': { passKey: id => id, walletRedis: () => ({
      get: async key => key.endsWith(':other')
        ? { stampSuffix: 'Our original thank-you', rewardSuffix: 'Our original reward note' }
        : null,
    }) },
  })('lib/wallet/notification-settings.ts');
  const settings = await lib.getWalletNotificationSettings('other');
  assert.equal(settings.stampSuffix, 'Our original thank-you');
  assert.equal(settings.rewardSuffix, 'Our original reward note');
  assert.equal(settings.resetSuffix, 'A fresh start towards your next reward ✨');
  assert.equal(await lib.getWalletNotificationSettings('unconfigured'), undefined);
  assert.equal((await lib.getWalletNotificationSettings('pilot')).resetSuffix, settings.resetSuffix);
});

test('business admins can edit nearby wording without changing branch configuration', async () => {
  const locations = [
    { name: 'Zeitoun', latitude: 30.0923331, longitude: 31.3081347, mapsUrl: 'https://maps.google.com', message: 'Old message' },
    { name: 'Other branch', latitude: 30.1, longitude: 31.2, message: 'Keep this' },
  ];
  let settings = { stampSuffix: 'Stamp', rewardSuffix: 'Reward', nearbyEnabled: true, nearbyMaxDistance: 150, nearbyLocations: locations };
  let refreshed = 0;
  function route(auth = admin) {
    return loader({
      '@/lib/require-auth': { requireAuth: async () => auth },
      '@/lib/require-active-cafe': { requireActiveCafe: async () => ({ allowed: true }) },
      '@/lib/prisma': { prisma: { cafe: {
        findFirst: async () => ({ rewardName: 'Reward', rewardTarget: 6, businessType: 'VAPE' }),
      } } },
      '@/lib/wallet/updates': { scheduleBusinessWalletUpdate: () => { refreshed++; } },
      '@/lib/wallet/notification-settings': {
        getWalletNotificationSettings: async () => settings,
        saveWalletNotificationSettings: async (_, value) => { settings = value; return true; },
      },
      '@/lib/wallet/google': { updateGoogleWalletClass: async () => { throw new Error('Apple message edits should not change Google settings'); } },
    })('app/api/wallet/notifications/route.ts');
  }
  const { mapsUrl, ...first } = locations[0];
  const edit = { ...first, index: 0, previousMessage: first.message, message: 'New message' };
  const patch = (body, origin = 'https://example.com') => new NextRequest('https://example.com/api/wallet/notifications', {
    method: 'PATCH', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const payload = { cafeId: 'cafe1', edits: [edit] };
  assert.equal((await route({ ...admin, isCashier: true }).PATCH(patch(payload))).status, 403);
  assert.equal((await route().PATCH(patch({ ...payload, cafeId: 'other' }))).status, 403);
  assert.equal((await route().PATCH(patch(payload, 'https://other.example'))).status, 403);
  assert.equal((await route().PATCH(patch({ ...payload, nearbyEnabled: false }))).status, 400);
  assert.equal((await route().PATCH(patch({ ...payload, edits: [{ ...edit, latitude: 30.5 }] }))).status, 409);
  assert.equal((await route().PATCH(patch({ ...payload, edits: [{ ...edit, message: "<script>" }] }))).status, 400);
  assert.equal((await route().PATCH(patch({ ...payload, edits: [{ ...edit, message: "x".repeat(17_000) }] }))).status, 413);
  assert.equal((await route().PATCH(patch(payload))).status, 200);
  assert.equal(refreshed, 1);
  assert.deepEqual(settings, {
    stampSuffix: 'Stamp', rewardSuffix: 'Reward', nearbyEnabled: true, nearbyMaxDistance: 150,
    nearbyLocations: [{ ...locations[0], message: 'New message' }, locations[1]],
  });
  assert.equal(settings.nearbyLocations[0].mapsUrl, mapsUrl);
  assert.equal((await route().PATCH(patch(payload))).status, 409);
  settings = { stampSuffix: '', rewardSuffix: '', nearbyEnabled: false, nearbyLatitude: 1, nearbyLongitude: 2, nearbyMessage: 'Earlier' };
  assert.equal((await route().PATCH(patch({ cafeId: 'cafe1', edits: [
    { index: 0, name: 'Main branch', latitude: 1, longitude: 2, previousMessage: 'Earlier', message: 'Edited' },
  ] }))).status, 200);
  assert.equal(settings.nearbyMessage, 'Edited');
  assert.equal(settings.nearbyLocations, undefined);
  assert.equal(settings.nearbyEnabled, false);
});

test('Rony owner can see and update the Zezinia pin independently of reviews', async () => {
  const cafe = { id: 'cafe1', slug: 'rony-el-soury', businessType: 'WOMENS_SALON', loyaltyMode: 'POINTS', rewardTarget: 6, rewardName: 'Gift' };
  const pin = { name: 'Zezinia', latitude: 31.2428322, longitude: 29.9667588, mapsUrl: 'https://maps.app.goo.gl/arCTdXuV8PtP3VgL6', message: 'Welcome' };
  let settings = { nearbyEnabled: true, nearbyLocations: [pin] };
  let refreshed = 0;
  const route = loader({
    '@/lib/require-auth': { requireAuth: async () => admin },
    '@/lib/require-active-cafe': { requireActiveCafe: async () => ({ allowed: true }) },
    '@/lib/prisma': { prisma: { cafe: { findFirst: async () => cafe } } },
    '@/lib/wallet/updates': { scheduleBusinessWalletUpdate: () => refreshed++ },
    '@/lib/wallet/google': {},
    '@/lib/wallet/notification-settings': {
      getWalletNotificationSettings: async () => settings,
      saveWalletNotificationSettings: async (_, next) => { settings = next; return true; },
    },
  })('app/api/wallet/notifications/route.ts');
  const url = 'https://example.com/api/wallet/notifications?cafeId=cafe1';
  const data = await (await route.GET(new NextRequest(url))).json();
  assert.equal(data.canEditPin, true);
  assert.equal(data.settings.nearbyLocations[0].mapsUrl, pin.mapsUrl);
  const mapsUrl = 'https://maps.google.com/?q=31.24,29.96';
  const edit = { ...pin, index: 0, previousUrl: pin.mapsUrl, previousMessage: pin.message, mapsUrl };
  const patch = () => route.PATCH(new NextRequest(url, { method: 'PATCH', headers: { origin: 'https://example.com' },
    body: JSON.stringify({ cafeId: cafe.id, edits: [edit] }) }));
  cafe.slug = 'other-salon';
  assert.equal((await patch()).status, 403);
  cafe.slug = 'rony-el-soury';
  assert.equal((await patch()).status, 200);
  assert.deepEqual(settings.nearbyLocations, [{ ...pin, mapsUrl, latitude: 31.24, longitude: 29.96 }]);
  assert.equal(refreshed, 1);
});
test('birthday windows respect Cairo midnight, year rollover and leap birthdays', () => {
  assert.equal(segments.daysUntilBirthday(new Date('2000-11-14'), new Date('2026-11-13T22:30:00Z'), 'Africa/Cairo'), 0);
  assert.equal(segments.daysUntilBirthday(new Date('2000-01-02'), new Date('2026-12-31T12:00:00Z'), 'Africa/Cairo'), 2);
  assert.equal(segments.daysUntilBirthday(new Date('2000-02-29'), new Date('2027-02-28T12:00:00Z'), 'Africa/Cairo'), 0);
  assert.equal(segments.daysUntilBirthday(new Date('2000-02-29'), new Date('2028-02-28T12:00:00Z'), 'Africa/Cairo'), 1);
});

test('only assigned Rony cashiers can prepare their own campaigns and cannot delete history', async () => {
  const cashier = { ...admin, isCashier:true, user:{id:'staff',role:'CASHIER',cashierLocationId:'branch'}, cafe:{slug:'rony-el-soury'} };
  const input = {action:'preview', cafeId:'cafe1', segment:'all', message:'كل سنة وإنتِ طيبة', customerIds:['one']};
  for (const auth of [{...cashier,cafe:{slug:'another'}},{...cashier,user:{...cashier.user,cashierLocationId:null}}]) {
    assert.equal((await routeFor(auth).POST(post(input))).status,403);
  }
  const route = routeFor(cashier, {'@/lib/wallet/campaigns':{
    walletAudience: async()=>({members:[{id:'one',offersStatus:'enabled',segments:['all']},{id:'two',offersStatus:'enabled',segments:['all']}]}),
    createCampaign:async data=>data
  }});
  assert.equal((await route.POST(post({...input,cafeId:'other'}))).status,403);
  assert.equal((await route.POST(post({...input,action:'delete'}))).status,403);
  const {campaign} = await (await route.POST(post(input))).json();
  assert.equal(campaign.createdBy,'staff');
  assert.deepEqual(campaign.recipients.map(r=>r.id),['one']);
});
