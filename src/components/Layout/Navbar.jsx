import { Link, useLocation, useNavigate } from 'react-router-dom'
import { User, LogOut } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getDashboardPathForRole } from '../../utils/authHelpers'
import ThemeToggle from '../Common/ThemeToggle'
import logo from '../../assets/logo-sporttrack.png'
import SigdefSwitchButton from './SigdefSwitchButton'
import './Navbar.css'

function Navbar() {
    const location = useLocation()
    const navigate = useNavigate()
    const { isAuthenticated, logout, user } = useAuth()

    const handleLogout = async () => {
        await logout()
        navigate('/login')
    }

    const isActive = (path) => {
        if (path === '/') return location.pathname === '/'
        return location.pathname.startsWith(path)
    }

    return (
        <nav className="navbar glass-effect">
            <div className="navbar-container container">
                <div className="navbar-brand-pair">
                    <Link to="/" className="navbar-brand">
                        <img src={logo} alt="SportTrack Logo" className="navbar-logo-img" />
                        <span className="navbar-title gradient-text">SportTrack</span>
                    </Link>
                    <SigdefSwitchButton />
                </div>

                <div className="navbar-actions-container">
                    <ThemeToggle />

                    {isAuthenticated ? (
                        <div className="navbar-actions">
                            <button 
                                className="btn-icon-nav" 
                                onClick={() => {
                                    if (!user?.rol) { navigate('/'); return; }
                                    navigate(getDashboardPathForRole(user.rol));
                                }}
                                title="Mi Dashboard"
                            >
                                <User size={22} color="var(--color-primary)" />
                            </button>
                            <button 
                                className="btn-icon-nav danger" 
                                onClick={handleLogout}
                                title="Cerrar Sesión"
                            >
                                <LogOut size={22} color="var(--color-error)" />
                            </button>
                        </div>
                    ) : (
                        location.pathname !== '/login' && (
                            <Link
                                to="/login"
                                className="btn-login-nav"
                                onClick={() => window.scrollTo(0, 0)}
                            >
                                Acceder
                            </Link>
                        )
                    )}
                </div>
            </div>
        </nav>
    )
}

export default Navbar
