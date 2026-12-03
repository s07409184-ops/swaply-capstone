import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest, DEFAULT_IMG, money, normalizeListing } from '../api/client';
import { PageHeading } from '../components/Layout';
import { useAuth } from '../context/AuthContext';

export function ItemDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, wishlistIds, toggleWishlist } = useAuth();

  const [item, setItem] = useState(null);
  const [mySwapItems, setMySwapItems] = useState([]);
  const [offeredId, setOfferedId] = useState('');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState({ type: '', text: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest(`/listings/${id}`)
      .then((d) => setItem(normalizeListing(d.listing)))
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    if (user && item && item.listing_type === 'swap' && item.user_id !== user.id) {
      apiRequest('/listings?mine=1&status=active')
        .then((d) => setMySwapItems((d.listings || []).filter((x) => x.id !== item.id)))
        .catch(() => {});
    }
  }, [user, item]);

  if (error) {
    return (
      <>
        <PageHeading title="Item Details" />
        <section className="container">
          <div className="empty">
            <h3>Item not found</h3>
            <p>{error}</p>
            <Link className="btn" to="/explore">Explore Items</Link>
          </div>
        </section>
      </>
    );
  }

  if (!item) return <div className="loading-screen">Loading item...</div>;

  const isOwner = user && user.id === item.user_id;
  const isSaved = wishlistIds.has(item.id);

  async function sendRequest() {
    if (!user) return navigate('/login');
    setNotice({ type: '', text: '' });
    try {
      await apiRequest('/requests', {
        method: 'POST',
        body: JSON.stringify({
          listing_id: item.id,
          offered_listing_id: offeredId ? Number(offeredId) : null,
          request_type: item.listing_type === 'sale' ? 'purchase' : item.listing_type,
          message: message.trim() || 'Hi, I am interested in this item.'
        })
      });
      setNotice({ type: 'success', text: 'Request sent! Track it in My Requests.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function messageSeller() {
    if (!user) return navigate('/login');
    try {
      const d = await apiRequest('/conversations', {
        method: 'POST',
        body: JSON.stringify({ user_id: item.user_id, listing_id: item.id })
      });
      navigate(`/messages?conversation=${d.conversation.id}`);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function onFav() {
    if (!user) return navigate('/login');
    try {
      const savedNow = await toggleWishlist(item.id);
      setNotice({
        type: savedNow ? 'success' : '',
        text: savedNow ? 'Added to your wishlist!' : 'Removed from your wishlist.'
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  return (
    <>
      <PageHeading title="Item Details" desc="Discover the story behind this pre-loved find." />
      <section className="container detail-grid">
        <div className="detail-image">
          <img
            src={item.image}
            alt={item.name}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = DEFAULT_IMG;
            }}
          />
        </div>
        <div>
          <span className="badge">{item.type}</span>
          {item.status !== 'active' && (
            <span className="badge" style={{ marginLeft: 6 }}>{item.status.toUpperCase()}</span>
          )}
          <h1 style={{ font: "700 36px 'Playfair Display'" }}>{item.name}</h1>
          <p className="lead">{item.brand || 'Pre-loved'} · {item.category || 'Fashion'}</p>
          <h2 className="price">{item.type === 'Give Away' ? 'Free' : money(item.price)}</h2>
          <p className="muted">
            Size {item.size || '—'} · {item.condition || 'Good'}
            {item.city ? ` · ${item.city}${item.area ? `, ${item.area}` : ''}` : ''}
          </p>
          <p className="lead">
            {item.description || `A lovely pre-loved piece in ${(item.condition || 'good').toLowerCase()} condition, ready for a new home.`}
          </p>

          <div className="panel">
            <b>Seller</b>
            <p>
              <Link to={`/profile/${item.user_id}`} style={{ color: 'var(--purple)', fontWeight: 700 }}>
                {item.seller}
              </Link>{' '}
              · Swaply member
            </p>
            {!isOwner ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="secondary" onClick={messageSeller}>Message Seller</button>
                <Link className="btn ghost" to={`/report?type=Item&id=${item.id}`}>Report Item</Link>
              </div>
            ) : (
              <Link className="btn secondary" to="/wardrobe">Manage in Wardrobe</Link>
            )}
          </div>

          {!isOwner && item.status === 'active' && (
            <div className="field" style={{ marginTop: 14 }}>
              {item.listing_type === 'swap' && mySwapItems.length > 0 && (
                <>
                  <label htmlFor="swap-offer">Offer an item from your wardrobe (optional)</label>
                  <select id="swap-offer" value={offeredId} onChange={(e) => setOfferedId(e.target.value)}>
                    <option value="">No specific item selected yet</option>
                    {mySwapItems.map((m) => (
                      <option key={m.id} value={m.id}>{m.name} ({m.size})</option>
                    ))}
                  </select>
                </>
              )}
              <label htmlFor="req-msg">Message to seller (optional)</label>
              <input
                id="req-msg"
                placeholder="Hi, I am interested in this item."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
          )}

          <div className="hero-actions">
            {isOwner ? (
              <Link className="btn" to="/wardrobe">Your Listing — Edit in Wardrobe</Link>
            ) : item.status !== 'active' ? (
              <button type="button" disabled>Currently {item.status}</button>
            ) : (
              <button type="button" onClick={sendRequest}>
                {item.listing_type === 'sale' ? 'Send Purchase Request' : item.listing_type === 'swap' ? 'Request Swap' : 'Request Item'}
              </button>
            )}
            <button type="button" className="secondary" onClick={onFav}>
              {isSaved ? '♥ In Wishlist' : '♡ Wishlist'}
            </button>
          </div>

          {notice.text && <div className={`notice ${notice.type}`}>{notice.text}</div>}
        </div>
      </section>
    </>
  );
}
