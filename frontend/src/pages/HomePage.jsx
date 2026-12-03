import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { ProductGrid } from '../components/ProductCard';
import { useAuth } from '../context/AuthContext';

const img = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=700&q=80`;

export function HomePage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/listings?limit=8&sort=new')
      .then((d) => setItems(d.listings || []))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <>
      <section className="container hero">
        <div>
          <span className="eyebrow">A FRESH WAY TO DO FASHION</span>
          <h1>
            Give Your Clothes a <span style={{ color: 'var(--purple)' }}>Second Life.</span>
          </h1>
          <p>
            Discover, swap, and share fashion with your community. Find your next favourite piece while making a better choice for the planet.
          </p>
          <div className="hero-actions">
            <Link className="btn" to="/explore">Explore Items →</Link>
            <Link className="btn secondary" to="/how-it-works">Start Swapping</Link>
          </div>
        </div>
        <div className="hero-image" role="img" aria-label="Friends enjoying fashion" />
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">FIND YOUR STYLE</span>
              <h2>Explore Categories</h2>
            </div>
          </div>
          <div className="category-grid">
            {[
              ['Women', 'photo-1483985988355-763728e1935b'],
              ['Men', 'photo-1516257984-b1b4d707412e'],
              ['Shoes', 'photo-1542291026-7eec264c27ff'],
              ['Bags', 'photo-1584917865442-de89df76afd3'],
              ['Accessories', 'photo-1535632066927-ab7c9ab60908']
            ].map(([n, i]) => (
              <Link className="category" key={n} to={`/explore?category=${encodeURIComponent(n)}`}>
                <img src={img(i)} alt={n} />
                <b>{n}</b>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">PRE-LOVED, WELL-LOVED</span>
              <h2>Discover Something New</h2>
              <p>Pieces with a past, ready for their next chapter.</p>
            </div>
            <Link className="btn secondary" to="/explore">View All</Link>
          </div>
          {error ? <div className="notice error">Could not load listings: {error}</div> : <ProductGrid items={items} />}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">THREE SIMPLE STEPS</span>
              <h2>How It Works</h2>
            </div>
          </div>
          <div className="steps">
            {[
              ['＋', 'List Your Item', 'Give your pre-loved clothes a new home by creating a listing.'],
              ['⌕', 'Discover Something New', 'Explore unique finds from people in your community.'],
              ['♡', 'Buy, Swap or Give Away', 'Choose what works for you and arrange the handover.']
            ].map(([icon, title, desc]) => (
              <div className="info-card" key={title}>
                <div className="icon">{icon}</div>
                <h3>{title}</h3>
                <p>{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="benefits">
            {[
              ['♻', 'Sustainable Fashion'],
              ['₤', 'Save Money'],
              ['♡', 'Community Exchange'],
              ['✧', 'Reduce Clothing Waste']
            ].map(([icon, title]) => (
              <div className="info-card" key={title}>
                <div className="icon">{icon}</div>
                <h3>{title}</h3>
                <p>Small wardrobe choices can make a meaningful difference.</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container">
        <div className="cta">
          <div>
            <h2>Ready to Refresh Your Wardrobe?</h2>
            <p>Join a community that gives every piece another chance.</p>
          </div>
          <Link className="btn" to={user ? '/add-item' : '/signup'}>
            {user ? 'List an Item' : 'Join Swaply'}
          </Link>
        </div>
      </section>
    </>
  );
}
