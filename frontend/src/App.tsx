import { Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './contexts/AuthContext'
import { CartProvider } from './contexts/CartContext'
import { FavoritesProvider } from './contexts/FavoritesContext'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import OnboardingPage from './pages/OnboardingPage'
import DashboardPage from './pages/DashboardPage'
import CalendarPage from './pages/CalendarPage'
import AddCropPage from './pages/AddCropPage'
import MapPage from './pages/MapPage'
import PricingPage from './pages/PricingPage'
import PaymentSuccessPage from './pages/PaymentSuccessPage'
import NurseryRegisterPage from './pages/NurseryRegisterPage'
import AdminPage from './pages/AdminPage'
import ContactPage from './pages/ContactPage'
import BlogPage from './pages/BlogPage'
import BlogPostPage from './pages/BlogPostPage'
import AboutPage from './pages/AboutPage'
import CabinetPage from './pages/CabinetPage'
import AdminKnowledgePage from './pages/AdminKnowledgePage'
import KnowledgePage from './pages/KnowledgePage'
import ArticlePage from './pages/ArticlePage'
import CarePopoverDemo from './pages/CarePopoverDemo'
import UnsubscribePage from './pages/UnsubscribePage'
import AgronomPage from './pages/AgronomPage'
import ShopPage from './pages/ShopPage'
import ProductPage from './pages/ProductPage'
import CartPage from './pages/CartPage'
import ShopOrderSuccessPage from './pages/ShopOrderSuccessPage'
import FavoritesPage from './pages/FavoritesPage'

export default function App() {
  return (
    <AuthProvider>
    <CartProvider>
    <FavoritesProvider>
      <Toaster
        position="top-right"
        toastOptions={{ duration: 4000, style: { fontFamily: 'inherit', fontSize: '14px' } }}
      />
      <Routes>
        {/* Public auth pages — no Layout shell */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Protected full-screen pages (own layout) */}
        <Route element={<ProtectedRoute />}>
          <Route path="/onboarding" element={<OnboardingPage />} />
        </Route>

        {/* Marketing + app pages — inside Layout shell */}
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:id" element={<BlogPostPage />} />
          <Route path="/knowledge" element={<KnowledgePage />} />
          <Route path="/knowledge/:slug" element={<ArticlePage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/shop" element={<ShopPage />} />
          <Route path="/shop/cart" element={<CartPage />} />
          <Route path="/shop/favorites" element={<FavoritesPage />} />
          <Route path="/shop/order/success" element={<ShopOrderSuccessPage />} />
          <Route path="/shop/:id" element={<ProductPage />} />
          <Route path="/unsubscribe" element={<UnsubscribePage />} />
          <Route path="/care-popover-demo" element={<CarePopoverDemo />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/cabinet" element={<CabinetPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/agronom" element={<AgronomPage />} />
            <Route path="/crops/add" element={<AddCropPage />} />
            <Route path="/nurseries/register" element={<NurseryRegisterPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/admin/knowledge" element={<AdminKnowledgePage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/payment/success" element={<PaymentSuccessPage />} />
          </Route>
        </Route>
      </Routes>
    </FavoritesProvider>
    </CartProvider>
    </AuthProvider>
  )
}
