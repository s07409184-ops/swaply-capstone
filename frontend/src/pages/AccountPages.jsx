import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest, money, normalizeListing, resolveImage, TYPE_LABELS } from '../api/client';
import { PageHeading } from '../components/Layout';
import { ProductGrid } from '../components/ProductCard';
import { useAuth } from '../context/AuthContext';

export function AddItemPage() {
  const { user } = useAuth();
  const [listingType, setListingType] = useState('sale');
  const [notice, setNotice] = useState({ type: '', text: '', id: null });

  async function onSubmit(e) {
    e.preventDefault();
    setNotice({ type: '', text: '', id: null });
    const fd = new FormData(e.target);
    try {
      const d = await apiRequest('/listings', { method: 'POST', body: fd });
      setNotice({ type: 'success', text: 'Your listing has been published!', id: d.listing.id });
      e.target.reset();
      setListingType('sale');
    } catch (err) {
      setNotice({ type: 'error', text: err.message, id: null });
    }
  }

  return (
    <>
      <PageHeading title="List a New Item" desc="Give your pre-loved piece a new chapter." />
      <div className="container form-wrap">
        <form className="form-card" onSubmit={onSubmit}>
          {notice.text && (
            <div className={`notice ${notice.type}`}>
              {notice.text}{' '}
              {notice.id && (
                <>
                  <Link to={`/item/${notice.id}`} style={{ textDecoration: 'underline' }}>View item</Link> ·{' '}
                  <Link to="/wardrobe" style={{ textDecoration: 'underline' }}>Go to Wardrobe</Link>
                </>
              )}
            </div>
          )}
          <div className="field">
            <label htmlFor="ai-name">Item Name</label>
            <input id="ai-name" name="name" required minLength={2} placeholder="e.g. Beige Trench Coat" />
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="ai-cat">Category</label>
              <select id="ai-cat" name="category">
                <option>Women</option><option>Men</option><option>Shoes</option><option>Bags</option><option>Accessories</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="ai-brand">Brand</label>
              <input id="ai-brand" name="brand" placeholder="e.g. Zara" />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="ai-size">Size</label>
              <input id="ai-size" name="size" required placeholder="e.g. M, 39, One Size" />
            </div>
            <div className="field">
              <label htmlFor="ai-cond">Condition</label>
              <select id="ai-cond" name="condition">
                <option>New with Tags</option><option>Like New</option><option>Good</option><option>Fair</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="ai-desc">Description</label>
            <textarea id="ai-desc" name="description" required placeholder="Describe fit, fabric, and condition..." />
          </div>
          <div className="field">
            <label htmlFor="ai-type">Listing Type</label>
            <select id="ai-type" name="listing_type" value={listingType} onChange={(e) => setListingType(e.target.value)}>
              <option value="sale">For Sale</option>
              <option value="swap">For Swap</option>
              <option value="giveaway">Give Away</option>
            </select>
          </div>
          {listingType === 'sale' && (
            <div className="field">
              <label htmlFor="ai-price">Price (EGP)</label>
              <input id="ai-price" name="price" type="number" min="1" step="any" required placeholder="e.g. 450" />
            </div>
          )}
          <div className="form-row">
            <div className="field"><label htmlFor="ai-city">City</label><input id="ai-city" name="city" defaultValue={user?.city || 'Cairo'} /></div>
            <div className="field"><label htmlFor="ai-area">Area</label><input id="ai-area" name="area" defaultValue={user?.area || ''} /></div>
          </div>
          <div className="field">
            <label htmlFor="ai-img">Item Image</label>
            <input id="ai-img" type="file" name="image" accept="image/jpeg,image/png,image/webp,image/gif" />
          </div>
          <button type="submit" style={{ width: '100%' }}>Publish Listing</button>
        </form>
      </div>
    </>
  );
}

export function WardrobePage() {
  const [items, setItems] = useState([]);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');

  async function load() {
    try {
      const d = await apiRequest('/listings?mine=1&limit=100');
      setItems((d.listings || []).map(normalizeListing));
    } catch (err) {
      setNotice(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function onDelete(id) {
    if (!confirm('Delete this listing?')) return;
    setNotice('');
    try {
      await apiRequest(`/listings/${id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function onSaveEdit(e) {
    e.preventDefault();
    setNotice('');
    try {
      await apiRequest(`/listings/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify(editing)
      });
      setEditing(null);
      load();
    } catch (err) {
      setNotice(err.message);
    }
  }

  const activeCount = items.filter((i) => i.status === 'active').length;
  const reservedCount = items.filter((i) => i.status === 'reserved').length;
  const completedCount = items.filter((i) => ['completed', 'sold', 'swapped'].includes(i.status)).length;

  return (
    <>
      <PageHeading title="My Wardrobe" desc="Manage the pieces you have shared with the Swaply community." />
      <section className="container">
        <div className="toolbar">
          <div className="stats" style={{ flex: 1 }}>
            <div className="stat"><b>{items.length}</b><span>Total listings</span></div>
            <div className="stat"><b>{activeCount}</b><span>Active</span></div>
            <div className="stat"><b>{reservedCount}</b><span>Reserved</span></div>
            <div className="stat"><b>{completedCount}</b><span>Completed</span></div>
          </div>
          <Link className="btn" to="/add-item">+ Add Item</Link>
        </div>

        {notice && <div className="notice error">{notice}</div>}

        {editing && (
          <form className="form-card" onSubmit={onSaveEdit} style={{ marginBottom: 20 }}>
            <h3>Edit: {editing.name}</h3>
            <div className="form-row">
              <div className="field"><label>Item Name</label><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></div>
              <div className="field">
                <label>Status</label>
                <select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                  {['active', 'reserved', 'completed', 'inactive'].map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="field">
                <label>Listing Type</label>
                <select value={editing.listing_type} onChange={(e) => setEditing({ ...editing, listing_type: e.target.value })}>
                  {['sale', 'swap', 'giveaway'].map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                </select>
              </div>
              {editing.listing_type === 'sale' && (
                <div className="field">
                  <label>Price (EGP)</label>
                  <input type="number" min="1" step="any" value={editing.price ?? ''} onChange={(e) => setEditing({ ...editing, price: e.target.value })} />
                </div>
              )}
            </div>
            <div className="hero-actions">
              <button type="submit">Save Changes</button>
              <button type="button" className="secondary" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>
        )}

        {items.length ? (
          <div className="panel">
            {items.map((item) => (
              <div className="listing-row" key={item.id}>
                <img src={item.image} alt={item.name} />
                <div style={{ flex: 1 }}>
                  <b>{item.name}</b>
                  <div className="muted">
                    {item.type} · {item.type === 'Give Away' ? 'Free' : money(item.price)} · Size {item.size} · Status: <b>{item.status}</b>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Link className="btn secondary" to={`/item/${item.id}`}>View</Link>
                  <button type="button" className="ghost" onClick={() => setEditing({ ...item })}>Edit</button>
                  <button type="button" className="danger" onClick={() => onDelete(item.id)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">
            <h3>Your wardrobe is empty</h3>
            <p>Publish your first pre-loved item to get started.</p>
            <Link className="btn" to="/add-item">+ Add Item</Link>
          </div>
        )}
      </section>
    </>
  );
}

export function ProfilePage() {
  const { id } = useParams();
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const targetId = id ? Number(id) : currentUser?.id;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!targetId) return;
    apiRequest(`/users/${targetId}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [targetId]);

  if (!targetId) {
    return (
      <>
        <PageHeading title="Member Profile" />
        <section className="container section">
          <div className="panel" style={{ textAlign: 'center', maxWidth: 520, margin: 'auto' }}>
            <h2>Sign in required</h2>
            <p className="muted">Sign in to view your profile and your fashion activity.</p>
            <Link className="btn" to="/login">Login</Link>
          </div>
        </section>
      </>
    );
  }

  if (error) return <div className="container section"><div className="notice error">{error}</div></div>;
  if (!data) return <div className="loading-screen">Loading profile...</div>;

  const u = data.user;
  const isMe = currentUser && currentUser.id === u.id;

  async function messageUser() {
    if (!currentUser) return navigate('/login');
    const d = await apiRequest('/conversations', { method: 'POST', body: JSON.stringify({ user_id: u.id }) });
    navigate(`/messages?conversation=${d.conversation.id}`);
  }

  return (
    <>
      <PageHeading title={isMe ? 'My Profile' : u.full_name} desc={u.bio || 'Swaply community member'} />
      <section className="container">
        <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, flexWrap: 'wrap', marginBottom: 24 }}>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
            {u.profile_image ? (
              <img src={resolveImage(u.profile_image)} alt={u.full_name} style={{ width: 76, height: 76, borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              <div style={{ width: 68, height: 68, borderRadius: '50%', background: 'var(--lav)', color: 'var(--purple)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 24 }}>
                {u.full_name[0].toUpperCase()}
              </div>
            )}
            <div>
              <h2 style={{ margin: 0 }}>{u.full_name} <span className="badge">{u.role}</span></h2>
              <div className="muted">@{u.username || 'member'}{u.city ? ` · ${u.city}${u.area ? `, ${u.area}` : ''}` : ''}</div>
              <div className="muted" style={{ marginTop: 4 }}>
                Rating: <b>{data.rating.rating || 'New'}</b> ({data.rating.reviews} reviews) · {data.listings.length} active listings
              </div>
            </div>
          </div>
          <div className="hero-actions" style={{ margin: 0 }}>
            {isMe ? (
              <>
                <Link className="btn" to="/edit-profile">Edit Profile</Link>
                <Link className="btn secondary" to="/wardrobe">My Wardrobe</Link>
                <Link className="btn secondary" to="/requests">My Requests</Link>
                <Link className="btn secondary" to="/transactions">Transactions</Link>
                <Link className="btn secondary" to="/reviews">Reviews</Link>
              </>
            ) : (
              <>
                <button type="button" onClick={messageUser}>Message Member</button>
                <Link className="btn secondary" to={`/reviews/${u.id}`}>View Reviews</Link>
                <Link className="btn ghost" to={`/report?type=User&id=${u.id}`}>Report User</Link>
              </>
            )}
          </div>
        </div>
        <h3>{isMe ? 'Your Active Listings' : `${u.full_name.split(' ')[0]}'s Active Listings`}</h3>
        <ProductGrid items={data.listings || []} />
      </section>
    </>
  );
}

export function EditProfilePage() {
  const { user, setUser } = useAuth();
  const [notice, setNotice] = useState({ type: '', text: '' });

  async function onSubmit(e) {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    try {
      const d = await apiRequest('/users/profile', { method: 'PUT', body: new FormData(e.target) });
      setUser(d.user);
      setNotice({ type: 'success', text: 'Profile updated successfully!' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  return (
    <>
      <PageHeading title="Edit Profile" desc="Keep your Swaply profile up to date." />
      <section className="container form-wrap">
        <form className="form-card" onSubmit={onSubmit}>
          {notice.text && <div className={`notice ${notice.type}`}>{notice.text}</div>}
          <div className="form-row">
            <div className="field"><label>Full Name</label><input name="full_name" required minLength={2} defaultValue={user?.full_name} /></div>
            <div className="field"><label>Username</label><input name="username" required defaultValue={user?.username || ''} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>City</label><input name="city" defaultValue={user?.city || ''} /></div>
            <div className="field"><label>Area</label><input name="area" defaultValue={user?.area || ''} /></div>
          </div>
          <div className="field">
            <label>Gender</label>
            <select name="gender" defaultValue={user?.gender || ''}>
              <option value="">Prefer not to say</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </select>
          </div>
          <div className="field"><label>Bio</label><textarea name="bio" defaultValue={user?.bio || ''} /></div>
          <div className="field"><label>Profile Image (optional)</label><input type="file" name="profile_image" accept="image/*" /></div>
          <div className="hero-actions">
            <button type="submit">Save Changes</button>
            <Link className="btn secondary" to="/profile">Back to Profile</Link>
          </div>
        </form>
      </section>
    </>
  );
}

export function WishlistPage() {
  const { wishlistIds } = useAuth();
  const [items, setItems] = useState([]);

  useEffect(() => {
    apiRequest('/wishlist').then((d) => setItems(d.items || [])).catch(() => {});
  }, [wishlistIds]);

  return (
    <>
      <PageHeading title="My Wishlist" desc="Pieces you saved for later." />
      <section className="container section">
        {items.length ? (
          <ProductGrid items={items} />
        ) : (
          <div className="empty">
            <h2>Your Wishlist is Empty.</h2>
            <p>Save pieces you love and find them here later.</p>
            <Link className="btn" to="/explore">Explore Items</Link>
          </div>
        )}
      </section>
    </>
  );
}
