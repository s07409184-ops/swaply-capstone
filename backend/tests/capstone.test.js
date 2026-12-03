const test = require('node:test');
const assert = require('node:assert');

const { server } = require('../server');
const db = require('../database/db');

let base;
const stamp = Date.now();
const cleanupUserIds = [];

function makeAgent() {
  let cookie = '';
  async function call(method, url, body) {
    const isForm = body instanceof FormData;
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (!isForm && body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${url}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body)
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, body: json };
  }
  return {
    get: (u) => call('GET', u),
    post: (u, b) => call('POST', u, b),
    put: (u, b) => call('PUT', u, b),
    del: (u) => call('DELETE', u)
  };
}

let adminAgent, modAgent, userA, userB;
let listingSaleId, listingSwapId, reqId, txId, convoId;

test.before(async () => {
  await db.runMigrations();
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;

  adminAgent = makeAgent();
  modAgent = makeAgent();
  userA = makeAgent();
  userB = makeAgent();

  const reg = async (agent, name, email) => {
    const r = await agent.post('/api/v1/auth/register', {
      full_name: name,
      email,
      password: 'Password123!'
    });
    assert.strictEqual(r.status, 201);
    cleanupUserIds.push(r.body.user.id);
    return r.body.user;
  };

  const uAdmin = await reg(adminAgent, 'Cap Admin', `cap_admin_${stamp}@test.com`);
  const uMod = await reg(modAgent, 'Cap Mod', `cap_mod_${stamp}@test.com`);
  await db.execute("UPDATE users SET role = 'admin' WHERE id = $1", [uAdmin.id]);
  await db.execute("UPDATE users SET role = 'moderator' WHERE id = $1", [uMod.id]);

  userA.user = await reg(userA, 'Cap Seller', `cap_a_${stamp}@test.com`);
  userB.user = await reg(userB, 'Cap Buyer', `cap_b_${stamp}@test.com`);
});

test.after(async () => {
  try {
    if (cleanupUserIds.length) {
      const ids = cleanupUserIds.join(',');
      await db.execute(`DELETE FROM reports WHERE reporter_id IN (${ids}) OR reported_user_id IN (${ids})`);
      await db.execute(`DELETE FROM reviews WHERE reviewer_id IN (${ids}) OR reviewed_user_id IN (${ids})`);
      await db.execute(`DELETE FROM transactions WHERE buyer_or_sender_id IN (${ids}) OR other_user_id IN (${ids})`);
      await db.execute(`DELETE FROM notifications WHERE user_id IN (${ids})`);
      await db.execute(`DELETE FROM messages WHERE sender_id IN (${ids})`);
      await db.execute(`DELETE FROM conversations WHERE user_one_id IN (${ids}) OR user_two_id IN (${ids})`);
      await db.execute(`DELETE FROM requests WHERE sender_id IN (${ids}) OR receiver_id IN (${ids})`);
      await db.execute(`DELETE FROM wishlist WHERE user_id IN (${ids})`);
      await db.execute(`DELETE FROM listings WHERE user_id IN (${ids})`);
      await db.execute(`DELETE FROM users WHERE id IN (${ids})`);
    }
  } catch {}
  server.close();
  await db.close();
});

test('1. Health endpoint returns ok', async () => {
  const r = await makeAgent().get('/api/v1/health');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.ok, true);
});

test('2. Swagger OpenAPI docs endpoint responds', async () => {
  const res = await fetch(`${base}/api/v1/docs/`);
  assert.strictEqual(res.status, 200);
});

test('3. Register rejects invalid name, email, short password, mismatch', async () => {
  const ag = makeAgent();
  assert.strictEqual((await ag.post('/api/v1/auth/register', { full_name: 'A', email: 'bad', password: '123' })).status, 400);
  assert.strictEqual((await ag.post('/api/v1/auth/register', { full_name: 'Valid Name', email: 'valid@test.com', password: 'Password123', confirm_password: 'Diff' })).status, 400);
});

test('4. Register prevents duplicate email', async () => {
  const r = await makeAgent().post('/api/v1/auth/register', {
    full_name: 'Dup',
    email: userA.user.email.toUpperCase(),
    password: 'Password123!'
  });
  assert.strictEqual(r.status, 409);
});

test('5. Login rejects invalid credentials & accepts valid credentials', async () => {
  const ag = makeAgent();
  assert.strictEqual((await ag.post('/api/v1/auth/login', { email: userA.user.email, password: 'WrongPassword' })).status, 401);
  const ok = await ag.post('/api/v1/auth/login', { email: userA.user.email, password: 'Password123!' });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.body.user.role, 'user');
});

test('6. Logout destroys session and /auth/me returns 401', async () => {
  const ag = makeAgent();
  await ag.post('/api/v1/auth/login', { email: userA.user.email, password: 'Password123!' });
  assert.strictEqual((await ag.get('/api/v1/auth/me')).status, 200);
  assert.strictEqual((await ag.post('/api/v1/auth/logout', {})).status, 200);
  assert.strictEqual((await ag.get('/api/v1/auth/me')).status, 401);
});

test('7. RBAC: Standard user is blocked (403) from /admin/analytics & /admin/users', async () => {
  assert.strictEqual((await userA.get('/api/v1/admin/analytics')).status, 403);
  assert.strictEqual((await userA.get('/api/v1/admin/users')).status, 403);
});

test('8. RBAC: Moderator can access /admin/analytics & /admin/reports, blocked from /admin/users', async () => {
  assert.strictEqual((await modAgent.get('/api/v1/admin/analytics')).status, 200);
  assert.strictEqual((await modAgent.get('/api/v1/admin/reports')).status, 200);
  assert.strictEqual((await modAgent.get('/api/v1/admin/users')).status, 403);
});

test('9. RBAC: Admin can access /admin/users and run background maintenance job', async () => {
  const u = await adminAgent.get('/api/v1/admin/users');
  assert.strictEqual(u.status, 200);
  assert.ok(u.body.users.length >= 4);
  const j = await adminAgent.post('/api/v1/admin/jobs/run', {});
  assert.strictEqual(j.status, 200);
  assert.strictEqual(j.body.ok, true);
});

test('10. Profile update validates and saves city & bio', async () => {
  const r = await userA.put('/api/v1/users/profile', { full_name: 'Cap Seller Updated', city: 'Cairo', bio: 'Verified seller' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.user.city, 'Cairo');
});

test('11. Create sale listing validates price and persists', async () => {
  assert.strictEqual((await userA.post('/api/v1/listings', { name: 'Bad', listing_type: 'sale', price: 0, size: 'M' })).status, 400);
  const r = await userA.post('/api/v1/listings', {
    name: 'Vintage Wool Coat',
    category: 'Women',
    brand: 'Zara',
    size: 'M',
    condition: 'Like New',
    listing_type: 'sale',
    price: 600
  });
  assert.strictEqual(r.status, 201);
  listingSaleId = r.body.listing.id;
});

test('12. Create swap listing succeeds', async () => {
  const r = await userB.post('/api/v1/listings', {
    name: 'Denim Tote',
    category: 'Bags',
    size: 'One Size',
    listing_type: 'swap'
  });
  assert.strictEqual(r.status, 201);
  listingSwapId = r.body.listing.id;
});

test('13. Listings endpoint supports server-side pagination & filtering', async () => {
  const r = await userB.get('/api/v1/listings?search=Wool&category=Women&page=1&limit=5');
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.pagination.total >= 1);
  assert.ok(r.body.listings.some((x) => x.id === listingSaleId));
});

test('14. Non-owner cannot edit or delete another user listing', async () => {
  assert.strictEqual((await userB.put(`/api/v1/listings/${listingSaleId}`, { name: 'Hack' })).status, 403);
  assert.strictEqual((await userB.del(`/api/v1/listings/${listingSaleId}`)).status, 403);
});

test('15. Wishlist add, duplicate 409, list, and delete', async () => {
  assert.strictEqual((await userB.post(`/api/v1/wishlist/${listingSaleId}`, {})).status, 201);
  assert.strictEqual((await userB.post(`/api/v1/wishlist/${listingSaleId}`, {})).status, 409);
  const w = await userB.get('/api/v1/wishlist');
  assert.ok(w.body.items.some((i) => i.id === listingSaleId));
  assert.strictEqual((await userB.del(`/api/v1/wishlist/${listingSaleId}`)).status, 200);
});

test('16. Request creation, duplicate block, and acceptance flow', async () => {
  const r = await userB.post('/api/v1/requests', { listing_id: listingSaleId, message: 'Interested!' });
  assert.strictEqual(r.status, 201);
  reqId = r.body.request.id;
  assert.strictEqual((await userB.post('/api/v1/requests', { listing_id: listingSaleId })).status, 409);

  const acc = await userA.put(`/api/v1/requests/${reqId}/accept`, {});
  assert.strictEqual(acc.status, 200);
  txId = acc.body.transactionId;
});

test('17. Transaction completion and review submission', async () => {
  assert.strictEqual((await userB.post('/api/v1/reviews', { transaction_id: txId, rating: 5 })).status, 403);
  assert.strictEqual((await userA.put(`/api/v1/transactions/${txId}/complete`, {})).status, 200);
  assert.strictEqual((await userB.post('/api/v1/reviews', { transaction_id: txId, rating: 5, comment: 'Smooth!' })).status, 201);
});

test('18. Conversations and real-time messages flow', async () => {
  const c = await userB.post('/api/v1/conversations', { user_id: userA.user.id, listing_id: listingSaleId });
  assert.strictEqual(c.status, 200);
  convoId = c.body.conversation.id;
  const m = await userB.post(`/api/v1/conversations/${convoId}/messages`, { message_text: 'Hi there!' });
  assert.strictEqual(m.status, 201);
  const list = await userA.get(`/api/v1/conversations/${convoId}/messages`);
  assert.strictEqual(list.status, 200);
  assert.strictEqual(list.body.messages.length, 1);
});

test('19. Notifications list and mark all read', async () => {
  const n = await userA.get('/api/v1/notifications');
  assert.strictEqual(n.status, 200);
  assert.ok(n.body.unreadCount >= 1);
  assert.strictEqual((await userA.put('/api/v1/notifications/read-all', {})).status, 200);
});

test('20. Report submission and Moderator resolution', async () => {
  const rep = await userB.post('/api/v1/reports', { listing_id: listingSwapId, reason: 'Other', description: 'Test mod' });
  assert.strictEqual(rep.status, 201);
  const all = await modAgent.get('/api/v1/admin/reports');
  const target = all.body.reports.find((x) => x.listing_id === listingSwapId);
  assert.ok(target);
  const res = await modAgent.put(`/api/v1/admin/reports/${target.id}`, { status: 'dismissed' });
  assert.strictEqual(res.status, 200);
});

test('21. Contact endpoint validates and stores message', async () => {
  assert.strictEqual((await makeAgent().post('/api/v1/contact', { name: 'X', email: 'bad', message: 'hi' })).status, 400);
  assert.strictEqual((await makeAgent().post('/api/v1/contact', { name: 'Nour', email: 'nour@test.com', message: 'Hello Swaply!' })).status, 201);
});
