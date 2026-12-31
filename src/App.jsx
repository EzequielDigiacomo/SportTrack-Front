import { Routes, Route, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import MainLayout from './components/Layout/MainLayout'
import Home from './pages/Home/Home'
import ClubDashboard from './pages/ClubAdmin/Dashboard'
import SuperDashboard from './pages/Super/Dashboard'
import LiveResults from './pages/Home/LiveResults.jsx'
import Login from './pages/Auth/Login'
import SsoHandoff from './pages/Auth/SsoHandoff'
import JudgesDashboard from './pages/Judges/JudgesDashboard'
import StarterDashboard from './pages/Judges/StarterDashboard'
import FinisherDashboard from './pages/Judges/FinisherDashboard'
import ManualTiming from './pages/Judges/ManualTiming'
import JuezControlDashboard from './pages/JuezControl/JuezControlDashboard'
import ControlesSection from './pages/ClubAdmin/sections/ControlesSection'
import ProtectedRoute from './components/Common/ProtectedRoute'
import { useToast } from './context/ToastContext'
import ToastContainer from './components/Common/ToastContainer'
import JudgesLayout from './components/Layout/JudgesLayout'
import NotificationCenter from './components/Common/NotificationCenter'
import AppFooter from './components/Layout/AppFooter'
import { useAuth } from './context/AuthContext'
import PlanDetails from './pages/Home/PlanDetails'
import CambiosPublicosPage from './pages/Public/CambiosPublicosPage'
import {
    canSeeEventNotifications,
    canSeeMessageNotifications,
    canSeeOperationalNotifications,
} from './utils/notificationHelpers'

function ScrollToTop() {
    const { pathname } = useLocation()
    useEffect(() => {
        window.scrollTo(0, 0)
    }, [pathname])
    return null
}

function App() {
    const { toasts, removeToast } = useToast()
    const { user } = useAuth()
    

    const location = useLocation();

    const showNotificationCenter = user && (
        location.pathname.startsWith('/club') ||
        location.pathname.startsWith('/super') ||
        location.pathname.startsWith('/admin') ||
        location.pathname.startsWith('/juez-control') ||
        location.pathname.startsWith('/jueces')
    ) && (
        canSeeOperationalNotifications(user) ||
        canSeeMessageNotifications(user) ||
        canSeeEventNotifications(user)
    );

    return (
        <div className="app-shell">
        <ScrollToTop />
        <div className="app-shell-content">
        <Routes>
            {/* Rutas públicas */}
            <Route path="/login" element={<MainLayout><Login /></MainLayout>} />
            <Route path="/sso" element={<SsoHandoff />} />
            <Route path="/" element={<MainLayout><Home /></MainLayout>} />
            <Route path="/planes/:id" element={<MainLayout><PlanDetails /></MainLayout>} />
            <Route path="/resultados/:id" element={<MainLayout><LiveResults /></MainLayout>} />
            <Route path="/cambios/:token" element={<MainLayout><CambiosPublicosPage /></MainLayout>} />

            {/* Panel de Clubs (Protegido) */}
            <Route path="/club/*" element={
                <ProtectedRoute requiredRole="Club">
                    <MainLayout><ClubDashboard /></MainLayout>
                </ProtectedRoute>
            } />

            {/* Panel Admin/Federativo (Protegido) */}
            <Route path="/super/*" element={
                <ProtectedRoute requiredRole={['Admin', 'SuperAdmin']}>
                    <SuperDashboard />
                </ProtectedRoute>
            } />
            <Route path="/admin/*" element={
                <ProtectedRoute requiredRole={['Admin', 'SuperAdmin']}>
                    <SuperDashboard />
                </ProtectedRoute>
            } />

            {/* Panel Juez de Control (Protegido — rol JuezControl o Admin) */}
            <Route path="/juez-control/*" element={
                <ProtectedRoute requiredRole={['Admin', 'SuperAdmin', 'JuezControl']} requiereControlesLive>
                    <JudgesLayout>
                        <JuezControlDashboard />
                    </JudgesLayout>
                </ProtectedRoute>
            } />

            <Route path="/control-tecnico" element={
                <ProtectedRoute requiredRole={['Admin', 'SuperAdmin', 'ControlTecnico']} requiereControlesLive>
                    <JudgesLayout>
                        <ControlesSection />
                    </JudgesLayout>
                </ProtectedRoute>
            } />
            <Route path="/jueces" element={<ProtectedRoute requiredRole={['Admin', 'SuperAdmin', 'Largador', 'Cronometrista', 'JuezControl', 'ControlTecnico']} requiereControlesLive><JudgesLayout><JudgesDashboard /></JudgesLayout></ProtectedRoute>} />
            <Route path="/jueces/largador" element={<ProtectedRoute requiredRole={['Admin', 'SuperAdmin', 'Largador', 'ControlTecnico']} requiereControlesLive><JudgesLayout><StarterDashboard /></JudgesLayout></ProtectedRoute>} />
            <Route path="/jueces/llegada" element={<ProtectedRoute requiredRole={['Admin', 'SuperAdmin', 'Cronometrista', 'ControlTecnico']} requiereControlesLive><JudgesLayout><FinisherDashboard /></JudgesLayout></ProtectedRoute>} />
            {/* Carga manual: SportTrack S/M/L (no exige consolas juez / Ecosistema) */}
            <Route path="/jueces/carga-manual" element={<ProtectedRoute requiredRole={['Admin', 'SuperAdmin']}><JudgesLayout><ManualTiming /></JudgesLayout></ProtectedRoute>} />
        </Routes>
        {showNotificationCenter && <NotificationCenter />}
        </div>
        <AppFooter />
        <ToastContainer toasts={toasts} removeToast={removeToast} />
        </div>
    )
}

export default App


