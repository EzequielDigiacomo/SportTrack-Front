import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, CheckCircle2, Settings, X } from 'lucide-react';
import CobrosEventoService from '../../services/cobrosEventoService';
import { formatMontoEvento, formatDiaEvento, esDeudaEvento } from './pagosEventosUtils';
import './PagosEventos.css';

const ESTADOS = {
    pendiente: 'Pendiente',
    vencido: 'Vencido',
    pagado: 'Pagado',
    gratuito: 'Gratuito',
    cancelado: 'Cancelado',
};

const normalizar = (s) =>
    String(s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

const errorTexto = (err) =>
    err?.data?.message || err?.body?.message || err?.rawMessage || err?.message || 'No se pudo completar la operación.';

export const DeudasEventosAtleta = ({ cobros = [], onOpen }) => {
    const deudas = cobros.filter(esDeudaEvento);
    if (deudas.length === 0) return null;
    return (
        <>
            {deudas.map((c) => (
                <button
                    type="button"
                    key={c.id}
                    className="ce-debt-link"
                    onClick={() => onOpen?.(c)}
                    title={`Pagar hasta ${formatDiaEvento(c.fechaLimitePago)}`}
                >
                    {c.eventoNombre}: {formatMontoEvento(c.monto)}
                    {c.estado === 'vencido' ? ' (vencido)' : ''}
                </button>
            ))}
        </>
    );
};

const Dialogo = ({ titulo, onClose, busy, children, footer }) => {
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape' && !busy) onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [busy, onClose]);

    return createPortal(
        <div className="ce-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
            <div className="ce-dialog" role="dialog" aria-modal="true" aria-label={titulo}>
                <div className="ce-dialog-head">
                    <h3>{titulo}</h3>
                    <button type="button" className="ce-icon-btn" onClick={onClose} disabled={busy} aria-label="Cerrar">
                        <X size={18} />
                    </button>
                </div>
                <div className="ce-dialog-body">{children}</div>
                <div className="ce-dialog-foot">{footer}</div>
            </div>
        </div>,
        document.body
    );
};

const PAGE_SIZE = 50;

const PagosEventos = ({
    data,
    error: loadError,
    onReload,
    searchTerm,
    clubFilter,
    initialEvento = '',
    initialParticipante = null,
    initialEstado = 'todos',
    onClearParticipante,
}) => {
    const cobros = useMemo(() => data?.cobros || [], [data]);
    const eventos = useMemo(() => data?.eventos || [], [data]);
    const [evento, setEvento] = useState(initialEvento ? String(initialEvento) : '');
    const [estado, setEstado] = useState(initialEstado);
    const [clubLocal, setClubLocal] = useState('');
    const [searchLocal, setSearchLocal] = useState('');
    const [selected, setSelected] = useState([]);
    const [page, setPage] = useState(1);
    const [dialog, setDialog] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [referencia, setReferencia] = useState('');
    const [notas, setNotas] = useState('');
    const [precio, setPrecio] = useState('');
    const [limite, setLimite] = useState('');

    const externalSearch = searchTerm !== undefined;
    const externalClub = clubFilter !== undefined;
    const search = externalSearch ? searchTerm : searchLocal;
    const club = externalClub ? clubFilter : clubLocal;

    const clubes = useMemo(() => {
        const map = new Map();
        cobros.forEach((c) => {
            if (c.idClub) map.set(String(c.idClub), c.clubNombre);
        });
        return Array.from(map, ([id, nombre]) => ({ id, nombre }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    }, [cobros]);

    const base = useMemo(() => {
        const terms = normalizar(search).trim().split(/\s+/).filter(Boolean);
        return cobros.filter((c) => {
            if (evento && String(c.eventoId) !== evento) return false;
            if (initialParticipante != null && String(c.participanteId) !== String(initialParticipante)) return false;
            if (club === 'sin-club' ? Boolean(c.idClub) : club && String(c.idClub ?? '') !== String(club)) return false;
            if (terms.length) {
                const text = normalizar(`${c.participanteNombre} ${c.documento || ''} ${c.clubNombre || ''} ${c.eventoNombre}`);
                if (!terms.every((t) => text.includes(t))) return false;
            }
            return true;
        });
    }, [cobros, evento, club, search, initialParticipante]);

    const filtered = useMemo(() => base.filter((c) => {
        if (estado === 'todos') return true;
        if (estado === 'deuda') return esDeudaEvento(c);
        return c.estado === estado;
    }), [base, estado]);

    useEffect(() => {
        setSelected([]);
        setPage(1);
    }, [evento, estado, club, search, initialParticipante]);

    const totalPendiente = filtered.filter(esDeudaEvento).reduce((s, c) => s + Number(c.monto || 0), 0);
    const totalPagado = filtered.filter((c) => c.estado === 'pagado')
        .reduce((s, c) => s + Number(c.montoPagado ?? c.monto ?? 0), 0);
    const cantidadPendiente = filtered.filter(esDeudaEvento).length;

    const puedeGestionar = cobros.some((c) => c.puedeGestionar);
    const seleccionables = filtered.filter((c) => c.puedeGestionar && esDeudaEvento(c));
    const seleccionados = seleccionables.filter((c) => selected.includes(c.id));
    const todosSeleccionados = seleccionables.length > 0 && seleccionados.length === seleccionables.length;

    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, pages);
    const visibles = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const eventoSeleccionado = eventos.find((e) => String(e.id) === evento);

    const close = () => {
        if (!busy) {
            setDialog(null);
            setError('');
        }
    };

    const openCobro = (lista, tipo = 'cobrar') => {
        setReferencia('');
        setNotas('');
        setError('');
        setSuccess('');
        setDialog({ tipo, lista });
    };

    const openConfig = () => {
        if (!eventoSeleccionado) return;
        setPrecio(String(eventoSeleccionado.precioBase ?? 0));
        setLimite(eventoSeleccionado.fechaLimitePagoPersonalizada || '');
        setError('');
        setSuccess('');
        setDialog({ tipo: 'config', evento: eventoSeleccionado });
    };

    const ejecutar = async () => {
        if (!dialog || busy) return;
        setBusy(true);
        setError('');
        try {
            let mensaje = '';
            if (dialog.tipo === 'cobrar') {
                await CobrosEventoService.cobrar({
                    ids: dialog.lista.map((c) => c.id),
                    referencia: referencia.trim() || null,
                    notas: notas.trim() || null,
                });
                mensaje = dialog.lista.length === 1
                    ? 'Pago registrado y recibo generado.'
                    : `Se registraron ${dialog.lista.length} pagos y sus recibos.`;
            } else if (dialog.tipo === 'manual' || dialog.tipo === 'revertir') {
                await CobrosEventoService.cambiarEstado(dialog.lista.map((c) => c.id), dialog.tipo === 'manual');
                mensaje = dialog.tipo === 'manual' ? 'Inscripción marcada como pagada.' : 'Inscripción marcada como pendiente.';
            } else if (dialog.tipo === 'config') {
                if (precio === '' || !Number.isFinite(Number(precio)) || Number(precio) < 0 || Number(precio) > 100000000) {
                    setError('Ingresá un costo válido. Para un evento gratuito, ingresá 0.');
                    setBusy(false);
                    return;
                }
                await CobrosEventoService.configurar(dialog.evento.id, {
                    precioBase: Number(precio),
                    fechaLimitePago: limite || null,
                });
                mensaje = 'Configuración de cobro del evento actualizada.';
            }
            setDialog(null);
            setSelected([]);
            setSuccess(mensaje);
            await onReload?.();
        } catch (err) {
            setError(errorTexto(err));
        } finally {
            setBusy(false);
        }
    };

    const participanteNombre = initialParticipante != null
        ? cobros.find((c) => String(c.participanteId) === String(initialParticipante))?.participanteNombre || 'Atleta'
        : null;

    const tituloDialog = dialog?.tipo === 'config'
        ? 'Configurar cobro del evento'
        : dialog?.tipo === 'manual'
            ? 'Marcar como pagado'
            : dialog?.tipo === 'revertir'
                ? 'Marcar como pendiente'
                : 'Registrar pago de evento';

    return (
        <div className="ce-root">
            <div className="ce-summary">
                <div className="ce-summary-card">
                    <span>Pendiente de cobro</span>
                    <strong className="ce-text-debt">{formatMontoEvento(totalPendiente)}</strong>
                    <small>{cantidadPendiente} inscripción{cantidadPendiente === 1 ? '' : 'es'} a eventos</small>
                </div>
                <div className="ce-summary-card">
                    <span>Pagado</span>
                    <strong className="ce-text-ok">{formatMontoEvento(totalPagado)}</strong>
                    <small>{filtered.filter((c) => c.estado === 'pagado').length} inscripción(es) abonada(s)</small>
                </div>
                <div className="ce-summary-card">
                    <span>Inscripciones</span>
                    <strong>{filtered.length}</strong>
                    <small>Un cobro por atleta y evento</small>
                </div>
            </div>

            <div className="ce-filters">
                {!externalSearch && (
                    <label className="ce-field ce-grow">
                        <span>Buscar</span>
                        <input type="search" value={searchLocal} onChange={(e) => setSearchLocal(e.target.value)} placeholder="Atleta, DNI, club o evento" />
                    </label>
                )}
                <label className="ce-field ce-grow">
                    <span>Evento</span>
                    <select value={evento} onChange={(e) => setEvento(e.target.value)}>
                        <option value="">Todos los eventos</option>
                        {eventos.map((e) => (
                            <option key={e.id} value={String(e.id)}>
                                {e.nombre} ({formatDiaEvento(e.fecha)})
                            </option>
                        ))}
                    </select>
                </label>
                {!externalClub && (
                    <label className="ce-field">
                        <span>Club</span>
                        <select value={clubLocal} onChange={(e) => setClubLocal(e.target.value)}>
                            <option value="">Todos los clubes</option>
                            {clubes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                            {cobros.some((c) => !c.idClub) && <option value="sin-club">Sin club (agente libre)</option>}
                        </select>
                    </label>
                )}
                <label className="ce-field">
                    <span>Estado</span>
                    <select value={estado} onChange={(e) => setEstado(e.target.value)}>
                        <option value="todos">Todos</option>
                        <option value="deuda">Todos los adeudados</option>
                        <option value="pendiente">Pendientes en plazo</option>
                        <option value="vencido">Vencidos</option>
                        <option value="pagado">Pagados</option>
                        <option value="gratuito">Gratuitos</option>
                        <option value="cancelado">Cancelados</option>
                    </select>
                </label>
                {participanteNombre && (
                    <button type="button" className="ce-btn" onClick={onClearParticipante}>
                        {participanteNombre} <X size={14} />
                    </button>
                )}
            </div>

            {eventoSeleccionado && (
                <div className="ce-event-info">
                    <Calendar size={18} />
                    <div>
                        <strong>{eventoSeleccionado.nombre}</strong>
                        <span>
                            {Number(eventoSeleccionado.precioBase) > 0
                                ? `${formatMontoEvento(eventoSeleccionado.precioBase)} por atleta`
                                : 'Gratuito'}
                            {' · '}Pagar hasta {formatDiaEvento(eventoSeleccionado.fechaLimitePago)}
                        </span>
                    </div>
                    {eventoSeleccionado.puedeGestionar && (
                        <button type="button" className="ce-btn" onClick={openConfig}>
                            <Settings size={15} /> Configurar cobro
                        </button>
                    )}
                </div>
            )}

            {seleccionados.length > 0 && (
                <div className="ce-bulk">
                    <span>
                        {seleccionados.length} seleccionado{seleccionados.length === 1 ? '' : 's'} ·{' '}
                        <strong>{formatMontoEvento(seleccionados.reduce((s, c) => s + Number(c.monto), 0))}</strong>
                    </span>
                    <div className="ce-actions">
                        <button type="button" className="ce-btn ce-primary" onClick={() => openCobro(seleccionados)}>
                            Registrar pagos
                        </button>
                        <button type="button" className="ce-btn" onClick={() => openCobro(seleccionados, 'manual')}>
                            Marcar pagados sin recibo
                        </button>
                        <button type="button" className="ce-btn" onClick={() => setSelected([])}>
                            Quitar selección
                        </button>
                    </div>
                </div>
            )}

            {loadError && <div className="ce-error" role="alert">{loadError}</div>}
            {success && <div className="ce-success" role="status">{success}</div>}

            <div className="ce-table-wrap">
                <table className="ce-table">
                    <thead>
                        <tr>
                            {puedeGestionar && (
                                <th className="ce-check">
                                    <input
                                        type="checkbox"
                                        aria-label="Seleccionar todos los cobros pendientes filtrados"
                                        checked={todosSeleccionados}
                                        disabled={seleccionables.length === 0}
                                        onChange={() => setSelected(todosSeleccionados ? [] : seleccionables.map((c) => c.id))}
                                    />
                                </th>
                            )}
                            <th>Atleta</th>
                            <th>Club</th>
                            <th>Evento</th>
                            <th>Monto</th>
                            <th>Límite de pago</th>
                            <th>Estado</th>
                            {puedeGestionar && <th>Acciones</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {visibles.length === 0 ? (
                            <tr>
                                <td colSpan={puedeGestionar ? 8 : 6} className="ce-empty">
                                    No se encontraron cobros de eventos con los filtros aplicados.
                                </td>
                            </tr>
                        ) : visibles.map((c) => (
                            <tr key={c.id}>
                                {puedeGestionar && (
                                    <td className="ce-check" data-label="">
                                        {c.puedeGestionar && esDeudaEvento(c) && (
                                            <input
                                                type="checkbox"
                                                aria-label={`Seleccionar ${c.participanteNombre} - ${c.eventoNombre}`}
                                                checked={selected.includes(c.id)}
                                                onChange={() => setSelected((prev) =>
                                                    prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id])}
                                            />
                                        )}
                                    </td>
                                )}
                                <td data-label="Atleta">
                                    <div className="ce-stack">
                                        <strong>{c.participanteNombre}</strong>
                                        {c.documento && <small>DNI {c.documento}</small>}
                                    </div>
                                </td>
                                <td data-label="Club">{c.clubNombre || 'Agente Libre'}</td>
                                <td data-label="Evento">
                                    <div className="ce-stack">
                                        <strong>{c.eventoNombre}</strong>
                                        <small title={(c.pruebas || []).join(', ')}>
                                            {formatDiaEvento(c.fechaEvento)}
                                            {' · '}
                                            {c.activo
                                                ? `${c.pruebas.length} prueba${c.pruebas.length === 1 ? '' : 's'}`
                                                : 'Inscripción dada de baja'}
                                        </small>
                                    </div>
                                </td>
                                <td data-label="Monto">
                                    <strong>{formatMontoEvento(c.pagado ? (c.montoPagado ?? c.monto) : c.monto)}</strong>
                                </td>
                                <td data-label="Límite de pago">{formatDiaEvento(c.fechaLimitePago)}</td>
                                <td data-label="Estado">
                                    <div className="ce-stack">
                                        <span className={`ce-badge ce-${c.estado}`}>{ESTADOS[c.estado] || c.estado}</span>
                                        {c.pagado && c.fechaPago && (
                                            <small>{new Date(c.fechaPago).toLocaleDateString('es-AR')}</small>
                                        )}
                                    </div>
                                </td>
                                {puedeGestionar && (
                                    <td data-label="Acciones">
                                        <div className="ce-actions">
                                            {c.puedeGestionar && esDeudaEvento(c) && (
                                                <>
                                                    <button type="button" className="ce-btn ce-primary" onClick={() => openCobro([c])}>
                                                        Registrar pago
                                                    </button>
                                                    <button type="button" className="ce-btn" onClick={() => openCobro([c], 'manual')} title="Marcar como pagado sin generar recibo">
                                                        <CheckCircle2 size={14} /> Marcar pagado
                                                    </button>
                                                </>
                                            )}
                                            {c.puedeGestionar && c.pagado && c.activo && Number(c.monto) > 0 && (
                                                <button type="button" className="ce-btn" onClick={() => openCobro([c], 'revertir')}>
                                                    Marcar pendiente
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {pages > 1 && (
                <div className="ce-pagination">
                    <button type="button" className="ce-btn" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button>
                    <span>Página {currentPage} de {pages}</span>
                    <button type="button" className="ce-btn" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Siguiente</button>
                </div>
            )}

            {dialog && (
                <Dialogo
                    titulo={tituloDialog}
                    onClose={close}
                    busy={busy}
                    footer={(
                        <>
                            <button type="button" className="ce-btn" onClick={close} disabled={busy}>Cancelar</button>
                            <button type="button" className="ce-btn ce-primary" onClick={ejecutar} disabled={busy}>
                                {busy ? 'Guardando...' : dialog.tipo === 'config' ? 'Guardar' : 'Confirmar'}
                            </button>
                        </>
                    )}
                >
                    {dialog.tipo === 'config' ? (
                        <>
                            <p><strong>{dialog.evento.nombre}</strong></p>
                            <label className="ce-field">
                                <span>Costo de inscripción por atleta ($)</span>
                                <input type="number" min="0" max="100000000" step="0.01" value={precio} onChange={(e) => setPrecio(e.target.value)} />
                                <small>Se cobra una sola vez por atleta. El nuevo costo se aplica a los cobros pendientes; los pagos ya registrados conservan su monto.</small>
                            </label>
                            <label className="ce-field">
                                <span>Fecha límite de pago</span>
                                <input
                                    type="date"
                                    value={limite || dialog.evento.fechaFin}
                                    onChange={(e) => setLimite(e.target.value)}
                                />
                                <small>{limite ? 'Fecha personalizada.' : 'Por defecto, hasta el último día del evento.'}</small>
                            </label>
                            {limite && (
                                <button type="button" className="ce-btn" onClick={() => setLimite('')}>
                                    Usar último día del evento
                                </button>
                            )}
                        </>
                    ) : (
                        <>
                            <div className="ce-dialog-list">
                                {dialog.lista.map((c) => (
                                    <div key={c.id}>
                                        <span><strong>{c.participanteNombre}</strong><small>{c.eventoNombre}</small></span>
                                        <strong>{formatMontoEvento(c.pagado ? (c.montoPagado ?? c.monto) : c.monto)}</strong>
                                    </div>
                                ))}
                            </div>
                            {dialog.tipo === 'cobrar' && (
                                <>
                                    <div className="ce-dialog-total">
                                        <span>Total a registrar</span>
                                        <strong>{formatMontoEvento(dialog.lista.reduce((s, c) => s + Number(c.monto), 0))}</strong>
                                    </div>
                                    <label className="ce-field">
                                        <span>Referencia / comprobante</span>
                                        <input type="text" maxLength={100} value={referencia} onChange={(e) => setReferencia(e.target.value)} />
                                    </label>
                                    <label className="ce-field">
                                        <span>Notas</span>
                                        <textarea rows={3} maxLength={500} value={notas} onChange={(e) => setNotas(e.target.value)} />
                                    </label>
                                </>
                            )}
                            {dialog.tipo === 'manual' && <p>Se marcará como pagado sin generar un recibo.</p>}
                            {dialog.tipo === 'revertir' && <p>El importe volverá a figurar como deuda del atleta.</p>}
                            <small className="ce-muted">Este movimiento es independiente de la cuota de afiliación.</small>
                        </>
                    )}
                    {error && <div className="ce-error" role="alert">{error}</div>}
                </Dialogo>
            )}
        </div>
    );
};

export default PagosEventos;
