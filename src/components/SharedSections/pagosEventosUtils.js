export const formatMontoEvento = (value) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    }).format(Number(value) || 0);

export const formatDiaEvento = (value) => {
    if (!value) return '-';
    const [y, m, d] = String(value).substring(0, 10).split('-');
    return y && m && d ? `${d}/${m}/${y}` : '-';
};

export const esDeudaEvento = (c) => c.estado === 'pendiente' || c.estado === 'vencido';

export const agruparCobrosPorAtleta = (cobros = []) => {
    const map = new Map();
    cobros.forEach((c) => {
        const key = String(c.participanteId);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(c);
    });
    return map;
};

