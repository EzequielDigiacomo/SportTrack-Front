import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import AuthService from '../../services/AuthService';
import { getDashboardPathForRole, getUserRole } from '../../utils/authHelpers';

// El código es de un solo uso. En desarrollo React remonta el efecto: reutilizar la misma promesa evita canjearlo dos veces.
let pendingExchange = null;
const exchangeHandoffOnce = (code) => {
    if (!pendingExchange || pendingExchange.code !== code) {
        pendingExchange = { code, promise: AuthService.exchangeHandoff(code) };
    }
    return pendingExchange.promise;
};

const SsoHandoff = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { login } = useAuth();
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        const code = (searchParams.get('code') || '').trim();

        const openSession = async () => {
            if (!code) {
                setError('El acceso desde SIGDEF no es válido.');
                return;
            }

            try {
                const data = await exchangeHandoffOnce(code);
                if (cancelled) return;
                const token = data.token || data.Token;
                login(data, token);
                navigate(getDashboardPathForRole(getUserRole(data)), { replace: true });
            } catch (err) {
                if (cancelled) return;
                setError(err?.message || 'No se pudo abrir SportTrack con la sesión de SIGDEF.');
            }
        };

        openSession();
        return () => {
            cancelled = true;
        };
    }, [searchParams, login, navigate]);

    return (
        <div style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#0a0c12',
            color: '#e2e8f0',
            padding: '2rem',
            textAlign: 'center',
        }}>
            <div>
                <p style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>
                    {error ? 'No se pudo ingresar' : 'Abriendo SportTrack…'}
                </p>
                {error && (
                    <>
                        <p style={{ margin: '0.75rem 0 1.25rem', color: '#94a3b8' }}>{error}</p>
                        <button
                            type="button"
                            onClick={() => navigate('/login', { replace: true })}
                            style={{
                                padding: '0.7rem 1.1rem',
                                borderRadius: '8px',
                                border: '1px solid rgba(255,255,255,0.2)',
                                background: 'rgba(255,255,255,0.08)',
                                color: '#fff',
                                cursor: 'pointer',
                            }}
                        >
                            Ir al login
                        </button>
                    </>
                )}
            </div>
        </div>
    );
};

export default SsoHandoff;
