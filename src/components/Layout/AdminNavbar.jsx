import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import ThemeToggle from '../Common/ThemeToggle';
import SigdefSwitchButton from './SigdefSwitchButton';
import NavLayoutToggle from './NavLayoutToggle';
import logoSportTrackMark from '../../assets/logo-sporttrack-mark.png';
import './AdminNavbar.css';

const AdminNavbar = ({ navItems, user, logo, onLogout, navLayout, onNavLayoutChange }) => {
    const location = useLocation();
    const [menuOpen, setMenuOpen] = useState(false);
    const adminBase = location.pathname.startsWith('/admin') ? '/admin' : '/super';

    const resolveNavPath = (item) => {
        if (item.isExternal || item.path.startsWith('/')) return item.path;
        if (item.path === '') return adminBase;
        return `${adminBase}/${item.path}`;
    };

    const midpoint = Math.ceil(navItems.length / 2);
    const rows = [navItems.slice(0, midpoint), navItems.slice(midpoint)];

    const renderLink = (item) => (
        <NavLink
            key={item.id}
            to={resolveNavPath(item)}
            end={item.exact}
            className={({ isActive }) => `admin-navbar-link ${isActive ? 'active' : ''}`}
            onClick={() => setMenuOpen(false)}
        >
            <span>{item.label}</span>
            {item.showDot && item.unreadCount > 0 && (
                <span className="admin-navbar-dot" aria-label={`${item.unreadCount} mensajes sin leer`}>
                    {item.unreadCount > 99 ? '99+' : item.unreadCount}
                </span>
            )}
        </NavLink>
    );

    return (
        <header className="admin-navbar glass-effect">
            <div className="admin-navbar-bar">
                <button
                    type="button"
                    className="admin-navbar-menu-btn"
                    onClick={() => setMenuOpen((open) => !open)}
                    aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
                    aria-expanded={menuOpen}
                >
                    {menuOpen ? <X size={22} /> : <Menu size={22} />}
                </button>

                <div className="admin-navbar-brand">
                    <img src={logoSportTrackMark} alt="" className="admin-navbar-logo" />
                    <span className="admin-navbar-name">SportTrack</span>
                    <SigdefSwitchButton compact />
                </div>

                <nav className="admin-navbar-links desktop-nav" aria-label="Secciones">
                    {rows.map((row, index) => (
                        <div className="admin-navbar-row" key={index}>
                            {row.map(renderLink)}
                        </div>
                    ))}
                </nav>

                <div className="admin-navbar-actions">
                    <span className="admin-navbar-user">{user?.username}</span>
                    <NavLayoutToggle layout={navLayout} onChange={onNavLayoutChange} />
                    <ThemeToggle />
                    <button type="button" className="admin-navbar-logout" onClick={onLogout} title="Cerrar sesión" aria-label="Cerrar sesión">
                        <LogOut size={18} />
                    </button>
                </div>
            </div>

            {menuOpen && (
                <nav className="admin-navbar-mobile" aria-label="Secciones">
                    {navItems.map(renderLink)}
                </nav>
            )}
        </header>
    );
};

export default AdminNavbar;
