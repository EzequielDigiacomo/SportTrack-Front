import { useState, useEffect, useRef, useCallback } from 'react';
import api from '../services/api';

const TIPO_PERSONA_LABELS = {
    AtletaFederacion: 'Atleta',
    EntrenadorFederacion: 'Entrenador',
    TutorFederacion: 'Tutor',
    DelegadoFederacionClub: 'Delegado',
};

export const normalizeDocumento = (value) =>
    String(value ?? '')
        .replace(/[\s.\-/]/g, '')
        .trim();

const getPersonaId = (persona) =>
    persona?.participanteId ??
    persona?.ParticipanteId ??
    persona?.idPersona ??
    persona?.IdPersona ??
    persona?.id ??
    persona?.Id ??
    null;

const buildDuplicateMessage = (persona) => {
    const nombreCompleto = (
        persona?.nombreCompleto ||
        persona?.NombreCompleto ||
        [persona?.nombre || persona?.Nombre, persona?.apellido || persona?.Apellido]
            .filter(Boolean)
            .join(' ')
    ).trim();

    const tipoRaw = persona?.tipoPersona || persona?.TipoPersona || '';
    const tipoLabel = TIPO_PERSONA_LABELS[tipoRaw] || '';

    if (tipoRaw === 'AtletaFederacion') {
        return nombreCompleto
            ? `Este documento ya está registrado como atleta (${nombreCompleto}).`
            : 'Este documento ya está registrado como atleta.';
    }

    if (nombreCompleto && tipoLabel) {
        return `Este documento ya está registrado (${nombreCompleto} — ${tipoLabel}).`;
    }
    if (nombreCompleto) {
        return `Este documento ya está registrado (${nombreCompleto}).`;
    }
    return 'Este documento ya está registrado en el sistema.';
};

const IDLE_STATE = {
    status: 'idle', // 'idle' | 'checking' | 'available' | 'duplicate' | 'blocked' | 'own' | 'error'
    person: null,
    message: '',
    checkedDoc: '',
};

/**
 * Verifica en vivo (con debounce) si un documento ya existe en el sistema
 * mediante GET /Persona/documento/{documento}.
 */
export default function useDocumentoCheck(
    documento,
    { excludeId = null, minLength = 6, debounceMs = 400, enabled = true } = {}
) {
    const [state, setState] = useState(IDLE_STATE);
    const requestIdRef = useRef(0);
    const timerRef = useRef(null);
    const lastResolvedRef = useRef({ doc: '', excludeId: null, result: null });

    const runLookup = useCallback(
        async (rawDoc) => {
            const normalized = normalizeDocumento(rawDoc);
            const normalizedExclude = excludeId != null && excludeId !== '' ? Number(excludeId) : null;

            if (!enabled || normalized.length < minLength) {
                requestIdRef.current += 1;
                lastResolvedRef.current = { doc: '', excludeId: normalizedExclude, result: null };
                setState(IDLE_STATE);
                return IDLE_STATE;
            }

            if (
                lastResolvedRef.current.doc === normalized &&
                lastResolvedRef.current.excludeId === normalizedExclude &&
                lastResolvedRef.current.result &&
                lastResolvedRef.current.result.status !== 'error'
            ) {
                return lastResolvedRef.current.result;
            }

            const currentReqId = ++requestIdRef.current;
            setState((prev) => ({
                ...prev,
                status: 'checking',
                message: 'Verificando documento...',
                checkedDoc: normalized,
            }));

            try {
                const response = await api.get(
                    `/Persona/documento/${encodeURIComponent(normalized)}`,
                    { silent: true }
                );

                if (requestIdRef.current !== currentReqId) {
                    return null;
                }

                const persona =
                    response?.status === 204 || !response?.data || typeof response.data !== 'object'
                        ? null
                        : response.data;

                let nextState;
                if (!persona) {
                    nextState = {
                        status: 'available',
                        person: null,
                        message: 'Documento disponible',
                        checkedDoc: normalized,
                    };
                } else {
                    const foundId = getPersonaId(persona);
                    if (normalizedExclude != null && foundId != null && Number(foundId) === normalizedExclude) {
                        nextState = {
                            status: 'own',
                            person: persona,
                            message: '',
                            checkedDoc: normalized,
                        };
                    } else {
                        nextState = {
                            status: 'duplicate',
                            person: persona,
                            message: buildDuplicateMessage(persona),
                            checkedDoc: normalized,
                        };
                    }
                }

                lastResolvedRef.current = { doc: normalized, excludeId: normalizedExclude, result: nextState };
                setState(nextState);
                return nextState;
            } catch (err) {
                if (requestIdRef.current !== currentReqId) {
                    return null;
                }

                const rawMsg = err?.data?.message || err?.message || '';
                const isBlocked =
                    err?.status === 404 ||
                    /no está disponible|no esta disponible/i.test(rawMsg);

                const nextState = isBlocked
                    ? {
                        status: 'blocked',
                        person: null,
                        message: 'Este documento no está disponible para registrar un atleta.',
                        checkedDoc: normalized,
                    }
                    : {
                        status: 'error',
                        person: null,
                        message: 'No se pudo verificar el documento en este momento.',
                        checkedDoc: normalized,
                    };

                if (isBlocked) {
                    lastResolvedRef.current = { doc: normalized, excludeId: normalizedExclude, result: nextState };
                }
                setState(nextState);
                return nextState;
            }
        },
        [excludeId, minLength, enabled]
    );

    useEffect(() => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }

        const normalized = normalizeDocumento(documento);
        const normalizedExclude = excludeId != null && excludeId !== '' ? Number(excludeId) : null;

        if (!enabled || normalized.length < minLength) {
            requestIdRef.current += 1;
            lastResolvedRef.current = { doc: '', excludeId: normalizedExclude, result: null };
            setState(IDLE_STATE);
            return undefined;
        }

        if (
            lastResolvedRef.current.doc === normalized &&
            lastResolvedRef.current.excludeId === normalizedExclude &&
            lastResolvedRef.current.result &&
            lastResolvedRef.current.result.status !== 'error'
        ) {
            setState(lastResolvedRef.current.result);
            return undefined;
        }

        setState({
            status: 'checking',
            person: null,
            message: 'Verificando documento...',
            checkedDoc: normalized,
        });

        timerRef.current = setTimeout(() => {
            timerRef.current = null;
            runLookup(normalized);
        }, debounceMs);

        return () => {
            if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
            }
        };
    }, [documento, excludeId, minLength, debounceMs, enabled, runLookup]);

    const verifyNow = useCallback(
        async (docOverride) => {
            if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
            }
            const target = docOverride !== undefined ? docOverride : documento;
            return runLookup(target);
        },
        [documento, runLookup]
    );

    return {
        ...state,
        isChecking: state.status === 'checking',
        isAvailable: state.status === 'available',
        isDuplicate: state.status === 'duplicate',
        isBlocked: state.status === 'blocked',
        isTaken: state.status === 'duplicate' || state.status === 'blocked',
        verifyNow,
    };
}
