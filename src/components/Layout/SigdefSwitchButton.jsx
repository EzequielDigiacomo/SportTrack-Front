import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import api from '../../services/api';
import { canOpenSigdef, sigdefHandoffUrl } from '../../utils/sigdefBridge';
import logoSigdef from '../../assets/logo_sigdef.png';
import './SigdefSwitchButton.css';

const SigdefSwitchButton = ({ compact = false }) => {
    const { user, isAuthenticated } = useAuth();
    const { addToast } = useToast();
    const [opening, setOpening] = useState(false);

    if (!isAuthenticated || !canOpenSigdef(user)) return null;

    const openSigdef = async () => {
        if (opening) return;
        setOpening(true);
        try {
            const response = await api.post('/auth/handoff', { target: 'sigdef' });
            const code = response?.data?.code || response?.data?.Code;
            if (!code) {
                throw new Error('No se pudo preparar el acceso a SIGDEF.');
            }
            window.location.assign(sigdefHandoffUrl(code));
        } catch (error) {
            const message = error?.status === 404
                ? 'Todavía no se pudo abrir SIGDEF. El servidor necesita la actualización del acceso directo.'
                : (error?.message || 'No se pudo abrir SIGDEF con tu sesión.');
            addToast(message, 'error');
            setOpening(false);
        }
    };

    return (
        <button
            type="button"
            className={`sigdef-switch-btn${compact ? ' is-compact' : ''}`}
            onClick={openSigdef}
            disabled={opening}
            title="Abrir SIGDEF con tu sesión"
            aria-label="Abrir SIGDEF con tu sesión"
        >
            <img src={logoSigdef} alt="" className="sigdef-switch-img" />
            {!compact && <span className="sigdef-switch-label">SIGDEF</span>}
        </button>
    );
};

export default SigdefSwitchButton;
