import { ArrowLeft, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
    BOTE_NAMES,
    DISTANCIA_NAMES,
    DISTANCIA_METROS,
    MODALIDAD_VELOCIDAD,
    MODALIDAD_MARATON,
    isModalidadMaraton,
    isDistanciaMaratonEligible,
    isDistanciaVelocidadEligible,
    isCategoriaMaratonEligible,
} from '../../utils/pruebaLabelUtils';

const EventForm = ({ initialData, onCancel, onSubmit, onChange, saving, isEditing, clubes = [], allCategorias = [], allBotes = [], allDistancias = [] }) => {
    const { user } = useAuth();
    const isAdmin = user?.rol === 'Admin';
    const isMaraton = isModalidadMaraton(initialData.modalidad);

    const distanciasVisibles = (isMaraton
        ? allDistancias.filter(d => isDistanciaMaratonEligible(d.id))
        : allDistancias.filter(d => isDistanciaVelocidadEligible(d.id))
    ).slice().sort((a, b) => (DISTANCIA_METROS[a.id] || 0) - (DISTANCIA_METROS[b.id] || 0));

    const categoriasVisibles = (isMaraton
        ? allCategorias.filter(c => isCategoriaMaratonEligible(c.id))
        : allCategorias
    ).filter(c => c.nombre?.toLowerCase() !== 'control');

    return (
        <div className="event-form-container fade-in">
            <div className="section-header-row" style={{ marginBottom: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
                    <button 
                        className="btn-admin-secondary" 
                        onClick={onCancel}
                        title="Volver"
                        style={{ padding: '0', width: '42px', height: '42px', borderRadius: '50%', flexShrink: 0 }}
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <h2 style={{ margin: 0 }}>{isEditing ? 'Editar Evento' : 'Nuevo Evento'}</h2>
                </div>
            </div>

            <div className="admin-form-card glass-effect">
                <form onSubmit={onSubmit} className="admin-grid-form">
                    <div className="form-section">
                        <h4>Información Básica</h4>
                        <div className="form-group">
                            <label>Modalidad del Evento</label>
                            <div
                                className="modalidad-switch"
                                style={{
                                    display: 'grid',
                                    gridTemplateColumns: '1fr 1fr',
                                    gap: '0.75rem',
                                    marginTop: '0.35rem',
                                }}
                            >
                                <button
                                    type="button"
                                    className={`btn-scenario glass-effect ${!isMaraton ? 'active' : ''}`}
                                    onClick={() => onChange('modalidad', MODALIDAD_VELOCIDAD)}
                                    style={{
                                        padding: '0.85rem 1rem',
                                        borderRadius: '12px',
                                        border: !isMaraton ? '1px solid var(--color-primary)' : '1px solid var(--color-border)',
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        background: !isMaraton ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.03)',
                                        color: 'white',
                                    }}
                                >
                                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Velocidad</div>
                                    <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                                        Pista / sprint — distancias cortas y carriles.
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    className={`btn-scenario glass-effect ${isMaraton ? 'active' : ''}`}
                                    onClick={() => onChange('modalidad', MODALIDAD_MARATON)}
                                    style={{
                                        padding: '0.85rem 1rem',
                                        borderRadius: '12px',
                                        border: isMaraton ? '1px solid var(--color-primary)' : '1px solid var(--color-border)',
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        background: isMaraton ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.03)',
                                        color: 'white',
                                    }}
                                >
                                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Maratón</div>
                                    <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                                        Distancia ≥ 1000 m · Cadetes en adelante.
                                    </div>
                                </button>
                            </div>
                        </div>
                        <div className="form-group">
                            <label>Nombre del Evento</label>
                            <input 
                                type="text" 
                                value={initialData.nombre} 
                                onChange={(e) => onChange('nombre', e.target.value)} 
                                placeholder={isMaraton ? 'Ej: Maratón Nacional de Canotaje' : 'Ej: Regata Nacional de Canotaje'}
                            />
                        </div>
                        <div className="form-row">
                            <div className="form-group">
                                <label>Fecha de Inicio</label>
                                <input 
                                    type="date" 
                                    value={initialData.fecha} 
                                    onChange={(e) => onChange('fecha', e.target.value)} 
                                />
                            </div>
                            <div className="form-group">
                                <label>Fecha de Finalización</label>
                                <input 
                                    type="date" 
                                    value={initialData.fechaFin} 
                                    onChange={(e) => onChange('fechaFin', e.target.value)} 
                                />
                            </div>
                        </div>
                        <div className="form-group">
                            <label>{isMaraton ? 'Ubicación / Recorrido' : 'Ubicación / Pista'}</label>
                            <input 
                                type="text" 
                                value={initialData.ubicacion} 
                                onChange={(e) => onChange('ubicacion', e.target.value)} 
                                placeholder={isMaraton ? 'Ej: Lago San Roque, Córdoba' : 'Ej: Lago San Pablo, Imbabura'}
                            />
                        </div>

                        {isAdmin && (
                            <div className="form-group">
                                <label>Organizador (Club / Federación)</label>
                                <select 
                                    value={initialData.clubId} 
                                    onChange={(e) => onChange('clubId', e.target.value)}
                                >
                                    <option value="">Federación</option>
                                    {clubes.map(c => (
                                        <option key={c.id} value={c.id}>{c.nombre}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>

                    <div className="form-section">
                        <h4>Cobro de Inscripción al Evento</h4>
                        <div className="form-row">
                            <div className="form-group">
                                <label htmlFor="evento-precio-base">Costo de inscripción por atleta ($)</label>
                                <input
                                    id="evento-precio-base"
                                    type="number"
                                    min="0"
                                    max="100000000"
                                    step="0.01"
                                    required
                                    value={initialData.precioBase ?? ''}
                                    onChange={(e) => onChange('precioBase', e.target.value)}
                                    placeholder="Ej: 15000"
                                />
                                <small style={{ display: 'block', opacity: 0.7 }}>
                                    Se cobra una sola vez por atleta, sin importar cuántas pruebas dispute. Ingresá 0 si el evento es gratuito.
                                    {isEditing && ' Los cambios se aplican a los cobros pendientes.'}
                                </small>
                            </div>
                            <div className="form-group">
                                <label htmlFor="evento-fecha-limite-pago">Fecha límite de pago</label>
                                <input
                                    id="evento-fecha-limite-pago"
                                    type="date"
                                    value={initialData.fechaLimitePago || initialData.fechaFin || initialData.fecha || ''}
                                    onChange={(e) => onChange('fechaLimitePago', e.target.value)}
                                />
                                <small style={{ display: 'block', opacity: 0.7 }}>
                                    {initialData.fechaLimitePago
                                        ? 'Fecha personalizada para abonar la inscripción.'
                                        : 'Por defecto, hasta el último día del evento.'}
                                </small>
                                {initialData.fechaLimitePago && (
                                    <button
                                        type="button"
                                        className="btn-admin-secondary"
                                        style={{ marginTop: '0.4rem', alignSelf: 'flex-start' }}
                                        onClick={() => onChange('fechaLimitePago', '')}
                                    >
                                        Usar último día del evento
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="form-section">
                        <h4>Estado y Reglas Básicas</h4>
                        <div className="form-group">
                            <label>Estado del Evento</label>
                            <select 
                                value={initialData.estado} 
                                onChange={(e) => onChange('estado', e.target.value)}
                            >
                                <option value="Programada">Programada</option>
                                <option value="EnCurso">En Curso</option>
                                <option value="Finalizado">Finalizado</option>
                                <option value="Cancelado">Cancelado</option>
                            </select>
                        </div>
                        <div className="form-group">
                            <label>Fin de Inscripciones</label>
                            <input
                                type="datetime-local"
                                value={initialData.fechaFinInscripciones || ''}
                                onChange={(e) => onChange('fechaFinInscripciones', e.target.value)}
                            />
                            <small style={{ opacity: 0.7 }}>
                                Pasada esta fecha y hora los clubes no pueden inscribir ni dar de baja.
                            </small>
                        </div>
                        <div className="form-group">
                            <label>Límite cambios delegados</label>
                            <input
                                type="datetime-local"
                                value={initialData.fechaLimiteCambiosDelegados || ''}
                                onChange={(e) => onChange('fechaLimiteCambiosDelegados', e.target.value)}
                            />
                            <small style={{ opacity: 0.7 }}>
                                Hasta esta fecha/hora el club / link mágico puede corregir tripulaciones. Si vacío, usa fin de inscripciones.
                            </small>
                        </div>
                        <div className="form-group">
                            <label className="checkbox-label">
                                <input
                                    type="checkbox"
                                    checked={initialData.cambiosDelegadosHabilitados ?? true}
                                    onChange={(e) => onChange('cambiosDelegadosHabilitados', e.target.checked)}
                                />
                                {' '}Cambios pre-delegados habilitados
                            </label>
                        </div>
                        
                        <div className="form-rules-container glass-effect mt-md">
                            <h4>{isMaraton ? 'Reglas de Inscripción (Maratón)' : 'Reglas Técnicas Federativas'}</h4>
                            <div className="rules-grid">
                                {!isMaraton && (
                                    <>
                                        <label className="checkbox-label rule-card">
                                            <input 
                                                type="checkbox" 
                                                checked={initialData.restringirSoloCategoriaPropia} 
                                                onChange={(e) => onChange('restringirSoloCategoriaPropia', e.target.checked)} 
                                            />
                                            <div className="rule-info">
                                                <strong>Solo permitir categoría propia</strong>
                                            </div>
                                        </label>
                                        <label className="checkbox-label rule-card">
                                            <input 
                                                type="checkbox" 
                                                checked={initialData.permitirMasterBajarASenior} 
                                                onChange={(e) => onChange('permitirMasterBajarASenior', e.target.checked)} 
                                            />
                                            <div className="rule-info">
                                                <strong>Permitir Master en Senior</strong>
                                            </div>
                                        </label>
                                        <label className="checkbox-label rule-card">
                                            <input 
                                                type="checkbox" 
                                                checked={initialData.limitacionBotesAB} 
                                                onChange={(e) => onChange('limitacionBotesAB', e.target.checked)} 
                                            />
                                            <div className="rule-info">
                                                <strong>Límite Botes A/B por Club</strong>
                                            </div>
                                        </label>
                                        <label className="checkbox-label rule-card">
                                            <input
                                                type="checkbox"
                                                checked={initialData.permitirMezclarCategorias}
                                                onChange={(e) => onChange('permitirMezclarCategorias', e.target.checked)}
                                            />
                                            <div className="rule-info">
                                                <strong>Mezclar categorías (Todas)</strong>
                                                <span style={{ display: 'block', fontSize: '0.75rem', opacity: 0.75, marginTop: 2 }}>
                                                    En pruebas podés elegir “Todas las categorías”: solo filtra por sexo y bote.
                                                </span>
                                            </div>
                                        </label>
                                    </>
                                )}
                                <label className="checkbox-label rule-card">
                                    <input 
                                        type="checkbox" 
                                        checked={initialData.permitirSub23EnSenior} 
                                        onChange={(e) => onChange('permitirSub23EnSenior', e.target.checked)} 
                                    />
                                    <div className="rule-info">
                                        <strong>Permitir Sub23 en Senior</strong>
                                        {isMaraton && (
                                            <span style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                                                Los Sub-23 podrán inscribirse en pruebas Senior y figurarán como Senior en resultados.
                                            </span>
                                        )}
                                    </div>
                                </label>
                            </div>
                        </div>
                    </div>

                    <div className="form-section">
                        <h4>Configuración de Cronograma Inteligente</h4>
                        <div
                            className="form-row"
                            style={{ gridTemplateColumns: isMaraton ? 'repeat(3, 1fr)' : 'repeat(4, 1fr)' }}
                        >
                            <div className="form-group">
                                <label>Hora de Inicio</label>
                                <input 
                                    type="time" 
                                    value={initialData.horaInicioEvento} 
                                    onChange={(e) => onChange('horaInicioEvento', e.target.value)} 
                                />
                            </div>
                            <div className="form-group">
                                <label>Hora de Fin</label>
                                <input
                                    type="time"
                                    value={initialData.horaFinEvento || '18:00'}
                                    onChange={(e) => onChange('horaFinEvento', e.target.value)}
                                />
                            </div>
                            {!isMaraton && (
                                <div className="form-group">
                                    <label>Carriles</label>
                                    <select 
                                        value={initialData.carrilesDisponibles} 
                                        onChange={(e) => onChange('carrilesDisponibles', parseInt(e.target.value))}
                                    >
                                        <option value={8}>8 Carriles</option>
                                        <option value={9}>9 Carriles</option>
                                    </select>
                                </div>
                            )}
                            <div className="form-group">
                                <label>Huso Horario (Sede)</label>
                                <select 
                                    value={initialData.timeZoneId || 'America/Argentina/Buenos_Aires'} 
                                    onChange={(e) => onChange('timeZoneId', e.target.value)}
                                    className="admin-select"
                                >
                                    <option value="America/Argentina/Buenos_Aires">Argentina (UTC-3)</option>
                                    <option value="America/Montevideo">Uruguay (UTC-3)</option>
                                    <option value="America/Santiago">Chile (UTC-4)</option>
                                    <option value="America/Bogota">Colombia / Ecuador (UTC-5)</option>
                                    <option value="America/Lima">Perú (UTC-5)</option>
                                    <option value="America/Asuncion">Paraguay (UTC-4)</option>
                                    <option value="America/Mexico_City">México (UTC-6)</option>
                                    <option value="Europe/Madrid">España (UTC+1)</option>
                                </select>
                            </div>
                        </div>

                        {!isMaraton && (
                            <>
                                <div className="form-group">
                                    <label>Escenario de Cronograma (Presets)</label>
                                    <div className="scenarios-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.8rem', marginTop: '0.5rem' }}>
                                        <button 
                                            type="button"
                                            className={`btn-scenario glass-effect ${initialData.perfilTiempo === 'Caso1' ? 'active' : ''}`}
                                            onClick={() => {
                                                onChange('perfilTiempo', 'Caso1');
                                                onChange('gapEntrePruebas', 7);
                                                onChange('sinReceso', true);
                                                onChange('horaFinReceso', '14:00');
                                                onChange('horaFinEvento', '14:00');
                                            }}
                                            style={{ padding: '0.8rem', borderRadius: '12px', border: '1px solid var(--color-border)', cursor: 'pointer', textAlign: 'left', background: initialData.perfilTiempo === 'Caso1' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.03)', color: 'white' }}
                                        >
                                            <div style={{ fontWeight: 'bold', fontSize: '0.9rem', color: 'var(--color-primary)' }}>Caso 1: Intensivo</div>
                                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Terminar ~14:00hs. Sin receso. Gap corto.</div>
                                        </button>
                                        <button 
                                            type="button"
                                            className={`btn-scenario glass-effect ${initialData.perfilTiempo === 'Caso2' ? 'active' : ''}`}
                                            onClick={() => {
                                                onChange('perfilTiempo', 'Caso2');
                                                onChange('gapEntrePruebas', 10);
                                                onChange('sinReceso', true);
                                                onChange('horaFinEvento', '17:30');
                                            }}
                                            style={{ padding: '0.8rem', borderRadius: '12px', border: '1px solid var(--color-border)', cursor: 'pointer', textAlign: 'left', background: initialData.perfilTiempo === 'Caso2' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.03)', color: 'white' }}
                                        >
                                            <div style={{ fontWeight: 'bold', fontSize: '0.9rem', color: 'var(--color-primary)' }}>Caso 2: Jornada Corrida</div>
                                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Hasta 17:30hs. Sin receso. Gap 10'.</div>
                                        </button>
                                        <button 
                                            type="button"
                                            className={`btn-scenario glass-effect ${initialData.perfilTiempo === 'Caso3' ? 'active' : ''}`}
                                            onClick={() => {
                                                onChange('perfilTiempo', 'Caso3');
                                                onChange('gapEntrePruebas', 10);
                                                onChange('sinReceso', false);
                                                onChange('horaInicioReceso', '13:00');
                                                onChange('horaFinReceso', '14:00');
                                                onChange('horaFinEvento', '16:30');
                                            }}
                                            style={{ padding: '0.8rem', borderRadius: '12px', border: '1px solid var(--color-border)', cursor: 'pointer', textAlign: 'left', background: initialData.perfilTiempo === 'Caso3' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.03)', color: 'white' }}
                                        >
                                            <div style={{ fontWeight: 'bold', fontSize: '0.9rem', color: 'var(--color-primary)' }}>Caso 3: Con Receso</div>
                                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Hasta 16:30hs. Con almuerzo (13-14hs).</div>
                                        </button>
                                        <button 
                                            type="button"
                                            className={`btn-scenario glass-effect ${initialData.perfilTiempo === 'Personalizado' ? 'active' : ''}`}
                                            onClick={() => onChange('perfilTiempo', 'Personalizado')}
                                            style={{ padding: '0.8rem', borderRadius: '12px', border: '1px solid var(--color-border)', cursor: 'pointer', textAlign: 'left', background: initialData.perfilTiempo === 'Personalizado' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.03)', color: 'white' }}
                                        >
                                            <div style={{ fontWeight: 'bold', fontSize: '0.9rem', color: 'var(--color-primary)' }}>Caso 4: Gaps a medida</div>
                                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Elegís gaps y recesos; el sistema sigue reubicando.</div>
                                        </button>
                                        <button
                                            type="button"
                                            className={`btn-scenario glass-effect ${initialData.perfilTiempo === 'ManualLibre' ? 'active' : ''}`}
                                            onClick={() => {
                                                onChange('perfilTiempo', 'ManualLibre');
                                                onChange('usarGapVariable', false);
                                            }}
                                            style={{
                                                padding: '0.8rem',
                                                borderRadius: '12px',
                                                border: '1px solid var(--color-border)',
                                                cursor: 'pointer',
                                                textAlign: 'left',
                                                background: initialData.perfilTiempo === 'ManualLibre' ? 'rgba(245, 158, 11, 0.22)' : 'rgba(255,255,255,0.03)',
                                                color: 'white',
                                                gridColumn: '1 / -1',
                                            }}
                                        >
                                            <div style={{ fontWeight: 'bold', fontSize: '0.9rem', color: '#fbbf24' }}>Caso 5: Todo Manual</div>
                                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                                                Vos fijás la hora de cada prueba. El sistema no reubica ni aplasta horarios.
                                            </div>
                                        </button>
                                    </div>
                                    {initialData.perfilTiempo === 'ManualLibre' && (
                                        <div style={{
                                            marginTop: '0.75rem',
                                            padding: '0.75rem 0.9rem',
                                            borderRadius: '10px',
                                            border: '1px solid rgba(245, 158, 11, 0.35)',
                                            background: 'rgba(245, 158, 11, 0.08)',
                                            color: '#fcd34d',
                                            fontSize: '0.8rem',
                                            lineHeight: 1.4,
                                        }}>
                                            En Configurar Pruebas cargá la hora exacta de cada prueba. Al sortear heats o ver el programa, se respeta ese horario (sin pateo automático).
                                        </div>
                                    )}
                                </div>

                                {initialData.perfilTiempo !== 'ManualLibre' && (
                                <div className="form-row" style={{ alignItems: 'flex-end' }}>
                                    <div className="form-group">
                                        <label>Pausa entre Largadas (Minutos)</label>
                                        <select 
                                            value={initialData.gapEntrePruebas} 
                                            onChange={(e) => onChange('gapEntrePruebas', parseInt(e.target.value))}
                                            className="admin-select"
                                        >
                                            <option value={5}>Cada 5 min (Muy rápido)</option>
                                            <option value={7}>Cada 7 min (Optimizado)</option>
                                            <option value={8}>Cada 8 min (Ágil)</option>
                                            <option value={10}>Cada 10 min (Estándar)</option>
                                            <option value={12}>Cada 12 min (Holgado)</option>
                                            <option value={15}>Cada 15 min (Lento)</option>
                                        </select>
                                    </div>
                                    <div className="form-group">
                                        <label>Descanso mín. atleta (min)</label>
                                        <input
                                            type="number"
                                            className="admin-input"
                                            min={10}
                                            max={180}
                                            step={5}
                                            value={initialData.gapRecuperacionMinutos ?? 40}
                                            onChange={(e) => {
                                                const n = parseInt(e.target.value, 10);
                                                onChange('gapRecuperacionMinutos', Number.isFinite(n) ? n : 40);
                                            }}
                                            title="Tiempo mínimo entre pruebas distintas de la misma categoría y sexo (ej. semi K1 → K2)"
                                        />
                                        <small style={{ display: 'block', marginTop: '0.35rem', color: 'var(--color-text-muted)', fontSize: '0.75rem', lineHeight: 1.35 }}>
                                            Por defecto 40&apos;. Evita que un atleta corra otra prueba (otro bote) de la misma categoría/sexo antes de ese tiempo.
                                        </small>
                                    </div>
                                    <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', justifyContent: 'center' }}>
                                        <label
                                            className="checkbox-label"
                                            style={{
                                                marginBottom: '0px',
                                                opacity: initialData.perfilTiempo !== 'Personalizado' ? 0.55 : 1,
                                                cursor: initialData.perfilTiempo !== 'Personalizado' ? 'not-allowed' : 'pointer',
                                            }}
                                            title={
                                                initialData.perfilTiempo === 'Caso3'
                                                    ? 'Caso 3 incluye receso de almuerzo. Usá Caso 4 para eliminarlo.'
                                                    : initialData.perfilTiempo === 'Caso1' || initialData.perfilTiempo === 'Caso2'
                                                        ? 'Este caso ya elimina el receso. Usá Caso 4 para cambiarlo.'
                                                        : undefined
                                            }
                                        >
                                            <input 
                                                type="checkbox" 
                                                checked={initialData.sinReceso} 
                                                disabled={initialData.perfilTiempo !== 'Personalizado'}
                                                onChange={(e) => onChange('sinReceso', e.target.checked)} 
                                            />
                                            <strong>Eliminar Receso de Almuerzo</strong>
                                        </label>
                                        <label className="checkbox-label" style={{ marginBottom: '0px' }}>
                                            <input 
                                                type="checkbox" 
                                                checked={initialData.usarGapVariable} 
                                                onChange={(e) => onChange('usarGapVariable', e.target.checked)} 
                                            />
                                            <strong style={{ color: 'var(--color-primary)' }}>Ajustar gap de largada según distancia (variable)</strong>
                                        </label>
                                    </div>
                                </div>
                                )}

                                {initialData.perfilTiempo !== 'ManualLibre' && !initialData.sinReceso && (
                                    <div className="form-row fade-in">
                                        <div className="form-group">
                                            <label>Inicio Receso</label>
                                            <input 
                                                type="time" 
                                                value={initialData.horaInicioReceso} 
                                                onChange={(e) => onChange('horaInicioReceso', e.target.value)} 
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>Fin Receso</label>
                                            <input 
                                                type="time" 
                                                value={initialData.horaFinReceso} 
                                                onChange={(e) => onChange('horaFinReceso', e.target.value)} 
                                            />
                                        </div>
                                    </div>
                                )}

                                <div className="form-rules-container glass-effect mt-md">
                                    <h4>Optimización de Series</h4>
                                    <div className="rules-grid">
                                        <label
                                            className="checkbox-label rule-card"
                                            style={{ opacity: 0.45, cursor: 'not-allowed', pointerEvents: 'none' }}
                                            title="En construcción"
                                        >
                                            <input 
                                                type="checkbox" 
                                                checked={false}
                                                disabled
                                                readOnly
                                            />
                                            <div className="rule-info">
                                                <strong style={{ color: '#64748b' }}>
                                                    Permitir Sugerencia de Series Combinadas{' '}
                                                    <span style={{ fontWeight: 400, fontStyle: 'italic', fontSize: '0.85em' }}>
                                                        (en construcción)
                                                    </span>
                                                </strong>
                                            </div>
                                        </label>
                                    </div>
                                </div>
                            </>
                        )}

                    <div className="form-section full-width">
                        <h4 style={{ color: 'var(--color-primary)', borderBottom: '1px solid var(--color-primary-light)', paddingBottom: '0.5rem', marginBottom: '1.5rem' }}>
                            Configuración de Opciones Habilitadas (Programa)
                        </h4>
                        <p style={{ fontSize: '0.85rem', color: '#94a3b8', marginBottom: '1.5rem' }}>
                            {isMaraton
                                ? 'Maratón: solo distancias desde 1000 m y categorías Cadete en adelante.'
                                : 'Velocidad: distancias hasta 6000 m (las superiores son solo Maratón).'}
                        </p>

                        <div className="habilitaciones-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '2rem' }}>
                            <div className="habilitacion-group glass-effect" style={{ padding: '1.2rem', borderRadius: '12px' }}>
                                <h5 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>📏 Distancias</h5>
                                <div className="checkbox-scroll-list" style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                    {distanciasVisibles.map(d => {
                                        const ids = initialData.distanciasHabilitadas ? initialData.distanciasHabilitadas.split(',').filter(Boolean) : [];
                                        const isChecked = ids.includes(d.id.toString());
                                        const label = DISTANCIA_NAMES[d.id] || `${d.distanciaRegata}m`;
                                        return (
                                            <label key={d.id} className="checkbox-label" style={{ fontSize: '0.9rem' }}>
                                                <input 
                                                    type="checkbox" 
                                                    checked={isChecked}
                                                    onChange={(e) => {
                                                        let newIds = e.target.checked 
                                                            ? [...ids, d.id.toString()]
                                                            : ids.filter(id => id !== d.id.toString());
                                                        onChange('distanciasHabilitadas', newIds.join(','));
                                                    }}
                                                />
                                                {label}
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="habilitacion-group glass-effect" style={{ padding: '1.2rem', borderRadius: '12px' }}>
                                <h5 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>👥 Categorías</h5>
                                <div className="checkbox-scroll-list" style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                    {categoriasVisibles.map(c => {
                                        const ids = initialData.categoriasHabilitadas ? initialData.categoriasHabilitadas.split(',').filter(Boolean) : [];
                                        const isChecked = ids.includes(c.id.toString());
                                        return (
                                            <label key={c.id} className="checkbox-label" style={{ fontSize: '0.9rem' }}>
                                                <input 
                                                    type="checkbox" 
                                                    checked={isChecked}
                                                    onChange={(e) => {
                                                        let newIds = e.target.checked 
                                                            ? [...ids, c.id.toString()]
                                                            : ids.filter(id => id !== c.id.toString());
                                                        onChange('categoriasHabilitadas', newIds.join(','));
                                                    }}
                                                />
                                                {c.nombre}
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="habilitacion-group glass-effect" style={{ padding: '1.2rem', borderRadius: '12px' }}>
                                <h5 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>🚣 Botes</h5>
                                <div className="checkbox-scroll-list" style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                    {allBotes.map(b => {
                                        const ids = initialData.botesHabilitados ? initialData.botesHabilitados.split(',').filter(Boolean) : [];
                                        const isChecked = ids.includes(b.id.toString());
                                        const label = BOTE_NAMES[b.id] || b.tipo;
                                        return (
                                            <label key={b.id} className="checkbox-label" style={{ fontSize: '0.9rem' }}>
                                                <input 
                                                    type="checkbox" 
                                                    checked={isChecked}
                                                    onChange={(e) => {
                                                        let newIds = e.target.checked 
                                                            ? [...ids, b.id.toString()]
                                                            : ids.filter(id => id !== b.id.toString());
                                                        onChange('botesHabilitados', newIds.join(','));
                                                    }}
                                                />
                                                {label}
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                    <div className="form-footer-actions">
                        <button type="button" className="btn-admin-secondary" onClick={onCancel}>Cancelar</button>
                        <button type="submit" className="btn-admin-primary" disabled={saving}>
                            <Save size={18} /> {saving ? 'Guardando...' : (isEditing ? 'Actualizar Evento' : 'Crear Evento')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};


export default EventForm;
