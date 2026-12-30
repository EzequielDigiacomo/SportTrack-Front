import { pick } from './apiHelpers';
import {
    BOTE_NAMES,
    CATEGORIA_NAMES,
    DISTANCIA_NAMES,
    SEXO_NAMES,
    getDistanciaMetros,
    isDistanciaVelocidadEligible,
    resolveIsMaratonEvent,
} from './pruebaLabelUtils';

export const CATEGORIA_TODAS_ID = 11;
export const FIN_JORNADA = '18:00';

const SEXOS_PISTA = [1, 2];

const parseIds = (value) => String(value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const horaCorta = (value, fallback) => {
    const match = String(value ?? '').match(/(\d{1,2}):(\d{2})/);
    if (!match) return fallback;
    return `${String(match[1]).padStart(2, '0')}:${match[2]}`;
};

export const minutosDeHora = (hora) => {
    const [h, m] = horaCorta(hora, '00:00').split(':').map(Number);
    return h * 60 + m;
};

export const horaDeMinutos = (total) => {
    const safe = Math.max(0, total);
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

export const fechaLocalDeIso = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).substring(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Día calendario del evento, igual que el formulario: no corre el día por zona horaria. */
export const fechaCalendarioDeEvento = (iso) => {
    if (!iso) return '';
    const match = String(iso).match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : fechaLocalDeIso(iso);
};

export const horaLocalDeIso = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export const sumarDias = (fecha, dias) => {
    const d = new Date(`${fecha}T12:00:00`);
    d.setDate(d.getDate() + dias);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const instanteLocal = (fecha, hora) => new Date(`${fecha}T${horaCorta(hora, '00:00')}:00`).getTime();

export const fechaHoraIso = (fecha, hora) => new Date(`${fecha}T${horaCorta(hora, '00:00')}:00`).toISOString();

export const clavePrueba = (p) => `${p.categoriaId}-${p.boteId}-${p.distanciaId}-${p.sexoId}`;

export const claveSerie = (p) => `${clavePrueba(p)}-s${Number(p.serie) || 1}`;

export const carrilesDelEvento = (evento) => Number(evento?.carrilesDisponibles ?? evento?.CarrilesDisponibles ?? 9) || 9;

/** Sin inscriptos, o hasta completar los carriles, la prueba arranca con una sola serie. */
export const seriesNecesarias = (inscritos, carriles = 9) => {
    const cupo = Number(carriles) || 9;
    const n = Number(inscritos) || 0;
    if (n <= cupo) return 1;
    return Math.ceil(n / cupo);
};

export const nombreCategoria = (id, catalogo = []) => {
    if (Number(id) === CATEGORIA_TODAS_ID) return 'Todas las categorías';
    const item = catalogo.find((c) => Number(pick(c, 'id', 'Id')) === Number(id));
    return pick(item, 'nombre', 'Nombre') || CATEGORIA_NAMES[id] || `Categoría ${id}`;
};

export const nombreBote = (id, catalogo = []) => {
    const item = catalogo.find((c) => Number(pick(c, 'id', 'Id')) === Number(id));
    return pick(item, 'tipo', 'Tipo', 'nombre', 'Nombre') || BOTE_NAMES[id] || `Bote ${id}`;
};

export const nombreDistancia = (id, catalogo = []) => {
    const item = catalogo.find((c) => Number(pick(c, 'id', 'Id')) === Number(id));
    const metros = getDistanciaMetros(id);
    return DISTANCIA_NAMES[id] || (metros ? `${metros}m` : (pick(item, 'descripcion', 'Descripcion') || `Distancia ${id}`));
};

export const etiquetaPrueba = (p, catalogos = {}) => [
    nombreCategoria(p.categoriaId, catalogos.categorias),
    nombreBote(p.boteId, catalogos.botes),
    nombreDistancia(p.distanciaId, catalogos.distancias),
    SEXO_NAMES[p.sexoId] || '',
    p.serie ? `Serie ${p.serie}` : '',
].filter(Boolean).join(' · ');

export const configDesdeEvento = (evento) => ({
    fechaInicio: fechaCalendarioDeEvento(evento?.fecha ?? evento?.Fecha),
    fechaFin: fechaCalendarioDeEvento(evento?.fechaFin ?? evento?.FechaFin) || fechaCalendarioDeEvento(evento?.fecha ?? evento?.Fecha),
    horaInicio: horaCorta(evento?.horaInicioEvento ?? evento?.HoraInicioEvento, '08:00'),
    horaFin: horaCorta(evento?.horaFinEvento ?? evento?.HoraFinEvento, FIN_JORNADA),
    sinReceso: Boolean(evento?.sinReceso ?? evento?.SinReceso),
    horaInicioReceso: horaCorta(evento?.horaInicioReceso ?? evento?.HoraInicioReceso, '13:00'),
    horaFinReceso: horaCorta(evento?.horaFinReceso ?? evento?.HoraFinReceso, '14:00'),
    gapEntrePruebas: Number(evento?.gapEntrePruebas ?? evento?.GapEntrePruebas ?? 10) || 10,
    gapRecuperacionMinutos: Number(evento?.gapRecuperacionMinutos ?? evento?.GapRecuperacionMinutos ?? 40) || 40,
    carriles: carrilesDelEvento(evento),
    usarGapVariable: Boolean(evento?.usarGapVariable ?? evento?.UsarGapVariable),
    perfilTiempo: evento?.perfilTiempo ?? evento?.PerfilTiempo ?? 'Estandar',
    esMaraton: resolveIsMaratonEvent(evento),
});

const filtrarHabilitados = (items, csv, idKeys = ['id', 'Id']) => {
    const enabled = parseIds(csv);
    if (!enabled.length) return items;
    return items.filter((item) => enabled.includes(String(pick(item, ...idKeys))));
};

export const distanciasDelEvento = (evento, catalogos) => filtrarHabilitados(
    catalogos?.distancias || [],
    evento?.distanciasHabilitadas ?? evento?.DistanciasHabilitadas
)
    .filter((d) => isDistanciaVelocidadEligible(pick(d, 'id', 'Id')))
    .sort((a, b) => getDistanciaMetros(pick(a, 'id', 'Id')) - getDistanciaMetros(pick(b, 'id', 'Id')));

export const ordenDistanciasPorDefecto = (evento, catalogos) => distanciasDelEvento(evento, catalogos)
    .map((d) => Number(pick(d, 'id', 'Id')));

export const normalizarOrdenDistancias = (orden, evento, catalogos) => {
    const disponibles = ordenDistanciasPorDefecto(evento, catalogos);
    const vistos = new Set();
    const elegidos = [];
    (orden || []).forEach((id) => {
        const numero = Number(id);
        if (!disponibles.includes(numero) || vistos.has(numero)) return;
        vistos.add(numero);
        elegidos.push(numero);
    });
    disponibles.forEach((id) => {
        if (!vistos.has(id)) elegidos.push(id);
    });
    return elegidos;
};

/** Arma la secuencia dejando la distancia elegida al inicio y la otra al final. */
export const ordenDesdeExtremos = (ordenActual, primeraId, ultimaId, evento, catalogos) => {
    const actual = normalizarOrdenDistancias(ordenActual, evento, catalogos);
    if (actual.length < 2) return actual;

    let primera = Number(primeraId);
    let ultima = Number(ultimaId);
    if (!actual.includes(primera)) primera = actual[0];
    if (!actual.includes(ultima)) ultima = actual[actual.length - 1];
    if (primera === ultima) {
        ultima = actual.find((id) => id !== primera) ?? ultima;
    }

    const medio = actual.filter((id) => id !== primera && id !== ultima);
    return [primera, ...medio, ultima];
};

export const moverDistanciaEnOrden = (ordenActual, distanciaId, direccion, evento, catalogos) => {
    const actual = normalizarOrdenDistancias(ordenActual, evento, catalogos);
    const indice = actual.indexOf(Number(distanciaId));
    const destino = indice + direccion;
    if (indice < 0 || destino < 0 || destino >= actual.length) return actual;
    const siguiente = [...actual];
    [siguiente[indice], siguiente[destino]] = [siguiente[destino], siguiente[indice]];
    return siguiente;
};

const indiceDistancia = (distanciaId, ordenDistancias) => {
    const indice = (ordenDistancias || []).indexOf(Number(distanciaId));
    return indice === -1 ? Number.MAX_SAFE_INTEGER : indice;
};

export const combinacionesDelEvento = (evento, catalogos, ordenDistancias) => {
    const categorias = filtrarHabilitados(catalogos.categorias || [], evento?.categoriasHabilitadas ?? evento?.CategoriasHabilitadas)
        .filter((c) => Number(pick(c, 'id', 'Id')) !== CATEGORIA_TODAS_ID)
        .sort((a, b) => (pick(a, 'edadMin', 'EdadMin') ?? pick(a, 'id', 'Id')) - (pick(b, 'edadMin', 'EdadMin') ?? pick(b, 'id', 'Id')));

    const botes = filtrarHabilitados(catalogos.botes || [], evento?.botesHabilitados ?? evento?.BotesHabilitados)
        .sort((a, b) => Number(pick(a, 'id', 'Id')) - Number(pick(b, 'id', 'Id')));

    const orden = normalizarOrdenDistancias(ordenDistancias, evento, catalogos);
    const distancias = distanciasDelEvento(evento, catalogos)
        .sort((a, b) => indiceDistancia(pick(a, 'id', 'Id'), orden) - indiceDistancia(pick(b, 'id', 'Id'), orden));

    const grupos = [];
    categorias.forEach((cat) => {
        SEXOS_PISTA.forEach((sexoId) => {
            grupos.push({
                categoriaId: Number(pick(cat, 'id', 'Id')),
                sexoId,
                pruebas: [],
            });
        });
    });

    if (evento?.permitirMezclarCategorias ?? evento?.PermitirMezclarCategorias) {
        SEXOS_PISTA.forEach((sexoId) => {
            grupos.push({ categoriaId: CATEGORIA_TODAS_ID, sexoId, pruebas: [] });
        });
    }

    grupos.forEach((grupo) => {
        distancias.forEach((dist) => {
            botes.forEach((bote) => {
                const distanciaId = Number(pick(dist, 'id', 'Id'));
                grupo.pruebas.push({
                    categoriaId: grupo.categoriaId,
                    sexoId: grupo.sexoId,
                    boteId: Number(pick(bote, 'id', 'Id')),
                    distanciaId,
                    gapSugerido: Number(pick(dist, 'gapSugerido', 'GapSugerido') ?? 0) || 0,
                });
            });
        });
    });

    return grupos.filter((g) => g.pruebas.length > 0);
};

const aplicarReceso = (minutos, config) => {
    if (config.sinReceso) return minutos;
    const hora = horaDeMinutos(minutos);
    if (hora >= config.horaInicioReceso && hora < config.horaFinReceso) {
        return minutosDeHora(config.horaFinReceso);
    }
    return minutos;
};

const gapDeSalida = (prueba, config) => {
    if (config.usarGapVariable && prueba.gapSugerido > 0) return prueba.gapSugerido;
    return config.gapEntrePruebas;
};

const ordenarBases = (evento, catalogos, ordenDistancias, clavesPermitidas = null) => {
    const config = configDesdeEvento(evento);
    const grupos = combinacionesDelEvento(evento, catalogos, ordenDistancias).map((g) => ({
        ...g,
        pruebas: g.pruebas.filter((prueba) => !clavesPermitidas || clavesPermitidas.has(clavePrueba(prueba))),
    })).filter((g) => g.pruebas.length > 0);
    const orden = [];
    const ultimaPorGrupo = {};
    let diaOffset = 0;
    let cursor = minutosDeHora(config.horaInicio);
    const ordenDists = normalizarOrdenDistancias(ordenDistancias, evento, catalogos);

    const programarListas = (listas) => {
        while (listas.some((g) => g.pruebas.length > 0)) {
            let elegido = null;
            let mejorEspera = Infinity;
            listas.forEach((grupo) => {
                if (!grupo.pruebas.length) return;
                const ultima = ultimaPorGrupo[grupo.key];
                let listoEn = cursor;
                if (ultima && ultima.diaOffset === diaOffset) {
                    listoEn = Math.max(cursor, ultima.minuto + config.gapRecuperacionMinutos);
                }
                if (listoEn < mejorEspera) {
                    mejorEspera = listoEn;
                    elegido = grupo;
                }
            });
            if (!elegido) break;
            cursor = Math.max(cursor, mejorEspera);
            cursor = aplicarReceso(cursor, config);
            if (cursor >= minutosDeHora(config.horaFin)) {
                diaOffset += 1;
                cursor = minutosDeHora(config.horaInicio);
                cursor = aplicarReceso(cursor, config);
            }
            const prueba = elegido.pruebas.shift();
            orden.push(prueba);
            ultimaPorGrupo[elegido.key] = { diaOffset, minuto: cursor };
            cursor += gapDeSalida(prueba, config);
        }
    };

    ordenDists.forEach((distanciaId) => {
        programarListas(grupos.map((g) => ({
            key: `${g.categoriaId}-${g.sexoId}`,
            pruebas: g.pruebas.filter((prueba) => Number(prueba.distanciaId) === Number(distanciaId)),
        })));
    });

    const programadas = new Set(orden.map((prueba) => clavePrueba(prueba)));
    programarListas(grupos.map((g) => ({
        key: `${g.categoriaId}-${g.sexoId}`,
        pruebas: g.pruebas.filter((prueba) => !programadas.has(clavePrueba(prueba))),
    })));

    return orden;
};

export const normalizarSalida = (salida) => {
    const serie = Number(salida.serie) || 1;
    return {
        ...salida,
        serie,
        key: claveSerie({ ...salida, serie }),
        cantidadInscritos: Number(salida.cantidadInscritos) || 0,
    };
};

export const expandirSeries = (bases, carriles, inscritosPorClave = {}) => {
    const salidas = [];
    bases.forEach((base) => {
        const clave = clavePrueba(base);
        const inscritos = Number(inscritosPorClave[clave] ?? base.cantidadInscritos) || 0;
        const total = seriesNecesarias(inscritos, carriles);
        for (let serie = 1; serie <= total; serie += 1) {
            salidas.push(normalizarSalida({
                ...base,
                serie,
                cantidadInscritos: inscritos,
            }));
        }
    });
    return salidas;
};

export const reprogramarSalidas = (salidas, evento) => {
    const config = configDesdeEvento(evento);
    const tienenHorario = salidas.every((salida) => salida.fecha && salida.hora);
    const ordenadas = tienenHorario
        ? [...salidas].sort((a, b) => {
            const diff = instanteLocal(a.fecha, a.hora) - instanteLocal(b.fecha, b.hora);
            if (diff !== 0) return diff;
            return (Number(a.serie) || 1) - (Number(b.serie) || 1);
        })
        : [...salidas];

    let diaOffset = 0;
    let cursor = minutosDeHora(config.horaInicio);
    const ultimaPorGrupo = {};
    const ultimaPorPrueba = {};

    return ordenadas.map((salida) => {
        const grupo = `${salida.categoriaId}-${salida.sexoId}`;
        const base = clavePrueba(salida);
        const ultimaGrupo = ultimaPorGrupo[grupo];
        const ultimaPrueba = ultimaPorPrueba[base];
        let listoEn = cursor;

        if (ultimaPrueba && ultimaPrueba.diaOffset === diaOffset) {
            listoEn = Math.max(listoEn, ultimaPrueba.minuto + gapDeSalida(salida, config));
        } else if (ultimaGrupo && ultimaGrupo.diaOffset === diaOffset && ultimaGrupo.base !== base) {
            listoEn = Math.max(listoEn, ultimaGrupo.minuto + config.gapRecuperacionMinutos);
        }

        cursor = Math.max(cursor, listoEn);
        cursor = aplicarReceso(cursor, config);
        if (cursor >= minutosDeHora(config.horaFin)) {
            diaOffset += 1;
            cursor = minutosDeHora(config.horaInicio);
            cursor = aplicarReceso(cursor, config);
        }

        const programada = normalizarSalida({
            ...salida,
            fecha: sumarDias(config.fechaInicio, diaOffset),
            hora: horaDeMinutos(cursor),
            diaOffset,
        });
        ultimaPorGrupo[grupo] = { diaOffset, minuto: cursor, base };
        ultimaPorPrueba[base] = { diaOffset, minuto: cursor };
        cursor += gapDeSalida(salida, config);
        return programada;
    });
};

const basesConInscriptos = (bases, oficiales = []) => {
    const inscritosPorClave = {};
    (oficiales || []).forEach((oficial) => {
        inscritosPorClave[clavePrueba(oficial)] = Number(oficial.cantidadInscritos) || 0;
    });
    return {
        inscritosPorClave,
        bases: bases.map((prueba) => ({
            ...prueba,
            eventoPruebaId: prueba.eventoPruebaId ?? null,
            cantidadInscritos: inscritosPorClave[clavePrueba(prueba)] || 0,
        })),
    };
};

export const generarCronograma = (evento, catalogos, oficiales = [], ordenDistancias) => {
    const { inscritosPorClave, bases } = basesConInscriptos(
        ordenarBases(evento, catalogos, ordenDistancias),
        oficiales
    );
    return reprogramarSalidas(expandirSeries(bases, carrilesDelEvento(evento), inscritosPorClave), evento);
};

/** Reordena las pruebas que siguen en el borrador y recalcula los horarios. Las quitadas no vuelven. */
export const reordenarCronograma = (pruebas, evento, catalogos, oficiales = [], ordenDistancias) => {
    const basesActuales = [];
    const vistas = new Set();
    [...(pruebas || [])]
        .sort((a, b) => `${a.fecha}T${a.hora}`.localeCompare(`${b.fecha}T${b.hora}`) || (Number(a.serie) || 1) - (Number(b.serie) || 1))
        .forEach((salida) => {
            const clave = clavePrueba(salida);
            if (vistas.has(clave)) return;
            vistas.add(clave);
            basesActuales.push({ ...salida, serie: 1 });
        });

    const permitidas = new Set(basesActuales.map((salida) => clavePrueba(salida)));
    const ordenadas = ordenarBases(evento, catalogos, ordenDistancias, permitidas);
    const ordenadasClaves = new Set(ordenadas.map((salida) => clavePrueba(salida)));
    const sobrantes = basesActuales.filter((salida) => !ordenadasClaves.has(clavePrueba(salida)));
    const { inscritosPorClave, bases } = basesConInscriptos([...ordenadas, ...sobrantes], oficiales);
    return reprogramarSalidas(expandirSeries(bases, carrilesDelEvento(evento), inscritosPorClave), evento);
};

export const ajustarSeriesPorInscriptos = (salidas, evento, oficiales = []) => {
    const carriles = carrilesDelEvento(evento);
    const inscritosPorClave = {};
    (oficiales || []).forEach((oficial) => {
        inscritosPorClave[clavePrueba(oficial)] = Number(oficial.cantidadInscritos) || 0;
    });

    const porBase = new Map();
    (salidas || []).map(normalizarSalida).forEach((salida) => {
        const clave = clavePrueba(salida);
        if (!porBase.has(clave)) porBase.set(clave, []);
        porBase.get(clave).push(salida);
    });

    let cambio = false;
    const siguientes = [];
    porBase.forEach((grupo, clave) => {
        const ordenadas = [...grupo].sort((a, b) => a.serie - b.serie);
        const inscritos = inscritosPorClave[clave] ?? ordenadas[0]?.cantidadInscritos ?? 0;
        const necesarias = seriesNecesarias(inscritos, carriles);
        ordenadas.forEach((salida) => siguientes.push({ ...salida, cantidadInscritos: inscritos }));
        if (ordenadas.length < necesarias) {
            cambio = true;
            const base = ordenadas[0];
            for (let serie = ordenadas.length + 1; serie <= necesarias; serie += 1) {
                siguientes.push(normalizarSalida({
                    ...base,
                    serie,
                    cantidadInscritos: inscritos,
                    fecha: base.fecha,
                    hora: base.hora,
                }));
            }
        }
    });

    return {
        cambio,
        salidas: cambio ? reprogramarSalidas(siguientes, evento) : siguientes.map(normalizarSalida),
    };
};

const ordenar = (pruebas) => [...pruebas].sort((a, b) => instanteLocal(a.fecha, a.hora) - instanteLocal(b.fecha, b.hora));

export const validarCronograma = (pruebas, evento, catalogos = {}) => {
    const config = configDesdeEvento(evento);
    const avisos = {};
    const add = (key, texto) => {
        if (!avisos[key]) avisos[key] = [];
        if (!avisos[key].includes(texto)) avisos[key].push(texto);
    };

    const lista = ordenar(pruebas.filter((p) => p.fecha && p.hora));

    lista.forEach((prueba) => {
        const hora = horaCorta(prueba.hora, '');
        if (!hora) {
            add(prueba.key, 'Falta la hora de la prueba.');
            return;
        }
        if (config.fechaInicio && prueba.fecha < config.fechaInicio) {
            add(prueba.key, `La fecha es anterior al inicio del evento (${config.fechaInicio}).`);
        }
        if (config.fechaFin && prueba.fecha > config.fechaFin) {
            add(prueba.key, `La fecha es posterior al último día del evento (${config.fechaFin}).`);
        }
        if (hora < config.horaInicio) {
            add(prueba.key, `Empieza antes de la hora de inicio del evento (${config.horaInicio}).`);
        }
        if (hora >= config.horaFin) {
            add(prueba.key, `Queda después del cierre de la jornada (${config.horaFin}).`);
        }
        if (!config.sinReceso && hora >= config.horaInicioReceso && hora < config.horaFinReceso) {
            add(prueba.key, `Cae dentro del receso (${config.horaInicioReceso} a ${config.horaFinReceso}).`);
        }
    });

    for (let i = 0; i < lista.length; i += 1) {
        const actual = lista[i];
        const tActual = instanteLocal(actual.fecha, actual.hora);

        for (let j = i + 1; j < lista.length; j += 1) {
            const otra = lista[j];
            const tOtra = instanteLocal(otra.fecha, otra.hora);
            const diffMin = Math.round((tOtra - tActual) / 60000);

            if (diffMin === 0) {
                const motivo = `Coincide con ${etiquetaPrueba(otra, catalogos)} a las ${otra.hora}.`;
                add(actual.key, motivo);
                add(otra.key, `Coincide con ${etiquetaPrueba(actual, catalogos)} a las ${actual.hora}.`);
                continue;
            }

            if (actual.fecha === otra.fecha) {
                const gapNecesario = gapDeSalida(actual, config);
                if (diffMin > 0 && diffMin < gapNecesario) {
                    add(otra.key, `Queda a ${diffMin} min de ${etiquetaPrueba(actual, catalogos)}. El gap mínimo entre largadas es ${gapNecesario} min.`);
                }
            }

            const mismaPrueba = clavePrueba(actual) === clavePrueba(otra);
            if (!mismaPrueba && Number(actual.categoriaId) === Number(otra.categoriaId) && Number(actual.sexoId) === Number(otra.sexoId)) {
                const descanso = Math.abs(diffMin);
                if (descanso < config.gapRecuperacionMinutos) {
                    const texto = `El descanso con ${etiquetaPrueba(otra, catalogos)} es de ${descanso} min. El mínimo para la misma categoría y sexo es ${config.gapRecuperacionMinutos} min.`;
                    const textoOtra = `El descanso con ${etiquetaPrueba(actual, catalogos)} es de ${descanso} min. El mínimo para la misma categoría y sexo es ${config.gapRecuperacionMinutos} min.`;
                    add(actual.key, texto);
                    add(otra.key, textoOtra);
                }
            }
        }
    }

    return avisos;
};

export const pruebasDesdeEvento = (eventoPruebas, catalogos) => (eventoPruebas || []).map((ep) => {
    const prueba = ep.prueba || ep.Prueba || {};
    const categoriaId = Number(pick(prueba, 'categoriaId', 'CategoriaId') || pick(prueba.categoria, 'id', 'Id'));
    const boteId = Number(pick(prueba, 'boteId', 'BoteId') || pick(prueba.bote, 'id', 'Id'));
    const distanciaId = Number(pick(prueba, 'distanciaId', 'DistanciaId') || pick(prueba.distancia, 'id', 'Id'));
    const sexoId = Number(pick(prueba, 'sexoId', 'SexoId') || pick(prueba.sexo, 'id', 'Id') || 1);
    const dist = (catalogos.distancias || []).find((d) => Number(pick(d, 'id', 'Id')) === distanciaId);
    return normalizarSalida({
        categoriaId,
        boteId,
        distanciaId,
        sexoId,
        serie: 1,
        gapSugerido: Number(pick(dist, 'gapSugerido', 'GapSugerido') ?? pick(prueba.distancia, 'gapSugerido', 'GapSugerido') ?? 0) || 0,
        fecha: fechaLocalDeIso(ep.fechaHora || ep.FechaHora),
        hora: horaLocalDeIso(ep.fechaHora || ep.FechaHora),
        eventoPruebaId: ep.id ?? ep.Id,
        cantidadInscritos: ep.cantidadInscritos ?? ep.CantidadInscritos ?? 0,
    });
});
