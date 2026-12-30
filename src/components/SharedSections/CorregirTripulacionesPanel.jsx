import React, { useEffect, useState } from 'react';
import AtletaService from '../../services/AtletaService';
import InscripcionService from '../../services/InscripcionService';
import { getUserFacingError } from '../../utils/userFacingError';
import {
    opcionesTripulacion,
    payloadTripulacion,
    planCambioTripulacion,
    seatsOfInscripcion,
    textoMovimiento,
} from '../../utils/crewChangePlan';
import './AdminSections.css';

const crewLabel = (insc) => {
    const titular = insc.participanteNombreCompleto || insc.ParticipanteNombreCompleto || '—';
    const extras = (insc.tripulantes || insc.Tripulantes || [])
        .map((t) => t.participanteNombreCompleto || t.ParticipanteNombreCompleto)
        .filter(Boolean);
    return extras.length ? `${titular} + ${extras.join(', ')}` : titular;
};

/**
 * Panel reutilizable: club autenticado o acceso por token.
 * props:
 *  - eventoId, clubId
 *  - cambiosAbiertos (bool)
 *  - token (opcional) → usa endpoints públicos
 *  - titulo / subtitulo opcionales
 */
const CorregirTripulacionesPanel = ({
    eventoId,
    clubId,
    cambiosAbiertos = true,
    token = null,
    titulo = 'Corregir tripulaciones',
    subtitulo = 'Reemplazá remadores del mismo club sin borrar el bote.',
    initialInscripciones = null,
}) => {
    const [inscripciones, setInscripciones] = useState(initialInscripciones || []);
    const [atletas, setAtletas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [savingId, setSavingId] = useState(null);
    const [msg, setMsg] = useState(null);
    const [editId, setEditId] = useState(null);
    const [draftSeats, setDraftSeats] = useState([]); // array of participanteId

    const load = async () => {
        setLoading(true);
        setMsg(null);
        try {
            if (token) {
                const resumen = await InscripcionService.getCambiosByToken(token);
                setInscripciones(resumen.inscripciones || []);
            } else if (eventoId && clubId) {
                const [insc, atl] = await Promise.all([
                    InscripcionService.getByEventoAndClub(eventoId, clubId),
                    AtletaService.getByClub(clubId),
                ]);
                setInscripciones(insc || []);
                setAtletas(atl || []);
            }
            if (token && clubId) {
                try {
                    const atl = await AtletaService.getByClub(clubId);
                    setAtletas(atl || []);
                } catch {
                    // En link público puede no haber auth para atletas; se listará vacío
                    setAtletas([]);
                }
            }
        } catch (e) {
            setMsg({ type: 'error', text: getUserFacingError(e) });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [eventoId, clubId, token]);

    // Para token sin auth: exponer atletas vía resumen no existe; pedimos lista del club
    // si el token page carga atletas con endpoint autenticado falla — usamos nombres del propio evento.
    // Solución: endpoint público no lista atletas; en token mode pedimos /participantes/club solo si hay JWT.
    // Fallback: permitir seleccionar solo por ID no sirve. Mejor: en modo token, cargar atletas del club
    // con un endpoint AllowAnonymous scoped? Por ahora si no hay atletas, mostramos selects vacíos
    // y el admin link asume club login OR we add public athletes list to resumen.

    const atletasOptionsFor = (insc) => opcionesTripulacion({
        atletas,
        inscripcion: insc,
        inscripciones,
        clubId,
    });

    const startEdit = (insc) => {
        setDraftSeats(seatsOfInscripcion(insc).map(String));
        setEditId(insc.id || insc.Id);
        setMsg(null);
    };

    const planActual = (insc) => planCambioTripulacion({
        inscripciones,
        editInscripcion: insc,
        draftSeats,
        atletas,
    });

    const saveEdit = async (insc) => {
        const plan = planActual(insc);
        if (!plan.ok) {
            setMsg({ type: 'error', text: plan.error });
            return;
        }
        setSavingId(insc.id || insc.Id);
        setMsg(null);
        try {
            const lote = {
                botes: plan.boats.map((boat) => ({
                    inscripcionId: boat.inscripcionId,
                    ...payloadTripulacion(boat.seats),
                })),
            };
            if (plan.boats.length > 1) {
                if (token) await InscripcionService.updateTripulacionesByToken(token, lote);
                else await InscripcionService.updateTripulaciones(lote);
                setMsg({ type: 'ok', text: 'Intercambio realizado. Los dos botes quedaron completos.' });
            } else {
                const seats = plan.boats[0]?.seats || draftSeats.map(Number);
                const payload = payloadTripulacion(seats);
                if (token) {
                    await InscripcionService.updateTripulacionByToken(token, insc.id || insc.Id, payload);
                } else {
                    await InscripcionService.updateTripulacion(insc.id || insc.Id, payload);
                }
                setMsg({ type: 'ok', text: 'Tripulación actualizada.' });
            }
            setEditId(null);
            await load();
        } catch (e) {
            setMsg({ type: 'error', text: getUserFacingError(e) });
        } finally {
            setSavingId(null);
        }
    };

    if (loading) {
        return <div className="loader-container"><div className="loader" /></div>;
    }

    return (
        <div className="section-container fade-in">
            <div className="section-header">
                <h2>{titulo}</h2>
                <p className="subtitle">{subtitulo}</p>
            </div>

            {!cambiosAbiertos && (
                <div className="glass-effect" style={{ padding: '1rem', marginBottom: '1rem', border: '1px solid rgba(239,68,68,0.4)' }}>
                    La ventana de cambios está cerrada. Solo lectura.
                </div>
            )}

            {msg && (
                <div style={{
                    marginBottom: '1rem',
                    padding: '0.75rem 1rem',
                    borderRadius: 8,
                    background: msg.type === 'ok' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                    color: msg.type === 'ok' ? '#34d399' : '#f87171',
                }}>
                    {msg.text}
                </div>
            )}

            {inscripciones.length === 0 ? (
                <div className="empty-activity">No hay botes inscritos para este club.</div>
            ) : (
                <div className="admin-table-container glass-effect">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Prueba</th>
                                <th>dorsal/id</th>
                                <th>Tripulación</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {inscripciones.map((insc) => {
                                const id = insc.id || insc.Id;
                                const editing = editId === id;
                                const opciones = editing ? atletasOptionsFor(insc) : [];
                                const plan = editing ? planActual(insc) : null;
                                return (
                                    <tr key={id}>
                                        <td>{insc.pruebaNombre || insc.PruebaNombre || `EP ${insc.eventoPruebaId}`}</td>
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
                                            ) : (
                                                crewLabel(insc)
                                            )}
                                        </td>
                                        <td>
                                            {editing ? (
                                                <div style={{ display: 'flex', gap: 8 }}>
                                                    <button
                                                        className="btn-admin-primary"
                                                        disabled={!cambiosAbiertos || savingId === id || (plan && !plan.ok)}
                                                        onClick={() => saveEdit(insc)}
                                                    >
                                                        Guardar
                                                    </button>
                                                    <button className="btn-admin-secondary" onClick={() => setEditId(null)}>
                                                        Cancelar
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    className="btn-admin-secondary"
                                                    disabled={!cambiosAbiertos}
                                                    onClick={() => startEdit(insc)}
                                                >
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
            )}
        </div>
    );
};

export default CorregirTripulacionesPanel;
