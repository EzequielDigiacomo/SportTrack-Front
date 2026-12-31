// API Base URL - El proxy de Vite redirige /api → http://localhost:5029/api
export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

/** URL pública canónica del front (Live, links compartidos). */
export const PUBLIC_APP_URL = (
    import.meta.env.VITE_PUBLIC_APP_URL || 'https://sporttrack.pro'
).replace(/\/$/, '')

/** Link público de resultados en vivo de un evento. */
export const liveResultsUrl = (eventoId) => `${PUBLIC_APP_URL}/resultados/${eventoId}`

// API Endpoints
export const ENDPOINTS = {
    // Auth
    AUTH: {
        LOGIN: '/auth/login',
        REGISTER: '/auth/register',
    },

    // Participantes (Atletas)
    PARTICIPANTES: {
        BASE: '/participantes',
        BY_CLUB: (clubId) => `/participantes/club/${clubId}`,
    },

    // Clubes
    CLUBES: '/clubes',

    // Federaciones
    FEDERACIONES: '/federaciones',

    // Eventos
    EVENTOS: {
        BASE: '/eventos',
        PROXIMOS: '/eventos/proximos',
    },

    // Inscripciones
    INSCRIPCIONES: {
        BASE: '/inscripciones',
        BY_EVENTO_PRUEBA: (id) => `/inscripciones/evento-prueba/${id}`,
        REGISTRO: '/inscripciones/registro',
    },

    // Fases
    FASES: {
        BASE: '/fases',
        BY_EVENTO_PRUEBA: (id) => `/fases/EventoPrueba/${id}`,
        GENERAR: (id) => `/fases/Generar/${id}`,
        GENERAR_LARGADA_MARATON: '/fases/GenerarLargadaMaraton',
        PROMOVER: (id) => `/fases/Promover/${id}`,
        BY_EVENTO: (id) => `/eventos/${id}/fases`,
        BATCH_UPDATE: '/fases/BatchUpdate',
    },

    // Resultados
    RESULTADOS: {
        BATCH_UPDATE: '/resultados/BatchUpdate',
        BY_FASE: (id) => `/resultados/Fase/${id}`,
    },

    TIMING_OUTBOX: {
        BASE: '/timing-outbox',
        PENDING: '/timing-outbox/pending',
        FLUSH: '/timing-outbox/flush',
        COMMIT: (faseId) => `/timing-outbox/${faseId}/commit`,
        REMOVE: (faseId) => `/timing-outbox/${faseId}`,
    },

    // Catalogos
    BOTES: '/botes',
    CATEGORIAS: '/categorias',
    DISTANCIAS: '/distancias',

    // SaaS
    SAAS: {
        PLANES: '/saas/planes',
        ASIGNAR_PLAN: '/saas/asignar-plan',
        STATUS: '/saas/clubes-status',
        TOGGLE_ACTIVO: (id) => `/saas/clubes/${id}/toggle-activo`,
        METRICS: '/saas/global-metrics',
    },

    // Mensajes privados
    MENSAJES: {
        HILOS: '/mensajes/hilos',
        HILO: (id) => `/mensajes/hilos/${id}`,
        MASIVO: '/mensajes/hilos/masivo',
        CAMPANAS: '/mensajes/campanas',
        CAMPANA: (id) => `/mensajes/campanas/${id}`,
        RESPONDER: (id) => `/mensajes/hilos/${id}/responder`,
        LEER: (id) => `/mensajes/hilos/${id}/leer`,
        NO_LEIDOS: '/mensajes/no-leidos/count',
    },

    AUDITORIA: {
        BASE: '/Auditoria',
        POR_EVENTOS: '/Auditoria/por-eventos',
        CLIENT_ACTION: '/Auditoria/client-action',
        BY_ID: (id) => `/Auditoria/${id}`,
        SIN_PROBLEMAS: (eventoId) => `/Auditoria/por-evento/${eventoId}/sin-problemas`,
    },
}

// Application Constants
export const APP_NAME = 'SportTrack'
export const APP_VERSION = '1.0.0'

// Pagination
export const DEFAULT_PAGE_SIZE = 20
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

// Local Storage Keys
export const STORAGE_KEYS = {
    AUTH_TOKEN: 'sporttrack_auth_token',
    REFRESH_TOKEN: 'sporttrack_refresh_token',
    USER_DATA: 'sporttrack_user_data',
    THEME: 'sporttrack_theme',
    SIDEBAR_PINNED: 'sporttrack_sidebar_pinned',
    NAV_LAYOUT: 'sporttrack_nav_layout',
    PENDING_AUDIT_ACTIONS: 'sporttrack_pending_audit_actions',
}
