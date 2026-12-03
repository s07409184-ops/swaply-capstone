import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { PageHeading } from '../components/Layout';
import { useAuth } from '../context/AuthContext';

export function AboutPage() {
  return (
    <>
      <PageHeading title="About Swaply" desc="A community where fashion finds a second life." />
      <section className="container detail-grid">
        <div className="detail-image">
          <img src="https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=700&q=80" alt="Fashion community" />
        </div>
        <div>
          <span className="eyebrow">OUR STORY</span>
          <h2 style={{ font: "700 34px 'Playfair Display'" }}>A better story for the clothes we love.</h2>
          <p className="lead">Many great clothes spend their lives unworn. Swaply makes it easier to pass them on, find something special, and keep fashion in circulation.</p>
          <p className="lead">We believe style should be accessible and that community can make sustainable choices simple.</p>
        </div>
      </section>
      <section className="section container">
        <h2>Our Mission</h2>
        <div className="steps">
          {[
            ['♻', 'Sustainability', 'Reduce clothing waste and extend the life of fashion.'],
            ['♡', 'Community', 'Connect people through sharing and exchange.'],
            ['✧', 'Affordability', 'Make great style more accessible to everyone.']
          ].map(([icon, title, desc]) => (
            <div className="info-card" key={title}>
              <div className="icon">{icon}</div>
              <h3>{title}</h3>
              <p>{desc}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="container">
        <div className="cta">
          <div><h2>Be part of the change.</h2><p>One item, one exchange, one better choice at a time.</p></div>
          <Link className="btn" to="/signup">Join our community</Link>
        </div>
      </section>
    </>
  );
}

export function HowItWorksPage() {
  return (
    <>
      <PageHeading title="How Swaply Works" desc="Four simple ways to make your wardrobe work harder." />
      <section className="container section">
        <div className="steps">
          {[
            ['01', 'List your item', 'Create an account, add clear photos and details, then publish your item.'],
            ['02', 'Explore the marketplace', 'Search and filter items by category, size, condition and listing type.'],
            ['03', 'Choose how to exchange', 'Send a purchase request, offer a swap, or request a free item.'],
            ['04', 'Connect and arrange', 'Wait for approval, message the other member and coordinate handover.']
          ].map(([step, title, desc]) => (
            <div className="info-card" key={step}>
              <span className="eyebrow">STEP {step}</span>
              <h3>{title}</h3>
              <p>{desc}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function FaqPage() {
  return (
    <>
      <PageHeading title="Frequently Asked Questions" />
      <section className="container section">
        {[
          ['Is Swaply free?', 'Browsing and creating an account are free.'],
          ['How do swaps work?', 'Choose a swap listing, select an item from your wardrobe and send a request.'],
          ['Who arranges delivery?', 'Members coordinate the final handover themselves.'],
          ['Can I cancel a request?', 'Pending requests can be cancelled from My Requests.']
        ].map(([q, a]) => (
          <details className="accordion" key={q}><summary>{q}</summary><p>{a}</p></details>
        ))}
      </section>
    </>
  );
}

export function LegalPage({ kind }) {
  const isPrivacy = kind === 'privacy';
  return (
    <>
      <PageHeading title={isPrivacy ? 'Privacy Policy' : 'Terms & Conditions'} />
      <section className="container section">
        <div className="panel">
          <h2>{isPrivacy ? 'Information and privacy' : 'Using Swaply responsibly'}</h2>
          <p className="lead">
            {isPrivacy
              ? 'Swaply uses account information to operate the marketplace, support member communication, protect the community and improve the service.'
              : 'By using Swaply, members agree to provide accurate listing information, communicate respectfully, and arrange exchanges responsibly.'}
          </p>
        </div>
      </section>
    </>
  );
}

export function ReportPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [type, setType] = useState(params.get('type') === 'User' ? 'User' : 'Item');
  const [targetId, setTargetId] = useState(params.get('id') || '');
  const [reason, setReason] = useState('Inappropriate Content');
  const [description, setDescription] = useState('');
  const [notice, setNotice] = useState({ type: '', text: '' });

  async function onSubmit(e) {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    try {
      await apiRequest('/reports', {
        method: 'POST',
        body: JSON.stringify({
          listing_id: type === 'Item' ? Number(targetId) : null,
          reported_user_id: type === 'User' ? Number(targetId) : null,
          reason,
          description
        })
      });
      setNotice({ type: 'success', text: 'Thank you. Your report has been submitted.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  return (
    <>
      <PageHeading title="Report an Item or User" />
      <section className="container section">
        {!user ? (
          <div className="panel" style={{ textAlign: 'center', maxWidth: 520, margin: 'auto' }}>
            <p className="muted">Please log in to submit a report.</p>
            <Link className="btn" to="/login">Login</Link>
          </div>
        ) : (
          <form className="form-card" style={{ maxWidth: 560, margin: 'auto' }} onSubmit={onSubmit}>
            {notice.text && <div className={`notice ${notice.type}`}>{notice.text}</div>}
            <div className="field">
              <label>Report Type</label>
              <select value={type} onChange={(e) => setType(e.target.value)}><option>Item</option><option>User</option></select>
            </div>
            <div className="field">
              <label>Listing or User ID</label>
              <input type="number" min="1" required value={targetId} onChange={(e) => setTargetId(e.target.value)} />
            </div>
            <div className="field">
              <label>Reason</label>
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                <option>Inappropriate Content</option><option>Misleading Information</option><option>Fake Listing</option><option>Spam</option><option>Suspicious Activity</option><option>Other</option>
              </select>
            </div>
            <div className="field"><label>Additional details</label><textarea value={description} onChange={(e) => setDescription(e.target.value)} /></div>
            <button type="submit">Submit Report</button>
          </form>
        )}
      </section>
    </>
  );
}

export function StatusPage({ code }) {
  return (
    <>
      <PageHeading title={code === '404' ? 'Page Not Found' : 'Access Denied'} />
      <section className="container section">
        <div className="empty">
          <h1 style={{ font: "700 70px 'Playfair Display'", color: 'var(--purple)' }}>{code}</h1>
          <h2>{code === '404' ? 'We could not find that page.' : 'You do not have permission to view this page.'}</h2>
          <Link className="btn" to="/">Back to Home</Link>{' '}
          <Link className="btn secondary" to="/explore">Explore Items</Link>
        </div>
      </section>
    </>
  );
}
