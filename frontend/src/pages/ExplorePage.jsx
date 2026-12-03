import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { PageHeading } from '../components/Layout';
import { Pagination, ProductGrid } from '../components/ProductCard';

export function ExplorePage() {
  const [searchParams] = useSearchParams();
  const initialCategory = searchParams.get('category') || 'All';

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(
    ['Women', 'Men', 'Shoes', 'Bags', 'Accessories'].includes(initialCategory) ? initialCategory : 'All'
  );
  const [type, setType] = useState('All');
  const [size, setSize] = useState('All');
  const [condition, setCondition] = useState('All');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('new');
  const [page, setPage] = useState(1);

  const [listings, setListings] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (category !== 'All') params.set('category', category);
        if (type !== 'All') params.set('type', type);
        if (size !== 'All') params.set('size', size);
        if (condition !== 'All') params.set('condition', condition);
        if (maxPrice !== '') params.set('maxPrice', maxPrice);
        params.set('sort', sort);
        params.set('page', String(page));
        params.set('limit', '8');

        const d = await apiRequest(`/listings?${params.toString()}`);
        setListings(d.listings || []);
        setPagination(d.pagination || { page: 1, totalPages: 1, total: 0 });
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [search, category, type, size, condition, maxPrice, sort, page]);

  function resetFilters() {
    setSearch('');
    setCategory('All');
    setType('All');
    setSize('All');
    setCondition('All');
    setMaxPrice('');
    setSort('new');
    setPage(1);
  }

  return (
    <>
      <PageHeading title="Explore Pre-Loved Fashion" desc="Find unique pieces and give fashion a second life." />
      <section className="container">
        <div className="toolbar">
          <input
            aria-label="Search items and brands"
            className="search-input"
            style={{ maxWidth: 420 }}
            placeholder="Search items, brands..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span className="muted">{pagination.total} items</span>
            <select
              aria-label="Sort listings"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value="new">Newest First</option>
              <option value="old">Oldest First</option>
              <option value="low">Price: Low to High</option>
              <option value="high">Price: High to Low</option>
            </select>
          </div>
        </div>

        <div className="layout">
          <aside className="filters" aria-label="Filter listings">
            <h3>Filters</h3>
            <div className="field">
              <label htmlFor="f-cat">Category</label>
              <select id="f-cat" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
                <option>All</option>
                <option>Women</option>
                <option>Men</option>
                <option>Shoes</option>
                <option>Bags</option>
                <option>Accessories</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-type">Listing Type</label>
              <select id="f-type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
                <option value="All">All</option>
                <option value="sale">For Sale</option>
                <option value="swap">For Swap</option>
                <option value="giveaway">Give Away</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-size">Size</label>
              <select id="f-size" value={size} onChange={(e) => { setSize(e.target.value); setPage(1); }}>
                <option>All</option>
                {['XS', 'S', 'M', 'L', 'XL', 'XXL', '38', '39', '40', 'One Size'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-cond">Condition</label>
              <select id="f-cond" value={condition} onChange={(e) => { setCondition(e.target.value); setPage(1); }}>
                <option>All</option>
                {['New with Tags', 'Like New', 'Good', 'Fair'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-price">Maximum Price (EGP)</label>
              <input
                id="f-price"
                type="number"
                min="0"
                placeholder="No limit"
                value={maxPrice}
                onChange={(e) => {
                  setMaxPrice(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <button type="button" className="secondary" style={{ width: '100%' }} onClick={resetFilters}>
              Clear All
            </button>
          </aside>

          <div>
            {error && <div className="notice error">{error}</div>}
            {loading ? (
              <div className="loading-screen">Loading items...</div>
            ) : (
              <>
                <ProductGrid items={listings} />
                <Pagination page={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} />
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
