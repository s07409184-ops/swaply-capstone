import { Link, useNavigate } from 'react-router-dom';
import { DEFAULT_IMG, money, normalizeListing } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function ProductCard({ item }) {
  const { user, wishlistIds, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const p = normalizeListing(item);
  const saved = wishlistIds.has(p.id);

  async function onHeart() {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      await toggleWishlist(p.id);
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <article className="product">
      <div className="product-image">
        <img
          src={p.image}
          alt={p.name}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = DEFAULT_IMG;
          }}
        />
        <span className="pill">{p.type}</span>
        <button
          className="heart"
          type="button"
          onClick={onHeart}
          aria-label={saved ? `Remove ${p.name} from wishlist` : `Add ${p.name} to wishlist`}
        >
          {saved ? '♥' : '♡'}
        </button>
      </div>
      <div className="product-body">
        <h3>{p.name}</h3>
        <div className="muted">
          {p.brand || 'Pre-loved'} · Size {p.size || '—'}
        </div>
        <div className="product-meta">
          <span className="muted">{p.condition || 'Good'}</span>
          <span className="price">{p.type === 'Give Away' ? 'Free' : money(p.price)}</span>
        </div>
        <div className="muted">by {p.seller || 'Swaply member'}</div>
        <Link className="btn" style={{ marginTop: 12 }} to={`/item/${p.id}`}>
          View Details
        </Link>
      </div>
    </article>
  );
}

export function ProductGrid({ items }) {
  if (!items.length) {
    return (
      <div className="empty">
        <h3>No items found</h3>
        <p>Try changing your filters or explore another category.</p>
        <Link className="btn" to="/explore">
          Explore items
        </Link>
      </div>
    );
  }
  return (
    <div className="products">
      {items.map((item) => (
        <ProductCard key={item.id} item={item} />
      ))}
    </div>
  );
}

export function Pagination({ page, totalPages, onPageChange }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="secondary"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        ← Previous
      </button>
      <span className="muted">
        Page <b>{page}</b> of <b>{totalPages}</b>
      </span>
      <button
        type="button"
        className="secondary"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next →
      </button>
    </nav>
  );
}
