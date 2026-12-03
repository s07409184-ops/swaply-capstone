const db = require('../database/db');

async function auth(req, res, next) {
  try {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'Please log in to continue.' });
    }
    const user = await db.queryOne(
      'SELECT id, full_name, username, email, role, is_active, profile_image, city, area FROM users WHERE id = $1',
      [req.session.userId]
    );
    if (!user) {
      return req.session.destroy(() => {
        res.status(401).json({ error: 'Your session is no longer valid. Please log in again.' });
      });
    }
    if (!user.is_active) {
      return req.session.destroy(() => {
        res.status(403).json({ error: 'Your account has been suspended. Contact an administrator.' });
      });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Please log in to continue.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

module.exports = { auth, requireRole };
