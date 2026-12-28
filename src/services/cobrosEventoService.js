import api from './api';

const CobrosEventoService = {
    get: async (fedId) => {
        const query = fedId ? `?idFederacion=${encodeURIComponent(String(fedId))}` : '';
        const { data } = await api.get(`/pagos/eventos${query}`);
        return {
            eventos: data?.eventos || [],
            cobros: (data?.cobros || []).map((c) => ({ ...c, idClub: c.idClub ?? c.clubId ?? null })),
        };
    },
    cobrar: async (payload) => (await api.post('/pagos/eventos/cobrar', payload)).data,
    cambiarEstado: async (ids, pagado) => (await api.put('/pagos/eventos/estado', { ids, pagado })).data,
    configurar: async (eventoId, payload) => (await api.put(`/pagos/eventos/${eventoId}/configuracion`, payload)).data,
};

export default CobrosEventoService;
