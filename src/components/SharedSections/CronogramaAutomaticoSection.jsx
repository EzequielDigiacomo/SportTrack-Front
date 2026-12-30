import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { CategoriaService, BoteService, DistanciaService, PruebaService } from '../../services/ConfigService';
import EventoService from '../../services/EventoService';
import { getUserFacingError } from '../../utils/userFacingError';
import {
    ajustarSeriesPorInscriptos,
    clavePrueba,
    configDesdeEvento,
    distanciasDelEvento,
    etiquetaPrueba,
    fechaHoraIso,
    generarCronograma,
    moverDistanciaEnOrden,
    nombreDistancia,
    normalizarOrdenDistancias,
    normalizarSalida,
    ordenDesdeExtremos,
    ordenDistanciasPorDefecto,
    pruebasDesdeEvento,
    reordenarCronograma,
    reprogramarSalidas,
    validarCronograma,
} from '../../utils/cronogramaAutomaticoUtils';
import './CronogramaAutomatico.css';

const storageKey = (eventoId) => `sporttrack-cronograma-auto-${eventoId}`;

const leerBorrador = (eventoId) => {
    try {
        const raw = localStorage.getItem(storageKey(eventoId));
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

const guardarBorrador = (eventoId, pruebas, ordenDistancias) => {
    localStorage.setItem(storageKey(eventoId), JSON.stringify({
        pruebas,
        ordenDistancias,
        guardadoEn: Date.now(),
    }));
};

const CronogramaAutomaticoSection = ({ evento, onRefresh }) => {
    const [catalogos, setCatalogos] = useState({ categorias: [], botes: [], distancias: [] });
    const [pruebas, setPruebas] = useState([]);
    const [oficiales, setOficiales] = useState([]);
    const [ordenDistancias, setOrdenDistancias] = useState([]);
    const [filtroDistancia, setFiltroDistancia] = useState('todas');
    const [origen, setOrigen] = useState('vacio');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [mensaje, setMensaje] = useState('');
    const [error, setError] = useState('');
    const [seleccionadas, setSeleccionadas] = useState([]);
    const [horaInicioAjuste, setHoraInicioAjuste] = useState(configDesdeEvento(evento).horaInicio);
    const [gapAjuste, setGapAjuste] = useState(String(configDesdeEvento(evento).gapEntrePruebas));
    const [horaAplicada, setHoraAplicada] = useState(configDesdeEvento(evento).horaInicio);
    const [gapAplicado, setGapAplicado] = useState(configDesdeEvento(evento).gapEntrePruebas);

    const eventoAjustado = useMemo(() => ({
        ...evento,
        horaInicioEvento: horaAplicada,
        HoraInicioEvento: horaAplicada,
        gapEntrePruebas: gapAplicado,
        GapEntrePruebas: gapAplicado,
    }), [evento, horaAplicada, gapAplicado]);
    const ajustePendiente = horaInicioAjuste !== horaAplicada || Number(gapAjuste) !== Number(gapAplicado);
    const config = useMemo(() => configDesdeEvento(eventoAjustado), [eventoAjustado]);
    const usaCatalogoCompleto = !String(evento?.categoriasHabilitadas || evento?.CategoriasHabilitadas || '').trim()
        || !String(evento?.botesHabilitados || evento?.BotesHabilitados || '').trim()
        || !String(evento?.distanciasHabilitadas || evento?.DistanciasHabilitadas || '').trim();

    const avisos = useMemo(
        () => validarCronograma(pruebas, eventoAjustado, catalogos),
        [pruebas, eventoAjustado, catalogos]
    );

    const ultimaSalida = useMemo(() => {
        if (!pruebas.length) return null;
        return [...pruebas].sort((a, b) => `${a.fecha}T${a.hora}`.localeCompare(`${b.fecha}T${b.hora}`)).at(-1);
    }, [pruebas]);

    const cantidadAvisos = Object.values(avisos).reduce((n, lista) => n + lista.length, 0);
    const cantidadPruebas = useMemo(() => new Set(pruebas.map((p) => clavePrueba(p))).size, [pruebas]);

    const inscritosDe = (salida) => {
        const oficial = oficiales.find((p) => clavePrueba(p) === clavePrueba(salida));
        return Number(oficial?.cantidadInscritos ?? salida.cantidadInscritos) || 0;
    };

    const etiquetaInscriptos = (cantidad) => {
        if (cantidad <= 0) return 'Sin inscriptos';
        return `${cantidad} inscripto${cantidad === 1 ? '' : 's'}`;
    };

    const cargar = async () => {
        setLoading(true);
        setError('');
        try {
            const [categorias, botes, distancias, actuales] = await Promise.all([
                CategoriaService.getAll(),
                BoteService.getAll(),
                DistanciaService.getAll(),
                PruebaService.getByEvento(evento.id),
            ]);
            const cats = { categorias: categorias || [], botes: botes || [], distancias: distancias || [] };
            setCatalogos(cats);
            const oficialesActuales = pruebasDesdeEvento(actuales || [], cats);
            setOficiales(oficialesActuales);

            const borrador = leerBorrador(evento.id);
            const ordenGuardado = normalizarOrdenDistancias(
                borrador?.ordenDistancias?.length ? borrador.ordenDistancias : ordenDistanciasPorDefecto(evento, cats),
                evento,
                cats
            );
            setOrdenDistancias(ordenGuardado);
            const base = borrador?.pruebas?.length
                ? borrador.pruebas.map(normalizarSalida)
                : oficialesActuales;
            const ajustado = ajustarSeriesPorInscriptos(base, evento, oficialesActuales);

            if (ajustado.salidas.length > 0) {
                setPruebas(ajustado.salidas);
                if (borrador?.pruebas?.length || ajustado.cambio) {
                    setOrigen('borrador');
                    if (ajustado.cambio) guardarBorrador(evento.id, ajustado.salidas, ordenGuardado);
                } else {
                    setOrigen(oficialesActuales.length > 0 ? 'publicado' : 'borrador');
                }
                if (ajustado.cambio) {
                    setMensaje('Se abrió otra serie porque una prueba superó los carriles. Revisá los horarios antes de guardar.');
                }
            } else {
                setPruebas([]);
                setOrigen('vacio');
            }
        } catch (err) {
            setError(getUserFacingError(err, 'No se pudo cargar el cronograma.'));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (evento?.id) cargar();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [evento?.id]);

    useEffect(() => {
        const siguiente = configDesdeEvento(evento);
        setHoraInicioAjuste(siguiente.horaInicio);
        setGapAjuste(String(siguiente.gapEntrePruebas));
        setHoraAplicada(siguiente.horaInicio);
        setGapAplicado(siguiente.gapEntrePruebas);
    }, [evento?.id, evento?.horaInicioEvento, evento?.HoraInicioEvento, evento?.gapEntrePruebas, evento?.GapEntrePruebas]);

    const actualizarPruebas = (siguientes, siguienteOrigen = origen === 'publicado' ? 'publicado' : 'borrador', orden = ordenDistancias) => {
        setPruebas(siguientes);
        setOrigen(siguienteOrigen);
        if (siguienteOrigen !== 'publicado') guardarBorrador(evento.id, siguientes, orden);
    };

    const aplicarOrdenEnVista = (siguienteOrden) => {
        setError('');
        setOrdenDistancias(siguienteOrden);
        if (!pruebas.length) {
            guardarBorrador(evento.id, [], siguienteOrden);
            setMensaje('Orden de distancias guardado. Generá el cronograma para verlo.');
            return;
        }
        const siguientes = reordenarCronograma(pruebas, eventoAjustado, catalogos, oficiales, siguienteOrden);
        actualizarPruebas(siguientes, 'borrador', siguienteOrden);
        setMensaje(origen === 'publicado'
            ? 'Orden aplicado en el borrador. Publicá el cronograma para verlo en Armar Schedule.'
            : 'Cronograma reordenado según el orden de distancias.');
    };

    const aplicarAjustesDeJornada = async () => {
        const horaMatch = String(horaInicioAjuste || '').match(/^(\d{1,2}):(\d{2})/);
        const hora = horaMatch
            ? `${String(horaMatch[1]).padStart(2, '0')}:${horaMatch[2]}`
            : '';
        const gap = Number(gapAjuste);
        if (!hora) {
            setError('Indicá una hora de inicio válida.');
            return;
        }
        if (!Number.isFinite(gap) || gap < 1 || gap > 120) {
            setError('El gap tiene que estar entre 1 y 120 minutos.');
            return;
        }

        setHoraInicioAjuste(hora);
        setGapAjuste(String(gap));
        setHoraAplicada(hora);
        setGapAplicado(gap);
        setError('');
        setMensaje('');

        const eventoSiguiente = {
            ...evento,
            horaInicioEvento: hora,
            HoraInicioEvento: hora,
            gapEntrePruebas: gap,
            GapEntrePruebas: gap,
        };

        if (pruebas.length) {
            actualizarPruebas(reprogramarSalidas(pruebas, eventoSiguiente), 'borrador', ordenDistancias);
            setMensaje('Horarios recalculados. Se mantuvo el orden de las pruebas ya generadas. Publicá o guardá los cambios para que Armar Schedule tome las horas nuevas.');
        } else {
            setMensaje('Hora de inicio y gap guardados. Generá el cronograma para ver los horarios.');
        }

        try {
            await EventoService.update(evento.id, {
                horaInicioEvento: hora,
                gapEntrePruebas: gap,
            });
            await onRefresh?.();
        } catch (err) {
            setError(getUserFacingError(err, 'Los horarios se recalcularon, pero no se pudo guardar la hora de inicio o el gap en el evento.'));
        }
    };

    const generar = () => {
        setMensaje('');
        setError('');
        if (config.esMaraton) {
            setError('El cronograma automático está disponible para eventos de velocidad.');
            return;
        }
        if (pruebas.length && !window.confirm('Se va a reemplazar la vista actual por un cronograma nuevo. Las pruebas quitadas vuelven a incluirse.')) {
            return;
        }
        const generado = generarCronograma(eventoAjustado, catalogos, oficiales, ordenDistancias);
        if (!generado.length) {
            setError('El evento no tiene categorías, distancias o botes de velocidad para armar el cronograma.');
            return;
        }
        actualizarPruebas(generado, 'borrador', ordenDistancias);
        setSeleccionadas([]);
        setMensaje(`Se generaron ${new Set(generado.map((p) => clavePrueba(p))).size} pruebas, cada una con su serie inicial. Revisá el cronograma antes de publicarlo.`);
    };

    const aplicarOrden = () => {
        setMensaje('');
        setError('');
        if (!pruebas.length) {
            setError('Generá el cronograma para aplicar el orden de distancias.');
            return;
        }
        aplicarOrdenEnVista(ordenDistancias);
    };

    const cambiarExtremo = (extremo, valor) => {
        const id = Number(valor);
        let primera = extremo === 'primera' ? id : ordenDistancias[0];
        let ultima = extremo === 'ultima' ? id : ordenDistancias[ordenDistancias.length - 1];
        if (ordenDistancias.length > 1 && primera === ultima) {
            if (extremo === 'primera') ultima = ordenDistancias[0];
            else primera = ordenDistancias[ordenDistancias.length - 1];
        }
        aplicarOrdenEnVista(ordenDesdeExtremos(ordenDistancias, primera, ultima, eventoAjustado, catalogos));
    };

    const mover = (key, campo, valor) => {
        const siguientes = pruebas.map((p) => (p.key === key ? { ...p, [campo]: valor } : p));
        actualizarPruebas(siguientes);
        setMensaje('');
    };

    const quitarPruebas = (claves, mensajeOk) => {
        const bloqueadas = claves.filter((clave) => {
            const salida = pruebas.find((p) => clavePrueba(p) === clave);
            return salida && inscritosDe(salida) > 0;
        });
        if (bloqueadas.length) {
            setError('Hay pruebas con inscriptos. Esas no se pueden quitar del cronograma.');
            return;
        }
        const aQuitar = new Set(claves);
        const restantes = pruebas.filter((p) => !aQuitar.has(clavePrueba(p)));
        actualizarPruebas(reprogramarSalidas(restantes, eventoAjustado), 'borrador', ordenDistancias);
        setSeleccionadas((prev) => prev.filter((clave) => !aQuitar.has(clave)));
        setMensaje(mensajeOk);
        setError('');
    };

    const eliminarPrueba = (salida) => {
        const base = clavePrueba(salida);
        if (inscritosDe(salida) > 0) {
            setError('Esa prueba ya tiene inscriptos. No se puede quitar del cronograma.');
            return;
        }
        if (!window.confirm(`Se va a quitar ${etiquetaPrueba({ ...salida, serie: null }, catalogos)} y se van a correr los horarios siguientes.`)) {
            return;
        }
        quitarPruebas([base], 'Prueba quitada. Los horarios siguientes se corrieron.');
    };

    const alternarSeleccion = (salida) => {
        if (inscritosDe(salida) > 0 || saving) return;
        const clave = clavePrueba(salida);
        setSeleccionadas((prev) => (prev.includes(clave) ? prev.filter((item) => item !== clave) : [...prev, clave]));
    };

    const eliminarSeleccionadas = () => {
        const claves = seleccionadas.filter((clave) => {
            const salida = pruebas.find((p) => clavePrueba(p) === clave);
            return salida && inscritosDe(salida) === 0;
        });
        if (!claves.length) return;
        const texto = claves.length === 1
            ? 'Se va a quitar 1 prueba y se van a correr los horarios siguientes.'
            : `Se van a quitar ${claves.length} pruebas y se van a correr los horarios siguientes.`;
        if (!window.confirm(texto)) return;
        quitarPruebas(
            claves,
            claves.length === 1
                ? 'Prueba quitada. Los horarios siguientes se corrieron.'
                : `${claves.length} pruebas quitadas. Los horarios siguientes se corrieron.`
        );
    };

    const publicar = async () => {
        if (!pruebas.length || saving) return;
        setSaving(true);
        setError('');
        setMensaje('');
        try {
            const porClave = new Map(oficiales.map((p) => [clavePrueba(p), p]));
            const bases = new Map();
            [...pruebas]
                .sort((a, b) => `${a.fecha}T${a.hora}`.localeCompare(`${b.fecha}T${b.hora}`))
                .forEach((salida) => {
                    const clave = clavePrueba(salida);
                    if (!bases.has(clave)) bases.set(clave, salida);
                });

            for (const oficial of oficiales) {
                if (bases.has(clavePrueba(oficial))) continue;
                if ((oficial.cantidadInscritos || 0) > 0) {
                    throw new Error('Hay una prueba quitada que ya tiene inscriptos.');
                }
                if (oficial.eventoPruebaId) await PruebaService.deleteAssign(oficial.eventoPruebaId);
            }

            for (const prueba of bases.values()) {
                const fechaHora = fechaHoraIso(prueba.fecha, prueba.hora);
                const existente = porClave.get(clavePrueba(prueba));
                const payload = {
                    eventoId: evento.id,
                    categoriaId: prueba.categoriaId,
                    boteId: prueba.boteId,
                    distanciaId: prueba.distanciaId,
                    sexoId: prueba.sexoId,
                    fechaHora,
                };
                if (existente?.eventoPruebaId) {
                    await PruebaService.updateAssign(existente.eventoPruebaId, payload);
                } else {
                    await PruebaService.assignToEvento(evento.id, null, payload);
                }
            }
            guardarBorrador(evento.id, [], ordenDistancias);
            await cargar();
            await onRefresh?.();
            setMensaje(cantidadAvisos > 0
                ? 'Cronograma publicado. Quedaron observaciones: podés seguir moviendo pruebas.'
                : 'Cronograma publicado. Las pruebas ya están disponibles para inscripción.');
        } catch (err) {
            setError(getUserFacingError(err, 'No se pudo publicar el cronograma.'));
        } finally {
            setSaving(false);
        }
    };

    const ordenadas = useMemo(
        () => [...pruebas].sort((a, b) => `${a.fecha}T${a.hora}`.localeCompare(`${b.fecha}T${b.hora}`) || (a.serie - b.serie)),
        [pruebas]
    );
    const visibles = useMemo(
        () => (filtroDistancia === 'todas'
            ? ordenadas
            : ordenadas.filter((prueba) => String(prueba.distanciaId) === String(filtroDistancia))),
        [ordenadas, filtroDistancia]
    );
    const clavesVisiblesQuitables = useMemo(() => {
        const claves = [];
        const vistas = new Set();
        visibles.forEach((prueba) => {
            const clave = clavePrueba(prueba);
            if (vistas.has(clave) || inscritosDe(prueba) > 0) return;
            vistas.add(clave);
            claves.push(clave);
        });
        return claves;
    }, [visibles, oficiales, pruebas]);
    const todasVisiblesSeleccionadas = clavesVisiblesQuitables.length > 0
        && clavesVisiblesQuitables.every((clave) => seleccionadas.includes(clave));
    const distanciasOrdenables = useMemo(
        () => distanciasDelEvento(evento, catalogos),
        [evento, catalogos]
    );
    const secuenciaDistancias = ordenDistancias
        .map((id) => nombreDistancia(id, catalogos.distancias))
        .join(' → ');

    if (loading) return <div className="loader-container"><div className="loader"></div></div>;

    return (
        <div className="cronograma-auto">
            <div className="cronograma-auto-toolbar glass-effect">
                <div>
                    <p className="cronograma-auto-kicker">Vista preliminar</p>
                    <p className="cronograma-auto-hint">
                        Cada prueba arranca con una sola serie. Masculino y femenino son pruebas distintas.
                        Si una prueba supera los {config.carriles} carriles, se abre otra serie y se corren las siguientes.
                        Podés quitar las pruebas que de antemano no se van a llenar: si no tienen inscriptos, se eliminan y se corren los horarios siguientes.
                        Empieza el {config.fechaInicio ? config.fechaInicio.split('-').reverse().join('/') : 'día de inicio'} a las {config.horaInicio}
                        y cierra la jornada a las {config.horaFin}. Si una salida supera ese horario, pasa al primer horario del día siguiente.
                        Gap de {config.gapEntrePruebas} min y descanso de {config.gapRecuperacionMinutos} min.
                        Si las inscripciones abren más series, ajustá la hora de inicio o el gap más abajo: se recalculan los horarios y se mantiene el orden.
                        {!config.sinReceso && ` Receso de ${config.horaInicioReceso} a ${config.horaFinReceso}.`}
                    </p>
                </div>
                <div className="cronograma-auto-actions">
                    <button type="button" className="btn-admin-secondary" onClick={generar} disabled={saving || config.esMaraton}>
                        <CalendarClock size={16} /> {pruebas.length ? 'Regenerar' : 'Generar cronograma'}
                    </button>
                    <button type="button" className="btn-admin-primary" onClick={publicar} disabled={saving || !pruebas.length || config.esMaraton}>
                        {saving ? 'Publicando...' : origen === 'publicado' ? 'Guardar cambios' : 'Publicar cronograma'}
                    </button>
                </div>
            </div>

            {!config.esMaraton && distanciasOrdenables.length > 0 && (
                <div className="cronograma-auto-orden glass-effect">
                    <div>
                        <p className="cronograma-auto-kicker">Orden de distancias</p>
                        <p className="cronograma-auto-hint">
                            Elegí cuál distancia va primero y cuál va al final. El cronograma arma las pruebas en esa secuencia y Armar Schedule la muestra al publicar.
                            {secuenciaDistancias ? ` Orden actual: ${secuenciaDistancias}.` : ''}
                        </p>
                    </div>
                    {ordenDistancias.length > 1 && (
                        <div className="cronograma-auto-orden-selects">
                            <label>
                                Primera
                                <select
                                    value={ordenDistancias[0]}
                                    onChange={(e) => cambiarExtremo('primera', e.target.value)}
                                    disabled={saving}
                                >
                                    {distanciasOrdenables.map((dist) => {
                                        const id = Number(dist.id ?? dist.Id);
                                        return <option key={id} value={id}>{nombreDistancia(id, catalogos.distancias)}</option>;
                                    })}
                                </select>
                            </label>
                            <label>
                                Última
                                <select
                                    value={ordenDistancias[ordenDistancias.length - 1]}
                                    onChange={(e) => cambiarExtremo('ultima', e.target.value)}
                                    disabled={saving}
                                >
                                    {distanciasOrdenables.map((dist) => {
                                        const id = Number(dist.id ?? dist.Id);
                                        return <option key={id} value={id}>{nombreDistancia(id, catalogos.distancias)}</option>;
                                    })}
                                </select>
                            </label>
                        </div>
                    )}
                    <ol className="cronograma-auto-orden-lista">
                        {ordenDistancias.map((id, index) => (
                            <li key={id}>
                                <span className="cronograma-auto-orden-pos">
                                    {index === 0 ? 'Primera' : index === ordenDistancias.length - 1 ? 'Última' : index + 1}
                                </span>
                                <strong>{nombreDistancia(id, catalogos.distancias)}</strong>
                                <span className="cronograma-auto-orden-mover">
                                    <button
                                        type="button"
                                        onClick={() => aplicarOrdenEnVista(moverDistanciaEnOrden(ordenDistancias, id, -1, eventoAjustado, catalogos))}
                                        disabled={saving || index === 0}
                                        aria-label={`Subir ${nombreDistancia(id, catalogos.distancias)}`}
                                    >
                                        <ChevronUp size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => aplicarOrdenEnVista(moverDistanciaEnOrden(ordenDistancias, id, 1, eventoAjustado, catalogos))}
                                        disabled={saving || index === ordenDistancias.length - 1}
                                        aria-label={`Bajar ${nombreDistancia(id, catalogos.distancias)}`}
                                    >
                                        <ChevronDown size={16} />
                                    </button>
                                </span>
                            </li>
                        ))}
                    </ol>
                    <div className="cronograma-auto-orden-acciones">
                        <label>
                            Ver distancia
                            <select
                                value={filtroDistancia}
                                onChange={(e) => setFiltroDistancia(e.target.value)}
                            >
                                <option value="todas">Todas</option>
                                {ordenDistancias.map((id) => (
                                    <option key={id} value={id}>{nombreDistancia(id, catalogos.distancias)}</option>
                                ))}
                            </select>
                        </label>
                        {pruebas.length > 0 && (
                            <button type="button" className="btn-admin-secondary" onClick={aplicarOrden} disabled={saving}>
                                Aplicar orden
                            </button>
                        )}
                    </div>
                </div>
            )}

            {!config.esMaraton && (
                <div className="cronograma-auto-ajuste glass-effect">
                    <div>
                        <p className="cronograma-auto-kicker">Ajustar para entrar en los días del evento</p>
                        <p className="cronograma-auto-hint">
                            Cambiá la hora de inicio o el gap y apretá Recalcular horarios. Ese botón conserva las pruebas ya generadas y actualiza todas las horas.
                            Regenerar vuelve a armar el orden desde cero. Después publicá o guardá los cambios para que Armar Schedule tome los horarios nuevos.
                        </p>
                    </div>
                    <div className="cronograma-auto-ajuste-campos">
                        <label>
                            Hora de inicio
                            <input
                                type="time"
                                value={horaInicioAjuste}
                                disabled={saving}
                                onChange={(e) => setHoraInicioAjuste(e.target.value)}
                            />
                        </label>
                        <label>
                            Gap entre pruebas (min)
                            <input
                                type="number"
                                min="1"
                                max="120"
                                value={gapAjuste}
                                disabled={saving}
                                onChange={(e) => setGapAjuste(e.target.value)}
                            />
                        </label>
                        <button
                            type="button"
                            className="btn-admin-primary"
                            onClick={aplicarAjustesDeJornada}
                            disabled={saving || config.esMaraton}
                        >
                            Recalcular horarios
                        </button>
                    </div>
                    {ajustePendiente && (
                        <p className="cronograma-auto-ajuste-cierre warn">
                            Cambiaste la hora de inicio o el gap. Apretá Recalcular horarios para mantener el orden y actualizar las horas.
                        </p>
                    )}
                    {ultimaSalida && (
                        <p className={`cronograma-auto-ajuste-cierre ${config.fechaFin && ultimaSalida.fecha > config.fechaFin ? 'warn' : 'ok'}`}>
                            Última salida: {ultimaSalida.fecha.split('-').reverse().join('/')} a las {ultimaSalida.hora}.
                            {config.fechaFin && ultimaSalida.fecha > config.fechaFin
                                ? ` Todavía pasa del último día del evento (${config.fechaFin.split('-').reverse().join('/')}). Seguí apretando la hora de inicio o el gap.`
                                : ` Entra dentro de los días del evento${config.fechaFin ? ` (hasta el ${config.fechaFin.split('-').reverse().join('/')})` : ''}.`}
                        </p>
                    )}
                </div>
            )}

            {config.esMaraton && (
                <div className="cronograma-auto-note">
                    Este evento es de maratón. El cronograma automático aplica a velocidad; las largadas de maratón se arman en Armar Schedule.
                </div>
            )}
            {!config.esMaraton && usaCatalogoCompleto && (
                <div className="cronograma-auto-note">
                    El evento no tiene categorías, distancias o botes restringidos. El cronograma va a usar el catálogo completo de velocidad.
                </div>
            )}
            {error && <div className="cronograma-auto-error" role="alert">{error}</div>}
            {mensaje && <div className="cronograma-auto-ok" role="status">{mensaje}</div>}

            {pruebas.length > 0 && (
                <div className={`cronograma-auto-status ${cantidadAvisos ? 'warn' : 'ok'}`}>
                    {cantidadAvisos ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                    <span>
                        {origen === 'publicado' ? 'Cronograma publicado' : 'Borrador preliminar'}
                        {' · '}
                        {cantidadPruebas} prueba{cantidadPruebas === 1 ? '' : 's'}
                        {' · '}
                        {pruebas.length} serie{pruebas.length === 1 ? '' : 's'}
                        {' · '}
                        {cantidadAvisos
                            ? `${cantidadAvisos} ${cantidadAvisos === 1 ? 'observación' : 'observaciones'}. Podés dejar el movimiento o seguir ajustando.`
                            : 'Los horarios respetan las reglas del evento.'}
                    </span>
                </div>
            )}

            {pruebas.length === 0 ? (
                <div className="cronograma-auto-empty glass-effect">
                    Todavía no hay cronograma. Elegí el orden de distancias y generalo para ver la propuesta antes de publicarla.
                </div>
            ) : visibles.length === 0 ? (
                <div className="cronograma-auto-empty glass-effect">
                    No hay pruebas de esa distancia en el cronograma actual.
                </div>
            ) : (
                <div className="cronograma-auto-table-wrap glass-effect">
                    <div className="cronograma-auto-seleccion">
                        <span>
                            {seleccionadas.length
                                ? `${seleccionadas.length} prueba${seleccionadas.length === 1 ? '' : 's'} seleccionada${seleccionadas.length === 1 ? '' : 's'}`
                                : 'Marcá las pruebas que quieras quitar.'}
                        </span>
                        <button
                            type="button"
                            className="btn-admin-secondary"
                            onClick={eliminarSeleccionadas}
                            disabled={saving || seleccionadas.length === 0}
                        >
                            <Trash2 size={16} /> Eliminar seleccionadas
                        </button>
                    </div>
                    <table className="cronograma-auto-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Día</th>
                                <th>Hora</th>
                                <th>Prueba</th>
                                <th>Serie</th>
                                <th>Inscriptos</th>
                                <th>Estado</th>
                                <th>
                                    <input
                                        type="checkbox"
                                        checked={todasVisiblesSeleccionadas}
                                        disabled={saving || clavesVisiblesQuitables.length === 0}
                                        onChange={() => {
                                            setSeleccionadas((prev) => {
                                                if (todasVisiblesSeleccionadas) {
                                                    return prev.filter((clave) => !clavesVisiblesQuitables.includes(clave));
                                                }
                                                return [...new Set([...prev, ...clavesVisiblesQuitables])];
                                            });
                                        }}
                                        aria-label="Seleccionar pruebas visibles"
                                    />
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibles.map((prueba) => {
                                const index = ordenadas.findIndex((item) => item.key === prueba.key);
                                const problemas = avisos[prueba.key] || [];
                                const inscritos = inscritosDe(prueba);
                                const puedeQuitar = inscritos === 0 && !saving;
                                return (
                                    <tr key={prueba.key} className={problemas.length ? 'has-issue' : ''}>
                                        <td>{index + 1}</td>
                                        <td>
                                            <input
                                                type="date"
                                                value={prueba.fecha}
                                                onChange={(e) => mover(prueba.key, 'fecha', e.target.value)}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="time"
                                                value={prueba.hora}
                                                onChange={(e) => mover(prueba.key, 'hora', e.target.value)}
                                            />
                                        </td>
                                        <td>
                                            <strong>{etiquetaPrueba({ ...prueba, serie: null }, catalogos)}</strong>
                                        </td>
                                        <td>Serie {prueba.serie || 1}</td>
                                        <td>
                                            <span className={`cronograma-auto-inscritos ${inscritos ? 'has' : 'empty'}`}>
                                                {etiquetaInscriptos(inscritos)}
                                            </span>
                                        </td>
                                        <td>
                                            {problemas.length === 0 ? (
                                                <span className="cronograma-auto-badge ok">Correcto</span>
                                            ) : (
                                                <div className="cronograma-auto-issues">
                                                    <span className="cronograma-auto-badge warn">Revisar</span>
                                                    {problemas.map((texto) => <small key={texto}>{texto}</small>)}
                                                </div>
                                            )}
                                        </td>
                                        <td>
                                            <span className="cronograma-auto-acciones">
                                                <input
                                                    type="checkbox"
                                                    checked={seleccionadas.includes(clavePrueba(prueba))}
                                                    disabled={!puedeQuitar}
                                                    onChange={() => alternarSeleccion(prueba)}
                                                    aria-label={inscritos > 0 ? 'No se puede seleccionar: ya tiene inscriptos' : `Seleccionar ${etiquetaPrueba({ ...prueba, serie: null }, catalogos)}`}
                                                />
                                                <button
                                                    type="button"
                                                    className="cronograma-auto-delete"
                                                    onClick={() => eliminarPrueba(prueba)}
                                                    disabled={!puedeQuitar}
                                                    title={inscritos > 0 ? 'No se puede quitar: ya tiene inscriptos' : 'Quitar prueba'}
                                                    aria-label={inscritos > 0 ? 'No se puede quitar: ya tiene inscriptos' : 'Quitar prueba'}
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </span>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

export default CronogramaAutomaticoSection;
