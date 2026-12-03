import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiRequest, resolveImage } from '../api/client';
import { PageHeading } from '../components/Layout';
import { useAuth } from '../context/AuthContext';

export function RequestsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState('');

  async function load() {
    try {
      const d = await apiRequest('/requests');
      setItems(d.requests || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function act(id, action) {
    setError('');
    try {
      await apiRequest(`/requests/${id}/${action}`, { method: 'PUT' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const filtered = items.filter((r) => {
    if (filter === 'incoming') return r.receiver_id === user.id;
    if (filter === 'sent') return r.sender_id === user.id;
    if (filter === 'purchase') return r.request_type === 'purchase' || r.listing_type === 'sale';
    if (filter === 'swap') return r.request_type === 'swap' || r.listing_type === 'swap';
    if (filter === 'giveaway') return r.request_type === 'giveaway' || r.listing_type === 'giveaway';
    return true;
  });

  return (
    <>
      <PageHeading title="My Requests" desc="Track and respond to purchase, swap, and giveaway requests." />
      <section className="container section">
        <div className="tabs">
          {[
            ['all', 'All Requests'],
            ['incoming', 'Incoming'],
            ['sent', 'Sent'],
            ['purchase', 'Purchase Requests'],
            ['swap', 'Swap Requests'],
            ['giveaway', 'Give Away Requests']
          ].map(([k, label]) => (
            <button key={k} type="button" className={`tab ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        {error && <div className="notice error">{error}</div>}
        {filtered.length ? (
          <div className="panel">
            {filtered.map((r) => {
              const isIncoming = r.receiver_id === user.id;
              const isPending = r.status === 'pending';
              return (
                <div className="listing-row" key={r.id}>
                  <img src={resolveImage(r.item_image)} alt={r.item_name} />
                  <div style={{ flex: 1 }}>
                    <b><Link to={`/item/${r.listing_id}`}>{r.item_name}</Link></b>
                    <div className="muted">
                      {isIncoming ? `From ${r.sender}` : `To ${r.receiver}`} · Type: {r.request_type || r.listing_type} · Status: <b>{r.status}</b>
                    </div>
                    {r.offered_item_name && <div className="muted">Offered swap item: <b>{r.offered_item_name}</b></div>}
                    {r.message && <div className="muted">&quot;{r.message}&quot;</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {isIncoming && isPending && (
                      <>
                        <button type="button" onClick={() => act(r.id, 'accept')}>Accept</button>
                        <button type="button" className="danger" onClick={() => act(r.id, 'reject')}>Reject</button>
                      </>
                    )}
                    {!isIncoming && isPending && (
                      <button type="button" className="secondary" onClick={() => act(r.id, 'cancel')}>Cancel</button>
                    )}
                    {r.status === 'accepted' && <Link className="btn secondary" to="/transactions">View Transaction</Link>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty">No requests in this category yet.</div>
        )}
      </section>
    </>
  );
}

export function TransactionsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');

  async function load() {
    try {
      const d = await apiRequest('/transactions');
      setItems(d.transactions || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function complete(id) {
    try {
      await apiRequest(`/transactions/${id}/complete`, { method: 'PUT' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <PageHeading title="My Transactions" desc="Coordinate handovers and mark completed exchanges." />
      <section className="container section">
        {error && <div className="notice error">{error}</div>}
        {items.length ? (
          <div className="panel">
            {items.map((t) => {
              const partner = t.buyer_or_sender_id === user.id ? t.other_user_name : t.buyer_or_sender_name;
              return (
                <div className="listing-row" key={t.id}>
                  <img src={resolveImage(t.item_image)} alt={t.item_name || 'Item'} />
                  <div style={{ flex: 1 }}>
                    <b>{t.item_name || 'Swaply Item'}</b>
                    <div className="muted">With {partner} · {t.transaction_type} · Status: <b>{t.status}</b></div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {t.status === 'active' && (
                      <button type="button" onClick={() => complete(t.id)}>Mark Completed</button>
                    )}
                    {t.status === 'completed' && !t.has_reviewed && (
                      <Link className="btn secondary" to="/reviews">Leave Review</Link>
                    )}
                    {t.status === 'completed' && Boolean(t.has_reviewed) && <span className="badge">Reviewed</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty">Your transactions will appear here once a request is accepted.</div>
        )}
      </section>
    </>
  );
}

export function ReviewsPage({ userIdParam }) {
  const { user } = useAuth();
  const targetId = userIdParam ? Number(userIdParam) : user?.id;
  const [reviews, setReviews] = useState([]);
  const [pending, setPending] = useState([]);
  const [txId, setTxId] = useState('');
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!targetId) return;
    const d = await apiRequest(`/users/${targetId}/reviews`);
    setReviews(d.reviews || []);
    if (user && targetId === user.id) {
      const tx = await apiRequest('/transactions');
      const open = (tx.transactions || []).filter((t) => t.status === 'completed' && !t.has_reviewed);
      setPending(open);
      if (open[0]) setTxId(String(open[0].id));
    }
  }

  useEffect(() => {
    load().catch(() => {});
  }, [targetId]);

  async function submitReview(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/reviews', {
        method: 'POST',
        body: JSON.stringify({ transaction_id: Number(txId), rating: Number(rating), comment })
      });
      setComment('');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <PageHeading title="Reviews & Ratings" desc="Feedback from completed community exchanges." />
      <section className="container section">
        {pending.length > 0 && (
          <form className="form-card" onSubmit={submitReview} style={{ marginBottom: 24 }}>
            <h3>Leave a Review</h3>
            {error && <div className="notice error">{error}</div>}
            <div className="field">
              <label>Completed Transaction</label>
              <select value={txId} onChange={(e) => setTxId(e.target.value)} required>
                {pending.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.item_name || 'Exchange'} — with {t.buyer_or_sender_id === user.id ? t.other_user_name : t.buyer_or_sender_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Rating</label>
              <select value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value="5">5 — Excellent</option>
                <option value="4">4 — Good</option>
                <option value="3">3 — Okay</option>
                <option value="2">2 — Fair</option>
                <option value="1">1 — Poor</option>
              </select>
            </div>
            <div className="field"><label>Comment</label><textarea value={comment} onChange={(e) => setComment(e.target.value)} /></div>
            <button type="submit">Submit Review</button>
          </form>
        )}

        {reviews.length ? (
          <div className="panel">
            {reviews.map((r) => (
              <div className="listing-row" key={r.id}>
                <div style={{ flex: 1 }}>
                  <b>{r.reviewer}</b> · <span style={{ color: 'var(--purple)' }}>★ {r.rating}/5</span>
                  {r.listing_name && <span className="muted"> · {r.listing_name}</span>}
                  <p className="muted" style={{ margin: '6px 0 0' }}>{r.comment || 'No comment left.'}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">No reviews yet. Reviews appear after completed transactions.</div>
        )}
      </section>
    </>
  );
}

export function MessagesPage() {
  const { user, socket } = useAuth();
  const [params] = useSearchParams();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(Number(params.get('conversation')) || null);
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');

  useEffect(() => {
    apiRequest('/conversations').then((d) => {
      const list = d.conversations || [];
      setConversations(list);
      if (!activeId && list[0]) setActiveId(list[0].id);
    });
  }, []);

  useEffect(() => {
    if (!activeId) return;
    apiRequest(`/conversations/${activeId}/messages`).then((d) => setMessages(d.messages || []));
  }, [activeId]);

  useEffect(() => {
    if (!socket) return;
    const onNewMsg = ({ conversationId, message }) => {
      if (conversationId === activeId) {
        setMessages((prev) => [...prev, message]);
      }
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, last_message: message.message_text } : c))
      );
    };
    socket.on('message:new', onNewMsg);
    return () => socket.off('message:new', onNewMsg);
  }, [socket, activeId]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim() || !activeId) return;
    const d = await apiRequest(`/conversations/${activeId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message_text: text.trim() })
    });
    setMessages((prev) => [...prev, d.message]);
    setConversations((prev) =>
      prev.map((c) => (c.id === activeId ? { ...c, last_message: text.trim() } : c))
    );
    setText('');
  }

  const filtered = conversations.filter((c) =>
    `${c.other_user_name || ''} ${c.listing_name || ''}`.toLowerCase().includes(search.toLowerCase())
  );
  const activeConvo = conversations.find((c) => c.id === activeId);

  return (
    <>
      <PageHeading title="Messages" desc="Real-time chat with members to coordinate swaps and handovers." />
      <section className="container section">
        <div className="chat-layout">
          <aside className="chat-list">
            <input className="search-input" placeholder="Search conversations" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div style={{ marginTop: 12 }}>
              {filtered.length ? (
                filtered.map((c) => (
                  <div
                    key={c.id}
                    className="listing-row"
                    style={{
                      cursor: 'pointer',
                      padding: 10,
                      borderRadius: 10,
                      background: c.id === activeId ? 'var(--lav)' : 'transparent'
                    }}
                    onClick={() => setActiveId(c.id)}
                  >
                    <div style={{ flex: 1 }}>
                      <b>{c.other_user_name}</b>
                      {c.listing_name && <div className="muted">{c.listing_name}</div>}
                      <div className="muted">{(c.last_message || 'Start chatting...').slice(0, 40)}</div>
                    </div>
                  </div>
                ))
              ) : (
                <p className="muted">No conversations yet.</p>
              )}
            </div>
          </aside>

          <div className="chat-main">
            {activeConvo ? (
              <>
                <div style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10, marginBottom: 10 }}>
                  <b>{activeConvo.other_user_name}</b>
                  {activeConvo.listing_name && <div className="muted">About: {activeConvo.listing_name}</div>}
                </div>
                <div className="chat-messages">
                  {messages.length ? (
                    messages.map((m) => (
                      <div key={m.id} className={`message ${m.sender_id === user.id ? 'mine' : ''}`}>
                        {m.message_text}
                      </div>
                    ))
                  ) : (
                    <p className="muted">No messages yet. Say hello!</p>
                  )}
                </div>
                <form onSubmit={send} style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                  <input className="search-input" placeholder="Type a message..." value={text} onChange={(e) => setText(e.target.value)} required />
                  <button type="submit">Send</button>
                </form>
              </>
            ) : (
              <>
                <h3>No Conversation Selected</h3>
                <p className="muted">Choose a conversation or message a seller from an item page.</p>
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

export function NotificationsPage() {
  const { setUnreadNotifs, socket } = useAuth();
  const [items, setItems] = useState([]);

  async function load() {
    const d = await apiRequest('/notifications');
    setItems(d.notifications || []);
    setUnreadNotifs(d.unreadCount || 0);
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onNotif = () => load();
    socket.on('notification:new', onNotif);
    return () => socket.off('notification:new', onNotif);
  }, [socket]);

  async function markAll() {
    await apiRequest('/notifications/read-all', { method: 'PUT' });
    load();
  }

  async function markOne(id) {
    await apiRequest(`/notifications/${id}/read`, { method: 'PUT' });
    load();
  }

  return (
    <>
      <PageHeading title="Notifications" desc="Live updates on requests, messages, and reviews." />
      <section className="container section">
        {items.length > 0 && (
          <div className="toolbar">
            <span />
            <button type="button" className="secondary" onClick={markAll}>Mark All Read</button>
          </div>
        )}
        {items.length ? (
          <div className="panel">
            {items.map((n) => (
              <div
                key={n.id}
                className="listing-row"
                style={n.is_read ? {} : { background: 'var(--lav)', padding: 14, borderRadius: 10 }}
              >
                <div style={{ flex: 1 }}>
                  <b>{n.title}</b> {!n.is_read && <span className="badge">New</span>}
                  <div className="muted">{n.description}</div>
                </div>
                {!n.is_read && (
                  <button type="button" className="secondary" onClick={() => markOne(n.id)}>Mark Read</button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">You are all caught up.</div>
        )}
      </section>
    </>
  );
}
