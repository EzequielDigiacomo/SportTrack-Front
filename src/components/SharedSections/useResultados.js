import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PruebaService } from '../../services/ConfigService';
import InscripcionService from '../../services/InscripcionService';
import ResultadoService from '../../services/ResultadoService';
import FaseService from '../../services/FaseService';
import EventoService from '../../services/EventoService';
import SchedulerService, { isHorarioManualLibre } from '../../services/SchedulerService';
import { sortByFechaHoraProgramada } from '../../utils/dateUtils';
import { fetchEventosForUser } from '../../utils/eventoScopeHelpers';
import { applyPositionsToTiemposLocales, computePositionsForPhase, isExcludedFromRanking, mapEstadoCantoToBackend, normalizeEstadoCantoFromBackend } from '../../utils/resultadosHelpers';
import { parseTimeToTimeSpan } from '../../utils/raceTimeUtils';
import { getPromotionStatus } from '../../utils/promotionHelpers';
import { getUserFacingError } from '../../utils/userFacingError';
import { isJudgeAdmin } from '../../utils/controlTecnico';
import {
    canJuezControlGuardarFase,
    getJuezControlGuardMessage,
    isJuezControlOnly,
} from '../../utils/faseGuardHelpers';
import { trackAuditAction, trackJudgeButton } from '../../services/auditActionTracker';
import { normalizeFaseEstado } from '../../utils/judgeDashboardHelpers';

export const useResultados = (preselectedEventoId, defaultTab) => {
    const { user } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [eventos, setEventos] = useState([]);
    const [selectedEvento, setSelectedEvento] = useState(() => preselectedEventoId || localStorage.getItem('results_selected_evento') || '');
    const [pruebas, setPruebas] = useState([]);
    const [selectedPrueba, setSelectedPrueba] = useState(() => localStorage.getItem('results_selected_prueba') || '');
    const [currentTab, setCurrentTab] = useState(defaultTab || 'startList');
    const [inscriptos, setInscriptos] = useState([]);
    const [fases, setFases] = useState([]);
    const [cronograma, setCronograma] = useState([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [isLocked, setIsLocked] = useState(false);
    const [message, setMessage] = useState('');
    const [filtroVisualFase, setFiltroVisualFase] = useState('Todas');
    const [tiemposLocales, setTiemposLocales] = useState({});
    const [saveSuccess, setSaveSuccess] = useState(false);
    const [confirmDialog, setConfirmDialog] = useState({
        isOpen: false,
        title: '',
        message: '',
        type: 'warning',
        confirmText: 'Confirmar',
        onConfirm: null,
    });
    const [reiniciarDialog, setReiniciarDialog] = useState({
        isOpen: false,
        faseId: null,
        faseNombre: '',
        faseEstado: '',
        isMaraton: false,
    });

    const closeConfirmDialog = useCallback(() => {
        setConfirmDialog(prev => ({ ...prev, isOpen: false, onConfirm: null }));
    }, []);

    const openConfirmDialog = useCallback(({ title, message, type = 'warning', confirmText = 'Confirmar', onConfirm }) => {
        setConfirmDialog({
            isOpen: true,
            title,
            message,
            type,
            confirmText,
            onConfirm: async () => {
                closeConfirmDialog();
                if (onConfirm) await onConfirm();
            },
        });
    }, [closeConfirmDialog]);

    // When handleSelectRegata fires it fills this ref BEFORE changing selectedPrueba,
    // so the useEffect below can apply the intended filtro instead of resetting to 'Todas'.
    const pendingFiltro = useRef(null);

    // Deep-linking: respeta ?faseId= solo si coincide con la prueba activa; si no, limpia la URL.
    useEffect(() => {
        if (cronograma.length === 0) return;
        const params = new URLSearchParams(location.search);
        const faseId = params.get('faseId');
        const urlTab = params.get('tab');

        if (faseId) {
            const f = cronograma.find(x => String(x.id) === String(faseId));
            if (f) {
                const pid = f.eventoPruebaId || f.EventoPruebaId;
                if (!selectedPrueba || String(pid) === String(selectedPrueba)) {
                    pendingFiltro.current = f.nombreFase;
                    if (String(pid) !== String(selectedPrueba)) {
                        setSelectedPrueba(String(pid));
                    } else {
                        setFiltroVisualFase(f.nombreFase);
                    }
                } else {
                    params.delete('faseId');
                    const search = params.toString();
                    navigate(
                        { pathname: location.pathname, search: search ? `?${search}` : '' },
                        { replace: true }
                    );
                }
            }
        }

        if (urlTab) {
            setCurrentTab(urlTab);
        }
    }, [cronograma, location.search, selectedPrueba, navigate, location.pathname]);

    useEffect(() => {
        loadEventos();
    }, [user]);

    useEffect(() => {
        if (!preselectedEventoId) return;
        if (String(selectedEvento) === String(preselectedEventoId)) return;
        setSelectedEvento(String(preselectedEventoId));
        setSelectedPrueba('');
    }, [preselectedEventoId]);

    useEffect(() => {
        if (selectedEvento) {
            localStorage.setItem('results_selected_evento', selectedEvento);
            loadPruebas(selectedEvento);
            loadCronograma(selectedEvento);
            const ev = eventos.find(e => String(e.id) === String(selectedEvento));
            trackAuditAction({
                accion: 'OPEN_RESULTS_MODULE',
                modulo: 'Resultados',
                eventoId: Number(selectedEvento) || selectedEvento,
                detalle: { eventoNombre: ev?.nombre || null },
            });
            // No reseteamos selectedPrueba automáticamente si acaba de cargar de localStorage
            setInscriptos([]);
            setFases([]);
            setFiltroVisualFase('Todas');
        } else {
            localStorage.removeItem('results_selected_evento');
        }
    }, [selectedEvento]);

    useEffect(() => {
        if (selectedPrueba) {
            localStorage.setItem('results_selected_prueba', selectedPrueba);
            const lockedPruebas = JSON.parse(localStorage.getItem('locked_pruebas') || '[]');
            const sealedPruebas = JSON.parse(localStorage.getItem('sealed_pruebas') || '[]');
            setIsLocked(lockedPruebas.includes(selectedPrueba) || sealedPruebas.includes(selectedPrueba));
            // If handleSelectRegata pre-loaded a specific fase, apply it; otherwise reset to 'Todas'
            if (pendingFiltro.current !== null) {
                setFiltroVisualFase(pendingFiltro.current);
                pendingFiltro.current = null;
            } else {
                setFiltroVisualFase('Todas');
            }
            loadDatosPrueba(selectedPrueba);
        } else {
            localStorage.removeItem('results_selected_prueba');
            setFiltroVisualFase('Todas');
            setInscriptos([]);
            setFases([]);
            setTiemposLocales({});
            setIsLocked(false);
        }
    }, [selectedPrueba]);

    useEffect(() => {
        if (cronograma.length > 0 && pruebas.length > 0) {
            // Ordenar pruebas por la hora más temprana de sus series (no por # fijo de creación)
            const earliestByPrueba = {};
            cronograma.forEach((f) => {
                const pid = f.eventoPruebaId || f.EventoPruebaId;
                if (pid == null) return;
                const t = new Date(f.fechaHoraProgramada || 0).getTime();
                const safe = Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
                if (earliestByPrueba[pid] == null || safe < earliestByPrueba[pid]) {
                    earliestByPrueba[pid] = safe;
                }
            });

            const sorted = [...pruebas].sort((a, b) => {
                const ta = earliestByPrueba[a.id]
                    ?? new Date(a.fechaHora || a.FechaHora || 0).getTime();
                const tb = earliestByPrueba[b.id]
                    ?? new Date(b.fechaHora || b.FechaHora || 0).getTime();
                const safeA = Number.isNaN(ta) ? Number.POSITIVE_INFINITY : ta;
                const safeB = Number.isNaN(tb) ? Number.POSITIVE_INFINITY : tb;
                return safeA - safeB;
            });

            const orderChanged = sorted.some((p, i) => p.id !== pruebas[i]?.id);
            if (orderChanged) {
                setPruebas(sorted);
            }
        }
    }, [cronograma, pruebas]);

    const loadEventos = async () => {
        try {
            const data = await fetchEventosForUser(user);
            setEventos(data || []);
        } catch (error) {
            setMessage("Error al cargar eventos.");
        }
    };

    const loadPruebas = async (eventoId) => {
        try {
            const data = await PruebaService.getByEvento(eventoId);
            setPruebas((data || []).sort((a,b) => new Date(a.fechaHora) - new Date(b.fechaHora)));
        } catch (error) {
            // Error silently handled
        }
    };

    const loadCronograma = async (eventoId, { refresh = false } = {}) => {
        const id = eventoId || selectedEvento;
        if (!id || id === 'undefined') return;
        
        try {
            const data = await FaseService.getByEvento(id, { refresh });
            // Ordenar por instante real (Date), no por string ISO (falla al mezclar local vs UTC)
            setCronograma(sortByFechaHoraProgramada(data));
        } catch (error) {
            // Error silently handled
        }
    };

    const loadDatosPrueba = async (pruebaId, { refresh = false } = {}) => {
        if (!pruebaId || pruebaId === "EventoPrueba") return;
        setLoading(true);
        try {
            if (refresh && selectedEvento) {
                await FaseService.getByEvento(selectedEvento, { refresh: true });
            }
            const [inscs, fs] = await Promise.all([
                InscripcionService.getByEventoPrueba(pruebaId),
                FaseService.getByEventoPrueba(pruebaId, { refresh })
            ]);
            const rawInscs = inscs || [];
            
            // Lógica de Agrupación por Bote para K2/K4
            // Si varios inscriptos comparten la misma lista de tripulantes, es el mismo bote.
            const uniqueBoats = [];
            const seenKeys = new Set();

            rawInscs.forEach(ins => {
                // Obtenemos todos los IDs de la tripulación (Líder + Tripulantes)
                const allMemberIds = [
                    ins.participanteId, 
                    ...(ins.tripulantes || []).map(t => t.participanteId)
                ].filter(id => id != null);

                // Creamos una llave única basada en los IDs ordenados para identificar al mismo bote
                const boatKey = allMemberIds.sort((a, b) => a - b).join('-');

                if (!seenKeys.has(boatKey)) {
                    seenKeys.add(boatKey);
                    uniqueBoats.push(ins);
                }
            });

            setInscriptos(uniqueBoats);
            setFases(fs || []);
            
            const tls = {};
            (fs || []).forEach(f => {
                f.resultados.forEach(r => {
                    tls[r.id] = {
                        tiempoOficial: r.tiempoOficial || '',
                        posicion: r.posicion || '',
                        carril: r.carril || '',
                        participanteNombre: r.participanteNombre || '',
                        clubSigla: r.clubSigla || '',
                        estadoCanto: normalizeEstadoCantoFromBackend(r.estado)
                    };
                });
            });
            setTiemposLocales(tls);

            // Sincronizar bloqueo con la realidad de los datos (SOLO bloquea si hay tiempos oficiales REALES)
            const hasAnyOfficialTime = (fs || []).some(f => f.resultados.some(r => r.tiempoOficial && r.tiempoOficial !== ''));
            const sealedPruebas = JSON.parse(localStorage.getItem('sealed_pruebas') || '[]');
            const isSealed = sealedPruebas.includes(pruebaId);
            setIsLocked(isSealed || hasAnyOfficialTime);
        } catch (error) {
            setMessage("Error al cargar los datos.");
        } finally {
            setLoading(false);
        }
    };

    const handleSortearCarriles = async () => {
        const N = inscriptos.length;
        if (N > 9) {
            const requiredSeeds = Math.ceil(N / 9.0);
            const currentSeedsCount = inscriptos.filter(i => i.esCabezaDeSerie).length;
            if (currentSeedsCount !== requiredSeeds) {
                setMessage(`⚠️ Para realizar el sorteo con ${N} inscritos, debes seleccionar exactamente ${requiredSeeds} ${requiredSeeds === 1 ? 'cabeza' : 'cabezas'} de serie (actualmente tienes ${currentSeedsCount}).`);
                return;
            }
        }

        setSaving(true);
        try {
            await FaseService.generar(selectedPrueba);

            const eventoCfg = eventos.find(e => String(e.id) === String(selectedEvento));
            const reservarHuecos = N > 9 && !isHorarioManualLibre(eventoCfg);
            let cronogramaAplicado = true;
            if (reservarHuecos) {
                const resultado = await handleRecalcularCronograma();
                cronogramaAplicado = resultado === 'applied';
                if (cronogramaAplicado) {
                    await moverPruebasSinHeatsPosteriores(eventoCfg);
                }
            }

            const locked = JSON.parse(localStorage.getItem('locked_pruebas') || '[]');
            const newLocked = locked.filter(id => id !== selectedPrueba);
            localStorage.setItem('locked_pruebas', JSON.stringify(newLocked));
            setIsLocked(false);

            if (!reservarHuecos || cronogramaAplicado) {
                setMessage(reservarHuecos
                    ? '✅ Heats generados. Se reservaron series, semifinales y finales, y se movieron las pruebas posteriores.'
                    : '✅ Heats generados con el horario de la prueba.');
            }
            await loadDatosPrueba(selectedPrueba);
            await loadCronograma();
            if (selectedEvento) await loadPruebas(selectedEvento);
        } catch (error) {
            console.error("Error al sortear:", error);
            setMessage("❌ Error al generar heats.");
        } finally {
            setSaving(false);
        }
    };

    const handleGenerarManual = async (placements) => {
        const N = inscriptos.length;
        if (N > 9) {
            const requiredSeeds = Math.ceil(N / 9.0);
            const currentSeedsCount = inscriptos.filter(i => i.esCabezaDeSerie).length;
            if (currentSeedsCount !== requiredSeeds) {
                setMessage(`⚠️ Para realizar el sorteo manual con ${N} inscritos, debes seleccionar exactamente ${requiredSeeds} ${requiredSeeds === 1 ? 'cabeza' : 'cabezas'} de serie (actualmente tienes ${currentSeedsCount}).`);
                return;
            }
        }

        setSaving(true);
        try {
            await FaseService.generarManual(selectedPrueba, placements);

            const eventoCfg = eventos.find(e => String(e.id) === String(selectedEvento));
            const reservarHuecos = N > 9 && !isHorarioManualLibre(eventoCfg);
            let cronogramaAplicado = true;
            if (reservarHuecos) {
                const resultado = await handleRecalcularCronograma();
                cronogramaAplicado = resultado === 'applied';
                if (cronogramaAplicado) {
                    await moverPruebasSinHeatsPosteriores(eventoCfg);
                }
            }

            const locked = JSON.parse(localStorage.getItem('locked_pruebas') || '[]');
            const newLocked = locked.filter(id => id !== selectedPrueba);
            localStorage.setItem('locked_pruebas', JSON.stringify(newLocked));
            setIsLocked(false);

            if (!reservarHuecos || cronogramaAplicado) {
                setMessage(reservarHuecos
                    ? '✅ Generación manual lista. Se reservaron las fases siguientes y se movieron las pruebas posteriores.'
                    : '✅ Generación manual lista. Se respetó el horario de la prueba.');
            }
            await loadDatosPrueba(selectedPrueba);
            await loadCronograma();
            if (selectedEvento) await loadPruebas(selectedEvento);
        } catch (error) {
            console.error("Error al generar manual:", error);
            setMessage("❌ Error en generación manual.");
        } finally {
            setSaving(false);
        }
    };

    const handlePromoverEtapa = async () => {
        const status = getPromotionStatus(
            fases,
            inscriptos.length,
            filtroVisualFase === 'Todas' ? null : filtroVisualFase
        );

        if (!status.canPromote) {
            setMessage(`⚠️ ${status.message || 'No se puede promover en este momento.'}`);
            return;
        }

        openConfirmDialog({
            title: 'Promover etapa',
            message: `¿Promover ${status.etapaNombre || 'la etapa'} y generar la siguiente ronda?`,
            type: 'info',
            confirmText: 'Promover',
            onConfirm: async () => {
                setSaving(true);
                try {
                    await FaseService.promover(selectedPrueba);
                    const eventoCfg = eventos.find(e => String(e.id) === String(selectedEvento));
                    if (!isHorarioManualLibre(eventoCfg)) {
                        const resultado = await handleRecalcularCronograma();
                        if (resultado === 'applied') {
                            setMessage('✅ Etapa promocionada exitosamente. Cronograma actualizado.');
                        }
                    } else {
                        setMessage('✅ Etapa promocionada. Horarios manuales sin reubicación.');
                    }
                    await loadDatosPrueba(selectedPrueba);
                    await loadCronograma();
                } catch (error) {
                    console.error("Error al promover:", error);
                    setMessage("❌ Error al promover etapa: " + getUserFacingError(error, 'No se pudo promover la etapa.'));
                } finally {
                    setSaving(false);
                }
            },
        });
    };

    const handleDeleteFase = async (id) => {
        openConfirmDialog({
            title: 'Eliminar fase',
            message: '¿Estás seguro de eliminar esta fase? Esto podría invalidar los pases a fases posteriores si ya fueron generados.',
            type: 'danger',
            confirmText: 'Eliminar',
            onConfirm: async () => {
                try {
                    await FaseService.delete(id);
                    setMessage("✅ Fase eliminada correctamente.");
                    loadDatosPrueba(selectedPrueba);
                } catch (error) {
                    setMessage("❌ Error al eliminar la fase.");
                }
            },
        });
    };

    const handleUpdateFaseHorario = async (fase, { date, time }) => {
        if (!fase?.id || !date || !time) return;
        setSaving(true);
        try {
            const fechaHoraProgramada = new Date(`${date}T${time}:00`).toISOString();
            await FaseService.batchUpdate([{
                id: fase.id,
                fechaHoraProgramada,
            }]);

            setFases((prev) => prev.map((f) => (
                f.id === fase.id ? { ...f, fechaHoraProgramada } : f
            )));
            setCronograma((prev) => sortByFechaHoraProgramada(
                prev.map((f) => (f.id === fase.id ? { ...f, fechaHoraProgramada } : f))
            ));

            setMessage("✅ Horario de la serie actualizado (también en Armar Schedule).");
            if (selectedPrueba) await loadDatosPrueba(selectedPrueba);
            if (selectedEvento) await loadCronograma(selectedEvento);
        } catch (error) {
            console.error("Error al actualizar horario de fase:", error);
            setMessage(`❌ ${getUserFacingError(error, 'No se pudo actualizar el horario de la serie.')}`);
            throw error;
        } finally {
            setSaving(false);
        }
    };

    const openReiniciarDialog = useCallback((fase, isMaraton = false) => {
        if (!fase?.id) return;
        setReiniciarDialog({
            isOpen: true,
            faseId: fase.id,
            faseNombre: fase.nombreFase || '',
            faseEstado: fase.estado || '',
            isMaraton,
        });
    }, []);

    const closeReiniciarDialog = useCallback(() => {
        setReiniciarDialog((prev) => ({ ...prev, isOpen: false }));
    }, []);

    const confirmReiniciarFase = useCallback(async ({ categoria, motivo }) => {
        const { faseId } = reiniciarDialog;
        if (!faseId) return;

        setSaving(true);
        try {
            await FaseService.reiniciar(faseId, { motivo, categoria });

            const locked = JSON.parse(localStorage.getItem('locked_pruebas') || '[]');
            const newLocked = locked.filter((itemId) => itemId !== selectedPrueba);
            localStorage.setItem('locked_pruebas', JSON.stringify(newLocked));

            setIsLocked(false);
            setMessage(reiniciarDialog.isMaraton
                ? '✅ Largada reiniciada correctamente. Tiempos borrados.'
                : '✅ Fase reiniciada correctamente. Tiempos borrados.');
            closeReiniciarDialog();
            await loadDatosPrueba(selectedPrueba);
        } catch (error) {
            setMessage(`❌ ${getUserFacingError(error, 'Error al reiniciar la fase.')}`);
        } finally {
            setSaving(false);
        }
    }, [reiniciarDialog, selectedPrueba, closeReiniciarDialog, loadDatosPrueba]);

    const handleFinalizarFase = async (id) => {
        openConfirmDialog({
            title: 'Oficializar resultados',
            message: '¿Confirmar estos resultados como OFICIALES y publicarlos en la web?',
            type: 'success',
            confirmText: 'Publicar oficiales',
            onConfirm: async () => {
                setSaving(true);
                try {
                    await FaseService.finalizar(id);
                    setMessage("✅ Fase oficializada y publicada correctamente.");
                    await loadDatosPrueba(selectedPrueba);
                } catch (error) {
                    setMessage("❌ Error al oficializar la fase.");
                } finally {
                    setSaving(false);
                }
            },
        });
    };

    const handleSaveTiempos = async (faseId, finalize = false) => {
        if (!faseId) {
            setMessage('⚠️ Seleccioná una fase para guardar.');
            return;
        }

        const fase = fases.find(f => String(f.id) === String(faseId));
        if (!fase?.resultados?.length) {
            setMessage('⚠️ La fase seleccionada no tiene resultados.');
            return;
        }

        if (finalize) {
            openConfirmDialog({
                title: 'Publicar resultados oficiales',
                message: '¿Guardar los tiempos y publicar esta serie como resultados oficiales?',
                type: 'success',
                confirmText: 'Guardar y publicar',
                onConfirm: () => executeSaveTiempos(faseId, true),
            });
            return;
        }

        await executeSaveTiempos(faseId, false);
    };

    const executeSaveTiempos = async (faseId, finalize = false) => {
        const fase = fases.find(f => String(f.id) === String(faseId));
        if (!fase?.resultados?.length) {
            setMessage('⚠️ La fase seleccionada no tiene resultados.');
            return;
        }

        if (isJuezControlOnly(user) && !canJuezControlGuardarFase(fase, tiemposLocales)) {
            setMessage(`⛔ ${getJuezControlGuardMessage(fase, tiemposLocales)}`);
            return;
        }

        trackJudgeButton({
            accion: 'CLICK_SAVE_OFFICIAL',
            modulo: isJuezControlOnly(user) ? 'JuezControl' : 'Resultados',
            eventoId: Number(selectedEvento) || null,
            eventoPruebaId: fase?.etapa?.eventoPruebaId || fase?.eventoPruebaId || null,
            detalle: {
                faseId,
                faseNombre: fase.nombreFase,
                finalize,
            },
        });

        setSaving(true);
        setMessage(finalize ? '⏳ Guardando y oficializando...' : '⏳ Iniciando guardado...');
        try {
            const tiemposConPosiciones = applyPositionsToTiemposLocales(fase.resultados, tiemposLocales);
            setTiemposLocales(tiemposConPosiciones);

            const positionMap = computePositionsForPhase(fase.resultados, tiemposConPosiciones);
            const faseResultIds = new Set(fase.resultados.map(r => String(r.id)));

            const resultsToSave = [];
            for (const id of Object.keys(tiemposConPosiciones)) {
                if (!faseResultIds.has(String(id))) continue;

                const item = tiemposConPosiciones[id];
                if (!item) continue;

                const t = item.tiempoOficial;
                const c = item.carril;
                const n = item.participanteNombre;
                const s = item.clubSigla;
                const estado = item.estadoCanto;
                const excluded = isExcludedFromRanking(estado);

                if (t === undefined && c === undefined && n === undefined && s === undefined && !excluded) continue;

                resultsToSave.push({
                    id: parseInt(id),
                    tiempoOficial: excluded ? null : t,
                    posicion: excluded
                        ? null
                        : (item.posicion !== undefined && item.posicion !== null && item.posicion !== ''
                            ? parseInt(item.posicion, 10)
                            : (positionMap[parseInt(id)] || null)),
                    carril: c,
                    participanteNombre: n,
                    clubSigla: s,
                    estado: mapEstadoCantoToBackend(estado)
                });
            }

            if (resultsToSave.length === 0 && !finalize) {
                setMessage('⚠️ No hay datos nuevos para guardar en esta serie.');
                setSaving(false);
                return;
            }

            if (resultsToSave.length > 0) {
                const dto = resultsToSave.map(r => ({
                    id: r.id,
                    tiempoOficial: r.tiempoOficial ? parseTimeToTimeSpan(r.tiempoOficial) : null,
                    posicion: r.posicion ? parseInt(r.posicion) : null,
                    carril: r.carril ? parseInt(r.carril) : null,
                    participanteNombre: r.participanteNombre || null,
                    clubSigla: r.clubSigla || null,
                    estado: r.estado || null
                }));

                setMessage(`⏳ Enviando ${dto.length} resultados de ${fase.nombreFase}...`);
                await ResultadoService.batchUpdate(dto);
            }

            if (finalize) {
                await FaseService.finalizar(faseId);
            }
            
            setSaveSuccess(true);
            setTimeout(() => setSaveSuccess(false), 3000);

            const locked = JSON.parse(localStorage.getItem('locked_pruebas') || '[]');
            if (!locked.includes(selectedPrueba)) {
                locked.push(selectedPrueba);
                localStorage.setItem('locked_pruebas', JSON.stringify(locked));
            }

            const esFinal = fases.some(f => 
                f.nombreFase.toLowerCase().includes('final') && 
                f.resultados.some(r => resultsToSave.some(d => d.id === r.id))
            );
            
            if (esFinal) {
                const sealed = JSON.parse(localStorage.getItem('sealed_pruebas') || '[]');
                if (!sealed.includes(selectedPrueba)) {
                    sealed.push(selectedPrueba);
                    localStorage.setItem('sealed_pruebas', JSON.stringify(sealed));
                }
            }

            setIsLocked(true);
            await loadDatosPrueba(selectedPrueba);

            if (finalize) {
                setMessage('✅ Tiempos guardados y serie oficializada correctamente.');
            } else {
                setMessage(esFinal ? '🔒 PRUEBA SELLADA: Resultados finales oficiales guardados.' : '✅ Tiempos guardados correctamente.');
            }
        } catch (err) {
            setMessage(finalize
                ? '❌ ' + getUserFacingError(err, 'No se pudo guardar u oficializar los resultados.')
                : '❌ No se pudieron guardar los tiempos. Intentá de nuevo.');
        } finally {
            setSaving(false);
        }
    };

    const handleToggleSeeding = async (inscId) => {
        const insToToggle = inscriptos.find(i => i.id === inscId);
        if (!insToToggle) return;

        const maxSeedsAllowed = Math.ceil(inscriptos.length / 9.0);
        const currentSeeds = inscriptos.filter(i => i.esCabezaDeSerie);

        // Si se intenta activar y ya se alcanzó el límite
        if (!insToToggle.esCabezaDeSerie && currentSeeds.length >= maxSeedsAllowed) {
            // Si el límite es 1, podemos hacer un SWAP automático para mejorar UX
            if (maxSeedsAllowed === 1 && currentSeeds.length === 1) {
                const oldSeed = currentSeeds[0];
                try {
                    // 1. Quitar la vieja
                    await InscripcionService.toggleSeeding(oldSeed.id);
                    // 2. Poner la nueva
                    await InscripcionService.toggleSeeding(inscId);
                    
                    setInscriptos(prev => prev.map(ins => {
                        if (ins.id === oldSeed.id) return { ...ins, esCabezaDeSerie: false };
                        if (ins.id === inscId) return { ...ins, esCabezaDeSerie: true };
                        return ins;
                    }));
                    setMessage("✅ Cabeza de serie actualizada.");
                    return;
                } catch (error) {
                    console.error("Error en swap de seeding:", error);
                    setMessage("❌ Error al cambiar el cabeza de serie.");
                    return;
                }
            }

            // Si el límite es > 1, mostramos el mensaje original
            setMessage(`⚠️ Límite alcanzado: máximo ${maxSeedsAllowed} ${maxSeedsAllowed === 1 ? 'cabeza' : 'cabezas'} de serie.`);
            return;
        }

        try {
            await InscripcionService.toggleSeeding(inscId);
            setInscriptos(prev => prev.map(ins => 
                ins.id === inscId ? { ...ins, esCabezaDeSerie: !ins.esCabezaDeSerie } : ins
            ));
        } catch (error) {
            setMessage("❌ Error de servidor al cambiar sembrado.");
        }
    };

    async function handleRecalcularCronograma() {
        if (!selectedEvento) return;
        let eventoConfig = eventos.find(e => String(e.id) === String(selectedEvento));
        try {
            const fresco = await EventoService.getById(selectedEvento);
            if (fresco) {
                eventoConfig = fresco;
                setEventos(prev => prev.map(e => String(e.id) === String(fresco.id) ? { ...e, ...fresco } : e));
            }
        } catch (error) {
            console.error("No se pudo refrescar la configuración del evento:", error);
        }
        if (isHorarioManualLibre(eventoConfig)) {
            setMessage('ℹ️ Este evento está en Todo Manual: no se reubican horarios. Editá la hora en el badge de cada serie del Start List.');
            return 'skipped';
        }
        setSaving(true);
        setMessage("⏳ Analizando cronograma y calculando gaps...");
        try {
            const todasLasFases = await FaseService.getByEvento(selectedEvento);

            if (!todasLasFases || todasLasFases.length === 0) {
                setMessage("⚠️ No hay fases generadas para este evento.");
                setSaving(false);
                return 'skipped';
            }

            const fasesConGaps = todasLasFases.map(f => ({
                ...f,
                gapSugerido: f.etapa?.eventoPrueba?.prueba?.distancia?.gapSugerido || 0
            }));

            const horaFinEvento = eventoConfig?.horaFinEvento || eventoConfig?.HoraFinEvento || "18:00";
            const config = {
                fechaInicio: eventoConfig?.fecha || eventoConfig?.Fecha,
                fechaFin: eventoConfig?.fechaFin || eventoConfig?.FechaFin,
                horaInicioEvento: eventoConfig?.horaInicioEvento || eventoConfig?.HoraInicioEvento || "08:00",
                horaFinEvento,
                gapEntrePruebas: eventoConfig?.gapEntrePruebas ?? eventoConfig?.GapEntrePruebas ?? 10,
                sinReceso: Boolean(eventoConfig?.sinReceso ?? eventoConfig?.SinReceso),
                horaInicioReceso: eventoConfig?.horaInicioReceso || eventoConfig?.HoraInicioReceso || "13:00",
                horaFinReceso: eventoConfig?.horaFinReceso || eventoConfig?.HoraFinReceso || "14:00",
                gapRecuperacionMinutos: eventoConfig?.gapRecuperacionMinutos ?? eventoConfig?.GapRecuperacionMinutos ?? 40,
                usarGapVariable: Boolean(eventoConfig?.usarGapVariable ?? eventoConfig?.UsarGapVariable),
                perfilTiempo: eventoConfig?.perfilTiempo || eventoConfig?.PerfilTiempo,
                conservarDiasActuales: false,
            };
            const fasesReprogramadas = SchedulerService.recalcularTiempos(fasesConGaps, config);
            
            const diasTotales = Math.max(...fasesReprogramadas.map(f => f.diaOffset || 0)) + 1;
            await applyCronogramaReprogramado(fasesReprogramadas, eventoConfig, diasTotales > 1 ? horaFinEvento : null);
            return 'applied';
        } catch (error) {
            console.error("Error al aplicar el cronograma inteligente:", error);
            setMessage("❌ " + getUserFacingError(error, "Error al aplicar el cronograma inteligente."));
            setSaving(false);
            return 'error';
        }
    }

    async function moverPruebasSinHeatsPosteriores(eventoConfig) {
        if (!selectedEvento) return;
        const [pruebasEvento, fasesEvento] = await Promise.all([
            PruebaService.getByEvento(selectedEvento),
            FaseService.getByEvento(selectedEvento),
        ]);
        const gapMs = Math.max(1, Number(eventoConfig?.gapEntrePruebas) || 10) * 60 * 1000;
        const minutosDe = (hora, fallback) => {
            const match = String(hora || fallback).match(/(\d{1,2}):(\d{2})/);
            if (!match) return fallback === '18:00' ? 18 * 60 : 8 * 60;
            return Number(match[1]) * 60 + Number(match[2]);
        };
        const horaFinMin = minutosDe(eventoConfig?.horaFinEvento || eventoConfig?.HoraFinEvento, '18:00');
        const [horaInicioH, horaInicioM] = String(eventoConfig?.horaInicioEvento || eventoConfig?.HoraInicioEvento || '08:00').split(':').map(Number);
        const fechaFinEvento = String(eventoConfig?.fechaFin || eventoConfig?.FechaFin || '').slice(0, 10);
        const pasarAlDiaSiguienteSiCierra = (inicioMs) => {
            const inicio = new Date(inicioMs);
            if (Number.isNaN(inicio.getTime())) return inicioMs;
            const minutos = inicio.getHours() * 60 + inicio.getMinutes();
            if (minutos < horaFinMin) return inicioMs;
            const siguiente = new Date(inicio);
            siguiente.setDate(siguiente.getDate() + 1);
            const fechaSiguiente = `${siguiente.getFullYear()}-${String(siguiente.getMonth() + 1).padStart(2, '0')}-${String(siguiente.getDate()).padStart(2, '0')}`;
            if (fechaFinEvento && fechaSiguiente > fechaFinEvento) return inicioMs;
            siguiente.setHours(horaInicioH || 8, horaInicioM || 0, 0, 0);
            return siguiente.getTime();
        };
        const fasesPorPrueba = new Map();
        (fasesEvento || []).forEach((fase) => {
            const epId = fase.eventoPruebaId ?? fase.EventoPruebaId ?? fase.etapa?.eventoPruebaId ?? fase.etapa?.eventoPrueba?.id;
            if (epId == null) return;
            if (!fasesPorPrueba.has(epId)) fasesPorPrueba.set(epId, []);
            fasesPorPrueba.get(epId).push(fase);
        });

        const ordenadas = [...(pruebasEvento || [])].sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora));
        let ocupadoHasta = null;

        for (const ep of ordenadas) {
            const fasesEp = fasesPorPrueba.get(ep.id) || [];
            if (fasesEp.length > 0) {
                const ultimo = Math.max(...fasesEp.map((fase) => new Date(fase.fechaHoraProgramada || fase.FechaHoraProgramada || 0).getTime()));
                if (!Number.isNaN(ultimo)) {
                    ocupadoHasta = ocupadoHasta == null ? ultimo : Math.max(ocupadoHasta, ultimo);
                }
                continue;
            }

            const inicioActual = new Date(ep.fechaHora).getTime();
            if (Number.isNaN(inicioActual)) continue;
            let nuevoInicio = inicioActual;
            if (ocupadoHasta != null && inicioActual < ocupadoHasta + gapMs) {
                nuevoInicio = ocupadoHasta + gapMs;
            }
            nuevoInicio = pasarAlDiaSiguienteSiCierra(nuevoInicio);
            if (ocupadoHasta != null && nuevoInicio < ocupadoHasta + gapMs) {
                nuevoInicio = pasarAlDiaSiguienteSiCierra(ocupadoHasta + gapMs);
            }
            if (nuevoInicio !== inicioActual) {
                const p = ep.prueba || {};
                await PruebaService.updateAssign(ep.id, {
                    categoriaId: p.categoriaId || p.categoria?.id,
                    boteId: p.boteId || p.bote?.id,
                    distanciaId: p.distanciaId || p.distancia?.id,
                    sexoId: p.sexoId || p.sexo?.id || 1,
                    fechaHora: new Date(nuevoInicio).toISOString(),
                });
            }
            ocupadoHasta = ocupadoHasta == null ? nuevoInicio : Math.max(ocupadoHasta, nuevoInicio);
        }
    }

    async function applyCronogramaReprogramado(fasesReprogramadas, eventoConfig, horaFinExtendida = null) {
        setSaving(true);
        try {
            const dto = fasesReprogramadas.map(f => ({
                id: f.id,
                fechaHoraProgramada: f.nuevaHora || "08:00",
                diaOffset: f.diaOffset || 0
            }));

            const baseDateStr = (eventoConfig?.fecha || new Date().toISOString()).substring(0, 10);
            const [year, month, day] = baseDateStr.split('-').map(Number);
            
            const dtoFinal = dto.map(item => {
                const [h, m] = item.fechaHoraProgramada.split(':');
                const fDate = new Date(year, month - 1, day, parseInt(h), parseInt(m), 0);
                fDate.setDate(fDate.getDate() + item.diaOffset);
                
                return {
                    id: item.id,
                    fechaHoraProgramada: fDate.toISOString()
                };
            });

            await FaseService.batchUpdate(dtoFinal);
            
            setMessage(horaFinExtendida
                ? `✅ ¡Cronograma optimizado! Las salidas posteriores a las ${horaFinExtendida} pasaron al día siguiente.`
                : "✅ ¡Cronograma optimizado exitosamente! Gaps y recesos aplicados.");
            loadDatosPrueba(selectedPrueba);
            loadCronograma();
        } catch (error) {
            console.error("Error al aplicar el cronograma inteligente:", error);
            setMessage("❌ " + getUserFacingError(error, "Error al aplicar el cronograma inteligente."));
            throw error;
        } finally {
            setSaving(false);
        }
    };

    const syncFaseIdInUrl = useCallback((faseId) => {
        const params = new URLSearchParams(location.search);
        const current = params.get('faseId');
        const next = faseId != null && faseId !== '' ? String(faseId) : null;
        if ((current || null) === next) return;
        if (next) params.set('faseId', next);
        else params.delete('faseId');
        const search = params.toString();
        navigate(
            { pathname: location.pathname, search: search ? `?${search}` : '' },
            { replace: true }
        );
    }, [location.pathname, location.search, navigate]);

    const handleSelectRegata = (fase) => {
        if (!fase) {
            pendingFiltro.current = null;
            setFiltroVisualFase('Todas');
            syncFaseIdInUrl(null);
            return;
        }

        const pid = String(fase.eventoPruebaId || fase.EventoPruebaId || '');
        const nombreFase = fase.nombreFase || fase.NombreFase || '';

        // Ir siempre a Resultados para que se vea la grilla de esa regata.
        setCurrentTab('resultados');
        syncFaseIdInUrl(fase.id);

        if (String(selectedPrueba) === pid) {
            // Misma prueba: el useEffect de selectedPrueba no corre; actualizar fase ya.
            pendingFiltro.current = null;
            setFiltroVisualFase(nombreFase || 'Todas');
            return;
        }

        // Otra prueba: guardar filtro para el useEffect que dispara loadDatosPrueba.
        pendingFiltro.current = nombreFase || null;
        setSelectedPrueba(pid);
    };

    const handleSelectFaseVisual = (nombreFase) => {
        const nombre = nombreFase || 'Todas';
        setFiltroVisualFase(nombre);
        if (!nombre || nombre === 'Todas') {
            syncFaseIdInUrl(null);
            return;
        }
        const match =
            (fases || []).find(f => f.nombreFase === nombre)
            || (cronograma || []).find(f =>
                String(f.eventoPruebaId || f.EventoPruebaId) === String(selectedPrueba)
                && f.nombreFase === nombre
            );
        syncFaseIdInUrl(match?.id ?? null);
    };

    /** Cambio manual de prueba: limpia faseId obsoleto en la URL para no volver a la prueba anterior. */
    const handleSelectPrueba = useCallback((pruebaId) => {
        const params = new URLSearchParams(location.search);
        const faseId = params.get('faseId');

        if (faseId) {
            const f = cronograma.find(x => String(x.id) === String(faseId));
            const fasePruebaId = f?.eventoPruebaId || f?.EventoPruebaId;
            if (!f || String(fasePruebaId) !== String(pruebaId)) {
                params.delete('faseId');
                const search = params.toString();
                navigate(
                    { pathname: location.pathname, search: search ? `?${search}` : '' },
                    { replace: true }
                );
            }
        }

        setSelectedPrueba(pruebaId || '');
    }, [cronograma, location.pathname, location.search, navigate]);

    const handleUpdateFaseDetails = async (id, details) => {
        setSaving(true);
        try {
            await FaseService.updateDetails(id, details);
            setMessage("✅ Detalles de la fase (clima/notas) actualizados.");
            // Actualizar el estado local para que se vea el cambio sin recargar
            setFases(prev => prev.map(f => f.id === id ? { ...f, ...details } : f));
        } catch (error) {
            console.error("Error al actualizar detalles:", error);
            setMessage("❌ Error al guardar notas climáticas.");
        } finally {
            setSaving(false);
        }
    };

    return {
        eventos, selectedEvento, setSelectedEvento,
        pruebas, selectedPrueba, setSelectedPrueba: handleSelectPrueba,
        currentTab, setCurrentTab,
        inscriptos, fases, cronograma,
        loading, saving, isLocked, message, setMessage,
        filtroVisualFase, setFiltroVisualFase: handleSelectFaseVisual,
        tiemposLocales, setTiemposLocales,
        saveSuccess,
        handleSortearCarriles, handleSaveTiempos, handleToggleSeeding, handlePromoverEtapa, handleDeleteFase,
        handleUpdateFaseHorario,
        openReiniciarDialog, closeReiniciarDialog, confirmReiniciarFase, reiniciarDialog,
        handleFinalizarFase,
        handleGenerarManual,
        handleRecalcularCronograma,
        handleSelectRegata, loadCronograma,
        loadDatosPrueba,
        handleUpdateFaseDetails,
        setFases,
        confirmDialog,
        closeConfirmDialog
    };
};
