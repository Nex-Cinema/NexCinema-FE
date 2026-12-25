import { lazy, Suspense } from 'react';
import { Route, Routes, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/Auth/ProtectedRoute';
import { Toaster } from 'react-hot-toast';
import ClientLayout from './layouts/ClientLayout';
import { hostedPreview, sampleCinema } from './utils/hostedPreview';
import AuthLayout from './layouts/AuthLayout';

// Client Pages
import Home from './pages/Client/Home';
const HoldStatus = sampleCinema && lazy(() => import('./pages/Client/HoldStatus'));
const MovieDetails = lazy(() => import('./pages/Client/MovieDetails'));
const BookingEntry = lazy(() => import('./pages/Client/BookingEntry'));
const MoviesPage = lazy(() => import('./pages/Client/MoviesPage'));
const Login = lazy(() => import('./pages/Auth/Login'));
const Register = !hostedPreview && lazy(() => import('./pages/Auth/Register'));
const ForgotPassword = !hostedPreview && lazy(() => import('./pages/Auth/ForgotPassword'));
const ClientProfile = lazy(() => import('./pages/Client/Profile'));
const VNPayReturn = !hostedPreview && lazy(() => import('./pages/Client/VNPayReturn'));
const SeatMap3DPreview = lazy(() => import('./pages/Client/SeatMap3DPreview'));
const SystemErrorPage = lazy(() => import('./pages/SystemErrorPage'));

// Admin Pages
const Rooms = !hostedPreview && lazy(() => import('./pages/Admin/Rooms'));
const Movies = !hostedPreview && lazy(() => import('./pages/Admin/Movies'));
const MovieEditor = !hostedPreview && lazy(() => import('./pages/Admin/MovieEditor'));
const SeatMaps = !hostedPreview && lazy(() => import('./pages/Admin/SeatMaps'));
const Pricing = !hostedPreview && lazy(() => import('./pages/Admin/Pricing'));
const Showtimes = !hostedPreview && lazy(() => import('./pages/Admin/Showtimes'));
const Stats = !hostedPreview && lazy(() => import('./pages/Admin/Stats'));
const SeatMapTemplates = !hostedPreview && lazy(() => import('./pages/Admin/SeatMapTemplates'));
const Customers = !hostedPreview && lazy(() => import('./pages/Admin/Customers'));
const Transactions = !hostedPreview && lazy(() => import('./pages/Admin/Transactions'));
const PaymentGateways = !hostedPreview && lazy(() => import('./pages/Admin/PaymentGateways'));
const CheckIn = !hostedPreview && lazy(() => import('./pages/Admin/CheckIn'));
const CounterSales = !hostedPreview && lazy(() => import('./pages/Admin/CounterSales'));

function App() {
  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            background: "var(--navy-light)",
            color: "var(--client-surface)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: "14px",
          },
          success: {
            iconTheme: {
              primary: "var(--color-emerald-500)",
              secondary: "var(--client-surface)",
            },
          },
          error: {
            iconTheme: {
              primary: "var(--color-red-500)",
              secondary: "var(--client-surface)",
            },
          },
        }}
      />
      <Suspense fallback={<div className="client-page-state" role="status"><span className="client-loader" />Đang tải…</div>}>
      <Routes>
        {sampleCinema && <Route path="/giu-ghe" element={<HoldStatus />} />}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          {!hostedPreview && <Route path="/register" element={<Register />} />}
          {!hostedPreview && <Route path="/forgot-password" element={<ForgotPassword />} />}
        </Route>

        <Route element={<ClientLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/movie/:id" element={<MovieDetails />} />
          <Route path="/booking/:showtimeId" element={<BookingEntry />} />
          {(import.meta.env.DEV || hostedPreview) && <Route path="/seat-map-3d" element={<SeatMap3DPreview />} />}
          <Route path="/movies/now-showing" element={<MoviesPage key="now" initialType="now" />} />
          <Route path="/movies/coming-soon" element={<MoviesPage key="soon" initialType="soon" />} />

          <Route element={<ProtectedRoute allowedRoles={["CUSTOMER"]} />}>
            <Route path="/profile" element={<ClientProfile />} />
            {!hostedPreview && <Route path="/payment/vnpay-return" element={<VNPayReturn />} />}
          </Route>
        </Route>

        {/* === ADMIN ROUTES (Role: ADMIN) === */}
        {!hostedPreview && <Route element={<ProtectedRoute allowedRoles={["ADMIN"]} />}>
          <Route path="/admin" element={<Navigate to="/admin/stats" replace />} />
          <Route path="/admin/check-in" element={<CheckIn />} />
          <Route path="/admin/counter-sales" element={<CounterSales />} />
          <Route path="/admin/rooms" element={<Rooms />} />
          <Route path="/admin/rooms/:roomId/seats" element={<SeatMaps />} />
          <Route path="/admin/movies" element={<Movies />} />
          <Route path="/admin/movies/new" element={<MovieEditor />} />
          <Route path="/admin/movies/:id" element={<MovieEditor />} />
          <Route path="/admin/seat-templates" element={<SeatMapTemplates />} />
          <Route path="/admin/pricing" element={<Pricing />} />
          <Route path="/admin/showtimes" element={<Showtimes />} />
          <Route path="/admin/customers" element={<Customers />} />
          <Route path="/admin/transactions" element={<Transactions />} />
          <Route path="/admin/payment-gateways" element={<PaymentGateways />} />
          <Route path="/admin/stats" element={<Stats />} />
        </Route>}

        <Route path="/403" element={<SystemErrorPage code={403} />} />
        <Route path="/404" element={<SystemErrorPage code={404} />} />
        <Route path="*" element={<Navigate to="/404" replace />} />
      </Routes>
      </Suspense>
    </>
  );
}

export default App;
