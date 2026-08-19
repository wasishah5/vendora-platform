import { Navigate, Routes, Route } from 'react-router-dom';
import AppLayout from './layouts/AppLayout.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import VendorLayout from './layouts/VendorLayout.jsx';
import AccountLayout from './layouts/AccountLayout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Products from './pages/Products.jsx';
import ProductDetail from './pages/ProductDetail.jsx';
import Shops from './pages/Shops.jsx';
import VendorShop from './pages/VendorShop.jsx';
import Search from './pages/Search.jsx';
import Cart from './pages/Cart.jsx';
import Wishlist from './pages/Wishlist.jsx';
import Addresses from './pages/account/Addresses.jsx';
import Checkout from './pages/Checkout.jsx';
import OrdersSuccess from './pages/orders/Success.jsx';
import OrdersFailed from './pages/orders/Failed.jsx';
import MyOrders from './pages/orders/MyOrders.jsx';
import OrderDetail from './pages/orders/OrderDetail.jsx';
import NotificationsPage from './pages/Notifications.jsx';
import MessagesPage from './pages/Messages.jsx';
import VendorDashboard from './pages/VendorDashboard.jsx';
import VendorProductsList from './pages/vendor/ProductsList.jsx';
import VendorProductForm from './pages/vendor/ProductForm.jsx';
import VendorOrdersList from './pages/vendor/OrdersList.jsx';
import VendorOrderDetail from './pages/vendor/OrderDetail.jsx';
import VendorApprovalsList from './pages/admin/VendorApprovalsList.jsx';
import VendorDetail from './pages/admin/VendorDetail.jsx';
import CategoriesList from './pages/admin/CategoriesList.jsx';
import AdminDashboard from './pages/admin/Dashboard.jsx';
import AdminUsersList from './pages/admin/UsersList.jsx';
import AdminOrdersList from './pages/admin/OrdersList.jsx';
import AdminOrderDetail from './pages/admin/OrderDetail.jsx';
import AdminReports from './pages/admin/Reports.jsx';
import NotFound from './pages/NotFound.jsx';
import { useAuthBootstrap } from './hooks/useAuthBootstrap.js';

export default function App() {
  useAuthBootstrap();

  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Buyer storefront */}
        <Route path="/products" element={<Products />} />
        <Route path="/products/:slug" element={<ProductDetail />} />
        <Route path="/shops" element={<Shops />} />
        <Route path="/shops/:slug" element={<VendorShop />} />
        <Route path="/search" element={<Search />} />
        <Route path="/cart" element={<Cart />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/messages" element={<MessagesPage />} />
        </Route>

        <Route element={<ProtectedRoute roles={['buyer']} />}>
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/orders/success" element={<OrdersSuccess />} />
          <Route path="/orders/failed" element={<OrdersFailed />} />
          <Route path="/orders" element={<MyOrders />} />
          <Route path="/orders/:id" element={<OrderDetail />} />
          <Route path="/account" element={<AccountLayout />}>
            <Route index element={<Navigate to="addresses" replace />} />
            <Route path="addresses" element={<Addresses />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute roles={['vendor']} />}>
          <Route path="/vendor" element={<VendorLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<VendorDashboard />} />
            <Route path="products" element={<VendorProductsList />} />
            <Route path="products/new" element={<VendorProductForm mode="create" />} />
            <Route path="products/:id/edit" element={<VendorProductForm mode="edit" />} />
            <Route path="orders" element={<VendorOrdersList />} />
            <Route path="orders/:id" element={<VendorOrderDetail />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="vendors" element={<VendorApprovalsList />} />
            <Route path="vendors/:id" element={<VendorDetail />} />
            <Route path="users" element={<AdminUsersList />} />
            <Route path="categories" element={<CategoriesList />} />
            <Route path="orders" element={<AdminOrdersList />} />
            <Route path="orders/:id" element={<AdminOrderDetail />} />
            <Route path="reports" element={<AdminReports />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

