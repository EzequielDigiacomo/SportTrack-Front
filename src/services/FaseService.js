import api from './api';
import { ENDPOINTS } from '../utils/constants';

const FaseService = {
    getByEventoPrueba: async (eventoPruebaId, { refresh = false } = {}) => {
        const response = await api.get(ENDPOINTS.FASES.BY_EVENTO_PRUEBA(eventoPruebaId), {
            params: { _ts: Date.now(), ...(refresh ? { refresh: true } : {}) },
        });
        return response.data;
    },
    generar: async (eventoPruebaId) => {
        const response = await api.post(ENDPOINTS.FASES.GENERAR(eventoPruebaId));
        return response.data;
    },
    /** Maratón: una fase "Largada" con todos los inscritos del grupo. */
    generarLargadaMaraton: async (eventoPruebaIds) => {
        const response = await api.post(ENDPOINTS.FASES.GENERAR_LARGADA_MARATON, {
            eventoPruebaIds,
        });
        return response.data;
    },
    generarManual: async (eventoPruebaId, placements) => {
        const response = await api.post(`${ENDPOINTS.FASES.BASE}/GenerarManual/${eventoPruebaId}`, placements);
        return response.data;
    },
    promover: async (eventoPruebaId) => {
        const response = await api.post(ENDPOINTS.FASES.PROMOVER(eventoPruebaId));
        return response.data;
    },
    getProgresionAudit: async (eventoPruebaId) => {
        const response = await api.get(`${ENDPOINTS.FASES.BASE}/ProgresionAudit/${eventoPruebaId}`);
        return response.data;
    },
    delete: async (id) => {
        await api.delete(`${ENDPOINTS.FASES.BASE}/${id}`);
    },
    iniciar: async (id, startTimeIso = null) => {
        const qs = startTimeIso ? `?startTime=${encodeURIComponent(startTimeIso)}` : '';
        const response = await api.post(`${ENDPOINTS.FASES.BASE}/${id}/Iniciar${qs}`);
        return response.data;
    },
    finalizar: async (id) => {
        const response = await api.post(`${ENDPOINTS.FASES.BASE}/${id}/Finalizar`);
        return response.data;
    },
    reiniciar: async (id, { motivo, categoria } = {}) => {
        const response = await api.post(`${ENDPOINTS.FASES.BASE}/${id}/Reiniciar`, {
            motivo,
            categoria,
        });
        return response.data;
    },
    enviarARevision: async (id) => {
        const response = await api.post(`${ENDPOINTS.FASES.BASE}/${id}/EnviarARevision`);
        return response.data;
    },
    getByEvento: async (eventoId, { refresh = false } = {}) => {
        const url = ENDPOINTS.FASES.BY_EVENTO(eventoId);
        // refresh=true invalida caché live del servidor; _ts evita caché del browser.
        const response = await api.get(url, {
            params: { _ts: Date.now(), ...(refresh ? { refresh: true } : {}) },
            timeout: 120000,
        });
        return response.data;
    },
    batchUpdate: async (dto) => {
        const response = await api.post(ENDPOINTS.FASES.BATCH_UPDATE, dto, { timeout: 120000 });
        return response.data;
    },
    updateDetails: async (id, details) => {
        const response = await api.put(`${ENDPOINTS.FASES.BASE}/${id}/details`, details);
        return response.data;
    }
};

export default FaseService;
