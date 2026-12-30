import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import InscripcionService from '../../services/InscripcionService';
import { getUserFacingError } from '../../utils/userFacingError';
import {
    opcionesTripulacion,
    payloadTripulacion,
    planCambioTripulacion,
    seatsOfInscripcion,
    textoMovimiento,
} from '../../utils/crewChangePlan';
import '../../components/SharedSections/AdminSections.css';

const fechaCalendarioEvento = (valor) => {
    const match = String(valor || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
};

const fechaLocalCarrera = (valor) => {
    const date = new Date(valor);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const numeroDiaEvento = (fechaCarrera, fechaInicio) => {
    if (!fechaCarrera) return null;
    const base = fechaInicio || fechaCarrera;
    const inicio = new Date(`${base}T12:00:00`);
    const carrera = new Date(`${fechaCarrera}T12:00:00`);
    if (Number.isNaN(inicio.getTime()) || Number.isNaN(carrera.getTime())) return null;
    return Math.max(1, Math.round((carrera.getTime() - inicio.getTime()) / 86400000) + 1);
};

const formatFechaCarrera = (valor) => {
    const date = new Date(valor);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('es-AR');
};

const formatHoraCarrera = (valor) => {
    const date = new Date(valor);
    if (Number.isNaN(date.getTime())) return '';
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

const carrerasDe = (insc) => insc.carreras || insc.Carreras || [];

const ordenCarrera = (insc) => {
    const numeros = carrerasDe(insc)
        .map((c) => Number(c.numeroPrueba ?? c.NumeroPrueba ?? 0))
        .filter((n) => n > 0);
    return numeros.length ? Math.min(...numeros) : Number.MAX_SAFE_INTEGER;
};

const CambiosPublicosPage = () => {
    const { token } = useParams();
    const [resumen, setResumen] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        (async () => {
            try {
                const data = await InscripcionService.getCambiosByToken(token);
                setResumen(data);
            } catch (e) {
                setError(getUserFacingError(e));
            } finally {
                setLoading(false);
            }
        })();
    }, [token]);

    if (loading) {
        return (
            <div style={{ maxWidth: 960, margin: '2rem auto', padding: '0 1rem' }}>
                <div className="loader-container"><div className="loader" /></div>
            </div>
        );
    }

    if (error || !resumen) {
        return (
            <div style={{ maxWidth: 640, margin: '3rem auto', padding: '1.5rem' }} className="glass-effect">
                <h2>Link no disponible</h2>
                <p>{error || 'No se pudo cargar el acceso de cambios.'}</p>
            </div>
        );
    }

    // Adaptar panel para usar atletas del resumen en modo token
    return (
        <div style={{ maxWidth: 1100, margin: '1.5rem auto', padding: '0 1rem' }}>
            <CorregirTripulacionesPanelToken
                token={token}
                resumen={resumen}
            />
        </div>
    );
};

/** Wrapper que inyecta atletas del resumen en el panel. */
const CorregirTripulacionesPanelToken = ({ token, resumen }) => {
    const [inscripciones, setInscripciones] = useState(resumen.inscripciones || []);
    const [msg, setMsg] = useState(null);
    const [editId, setEditId] = useState(null);
    const [draftSeats, setDraftSeats] = useState([]);
    const [savingId, setSavingId] = useState(null);

    const atletasRaw = resumen.atletasClub || resumen.AtletasClub || [];

    const clubIdResumen = Number(resumen.clubId || resumen.ClubId || 0) || null;

    const atletasForInsc = (insc) => opcionesTripulacion({
        atletas: atletasRaw,
        inscripcion: insc,
        inscripciones,
        clubId: clubIdResumen,
    });

    const cambiosAbiertos = resumen.cambiosAbiertos ?? resumen.CambiosAbiertos;
    const fechaInicioEvento = fechaCalendarioEvento(resumen.fechaInicioEvento || resumen.FechaInicioEvento);
    const inscripcionesOrdenadas = [...inscripciones].sort((a, b) => {
        const diff = ordenCarrera(a) - ordenCarrera(b);
        if (diff !== 0) return diff;
        return String(a.pruebaNombre || a.PruebaNombre || '').localeCompare(String(b.pruebaNombre || b.PruebaNombre || ''), 'es');
    });

    const reload = async () => {
        const data = await InscripcionService.getCambiosByToken(token);
        setInscripciones(data.inscripciones || []);
    };

    const startEdit = (insc) => {
        setDraftSeats(seatsOfInscripcion(insc).map(String));
        setEditId(insc.id || insc.Id);
        setMsg(null);
    };

    const planActual = (insc) => planCambioTripulacion({
        inscripciones,
        editInscripcion: insc,
        draftSeats,
        atletas: atletasRaw,
    });

    const saveEdit = async (insc) => {
        const plan = planActual(insc);
        if (!plan.ok) {
            setMsg({ type: 'error', text: plan.error });
            return;
        }
        setSavingId(insc.id || insc.Id);
        try {
            if (plan.boats.length > 1) {
                await InscripcionService.updateTripulacionesByToken(token, {
                    botes: plan.boats.map((boat) => ({
                        inscripcionId: boat.inscripcionId,
                        ...payloadTripulacion(boat.seats),
                    })),
                });
                setMsg({ type: 'ok', text: 'Intercambio realizado. Los dos botes quedaron completos.' });
            } else {
                const seats = plan.boats[0]?.seats || draftSeats.map(Number);
                await InscripcionService.updateTripulacionByToken(token, insc.id || insc.Id, payloadTripulacion(seats));
                setMsg({ type: 'ok', text: 'Tripulación actualizada.' });
            }
            setEditId(null);
            await reload();
        } catch (e) {
            setMsg({ type: 'error', text: getUserFacingError(e) });
        } finally {
            setSavingId(null);
        }
    };

    const crewLabel = (insc) => {
        const titular = insc.participanteNombreCompleto || '—';
        const extras = (insc.tripulantes || []).map((t) => t.participanteNombreCompleto).filter(Boolean);
        return extras.length ? `${titular} + ${extras.join(', ')}` : titular;
    };

    const renderCarreras = (insc) => {
        const carreras = carrerasDe(insc);
        if (!carreras.length) {
            return <span style={{ color: 'var(--color-text-muted)' }}>Sin horario asignado</span>;
        }
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {carreras.map((carrera) => {
                    const numero = carrera.numeroPrueba ?? carrera.NumeroPrueba;
                    const fase = carrera.nombreFase || carrera.NombreFase || '';
                    const cuando = carrera.fechaHoraProgramada || carrera.FechaHoraProgramada;
                    const dia = numeroDiaEvento(fechaLocalCarrera(cuando), fechaInicioEvento);
                    const fecha = formatFechaCarrera(cuando);
                    const hora = formatHoraCarrera(cuando);
                    return (
                        <div key={carrera.faseId || carrera.FaseId || `${numero}-${fase}`}>
                            <div style={{ fontWeight: 700 }}>
                                #{numero}{fase ? ` · ${fase}` : ''}
                            </div>
                            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
                                {[dia ? `Día ${dia}` : null, fecha, hora ? `${hora} hs` : null].filter(Boolean).join(' · ')}
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <div className="section-container fade-in">
            <div className="section-header">
                <h2>Cambios de tripulación</h2>
                <p className="subtitle">
                    {resumen.eventoNombre} — {resumen.clubNombre}
                    {resumen.expiraEn && (
                        <> · válido hasta {new Date(resumen.expiraEn).toLocaleString('es-AR')}</>
                    )}
                </p>
            </div>

            {!cambiosAbiertos && (
                <div className="glass-effect" style={{ padding: '1rem', marginBottom: '1rem', border: '1px solid rgba(239,68,68,0.4)' }}>
                    La ventana de cambios está cerrada.
                </div>
            )}

            {msg && (
                <div style={{
                    marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: 8,
                    background: msg.type === 'ok' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                    color: msg.type === 'ok' ? '#34d399' : '#f87171',
                }}>{msg.text}</div>
            )}

            <div className="admin-table-container glass-effect" style={{ overflowX: 'auto' }}>
                <table className="admin-table">
                    <thead>
                        <tr>
                            <th>Carrera</th>
                            <th>Prueba</th>
                            <th>dorsal/id</th>
                            <th>Tripulación</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        {inscripcionesOrdenadas.map((insc) => {
                            const id = insc.id || insc.Id;
                            const editing = editId === id;
                            const opciones = editing ? atletasForInsc(insc) : [];
                            const plan = editing ? planActual(insc) : null;
                            return (
                                <tr key={id}>
                                    <td style={{ whiteSpace: 'nowrap', minWidth: 220 }}>{renderCarreras(insc)}</td>
                                    <td>{insc.pruebaNombre || `EP ${insc.eventoPruebaId}`}</td>
                                    <td>{insc.participanteId || insc.ParticipanteId || '—'}</td>
                                    <td>
                                        {editing ? (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                {draftSeats.map((val, idx) => (
                                                    <label key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                                        <small>Posición {idx + 1}</small>
                                                        <select
                                                            value={val}
                                                            disabled={!cambiosAbiertos}
                                                            onChange={(e) => {
                                                                const next = [...draftSeats];
                                                                next[idx] = e.target.value;
                                                                setDraftSeats(next);
                                                            }}
                                                        >
                                                            <option value="">—</option>
                                                            {['actual', 'libre', 'otro'].map((grupo) => {
                                                                const items = opciones.filter((a) => a.grupo === grupo);
                                                                if (!items.length) return null;
                                                                const titulo = grupo === 'actual'
                                                                    ? 'Este bote'
                                                                    : grupo === 'libre'
                                                                        ? 'Libres en esta prueba'
                                                                        : 'Ya inscriptos en otro bote';
                                                                return (
                                                                    <optgroup key={grupo} label={titulo}>
                                                                        {items.map((a) => (
                                                                            <option key={a.id} value={a.id}>{a.label}</option>
                                                                        ))}
                                                                    </optgroup>
                                                                );
                                                            })}
                                                        </select>
                                                    </label>
                                                ))}
                                                {plan && !plan.ok && (
                                                    <small style={{ color: '#f87171' }}>{plan.error}</small>
                                                )}
                                                {plan?.ok && plan.moves?.length > 0 && (
                                                    <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                                                        {plan.moves.map((move) => (
                                                            <div key={`${move.participanteId}-${move.toBoat}-${move.toPos}`}>{textoMovimiento(move)}</div>
                                                        ))}
                                                    </div>
                                                )}
                                                {opciones.length === 0 && (
                                                    <small style={{ color: '#fbbf24' }}>
                                                        No hay atletas del mismo club con la categoría y sexo de esta prueba.
                                                    </small>
                                                )}
                                            </div>
                                        ) : crewLabel(insc)}
                                    </td>
                                    <td>
                                        {editing ? (
                                            <div style={{ display: 'flex', gap: 8 }}>
                                                <button className="btn-admin-primary" disabled={!cambiosAbiertos || savingId === id || (plan && !plan.ok)} onClick={() => saveEdit(insc)}>
                                                    Guardar
                                                </button>
                                                <button className="btn-admin-secondary" onClick={() => setEditId(null)}>Cancelar</button>
                                            </div>
                                        ) : (
                                            <button className="btn-admin-secondary" disabled={!cambiosAbiertos} onClick={() => startEdit(insc)}>
                                                Reemplazar
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default CambiosPublicosPage;
