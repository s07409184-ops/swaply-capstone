const db = require('../database/db');

async function runMaintenanceJobs() {
  const now = Date.now();
  await db.execute('DELETE FROM sessions WHERE expired <= $1', [now]);

  // Expire pending requests older than 14 days
  const cutoffIso = new Date(now - 14 * 864e5).toISOString();
  const stale = await db.query(
    "SELECT id, sender_id, listing_id FROM requests WHERE status = 'pending' AND created_at < $1",
    [cutoffIso]
  );
  for (const r of stale) {
    await db.execute("UPDATE requests SET status = 'expired', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [r.id]);
    await db.execute(
      'INSERT INTO notifications(user_id, title, description, notification_type, related_id) VALUES($1,$2,$3,$4,$5)',
      [r.sender_id, 'Request expired', 'Your pending request expired after 14 days without a response.', 'request_update', r.id]
    );
  }

  // Record analytics snapshot
  const [users, listings, activeListings, requests, completedTx, pendingReports] = await Promise.all([
    db.queryOne('SELECT COUNT(*) AS c FROM users'),
    db.queryOne('SELECT COUNT(*) AS c FROM listings'),
    db.queryOne("SELECT COUNT(*) AS c FROM listings WHERE status = 'active'"),
    db.queryOne('SELECT COUNT(*) AS c FROM requests'),
    db.queryOne("SELECT COUNT(*) AS c FROM transactions WHERE status = 'completed'"),
    db.queryOne("SELECT COUNT(*) AS c FROM reports WHERE status = 'pending'")
  ]);

  await db.execute(
    `INSERT INTO analytics_snapshots(total_users, total_listings, active_listings, total_requests, completed_transactions, pending_reports)
     VALUES($1,$2,$3,$4,$5,$6)`,
    [
      Number(users.c),
      Number(listings.c),
      Number(activeListings.c),
      Number(requests.c),
      Number(completedTx.c),
      Number(pendingReports.c)
    ]
  );

  return {
    expiredRequests: stale.length,
    snapshot: {
      totalUsers: Number(users.c),
      totalListings: Number(listings.c),
      activeListings: Number(activeListings.c),
      totalRequests: Number(requests.c),
      completedTransactions: Number(completedTx.c),
      pendingReports: Number(pendingReports.c)
    }
  };
}

function startScheduler(intervalMs = 30 * 60 * 1000) {
  const timer = setInterval(() => {
    runMaintenanceJobs().catch((err) => console.error('Background job error:', err.message));
  }, intervalMs);
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = { runMaintenanceJobs, startScheduler };
