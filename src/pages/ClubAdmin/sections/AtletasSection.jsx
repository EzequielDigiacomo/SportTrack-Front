import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, ArrowLeft } from 'lucide-react';
import AtletaService from '../../../services/AtletaService';
import { useAuth } from '../../../context/AuthContext';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import SearchBox from '../../../components/Common/SearchBox';
import AtletaGrid from '../../Super/sections/AtletaGrid';
import AtletaForm from '../../Super/sections/AtletaForm';
import { useAlert } from '../../../hooks/useAlert';
import { matchesSearch } from '../../../utils/authHelpers';
import { getUserFacingError } from '../../../utils/userFacingError';
import '../../../components/SharedSections/AdminSections.css';
import './Sections.css';

import Skeleton from '../../../components/Common/Skeleton';

const AtletaSkeleton = () => (
    <div className="admin-table-wrapper glass-effect" style={{ padding: '1rem' }}>
        {[...Array(5)].map((_, i) => (
            <div key={i} style={{ display: 'flex', gap: '1rem', padding: '1rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <Skeleton width="150px" height="20px" variant="rounded" />
                <Skeleton width="100px" height="20px" variant="rounded" />
                <Skeleton width="120px" height="20px" variant="rounded" />
                <Skeleton width="80px" height="20px" variant="rounded" />
                <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.5rem' }}>
                    <Skeleton width="30px" height="30px" variant="circle" />
                    <Skeleton width="30px" height="30px" variant="circle" />
                </div>
            </div>
        ))}
    </div>
);

const AtletasSection = ({ pagoAfiliacionAlDia = true }) => {
    const navigate = useNavigate();
    const [atletas, setAtletas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [view, setView] = useState('lista'); // 'lista', 'crear', 'editar'
    const [selectedAtleta, setSelectedAtleta] = useState(null);
    const [form, setForm] = useState({
        nombre: '',
        apellido: '',
        dni: '',
        email: '',
        fechaNacimiento: '',
        sexoId: 1,
        pais: '',
        estadoPago: 1,
    });

    const [searchTerm, setSearchTerm] = useState('');
    const [sortConfig, setSortConfig] = useState({ key: 'apellido', direction: 'asc' });
    const { user } = useAuth();
    const { alert: msg, showAlert } = useAlert();
    const [saving, setSaving] = useState(false);
    const [deleteConfirm, setDeleteConfirm] = useState({ show: false, id: null });

    const [currentPage, setCurrentPage] = useState(1);
    const rowsPerPage = 9;

    useEffect(() => {
        loadAtletas();
    }, [user?.clubId, user?.ClubId]);

    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm]);

    const loadAtletas = async () => {
        const clubId = user?.clubId ?? user?.ClubId;
        if (!clubId) return setLoading(false);
        try {
            setLoading(true);
            const data = await AtletaService.getByClub(clubId);
            setAtletas(Array.isArray(data) ? data : []);
        } catch (error) {
            showAlert('error', 'Error al cargar atletas');
        } finally {
            setLoading(false);
        }
    };
 
    const requestSort = (key) => {
        let direction = 'asc';
        if (sortConfig.key === key && sortConfig.direction === 'asc') direction = 'desc';
        setSortConfig({ key, direction });
    };

    const handleOpenCrear = () => {
        setForm({ nombre: '', apellido: '', dni: '', email: '', fechaNacimiento: '', sexoId: 1, pais: '', estadoPago: 1 });
        setView('crear');
    };

    const handleOpenEditar = (atleta) => {
        setSelectedAtleta(atleta);
        setForm({
            nombre: atleta.nombre || '',
            apellido: atleta.apellido || '',
            dni: atleta.dni || '',
            email: atleta.email || '',
            fechaNacimiento: atleta.fechaNacimiento ? atleta.fechaNacimiento.substring(0, 10) : '',
            sexoId: atleta.sexoId || 1,
            pais: atleta.pais || '',
            estadoPago: atleta.estadoPago ?? 1,
        });
        setView('editar');
    };

    const handleFieldChange = (name, value) => {
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!user?.clubId) {
            showAlert('error', 'Tu usuario no tiene un club asignado.');
            return;
        }

        if (!pagoAfiliacionAlDia && view !== 'editar') {
            showAlert('error', 'El registro de nuevos atletas está suspendido por afiliación anual de club vencida.');
            return;
        }

        setSaving(true);
        try {
            if (view === 'editar') {
                await AtletaService.update(selectedAtleta.id, { ...form, clubId: user.clubId });
                showAlert('success', 'Atleta actualizado correctamente');
            } else {
                await AtletaService.create({ ...form, clubId: user.clubId });
                showAlert('success', 'Atleta registrado exitosamente');
            }
            setView('lista');
            loadAtletas();
        } catch (error) {
            showAlert('error', getUserFacingError(error, 'No se pudo guardar el atleta.'));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (id) => {
        setDeleteConfirm({ show: true, id });
    };

    const confirmDelete = async () => {
        if (!deleteConfirm.id) return;
        setSaving(true);
        try {
            await AtletaService.delete(deleteConfirm.id);
            showAlert('success', 'Atleta eliminado');
            setDeleteConfirm({ show: false, id: null });
            loadAtletas();
        } catch (error) {
            showAlert('error', 'Error al eliminar');
        } finally {
            setSaving(false);
        }
    };

    const filteredAtletas = atletas
        .filter((atleta) =>
            matchesSearch(
                searchTerm,
                atleta.nombre ?? atleta.Nombre,
                atleta.apellido ?? atleta.Apellido,
                atleta.dni ?? atleta.Dni ?? atleta.documento ?? atleta.Documento,
                atleta.categoriaNombre ?? atleta.CategoriaNombre,
            )
        )
        .sort((a, b) => {
            const key = sortConfig.key;
            const aVal = a[key] ?? a[key?.charAt(0)?.toUpperCase() + key?.slice(1)] ?? '';
            const bVal = b[key] ?? b[key?.charAt(0)?.toUpperCase() + key?.slice(1)] ?? '';
            if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });

    const totalPages = Math.ceil(filteredAtletas.length / rowsPerPage);
    const displayedAtletas = filteredAtletas.slice(
        (currentPage - 1) * rowsPerPage,
        currentPage * rowsPerPage
    );

    return (
        <div className="admin-section-container fade-in">
            {msg && <div className={`alert-msg ${msg.type} fade-in`}>{msg.text}</div>}

            <div className="section-header-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
                    {view !== 'lista' && (
                        <button 
                            className="btn-admin-secondary" 
                            onClick={() => setView('lista')}
                            title="Volver"
                            style={{ padding: '0', width: '42px', height: '42px', borderRadius: '50%', flexShrink: 0 }}
                        >
                            <ArrowLeft size={20} />
                        </button>
                    )}
                    <h1 style={{ margin: 0 }}>Mis Atletas</h1>
                </div>
                {view === 'lista' && (
                    <button 
                        className="btn-admin-primary" 
                        onClick={pagoAfiliacionAlDia ? handleOpenCrear : undefined}
                        disabled={!pagoAfiliacionAlDia}
                        title={!pagoAfiliacionAlDia ? "Registro bloqueado por afiliación anual vencida" : "Nuevo Atleta"}
                        style={!pagoAfiliacionAlDia ? { 
                            opacity: 0.5, 
                            cursor: 'not-allowed', 
                            background: 'rgba(239, 68, 68, 0.2)',
                            color: '#EF4444',
                            borderColor: 'rgba(239, 68, 68, 0.4)',
                            boxShadow: 'none'
                        } : {}}
                    >
                        <UserPlus size={20} /> Nuevo Atleta
                    </button>
                )}
            </div>

            {view === 'lista' && (
                <div className="admin-filters-bar glass-effect mb-md">
                    <SearchBox 
                        placeholder="Buscar por nombre, DNI o categoría..." 
                        value={searchTerm}
                        onChange={setSearchTerm}
                    />
                </div>
            )}

            {view === 'lista' ? (
                loading ? <AtletaSkeleton /> : (
                    <>
                        <AtletaGrid 
                            atletas={displayedAtletas}
                            onEdit={handleOpenEditar}
                            onDelete={handleDelete}
                            sortConfig={sortConfig}
                            requestSort={requestSort}
                        />
                        {filteredAtletas.length > rowsPerPage && (
                            <div className="admin-pagination">
                                <button className="btn-pagination" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)}>Anterior</button>
                                <span className="pagination-info">Página <strong>{currentPage}</strong> de {totalPages}</span>
                                <button className="btn-pagination" disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)}>Siguiente</button>
                            </div>
                        )}
                    </>
                )
            ) : (
                <AtletaForm 
                    initialData={form}
                    saving={saving}
                    isEditing={view === 'editar'}
                    editingAtletaId={view === 'editar' ? selectedAtleta?.id : null}
                    onCancel={() => setView('lista')}
                    onSubmit={handleSubmit}
                    onChange={handleFieldChange}
                    hideClubSelect
                    showClubSelect={false}
                    fixedClubLabel={user?.clubNombre || user?.ClubNombre || 'Mi club'}
                />
            )}

            <ConfirmDialog 
                isOpen={deleteConfirm.show}
                onClose={() => setDeleteConfirm({ show: false, id: null })}
                onConfirm={confirmDelete}
                title="Eliminar Atleta"
                message="¿Estás seguro de eliminar este atleta?"
                type="danger"
                confirmText="Sí, Eliminar"
                loading={saving}
            />
        </div>
    );
};


export default AtletasSection;
