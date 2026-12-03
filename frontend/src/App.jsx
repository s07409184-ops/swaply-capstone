import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Layout, ProtectedRoute, RoleRoute } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { ItemDetailsPage } from './pages/ItemDetailsPage';
import { ContactPage, ForgotPasswordPage, LoginPage, SignupPage } from './pages/AuthPages';
import { AddItemPage, EditProfilePage, ProfilePage, WardrobePage, WishlistPage } from './pages/AccountPages';
import { MessagesPage, NotificationsPage, RequestsPage, ReviewsPage, TransactionsPage } from './pages/ActivityPages';
import { DashboardPage } from './pages/DashboardPage';
import { AboutPage, FaqPage, HowItWorksPage, LegalPage, ReportPage, StatusPage } from './pages/StaticPages';

function ReviewsRoute() {
  const { id } = useParams();
  return <ReviewsPage userIdParam={id} />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/item/:id" element={<ItemDetailsPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/privacy" element={<LegalPage kind="privacy" />} />
            <Route path="/terms" element={<LegalPage kind="terms" />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/profile/:id" element={<ProfilePage />} />
            <Route path="/reviews/:id" element={<ReviewsRoute />} />

            <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
            <Route path="/edit-profile" element={<ProtectedRoute><EditProfilePage /></ProtectedRoute>} />
            <Route path="/add-item" element={<ProtectedRoute><AddItemPage /></ProtectedRoute>} />
            <Route path="/wardrobe" element={<ProtectedRoute><WardrobePage /></ProtectedRoute>} />
            <Route path="/wishlist" element={<ProtectedRoute><WishlistPage /></ProtectedRoute>} />
            <Route path="/requests" element={<ProtectedRoute><RequestsPage /></ProtectedRoute>} />
            <Route path="/transactions" element={<ProtectedRoute><TransactionsPage /></ProtectedRoute>} />
            <Route path="/reviews" element={<ProtectedRoute><ReviewsPage /></ProtectedRoute>} />
            <Route path="/messages" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />

            <Route
              path="/dashboard"
              element={
                <RoleRoute roles={['admin', 'moderator']}>
                  <DashboardPage />
                </RoleRoute>
              }
            />
            <Route path="/access-denied" element={<StatusPage code="403" />} />
            <Route path="*" element={<StatusPage code="404" />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  );
}
