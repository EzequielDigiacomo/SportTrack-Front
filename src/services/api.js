import axios from 'axios'
import { API_BASE_URL, STORAGE_KEYS } from '../utils/constants'
import { getStoredAuthToken } from '../utils/authHelpers'
import { isNativePlatform } from '../utils/platformUtils'
import { getUserFacingError } from '../utils/userFacingError'

const isNative = isNativePlatform()

// Create axios instance
const CLIENT_APP = 'sporttrack';

const api = axios.create({
    baseURL: API_BASE_URL,
    // En Capacitor las cookies cross-origin rompen el login (CORS).
    // En nativo usamos solo Bearer token.
    withCredentials: !isNative,
    timeout: isNative ? 45000 : 30000,
    headers: {
        'Content-Type': 'application/json',
        'X-Client-App': CLIENT_APP,
    },
})

// Interceptor de solicitud - Bearer en header (cookie cross-origin puede fallar)
api.interceptors.request.use(
    (config) => {
        const token = getStoredAuthToken();
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        config.headers['X-Client-App'] = 'sporttrack';
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Response interceptor - Handle errors globally
api.interceptors.response.use(
    (response) => {
        return response
    },
    async (error) => {
        const originalRequest = error.config

        // Manejar 401 No autorizado (Sesión expirada)
        if (error.response?.status === 401) {
            const url = originalRequest?.url || '';
            if (!url.includes('/auth/handoff') && !url.includes('/auth/login')) {
                const sentAuth = originalRequest?.headers?.Authorization || originalRequest?.headers?.authorization || '';
                const sentToken = String(sentAuth).replace(/^Bearer\s+/i, '');
                const currentToken = getStoredAuthToken();
                // Un 401 de arranque sin token no debe borrar un ingreso SSO que terminó mientras /auth/me estaba en vuelo.
                if (!currentToken || (sentToken && sentToken === currentToken)) {
                    localStorage.removeItem(STORAGE_KEYS.USER_DATA);
                    localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
                }
            }
            return Promise.reject(error);
        }

        const errorMessage = getUserFacingError(error)

        const isSilent = originalRequest?.silent === true;

        if (!isSilent) {
            console.error('API Error:', error.response?.data || error.message);

            const baseURL = error.config?.baseURL || API_BASE_URL;
            const fullUrl = `${baseURL || ''}${error.config?.url || ''}`;

            console.error('API Context:', {
                status: error.response?.status,
                message: errorMessage,
                url: error.config?.url,
                baseURL,
                fullUrl,
            })
        }

        return Promise.reject({
            status: error.response?.status,
            message: errorMessage,
            data: error.response?.data,
        })
    }
)

export default api
