const { app } = require('../backend/server');
const db = require('../backend/database/db');
const { seed } = require('../backend/database/seed');

let readyPromise = null;

async function ensureReady() {
  await db.runMigrations();
  const row = await db.queryOne('SELECT COUNT(*) AS c FROM users');
  if (Number(row?.c || 0) === 0) {
    await seed();
  }
}

module.exports = async (req, res) => {
  if (!readyPromise) {
    readyPromise = ensureReady().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  await readyPromise;
  return app(req, res);
};
