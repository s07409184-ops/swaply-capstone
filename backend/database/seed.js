require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

async function seed() {
  await db.runMigrations();
  const hash = await bcrypt.hash('Swaply123!', 10);

  async function ensureUser(fullName, username, email, role, city, area, bio) {
    const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(email) = $1', [email.toLowerCase()]);
    if (existing) return existing.id;
    const res = await db.execute(
      'INSERT INTO users(full_name, username, email, password_hash, role, city, area, bio) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [fullName, username, email.toLowerCase(), hash, role, city, area, bio]
    );
    return res.lastInsertRowid;
  }

  const adminId = await ensureUser('Swaply Admin', 'swaplyadmin', 'admin@swaply.com', 'admin', 'Cairo', 'New Cairo', 'Platform administrator.');
  const modId = await ensureUser('Swaply Moderator', 'swaplymod', 'mod@swaply.com', 'moderator', 'Cairo', 'Zamalek', 'Community safety & moderation.');
  const demoId = await ensureUser('Swaply Demo', 'swaplydemo', 'demo@swaply.com', 'user', 'Cairo', 'Maadi', 'Curating pre-loved wardrobe favorites.');
  const mariamId = await ensureUser('Mariam Hassan', 'mariamhassan', 'mariam@swaply.com', 'user', 'Cairo', 'Zamalek', 'Passing on gently worn pieces.');
  const omarId = await ensureUser('Omar Khaled', 'omarkhaled', 'omar@swaply.com', 'user', 'Giza', 'Dokki', 'Into vintage jackets and sustainable swaps.');

  const countRow = await db.queryOne('SELECT COUNT(*) AS count FROM listings');
  if (Number(countRow.count) === 0) {
    const seedImg = (f) => `/uploads/seed/${f}`;
    const items = [
      [mariamId, 'Classic Beige Trench Coat', 'Women', 'Zara', 'M', 'Like New', 'sale', 850, 'Cairo', 'Zamalek', seedImg('trench-coat.jpg'), 'Timeless beige trench coat, worn twice and kept in great condition.'],
      [omarId, 'Vintage Denim Jacket', 'Men', 'Levi’s', 'L', 'Good', 'swap', null, 'Giza', 'Dokki', seedImg('denim-jacket.jpg'), 'Classic washed denim jacket with sturdy stitching, open to casual swaps.'],
      [mariamId, 'Leather Shoulder Bag', 'Bags', 'Mango', 'One Size', 'Like New', 'sale', 500, 'Cairo', 'Zamalek', seedImg('leather-bag.jpg'), 'Structured everyday shoulder bag with clean interior and gold clasp.'],
      [mariamId, 'White Everyday Sneakers', 'Shoes', 'Nike', '38', 'Good', 'giveaway', null, 'Cairo', 'Maadi', seedImg('white-sneakers.jpg'), 'Comfortable low-top sneakers with plenty of wear left. Free to pick up.'],
      [mariamId, 'Minimal Gold Earrings', 'Accessories', 'Accessorize', 'One Size', 'New with Tags', 'sale', 180, 'Cairo', 'New Cairo', seedImg('gold-earrings.jpg'), 'Brand new minimal hoop earrings, never worn, still on original card.'],
      [demoId, 'Floral Summer Dress', 'Women', 'H&M', 'S', 'Like New', 'swap', null, 'Cairo', 'Maadi', seedImg('floral-dress.jpg'), 'Breezy midi floral dress ideal for warm days. Looking to swap for tops or bags.'],
      [omarId, 'Classic Black Blazer', 'Men', 'Massimo Dutti', 'M', 'Good', 'sale', 700, 'Giza', 'Mohandessin', seedImg('black-blazer.jpg'), 'Tailored black blazer suitable for work or smart casual evenings.'],
      [demoId, 'Canvas Tote Bag', 'Bags', 'Local Brand', 'One Size', 'Fair', 'giveaway', null, 'Cairo', 'Maadi', seedImg('canvas-tote.jpg'), 'Roomy everyday canvas tote bag, freshly washed and ready for reuse.'],
      [mariamId, 'Oversized Knit Cardigan', 'Women', 'Pull&Bear', 'M', 'Like New', 'sale', 420, 'Cairo', 'Heliopolis', seedImg('knit-cardigan.jpg'), 'Soft cream knit piece ready for cozy layering.'],
      [omarId, 'Navy Button-Down Shirt', 'Men', 'Zara', 'L', 'Like New', 'swap', null, 'Cairo', 'Maadi', seedImg('linen-shirt.jpg'), 'Breathable navy button-down shirt, worn once. Open to swapping for size L shirts.'],
      [mariamId, 'Brown Leather Ankle Boots', 'Shoes', 'Stradivarius', '39', 'Good', 'sale', 650, 'Cairo', 'Zamalek', seedImg('suede-boots.jpg'), 'Warm brown leather ankle boots with natural creasing and clean soles.'],
      [demoId, 'Tortoiseshell Sunglasses', 'Accessories', 'Aldo', 'One Size', 'Like New', 'giveaway', null, 'Cairo', 'Maadi', seedImg('sunglasses.jpg'), 'Classic retro frame sunglasses in great pre-loved condition.']
    ];

    await db.withTransaction(async (tx) => {
      for (const x of items) {
        await tx.execute(
          `INSERT INTO listings(user_id, name, category, brand, size, condition, listing_type, price, city, area, image_path, description)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          x
        );
      }
    });
  }

  // Seed initial report & analytics snapshot for Dashboard demo
  const reportCount = await db.queryOne('SELECT COUNT(*) AS count FROM reports');
  if (Number(reportCount.count) === 0) {
    const firstListing = await db.queryOne('SELECT id FROM listings ORDER BY id ASC LIMIT 1');
    if (firstListing) {
      await db.execute(
        'INSERT INTO reports(reporter_id, listing_id, reason, description) VALUES($1,$2,$3,$4)',
        [demoId, firstListing.id, 'Misleading Information', 'Sample moderation report for Admin/Moderator review.']
      );
    }
  }

  const snapCount = await db.queryOne('SELECT COUNT(*) AS count FROM analytics_snapshots');
  if (Number(snapCount.count) === 0) {
    await db.execute(
      'INSERT INTO analytics_snapshots(total_users, total_listings, active_listings, total_requests, completed_transactions, pending_reports) VALUES($1,$2,$3,$4,$5,$6)',
      [5, 12, 12, 0, 0, 1]
    );
  }

  console.log('Seed complete:');
  console.log('  Admin:     admin@swaply.com / Swaply123!');
  console.log('  Moderator: mod@swaply.com   / Swaply123!');
  console.log('  User:      demo@swaply.com  / Swaply123!');
}

if (require.main === module) {
  seed()
    .then(() => db.close())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seed };
