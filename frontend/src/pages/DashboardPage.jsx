import { useEffect, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Title,
  Tooltip
} from 'chart.js';
import { apiRequest } from '../api/client';
import { PageHeading } from '../components/Layout';
import { useAuth } from '../context/AuthContext';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Title, Tooltip, Legend);

export function DashboardPage() {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState(null);
  const [reports, setReports] = useState([]);
  const [users, setUsers] = useState([]);
  const [notice, setNotice] = useState('');

  async function load() {
    try {
      const [a, r] = await Promise.all([apiRequest('/admin/analytics'), apiRequest('/admin/reports')]);
      setAnalytics(a);
      setReports(r.reports || []);
      if (user.role === 'admin') {
        const u = await apiRequest('/admin/users');
        setUsers(u.users || []);
      }
    } catch (err) {
      setNotice(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [user.role]);

  async function handleReport(id, status, deactivateListing = false) {
    await apiRequest(`/admin/reports/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status, deactivateListing })
    });
    load();
  }

  async function updateUserRole(id, role, is_active) {
    try {
      await apiRequest(`/admin/users/${id}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role, is_active })
      });
      load();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function runJobs() {
    const res = await apiRequest('/admin/jobs/run', { method: 'POST' });
    setNotice(`Background maintenance ran: ${res.expiredRequests} expired requests, snapshot saved.`);
    load();
  }

  if (!analytics) return <div className="loading-screen">Loading Analytics Dashboard...</div>;

  const categoryData = {
    labels: analytics.byCategory.map((c) => c.label),
    datasets: [
      {
        label: 'Listings by Category',
        data: analytics.byCategory.map((c) => c.count),
        backgroundColor: '#7F2DA4',
        borderRadius: 8
      }
    ]
  };

  const typeData = {
    labels: analytics.byType.map((t) => t.label.toUpperCase()),
    datasets: [
      {
        data: analytics.byType.map((t) => t.count),
        backgroundColor: ['#7F2DA4', '#B77BC9', '#26212A']
      }
    ]
  };

  return (
    <>
      <PageHeading
        title="Admin & Moderation Dashboard"
        desc={`Signed in as ${user.full_name} (${user.role.toUpperCase()}). Real-time marketplace metrics & moderation.`}
      />
      <section className="container">
        {notice && <div className="notice">{notice}</div>}

        <div className="toolbar">
          <div className="stats" style={{ flex: 1 }}>
            <div className="stat"><b>{analytics.totals.users}</b><span>Total Users</span></div>
            <div className="stat"><b>{analytics.totals.activeListings}</b><span>Active Listings</span></div>
            <div className="stat"><b>{analytics.totals.requests}</b><span>Total Requests</span></div>
            <div className="stat"><b>{analytics.totals.pendingReports}</b><span>Pending Reports</span></div>
          </div>
          {user.role === 'admin' && (
            <button type="button" onClick={runJobs}>Run Background Snapshot</button>
          )}
        </div>

        <div className="charts-grid">
          <div className="panel">
            <h3>Listings by Category</h3>
            <Bar data={categoryData} options={{ responsive: true, plugins: { legend: { display: false } } }} />
          </div>
          <div className="panel">
            <h3>Listings by Exchange Type</h3>
            <div style={{ maxWidth: 300, margin: 'auto' }}>
              <Doughnut data={typeData} options={{ responsive: true }} />
            </div>
          </div>
        </div>

        <div className="panel" style={{ marginBottom: 24 }}>
          <h3>Moderation Reports Queue</h3>
          {reports.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th><th>Reporter</th><th>Target</th><th>Reason</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id}>
                      <td>#{r.id}</td>
                      <td>{r.reporter_name}</td>
                      <td>{r.listing_name || r.reported_user_name || '—'}</td>
                      <td>{r.reason}</td>
                      <td><span className="badge">{r.status}</span></td>
                      <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {r.status === 'pending' && (
                          <>
                            <button type="button" className="secondary" onClick={() => handleReport(r.id, 'resolved', true)}>
                              Resolve &amp; Hide Item
                            </button>
                            <button type="button" className="ghost" onClick={() => handleReport(r.id, 'dismissed', false)}>
                              Dismiss
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">No moderation reports found.</p>
          )}
        </div>

        {user.role === 'admin' && (
          <div className="panel">
            <h3>User &amp; Role Management (Super Admin Only)</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Manage</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.id}</td>
                      <td>{u.full_name}</td>
                      <td>{u.email}</td>
                      <td><span className="badge">{u.role}</span></td>
                      <td>{u.is_active ? 'Active' : 'Suspended'}</td>
                      <td>
                        {u.id !== user.id && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <select
                              aria-label={`Change role for ${u.full_name}`}
                              value={u.role}
                              onChange={(e) => updateUserRole(u.id, e.target.value, u.is_active)}
                            >
                              <option value="user">user</option>
                              <option value="moderator">moderator</option>
                              <option value="admin">admin</option>
                            </select>
                            <button
                              type="button"
                              className={u.is_active ? 'danger' : 'secondary'}
                              onClick={() => updateUserRole(u.id, u.role, !u.is_active)}
                            >
                              {u.is_active ? 'Suspend' : 'Activate'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
