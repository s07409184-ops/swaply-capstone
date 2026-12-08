require('dotenv').config();

const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { Server: SocketIOServer } = require('socket.io');
const swaggerUi = require('swagger-ui-express');
const cloudinary = require('cloudinary').v2;

const db = require('./database/db');
const UnifiedSessionStore = require('./database/sessionStore');
const { auth, requireRole } = require('./middleware/auth');
const { runMaintenanceJobs, startScheduler } = require('./jobs/scheduler');
const openApiSpec = require('./docs/openapi.json');
const { seed } = require('./database/seed');

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const uploadDir = path.join(__dirname, 'uploads');
const frontendDistDir = path.join(__dirname, '../frontend/dist');
if (!process.env.VERCEL) {
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
  } catch {
    // Ignore on read-only serverless filesystems
  }
}

// Cloudinary optional cloud storage
const useCloudinary = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET
);
if (useCloudinary) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });
}

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!MIME_EXT[file.mimetype]) {
      return cb(new Error('Only JPG, PNG, WebP, or GIF image files are allowed.'));
    }
    cb(null, true);
  }
});

async function saveUploadedImage(file) {
  if (!file) return null;
  if (useCloudinary) {
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'swaply', resource_type: 'image' },
        (err, result) => (err ? reject(err) : resolve(result.secure_url))
      );
      stream.end(file.buffer);
    });
  }
  if (process.env.VERCEL) {
    return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
  }
  const ext = MIME_EXT[file.mimetype] || '.jpg';
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  try {
    fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
    return `/uploads/${filename}`;
  } catch (err) {
    if (err && (err.code === 'EROFS' || err.code === 'EACCES' || err.code === 'ENOENT')) {
      return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    }
    throw err;
  }
}

// Strict CORS configuration
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
if (process.env.VERCEL_URL) allowedOrigins.push(`https://${process.env.VERCEL_URL}`);
if (process.env.VERCEL_PROJECT_PRODUCTION_URL) allowedOrigins.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);

const corsOptions = {
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin) || /\.vercel\.app$/i.test(origin)) return cb(null, true);
    return cb(new Error('Origin not allowed by CORS policy.'));
  },
  credentials: true
};

if (isProd) app.set('trust proxy', 1);

app.use(helmet({
  crossOriginResourcePolicy: false,
  contentSecurityPolicy: false
}));
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

const sessionMiddleware = session({
  name: 'swaply.sid',
  store: new UnifiedSessionStore(),
  secret: process.env.SESSION_SECRET || 'swaply-dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: isProd && process.env.CROSS_SITE_COOKIES === 'true' ? 'none' : 'lax',
    secure: isProd && process.env.COOKIE_SECURE !== 'false',
    maxAge: 7 * 864e5
  }
});

app.use(sessionMiddleware);
app.use('/uploads', express.static(uploadDir));

// Socket.IO for real-time notifications and chat
const io = new SocketIOServer(server, { cors: corsOptions });
io.engine.use(sessionMiddleware);
io.on('connection', (socket) => {
  const userId = socket.request?.session?.userId;
  if (userId) {
    socket.join(`user:${userId}`);
  }
});

function emitToUser(userId, event, payload) {
  io.to(`user:${userId}`).emit(event, payload);
}

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again shortly.' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please wait and try again.' }
});

// Helpers
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,30}$/;
const VALID_TYPES = new Set(['sale', 'swap', 'giveaway']);
const VALID_STATUSES = new Set(['active', 'reserved', 'completed', 'inactive', 'sold', 'swapped', 'given_away']);
const VALID_CONDITIONS = new Set(['New with Tags', 'Like New', 'Good', 'Fair']);
const VALID_ROLES = new Set(['user', 'moderator', 'admin']);
const TYPE_ALIASES = { 'for sale': 'sale', sale: 'sale', 'for swap': 'swap', swap: 'swap', 'give away': 'giveaway', giveaway: 'giveaway' };

function parseId(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function saveSession(req) {
  return new Promise((resolve, reject) => req.session.save((err) => (err ? reject(err) : resolve())));
}

async function generateUniqueUsername(fullName) {
  const base = (clean(fullName).toLowerCase().replace(/[^a-z0-9]+/g, '') || 'member').slice(0, 18);
  for (let i = 0; i < 10; i++) {
    const candidate = `${base}${crypto.randomInt(1000, 9999)}`;
    const exists = await db.queryOne('SELECT id FROM users WHERE LOWER(username) = $1', [candidate]);
    if (!exists) return candidate;
  }
  return `${base}${Date.now().toString().slice(-6)}`;
}

const publicUser = (id) =>
  db.queryOne(
    'SELECT id, full_name, username, email, role, is_active, profile_image, gender, bio, city, area, created_at FROM users WHERE id = $1',
    [id]
  );

const publicUserSummary = (id) =>
  db.queryOne(
    'SELECT id, full_name, username, role, profile_image, gender, bio, city, area, created_at FROM users WHERE id = $1',
    [id]
  );

async function createNotification(userId, title, description, type, relatedId) {
  const r = await db.execute(
    'INSERT INTO notifications(user_id, title, description, notification_type, related_id) VALUES($1,$2,$3,$4,$5)',
    [userId, title, description, type, relatedId]
  );
  emitToUser(userId, 'notification:new', {
    id: r.lastInsertRowid,
    title,
    description,
    notification_type: type,
    related_id: relatedId,
    is_read: 0
  });
}

// Health alias at /api/health as well as /api/v1/health
app.get('/api/health', ah(async (req, res) => {
  await db.queryOne('SELECT 1 AS ok');
  res.json({ ok: true, service: 'Swaply API v1', db: db.isPostgres ? 'postgresql' : 'sqlite', media: useCloudinary ? 'cloudinary' : 'local' });
}));

// ==================== API v1 ROUTER ====================
const v1 = express.Router();
let initPromise = null;
v1.use(ah(async (req, res, next) => {
  if (!initPromise) {
    initPromise = (async () => {
      await db.runMigrations();
      if (process.env.VERCEL) {
        const u = await db.queryOne('SELECT COUNT(*) AS c FROM users');
        if (Number(u?.c || 0) === 0) await seed();
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  next();
}));
v1.use(apiLimiter);
v1.get('/openapi.json', (req, res) => res.json(openApiSpec));
v1.get(['/docs', '/docs/'], (req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Swaply API v1 Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = () => {
      SwaggerUIBundle({ url: '/api/v1/openapi.json', dom_id: '#swagger-ui' });
    };
  </script>
</body>
</html>`);
});

v1.get('/health', ah(async (req, res) => {
  await db.queryOne('SELECT 1 AS ok');
  res.json({ ok: true, service: 'Swaply API v1', db: db.isPostgres ? 'postgresql' : 'sqlite', media: useCloudinary ? 'cloudinary' : 'local' });
}));

// ---- AUTH ----
v1.post('/auth/register', authLimiter, ah(async (req, res) => {
  const body = req.body || {};
  const fullName = clean(body.full_name);
  const email = clean(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirm_password === 'string' ? body.confirm_password : null;

  if (fullName.length < 2) return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (password.length < 8 || password.length > 128 || !password.trim()) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }
  if (confirmPassword !== null && password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
  if (existing) return res.status(409).json({ error: 'This email is already registered.' });

  const hash = await bcrypt.hash(password, 12);
  const username = await generateUniqueUsername(fullName);
  const result = await db.execute(
    "INSERT INTO users(full_name, username, email, password_hash, role) VALUES($1,$2,$3,$4,'user')",
    [fullName, username, email, hash]
  );

  req.session.userId = result.lastInsertRowid;
  await saveSession(req);
  res.status(201).json({ user: await publicUser(result.lastInsertRowid) });
}));

v1.post('/auth/login', authLimiter, ah(async (req, res) => {
  const body = req.body || {};
  const email = clean(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (!password) return res.status(400).json({ error: 'Password is required.' });

  const user = await db.queryOne('SELECT * FROM users WHERE LOWER(email) = $1', [email]);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'This account has been suspended.' });
  }

  req.session.cookie.maxAge = body.remember === true || body.remember === 'on' || body.remember === 'true'
    ? 30 * 864e5
    : 7 * 864e5;
  req.session.userId = user.id;
  await saveSession(req);
  res.json({ user: await publicUser(user.id) });
}));

v1.post('/auth/logout', (req, res) => {
  req.session.destroy((err) => {
    res.clearCookie('swaply.sid');
    if (err) return res.status(500).json({ error: 'Could not log out cleanly.' });
    res.json({ ok: true });
  });
});

v1.get('/auth/me', ah(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Not logged in' });
  const user = await publicUser(req.session.userId);
  if (!user || !user.is_active) {
    return req.session.destroy(() => {
      res.clearCookie('swaply.sid');
      res.status(401).json({ error: 'Not logged in' });
    });
  }
  res.json({ user });
}));

v1.post('/auth/forgot-password', authLimiter, (req, res) => {
  const email = clean((req.body || {}).email).toLowerCase();
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  res.json({
    ok: true,
    message: 'If this email is registered and email delivery is configured, reset instructions will be sent.'
  });
});

// ---- USERS ----
v1.put('/users/profile', auth, upload.single('profile_image'), ah(async (req, res) => {
  const body = req.body || {};
  const current = await db.queryOne('SELECT * FROM users WHERE id = $1', [req.user.id]);

  const fullName = body.full_name !== undefined ? clean(body.full_name) : current.full_name;
  if (fullName.length < 2) return res.status(400).json({ error: 'Full name must be at least 2 characters.' });

  let username = current.username;
  if (body.username !== undefined) {
    const candidate = clean(body.username).toLowerCase();
    if (!USERNAME_RE.test(candidate)) {
      return res.status(400).json({ error: 'Username must be 3-30 characters (letters, numbers, _, ., -).' });
    }
    const taken = await db.queryOne('SELECT id FROM users WHERE LOWER(username) = $1 AND id != $2', [candidate, current.id]);
    if (taken) return res.status(409).json({ error: 'This username is already taken.' });
    username = candidate;
  }

  const gender = body.gender !== undefined ? clean(body.gender) : current.gender;
  const bio = body.bio !== undefined ? clean(body.bio) : current.bio;
  const city = body.city !== undefined ? clean(body.city) : current.city;
  const area = body.area !== undefined ? clean(body.area) : current.area;
  const profileImage = req.file ? await saveUploadedImage(req.file) : current.profile_image;

  await db.execute(
    `UPDATE users SET full_name = $1, username = $2, gender = $3, bio = $4, city = $5, area = $6, profile_image = $7, updated_at = CURRENT_TIMESTAMP WHERE id = $8`,
    [fullName, username, gender || null, bio || null, city || null, area || null, profileImage, current.id]
  );
  res.json({ user: await publicUser(current.id) });
}));

v1.get('/users/:id/reviews', ah(async (req, res) => {
  const userId = parseId(req.params.id);
  if (!userId) return res.status(400).json({ error: 'Invalid user ID.' });

  const reviews = await db.query(`
    SELECT r.*, u.full_name AS reviewer, u.profile_image AS reviewer_image, l.name AS listing_name
    FROM reviews r
    JOIN users u ON u.id = r.reviewer_id
    LEFT JOIN transactions t ON t.id = r.transaction_id
    LEFT JOIN listings l ON l.id = t.listing_id
    WHERE r.reviewed_user_id = $1
    ORDER BY r.created_at DESC
  `, [userId]);

  res.json({ reviews });
}));

v1.get('/users/:id', ah(async (req, res) => {
  const userId = parseId(req.params.id);
  if (!userId) return res.status(400).json({ error: 'Invalid user ID.' });

  const user = await publicUserSummary(userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const listings = await db.query(`
    SELECT l.*, u.full_name AS seller, u.username AS seller_username
    FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.user_id = $1 AND l.status = 'active'
    ORDER BY l.created_at DESC
  `, [user.id]);

  const rating = await db.queryOne(
    'SELECT COALESCE(ROUND(AVG(rating), 1), 0) AS rating, COUNT(*) AS reviews FROM reviews WHERE reviewed_user_id = $1',
    [user.id]
  );

  res.json({ user, listings, rating: { rating: Number(rating.rating), reviews: Number(rating.reviews) } });
}));

// ---- LISTINGS ----
v1.get('/listings', ah(async (req, res) => {
  const { search, category, type, size, condition, minPrice, maxPrice, sort = 'new', page = 1, limit = 12, user_id, mine, status } = req.query;

  const where = [];
  const args = [];
  const addParam = (val) => {
    args.push(val);
    return `$${args.length}`;
  };

  if (mine === '1' || mine === 'true') {
    if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please log in to view your wardrobe.' });
    where.push(`l.user_id = ${addParam(req.session.userId)}`);
    if (status && status !== 'all') where.push(`l.status = ${addParam(status)}`);
  } else {
    const targetStatus = status && VALID_STATUSES.has(status) ? status : 'active';
    where.push(`l.status = ${addParam(targetStatus)}`);
    if (user_id) {
      const uid = parseId(user_id);
      if (uid) where.push(`l.user_id = ${addParam(uid)}`);
    }
  }

  if (search && clean(search)) {
    const p = addParam(`%${clean(search).toLowerCase()}%`);
    where.push(`(LOWER(l.name) LIKE ${p} OR LOWER(COALESCE(l.brand,'')) LIKE ${p} OR LOWER(COALESCE(l.category,'')) LIKE ${p} OR LOWER(COALESCE(l.description,'')) LIKE ${p})`);
  }
  if (category && category !== 'All') {
    where.push(`LOWER(COALESCE(l.category,'')) LIKE ${addParam(`%${clean(category).toLowerCase()}%`)}`);
  }
  if (type && type !== 'All') {
    const normalizedType = TYPE_ALIASES[clean(type).toLowerCase()] || clean(type).toLowerCase();
    where.push(`l.listing_type = ${addParam(normalizedType)}`);
  }
  if (size && size !== 'All') {
    where.push(`LOWER(COALESCE(l.size,'')) = ${addParam(clean(size).toLowerCase())}`);
  }
  if (condition && condition !== 'All') {
    where.push(`l.condition = ${addParam(clean(condition))}`);
  }
  if (minPrice !== undefined && minPrice !== '' && !Number.isNaN(Number(minPrice))) {
    where.push(`l.price >= ${addParam(Number(minPrice))}`);
  }
  if (maxPrice !== undefined && maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
    where.push(`(l.price IS NULL OR l.price <= ${addParam(Number(maxPrice))})`);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await db.queryOne(`SELECT COUNT(*) AS total FROM listings l ${whereClause}`, args);
  const total = Number(totalRow.total);

  const orderMap = {
    old: 'l.created_at ASC, l.id ASC',
    low: 'COALESCE(l.price, 0) ASC, l.id DESC',
    high: 'COALESCE(l.price, 0) DESC, l.id DESC'
  };
  const orderBy = orderMap[sort] || 'l.created_at DESC, l.id DESC';
  const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const limitParam = addParam(safeLimit);
  const offsetParam = addParam(offset);

  const listings = await db.query(`
    SELECT l.*, u.full_name AS seller, u.username AS seller_username, u.city AS seller_city
    FROM listings l
    JOIN users u ON u.id = l.user_id
    ${whereClause}
    ORDER BY ${orderBy}
    LIMIT ${limitParam} OFFSET ${offsetParam}
  `, args);

  res.json({
    listings,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1)
    }
  });
}));

v1.get('/listings/:id', ah(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid listing ID.' });

  const listing = await db.queryOne(`
    SELECT l.*, u.full_name AS seller, u.id AS seller_id, u.username AS seller_username,
           u.profile_image AS seller_image, u.city AS seller_city, u.area AS seller_area
    FROM listings l JOIN users u ON u.id = l.user_id WHERE l.id = $1
  `, [id]);

  if (!listing) return res.status(404).json({ error: 'Listing not found.' });
  res.json({ listing });
}));

v1.post('/listings', auth, upload.single('image'), ah(async (req, res) => {
  const b = req.body || {};
  const name = clean(b.name);
  const listingType = TYPE_ALIASES[clean(b.listing_type).toLowerCase()] || clean(b.listing_type).toLowerCase();
  const size = clean(b.size);
  const condition = VALID_CONDITIONS.has(clean(b.condition)) ? clean(b.condition) : 'Good';

  if (name.length < 2) return res.status(400).json({ error: 'Item name is required (at least 2 characters).' });
  if (!VALID_TYPES.has(listingType)) return res.status(400).json({ error: 'Listing type must be sale, swap, or giveaway.' });
  if (!size) return res.status(400).json({ error: 'Item size is required.' });

  let price = null;
  if (listingType === 'sale') {
    const parsedPrice = Number(b.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      return res.status(400).json({ error: 'Please enter a valid price greater than 0.' });
    }
    price = parsedPrice;
  }

  const imagePath = req.file ? await saveUploadedImage(req.file) : null;
  const result = await db.execute(
    `INSERT INTO listings(user_id, name, description, category, subcategory, brand, size, color, gender, condition, listing_type, price, city, area, image_path)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      req.user.id, name, clean(b.description), clean(b.category) || 'Women', clean(b.subcategory),
      clean(b.brand), size, clean(b.color), clean(b.gender), condition, listingType, price,
      clean(b.city), clean(b.area), imagePath
    ]
  );

  const listing = await db.queryOne(
    'SELECT l.*, u.full_name AS seller, u.username AS seller_username FROM listings l JOIN users u ON u.id = l.user_id WHERE l.id = $1',
    [result.lastInsertRowid]
  );
  res.status(201).json({ listing });
}));

v1.put('/listings/:id', auth, upload.single('image'), ah(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid listing ID.' });

  const existing = await db.queryOne('SELECT * FROM listings WHERE id = $1', [id]);
  if (!existing) return res.status(404).json({ error: 'Listing not found.' });
  if (existing.user_id !== req.user.id && req.user.role === 'user') {
    return res.status(403).json({ error: 'You can only edit your own listings.' });
  }

  const b = req.body || {};
  const name = b.name !== undefined ? clean(b.name) : existing.name;
  if (name.length < 2) return res.status(400).json({ error: 'Item name must be at least 2 characters.' });

  const listingType = b.listing_type !== undefined
    ? (TYPE_ALIASES[clean(b.listing_type).toLowerCase()] || clean(b.listing_type).toLowerCase())
    : existing.listing_type;
  if (!VALID_TYPES.has(listingType)) return res.status(400).json({ error: 'Invalid listing type.' });

  let price = existing.price;
  if (listingType === 'sale') {
    const candidatePrice = b.price !== undefined ? Number(b.price) : Number(existing.price);
    if (!Number.isFinite(candidatePrice) || candidatePrice <= 0) {
      return res.status(400).json({ error: 'Sale listings require a valid price greater than 0.' });
    }
    price = candidatePrice;
  } else {
    price = null;
  }

  const status = b.status !== undefined ? clean(b.status) : existing.status;
  if (!VALID_STATUSES.has(status)) return res.status(400).json({ error: 'Invalid listing status.' });

  const imagePath = req.file ? await saveUploadedImage(req.file) : existing.image_path;
  await db.execute(
    `UPDATE listings SET name = $1, description = $2, category = $3, brand = $4, size = $5, condition = $6,
     listing_type = $7, price = $8, status = $9, city = $10, area = $11, image_path = $12, updated_at = CURRENT_TIMESTAMP
     WHERE id = $13`,
    [
      name,
      b.description !== undefined ? clean(b.description) : existing.description,
      b.category !== undefined ? clean(b.category) : existing.category,
      b.brand !== undefined ? clean(b.brand) : existing.brand,
      b.size !== undefined ? clean(b.size) : existing.size,
      b.condition !== undefined && VALID_CONDITIONS.has(clean(b.condition)) ? clean(b.condition) : existing.condition,
      listingType, price, status,
      b.city !== undefined ? clean(b.city) : existing.city,
      b.area !== undefined ? clean(b.area) : existing.area,
      imagePath, existing.id
    ]
  );
  res.json({ ok: true, listing: await db.queryOne('SELECT * FROM listings WHERE id = $1', [existing.id]) });
}));

v1.delete('/listings/:id', auth, ah(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid listing ID.' });

  const existing = await db.queryOne('SELECT * FROM listings WHERE id = $1', [id]);
  if (!existing) return res.status(404).json({ error: 'Listing not found.' });
  if (existing.user_id !== req.user.id && req.user.role === 'user') {
    return res.status(403).json({ error: 'You can only delete your own listings.' });
  }

  const linkedTx = await db.queryOne('SELECT id FROM transactions WHERE listing_id = $1 LIMIT 1', [existing.id]);
  if (linkedTx) {
    return res.status(409).json({ error: 'Cannot delete an item with transaction history. Change its status to inactive instead.' });
  }

  await db.withTransaction(async (tx) => {
    await tx.execute('DELETE FROM wishlist WHERE listing_id = $1', [existing.id]);
    await tx.execute('DELETE FROM requests WHERE listing_id = $1', [existing.id]);
    await tx.execute('UPDATE requests SET offered_listing_id = NULL WHERE offered_listing_id = $1', [existing.id]);
    await tx.execute('UPDATE conversations SET listing_id = NULL WHERE listing_id = $1', [existing.id]);
    await tx.execute('UPDATE reports SET listing_id = NULL WHERE listing_id = $1', [existing.id]);
    await tx.execute('DELETE FROM listings WHERE id = $1', [existing.id]);
  });

  res.json({ ok: true });
}));

// ---- WISHLIST ----
v1.get('/wishlist', auth, ah(async (req, res) => {
  const items = await db.query(`
    SELECT l.*, u.full_name AS seller, u.username AS seller_username, w.created_at AS saved_at
    FROM wishlist w JOIN listings l ON l.id = w.listing_id JOIN users u ON u.id = l.user_id
    WHERE w.user_id = $1 ORDER BY w.created_at DESC
  `, [req.user.id]);
  res.json({ items });
}));

v1.post('/wishlist/:listingId', auth, ah(async (req, res) => {
  const listingId = parseId(req.params.listingId);
  if (!listingId) return res.status(400).json({ error: 'Invalid listing ID.' });

  const listing = await db.queryOne('SELECT id FROM listings WHERE id = $1', [listingId]);
  if (!listing) return res.status(404).json({ error: 'Listing not found.' });

  const exists = await db.queryOne('SELECT id FROM wishlist WHERE user_id = $1 AND listing_id = $2', [req.user.id, listingId]);
  if (exists) return res.status(409).json({ error: 'This item is already in your wishlist.' });

  await db.execute('INSERT INTO wishlist(user_id, listing_id) VALUES($1, $2)', [req.user.id, listingId]);
  res.status(201).json({ ok: true });
}));

v1.delete('/wishlist/:listingId', auth, ah(async (req, res) => {
  const listingId = parseId(req.params.listingId);
  if (!listingId) return res.status(400).json({ error: 'Invalid listing ID.' });
  await db.execute('DELETE FROM wishlist WHERE user_id = $1 AND listing_id = $2', [req.user.id, listingId]);
  res.json({ ok: true });
}));

// ---- REQUESTS ----
v1.post('/requests', auth, ah(async (req, res) => {
  const b = req.body || {};
  const listingId = parseId(b.listing_id);
  if (!listingId) return res.status(400).json({ error: 'A valid listing is required.' });

  const listing = await db.queryOne("SELECT * FROM listings WHERE id = $1 AND status = 'active'", [listingId]);
  if (!listing) return res.status(404).json({ error: 'This item is unavailable.' });
  if (listing.user_id === req.user.id) return res.status(400).json({ error: 'You cannot request your own listing.' });

  const dup = await db.queryOne("SELECT id FROM requests WHERE sender_id = $1 AND listing_id = $2 AND status = 'pending'", [req.user.id, listing.id]);
  if (dup) return res.status(409).json({ error: 'You already have a pending request for this item.' });

  let offeredListingId = null;
  if (b.offered_listing_id !== undefined && b.offered_listing_id !== null && b.offered_listing_id !== '') {
    offeredListingId = parseId(b.offered_listing_id);
    if (!offeredListingId) return res.status(400).json({ error: 'Invalid offered item selection.' });
    const offered = await db.queryOne("SELECT id FROM listings WHERE id = $1 AND user_id = $2 AND status = 'active'", [offeredListingId, req.user.id]);
    if (!offered) return res.status(400).json({ error: 'Offered swap item must be one of your active listings.' });
  }

  const requestType = clean(b.request_type) || (listing.listing_type === 'sale' ? 'purchase' : listing.listing_type);
  const r = await db.execute(
    'INSERT INTO requests(sender_id, receiver_id, listing_id, offered_listing_id, request_type, message) VALUES($1,$2,$3,$4,$5,$6)',
    [req.user.id, listing.user_id, listing.id, offeredListingId, requestType, clean(b.message)]
  );

  await createNotification(listing.user_id, 'New request', `Someone requested "${listing.name}"`, requestType, r.lastInsertRowid);
  res.status(201).json({ request: { id: r.lastInsertRowid } });
}));

v1.get('/requests', auth, ah(async (req, res) => {
  const requests = await db.query(`
    SELECT r.*, l.name AS item_name, l.image_path AS item_image, l.price AS item_price, l.listing_type,
           s.full_name AS sender, s.username AS sender_username,
           rv.full_name AS receiver, rv.username AS receiver_username,
           ol.name AS offered_item_name, ol.image_path AS offered_item_image
    FROM requests r
    JOIN listings l ON l.id = r.listing_id
    JOIN users s ON s.id = r.sender_id
    JOIN users rv ON rv.id = r.receiver_id
    LEFT JOIN listings ol ON ol.id = r.offered_listing_id
    WHERE r.sender_id = $1 OR r.receiver_id = $1
    ORDER BY r.created_at DESC, r.id DESC
  `, [req.user.id]);
  res.json({ requests });
}));

async function handleRequestDecision(req, res, targetStatus) {
  const requestId = parseId(req.params.id);
  if (!requestId) return res.status(400).json({ error: 'Invalid request ID.' });

  const r = await db.queryOne('SELECT * FROM requests WHERE id = $1', [requestId]);
  if (!r) return res.status(404).json({ error: 'Request not found.' });
  if (r.receiver_id !== req.user.id) return res.status(403).json({ error: 'Only the item owner can respond to this request.' });
  if (r.status !== 'pending') return res.status(409).json({ error: 'This request has already been processed.' });

  if (targetStatus === 'accepted') {
    const listing = await db.queryOne('SELECT * FROM listings WHERE id = $1', [r.listing_id]);
    if (!listing || listing.status !== 'active') return res.status(409).json({ error: 'This item is no longer active.' });

    const transactionId = await db.withTransaction(async (tx) => {
      await tx.execute("UPDATE requests SET status = 'accepted', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [r.id]);
      await tx.execute("UPDATE listings SET status = 'reserved', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [listing.id]);
      const others = await tx.query("SELECT id, sender_id FROM requests WHERE listing_id = $1 AND id != $2 AND status = 'pending'", [listing.id, r.id]);
      if (others.length) {
        await tx.execute("UPDATE requests SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE listing_id = $1 AND id != $2 AND status = 'pending'", [listing.id, r.id]);
        for (const o of others) {
          await tx.execute('INSERT INTO notifications(user_id, title, description, notification_type, related_id) VALUES($1,$2,$3,$4,$5)',
            [o.sender_id, 'Request closed', `Another request for "${listing.name}" was accepted.`, 'request_update', o.id]);
        }
      }
      const tr = await tx.execute(
        'INSERT INTO transactions(request_id, buyer_or_sender_id, other_user_id, listing_id, transaction_type) VALUES($1,$2,$3,$4,$5)',
        [r.id, r.sender_id, r.receiver_id, r.listing_id, r.request_type || listing.listing_type]
      );
      return tr.lastInsertRowid;
    });

    await createNotification(r.sender_id, 'Request accepted', `Your request for "${listing.name}" was accepted!`, 'request_update', r.id);
    return res.json({ ok: true, transactionId });
  }

  await db.execute('UPDATE requests SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [targetStatus, r.id]);
  await createNotification(r.sender_id, `Request ${targetStatus}`, `Your request was ${targetStatus}.`, 'request_update', r.id);
  res.json({ ok: true });
}

v1.put('/requests/:id/accept', auth, ah((req, res) => handleRequestDecision(req, res, 'accepted')));
v1.put('/requests/:id/reject', auth, ah((req, res) => handleRequestDecision(req, res, 'rejected')));
v1.put('/requests/:id/cancel', auth, ah(async (req, res) => {
  const requestId = parseId(req.params.id);
  if (!requestId) return res.status(400).json({ error: 'Invalid request ID.' });

  const r = await db.queryOne('SELECT * FROM requests WHERE id = $1', [requestId]);
  if (!r) return res.status(404).json({ error: 'Request not found.' });
  if (r.sender_id !== req.user.id) return res.status(403).json({ error: 'You can only cancel your own requests.' });
  if (r.status !== 'pending') return res.status(409).json({ error: 'Only pending requests can be cancelled.' });

  await db.execute("UPDATE requests SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [r.id]);
  res.json({ ok: true });
}));

// ---- TRANSACTIONS ----
const TX_SELECT = `
  SELECT t.*, l.name AS item_name, l.image_path AS item_image, l.price AS item_price, l.listing_type,
         u1.full_name AS buyer_or_sender_name, u2.full_name AS other_user_name,
         CASE WHEN EXISTS(SELECT 1 FROM reviews rv WHERE rv.transaction_id = t.id AND rv.reviewer_id = $1) THEN 1 ELSE 0 END AS has_reviewed
  FROM transactions t
  LEFT JOIN listings l ON l.id = t.listing_id
  JOIN users u1 ON u1.id = t.buyer_or_sender_id
  JOIN users u2 ON u2.id = t.other_user_id
`;

v1.get('/transactions', auth, ah(async (req, res) => {
  const transactions = await db.query(
    `${TX_SELECT} WHERE t.buyer_or_sender_id = $1 OR t.other_user_id = $1 ORDER BY t.created_at DESC, t.id DESC`,
    [req.user.id]
  );
  res.json({ transactions });
}));

v1.get('/transactions/:id', auth, ah(async (req, res) => {
  const txId = parseId(req.params.id);
  if (!txId) return res.status(400).json({ error: 'Invalid transaction ID.' });

  const transaction = await db.queryOne(
    `${TX_SELECT} WHERE t.id = $2 AND (t.buyer_or_sender_id = $1 OR t.other_user_id = $1)`,
    [req.user.id, txId]
  );
  if (!transaction) return res.status(404).json({ error: 'Transaction not found.' });
  res.json({ transaction });
}));

v1.put('/transactions/:id/complete', auth, ah(async (req, res) => {
  const txId = parseId(req.params.id);
  if (!txId) return res.status(400).json({ error: 'Invalid transaction ID.' });

  const t = await db.queryOne(
    'SELECT * FROM transactions WHERE id = $1 AND (buyer_or_sender_id = $2 OR other_user_id = $2)',
    [txId, req.user.id]
  );
  if (!t) return res.status(404).json({ error: 'Transaction not found.' });
  if (t.status === 'completed') return res.status(409).json({ error: 'Transaction is already completed.' });

  const otherId = t.buyer_or_sender_id === req.user.id ? t.other_user_id : t.buyer_or_sender_id;
  await db.withTransaction(async (tx) => {
    await tx.execute("UPDATE transactions SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = $1", [t.id]);
    if (t.listing_id) await tx.execute("UPDATE listings SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [t.listing_id]);
  });

  await createNotification(otherId, 'Transaction completed', 'An exchange was marked as completed. You can now leave a review!', 'transaction', t.id);
  res.json({ ok: true });
}));

// ---- NOTIFICATIONS ----
v1.get('/notifications', auth, ah(async (req, res) => {
  const notifications = await db.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC', [req.user.id]);
  res.json({ notifications, unreadCount: notifications.filter((n) => !n.is_read).length });
}));

v1.put('/notifications/read-all', auth, ah(async (req, res) => {
  await db.execute('UPDATE notifications SET is_read = 1 WHERE user_id = $1', [req.user.id]);
  res.json({ ok: true });
}));

v1.put('/notifications/:id/read', auth, ah(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid notification ID.' });
  const info = await db.execute('UPDATE notifications SET is_read = 1 WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (!info.changes) return res.status(404).json({ error: 'Notification not found.' });
  res.json({ ok: true });
}));

// ---- CONVERSATIONS & REAL-TIME MESSAGES ----
v1.get('/conversations', auth, ah(async (req, res) => {
  const conversations = await db.query(`
    SELECT c.*,
           CASE WHEN c.user_one_id = $1 THEN u2.id ELSE u1.id END AS other_user_id,
           CASE WHEN c.user_one_id = $1 THEN u2.full_name ELSE u1.full_name END AS other_user_name,
           CASE WHEN c.user_one_id = $1 THEN u2.profile_image ELSE u1.profile_image END AS other_user_image,
           l.name AS listing_name, l.image_path AS listing_image,
           (SELECT m.message_text FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
           (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message_at,
           (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != $1 AND m.is_read = 0) AS unread_count
    FROM conversations c
    JOIN users u1 ON u1.id = c.user_one_id
    JOIN users u2 ON u2.id = c.user_two_id
    LEFT JOIN listings l ON l.id = c.listing_id
    WHERE c.user_one_id = $1 OR c.user_two_id = $1
    ORDER BY COALESCE((SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1), c.created_at) DESC, c.id DESC
  `, [req.user.id]);
  res.json({ conversations });
}));

v1.post('/conversations', auth, ah(async (req, res) => {
  const otherId = parseId((req.body || {}).user_id);
  if (!otherId) return res.status(400).json({ error: 'A valid recipient user ID is required.' });
  if (otherId === req.user.id) return res.status(400).json({ error: 'You cannot start a conversation with yourself.' });

  const otherUser = await db.queryOne('SELECT id FROM users WHERE id = $1', [otherId]);
  if (!otherUser) return res.status(404).json({ error: 'Recipient user not found.' });

  let listingId = null;
  if (req.body.listing_id !== undefined && req.body.listing_id !== null && req.body.listing_id !== '') {
    listingId = parseId(req.body.listing_id);
    if (!listingId) return res.status(400).json({ error: 'Invalid listing ID.' });
    const listing = await db.queryOne('SELECT id FROM listings WHERE id = $1', [listingId]);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
  }

  const a = Math.min(otherId, req.user.id);
  const b = Math.max(otherId, req.user.id);
  let convo = listingId === null
    ? await db.queryOne('SELECT * FROM conversations WHERE user_one_id = $1 AND user_two_id = $2 AND listing_id IS NULL', [a, b])
    : await db.queryOne('SELECT * FROM conversations WHERE user_one_id = $1 AND user_two_id = $2 AND listing_id = $3', [a, b, listingId]);

  if (!convo) {
    const info = await db.execute('INSERT INTO conversations(user_one_id, user_two_id, listing_id) VALUES($1,$2,$3)', [a, b, listingId]);
    convo = await db.queryOne('SELECT * FROM conversations WHERE id = $1', [info.lastInsertRowid]);
  }
  res.json({ conversation: convo });
}));

v1.get('/conversations/:id/messages', auth, ah(async (req, res) => {
  const convoId = parseId(req.params.id);
  if (!convoId) return res.status(400).json({ error: 'Invalid conversation ID.' });

  const convo = await db.queryOne('SELECT * FROM conversations WHERE id = $1', [convoId]);
  if (!convo) return res.status(404).json({ error: 'Conversation not found.' });
  if (convo.user_one_id !== req.user.id && convo.user_two_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  await db.execute('UPDATE messages SET is_read = 1 WHERE conversation_id = $1 AND sender_id != $2 AND is_read = 0', [convo.id, req.user.id]);
  const messages = await db.query(
    'SELECT m.*, u.full_name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.conversation_id = $1 ORDER BY m.created_at ASC, m.id ASC',
    [convo.id]
  );
  res.json({ messages });
}));

v1.post('/conversations/:id/messages', auth, ah(async (req, res) => {
  const convoId = parseId(req.params.id);
  if (!convoId) return res.status(400).json({ error: 'Invalid conversation ID.' });

  const convo = await db.queryOne('SELECT * FROM conversations WHERE id = $1', [convoId]);
  if (!convo) return res.status(404).json({ error: 'Conversation not found.' });
  if (convo.user_one_id !== req.user.id && convo.user_two_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const msg = clean((req.body || {}).message_text);
  if (!msg) return res.status(400).json({ error: 'Message cannot be empty.' });

  const otherId = convo.user_one_id === req.user.id ? convo.user_two_id : convo.user_one_id;
  const r = await db.execute('INSERT INTO messages(conversation_id, sender_id, message_text) VALUES($1,$2,$3)', [convo.id, req.user.id, msg]);
  const created = await db.queryOne(
    'SELECT m.*, u.full_name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = $1',
    [r.lastInsertRowid]
  );

  emitToUser(otherId, 'message:new', { conversationId: convo.id, message: created });
  await createNotification(otherId, 'New message', msg.slice(0, 90), 'message', convo.id);
  res.status(201).json({ id: r.lastInsertRowid, message: created });
}));

// ---- REVIEWS, REPORTS, CONTACT ----
v1.post('/reviews', auth, ah(async (req, res) => {
  const b = req.body || {};
  const txId = parseId(b.transaction_id);
  const rating = Number(b.rating);
  const comment = clean(b.comment);

  if (!txId) return res.status(400).json({ error: 'Valid transaction ID is required.' });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be a whole number between 1 and 5.' });
  }

  const tx = await db.queryOne(
    "SELECT * FROM transactions WHERE id = $1 AND status = 'completed' AND (buyer_or_sender_id = $2 OR other_user_id = $2)",
    [txId, req.user.id]
  );
  if (!tx) return res.status(403).json({ error: 'Only participants in completed transactions can leave a review.' });

  const expectedReviewedId = tx.buyer_or_sender_id === req.user.id ? tx.other_user_id : tx.buyer_or_sender_id;
  if (b.reviewed_user_id !== undefined && parseId(b.reviewed_user_id) !== expectedReviewedId) {
    return res.status(400).json({ error: 'Invalid reviewed user for this transaction.' });
  }

  const existing = await db.queryOne('SELECT id FROM reviews WHERE transaction_id = $1 AND reviewer_id = $2', [tx.id, req.user.id]);
  if (existing) return res.status(409).json({ error: 'You have already reviewed this transaction.' });

  await db.execute(
    'INSERT INTO reviews(transaction_id, reviewer_id, reviewed_user_id, rating, comment) VALUES($1,$2,$3,$4,$5)',
    [tx.id, req.user.id, expectedReviewedId, rating, comment]
  );
  await createNotification(expectedReviewedId, 'New review', `You received a ${rating}-star review.`, 'review', tx.id);
  res.status(201).json({ ok: true });
}));

v1.post('/reports', auth, ah(async (req, res) => {
  const b = req.body || {};
  const reason = clean(b.reason);
  const listingId = b.listing_id ? parseId(b.listing_id) : null;
  const reportedUserId = b.reported_user_id ? parseId(b.reported_user_id) : null;

  if (!reason) return res.status(400).json({ error: 'Please select a reason for your report.' });
  if (!listingId && !reportedUserId) return res.status(400).json({ error: 'Please provide a valid Listing ID or User ID.' });

  if (listingId) {
    const l = await db.queryOne('SELECT id FROM listings WHERE id = $1', [listingId]);
    if (!l) return res.status(404).json({ error: 'Reported listing was not found.' });
  }
  if (reportedUserId) {
    if (reportedUserId === req.user.id) return res.status(400).json({ error: 'You cannot report your own account.' });
    const u = await db.queryOne('SELECT id FROM users WHERE id = $1', [reportedUserId]);
    if (!u) return res.status(404).json({ error: 'Reported user was not found.' });
  }

  await db.execute(
    'INSERT INTO reports(reporter_id, reported_user_id, listing_id, reason, description) VALUES($1,$2,$3,$4,$5)',
    [req.user.id, reportedUserId, listingId, reason, clean(b.description)]
  );
  res.status(201).json({ ok: true });
}));

v1.post('/contact', ah(async (req, res) => {
  const b = req.body || {};
  const name = clean(b.name);
  const email = clean(b.email).toLowerCase();
  const message = clean(b.message);

  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (message.length < 5) return res.status(400).json({ error: 'Please enter a message (at least 5 characters).' });

  await db.execute('INSERT INTO contact_messages(name, email, subject, message) VALUES($1,$2,$3,$4)', [name, email, clean(b.subject), message]);
  res.status(201).json({ ok: true });
}));

// ---- ADMIN & MODERATOR RBAC ROUTES ----
v1.get('/admin/analytics', auth, requireRole('moderator', 'admin'), ah(async (req, res) => {
  const [usersCount, listingsCount, activeCount, requestsCount, txCount, pendingReportsCount, byCategory, byType, byRole, snapshots] = await Promise.all([
    db.queryOne('SELECT COUNT(*) AS c FROM users'),
    db.queryOne('SELECT COUNT(*) AS c FROM listings'),
    db.queryOne("SELECT COUNT(*) AS c FROM listings WHERE status = 'active'"),
    db.queryOne('SELECT COUNT(*) AS c FROM requests'),
    db.queryOne("SELECT COUNT(*) AS c FROM transactions WHERE status = 'completed'"),
    db.queryOne("SELECT COUNT(*) AS c FROM reports WHERE status = 'pending'"),
    db.query("SELECT COALESCE(NULLIF(category,''), 'Other') AS label, COUNT(*) AS count FROM listings GROUP BY COALESCE(NULLIF(category,''), 'Other') ORDER BY count DESC"),
    db.query('SELECT listing_type AS label, COUNT(*) AS count FROM listings GROUP BY listing_type'),
    db.query('SELECT role AS label, COUNT(*) AS count FROM users GROUP BY role'),
    db.query('SELECT * FROM analytics_snapshots ORDER BY id DESC LIMIT 10')
  ]);

  res.json({
    totals: {
      users: Number(usersCount.c),
      listings: Number(listingsCount.c),
      activeListings: Number(activeCount.c),
      requests: Number(requestsCount.c),
      completedTransactions: Number(txCount.c),
      pendingReports: Number(pendingReportsCount.c)
    },
    byCategory: byCategory.map((r) => ({ label: r.label, count: Number(r.count) })),
    byType: byType.map((r) => ({ label: r.label, count: Number(r.count) })),
    byRole: byRole.map((r) => ({ label: r.label, count: Number(r.count) })),
    snapshots: snapshots.reverse()
  });
}));

v1.get('/admin/reports', auth, requireRole('moderator', 'admin'), ah(async (req, res) => {
  const reports = await db.query(`
    SELECT r.*, rep.full_name AS reporter_name, l.name AS listing_name, l.status AS listing_status,
           ru.full_name AS reported_user_name
    FROM reports r
    JOIN users rep ON rep.id = r.reporter_id
    LEFT JOIN listings l ON l.id = r.listing_id
    LEFT JOIN users ru ON ru.id = r.reported_user_id
    ORDER BY r.created_at DESC, r.id DESC
  `);
  res.json({ reports });
}));

v1.put('/admin/reports/:id', auth, requireRole('moderator', 'admin'), ah(async (req, res) => {
  const reportId = parseId(req.params.id);
  if (!reportId) return res.status(400).json({ error: 'Invalid report ID.' });

  const report = await db.queryOne('SELECT * FROM reports WHERE id = $1', [reportId]);
  if (!report) return res.status(404).json({ error: 'Report not found.' });

  const status = clean((req.body || {}).status);
  if (!['resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Status must be resolved or dismissed.' });
  }

  await db.withTransaction(async (tx) => {
    await tx.execute('UPDATE reports SET status = $1, reviewed_by = $2 WHERE id = $3', [status, req.user.id, report.id]);
    if (req.body.deactivateListing && report.listing_id) {
      await tx.execute("UPDATE listings SET status = 'inactive', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [report.listing_id]);
    }
  });

  res.json({ ok: true });
}));

v1.get('/admin/users', auth, requireRole('admin'), ah(async (req, res) => {
  const users = await db.query(
    'SELECT id, full_name, username, email, role, is_active, city, created_at FROM users ORDER BY id ASC'
  );
  res.json({ users });
}));

v1.put('/admin/users/:id/role', auth, requireRole('admin'), ah(async (req, res) => {
  const targetId = parseId(req.params.id);
  if (!targetId) return res.status(400).json({ error: 'Invalid user ID.' });
  if (targetId === req.user.id) return res.status(400).json({ error: 'You cannot change your own role or status.' });

  const user = await db.queryOne('SELECT id, role, is_active FROM users WHERE id = $1', [targetId]);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const b = req.body || {};
  const role = b.role !== undefined ? clean(b.role) : user.role;
  if (!VALID_ROLES.has(role)) return res.status(400).json({ error: 'Role must be user, moderator, or admin.' });

  const isActive = b.is_active !== undefined ? (b.is_active ? 1 : 0) : user.is_active;
  await db.execute('UPDATE users SET role = $1, is_active = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3', [role, isActive, user.id]);
  res.json({ ok: true, user: await publicUser(user.id) });
}));

v1.post('/admin/jobs/run', auth, requireRole('admin'), ah(async (req, res) => {
  const summary = await runMaintenanceJobs();
  res.json({ ok: true, ...summary });
}));

v1.use((req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use('/api/v1', v1);

// Serve built React frontend in production/unified mode
if (fs.existsSync(frontendDistDir)) {
  app.use(express.static(frontendDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
}

// Centralized error handler
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Uploaded image must be 5 MB or smaller.' });
    return res.status(400).json({ error: err.message || 'File upload failed.' });
  }
  if (err.message === 'Origin not allowed by CORS policy.') {
    return res.status(403).json({ error: err.message });
  }
  console.error(err);
  res.status(err.status || 400).json({ error: err.message || 'Request failed.' });
});

if (require.main === module) {
  (async () => {
    await db.runMigrations();
    startScheduler();
    server.listen(PORT, () => {
      console.log(`Swaply Capstone API v1 running on http://localhost:${PORT}`);
      console.log(`Swagger Docs: http://localhost:${PORT}/api/v1/docs`);
    });
  })().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

app.app = app;
app.server = server;
app.io = io;
module.exports = app;
