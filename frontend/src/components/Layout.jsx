import { useState } from 'react';
import { Link, Navigate, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, logout, unreadNotifs } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="navbar">
      <div className="container nav-inner">
        <Link className="logo" to="/">
          swap<span>ly.</span>
        </Link>
        <button
          className="mobile-toggle secondary"
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          ☰
        </button>
        <nav className={`nav-links ${menuOpen ? 'open' : ''}`} aria-label="Main navigation">
          <NavLink to="/" end onClick={() => setMenuOpen(false)}>Home</NavLink>
          <NavLink to="/explore" onClick={() => setMenuOpen(false)}>Explore</NavLink>
          <NavLink to="/how-it-works" onClick={() => setMenuOpen(false)}>How It Works</NavLink>
          <NavLink to="/about" onClick={() => setMenuOpen(false)}>About Us</NavLink>
          <NavLink to="/contact" onClick={() => setMenuOpen(false)}>Contact</NavLink>
          {user && (user.role === 'admin' || user.role === 'moderator') && (
            <NavLink to="/dashboard" onClick={() => setMenuOpen(false)}>Dashboard</NavLink>
          )}
        </nav>
        <div className="nav-actions">
          {user ? (
            <>
              <Link className="optional" to="/add-item" title="Add Item">+ List</Link>
              <Link className="optional" to="/wishlist" title="Wishlist" aria-label="Wishlist">♡</Link>
              <Link className="optional" to="/messages" title="Messages" aria-label="Messages">✉</Link>
              <Link className="optional" to="/notifications" title="Notifications" aria-label="Notifications">
                {unreadNotifs > 0 ? `♧ (${unreadNotifs})` : '♧'}
              </Link>
              <Link to="/profile">{user.full_name.split(' ')[0]}</Link>
              <button className="secondary" type="button" onClick={logout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login">Login</Link>
              <Link className="btn" to="/signup">Sign Up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="container">
        <div className="footer-grid">
          <div>
            <Link className="logo" to="/" style={{ color: 'white' }}>
              swap<span>ly.</span>
            </Link>
            <p>
              Give fashion a second life. Discover unique pre-loved pieces and make more sustainable choices with your community.
            </p>
          </div>
          <div>
            <b>Explore</b>
            <Link to="/explore">Marketplace</Link>
            <Link to="/how-it-works">How it works</Link>
            <Link to="/about">About us</Link>
          </div>
          <div>
            <b>Community</b>
            <Link to="/signup">Join Swaply</Link>
            <Link to="/faq">FAQs</Link>
            <Link to="/contact">Contact</Link>
          </div>
          <div>
            <b>Legal</b>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms &amp; Conditions</Link>
          </div>
        </div>
        <div className="footer-bottom">© 2026 Swaply. Made for a more circular fashion future.</div>
      </div>
    </footer>
  );
}

export function Layout({ children }) {
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Navbar />
      <main id="main-content">{children}</main>
      <Footer />
    </>
  );
}

export function PageHeading({ title, desc }) {
  return (
    <div className="page-heading container">
      <span className="eyebrow">SWAPLY COMMUNITY</span>
      <h1>{title}</h1>
      {desc && <p>{desc}</p>}
    </div>
  );
}

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="loading-screen">Loading Swaply...</div>;
  if (!user) return <Navigate to={`/login?redirect=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return children;
}

export function RoleRoute({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading-screen">Loading Swaply...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/access-denied" replace />;
  return children;
}
