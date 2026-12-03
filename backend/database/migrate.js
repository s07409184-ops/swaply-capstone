require('dotenv').config();
const db = require('./db');

(async () => {
  await db.runMigrations();
  console.log(`Migrations applied successfully (${db.isPostgres ? 'PostgreSQL' : 'SQLite'}).`);
  await db.close();
})();
