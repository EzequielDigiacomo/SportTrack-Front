/**
 * SchedulerService.js
 * Motor de cálculo de cronograma inteligente basado en "Bloques por Categoría" e "Intercalación Activa".
 * Agrupa las series de la misma categoría de manera consecutiva y coloca las semis/finales
 * en los huecos naturales entre categorías respetando una ventana de descanso configurable
 * (default 40 minutos: misma categoría/sexo entre pruebas distintas, y semis→finales).
 * Adicionalmente, retiene las Finales para que comiencen a partir de una hora preferencial (ej. 10:30 AM).
 */

/** Perfil "Todo Manual": el usuario fija cada hora; no se reubica nada. */
export const isHorarioManualLibre = (perfilTiempoOrEvento) => {
    const perfil = typeof perfilTiempoOrEvento === 'string'
        ? perfilTiempoOrEvento
        : (perfilTiempoOrEvento?.perfilTiempo || perfilTiempoOrEvento?.PerfilTiempo || '');
    return String(perfil).toLowerCase() === 'manuallibre';
};

const formatHoraFromValue = (val) => {
    if (!val) return '—';
    const date = new Date(val);
    if (!isNaN(date.getTime())) {
        return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
    const match = String(val).match(/(\d{2}):(\d{2})/);
    return match ? `${match[1]}:${match[2]}` : '—';
};

const SchedulerService = {
    recalcularTiempos: (items, config = {}) => {
        if (!items || items.length === 0) return [];

        // Modo todo manual: devolver horarios exactos sin pateo ni gaps.
        if (config.horarioManual || isHorarioManualLibre(config.perfilTiempo)) {
            return items.map((item) => {
                const original = item.fechaHoraProgramada || item.time || item.fechaHoraOriginal
                    || item.prueba?.fechaHora || item.raw?.fechaHora || item.raw?.fechaHoraProgramada;
                return {
                    ...item,
                    timeCalculated: original,
                    nuevaHora: formatHoraFromValue(original),
                    diaOffset: 0,
                };
            }).sort((a, b) => {
                const ta = new Date(a.timeCalculated || 0).getTime();
                const tb = new Date(b.timeCalculated || 0).getTime();
                const safeA = Number.isNaN(ta) ? Number.POSITIVE_INFINITY : ta;
                const safeB = Number.isNaN(tb) ? Number.POSITIVE_INFINITY : tb;
                return safeA - safeB;
            });
        }

        const gapRecuperacionMin = Math.max(
            1,
            Number(config.gapRecuperacionMinutos ?? (config.gapRecuperacionMs != null ? config.gapRecuperacionMs / 60000 : 40)) || 40
        );
        
        const {
            gapBaseMs = (config.gapEntrePruebas || 10) * 60 * 1000,
            gapRecuperacionMs = gapRecuperacionMin * 60 * 1000,
            horaInicioEvento = "08:00",
            horaFinEvento = "18:00",
            sinReceso = false,
            horaInicioReceso = "13:00",
            horaFinReceso = "14:00",
            horaInicioFinales = config.horaInicioFinales || "10:30",
            usarGapVariable = config.usarGapVariable || false,
            conservarDiasActuales = config.conservarDiasActuales !== false,
            fechaFin = config.fechaFin || config.FechaFin || null
        } = config;

        const gapRecuperacionMinutos = gapRecuperacionMs / 60000;

        const valorHorario = (item) => (
            item.fechaHoraProgramada || item.time || item.fechaHoraOriginal || item.prueba?.fechaHora || item.raw?.fechaHora || item.raw?.fechaHoraProgramada
        );

        const getMinutesOfDay = (item) => {
            const val = valorHorario(item);
            if (!val) return 480;

            const date = new Date(val);
            if (!isNaN(date.getTime())) {
                return date.getHours() * 60 + date.getMinutes();
            }

            const match = String(val).match(/(\d{2}):(\d{2})/);
            if (match) return parseInt(match[1]) * 60 + parseInt(match[2]);
            return 480; // 08:00 default
        };

        const getTimeMs = (item) => {
            const val = valorHorario(item);
            const date = new Date(val);
            if (!isNaN(date.getTime())) return date.getTime();
            return getMinutesOfDay(item) * 60 * 1000;
        };

        const fechaSolo = (valor) => {
            const match = String(valor || '').match(/^(\d{4}-\d{2}-\d{2})/);
            return match ? match[1] : '';
        };

        const fechaLocalDeItem = (item) => {
            const val = valorHorario(item);
            const date = new Date(val);
            if (!isNaN(date.getTime())) {
                return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
            }
            const match = String(val || '').match(/^(\d{4}-\d{2}-\d{2})/);
            return match ? match[1] : '';
        };

        const diasEntreFechas = (desde, hasta) => {
            if (!desde || !hasta) return 0;
            const a = new Date(`${desde}T12:00:00`);
            const b = new Date(`${hasta}T12:00:00`);
            if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
            return Math.round((b.getTime() - a.getTime()) / 86400000);
        };

        const sumarDiasLocal = (fecha, dias) => {
            const d = new Date(`${fecha}T12:00:00`);
            d.setDate(d.getDate() + dias);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };

        const getPruebaId = (item) => {
            return item.eventoPruebaId || item.raw?.eventoPruebaId || item.raw?.id || "unknown";
        };

        const getCatAndSex = (item) => {
            const f = item.raw || item;
            const p = f.etapa?.eventoPrueba?.prueba 
                   || f.prueba?.prueba 
                   || f.prueba 
                   || f.eventoPrueba?.prueba 
                   || f;
            const catId = p?.categoriaId || p?.categoria?.id || p?.categoria;
            const sexId = p?.sexoId || p?.sexo?.id || p?.sexo;
            return { catId, sexId };
        };

        const getEtapaOrden = (item) => {
            return item.etapa?.orden || item.etapaOrden || 1;
        };

        const getNumeroFase = (item) => {
            return item.numeroFase || 0;
        };

        const getISODateStr = (item) => fechaLocalDeItem(item) || new Date().toISOString().split('T')[0];

        const horaCorta = (valor, fallback) => {
            const match = String(valor || '').match(/(\d{1,2}):(\d{2})/);
            if (!match) return fallback;
            return `${String(match[1]).padStart(2, '0')}:${match[2]}`;
        };
        const horaInicioNormalizada = horaCorta(horaInicioEvento, "08:00");
        const horaFinNormalizada = horaCorta(horaFinEvento, "18:00");
        const horaInicioRecesoNormalizada = horaCorta(horaInicioReceso, "13:00");
        const horaFinRecesoNormalizada = horaCorta(horaFinReceso, "14:00");
        const parseMinutes = (horaStr) => {
            const [h, m] = horaStr.split(':').map(Number);
            return h * 60 + m;
        };
        const inicioEventoMin = parseMinutes(horaInicioNormalizada);
        const finEventoMin = parseMinutes(horaFinNormalizada);
        const inicioFinalesMin = parseMinutes(horaCorta(horaInicioFinales, "10:30"));

        const formatMinutes = (totalMinutes) => {
            const h = Math.floor(totalMinutes / 60);
            const m = totalMinutes % 60;
            return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        };

        const aplicarReceso = (minutos) => {
            if (sinReceso) return minutos;
            const horaStr = formatMinutes(minutos);
            if (horaStr >= horaInicioRecesoNormalizada && horaStr < horaFinRecesoNormalizada) {
                return parseMinutes(horaFinRecesoNormalizada);
            }
            return minutos;
        };

        // --- 1. AGRUPAR ITEMS POR PRUEBA/CATEGORÍA ---
        const itemsByPrueba = {};
        items.forEach(item => {
            const pId = getPruebaId(item);
            if (!itemsByPrueba[pId]) {
                itemsByPrueba[pId] = [];
            }
            itemsByPrueba[pId].push(item);
        });

        // --- 2. ORDENAR LOS ITEMS INTERNOS DE CADA CATEGORÍA ---
        // Series (etapaOrden 1) -> Semis (etapaOrden 2) -> Finales (etapaOrden 3)
        Object.keys(itemsByPrueba).forEach(pId => {
            itemsByPrueba[pId].sort((a, b) => {
                const orderA = getEtapaOrden(a);
                const orderB = getEtapaOrden(b);
                if (orderA !== orderB) return orderA - orderB;
                return getNumeroFase(a) - getNumeroFase(b);
            });
        });

        // --- 3. PARTIR EN BLOQUES DE ETAPAS POR CATEGORÍA ---
        const categoryBlocks = {};
        Object.keys(itemsByPrueba).forEach(pId => {
            const sortedItems = itemsByPrueba[pId];
            const blocks = [];
            let currentBlock = null;

            sortedItems.forEach(item => {
                const stage = getEtapaOrden(item);
                if (!currentBlock || currentBlock.etapaOrden !== stage) {
                    currentBlock = {
                        id: `${pId}-${stage}`,
                        pruebaId: pId,
                        etapaOrden: stage,
                        items: []
                    };
                    blocks.push(currentBlock);
                }
                currentBlock.items.push(item);
            });

            categoryBlocks[pId] = blocks;
        });

        // --- 4. DETERMINAR EL HORARIO DE INICIO ORIGINAL DE CADA CATEGORÍA ---
        const categoryStartTimes = {};
        const categoryStartMs = {};
        Object.keys(itemsByPrueba).forEach(pId => {
            const firstItem = itemsByPrueba[pId][0];
            categoryStartTimes[pId] = getMinutesOfDay(firstItem);
            categoryStartMs[pId] = getTimeMs(firstItem);
        });

        // Ordenar por fecha y hora completas. Ordenar solo por hora del día mezcla el día siguiente.
        const sortedPruebaIds = Object.keys(itemsByPrueba).sort((a, b) => {
            return categoryStartMs[a] - categoryStartMs[b];
        });
        const fechaBase = sortedPruebaIds.length > 0
            ? fechaLocalDeItem(itemsByPrueba[sortedPruebaIds[0]][0])
            : '';
        const fechaFinCalendario = fechaSolo(fechaFin);
        const maxDiaOffset = fechaFinCalendario && fechaBase
            ? Math.max(0, diasEntreFechas(fechaBase, fechaFinCalendario))
            : null;
        const puedePasarDeDia = () => maxDiaOffset == null || currentDiaOffset < maxDiaOffset;

        // --- 5. BUCLE DE PLANIFICACIÓN INTELIGENTE (GREEDY SCHEDULER) ---
        let cursorMinutos = sortedPruebaIds.length > 0 ? categoryStartTimes[sortedPruebaIds[0]] : inicioEventoMin;
        let currentDiaOffset = 0;
        const resultados = [];
        const lastStageFinishTime = {};
        const lastStageDiaOffset = {};
        const lastCatSexTime = {};
        const lastCatSexDia = {};
        const lastCatSexPruebaId = {};

        while (true) {
            // Obtener el bloque activo actual de cada categoría (el primero de la cola)
            const eligibleBlocks = [];
            sortedPruebaIds.forEach(pId => {
                const blocks = categoryBlocks[pId];
                if (blocks && blocks.length > 0) {
                    eligibleBlocks.push(blocks[0]);
                }
            });

            if (eligibleBlocks.length === 0) {
                break; // No quedan más bloques por programar
            }

            // Clasificar bloques elegibles en listos (ready) o en descanso/retención (not ready)
            const readyBlocks = [];
            const notReadyBlocks = [];

            eligibleBlocks.forEach(block => {
                // Check for category/gender safety gap conflict (descanso mín. entre pruebas distintas)
                const { catId, sexId } = getCatAndSex(block.items[0]);
                let hasCatSexConflict = false;
                if (catId && sexId) {
                    const lastFinish = lastCatSexTime[catId]?.[sexId];
                    const lastOffset = lastCatSexDia[catId]?.[sexId];
                    const lastPId = lastCatSexPruebaId[catId]?.[sexId];
                    if (lastFinish !== undefined && lastOffset === currentDiaOffset) {
                        if (lastPId !== block.pruebaId) {
                            const elapsed = cursorMinutos - lastFinish;
                            if (elapsed < gapRecuperacionMinutos) {
                                hasCatSexConflict = true;
                            }
                        }
                    }
                }

                if (hasCatSexConflict) {
                    notReadyBlocks.push(block);
                } else if (block.etapaOrden === 1) {
                    // Las Series de eliminación siempre están listas para arrancar según su turno original
                    readyBlocks.push(block);
                } else if (block.etapaOrden === 2) {
                    // Semifinales: Requieren un descanso mínimo respecto al bloque anterior
                    const lastFinish = lastStageFinishTime[block.pruebaId];
                    const lastOffset = lastStageDiaOffset[block.pruebaId];

                    if (lastFinish === undefined || lastOffset !== currentDiaOffset) {
                        readyBlocks.push(block);
                    } else {
                        const elapsed = cursorMinutos - lastFinish;
                        if (elapsed >= gapRecuperacionMinutos) {
                            readyBlocks.push(block);
                        } else {
                            notReadyBlocks.push(block);
                        }
                    }
                } else if (block.etapaOrden === 3) {
                    // Finales: Requieren haber superado la hora de inicio de finales (ej: 10:30) y descanso suficiente
                    if (cursorMinutos < inicioFinalesMin) {
                        notReadyBlocks.push(block);
                    } else {
                        const lastFinish = lastStageFinishTime[block.pruebaId];
                        const lastOffset = lastStageDiaOffset[block.pruebaId];

                        if (lastFinish === undefined || lastOffset !== currentDiaOffset) {
                            readyBlocks.push(block);
                        } else {
                            const elapsed = cursorMinutos - lastFinish;
                            if (elapsed >= gapRecuperacionMinutos) {
                                readyBlocks.push(block);
                            } else {
                                notReadyBlocks.push(block);
                            }
                        }
                    }
                }
            });

            let selectedBlock = null;

            if (readyBlocks.length > 0) {
                // PRIORIDAD A: Semifinales listas.
                // Queremos correrlas lo antes posible en los "huecos" de la mañana.
                const readySemis = readyBlocks.filter(b => b.etapaOrden === 2);

                if (readySemis.length > 0) {
                    readySemis.sort((a, b) => {
                        return sortedPruebaIds.indexOf(a.pruebaId) - sortedPruebaIds.indexOf(b.pruebaId);
                    });
                    selectedBlock = readySemis[0];
                } else {
                    // PRIORIDAD B: Si no hay semis listas, ver si hay Finales listas (si ya es horario de finales)
                    const readyFinals = readyBlocks.filter(b => b.etapaOrden === 3);
                    if (readyFinals.length > 0) {
                        readyFinals.sort((a, b) => {
                            return sortedPruebaIds.indexOf(a.pruebaId) - sortedPruebaIds.indexOf(b.pruebaId);
                        });
                        selectedBlock = readyFinals[0];
                    } else {
                        // PRIORIDAD C: Si no hay semis ni finales listas, corremos las Series del bloque de la mañana
                        readyBlocks.sort((a, b) => {
                            return sortedPruebaIds.indexOf(a.pruebaId) - sortedPruebaIds.indexOf(b.pruebaId);
                        });
                        selectedBlock = readyBlocks[0];
                    }
                }
            } else {
                // CASO LÍMITE: No hay ningún bloque listo (solo quedan semis/finales en retención o descanso).
                // Adelantamos el cursorMinutos al momento en que la primera de ellas esté lista.
                let earliestReadyTime = Infinity;
                let bestBlock = null;

                notReadyBlocks.forEach(block => {
                    // 1. Same-prueba recovery gap. Si la etapa anterior fue otro día, el descanso ya se cumplió.
                    const lastFinishPrueba = lastStageFinishTime[block.pruebaId];
                    const lastOffsetPrueba = lastStageDiaOffset[block.pruebaId];
                    let readyTimePrueba = cursorMinutos;
                    if (lastFinishPrueba !== undefined && lastOffsetPrueba === currentDiaOffset) {
                        readyTimePrueba = lastFinishPrueba + gapRecuperacionMinutos;
                    }

                    // 2. Category-sex recovery gap
                    const { catId, sexId } = getCatAndSex(block.items[0]);
                    let readyTimeCatSex = cursorMinutos;
                    if (catId && sexId) {
                        const lastFinishCS = lastCatSexTime[catId]?.[sexId];
                        const lastOffsetCS = lastCatSexDia[catId]?.[sexId];
                        const lastPIdCS = lastCatSexPruebaId[catId]?.[sexId];
                        if (lastFinishCS !== undefined && lastOffsetCS === currentDiaOffset && lastPIdCS !== block.pruebaId) {
                            readyTimeCatSex = lastFinishCS + gapRecuperacionMinutos;
                        }
                    }

                    let readyTime = Math.max(readyTimePrueba, readyTimeCatSex);

                    // Si es una final, también debe cumplir la hora de inicio de finales preferencial
                    if (block.etapaOrden === 3) {
                        readyTime = Math.max(readyTime, inicioFinalesMin);
                    }

                    if (readyTime < earliestReadyTime) {
                        earliestReadyTime = readyTime;
                        bestBlock = block;
                    }
                });

                if (bestBlock) {
                    cursorMinutos = Math.floor(earliestReadyTime);
                    selectedBlock = bestBlock;
                } else {
                    break; // Failsafe
                }
            }

            if (!selectedBlock) break;

            const fechaBloque = fechaLocalDeItem(selectedBlock.items[0]);
            const offsetBloque = diasEntreFechas(fechaBase, fechaBloque);
            // Reprogramar reacomoda desde el primer día con la hora de fin actual.
            // El armado previo sí conserva una fecha posterior ya publicada.
            if (conservarDiasActuales && offsetBloque > currentDiaOffset) {
                currentDiaOffset = offsetBloque;
                cursorMinutos = inicioEventoMin;
            }

            // --- 6. PROCESAR Y AGENDAR EL BLOQUE SELECCIONADO ---
            const pId = selectedBlock.pruebaId;
            categoryBlocks[pId].shift(); // Quitar de la cola

            let blockFinishTime = cursorMinutos;

            for (let j = 0; j < selectedBlock.items.length; j++) {
                const item = selectedBlock.items[j];

                // Corte diario de fin de jornada. El último día del evento no abre una fecha posterior.
                if (cursorMinutos >= finEventoMin && puedePasarDeDia()) {
                    currentDiaOffset++;
                    cursorMinutos = inicioEventoMin;
                }

                cursorMinutos = aplicarReceso(cursorMinutos);

                const displayTime = formatMinutes(cursorMinutos);

                // El offset ya cuenta desde el primer día. Sumarlo otra vez a la fecha
                // de la prueba corre el segundo día y el filtro queda vacío.
                const baseDateStr = fechaBase || getISODateStr(item);
                const finalDateStr = sumarDiasLocal(baseDateStr, currentDiaOffset);
                const timeCalculatedStr = `${finalDateStr}T${displayTime}:00`;

                resultados.push({
                    ...item,
                    nuevaHora: displayTime,
                    timeCalculated: timeCalculatedStr,
                    diaOffset: currentDiaOffset
                });

                const gapItem = usarGapVariable ? (item.gapSugerido || 0) : 0;
                const gapAplicar = gapItem > 0 ? gapItem : (gapBaseMs / 60000);

                blockFinishTime = cursorMinutos; // El inicio de esta regata
                cursorMinutos = cursorMinutos + gapAplicar; // Avanzar cursor para la siguiente
            }

            // Registrar cuándo finalizó esta etapa de la categoría
            lastStageFinishTime[pId] = blockFinishTime;
            lastStageDiaOffset[pId] = currentDiaOffset;

            // Registrar cuándo finalizó esta categoría y sexo (para evitar que otras pruebas se programen demasiado cerca)
            const firstItem = selectedBlock.items[0];
            const { catId, sexId } = getCatAndSex(firstItem);
            if (catId && sexId) {
                if (!lastCatSexTime[catId]) {
                    lastCatSexTime[catId] = {};
                    lastCatSexDia[catId] = {};
                    lastCatSexPruebaId[catId] = {};
                }
                lastCatSexTime[catId][sexId] = blockFinishTime;
                lastCatSexDia[catId][sexId] = currentDiaOffset;
                lastCatSexPruebaId[catId][sexId] = pId;
            }
        }

        return resultados;
    }
};

export default SchedulerService;
export { isHorarioManualLibre as isCronogramaManualLibre };

