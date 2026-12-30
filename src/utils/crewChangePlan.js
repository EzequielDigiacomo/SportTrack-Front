import { formatNombreApellido } from './athleteName';

export const inscIdOf = (insc) => Number(insc?.id || insc?.Id || 0);
export const eventoPruebaIdOf = (insc) => Number(insc?.eventoPruebaId || insc?.EventoPruebaId || 0);
export const titularIdOf = (insc) => Number(insc?.participanteId || insc?.ParticipanteId || 0);

export const seatsOfInscripcion = (insc) => {
    const titular = titularIdOf(insc);
    const extras = [...(insc?.tripulantes || insc?.Tripulantes || [])]
        .map((t) => ({
            id: Number(t.participanteId || t.ParticipanteId || 0),
            pos: Number(t.posicionEnBote || t.PosicionEnBote || 0),
        }))
        .filter((t) => t.id > 0 && t.id !== titular)
        .sort((a, b) => a.pos - b.pos);

    const seats = [];
    if (titular) seats.push(titular);
    extras.forEach((t) => {
        if (!seats.includes(t.id)) seats.push(t.id);
    });
    return seats;
};

export const boatLabelOf = (insc) => {
    const dorsal = titularIdOf(insc);
    return dorsal ? `bote ${dorsal}` : `inscripción ${inscIdOf(insc)}`;
};

export const occupancyOfPrueba = (inscripciones, eventoPruebaId) => {
    const map = new Map();
    (inscripciones || []).forEach((insc) => {
        if (eventoPruebaIdOf(insc) !== Number(eventoPruebaId)) return;
        seatsOfInscripcion(insc).forEach((pid, idx) => {
            map.set(pid, {
                inscripcionId: inscIdOf(insc),
                posicion: idx + 1,
                boat: boatLabelOf(insc),
            });
        });
    });
    return map;
};

const nombreParticipante = (pid, inscripciones, atletas) => {
    const atleta = (atletas || []).find((a) => Number(a.id ?? a.Id ?? a.participanteId ?? a.ParticipanteId) === Number(pid));
    if (atleta) {
        const label = formatNombreApellido(atleta);
        if (label) return label;
    }
    for (const insc of inscripciones || []) {
        if (titularIdOf(insc) === Number(pid)) {
            return insc.participanteNombreCompleto || insc.ParticipanteNombreCompleto || `Atleta ${pid}`;
        }
        const extra = (insc.tripulantes || insc.Tripulantes || []).find(
            (t) => Number(t.participanteId || t.ParticipanteId) === Number(pid)
        );
        if (extra) {
            return extra.participanteNombreCompleto || extra.ParticipanteNombreCompleto || `Atleta ${pid}`;
        }
    }
    return `Atleta ${pid}`;
};

export const opcionesTripulacion = ({ atletas, inscripcion, inscripciones, clubId }) => {
    const occupancy = occupancyOfPrueba(inscripciones, eventoPruebaIdOf(inscripcion));
    const editId = inscIdOf(inscripcion);
    const club = Number(clubId || inscripcion?.clubId || inscripcion?.ClubId || inscripcion?.participanteClubId || inscripcion?.ParticipanteClubId || 0) || null;
    const cat = Number(inscripcion?.categoriaId || inscripcion?.CategoriaId || 0) || null;
    const sex = Number(inscripcion?.sexoId || inscripcion?.SexoId || 0) || null;
    const byId = new Set();
    const byName = new Set();

    return (atletas || [])
        .filter((a) => {
            const aClub = Number(a.clubId || a.ClubId || a.idClub || 0) || null;
            const aCat = Number(a.categoriaId || a.CategoriaId || a.categoria?.id || 0) || null;
            const aSex = Number(a.sexoId || a.SexoId || a.sexo?.id || 0) || null;
            if (club && aClub && aClub !== club) return false;
            if (cat && aCat !== cat) return false;
            if (sex && sex !== 3 && aSex !== sex) return false;
            const id = Number(a.id ?? a.Id ?? a.participanteId ?? a.ParticipanteId ?? 0);
            const label = formatNombreApellido(a).toLowerCase();
            if (!id || byId.has(id)) return false;
            if (label && byName.has(label)) return false;
            byId.add(id);
            if (label) byName.add(label);
            return true;
        })
        .map((a) => {
            const id = Number(a.id ?? a.Id ?? a.participanteId ?? a.ParticipanteId);
            const nombre = formatNombreApellido(a);
            const occ = occupancy.get(id);
            let grupo = 'libre';
            let label = nombre;
            if (occ && occ.inscripcionId === editId) {
                grupo = 'actual';
                label = `${nombre} · este bote, pos. ${occ.posicion}`;
            } else if (occ) {
                grupo = 'otro';
                label = `${nombre} · ya en ${occ.boat}, pos. ${occ.posicion}`;
            }
            return { id, label, grupo, nombre };
        })
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
};

export const planCambioTripulacion = ({ inscripciones, editInscripcion, draftSeats, atletas }) => {
    const editId = inscIdOf(editInscripcion);
    const original = seatsOfInscripcion(editInscripcion);
    const draft = (draftSeats || []).map((x) => Number(x) || 0);

    if (draft.length !== original.length || draft.some((id) => !id)) {
        return { ok: false, error: 'El bote tiene que quedar completo. No puede quedar un lugar vacío.' };
    }
    if (new Set(draft).size !== draft.length) {
        return { ok: false, error: 'Hay atletas duplicados en el bote.' };
    }

    const occupancy = occupancyOfPrueba(inscripciones, eventoPruebaIdOf(editInscripcion));
    const originalSet = new Set(original);
    const draftSet = new Set(draft);
    const leavers = original.filter((id) => !draftSet.has(id));
    const enterers = draft.filter((id) => !originalSet.has(id));

    const nextByBoat = new Map();
    (inscripciones || [])
        .filter((insc) => eventoPruebaIdOf(insc) === eventoPruebaIdOf(editInscripcion))
        .forEach((insc) => nextByBoat.set(inscIdOf(insc), seatsOfInscripcion(insc)));

    const holes = [];
    const moves = [];

    enterers.forEach((pid) => {
        const occ = occupancy.get(pid);
        if (!occ || occ.inscripcionId === editId) return;
        const seats = [...(nextByBoat.get(occ.inscripcionId) || [])];
        const pos = seats.indexOf(pid);
        if (pos < 0) return;
        seats[pos] = 0;
        nextByBoat.set(occ.inscripcionId, seats);
        holes.push({
            inscripcionId: occ.inscripcionId,
            posicion: pos + 1,
            boat: occ.boat,
            saleId: pid,
        });
        moves.push({
            participanteId: pid,
            nombre: nombreParticipante(pid, inscripciones, atletas),
            fromBoat: occ.boat,
            fromPos: occ.posicion,
            toBoat: boatLabelOf(editInscripcion),
            toPos: draft.indexOf(pid) + 1,
        });
    });

    nextByBoat.set(editId, draft);

    if (holes.length > leavers.length) {
        return { ok: false, error: 'No se puede dejar un bote incompleto ni un atleta libre al intercambiar.' };
    }

    const unusedLeavers = [...leavers];
    holes.forEach((hole) => {
        const destSeatIndex = draft.findIndex((id) => id === hole.saleId);
        const preferred = destSeatIndex >= 0 ? original[destSeatIndex] : 0;
        const leaver = unusedLeavers.includes(preferred) ? preferred : unusedLeavers[0];
        unusedLeavers.splice(unusedLeavers.indexOf(leaver), 1);
        const seats = [...(nextByBoat.get(hole.inscripcionId) || [])];
        seats[hole.posicion - 1] = leaver;
        nextByBoat.set(hole.inscripcionId, seats);
        moves.push({
            participanteId: leaver,
            nombre: nombreParticipante(leaver, inscripciones, atletas),
            fromBoat: boatLabelOf(editInscripcion),
            fromPos: original.indexOf(leaver) + 1,
            toBoat: hole.boat,
            toPos: hole.posicion,
        });
    });

    if ([...nextByBoat.values()].some((seats) => seats.some((id) => !id))) {
        return { ok: false, error: 'El intercambio dejaría un bote incompleto.' };
    }

    const boats = [...nextByBoat.entries()]
        .filter(([id, seats]) => {
            const insc = (inscripciones || []).find((item) => inscIdOf(item) === id);
            return seatsOfInscripcion(insc).join(',') !== seats.join(',');
        })
        .map(([id, seats]) => ({ inscripcionId: id, seats }));

    return { ok: true, boats, moves, freed: unusedLeavers };
};

export const payloadTripulacion = (seats) => ({
    participanteId: seats[0],
    tripulantes: seats.slice(1).map((pid, idx) => ({ participanteId: pid, posicionEnBote: idx + 2 })),
});

export const textoMovimiento = (move) =>
    `${move.nombre} sale de ${move.fromBoat}, posición ${move.fromPos}, y entra a ${move.toBoat}, posición ${move.toPos}.`;
