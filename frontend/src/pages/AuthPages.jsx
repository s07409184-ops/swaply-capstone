import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!EMAIL_RE.test(email.trim())) return setError('Please enter a valid email address.');
    if (!password) return setError('Password is required.');
    try {
      await login({ email: email.trim(), password, remember });
      const redirect = params.get('redirect');
      navigate(redirect && redirect.startsWith('/') ? redirect : '/');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="form-wrap">
      <form className="form-card" onSubmit={onSubmit} noValidate>
        <span className="eyebrow">SWAPLY</span>
        <h1>Welcome Back</h1>
        <p className="muted">Log in to continue your Swaply journey.</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="login-email">Email address</label>
          <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" required />
        </div>
        <div className="field">
          <label htmlFor="login-pass">Password</label>
          <input id="login-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
          <label>
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me
          </label>
          <Link to="/forgot-password" style={{ color: 'var(--purple)' }}>Forgot password?</Link>
        </div>
        <button type="submit" style={{ marginTop: 14, width: '100%' }}>Login</button>
        <p className="muted" style={{ textAlign: 'center' }}>
          Don&apos;t have an account? <Link to="/signup" style={{ color: 'var(--purple)' }}>Sign up</Link>
        </p>
      </form>
    </div>
  );
}

export function SignupPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState('');

  // Real-time validation hint
  const passwordMismatch = confirmPassword && password !== confirmPassword;

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (fullName.trim().length < 2) return setError('Please enter your full name (at least 2 characters).');
    if (!EMAIL_RE.test(email.trim())) return setError('Please enter a valid email address.');
    if (password.length < 8 || !password.trim()) return setError('Password must be at least 8 characters long.');
    if (password !== confirmPassword) return setError('Passwords do not match.');
    if (!terms) return setError('You must agree to the Terms and Conditions.');

    try {
      await register({ full_name: fullName.trim(), email: email.trim(), password, confirm_password: confirmPassword });
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="form-wrap">
      <form className="form-card" onSubmit={onSubmit} noValidate>
        <span className="eyebrow">SWAPLY</span>
        <h1>Create Your Account</h1>
        <p className="muted">Join the community and give fashion a second life.</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="su-name">Full name</label>
          <input id="su-name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" required />
        </div>
        <div className="field">
          <label htmlFor="su-email">Email address</label>
          <input id="su-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" required />
        </div>
        <div className="field">
          <label htmlFor="su-pass">Password (8+ characters)</label>
          <input id="su-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required />
        </div>
        <div className="field">
          <label htmlFor="su-conf">Confirm password</label>
          <input id="su-conf" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm password" required />
          {passwordMismatch && <span style={{ color: '#b42318', fontSize: 12 }}>Passwords do not match.</span>}
        </div>
        <label className="muted">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> I agree to the{' '}
          <Link to="/terms" style={{ color: 'var(--purple)' }}>Terms and Conditions</Link>
        </label>
        <button type="submit" style={{ marginTop: 14, width: '100%' }}>Create Account</button>
        <p className="muted" style={{ textAlign: 'center' }}>
          Already a member? <Link to="/login" style={{ color: 'var(--purple)' }}>Login</Link>
        </p>
      </form>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState({ type: '', text: '' });

  async function onSubmit(e) {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    if (!EMAIL_RE.test(email.trim())) return setNotice({ type: 'error', text: 'Please enter a valid email address.' });
    try {
      const d = await apiRequest('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: email.trim() }) });
      setNotice({ type: 'success', text: d.message });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  return (
    <div className="form-wrap">
      <form className="form-card" onSubmit={onSubmit} noValidate>
        <span className="eyebrow">SWAPLY</span>
        <h1>Reset Your Password</h1>
        <p className="muted">Enter your email and we will help you reset your password.</p>
        {notice.text && <div className={`notice ${notice.type}`}>{notice.text}</div>}
        <div className="field">
          <label htmlFor="fp-email">Email address</label>
          <input id="fp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" required />
        </div>
        <button type="submit" style={{ width: '100%' }}>Send Reset Link</button>
        <p className="muted" style={{ textAlign: 'center' }}>
          <Link to="/login" style={{ color: 'var(--purple)' }}>Back to Login</Link>
        </p>
      </form>
    </div>
  );
}

export function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [notice, setNotice] = useState({ type: '', text: '' });

  async function onSubmit(e) {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    try {
      await apiRequest('/contact', { method: 'POST', body: JSON.stringify(form) });
      setNotice({ type: 'success', text: 'Your message has been sent successfully.' });
      setForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  return (
    <div className="form-wrap">
      <form className="form-card" onSubmit={onSubmit} noValidate>
        <span className="eyebrow">SWAPLY</span>
        <h1>Get In Touch</h1>
        <p className="muted">Have a question or idea? We would love to hear from you.</p>
        {notice.text && <div className={`notice ${notice.type}`}>{notice.text}</div>}
        <div className="field">
          <label htmlFor="ct-name">Full name</label>
          <input id="ct-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div className="field">
          <label htmlFor="ct-email">Email address</label>
          <input id="ct-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </div>
        <div className="field">
          <label htmlFor="ct-sub">Subject</label>
          <input id="ct-sub" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="ct-msg">Message</label>
          <textarea id="ct-msg" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required />
        </div>
        <button type="submit" style={{ width: '100%' }}>Send Message</button>
      </form>
    </div>
  );
}
