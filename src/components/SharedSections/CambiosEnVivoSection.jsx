import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Link2, Plus, Minus, Trash2, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import EventoService from '../../services/EventoService';
import FaseService from '../../services/FaseService';
import AtletaService from '../../services/AtletaService';
import ClubService from '../../services/ClubService';
import InscripcionService from '../../services/InscripcionService';
import timingSignalRService from '../../services/TimingSignalRService';
import { PUBLIC_APP_URL } from '../../utils/constants';
import { getUserFacingError } from '../../utils/userFacingError';
import { formatNombreApellido } from '../../utils/athleteName';
import {
    formatPruebaName,
    CATEGORIA_NAMES,
    BOTE_NAMES,
    SEXO_NAMES,
    getDistanciaLabel,
} from '../../utils/pruebaLabelUtils';
import ConfirmDialog from '../Common/ConfirmDialog';
import './AdminSections.css';
import './CambiosEnVivoSection.css';

const labelFaseCambios = (f) => {
    const pruebaLabel = formatPruebaName(f.prueba || f.Prueba, { forceBuild: true });
    const faseNombre = f.nombreFase || f.NombreFase || f.nombre || f.Nombre || '';
    return faseNombre ? `${pruebaLabel} — ${faseNombre}` : pruebaLabel;
};

/** Título compacto: #3 K1 1000m Cadete Masculino — Serie 1 */
const labelStartListFase = (f, raceNumber) => {
    if (!f) return '';
    const ep = f.prueba || f.Prueba;
    const inner = ep?.prueba || ep?.Prueba || ep;
    const catId = inner?.categoria?.id || inner?.categoriaId;
    const botId = inner?.bote?.id || inner?.boteId;
    const sexId = inner?.sexoId || inner?.sexo?.id || inner?.SexoId;
    const catFull = CATEGORIA_NAMES[catId] || inner?.categoria?.nombre || 'Cat';
    const catShort = String(catFull).replace(/\s*\([^)]*\)\s*/g, '').trim();
    const bot = BOTE_NAMES[botId] || inner?.bote?.tipo || inner?.bote?.nombre || 'Bote';
    const dist = getDistanciaLabel(inner || {});
    const sex = SEXO_NAMES[sexId] || inner?.sexoNombre || inner?.sexo?.nombre || '';
    const serie = f.nombreFase || f.NombreFase || f.nombre || f.Nombre || '';
    const head = [`#${raceNumber}`, bot, dist, catShort, sex].filter(Boolean).join(' ');
    return serie ? `${head} — ${serie}` : head;
};

const getAtletaId = (a) =>
    Number(a?.id ?? a?.Id ?? a?.participanteId ?? a?.ParticipanteId ?? 0) || null;

const getFaseEventoPruebaId = (faseObj) =>
    Number(
        faseObj?.eventoPruebaId
        || faseObj?.EventoPruebaId
        || faseObj?.prueba?.id
        || faseObj?.Prueba?.id
        || faseObj?.prueba?.eventoPruebaId
        || 0
    ) || null;

const addParticipanteIds = (resultadoOrInsc, into) => {
    const titular = Number(
        resultadoOrInsc?.participanteId
        || resultadoOrInsc?.ParticipanteId
        || 0
    );
    if (titular) into.add(titular);
    (resultadoOrInsc?.tripulantes || resultadoOrInsc?.Tripulantes || []).forEach((t) => {
        const pid = Number(t?.participanteId || t?.ParticipanteId || 0);
        if (pid) into.add(pid);
    });
};

/** Atletas ya anotados en la prueba (todas las series/fases de ese EventoPrueba). */
const collectInscritosEnPrueba = (fasesList, eventoPruebaId, inscripciones = []) => {
    const ids = new Set();
    const epId = Number(eventoPruebaId) || 0;
    if (!epId) return ids;
    (fasesList || []).forEach((f) => {
        if (getFaseEventoPruebaId(f) !== epId) return;
        (f.resultados || f.Resultados || []).forEach((r) => addParticipanteIds(r, ids));
    });
    (inscripciones || []).forEach((insc) => addParticipanteIds(insc, ids));
    return ids;
};

const getAtletaClubId = (a) => Number(a?.clubId || a?.ClubId || a?.idClub || 0) || null;
const getAtletaCategoriaId = (a) =>
    Number(a?.categoriaId || a?.CategoriaId || a?.categoria?.id || a?.Categoria?.id || 0) || null;

const getFasePruebaInner = (faseObj) => {
    const ep = faseObj?.prueba || faseObj?.Prueba;
    return ep?.prueba || ep?.Prueba || ep;
};

const getFaseCategoriaId = (faseObj) => {
    const inner = getFasePruebaInner(faseObj);
    return Number(
        inner?.categoria?.id
        || inner?.categoriaId
        || inner?.CategoriaId
        || inner?.Categoria?.id
        || 0
    ) || null;
};

const getFaseSexoId = (faseObj) => {
    const inner = getFasePruebaInner(faseObj);
    return Number(
        inner?.sexoId
        || inner?.SexoId
        || inner?.sexo?.id
        || inner?.Sexo?.id
        || 0
    ) || null;
};

const getAtletaSexoId = (a) =>
    Number(a?.sexoId || a?.SexoId || a?.sexo?.id || a?.Sexo?.id || 0) || null;

const getMaxTripulantes = (boteNombre) => {
    if (!boteNombre) return 1;
    const n = String(boteNombre).toLowerCase();
    if (n.includes('k2') || n.includes('c2') || n.includes('doble')) return 2;
    if (n.includes('k4') || n.includes('c4') || n.includes('cuadruple') || n.includes('cuádruple')) return 4;
    return 1;
};

const getFaseBoteTipo = (faseObj) => {
    const inner = getFasePruebaInner(faseObj);
    return inner?.bote?.tipo || inner?.bote?.nombre || inner?.Bote?.Tipo || '';
};

const dedupeAtletas = (list) => {
    const byId = new Set();
    const byName = new Set();
    const out = [];
    for (const a of list || []) {
        const id = Number(a.id ?? a.Id ?? a.participanteId ?? a.ParticipanteId ?? 0);
        const label = formatNombreApellido(a).toLowerCase();
        if (id) {
            if (byId.has(id)) continue;
            byId.add(id);
        }
        if (label) {
            if (byName.has(label)) continue;
            byName.add(label);
        }
        out.push(a);
    }
    return out;
};

const sortAtletasByName = (list) =>
    dedupeAtletas(list).sort((a, b) => {
        const ap = formatNombreApellido(a);
        const bp = formatNombreApellido(b);
        return ap.localeCompare(bp, 'es');
    });

/** Formato visible: Nombre Apellido */
const formatClubAthleteName = (a, fallback = '—') => formatNombreApellido(a, fallback);

/** Asientos 1..N con id y etiqueta según inscripción del club. */
const crewSeatsFromResultado = (r, atletasById) => {
    const seats = [];
    const titularId = Number(r.participanteId || r.ParticipanteId || 0) || null;
    if (titularId) {
        seats.push({
            pos: 1,
            id: titularId,
            label: formatClubAthleteName(
                atletasById.get(titularId),
                r.participanteNombre || r.ParticipanteNombre || '—'
            ),
        });
    }
    const trip = [...(r.tripulantes || r.Tripulantes || [])].sort(
        (a, b) => (a.posicionEnBote || a.PosicionEnBote || 0) - (b.posicionEnBote || b.PosicionEnBote || 0)
    );
    trip.forEach((t, idx) => {
        const pid = Number(t.participanteId || t.ParticipanteId || 0) || null;
        if (!pid) return;
        seats.push({
            pos: idx + 2,
            id: pid,
            label: formatClubAthleteName(
                atletasById.get(pid),
                t.participanteNombreCompleto || t.ParticipanteNombreCompleto || '—'
            ),
        });
    });
    return seats;
};

const toDateInput = (value) => {
    if (!value) return '';
    const s = String(value);
    return s.length >= 10 ? s.substring(0, 10) : s;
};

/** Mismo club + misma categoría + mismo sexo (si la prueba no es Mixto). */
const filterAtletasElegibles = (list, { clubId, clubNombre, categoriaId, sexoId }) => {
    const club = clubId ? Number(clubId) : null;
    const cat = categoriaId ? Number(categoriaId) : null;
    const sex = sexoId ? Number(sexoId) : null;
    return (list || []).filter((a) => {
        const aClub = getAtletaClubId(a);
        const aCat = getAtletaCategoriaId(a);
        const aSex = getAtletaSexoId(a);
        const sameClub = club
            ? aClub === club
            : clubNombre
                ? String(a.clubNombre || a.ClubNombre || '') === String(clubNombre)
                : false;
        if (!sameClub) return false;
        if (cat && aCat !== cat) return false;
        // 3 = Mixto → no filtrar por sexo
        if (sex && sex !== 3 && aSex !== sex) return false;
        return true;
    });
};

const CambiosEnVivoSection = () => {
    const [eventos, setEventos] = useState([]);
    const [eventoId, setEventoId] = useState('');
    const [fases, setFases] = useState([]);
    const [faseId, setFaseId] = useState('');
    const [msg, setMsg] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [laneDraft, setLaneDraft] = useState({});
    const [tokens, setTokens] = useState([]);
    const [atletas, setAtletas] = useState([]);
    const [confirmBaja, setConfirmBaja] = useState({ show: false, resultado: null, force: false });
    const [addBoteOpen, setAddBoteOpen] = useState(false);
    const [addForm, setAddForm] = useState({ clubId: '', seats: [''], carril: '' });
    const [addBoteError, setAddBoteError] = useState(null);
    const [clubes, setClubes] = useState([]);
    const [editCrew, setEditCrew] = useState(null); // { resultado, seats[] }
    const [selectedSeatKey, setSelectedSeatKey] = useState(null); // `${resultadoId}:${participanteId}`
    const [editAthlete, setEditAthlete] = useState(null); // { id, form, loading, saving }
    const [refreshing, setRefreshing] = useState(false);
    const [inscritosPruebaIds, setInscritosPruebaIds] = useState(() => new Set());
    const [linksOpen, setLinksOpen] = useState(true);

    useEffect(() => {
        (async () => {
            try {
                const data = await EventoService.getAll();
                setEventos(data || []);
                if (data?.length) setEventoId(String(data[0].id));
            } catch (e) {
                setMsg({ type: 'error', text: getUserFacingError(e) });
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    const loadFases = async (evId, { keepFaseId = false, refresh = false } = {}) => {
        if (!evId) return;
        try {
            const data = await FaseService.getByEvento(evId, { refresh });
            const list = Array.isArray(data) ? data : [];
            setFases(list);
            setFaseId((prev) => {
                if (keepFaseId && prev && list.some((f) => String(f.id) === String(prev))) {
                    return String(prev);
                }
                return list[0] ? String(list[0].id) : '';
            });
        } catch (e) {
            setMsg({ type: 'error', text: getUserFacingError(e) });
        }
    };

    const loadTokens = async (evId) => {
        if (!evId) return;
        try {
            const data = await InscripcionService.listTokensCambios(evId);
            setTokens(data || []);
        } catch {
            setTokens([]);
        }
    };

    useEffect(() => {
        if (!eventoId) return;
        loadFases(eventoId);
        loadTokens(eventoId);
        setSelectedSeatKey(null);
        setEditAthlete(null);
        setAddBoteOpen(false);
    }, [eventoId]);

    useEffect(() => {
        if (!eventoId) return undefined;
        let cancelled = false;
        timingSignalRService.onGlobalStartListUpdated((payload) => {
            if (cancelled) return;
            const changedEventoId = payload?.eventoId ?? payload?.EventoId;
            if (changedEventoId && String(changedEventoId) !== String(eventoId)) return;
            refreshFase({ silent: true });
        });
        timingSignalRService.connect(eventoId, null, 'Cambios en vivo', 'Admin').catch(() => {});
        return () => {
            cancelled = true;
            timingSignalRService.onGlobalStartListUpdated(null);
        };
    }, [eventoId]);

    useEffect(() => {
        setSelectedSeatKey(null);
        setEditAthlete(null);
        setAddBoteOpen(false);
    }, [faseId]);

    const fase = useMemo(
        () => fases.find((f) => String(f.id) === String(faseId)),
        [fases, faseId]
    );

    const faseIndex = useMemo(
        () => fases.findIndex((f) => String(f.id) === String(faseId)),
        [fases, faseId]
    );

    const startListHeading = useMemo(
        () => labelStartListFase(fase, faseIndex >= 0 ? faseIndex + 1 : '?'),
        [fase, faseIndex]
    );

    const goPrevFase = () => {
        if (faseIndex > 0) setFaseId(String(fases[faseIndex - 1].id));
    };

    const goNextFase = () => {
        if (faseIndex >= 0 && faseIndex < fases.length - 1) {
            setFaseId(String(fases[faseIndex + 1].id));
        }
    };

    const faseCategoriaId = useMemo(() => getFaseCategoriaId(fase), [fase]);
    const faseSexoId = useMemo(() => getFaseSexoId(fase), [fase]);
    const seatsNeeded = useMemo(() => getMaxTripulantes(getFaseBoteTipo(fase)), [fase]);

    const atletasById = useMemo(() => {
        const map = new Map();
        (atletas || []).forEach((a) => {
            const id = Number(a.id || a.Id || a.participanteId || a.ParticipanteId);
            if (id) map.set(id, a);
        });
        return map;
    }, [atletas]);

    const clubesOrdenados = useMemo(
        () => [...(clubes || [])].sort((a, b) =>
            String(a.nombre || a.Nombre || '').localeCompare(String(b.nombre || b.Nombre || ''), 'es')
        ),
        [clubes]
    );

    const eventoPruebaId = useMemo(() => getFaseEventoPruebaId(fase), [fase]);

    const atletasAddBote = useMemo(() => {
        if (!addForm.clubId) return [];
        return sortAtletasByName(
            filterAtletasElegibles(atletas, {
                clubId: addForm.clubId,
                categoriaId: faseCategoriaId,
                sexoId: faseSexoId,
            }).filter((a) => {
                const id = getAtletaId(a);
                return id && !inscritosPruebaIds.has(id);
            })
        );
    }, [atletas, addForm.clubId, faseCategoriaId, faseSexoId, inscritosPruebaIds]);

    const resultados = useMemo(() => {
        const list = fase?.resultados || fase?.Resultados || [];
        return [...list].sort((a, b) => (a.carril || a.Carril || 0) - (b.carril || b.Carril || 0));
    }, [fase]);

    const resultadoIdsKey = useMemo(
        () => resultados.map((r) => r.id || r.Id).filter(Boolean).join(','),
        [resultados]
    );

    useEffect(() => {
        const fromFases = collectInscritosEnPrueba(fases, eventoPruebaId);
        setInscritosPruebaIds(fromFases);
        if (!eventoPruebaId) return undefined;
        let cancelled = false;
        InscripcionService.getByEventoPrueba(eventoPruebaId)
            .then((inscripciones) => {
                if (cancelled) return;
                setInscritosPruebaIds(collectInscritosEnPrueba(fases, eventoPruebaId, inscripciones));
            })
            .catch(() => {
                /* Las start lists del evento ya cubren a quienes están en carrera. */
            });
        return () => {
            cancelled = true;
        };
    }, [fases, eventoPruebaId, resultadoIdsKey]);

    // Reconstruir draft solo con resultados de la fase actual (evita IDs viejos de otra serie).
    useEffect(() => {
        setLaneDraft((prev) => {
            const draft = {};
            resultados.forEach((r) => {
                const id = r.id || r.Id;
                if (id == null) return;
                const key = String(id);
                const prevVal = prev[id] ?? prev[key];
                draft[id] = prevVal !== undefined && prevVal !== ''
                    ? prevVal
                    : (r.carril ?? r.Carril ?? '');
            });
            return draft;
        });
    }, [faseId, resultadoIdsKey]);

    const flash = (type, text) => setMsg({ type, text });

    const refreshFase = async ({ silent = false } = {}) => {
        if (!eventoId) return;
        if (!silent) setRefreshing(true);
        try {
            await Promise.all([
                loadFases(eventoId, { keepFaseId: true, refresh: true }),
                loadTokens(eventoId),
            ]);
            try {
                const [all, clubs] = await Promise.all([
                    AtletaService.getAll(),
                    ClubService.getAll(),
                ]);
                setAtletas(all || []);
                setClubes(clubs || []);
            } catch {
                /* ignore */
            }
            if (!silent) flash('ok', 'Start list actualizada.');
        } finally {
            if (!silent) setRefreshing(false);
        }
    };

    const removeResultadoLocal = (resultadoId) => {
        const rid = Number(resultadoId);
        if (!rid) return;
        setFases((prev) => prev.map((f) => {
            const res = f.resultados || f.Resultados || [];
            if (!res.some((x) => Number(x.id || x.Id) === rid)) return f;
            const next = res.filter((x) => Number(x.id || x.Id) !== rid);
            return { ...f, resultados: next, Resultados: next };
        }));
        setLaneDraft((prev) => {
            const copy = { ...prev };
            delete copy[rid];
            delete copy[String(rid)];
            return copy;
        });
    };

    const saveLanes = async () => {
        if (!faseId) return;
        setSaving(true);
        try {
            const idsFase = new Set(
                resultados.map((r) => Number(r.id || r.Id)).filter((n) => n > 0)
            );
            const asignaciones = Object.entries(laneDraft)
                .filter(([resultadoId, c]) => idsFase.has(Number(resultadoId)) && Number(c) > 0)
                .map(([resultadoId, carril]) => ({
                    resultadoId: Number(resultadoId),
                    carril: Number(carril),
                }));
            if (!asignaciones.length) {
                flash('error', 'No hay carriles para guardar en esta fase.');
                return;
            }
            await InscripcionService.liveReasignarCarriles(Number(faseId), asignaciones);
            flash('ok', 'Carriles actualizados (sin mover horarios).');
            await refreshFase({ silent: true });
        } catch (e) {
            flash('error', getUserFacingError(e));
        } finally {
            setSaving(false);
        }
    };

    const openAthleteQuickEdit = async (participanteId) => {
        if (!participanteId) return;
        setEditAthlete({ id: participanteId, form: null, loading: true, saving: false });
        try {
            const data = await AtletaService.getById(participanteId);
            setEditAthlete({
                id: participanteId,
                loading: false,
                saving: false,
                form: {
                    nombre: data.nombre || data.Nombre || '',
                    apellido: data.apellido || data.Apellido || '',
                    dni: data.dni || data.Dni || data.documento || data.Documento || '',
                    fechaNacimiento: toDateInput(data.fechaNacimiento || data.FechaNacimiento),
                    sexoId: data.sexoId || data.SexoId || 1,
                    clubId: data.clubId || data.ClubId || null,
                    categoriaId: data.categoriaId || data.CategoriaId || null,
                    email: data.email || data.Email || '',
                    pais: data.pais || data.Pais || '',
                    pagoAfiliacionAlDia: data.pagoAfiliacionAlDia ?? data.PagoAfiliacionAlDia ?? true,
                },
            });
        } catch (e) {
            setEditAthlete(null);
            flash('error', getUserFacingError(e));
        }
    };

    const handleAthleteSeatClick = (resultadoId, participanteId) => {
        const key = `${resultadoId}:${participanteId}`;
        if (selectedSeatKey === key) {
            openAthleteQuickEdit(participanteId);
            return;
        }
        setSelectedSeatKey(key);
    };

    const saveAthleteQuickEdit = async () => {
        if (!editAthlete?.id || !editAthlete.form) return;
        setEditAthlete((prev) => (prev ? { ...prev, saving: true } : prev));
        try {
            const f = editAthlete.form;
            await AtletaService.update(editAthlete.id, {
                nombre: f.nombre,
                apellido: f.apellido,
                dni: f.dni,
                fechaNacimiento: f.fechaNacimiento,
                sexoId: f.sexoId,
                clubId: f.clubId,
                categoriaId: f.categoriaId,
                email: f.email,
                pais: f.pais,
                pagoAfiliacionAlDia: f.pagoAfiliacionAlDia,
            });
            flash('ok', 'Atleta actualizado.');
            setEditAthlete(null);
            // Refrescar caché local + fase para reflejar nombres
            try {
                const all = await AtletaService.getAll();
                setAtletas(all || []);
            } catch {
                /* ignore */
            }
            await refreshFase({ silent: true });
        } catch (e) {
            flash('error', getUserFacingError(e));
            setEditAthlete((prev) => (prev ? { ...prev, saving: false } : prev));
        }
    };

    const doBaja = async () => {
        const r = confirmBaja.resultado;
        if (!r) return;
        const inscId = Number(r.inscripcionId || r.InscripcionId || 0);
        const resultadoId = Number(r.id || r.Id || 0);
        if (!inscId) {
            flash('error', 'No se pudo identificar la inscripción a dar de baja.');
            return;
        }
        const force = !!confirmBaja.force;
        try {
            await InscripcionService.liveBaja(inscId, force);
            // Sacar de la grilla al toque; después sincronizar con el servidor.
            removeResultadoLocal(resultadoId);
            setConfirmBaja({ show: false, resultado: null, force: false });
            flash('ok', 'Bote dado de baja. Horarios de otras pruebas intactos.');
            await refreshFase({ silent: true });
        } catch (e) {
            const text = getUserFacingError(e);
            // Si hay tiempos oficiales, pedir confirmación forzada (mismo diálogo).
            if (!force && /tiempo oficial|force/i.test(text)) {
                setConfirmBaja((prev) => ({ ...prev, force: true }));
                flash('error', `${text} Confirmá de nuevo para forzar la baja.`);
                return;
            }
            flash('error', text);
        }
    };

    const generarLinks = async () => {
        try {
            const data = await InscripcionService.generarTokensCambios(Number(eventoId), {});
            setTokens(data || []);
            setLinksOpen(true);
            flash('ok', `Generados ${(data || []).length} links de cambios.`);
        } catch (e) {
            flash('error', getUserFacingError(e));
        }
    };

    const revocarToken = async (tokenId) => {
        try {
            await InscripcionService.revocarTokenCambios(Number(eventoId), tokenId);
            await loadTokens(eventoId);
            flash('ok', 'Link revocado.');
        } catch (e) {
            flash('error', getUserFacingError(e));
        }
    };

    const copyLink = async (token) => {
        const url = `${PUBLIC_APP_URL}/cambios/${token}`;
        try {
            await navigator.clipboard.writeText(url);
            flash('ok', 'Link copiado.');
        } catch {
            window.prompt('Copiá el link', url);
        }
    };

    const openCrewEdit = async (resultado) => {
        const inscId = resultado.inscripcionId || resultado.InscripcionId;
        try {
            const clubNombre = resultado.clubNombre || resultado.ClubNombre;
            const clubId = resultado.clubId || resultado.ClubId;
            const categoriaId = getFaseCategoriaId(fase);
            const sexoId = getFaseSexoId(fase);
            let pool = atletas || [];

            if (clubId) {
                const byClub = pool.filter((a) => getAtletaClubId(a) === Number(clubId));
                if (byClub.length === 0) {
                    try {
                        pool = await AtletaService.getByClub(clubId);
                    } catch {
                        pool = [];
                    }
                } else {
                    pool = byClub;
                }
            }

            let clubAtletas = sortAtletasByName(
                filterAtletasElegibles(pool, { clubId, clubNombre, categoriaId, sexoId })
            );

            // Mantener en el listado a quienes ya están en el bote (aunque el filtro falle por datos incompletos).
            const seats = [resultado.participanteId || resultado.ParticipanteId || ''];
            const trip = [...(resultado.tripulantes || resultado.Tripulantes || [])].sort(
                (a, b) => (a.posicionEnBote || a.PosicionEnBote || 0) - (b.posicionEnBote || b.PosicionEnBote || 0)
            );
            trip.forEach((t) => seats.push(t.participanteId || t.ParticipanteId));
            const seatIds = new Set(seats.map((id) => Number(id)).filter((n) => n > 0));
            const missing = (atletas || []).filter((a) => {
                const id = getAtletaId(a);
                return id && seatIds.has(id) && !clubAtletas.some((x) => getAtletaId(x) === id);
            });
            if (missing.length) clubAtletas = sortAtletasByName([...clubAtletas, ...missing]);

            // Ocultar a quienes ya están anotados en esta prueba (cualquier serie), salvo el bote actual.
            let ocupados = collectInscritosEnPrueba(fases, getFaseEventoPruebaId(fase));
            const epId = getFaseEventoPruebaId(fase);
            if (epId) {
                try {
                    const inscripciones = await InscripcionService.getByEventoPrueba(epId);
                    ocupados = collectInscritosEnPrueba(fases, epId, inscripciones);
                    setInscritosPruebaIds(ocupados);
                } catch {
                    /* Si falla el listado de inscripciones, alcanza con las start lists cargadas. */
                }
            }
            clubAtletas = clubAtletas.filter((a) => {
                const id = getAtletaId(a);
                if (!id) return false;
                if (seatIds.has(id)) return true;
                return !ocupados.has(id);
            });

            setEditCrew({
                resultado,
                inscId,
                seats: seats.map(String),
                seatCount: seats.length,
                atletas: clubAtletas,
                clubNombre,
                categoriaId,
                sexoId,
            });
        } catch (e) {
            flash('error', getUserFacingError(e));
        }
    };

    const saveCrew = async () => {
        if (!editCrew) return;
        const ids = editCrew.seats.map(Number);
        const expected = editCrew.seatCount || ids.length;
        if (ids.length !== expected || ids.some((n) => n <= 0)) {
            flash('error', 'El bote tiene que quedar completo. Solo se puede reemplazar a los atletas de las posiciones actuales.');
            return;
        }
        if (new Set(ids).size !== ids.length) {
            flash('error', 'Hay atletas duplicados en el bote.');
            return;
        }
        try {
            await InscripcionService.liveUpdateTripulacion(editCrew.inscId, {
                participanteId: ids[0],
                tripulantes: ids.slice(1).map((pid, idx) => ({ participanteId: pid, posicionEnBote: idx + 2 })),
            });
            flash('ok', 'Tripulación actualizada.');
            setEditCrew(null);
            await refreshFase({ silent: true });
        } catch (e) {
            flash('error', getUserFacingError(e));
        }
    };

    const openAddBote = () => {
        if (!faseId) {
            flash('error', 'Seleccioná una fase primero.');
            return;
        }
        setAddForm({
            clubId: '',
            seats: Array.from({ length: seatsNeeded }, () => ''),
            carril: '',
        });
        setAddBoteError(null);
        setAddBoteOpen(true);
    };

    const agregarBote = async () => {
        if (!fase) return;
        const ids = (addForm.seats || []).map(Number).filter((n) => n > 0);
        if (!addForm.clubId) {
            setAddBoteError('Seleccioná un club.');
            return;
        }
        if (ids.length < seatsNeeded) {
            setAddBoteError(`Esta prueba requiere ${seatsNeeded} atleta(s).`);
            return;
        }
        if (new Set(ids).size !== ids.length) {
            setAddBoteError('Hay atletas duplicados en el bote.');
            return;
        }
        setAddBoteError(null);
        try {
            await InscripcionService.liveAgregar({
                eventoPruebaId: fase.eventoPruebaId || fase.EventoPruebaId,
                faseId: Number(faseId),
                carril: addForm.carril ? Number(addForm.carril) : null,
                numeroCompetidor: String(ids[0]),
                participanteId: ids[0],
                tripulantes: ids.slice(1).map((pid, idx) => ({
                    participanteId: pid,
                    posicionEnBote: idx + 2,
                })),
            });
            flash('ok', 'Bote agregado a la fase (sin rearmar cronograma).');
            setAddBoteOpen(false);
            setAddBoteError(null);
            setAddForm({ clubId: '', seats: [''], carril: '' });
            await refreshFase({ silent: true });
        } catch (e) {
            setAddBoteError(getUserFacingError(e));
        }
    };

    // Precargar atletas y clubes al cambiar evento (admin)
    useEffect(() => {
        if (!eventoId) return;
        (async () => {
            try {
                const [all, clubs] = await Promise.all([
                    AtletaService.getAll(),
                    ClubService.getAll(),
                ]);
                setAtletas(all || []);
                setClubes(clubs || []);
            } catch {
                setAtletas([]);
                setClubes([]);
            }
        })();
    }, [eventoId]);

    if (loading) return <div className="loader-container"><div className="loader" /></div>;

    return (
        <div className="section-container fade-in">
            <div className="section-header">
                <h2>Cambios en vivo</h2>
                <p className="subtitle">
                    Admin: carriles, tripulación, altas/bajas. No mueve horarios de otras pruebas.
                </p>
            </div>

            {msg && (
                <div style={{
                    marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: 8,
                    background: msg.type === 'ok' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                    color: msg.type === 'ok' ? '#34d399' : '#f87171',
                }}>{msg.text}</div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="form-group" style={{ minWidth: 220 }}>
                    <label>Evento</label>
                    <select value={eventoId} onChange={(e) => setEventoId(e.target.value)}>
                        {eventos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                    </select>
                </div>
                <div className="form-group" style={{ minWidth: 320, flex: 1 }}>
                    <label>Fase / serie</label>
                    <select value={faseId} onChange={(e) => setFaseId(e.target.value)}>
                        {fases.length === 0 && (
                            <option value="">Sin fases generadas en este evento</option>
                        )}
                        {fases.map((f) => (
                            <option key={f.id} value={f.id}>
                                {labelFaseCambios(f)}
                            </option>
                        ))}
                    </select>
                </div>
                <button
                    className="btn-admin-secondary"
                    style={{ alignSelf: 'flex-end' }}
                    onClick={() => refreshFase()}
                    disabled={refreshing || !eventoId}
                    title="Recargar start list desde el servidor (sin caché)"
                >
                    <RefreshCw
                        size={16}
                        style={refreshing ? { animation: 'spin 1s linear infinite' } : undefined}
                    />
                    {refreshing ? 'Actualizando…' : 'Refrescar'}
                </button>
            </div>

            {/* Links mágicos */}
            <div className="glass-effect" style={{ padding: '1rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                            type="button"
                            className="cambios-vivo-collapse"
                            onClick={() => setLinksOpen((open) => !open)}
                            aria-expanded={linksOpen}
                            aria-label={linksOpen ? 'Minimizar links de cambios' : 'Mostrar links de cambios'}
                            title={linksOpen ? 'Minimizar' : 'Mostrar'}
                        >
                            {linksOpen ? <Minus size={16} /> : <Plus size={16} />}
                        </button>
                        <Link2 size={18} /> Links de cambios (pre-delegados)
                        {!linksOpen && tokens.length > 0 ? (
                            <span style={{ opacity: 0.7, fontWeight: 500, fontSize: '0.9rem' }}>
                                · {(() => {
                                    const activos = tokens.filter((t) => !t.revocado).length;
                                    return `${activos} ${activos === 1 ? 'activo' : 'activos'}`;
                                })()}
                            </span>
                        ) : null}
                    </h3>
                    <button className="btn-admin-primary" onClick={generarLinks}>Generar / renovar links</button>
                </div>
                {linksOpen && (tokens.length === 0 ? (
                    <p style={{ opacity: 0.7, marginTop: 8 }}>Sin links generados.</p>
                ) : (
                    <div className="admin-table-container" style={{ marginTop: 12 }}>
                        <table className="admin-table">
                            <thead>
                                <tr>
                                    <th>Club</th>
                                    <th>Expira</th>
                                    <th>Estado</th>
                                    <th>Usos</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {tokens.map((t) => (
                                    <tr key={t.id}>
                                        <td>{t.clubNombre}</td>
                                        <td>{t.expiraEn ? new Date(t.expiraEn).toLocaleString('es-AR') : '—'}</td>
                                        <td>{t.revocado ? 'Revocado' : 'Activo'}</td>
                                        <td>{t.usos}</td>
                                        <td style={{ display: 'flex', gap: 8 }}>
                                            {!t.revocado && (
                                                <>
                                                    <button className="btn-admin-secondary" onClick={() => copyLink(t.token)} title="Copiar">
                                                        <Copy size={14} />
                                                    </button>
                                                    <button className="btn-admin-secondary" onClick={() => revocarToken(t.id)}>Revocar</button>
                                                </>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ))}
            </div>

            {/* Grilla de carriles + navegación entre fases */}
            <div style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
                <button
                    type="button"
                    className="btn-admin-secondary"
                    onClick={goPrevFase}
                    disabled={faseIndex <= 0}
                    title="Prueba / serie anterior"
                    style={{
                        alignSelf: 'center',
                        padding: '0.75rem 0.5rem',
                        minWidth: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    <ChevronLeft size={28} />
                </button>

                <div className="admin-table-container glass-effect" style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.75rem 1rem 0.35rem', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0 }}>Start list / carriles</h3>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button className="btn-admin-secondary" disabled={!faseId} onClick={openAddBote} title="Agregar bote">
                                <Plus size={16} /> Agregar bote
                            </button>
                            <button className="btn-admin-primary" disabled={saving || !faseId} onClick={saveLanes}>
                                Guardar carriles
                            </button>
                        </div>
                    </div>
                    {startListHeading ? (
                        <p style={{
                            margin: '0 1rem 0.75rem',
                            fontSize: '0.95rem',
                            fontWeight: 600,
                            opacity: 0.9,
                            letterSpacing: '0.01em',
                        }}>
                            {startListHeading}
                        </p>
                    ) : null}
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Carril</th>
                                <th>Atletas / Club</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {resultados.map((r) => {
                                const seats = crewSeatsFromResultado(r, atletasById);
                                const clubLabel = r.clubSigla || r.ClubSigla || r.clubNombre || r.ClubNombre || '';
                                return (
                                    <tr key={r.id}>
                                        <td>
                                            <input
                                                type="number"
                                                min={1}
                                                style={{ width: 64 }}
                                                value={laneDraft[r.id] ?? ''}
                                                onChange={(e) => setLaneDraft((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                            />
                                        </td>
                                        <td>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                {seats.length === 0 && <span>—</span>}
                                                {seats.map((seat) => {
                                                    const key = `${r.id}:${seat.id}`;
                                                    const selected = selectedSeatKey === key;
                                                    return (
                                                        <button
                                                            key={key}
                                                            type="button"
                                                            onClick={() => handleAthleteSeatClick(r.id, seat.id)}
                                                            title={selected ? 'Click de nuevo para editar' : 'Click para seleccionar'}
                                                            style={{
                                                                all: 'unset',
                                                                cursor: 'pointer',
                                                                padding: '2px 6px',
                                                                borderRadius: 4,
                                                                lineHeight: 1.35,
                                                                background: selected ? 'rgba(59,130,246,0.28)' : 'transparent',
                                                                outline: selected ? '1px solid rgba(96,165,250,0.7)' : 'none',
                                                            }}
                                                        >
                                                            <span style={{ opacity: 0.7, marginRight: 6 }}>{seat.pos}-</span>
                                                            {seat.label}
                                                        </button>
                                                    );
                                                })}
                                                {clubLabel ? (
                                                    <span style={{ opacity: 0.65, fontSize: '0.9em', paddingLeft: 6 }}>{clubLabel}</span>
                                                ) : null}
                                            </div>
                                        </td>
                                        <td style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                            <button className="btn-admin-secondary" onClick={() => openCrewEdit(r)}>Tripulación</button>
                                            <button
                                                className="btn-admin-secondary"
                                                style={{ color: '#f87171' }}
                                                onClick={() => setConfirmBaja({ show: true, resultado: r, force: false })}
                                            >
                                                <Trash2 size={14} /> Baja
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            {resultados.length === 0 && (
                                <tr><td colSpan={3}>Sin botes en esta fase. Usá “Agregar bote”.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <button
                    type="button"
                    className="btn-admin-secondary"
                    onClick={goNextFase}
                    disabled={faseIndex < 0 || faseIndex >= fases.length - 1}
                    title="Siguiente prueba / serie"
                    style={{
                        alignSelf: 'center',
                        padding: '0.75rem 0.5rem',
                        minWidth: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    <ChevronRight size={28} />
                </button>
            </div>

            {/* Modal agregar bote */}
            {addBoteOpen && (
                <div className="cambios-vivo-modal-overlay">
                    <div className="cambios-vivo-modal">
                        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Plus size={18} /> Agregar bote
                        </h3>
                        <p style={{ marginTop: 0 }}>
                            Elegí el club; se listan atletas libres de la categoría
                            {faseSexoId && faseSexoId !== 3 ? ' y sexo' : ''} que no estén anotados en esta prueba
                            {seatsNeeded > 1 ? ` (${seatsNeeded} plazas)` : ''}.
                        </p>
                        {addBoteError && (
                            <div className="cambios-vivo-modal-error">
                                {addBoteError}
                            </div>
                        )}
                        <div className="form-group">
                            <label>Club</label>
                            <select
                                value={addForm.clubId}
                                onChange={(e) => {
                                    setAddBoteError(null);
                                    setAddForm((p) => ({
                                        ...p,
                                        clubId: e.target.value,
                                        seats: Array.from({ length: seatsNeeded }, () => ''),
                                    }));
                                }}
                            >
                                <option value="">Seleccionar club…</option>
                                {clubesOrdenados.map((c) => (
                                    <option key={c.id || c.Id} value={c.id || c.Id}>
                                        {c.nombre || c.Nombre}
                                        {(c.siglas || c.Siglas) ? ` (${c.siglas || c.Siglas})` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {addForm.clubId ? (
                            <>
                                {(addForm.seats || []).map((val, idx) => (
                                    <div className="form-group" key={idx}>
                                        <label>Atleta {idx + 1}</label>
                                        <select
                                            value={val}
                                            onChange={(e) => {
                                                setAddBoteError(null);
                                                const next = [...addForm.seats];
                                                next[idx] = e.target.value;
                                                setAddForm((p) => ({ ...p, seats: next }));
                                            }}
                                        >
                                            <option value="">—</option>
                                            {atletasAddBote.map((a) => (
                                                <option key={a.id} value={a.id}>
                                                    {formatNombreApellido(a)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                ))}
                                {atletasAddBote.length === 0 && (
                                    <p style={{ fontSize: '0.9rem' }}>
                                        No hay atletas libres de este club para esta prueba.
                                    </p>
                                )}
                            </>
                        ) : (
                            <p style={{ fontSize: '0.9rem' }}>Seleccioná un club para cargar atletas.</p>
                        )}
                        <div className="form-group">
                            <label>Carril (opcional)</label>
                            <input
                                type="number"
                                min={1}
                                value={addForm.carril}
                                onChange={(e) => setAddForm((p) => ({ ...p, carril: e.target.value }))}
                                style={{ width: 100 }}
                            />
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                            <button className="btn-admin-primary" onClick={agregarBote}>Agregar</button>
                            <button
                                className="btn-admin-secondary"
                                onClick={() => {
                                    setAddBoteOpen(false);
                                    setAddBoteError(null);
                                }}
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal tripulación simple */}
            {editCrew && (
                <div className="cambios-vivo-modal-overlay">
                    <div className="cambios-vivo-modal" style={{ maxWidth: 480 }}>
                        <h3>Editar tripulación</h3>
                        <p>
                            Solo atletas libres del mismo club
                            {editCrew.clubNombre ? ` (${editCrew.clubNombre})` : ''}
                            {editCrew.categoriaId ? ', misma categoría' : ''}
                            {editCrew.sexoId && editCrew.sexoId !== 3 ? ' y mismo sexo' : ''}
                            {' '}que no estén anotados en esta prueba.
                        </p>
                        {editCrew.seats.map((val, idx) => (
                            <div className="form-group" key={idx}>
                                <label>Posición {idx + 1}</label>
                                <select
                                    value={val}
                                    onChange={(e) => {
                                        const next = [...editCrew.seats];
                                        next[idx] = e.target.value;
                                        setEditCrew({ ...editCrew, seats: next });
                                    }}
                                >
                                    {(editCrew.atletas || []).map((a) => (
                                        <option key={getAtletaId(a)} value={String(getAtletaId(a))}>{formatNombreApellido(a)}</option>
                                    ))}
                                </select>
                            </div>
                        ))}
                        {(editCrew.atletas || []).length === 0 && (
                            <p style={{ fontSize: '0.9rem' }}>
                                No hay atletas libres de este club para esta prueba.
                            </p>
                        )}
                        {(editCrew.atletas || []).length > 0
                            && (editCrew.atletas || []).every((a) => (editCrew.seats || []).map(String).includes(String(getAtletaId(a)))) && (
                            <p style={{ fontSize: '0.9rem' }}>
                                No hay otros atletas libres de este club para esta prueba.
                            </p>
                        )}
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button
                                className="btn-admin-primary"
                                disabled={(editCrew.seats || []).some((id) => !Number(id))}
                                onClick={saveCrew}
                            >
                                Guardar
                            </button>
                            <button className="btn-admin-secondary" onClick={() => setEditCrew(null)}>Cancelar</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal edición rápida de atleta */}
            {editAthlete && (
                <div className="cambios-vivo-modal-overlay">
                    <div className="cambios-vivo-modal" style={{ maxWidth: 440 }}>
                        <h3 style={{ marginTop: 0 }}>Edición rápida</h3>
                        {editAthlete.loading || !editAthlete.form ? (
                            <p>Cargando datos del atleta…</p>
                        ) : (
                            <>
                                <div className="form-group">
                                    <label>Apellido</label>
                                    <input
                                        value={editAthlete.form.apellido}
                                        onChange={(e) => setEditAthlete((prev) => ({
                                            ...prev,
                                            form: { ...prev.form, apellido: e.target.value },
                                        }))}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Nombre</label>
                                    <input
                                        value={editAthlete.form.nombre}
                                        onChange={(e) => setEditAthlete((prev) => ({
                                            ...prev,
                                            form: { ...prev.form, nombre: e.target.value },
                                        }))}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Nº documento</label>
                                    <input
                                        value={editAthlete.form.dni}
                                        onChange={(e) => setEditAthlete((prev) => ({
                                            ...prev,
                                            form: { ...prev.form, dni: e.target.value },
                                        }))}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Fecha de nacimiento</label>
                                    <input
                                        type="date"
                                        value={editAthlete.form.fechaNacimiento}
                                        onChange={(e) => setEditAthlete((prev) => ({
                                            ...prev,
                                            form: { ...prev.form, fechaNacimiento: e.target.value },
                                        }))}
                                    />
                                </div>
                                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                    <button
                                        className="btn-admin-primary"
                                        disabled={editAthlete.saving}
                                        onClick={saveAthleteQuickEdit}
                                    >
                                        {editAthlete.saving ? 'Guardando…' : 'Guardar'}
                                    </button>
                                    <button
                                        className="btn-admin-secondary"
                                        disabled={editAthlete.saving}
                                        onClick={() => setEditAthlete(null)}
                                    >
                                        Cancelar
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            <ConfirmDialog
                isOpen={confirmBaja.show}
                title={confirmBaja.force ? 'Forzar baja de bote' : 'Dar de baja bote'}
                message={confirmBaja.force
                    ? 'Este bote tiene tiempo oficial. Se eliminará igual la inscripción y su lugar en la serie.'
                    : 'Se elimina la inscripción y su lugar en la serie. No se mueven horarios de otras pruebas.'}
                confirmText={confirmBaja.force ? 'Forzar baja' : 'Dar de baja'}
                type="danger"
                onConfirm={doBaja}
                onClose={() => setConfirmBaja({ show: false, resultado: null, force: false })}
            />
        </div>
    );
};

export default CambiosEnVivoSection;
