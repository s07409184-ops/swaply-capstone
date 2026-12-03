import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { API_ORIGIN, apiRequest } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [wishlistIds, setWishlistIds] = useState(new Set());
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [socket, setSocket] = useState(null);

  const refreshMeta = useCallback(async () => {
    try {
      const [w, n] = await Promise.all([apiRequest('/wishlist'), apiRequest('/notifications')]);
      setWishlistIds(new Set((w.items || []).map((i) => i.id)));
      setUnreadNotifs(n.unreadCount || 0);
    } catch {
      setWishlistIds(new Set());
      setUnreadNotifs(0);
    }
  }, []);

  const loadUser = useCallback(async () => {
    try {
      const d = await apiRequest('/auth/me');
      setUser(d.user);
      await refreshMeta();
    } catch {
      setUser(null);
      setWishlistIds(new Set());
      setUnreadNotifs(0);
    } finally {
      setLoading(false);
    }
  }, [refreshMeta]);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  // Real-time WebSocket connection when logged in
  useEffect(() => {
    if (!user) {
      if (socket) socket.disconnect();
      setSocket(null);
      return;
    }
    const s = io(API_ORIGIN || '/', { withCredentials: true, transports: ['websocket', 'polling'] });
    s.on('notification:new', () => {
      setUnreadNotifs((c) => c + 1);
    });
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [user?.id]);

  const login = async (payload) => {
    const d = await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(payload) });
    setUser(d.user);
    await refreshMeta();
    return d.user;
  };

  const register = async (payload) => {
    const d = await apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
    setUser(d.user);
    await refreshMeta();
    return d.user;
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {}
    setUser(null);
    setWishlistIds(new Set());
    setUnreadNotifs(0);
  };

  const toggleWishlist = async (listingId) => {
    if (wishlistIds.has(listingId)) {
      await apiRequest(`/wishlist/${listingId}`, { method: 'DELETE' });
      setWishlistIds((prev) => {
        const next = new Set(prev);
        next.delete(listingId);
        return next;
      });
      return false;
    }
    await apiRequest(`/wishlist/${listingId}`, { method: 'POST' });
    setWishlistIds((prev) => new Set(prev).add(listingId));
    return true;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        wishlistIds,
        unreadNotifs,
        setUnreadNotifs,
        socket,
        login,
        register,
        logout,
        loadUser,
        toggleWishlist
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
