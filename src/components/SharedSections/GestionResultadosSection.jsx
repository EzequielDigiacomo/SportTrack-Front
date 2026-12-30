import React, { useState, useMemo, useEffect } from 'react';
import { formatTime, sortByFechaHoraProgramada } from '../../utils/dateUtils';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ArrowLeft, Star, FileDown, ChevronDown, Trash2, RotateCcw, RefreshCw, List, Trophy, Minus, Plus, Calendar, Link2 } from 'lucide-react';
import { useResultados } from './useResultados';
import ResultadosHeader from './ResultadosHeader';
import FaseCard from './FaseCard';
import ResultadosTable from './ResultadosTable';
import ConfirmDialog from '../Common/ConfirmDialog';
import ReiniciarFaseDialog from '../Common/ReiniciarFaseDialog';
import Modal from '../Common/Modal';
import { useAlert } from '../../hooks/useAlert';
import PdfExportService from '../../services/PdfExportService';
import CsvExportService from '../../services/CsvExportService';
import FaseService from '../../services/FaseService';
import EventoService from '../../services/EventoService';
import timingSignalRService from '../../services/TimingSignalRService';
// import FaseDetailsForm from './FaseDetailsForm';
import './GestionResultados.css';
import { getPromotionStatus } from '../../utils/promotionHelpers';
import { applyPositionsToTiemposLocales, getTransferablePositions, transferAthleteToPosition } from '../../utils/resultadosHelpers';
import { formatRaceTime, formatRaceTimeFromMs, formatClockWithHoursFromMs } from '../../utils/raceTimeUtils';
import { normalizeFaseEstado } from '../../utils/judgeDashboardHelpers';
import { parseStartMs, elapsedMs } from '../../utils/timingMath';
import { resolveIsMaratonEvent } from '../../utils/pruebaLabelUtils';
import { isControlTecnicoRole, isJudgeAdmin } from '../../utils/controlTecnico';
import {
    canJuezControlGuardarFase,
    getJuezControlGuardMessage,
    isJuezControlOnly,
} from '../../utils/faseGuardHelpers';
import MaratonStartListPanel from './maraton/MaratonStartListPanel';
import MaratonResultadosGrids from './maraton/MaratonResultadosGrids';
import { loadMaratonLargadaInscriptos, enrichTransferOptionsForMaraton, filterMaratonResultadosByClasificacion, resolveMaratonClasificacionTitleForResultado } from './maraton/maratonStartListUtils';

function getFaseStatusBadge(fase) {
    if (!fase) return null;
    const estado = normalizeFaseEstado(fase.estado);
    if (estado === 'En Carrera') {
        return {
            className: 'fase-status-badge running',
            label: 'En carrera',
            title: 'La regata está transcurriendo',
        };
    }
    if (estado === 'Pendiente de Validación') {
        return {
            className: 'fase-status-badge verifying',
            label: 'En verificación',
            title: 'Mesa de control está verificando los tiempos',
        };
    }
    if (estado === 'Finalizada') {
        return {
            className: 'fase-status-badge saved',
            label: 'Tiempos guardados',
            title: 'Los tiempos oficiales ya fueron guardados',
        };
    }
    return null;
}

const GestionResultadosSection = ({ preselectedEventoId, defaultTab, isEmbedded, viewMode, isManualTiming = false }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const isControlOrManualPage =
        location.pathname.includes('juez-control') ||
        location.pathname.includes('carga-manual');
    const [showPdfMenu, setShowPdfMenu] = useState(false);
    const [maratonPdf, setMaratonPdf] = useState(null);
    
    const planNombre = user?.plan?.nombre?.toLowerCase() || 'bronce';
    const isBronce = planNombre === 'bronce';
    const role = user?.rol?.trim();
    const isAdmin = isJudgeAdmin(user) || user?.username === 'soporte_tecnico';
    const canManageStartList = isAdmin || isControlTecnicoRole(user);
    const isJuezControl = (role || '').toLowerCase().includes('juezcontrol') || (role || '').toLowerCase().includes('control');
    // Juez de control / mesa de llegada / admin: grilla editable en verificación
    const canEditResults = isAdmin || isJuezControl || viewMode === 'resultados' || viewMode === 'tiempos' || isManualTiming;
    const {
        eventos, selectedEvento, setSelectedEvento,
        pruebas, selectedPrueba, setSelectedPrueba,
        currentTab, setCurrentTab,
        inscriptos, fases, cronograma,
        loading, saving, isLocked, message,
        filtroVisualFase, setFiltroVisualFase,
        tiemposLocales, setTiemposLocales,
        saveSuccess,
        handleSortearCarriles, handleSaveTiempos, handleToggleSeeding, handlePromoverEtapa, handleDeleteFase,
        handleUpdateFaseHorario,
        openReiniciarDialog, closeReiniciarDialog, confirmReiniciarFase, reiniciarDialog,
        handleGenerarManual,
        handleRecalcularCronograma, handleSelectRegata,
        loadDatosPrueba, loadCronograma, setMessage,
        handleUpdateFaseDetails,
        setFases,
        confirmDialog, closeConfirmDialog
    } = useResultados(preselectedEventoId, defaultTab);

    const [elapsedTime, setElapsedTime] = useState(0);
    const [isRaceRunning, setIsRaceRunning] = useState(false);
    const timerRef = React.useRef(null);

    const { alert, showAlert } = useAlert();
    const [isManualMode, setIsManualMode] = useState(false);
    const [manualPlacements, setManualPlacements] = useState({});
    const [isNominaCollapsed, setIsNominaCollapsed] = useState(false);
    const [transferModal, setTransferModal] = useState(null);
    // transferModal: { sourceId, sourcePos, targetPos, mode, sourceTime, targetTime }

    const eventoActual = useMemo(
        () => eventos.find(e => String(e.id) === String(selectedEvento)),
        [eventos, selectedEvento]
    );
    const isMaratonEvent = resolveIsMaratonEvent(eventoActual);

    const [maratonInscripcionEpMap, setMaratonInscripcionEpMap] = useState(null);

    useEffect(() => {
        if (!isMaratonEvent || !selectedPrueba || !pruebas?.length) {
            setMaratonInscripcionEpMap(null);
            return undefined;
        }
        let cancelled = false;
        (async () => {
            try {
                const list = await loadMaratonLargadaInscriptos(pruebas, selectedPrueba);
                if (cancelled) return;
                const map = new Map(
                    (list || []).map(i => [String(i.id), i.eventoPruebaId])
                );
                setMaratonInscripcionEpMap(map);
            } catch {
                if (!cancelled) setMaratonInscripcionEpMap(null);
            }
        })();
        return () => { cancelled = true; };
    }, [isMaratonEvent, selectedPrueba, pruebas]);

    const seedingStatus = useMemo(() => {
        const N = inscriptos.length;
        const requiredSeeds = N > 9 ? Math.ceil(N / 9) : 0;
        const currentSeeds = inscriptos.filter(i => i.esCabezaDeSerie).length;
        const needsSeeds = requiredSeeds > 0;
        return {
            N,
            requiredSeeds,
            currentSeeds,
            needsSeeds,
            isComplete: !needsSeeds || currentSeeds === requiredSeeds,
            missing: Math.max(0, requiredSeeds - currentSeeds),
        };
    }, [inscriptos]);

    const seedsBlockingSorteo = seedingStatus.needsSeeds && !seedingStatus.isComplete;

    const promotionStatus = useMemo(
        () => getPromotionStatus(
            fases,
            inscriptos.length,
            filtroVisualFase === 'Todas' ? null : filtroVisualFase
        ),
        [fases, inscriptos.length, filtroVisualFase]
    );

    const [activeJudges, setActiveJudges] = useState([]);
    const [connectionState, setConnectionState] = useState(timingSignalRService.getConnectionState());

    React.useEffect(() => {
        const unsubscribe = timingSignalRService.onStateChange((state) => {
            setConnectionState(state);
        });
        return () => unsubscribe();
    }, []);

    // Lógica de selección de fase (Movida arriba para evitar errores de hoisting)
    const hideTabs = viewMode === 'tiempos' || viewMode === 'startlist';

    const agrupadoPorEtapa = (fases || []).reduce((acc, f) => {
        const etapa = f.etapaNombre || f.EtapaNombre || 'Competencia';
        if (!acc[etapa]) acc[etapa] = [];
        acc[etapa].push(f);
        return acc;
    }, {});

    const faseSeleccionada = (filtroVisualFase === 'Todas' || filtroVisualFase === 'Cronograma')
        ? null
        : ((fases || []).find(f => f.nombreFase === filtroVisualFase) || null);

    const juezControlSolo = isJuezControlOnly(user);
    const juezControlPuedeGuardar = !juezControlSolo || canJuezControlGuardarFase(faseSeleccionada, tiemposLocales);
    const juezControlGuardMsg = juezControlSolo && faseSeleccionada
        ? getJuezControlGuardMessage(faseSeleccionada, tiemposLocales)
        : null;

    const faseSeleccionadaParaSync = faseSeleccionada
        || ((fases || []).find(f => f.estado === 'En Carrera') || null);

    // Preferir el id de la fase filtrada; si aún no cargó `fases`, usar el cronograma.
    const selectedFaseIdForHeader = faseSeleccionada?.id
        || (filtroVisualFase && filtroVisualFase !== 'Todas' && filtroVisualFase !== 'Cronograma'
            ? (cronograma || []).find(f =>
                String(f.eventoPruebaId || f.EventoPruebaId) === String(selectedPrueba)
                && f.nombreFase === filtroVisualFase
            )?.id
            : null);

    const startLocalTimer = (startTime) => {
        const t0 = typeof startTime === 'number' ? startTime : parseStartMs(startTime);
        if (!Number.isFinite(t0)) return;
        setIsRaceRunning(true);
        clearInterval(timerRef.current);
        // Mismo contrato que cronometrista/largador: ahora sincronizado − t0
        setElapsedTime(elapsedMs(t0, timingSignalRService.getSyncedNow().getTime()));
        timerRef.current = setInterval(() => {
            setElapsedTime(elapsedMs(t0, timingSignalRService.getSyncedNow().getTime()));
        }, 37);
    };

    const stopLocalTimer = () => {
        setIsRaceRunning(false);
        clearInterval(timerRef.current);
    };

    React.useEffect(() => {
        if (!selectedEvento) return undefined;

        const lowerRol = (user?.rol || user?.Rol || user?.role || '').toLowerCase();
        const isJudgeOrAdminUser = lowerRol.includes('control') || lowerRol.includes('juez') || lowerRol.includes('admin') || lowerRol.includes('largador') || lowerRol.includes('cronometrista');
        if (isBronce && !isJudgeOrAdminUser) return undefined;

        let isMounted = true;
        const name = user?.nombreCompleto || user?.nombre || user?.username || "Control";
        const sigRole = lowerRol.includes('admin') ? "Admin" : "Espectador";

        timingSignalRService.onGlobalStartListUpdated((payload) => {
            if (!isMounted) return;
            const eventoId = payload?.eventoId ?? payload?.EventoId;
            if (eventoId && String(eventoId) !== String(selectedEvento)) return;
            loadCronograma(selectedEvento, { refresh: true });
            if (selectedPrueba) loadDatosPrueba(selectedPrueba, { refresh: true });
        });

        timingSignalRService.connect(selectedEvento, null, name, sigRole).catch((err) => {
            console.error("Error connecting to live sync:", err);
        });

        return () => {
            isMounted = false;
            timingSignalRService.onGlobalStartListUpdated(null);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedEvento, selectedPrueba, isBronce]);

    React.useEffect(() => {
        // Sync en tiempos/resultados; también si se usa sin viewMode (Admin / Super).
        const canSync = !viewMode || viewMode === 'tiempos' || viewMode === 'resultados';
        if (!faseSeleccionadaParaSync || !canSync) {
            stopLocalTimer();
            return;
        }

        let isMounted = true;
        const watchingFaseId = String(faseSeleccionadaParaSync.id);

        const applyLiveTime = (faseId, resId, timeStr) => {
            if (!isMounted) return;
            if (faseId != null && String(faseId) !== watchingFaseId) return;

            const idKey = String(resId);
            const numKey = Number(resId);

            setTiemposLocales(prev => {
                const prevLocal = prev[idKey] || prev[numKey] || {};
                const next = {
                    ...prev,
                    [idKey]: { ...prevLocal, tiempoOficial: timeStr }
                };
                if (!Number.isNaN(numKey)) {
                    next[numKey] = { ...prevLocal, tiempoOficial: timeStr };
                }
                const resultados = faseSeleccionadaParaSync?.resultados || [];
                return applyPositionsToTiemposLocales(resultados, next);
            });

            setFases(prev => prev.map(f => {
                if (String(f.id) !== watchingFaseId) return f;
                return {
                    ...f,
                    resultados: (f.resultados || []).map(r =>
                        String(r.id) === idKey ? { ...r, tiempoOficial: timeStr } : r
                    )
                };
            }));
        };

        const setupLiveSync = async () => {
            const lowerRol = (user?.rol || user?.Rol || user?.role || '').toLowerCase();
            const isJudgeOrAdminUser = lowerRol.includes('control') || lowerRol.includes('juez') || lowerRol.includes('admin') || lowerRol.includes('largador') || lowerRol.includes('cronometrista');
            
            if (isBronce && !isJudgeOrAdminUser) return;
            
            try {
                // Registrar listeners ANTES del connect para no perder mensajes tempranos
                timingSignalRService.onEventPresenceUpdated((presenceList) => {
                    if (isMounted) setActiveJudges(presenceList);
                });

                timingSignalRService.onTimeReceived((resId, timeStr) => {
                    applyLiveTime(watchingFaseId, resId, timeStr);
                });
                timingSignalRService.onGlobalTimeReceived((faseId, resId, timeStr) => {
                    applyLiveTime(faseId, resId, timeStr);
                });

                const name = user?.nombreCompleto || user?.nombre || user?.username || "Control";
                let sigRole = "Espectador";
                if (lowerRol.includes('admin')) {
                    sigRole = "Admin";
                } else if (lowerRol.includes('control') || lowerRol.includes('juez')) {
                    sigRole = "Juez de Control";
                }

                await timingSignalRService.connect(selectedEvento, faseSeleccionadaParaSync?.id, name, sigRole);
                if (!isMounted) return;

                // 1. Sincronizar el temporizador si ya inició
                if (faseSeleccionadaParaSync.fechaHoraInicioReal && (
                    faseSeleccionadaParaSync.estado === 'En Carrera' ||
                    faseSeleccionadaParaSync.estado === 'Pendiente de Validación' ||
                    faseSeleccionadaParaSync.estado === 'Finalizada'
                )) {
                    const startMs = parseStartMs(faseSeleccionadaParaSync.fechaHoraInicioReal);
                    if (!Number.isNaN(startMs)) startLocalTimer(startMs);
                }

                // 2. Escuchar inicio de carrera (mismo instante que ve el cronometrista)
                const toStartIso = (startTime) => {
                    if (!startTime) return null;
                    if (startTime instanceof Date && !isNaN(startTime.getTime())) {
                        return startTime.toISOString();
                    }
                    const raw = String(startTime);
                    const parsed = new Date(raw.endsWith('Z') ? raw : `${raw}Z`);
                    if (!isNaN(parsed.getTime())) return parsed.toISOString();
                    const fallback = new Date(raw);
                    return !isNaN(fallback.getTime()) ? fallback.toISOString() : null;
                };

                const markEnCarrera = (faseId, startTime) => {
                    if (!faseId) return;
                    const startIso = toStartIso(startTime);
                    setFases(prev => prev.map(f =>
                        String(f.id) === String(faseId)
                            ? {
                                ...f,
                                estado: 'En Carrera',
                                fechaHoraInicioReal: startIso || f.fechaHoraInicioReal
                            }
                            : f
                    ));
                    if (String(faseId) === watchingFaseId && startIso) {
                        const startMs = parseStartMs(startIso);
                        if (!Number.isNaN(startMs)) startLocalTimer(startMs);
                    }
                };

                timingSignalRService.onRaceStarted((id, startTime) => {
                    markEnCarrera(id, startTime);
                });

                timingSignalRService.onGlobalRaceStarted(({ faseId, serverTime }) => {
                    markEnCarrera(faseId, serverTime);
                });

                // 4. Fin de carrera / oficialización
                const markFinalizada = (faseId) => {
                    const id = faseId || watchingFaseId;
                    if (!id) return;
                    stopLocalTimer();
                    setFases(prev => prev.map(f =>
                        String(f.id) === String(id) ? { ...f, estado: 'Finalizada' } : f
                    ));
                };

                timingSignalRService.onRaceFinished((id) => {
                    markFinalizada(id);
                    loadDatosPrueba(selectedPrueba);
                });

                timingSignalRService.onGlobalRaceOfficialized((faseId) => {
                    markFinalizada(faseId);
                    if (selectedPrueba) loadDatosPrueba(selectedPrueba);
                });

                // 5. Reset de carrera
                timingSignalRService.onRaceReset((id) => {
                    setFases(prev => prev.map(f =>
                        String(f.id) === String(id)
                            ? { ...f, estado: 'Programada', fechaHoraInicioReal: null }
                            : f
                    ));
                    if (String(id) === watchingFaseId) {
                        stopLocalTimer();
                        setElapsedTime(0);
                        setTiemposLocales({});
                    }
                });

                // 6. En revisión (mesa de control verificando)
                const markEnVerificacion = (faseId) => {
                    const id = typeof faseId === 'object' ? (faseId?.id ?? faseId?.Id) : faseId;
                    if (!id) return;
                    stopLocalTimer();
                    setFases(prev => prev.map(f =>
                        String(f.id) === String(id)
                            ? { ...f, estado: 'Pendiente de Validación' }
                            : f
                    ));
                };

                timingSignalRService.onRaceInReview(markEnVerificacion);
                timingSignalRService.onGlobalRaceInReview(markEnVerificacion);

                timingSignalRService.onGlobalResultStatusUpdated((resId, status) => {
                    if (!isMounted) return;
                    const idKey = String(resId);
                    setTiemposLocales(prev => {
                        const prevLocal = prev[idKey] || prev[Number(resId)] || {};
                        const next = {
                            ...prev,
                            [idKey]: { ...prevLocal, estadoCanto: status }
                        };
                        const resultados = faseSeleccionadaParaSync?.resultados || [];
                        return applyPositionsToTiemposLocales(resultados, next);
                    });
                });

            } catch (err) {
                console.error("Error connecting to live sync:", err);
            }
        };

        setupLiveSync();

        return () => {
            isMounted = false;
            // No desconectar el hub entero: solo salir del grupo al cambiar de fase.
            // disconnect() lo maneja el unmount / cambio de evento si hace falta.
            timingSignalRService.onTimeReceived(null);
            timingSignalRService.onGlobalTimeReceived(null);
            stopLocalTimer();
        };
    }, [selectedEvento, faseSeleccionadaParaSync?.id, viewMode]);

    // Funciones movidas arriba

const formatTimer = (ms) => (
    isMaratonEvent
        ? formatClockWithHoursFromMs(ms)
        : formatRaceTimeFromMs(ms)
);


const handleSimulateResults = () => {
    if (!faseSeleccionada) {
        setMessage('⚠️ Seleccioná una fase primero para simular.');
        return;
    }

    const tls = { ...tiemposLocales };

    // Generar tiempos aleatorios para todos los resultados de la fase seleccionada
    const baseResults = faseSeleccionada.resultados.map(r => {
        const minutos = Math.floor(Math.random() * 2) + 1;
        const segundos = Math.floor(Math.random() * 60);
        const centesimas = Math.floor(Math.random() * 99);

        const tiempoStr = `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}.${String(centesimas).padStart(2, '0')}`;
        const totalMs = (minutos * 60000) + (segundos * 1000) + (centesimas * 10);

        return { id: r.id, tiempoStr, totalMs };
    });

    // Ordenar por tiempo y asignar posiciones
    baseResults.sort((a, b) => a.totalMs - b.totalMs);

    baseResults.forEach((res) => {
        tls[res.id] = {
            ...(tls[res.id] || {}),
            tiempoOficial: res.tiempoStr
        };
    });

    const tlsConPosiciones = applyPositionsToTiemposLocales(faseSeleccionada.resultados, tls);
    setTiemposLocales(tlsConPosiciones);
    setMessage(`✅ Simulación completada para ${faseSeleccionada.nombreFase}.`);
};

const handleManualPlacementChange = (inscId, field, value) => {
    setManualPlacements(prev => ({
        ...prev,
        [inscId]: {
            ...(prev[inscId] || { serie: 1, carril: 1 }),
            [field]: parseInt(value) || 0
        }
    }));
};

const handleApplyManualGeneration = () => {
    const placements = inscriptos.map(ins => ({
        inscripcionId: ins.id,
        serie: manualPlacements[ins.id]?.serie || 1,
        carril: manualPlacements[ins.id]?.carril || 1
    }));

    if (placements.some(p => p.carril < 1 || p.carril > 9)) {
        setMessage("⚠️ Todos los carriles deben estar entre 1 y 9.");
        return;
    }

    // Validar que no haya carriles duplicados dentro de la misma serie
    const seriesMap = {};
    for (const p of placements) {
        if (!seriesMap[p.serie]) {
            seriesMap[p.serie] = new Set();
        }
        if (seriesMap[p.serie].has(p.carril)) {
            setMessage(`⚠️ El carril ${p.carril} está repetido en la Serie ${p.serie}.`);
            return;
        }
        seriesMap[p.serie].add(p.carril);
    }

    handleGenerarManual(placements);
    setIsManualMode(false);
};


const handleResultChange = (id, field, val) => {
    setTiemposLocales(prev => {
        const next = {
            ...prev,
            [id]: { ...prev[id], [field]: val }
        };
        // Al editar POS a mano no recalcular (carga manual / maratón)
        if (field === 'posicion') return next;
        if (faseSeleccionada?.resultados) {
            const allowManual = isManualTiming || isMaratonEvent;
            return applyPositionsToTiemposLocales(faseSeleccionada.resultados, next, {
                preserveManualPositions: allowManual,
            });
        }
        return next;
    });
};

const handleStatusChange = (id, status) => {
    setTiemposLocales(prev => {
        const next = {
            ...prev,
            [id]: {
                ...prev[id],
                estadoCanto: status,
                ...(status !== 'Pendiente' ? { tiempoOficial: '' } : {})
            }
        };
        if (faseSeleccionada?.resultados) {
            return applyPositionsToTiemposLocales(faseSeleccionada.resultados, next);
        }
        return next;
    });
};

const openTransferModal = (sourceId, sourcePos) => {
    if (!faseSeleccionada?.resultados) return;

    const sourceRes = faseSeleccionada.resultados.find(r => String(r.id) === String(sourceId));
    const resultadosScope = (isMaratonEvent && sourceRes)
        ? filterMaratonResultadosByClasificacion(
            faseSeleccionada.resultados,
            sourceRes,
            pruebas,
            maratonInscripcionEpMap
        )
        : faseSeleccionada.resultados;

    let allPositions = getTransferablePositions(resultadosScope, tiemposLocales);
    if (isMaratonEvent) {
        allPositions = enrichTransferOptionsForMaraton(
            allPositions,
            resultadosScope,
            pruebas,
            maratonInscripcionEpMap
        );
    }
    const options = allPositions.filter(o => String(o.id) !== String(sourceId));
    if (options.length === 0) {
        showAlert('warning', 'No hay otros puestos para traspasar en esta clasificación.');
        return;
    }
    const sourceOpt = allPositions.find(o => String(o.id) === String(sourceId));
    const clasificacionTitle = (isMaratonEvent && sourceRes)
        ? resolveMaratonClasificacionTitleForResultado(sourceRes, pruebas, maratonInscripcionEpMap)
        : null;
    const defaultTarget = options.find(o => o.posicion === sourcePos + 1) || options[0];
    setTransferModal({
        sourceId,
        sourcePos,
        sourceNombre: sourceOpt?.nombre || '',
        sourceTime: sourceOpt?.tiempo || '',
        targetPos: defaultTarget.posicion,
        targetId: defaultTarget.id,
        targetNombre: defaultTarget.nombre,
        targetTime: defaultTarget.tiempo || '',
        mode: 'keepTargetTime',
        editSourceTime: defaultTarget.tiempo || '',
        editTargetTime: sourceOpt?.tiempo || '',
        options,
        resultadosScope,
        clasificacionTitle,
    });
};

const updateTransferTarget = (targetPos) => {
    setTransferModal(prev => {
        if (!prev) return prev;
        const target = prev.options.find(o => o.posicion === Number(targetPos));
        if (!target) return prev;
        return {
            ...prev,
            targetPos: target.posicion,
            targetId: target.id,
            targetNombre: target.nombre,
            targetTime: target.tiempo || '',
            editSourceTime: target.tiempo || '',
            editTargetTime: prev.sourceTime || '',
        };
    });
};

const applyTransfer = () => {
    if (!transferModal || !faseSeleccionada?.resultados) return;
    const { sourceId, targetPos, mode, editSourceTime, editTargetTime, resultadosScope } = transferModal;
    const scopedResultados = resultadosScope?.length ? resultadosScope : faseSeleccionada.resultados;
    setTiemposLocales(prev => transferAthleteToPosition(
        scopedResultados,
        prev,
        sourceId,
        targetPos,
        mode === 'customTimes'
            ? { mode: 'customTimes', sourceTime: editSourceTime, targetTime: editTargetTime }
            : { mode: 'keepTargetTime' }
    ));
    setTransferModal(null);
    setMessage(mode === 'customTimes'
        ? '✅ Traspaso aplicado con tiempos corregidos. Guardá para confirmar.'
        : '✅ Puestos intercambiados (tiempos de cada puesto conservados). Guardá para confirmar.');
};

const eventoNombre = eventoActual?.nombre || 'Evento';
const pruebaNombre = pruebas.find(p => String(p.id) === String(selectedPrueba))?.nombre || 'Prueba';
const etiquetasEtapas = (() => {
    const fromEvento = [...new Set(
        (cronograma || [])
            .map(f => f.etapaNombre || f.EtapaNombre)
            .filter(Boolean)
    )];
    if (fromEvento.length) return fromEvento;
    return Object.keys(agrupadoPorEtapa);
})();

const handleExportFase = async () => {
    if (!faseSeleccionada) return;
    const maratonOpts = isMaratonEvent
        ? { isMaraton: true, pruebas, inscripcionEpMap: maratonInscripcionEpMap }
        : {};
    await PdfExportService.exportFase(faseSeleccionada, eventoActual || eventoNombre, pruebaNombre, maratonOpts);
    setShowPdfMenu(false);
};

const handleExportGrupoPrueba = async (etapa) => {
    const fasesDelGrupo = agrupadoPorEtapa[etapa] || [];
    if (!fasesDelGrupo.length) {
        setMessage(`⚠️ No hay fases de ${etapa} en la prueba seleccionada.`);
        setShowPdfMenu(false);
        return;
    }
    const maratonOpts = isMaratonEvent
        ? { isMaraton: true, pruebas, inscripcionEpMap: maratonInscripcionEpMap }
        : {};
    await PdfExportService.exportGrupo(
        fasesDelGrupo,
        eventoActual || eventoNombre,
        pruebaNombre,
        etapa,
        maratonOpts
    );
    setShowPdfMenu(false);
};

const handleExportGrupo = async (etapa) => {
    // "Todas las {etapa}" = todas las fases de esa etapa en el evento completo
    // (no solo la prueba seleccionada).
    let source = cronograma || [];
    try {
        if (selectedEvento) {
            const fresh = await FaseService.getByEvento(selectedEvento);
            if (fresh?.length) source = sortByFechaHoraProgramada(fresh);
        }
    } catch {
        // Usar cronograma en memoria
    }

    let fasesDelGrupo = source.filter(f =>
        (f.etapaNombre || f.EtapaNombre || 'Competencia') === etapa
    );
    if (!fasesDelGrupo.length) {
        fasesDelGrupo = agrupadoPorEtapa[etapa] || [];
    }
    if (!fasesDelGrupo.length) {
        setMessage(`⚠️ No hay fases de ${etapa} para exportar.`);
        setShowPdfMenu(false);
        return;
    }

    const maratonOpts = isMaratonEvent
        ? { isMaraton: true, pruebas, inscripcionEpMap: maratonInscripcionEpMap }
        : {};
    await PdfExportService.exportGrupo(
        fasesDelGrupo,
        eventoActual || eventoNombre,
        'Resultados',
        `Todas las ${etapa}`,
        maratonOpts
    );
    setShowPdfMenu(false);
};

const handleExportPrueba = async () => {
    const maratonOpts = isMaratonEvent
        ? { isMaraton: true, pruebas, inscripcionEpMap: maratonInscripcionEpMap }
        : {};
    await PdfExportService.exportPrueba(fases, eventoActual || eventoNombre, pruebaNombre, maratonOpts);
    setShowPdfMenu(false);
};

const eventoParaPdf = async () => {
    if (!selectedEvento) return eventoActual || eventoNombre;
    try {
        return await EventoService.getById(selectedEvento);
    } catch {
        return eventoActual || eventoNombre;
    }
};

const handleExportRegattaSchedule = async () => {
    await PdfExportService.exportRegattaSchedule(cronograma, await eventoParaPdf());
    setShowPdfMenu(false);
};

const handleExportStartListCompleto = async () => {
    await PdfExportService.exportCronogramaCompleto(cronograma, await eventoParaPdf());
    setShowPdfMenu(false);
};

const handleExportCsv = () => {
    if (filtroVisualFase === 'Todas') {
        CsvExportService.exportResultadosCsv(fases, eventoNombre, pruebaNombre);
    } else if (faseSeleccionada) {
        CsvExportService.exportResultadosCsv([faseSeleccionada], eventoNombre, pruebaNombre);
    }
    setShowPdfMenu(false);
};

const connectedStarter = activeJudges.find(j => {
        const role = (j.role || j.Role || '').toLowerCase();
        return role === 'largador';
    });
    const connectedTimekeeper = activeJudges.find(j => {
        const role = (j.role || j.Role || '').toLowerCase();
        return role === 'cronometrista';
    });
    const starterName = connectedStarter ? (connectedStarter.userName || connectedStarter.UserName || 'Largador') : '';
    const tkName = connectedTimekeeper ? (connectedTimekeeper.userName || connectedTimekeeper.UserName || 'Cronometrista') : '';
    const myName = user?.nombreCompleto || user?.nombre || user?.username || 'Control';
    const isStarterLinked = !!connectedStarter;
    const isTkLinked = !!connectedTimekeeper;
    const isSelfLinked = !!selectedEvento;

    const syncCard = (
        <div className="judges-sync-card" title="Estado de Enlace de Jueces">
            <div className="sync-desktop-row">
                <div className="sync-role-node">
                    <span className="sync-role-name">LARGADOR</span>
                    {connectedStarter ? (
                        <span className="sync-user-pill connected">{starterName.toUpperCase()}</span>
                    ) : (
                        <span className="sync-user-pill disconnected">DESCONECTADO</span>
                    )}
                </div>
                <div className={`sync-connector-line ${isStarterLinked ? 'active' : 'inactive'}`}>
                    <Link2 size={16} style={isStarterLinked ? undefined : { strokeDasharray: '3,3' }} />
                </div>
                <div className="sync-role-node">
                    <span className="sync-role-name">CONTROL</span>
                    <span className={`sync-user-pill ${isSelfLinked ? 'connected' : 'disconnected'}`}>{myName.toUpperCase()}</span>
                </div>
                <div className={`sync-connector-line ${isTkLinked ? 'active' : 'inactive'}`}>
                    <Link2 size={16} style={isTkLinked ? undefined : { strokeDasharray: '3,3' }} />
                </div>
                <div className="sync-role-node">
                    <span className="sync-role-name">MESA DE LLEGADA</span>
                    {connectedTimekeeper ? (
                        <span className="sync-user-pill connected">{tkName.toUpperCase()}</span>
                    ) : (
                        <span className="sync-user-pill disconnected">DESCONECTADO</span>
                    )}
                </div>
            </div>
            <div className="sync-mobile-dots" aria-label="Estado de enlace">
                <div className={`sync-dot-item ${isStarterLinked ? 'on' : 'off'}`}>
                    <span className="sync-dot" />
                    <span className="sync-dot-label">Larg.</span>
                </div>
                <div className={`sync-dot-item ${isSelfLinked ? 'on' : 'off'}`}>
                    <span className="sync-dot" />
                    <span className="sync-dot-label">Ctrl</span>
                </div>
                <div className={`sync-dot-item ${isTkLinked ? 'on' : 'off'}`}>
                    <span className="sync-dot" />
                    <span className="sync-dot-label">Lleg.</span>
                </div>
            </div>
        </div>
    );

    return (
    <>
        <div className={`gestion-resultados-container fade-in control-mobile-ready ${isEmbedded ? 'is-embedded' : ''} ${isControlOrManualPage ? 'has-inline-sync' : ''}`}>
        {!hideTabs && (
            <div className="admin-header-main control-page-header">
                <div>
                    <div className="control-title-row">
                        {!isEmbedded && (
                            <button
                                className="btn-admin-secondary"
                                onClick={() => navigate(-1)}
                                title="Volver"
                            >
                                <ArrowLeft size={12} />
                            </button>
                        )}
                        <h2 className="admin-title">Panel de Resultados y Start List</h2>
                    </div>
                    <p className="admin-subtitle control-page-subtitle">
                        {isMaratonEvent
                            ? 'Maratón: nómina por largada y sorteo de números de competidor.'
                            : 'Sorteo de carriles, armado de heats y carga de resultados oficiales.'}
                    </p>
                </div>
            </div>
        )}

        {message && <div className="alert-msg info fade-in">{message}</div>}

        <ResultadosHeader
            eventos={eventos}
            selectedEvento={selectedEvento}
            setSelectedEvento={setSelectedEvento}
            pruebas={pruebas}
            selectedPrueba={selectedPrueba}
            setSelectedPrueba={setSelectedPrueba}
            currentTab={currentTab}
            setCurrentTab={setCurrentTab}
            hideTabs={hideTabs}
            cronograma={cronograma}
            onSelectRegata={handleSelectRegata}
            selectedFaseId={selectedFaseIdForHeader}
            isMaraton={isMaratonEvent}
            maratonPdf={isMaratonEvent && currentTab === 'startList' ? maratonPdf : null}
            resultadosPdf={isMaratonEvent && currentTab === 'resultados' ? {
                hasFases: (fases?.length || 0) > 0,
                faseLabel: faseSeleccionada?.nombreFase || null,
                etapas: etiquetasEtapas,
                exporting: false,
                onExportFase: handleExportFase,
                onExportGrupo: handleExportGrupo,
                onExportPrueba: handleExportPrueba,
                onExportCsv: handleExportCsv,
            } : null}
        />

        {isControlOrManualPage && (
            <div className="control-sync-below-card">
                {syncCard}
            </div>
        )}

        {loading ? (
            <div className="loader-container"><div className="loader"></div></div>
        ) : isMaratonEvent && selectedEvento && currentTab === 'startList' ? (
            <div className="resultados-content-area">
                <MaratonStartListPanel
                    pruebas={pruebas}
                    selectedPrueba={selectedPrueba}
                    evento={eventoActual}
                    isAdmin={isAdmin}
                    onMessage={setMessage}
                    onPdfStateChange={setMaratonPdf}
                />
            </div>
        ) : selectedPrueba ? (
            <div className="resultados-content-area">

                {/* TAB: START LIST / SIEMBRA (solo Velocidad / pista) */}
                {currentTab === 'startList' && !isMaratonEvent && (
                    <div className="start-list-view fade-in">
                        <div className="action-bar-premium start-list-toolbar glass-effect mb-md">
                            <div className="info-badge-modern">
                                <List size={14} />
                                <span><strong>{inscriptos.length}</strong> Inscritos</span>
                            </div>
                            
                            <div className="start-list-toolbar-actions">
                                {canManageStartList && seedingStatus.needsSeeds && (
                                    <div className={`seeding-counter-badge ${seedingStatus.isComplete ? 'complete' : 'incomplete'}`}>
                                        <Star size={14} fill={seedingStatus.isComplete ? 'currentColor' : 'none'} />
                                        <span>{seedingStatus.currentSeeds}/{seedingStatus.requiredSeeds} cabezas de serie</span>
                                    </div>
                                )}
                                {canManageStartList && (
                                    <button
                                        className="btn-admin-action primary"
                                        onClick={handleSortearCarriles}
                                        disabled={saving || isManualMode || seedsBlockingSorteo}
                                        title={seedsBlockingSorteo
                                            ? `Seleccioná ${seedingStatus.missing} cabeza(s) de serie más para generar heats`
                                            : ''}
                                    >
                                        <RotateCcw size={16} /> {fases.length > 0 ? 'Regenerar Sorteo' : 'Generar Heats'}
                                    </button>
                                )}
                                
                                {canManageStartList && (
                                    <button
                                        className={`btn-admin-action secondary ${isManualMode ? 'active' : ''}`}
                                        onClick={() => {
                                            if (!isManualMode) {
                                                const N = inscriptos.length;
                                                const numSeries = Math.ceil(N / 9.0);
                                                const baseSize = Math.floor(N / numSeries);
                                                const extras = N % numSeries;

                                                let currentSerie = 1;
                                                let currentCount = 0;
                                                const initial = {};

                                                inscriptos.forEach((ins) => {
                                                    const targetSize = baseSize + (currentSerie <= extras ? 1 : 0);
                                                    const carril = currentCount + 1;

                                                    initial[ins.id] = { 
                                                        serie: currentSerie, 
                                                        carril: carril 
                                                    };

                                                    currentCount++;
                                                    if (currentCount >= targetSize) {
                                                        currentSerie++;
                                                        currentCount = 0;
                                                    }
                                                });
                                                setManualPlacements(initial);
                                            }
                                            setIsManualMode(!isManualMode);
                                        }}
                                    >
                                        {isManualMode ? '❌ Cancelar' : <><RefreshCw size={16} /> Manual</>}
                                    </button>
                                )}
                                
                                {canManageStartList && isManualMode && (
                                    <button
                                        className="btn-admin-action accent"
                                        onClick={handleApplyManualGeneration}
                                        disabled={seedsBlockingSorteo}
                                        title={seedsBlockingSorteo
                                            ? `Seleccioná ${seedingStatus.missing} cabeza(s) de serie más antes de aplicar`
                                            : ''}
                                    >
                                        🚀 Aplicar
                                    </button>
                                )}

                                {fases.length > 0 && (
                                    <div style={{ position: 'relative' }}>
                                        <button
                                            className="btn-admin-action secondary"
                                            onClick={() => setShowPdfMenu(v => !v)}
                                        >
                                            <FileDown size={16} /> Exportar PDF <ChevronDown size={14} />
                                        </button>
                                        {showPdfMenu && (
                                            <div className="pdf-dropdown-menu fade-in">
                                                <button onClick={handleExportRegattaSchedule}>📅 Regatta Schedule</button>
                                                <button onClick={handleExportStartListCompleto}>👥 Start List Completo</button>
                                                <button onClick={handleExportPrueba}>🏆 Prueba Seleccionada</button>
                                                {etiquetasEtapas.map(etapa => (
                                                    <button key={etapa} onClick={() => handleExportGrupoPrueba(etapa)}>📋 Solo {etapa}</button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {isAdmin && fases.length > 0 && (
                                    <button
                                        className="btn-admin-action info"
                                        onClick={handleRecalcularCronograma}
                                        disabled={saving}
                                    >
                                        <RefreshCw size={16} /> Reprogramar
                                    </button>
                                )}
                            </div>
                        </div>

                        {canManageStartList && inscriptos.length > 0 && (
                            <div className={`inscriptos-seeding-panel glass-effect p-md mb-lg ${seedsBlockingSorteo ? 'seeding-incomplete' : ''}`} style={{ borderRadius: 'var(--radius-lg)', position: 'relative' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: isNominaCollapsed ? '0' : '1rem' }}>
                                    <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-primary-light)' }}>
                                        Nómina de Inscritos y Siembra
                                    </h3>
                                    <button 
                                        className="btn-admin-icon" 
                                        onClick={() => setIsNominaCollapsed(!isNominaCollapsed)}
                                        title={isNominaCollapsed ? "Expandir" : "Minimizar"}
                                        style={{ width: '28px', height: '28px', borderRadius: '4px' }}
                                    >
                                        {isNominaCollapsed ? <Plus size={14} /> : <Minus size={14} />}
                                    </button>
                                </div>

                                {!isNominaCollapsed && (
                                    <div className="fade-in">
                                        {seedingStatus.needsSeeds && (
                                            <div className={`seeding-status-banner ${seedingStatus.isComplete ? 'complete' : 'incomplete'}`}>
                                                {seedingStatus.isComplete ? (
                                                    <>
                                                        <Star size={16} fill="currentColor" />
                                                        <span>
                                                            Siembra completa: {seedingStatus.currentSeeds} de {seedingStatus.requiredSeeds} cabezas de serie seleccionadas.
                                                            Ya podés generar los heats.
                                                        </span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <span className="seeding-warning-icon">⚠</span>
                                                        <span>
                                                            Con <strong>{seedingStatus.N} inscritos</strong> necesitás marcar{' '}
                                                            <strong>{seedingStatus.requiredSeeds} cabezas de serie</strong> (1 cada 9 atletas).
                                                            Llevas <strong>{seedingStatus.currentSeeds}</strong> — faltan{' '}
                                                            <strong>{seedingStatus.missing}</strong> para poder sortear.
                                                        </span>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                        {!seedingStatus.needsSeeds && seedingStatus.N > 0 && (
                                            <div className="seeding-status-banner info">
                                                <span>
                                                    Con {seedingStatus.N} inscritos no se requieren cabezas de serie. Podés generar heats directamente.
                                                </span>
                                            </div>
                                        )}
                                        <div className="admin-table-wrapper" style={{ maxHeight: '300px', borderRadius: 'var(--radius-md)' }}>
                                            <table className="admin-table">
                                                <thead>
                                                    <tr>
                                                        <th>Atleta / Tripulación</th>
                                                        <th>Club</th>
                                                        {isManualMode ? (
                                                            <>
                                                                <th style={{ textAlign: 'center' }}>Serie / Heat</th>
                                                                <th style={{ textAlign: 'center' }}>Carril</th>
                                                            </>
                                                        ) : (
                                                            <th style={{ textAlign: 'center' }}>Cabeza de Serie (Carril 5)</th>
                                                        )}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {inscriptos.map(ins => (
                                                        <tr key={ins.id} style={{ background: ins.esCabezaDeSerie ? 'rgba(var(--color-accent-rgb), 0.1)' : 'transparent', borderBottom: '1px solid var(--color-border)' }}>
                                                            <td>
                                                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                    <strong style={{ color: ins.esCabezaDeSerie ? 'var(--color-accent)' : 'inherit', fontSize: '1.1rem' }}>
                                                                        {ins.tripulantes && ins.tripulantes.length > 0 
                                                                            ? [ins.participanteNombreCompleto, ...ins.tripulantes.map(t => t.participanteNombreCompleto)].join(' - ')
                                                                            : (ins.participanteNombreCompleto || "Bote de Equipo")
                                                                        }
                                                                    </strong>
                                                                    {ins.tripulantes && ins.tripulantes.length > 0 && (
                                                                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)', marginTop: '2px', letterSpacing: '0.5px' }}>
                                                                            TRIPULACIÓN COMPLETA
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td>{ins.clubNombre || ins.clubSigla || 'Independiente'}</td>
                                                            <td style={{ textAlign: 'center' }}>
                                                                {isManualMode ? (
                                                                    <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
                                                                        <input 
                                                                            type="number"
                                                                            className="admin-input-small"
                                                                            style={{ width: '60px', textAlign: 'center' }}
                                                                            value={manualPlacements[ins.id]?.serie || 1}
                                                                            onChange={(e) => handleManualPlacementChange(ins.id, 'serie', e.target.value)}
                                                                        />
                                                                    </div>
                                                                ) : !canManageStartList ? (
                                                                    ins.esCabezaDeSerie ? (
                                                                        <Star size={16} fill="var(--color-accent)" color="var(--color-accent)" style={{ opacity: 0.8 }} />
                                                                    ) : (
                                                                        <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                                                                    )
                                                                ) : (
                                                                    <button
                                                                        className="btn-icon-admin"
                                                                        onClick={() => handleToggleSeeding(ins.id)}
                                                                        title={ins.esCabezaDeSerie ? "Quitar Cabeza de Serie" : "Marcar como Cabeza de Serie"}
                                                                        style={{
                                                                            color: ins.esCabezaDeSerie ? 'var(--color-accent)' : 'var(--color-text-muted)',
                                                                            background: ins.esCabezaDeSerie ? 'rgba(var(--color-accent-rgb), 0.1)' : 'var(--color-bg-tertiary)',
                                                                            border: ins.esCabezaDeSerie ? '1px solid var(--color-accent)' : '1px solid var(--color-border)',
                                                                            padding: '0.4rem',
                                                                            borderRadius: '50%'
                                                                        }}
                                                                    >
                                                                        <Star size={16} fill={ins.esCabezaDeSerie ? 'var(--color-accent)' : 'none'} />
                                                                    </button>
                                                                )}
                                                            </td>
                                                            {isManualMode && (
                                                                <td style={{ textAlign: 'center' }}>
                                                                    <input 
                                                                        type="number"
                                                                        className="admin-input-small"
                                                                        style={{ width: '60px', textAlign: 'center' }}
                                                                        min="1" max="9"
                                                                        value={manualPlacements[ins.id]?.carril || 1}
                                                                        onChange={(e) => handleManualPlacementChange(ins.id, 'carril', e.target.value)}
                                                                    />
                                                                </td>
                                                            )}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)', marginTop: '1rem', fontStyle: 'italic' }}>
                                            {seedingStatus.needsSeeds ? (
                                                <>
                                                    * Marcá exactamente {seedingStatus.requiredSeeds} cabeza{seedingStatus.requiredSeeds !== 1 ? 's' : ''} de serie
                                                    ({seedingStatus.currentSeeds}/{seedingStatus.requiredSeeds} seleccionadas).
                                                    El sistema ubicará automáticamente a los cabezas de serie en el Carril 5 de cada serie.
                                                </>
                                            ) : (
                                                <>
                                                    * Con 9 o menos inscritos no hace falta sembrar cabezas de serie.
                                                    El sistema ubicará automáticamente a los cabezas de serie en el Carril 5 de cada serie cuando corresponda.
                                                </>
                                            )}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}

                        {(() => {
                            const fasesParaStartList = filtroVisualFase !== 'Todas'
                                ? fases.filter(f => f.nombreFase === filtroVisualFase)
                                : fases;

                            const gruposFiltrados = fasesParaStartList.reduce((acc, f) => {
                                const etapa = f.etapaNombre || f.EtapaNombre || 'Competencia';
                                if (!acc[etapa]) acc[etapa] = [];
                                acc[etapa].push(f);
                                return acc;
                            }, {});

                            if (Object.keys(gruposFiltrados).length === 0) {
                                return (
                                    <div className="empty-state-card glass-effect">
                                        <p>No se han generado las series para esta prueba.</p>
                                        <span>Presiona el botón de arriba para sortear los carriles automáticamente.</span>
                                    </div>
                                );
                            }

                            return (
                                <div className="series-preview-section fade-in">
                                    <h3 style={{ margin: '1.5rem 0 1rem 0', fontSize: '1.1rem', color: 'var(--color-primary-light)', display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                        🏁 {faseSeleccionada ? `#${cronograma.findIndex(c => c.id === faseSeleccionada.id) + 1} - ` : ''} Series y Sorteo de Carriles
                                        {filtroVisualFase !== 'Todas' && (
                                            <span style={{ fontSize: '0.8rem', fontWeight: 400, color: 'var(--color-text-dim)', background: 'rgba(100,160,255,0.1)', border: '1px solid rgba(100,160,255,0.2)', borderRadius: '6px', padding: '2px 10px' }}>
                                                Mostrando: <strong style={{ color: 'var(--color-primary-light)' }}>{filtroVisualFase}</strong>
                                                <button
                                                    onClick={() => setFiltroVisualFase('Todas')}
                                                    style={{ marginLeft: '8px', background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: '0.85rem' }}
                                                    title="Ver todas las fases"
                                                >✕</button>
                                            </span>
                                        )}
                                    </h3>
                                    {Object.entries(gruposFiltrados).map(([etapa, fasesDeEtapa]) => (
                                        <div key={etapa} className="etapa-wrapper mb-lg">
                                            <div className="fases-grid-responsive">
                                                {fasesDeEtapa.map(f => (
                                                    <FaseCard
                                                        key={f.id}
                                                        fase={f}
                                                        canEditHorario={canManageStartList}
                                                        onUpdateHorario={handleUpdateFaseHorario}
                                                        savingHorario={saving}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            );
                        })()}

                    </div>
                )}

                {/* TAB: RESULTADOS */}
                {currentTab === 'resultados' && (
                    <div className="resultados-view fade-in">
                        <div className="action-bar-premium glass-effect mb-md" style={{ padding: '0.8rem 1.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div className="action-bar-left">
                                <div className="info-badge-modern">
                                    <Trophy size={14} />
                                    <span><strong>{fases.length}</strong> {fases.length === 1 ? 'Fase' : 'Fases'}</span>
                                </div>
                                {fases.length > 0 && (
                                    <div className="action-bar-fase-controls">
                                        <select
                                            className="admin-select compact action-bar-fase-select"
                                            value={filtroVisualFase}
                                            onChange={(e) => setFiltroVisualFase(e.target.value)}
                                        >
                                            <option value="Todas">— Seleccionar Fase —</option>
                                            {fases.map(f => (
                                                <option key={f.id} value={f.nombreFase}>
                                                    {f.nombreFase} {normalizeFaseEstado(f.estado) === 'En Carrera' ? '🔴' : ''}
                                                </option>
                                            ))}
                                        </select>
                                        
                                        <button
                                            className="btn-admin-icon"
                                            onClick={() => loadDatosPrueba(selectedPrueba)}
                                            disabled={loading}
                                            title="Actualizar"
                                        >
                                            <RefreshCw size={14} className={loading ? 'spin' : ''} />
                                        </button>

                                        {(() => {
                                            const badge = getFaseStatusBadge(faseSeleccionada);
                                            if (!badge) return null;
                                            return (
                                                <span
                                                    className={badge.className}
                                                    title={badge.title}
                                                >
                                                    <span className="fase-status-dot" aria-hidden />
                                                    {badge.label}
                                                </span>
                                            );
                                        })()}
                                    </div>
                                )}
                            </div>

                            <div className="action-bar-right">
                                {fases.length > 0 && (isAdmin || viewMode === 'tiempos' || viewMode === 'resultados') && promotionStatus.showButton && (
                                    <button
                                        className="btn-admin-action success"
                                        onClick={handlePromoverEtapa}
                                        disabled={saving}
                                        title={promotionStatus.message}
                                        style={!promotionStatus.canPromote ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                                    >
                                        🏆 Promover Etapa
                                    </button>
                                )}

                                {fases.length > 0 && !isMaratonEvent && (
                                    <div style={{ position: 'relative' }}>
                                        <button
                                            className="btn-admin-action secondary"
                                            onClick={() => setShowPdfMenu(v => !v)}
                                        >
                                            <FileDown size={16} /> PDF <ChevronDown size={14} />
                                        </button>
                                        {showPdfMenu && (
                                            <div className="pdf-dropdown-menu fade-in">
                                                {faseSeleccionada && <button onClick={handleExportFase}>📄 Solo: {faseSeleccionada.nombreFase}</button>}
                                                {etiquetasEtapas.map(etapa => (
                                                    <button key={etapa} onClick={() => handleExportGrupo(etapa)}>📋 Todas las {etapa}</button>
                                                ))}
                                                <div className="dropdown-divider" />
                                                <button onClick={handleExportPrueba} className="highlight">🏆 Prueba Completa</button>
                                                <button onClick={handleExportCsv} className="success">📊 Exportar Excel (.csv)</button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {promotionStatus.showBanner && promotionStatus.message && (
                            <div className={`promotion-status-banner ${promotionStatus.canPromote ? 'ready' : 'pending'}`}>
                                {promotionStatus.canPromote ? '✅' : '⚠️'} {promotionStatus.message}
                            </div>
                        )}

                        {promotionStatus.hintWhenHidden && (
                            <div className="promotion-status-banner info">
                                ℹ️ {promotionStatus.hintWhenHidden}
                            </div>
                        )}


                        {faseSeleccionada ? (
                            <div className="resultados-main-card glass-effect p-md">
                                {isRaceRunning && (
                                    <div className="live-monitor-header fade-in">
                                        <div className="live-badge">🔴 EN VIVO</div>
                                        <div className="live-monitor-follow">
                                            Siguiendo regata: <span className="live-timer-inline">{formatTimer(elapsedTime)}</span>
                                        </div>
                                    </div>
                                )}

                                {(faseSeleccionada.estado === "Pendiente de Validación" || faseSeleccionada.estado === "Finalizada") && (
                                    viewMode === 'tiempos' ? (
                                        <div className="alert-msg warning fade-in" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderLeft: '4px solid #f59e0b', background: 'rgba(245,158,11,0.1)' }}>
                                            <span style={{ color: '#f59e0b', fontWeight: 600 }}>
                                                ⚠️ Modo Override — Esta fase ya fue {faseSeleccionada.estado === 'Finalizada' ? 'oficializada' : 'completada'}. Podés editar tiempos y posiciones directamente.
                                            </span>
                                        </div>
                                    ) : (
                                        <div className="alert-msg warning fade-in alert-oficial-publicado">
                                            <span>
                                                {faseSeleccionada.estado === "Pendiente de Validación"
                                                    ? '🏁 Serie completada. Podés descalificar (DSQ), traspasar puestos con «Mover» y luego «Guardar y Hacer Oficial».'
                                                    : '✅ Resultados oficiales publicados.'}
                                            </span>
                                        </div>
                                    )
                                )}
                                {isMaratonEvent ? (
                                    <MaratonResultadosGrids
                                        fase={faseSeleccionada}
                                        pruebas={pruebas}
                                        tiemposLocales={tiemposLocales}
                                        onResultChange={handleResultChange}
                                        onStatusChange={canEditResults ? handleStatusChange : undefined}
                                        onTransferRequest={canEditResults ? openTransferModal : undefined}
                                        isLocked={(isAdmin || viewMode === 'tiempos' || viewMode === 'resultados' || canEditResults) ? false : isLocked}
                                        isSuccess={saveSuccess}
                                        isAdmin={canEditResults}
                                        allowManualPositions={isManualTiming || isMaratonEvent}
                                        isMaraton
                                        inscripcionEpMap={maratonInscripcionEpMap}
                                    />
                                ) : (
                                    <ResultadosTable
                                        fase={faseSeleccionada}
                                        tiemposLocales={tiemposLocales}
                                        onResultChange={handleResultChange}
                                        onStatusChange={canEditResults ? handleStatusChange : undefined}
                                        onTransferRequest={canEditResults ? openTransferModal : undefined}
                                        isLocked={(isAdmin || viewMode === 'tiempos' || viewMode === 'resultados' || canEditResults) ? false : isLocked}
                                        isSuccess={saveSuccess}
                                        isAdmin={canEditResults}
                                        allowManualPositions={isManualTiming}
                                        isMaraton={false}
                                    />
                                )}
                                
                                {(isAdmin || viewMode === 'tiempos' || viewMode === 'resultados') && (
                                    <div className="form-footer-actions mt-md" style={{ justifyContent: 'space-between' }}>
                                        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center' }}>
                                            {isBronce && (
                                                <span style={{ fontSize: '0.75rem', color: '#CD7F32', fontWeight: 'bold', background: 'rgba(205,127,50,0.1)', padding: '4px 10px', borderRadius: '4px', border: '1px solid rgba(205,127,50,0.2)' }}>
                                                    PLAN BRONCE: CARGA MANUAL HABILITADA
                                                </span>
                                            )}
                                            {viewMode === 'tiempos' && !isBronce && !isManualTiming && (
                                                <button
                                                    className="btn-admin-secondary"
                                                    onClick={handleSimulateResults}
                                                    style={{ borderColor: 'var(--color-accent)', color: 'var(--color-accent)' }}
                                                    title="Genera tiempos aleatorios para testear (sobreescribe los actuales)"
                                                >
                                                    ⚡ Simular Tiempos
                                                </button>
                                            )}
                                            <button
                                                className="btn-admin-secondary"
                                                onClick={() => openReiniciarDialog(faseSeleccionada, isMaratonEvent)}
                                                style={{ borderColor: 'rgba(255, 100, 100, 0.3)', color: '#ff6b6b' }}
                                                title={isMaratonEvent
                                                    ? 'Borrar tiempos y reiniciar la largada (conserva inscripciones)'
                                                    : 'Borrar todos los tiempos y reiniciar la serie (conserva carriles)'}
                                            >
                                                <RotateCcw size={14} style={{ marginRight: '6px' }} />
                                                {isMaratonEvent ? 'Reiniciar Largada' : 'Reiniciar Fase'}
                                            </button>
                                        </div>
                                        {juezControlSolo && faseSeleccionada && !juezControlPuedeGuardar && (
                                            <div
                                                className="juez-control-guard-banner"
                                                style={{
                                                    flex: '1 1 100%',
                                                    marginTop: '0.75rem',
                                                    padding: '10px 14px',
                                                    borderRadius: '8px',
                                                    background: 'rgba(255, 193, 7, 0.12)',
                                                    border: '1px solid rgba(255, 193, 7, 0.35)',
                                                    color: 'var(--color-text-primary)',
                                                    fontSize: '0.88rem',
                                                    lineHeight: 1.45,
                                                }}
                                            >
                                                ⛔ {juezControlGuardMsg}
                                            </div>
                                        )}
                                        <button
                                            className="btn-admin-primary"
                                            onClick={() => {
                                                const pendingValidation = faseSeleccionada.estado === 'Pendiente de Validación'
                                                    || faseSeleccionada.estado === 'PendienteValidacion';
                                                handleSaveTiempos(faseSeleccionada.id, pendingValidation);
                                            }}
                                            disabled={saving || (juezControlSolo && !juezControlPuedeGuardar)}
                                            title={juezControlSolo && !juezControlPuedeGuardar ? juezControlGuardMsg : undefined}
                                            style={
                                                (faseSeleccionada.estado === 'Pendiente de Validación' || faseSeleccionada.estado === 'PendienteValidacion')
                                                    ? { background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', border: 'none' }
                                                    : undefined
                                            }
                                        >
                                            💾 {saving
                                                ? 'Procesando...'
                                                : (faseSeleccionada.estado === 'Pendiente de Validación' || faseSeleccionada.estado === 'PendienteValidacion')
                                                    ? 'Guardar y Hacer Oficial'
                                                    : 'Guardar Tiempos Oficiales'}
                                        </button>
                                    </div>
                                )}
                                {isAdmin && isLocked && (
                                    <div style={{ marginTop: '0.5rem', color: 'var(--color-warning)', fontSize: '0.85rem', textAlign: 'right' }}>
                                        ⚠️ Esta prueba está marcada como bloqueada, pero puedes guardar cambios si es necesario.
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="empty-state">
                                {fases.length > 0
                                    ? 'Seleccioná una fase en el desplegable o una regata específica arriba para ver la grilla.'
                                    : viewMode === 'resultados'
                                        ? 'No hay resultados oficiales guardados para esta prueba todavía.'
                                        : 'Seleccioná una fase para cargar tiempos.'}
                            </div>
                        )}
                    </div>
                )}
            </div>
        ) : selectedEvento && cronograma.length > 0 ? (
            <div className="global-cronograma-view fade-in" style={{ padding: '0 1rem' }}>
                <div className="section-header-row mb-lg" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                        <h3 style={{ color: 'var(--color-text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Calendar size={20} style={{ color: 'var(--color-primary)' }} />
                            Cronograma General del Evento
                        </h3>
                        <p style={{ color: 'var(--color-text-dim)', fontSize: '0.9rem', margin: '0.3rem 0 0 0' }}>
                            Vista consolidada de todas las series, semifinales y finales programadas.
                        </p>
                    </div>
                    <button 
                        className="btn-admin-secondary"
                        onClick={handleRecalcularCronograma}
                        disabled={saving}
                        style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                    >
                        <RefreshCw size={16} className={saving ? "spin" : ""} />
                        Reprogramar Todo el Evento
                    </button>
                </div>
                
                <div className="fases-grid-responsive">
                    {cronograma.map((f, idx) => (
                        <div 
                            key={f.id} 
                            onClick={() => handleSelectRegata(f)} 
                            style={{ cursor: 'pointer', transition: 'transform 0.2s' }}
                            onMouseOver={e => e.currentTarget.style.transform = 'translateY(-4px)'}
                            onMouseOut={e => e.currentTarget.style.transform = 'translateY(0)'}
                        >
                            <FaseCard 
                                fase={f} 
                                showPruebaName={true} 
                                filtroVisualFase="Cronograma"
                                pruebaNro={idx + 1}
                                canEditHorario={canManageStartList}
                                onUpdateHorario={handleUpdateFaseHorario}
                                savingHorario={saving}
                            />
                        </div>
                    ))}
                </div>
            </div>
        ) : (
            <div className="empty-selection-state">
                <div className="icon-circle">🎯</div>
                <h3>{isMaratonEvent ? 'Seleccioná un evento y una largada' : 'Seleccioná un evento y una regata'}</h3>
                <p>
                    {isMaratonEvent
                        ? 'Para armar la nómina y sortear números, elegí una largada del menú superior.'
                        : 'Para comenzar a gestionar los carriles o cargar tiempos, debés elegir una competencia del menú superior o ver el cronograma completo.'}
                </p>
            </div>
        )}
    </div>
    <Modal
        isOpen={!!transferModal}
        onClose={() => setTransferModal(null)}
        title="Traspasar puesto"
        maxWidth="520px"
        footer={
            <>
                <button type="button" className="btn-admin-secondary" onClick={() => setTransferModal(null)}>
                    Cancelar
                </button>
                <button type="button" className="btn-admin-primary" onClick={applyTransfer}>
                    Aplicar traspaso
                </button>
            </>
        }
    >
        {transferModal && (
            <div className="transfer-modal-body">
                <p className="transfer-modal-lead">
                    Movés el resultado de <strong>{transferModal.sourceNombre || 'Atleta'}</strong> (puesto {transferModal.sourcePos})
                    sin reescribir nombres ni clubes: se intercambian los tiempos con el puesto destino.
                    {transferModal.clasificacionTitle && (
                        <> Solo se listan atletas de <strong>{transferModal.clasificacionTitle}</strong>.</>
                    )}
                </p>

                <label className="transfer-field">
                    <span>Puesto destino</span>
                    <select
                        value={transferModal.targetPos}
                        onChange={(e) => updateTransferTarget(e.target.value)}
                    >
                        {transferModal.options.map(o => {
                            const clasificacion = isMaratonEvent && (o.categoriaLabel || o.boteLabel)
                                ? ` · ${[o.categoriaLabel, o.boteLabel].filter(x => x && x !== '—').join(' · ')}`
                                : '';
                            return (
                                <option key={o.id} value={o.posicion}>
                                    #{o.posicion} — {o.nombre || 'Sin nombre'}{clasificacion} ({formatRaceTime(o.tiempo) || '—'})
                                </option>
                            );
                        })}
                    </select>
                </label>

                <div className="transfer-mode-options">
                    <label className={`transfer-mode-card ${transferModal.mode === 'keepTargetTime' ? 'active' : ''}`}>
                        <input
                            type="radio"
                            name="transferMode"
                            checked={transferModal.mode === 'keepTargetTime'}
                            onChange={() => setTransferModal(prev => prev && ({ ...prev, mode: 'keepTargetTime' }))}
                        />
                        <div>
                            <strong>Conservar tiempo del puesto destino</strong>
                            <span>
                                {transferModal.sourceNombre || 'Origen'} pasa al #{transferModal.targetPos} con el tiempo {formatRaceTime(transferModal.targetTime) || '—'}.
                                {transferModal.targetNombre || 'Destino'} queda en #{transferModal.sourcePos} con {formatRaceTime(transferModal.sourceTime) || '—'}.
                            </span>
                        </div>
                    </label>
                    <label className={`transfer-mode-card ${transferModal.mode === 'customTimes' ? 'active' : ''}`}>
                        <input
                            type="radio"
                            name="transferMode"
                            checked={transferModal.mode === 'customTimes'}
                            onChange={() => setTransferModal(prev => prev && ({ ...prev, mode: 'customTimes' }))}
                        />
                        <div>
                            <strong>Corregir posición y tiempo</strong>
                            <span>Elegí el traspaso y ajustá manualmente ambos tiempos antes de aplicar.</span>
                        </div>
                    </label>
                </div>

                {transferModal.mode === 'customTimes' && (
                    <div className="transfer-custom-times">
                        <label className="transfer-field">
                            <span>Nuevo tiempo — {transferModal.sourceNombre || 'Origen'} (irá a #{transferModal.targetPos})</span>
                            <input
                                type="text"
                                className="admin-input-small"
                                value={transferModal.editSourceTime}
                                onChange={(e) => setTransferModal(prev => prev && ({ ...prev, editSourceTime: e.target.value }))}
                                placeholder={isMaratonEvent ? '1:15:45 o 1hs, 15m 45s' : '00:00.000'}
                            />
                        </label>
                        <label className="transfer-field">
                            <span>Nuevo tiempo — {transferModal.targetNombre || 'Destino'} (irá a #{transferModal.sourcePos})</span>
                            <input
                                type="text"
                                className="admin-input-small"
                                value={transferModal.editTargetTime}
                                onChange={(e) => setTransferModal(prev => prev && ({ ...prev, editTargetTime: e.target.value }))}
                                placeholder={isMaratonEvent ? '1:15:45 o 1hs, 15m 45s' : '00:00.000'}
                            />
                        </label>
                    </div>
                )}
            </div>
        )}
    </Modal>
    <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={closeConfirmDialog}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        message={confirmDialog.message}
        type={confirmDialog.type}
        confirmText={confirmDialog.confirmText}
        loading={saving}
    />
    <ReiniciarFaseDialog
        isOpen={reiniciarDialog.isOpen}
        onClose={closeReiniciarDialog}
        onConfirm={confirmReiniciarFase}
        loading={saving}
        faseNombre={reiniciarDialog.faseNombre}
        faseEstado={reiniciarDialog.faseEstado}
        isMaraton={reiniciarDialog.isMaraton}
    />
    </>
);
};

export default GestionResultadosSection;
