const session = require('express-session');
const db = require('./db');

class UnifiedSessionStore extends session.Store {
  constructor(options = {}) {
    super(options);
    this.ttlMs = options.ttlMs || 7 * 864e5;
  }

  async prune() {
    try {
      await db.execute('DELETE FROM sessions WHERE expired <= $1', [Date.now()]);
    } catch {}
  }

  get(sid, cb) {
    db.queryOne('SELECT sess, expired FROM sessions WHERE sid = $1', [sid])
      .then((row) => {
        if (!row) return cb(null, null);
        if (Number(row.expired) <= Date.now()) {
          return db.execute('DELETE FROM sessions WHERE sid = $1', [sid]).then(() => cb(null, null));
        }
        return cb(null, JSON.parse(row.sess));
      })
      .catch((err) => cb(err));
  }

  set(sid, sess, cb) {
    const maxAge = sess?.cookie?.maxAge;
    const expired = Date.now() + (typeof maxAge === 'number' ? maxAge : this.ttlMs);
    db.execute(
      'INSERT INTO sessions(sid, sess, expired) VALUES($1, $2, $3) ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expired = excluded.expired',
      [sid, JSON.stringify(sess), expired]
    )
      .then(() => cb && cb(null))
      .catch((err) => cb && cb(err));
  }

  destroy(sid, cb) {
    db.execute('DELETE FROM sessions WHERE sid = $1', [sid])
      .then(() => cb && cb(null))
      .catch((err) => cb && cb(err));
  }

  touch(sid, sess, cb) {
    this.set(sid, sess, cb);
  }
}

module.exports = UnifiedSessionStore;
