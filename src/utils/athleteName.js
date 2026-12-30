/** Nombre visible: Nombre Apellido, igual que el resto de las vistas. */
export const formatNombreApellido = (persona, fallback = '') => {
    if (!persona) return fallback;
    const nombre = persona.nombre || persona.Nombre || '';
    const apellido = persona.apellido || persona.Apellido || '';
    const label = `${nombre} ${apellido}`.trim();
    return label || fallback;
};
