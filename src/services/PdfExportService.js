import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatRaceTime, isMeaningfulRaceTime } from '../utils/raceTimeUtils';
import { isExcludedFromRanking, normalizeEstadoCantoFromBackend } from '../utils/resultadosHelpers';
import { getPdfLogo, fitLogoDimensions } from '../utils/pdfLogoLoader';
import { parseLocalDate, sortByFechaHoraProgramada } from '../utils/dateUtils';
import { expandFasesMaratonByClasificacion } from '../components/SharedSections/maraton/maratonStartListUtils';

// ─── Lookup tables ────────────────────────────────────────────────────────────
const CATEGORIA_NAMES = {
    1: 'Pre-infantil (8-10 años)', 2: 'Infantil (11-12 años)', 3: 'Menor (13-14 años)',
    4: 'Cadete (15-16 años)', 5: 'Junior (17-18 años)', 6: 'Sub-23 (19-23 años)',
    7: 'Senior (24-39 años)', 8: 'Master A (40-49 años)', 9: 'Master B (50-59 años)',
    10: 'Master C (60+ años)'
};
const BOTE_NAMES     = { 1: 'K1', 2: 'K2', 3: 'K4', 4: 'C1', 5: 'C2', 6: 'C4' };
const DISTANCIA_NAMES = {
    1: '200m', 2: '350m', 3: '400m', 4: '450m', 5: '500m',
    6: '1000m', 7: '1500m', 8: '2000m', 9: '3000m', 10: '5000m',
    17: '6000m',
    11: '10000m', 12: '12000m', 13: '15000m', 14: '18000m', 15: '22000m', 16: '30000m'
};
const SEXO_NAMES = { 1: 'Masculino', 2: 'Femenino', 3: 'Mixto' };

/** Quita rangos de edad: "Cadete (15-16 años)" → "Cadete" */
const stripCategoryAges = (text) => String(text || '')
    .replace(/\s*\([^)]*años?\)/gi, '')
    .replace(/\s*\(\d+\s*[-–]\s*\d+[^)]*\)/g, '')
    .trim();

/** Parte segura para nombre de archivo (sin _ ni caracteres inválidos). */
const sanitizePdfFilePart = (text) => String(text || '')
    .replace(/[<>:"/\\|?*_\u0000-\u001f]/g, ' ')
    .replace(/\s*·\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Categorías cortas desde label de largada o lista explícita. */
const buildCategoriasForFilename = (categoriasLabel, largadaLabel) => {
    if (categoriasLabel) {
        return sanitizePdfFilePart(
            String(categoriasLabel)
                .split(/\s*\+\s*/)
                .map(stripCategoryAges)
                .filter(Boolean)
                .join(' + ')
        );
    }
    // Fallback: sacar categorías del label "10:45 · Cadete (15-16 años) + Junior … · K1/C1 · …"
    const raw = String(largadaLabel || '');
    const withoutTime = raw.replace(/^\d{1,2}:\d{2}\s*[·.]\s*/, '');
    const catChunk = withoutTime.split(/\s*[·.]\s*/)[0] || '';
    return sanitizePdfFilePart(
        catChunk
            .split(/\s*\+\s*/)
            .map(stripCategoryAges)
            .filter(Boolean)
            .join(' + ')
    );
};

const buildMaratonStartListFilename = (eventoNombre, categoriasLabel, largadaLabel, pdfKind) => {
    const parts = [
        sanitizePdfFilePart(eventoNombre || 'Evento'),
        buildCategoriasForFilename(categoriasLabel, largadaLabel),
        sanitizePdfFilePart(pdfKind || 'Grilla Completa'),
    ].filter(Boolean);
    return `${parts.join(' ')}.pdf`;
};

// ─── Formatters ───────────────────────────────────────────────────────────────

const getPruebaInfo = (faseOrPrueba) => {
    // Works with a fase object (from cronograma) or a plain prueba object
    const p = faseOrPrueba?.prueba?.prueba || faseOrPrueba?.prueba || faseOrPrueba;
    if (!p) return '';
    const cat  = CATEGORIA_NAMES[p.categoria?.id]   || p.categoria?.nombre  || '';
    const bot  = BOTE_NAMES[p.bote?.id]             || p.bote?.nombre       || '';
    const dist = DISTANCIA_NAMES[p.distancia?.id]   || (p.distancia?.metros ? `${p.distancia.metros}m` : '');
    const sex  = SEXO_NAMES[p.sexoId || p.sexo?.id] || p.sexoNombre         || '';
    return [cat, bot, dist, sex].filter(Boolean).join('  ·  ');
};

const getTimeStr = (fase) => {
    const val = fase?.fechaHoraProgramada;
    if (!val) return '--:--';
    const date = new Date(val);
    if (isNaN(date.getTime())) return '--:--';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

/** Día calendario del evento, igual que el formulario: no corre la fecha por zona horaria. */
const fechaCalendarioEvento = (fecha) => {
    const match = String(fecha || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[3]}/${match[2]}/${match[1]}`;
    const date = parseLocalDate(fecha);
    if (!date) return '';
    return date.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/** Fecha local de una largada ya programada. */
const fechaLocalFase = (fase) => {
    const val = fase?.fechaHoraProgramada || fase?.FechaHoraProgramada;
    if (!val) return '';
    const date = new Date(val);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const fechaCortaFase = (fase) => {
    const fecha = fechaLocalFase(fase);
    if (!fecha) return '--/--';
    const [, month, day] = fecha.split('-');
    return `${day}/${month}`;
};

const fechaLarga = (fechaIso) => {
    if (!fechaIso) return '';
    const [year, month, day] = fechaIso.split('-');
    return `${day}/${month}/${year}`;
};

const getSoloApellido = (nombreCompleto) => {
    if (!nombreCompleto) return "-";
    const parts = nombreCompleto.trim().split(' ');
    return parts[parts.length - 1];
};

const isBoteK4 = (fase) => {
    const p = fase?.prueba?.prueba || fase?.prueba || fase;
    if (!p) return false;
    const bote = p.bote;
    if (!bote) return false;
    if (bote.id === 3 || bote.id === 6) return true; // K4 or C4
    const name = bote.nombre || '';
    return name.toUpperCase().includes('4');
};

const getCrew = (r, fase) => {
    const mainName = r.participanteNombre;
    const trips = r.tripulantes || [];
    const names = trips.length > 0
        ? [mainName, ...trips.map(t => t.participanteNombreCompleto || t.participanteNombre)]
        : [mainName];

    if (isBoteK4(fase)) {
        return names.map(n => getSoloApellido(n)).join(' - ');
    } else {
        return names.join(' - ');
    }
};

// ─── Shared layout constants ──────────────────────────────────────────────────
const PW       = 210;   // A4 portrait width mm
const PH       = 297;   // A4 portrait height mm
const MARGIN   = 10;    // margen mínimo lateral
const BAND_H   = 24;    // top header band height (más alto)
const FOOTER_H = 5;     // bottom footer area
const TABLE_W  = 186;   // ancho de grilla (más grande, centrada)
const TABLE_MARGIN = (PW - TABLE_W) / 2;
const GRID_W   = TABLE_W;
const LOGO_MAX_H = 17;
const LOGO_MAX_W = 22;

const formatEventoFecha = (fecha, fechaFin) => {
    const s1 = fechaCalendarioEvento(fecha);
    if (!s1) return '';
    const s2 = fechaCalendarioEvento(fechaFin);
    if (s2 && s2 !== s1) return `${s1} — ${s2}`;
    return s1;
};

const normalizeEventoInfo = (eventoOrName) => {
    if (!eventoOrName || typeof eventoOrName === 'string') {
        return { nombre: eventoOrName || 'Evento', fechaLabel: '', organizador: '' };
    }
    const nombre = eventoOrName.nombre || eventoOrName.Nombre || 'Evento';
    const fecha = eventoOrName.fecha || eventoOrName.Fecha;
    const fechaFin = eventoOrName.fechaFin || eventoOrName.FechaFin;
    const organizador = eventoOrName.federacionNombre || eventoOrName.FederacionNombre
        || eventoOrName.clubNombre || eventoOrName.ClubNombre || '';
    return {
        nombre,
        fechaLabel: formatEventoFecha(fecha, fechaFin),
        organizador,
    };
};

// ─── Shared drawing helpers ───────────────────────────────────────────────────

/** Encabezado con logo, evento, fecha, organizador y paginación */
const drawBand = (doc, eventoInfo, subtitle, pageNum, totalPages, logo) => {
    doc.setFillColor(148, 148, 153);
    doc.rect(0, 0, PW, BAND_H, 'F');

    let textLeft = MARGIN + 4;

    if (logo?.dataUrl) {
        const { width: logoW, height: logoH } = fitLogoDimensions(logo, LOGO_MAX_H, LOGO_MAX_W);
        const logoX = MARGIN;
        const logoY = (BAND_H - logoH) / 2;
        doc.addImage(logo.dataUrl, 'PNG', logoX, logoY, logoW, logoH);
        textLeft = logoX + logoW + 5;
    }

    doc.setFontSize(10.5);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(28, 28, 32);
    doc.text(
        `${eventoInfo.nombre}${subtitle ? '  —  ' + subtitle : ''}`,
        textLeft,
        9.5,
        { maxWidth: PW - textLeft - MARGIN - 42 }
    );

    const metaParts = [];
    if (eventoInfo.fechaLabel) metaParts.push(`Fecha: ${eventoInfo.fechaLabel}`);
    if (eventoInfo.organizador) metaParts.push(`Organiza: ${eventoInfo.organizador}`);

    if (metaParts.length) {
        doc.setFontSize(7.2);
        doc.setFont(undefined, 'normal');
        doc.setTextColor(52, 52, 58);
        doc.text(metaParts.join('   ·   '), textLeft, 16, { maxWidth: PW - textLeft - MARGIN - 42 });
    }

    doc.setFontSize(6.5);
    doc.setTextColor(72, 72, 78);
    doc.text(
        `${new Date().toLocaleString('es-AR')}   ·   Pág. ${pageNum}/${totalPages}`,
        PW - MARGIN,
        10,
        { align: 'right' }
    );
};

/** Small footer text */
const drawFooter = (doc, eventoInfo) => {
    doc.setFontSize(6); doc.setTextColor(120, 120, 120); doc.setFont(undefined, 'normal');
    const org = eventoInfo.organizador ? `${eventoInfo.organizador} · ` : '';
    doc.text(`${org}${eventoInfo.nombre}`, PW / 2, PH - 2, { align: 'center' });
};

/** Dashed horizontal rule between stacked grids */
const drawSeparator = (doc, y) => {
    doc.setDrawColor(190, 190, 190); doc.setLineWidth(0.15);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.line(TABLE_MARGIN, y, PW - TABLE_MARGIN, y);
    doc.setLineDashPattern([], 0);
};

/** Two-line grid title block (bold line + gray sub-line + thin rule) */
const drawGridTitle = (doc, line1, line2, y) => {
    doc.setFontSize(8.5); doc.setFont(undefined, 'bold'); doc.setTextColor(0, 0, 0);
    doc.text(line1, TABLE_MARGIN, y + 4.5);
    doc.setFontSize(6.5); doc.setFont(undefined, 'normal'); doc.setTextColor(80, 80, 80);
    if (line2) doc.text(line2, TABLE_MARGIN, y + 9);
    doc.setDrawColor(80, 80, 80); doc.setLineWidth(0.25);
    doc.line(TABLE_MARGIN, y + 10.5, PW - TABLE_MARGIN, y + 10.5);
};

/** Shared autoTable styles for B&W printing */
const tableLayout = () => ({
    tableWidth: TABLE_W,
    margin: { left: TABLE_MARGIN, right: TABLE_MARGIN },
});

const tableStyles = (isResults = false) => ({
    theme: 'plain',
    styles: {
        fontSize: 8.5,
        cellPadding: { top: 1.4, bottom: 1.4, left: 2.5, right: 2 },
        overflow: 'ellipsize',
        textColor: [10, 10, 10],
        lineColor: [170, 170, 170],
        lineWidth: 0.15,
        halign: 'left',
    },
    headStyles: {
        fillColor: [220, 220, 220],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: 7.5,
        cellPadding: { top: 1.5, bottom: 1.5, left: 2.5, right: 2 },
        lineColor: [110, 110, 110],
        lineWidth: 0.2,
        halign: 'center',
    },
    alternateRowStyles: { fillColor: [215, 215, 218] },
    columnStyles: isResults
        ? {
            0: { halign: 'center', cellWidth: 12, fontStyle: 'bold' },
            1: { halign: 'center', cellWidth: 14 },
            4: { halign: 'center', cellWidth: 28, fontStyle: 'bold' },
          }
        : {
            0: { halign: 'center', cellWidth: 12, fontStyle: 'bold' },
            2: { cellWidth: 50 },
          },
    ...tableLayout(),
});

// ─── Build rows ───────────────────────────────────────────────────────────────

const sortByCarril = (a, b) => (Number(a.carril) || 99) - (Number(b.carril) || 99);

/** Etiqueta de estado para PDF (alineada con Live Results). */
const getResultStatusLabel = (r) => {
    const raw = r?.estado || r?.Estado || r?.estadoCanto || r?.EstadoCanto || '';
    const normalized = normalizeEstadoCantoFromBackend(raw);
    if (!normalized || ['Pendiente', 'Preliminar', 'Oficial', 'Revisado'].includes(normalized)) {
        return null;
    }
    const upper = String(normalized).trim().toUpperCase();
    if (upper === 'DESCALIFICADO' || upper === 'DSQ') return 'DSQ';
    if (upper === 'DNS') return 'DNS';
    if (upper === 'DNF') return 'DNF';
    if (isExcludedFromRanking(normalized)) return upper;
    return null;
};

const sortResultadosForExport = (resultados) => {
    const list = resultados || [];
    const hasMeaningfulTimes = list.some(r => isMeaningfulRaceTime(r.tiempoOficial));

    if (!hasMeaningfulTimes) {
        return [...list].sort(sortByCarril);
    }

    return [...list].sort((a, b) => {
        const statusA = getResultStatusLabel(a);
        const statusB = getResultStatusLabel(b);
        if (statusA && !statusB) return 1;
        if (!statusA && statusB) return -1;

        const pA = a.posicion || 99;
        const pB = b.posicion || 99;
        if (pA !== pB) return pA - pB;
        return sortByCarril(a, b);
    });
};

/** Start list rows: [carril, atleta, club] sorted by carril */
const buildStartRows = (fase) => {
    if (!fase.resultados?.length) return [['-', 'A definir', '-']];
    return sortResultadosForExport(fase.resultados)
        .map(r => [r.carril ?? '-', getCrew(r, fase), r.clubNombre || r.clubSigla || '-']);
};

/** Result rows: [pos, carril, atleta, club, tiempo] — por carril pre-largada, por posición post-carrera */
const buildResultRows = (fase, { isMaraton = false } = {}) => {
    if (!fase.resultados?.length) return [['-', '-', 'Sin resultados', '-', '-']];
    const hasMeaningfulTimes = fase.resultados.some(
        r => isMeaningfulRaceTime(r.tiempoOficial) || getResultStatusLabel(r)
    );
    return sortResultadosForExport(fase.resultados)
        .map(r => {
            const statusLabel = getResultStatusLabel(r);
            const timeLabel = statusLabel
                || formatRaceTime(r.tiempoOficial, { marathon: isMaraton })
                || '-';
            return [
                hasMeaningfulTimes && r.posicion && !statusLabel ? r.posicion : '-',
                r.carril || '-',
                getCrew(r, fase),
                r.clubNombre || r.clubSigla || '-',
                timeLabel,
            ];
        });
};

// ─── Dynamic flow renderer ────────────────────────────────────────────────────

/** Altura del bloque de título (2 líneas + regla) antes de la tabla. */
const GRID_TITLE_H = 11;
/** Estimaciones conservadoras (mm): mejor dejar hueco al pie que partir una grilla. */
const GRID_HEAD_H = 11;
const GRID_ROW_H = 11;
const GRID_BLOCK_PAD = 8;
const DAY_HEAD_H = 8;

/**
 * Estima la altura del bloque completo (título + tabla).
 * Usar siempre el N° de filas reales (rows.length) cuando esté disponible.
 */
const estimateGridH = (nRows) => {
    const rows = Math.max(Number(nRows) || 1, 1);
    return GRID_TITLE_H + GRID_HEAD_H + rows * GRID_ROW_H + GRID_BLOCK_PAD;
};

/**
 * Renders fases stacked vertically, flowing across as many pages as needed.
 * Una grilla que cabe en una hoja no se parte: si no entra en el espacio
 * restante, se mueve entera a la página siguiente (decisión nuestra, no de autoTable).
 * mode: 'startList' | 'results'
 */
const drawDayHeading = (doc, fechaIso, y) => {
    doc.setFontSize(9);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(20, 20, 24);
    doc.text(`Día ${fechaLarga(fechaIso)}`, TABLE_MARGIN, y + 5);
};

const renderStackedPages = (doc, fases, eventoInfo, docTitle, docSubtitle, mode = 'startList', logo, options = {}) => {
    const GRID_GAP    = 6;
    const CONTENT_TOP = BAND_H + MARGIN;
    const BOTTOM_LIMIT = PH - FOOTER_H - 4;
    const PAGE_CONTENT_H = BOTTOM_LIMIT - CONTENT_TOP;
    const isResults  = mode === 'results';
    const isMaraton  = !!options.isMaraton;
    const separarPorDia = !!options.separarPorDia;
    const bandLabel  = `${docTitle}${docSubtitle ? ' · ' + docSubtitle : ''}`;

    // ── Render ────────────────────────────────────────────────────────────────
    let currentPage = 1;
    let currentY = CONTENT_TOP;
    let globalIdx = 0;
    let firstOnPage = true;
    let fechaActual = '';
    const totalPagesHint = Math.max(fases.length, 1);

    const startNewPage = () => {
        drawFooter(doc, eventoInfo);
        doc.addPage();
        currentPage++;
        currentY = CONTENT_TOP;
        firstOnPage = true;
        drawBand(doc, eventoInfo, bandLabel, currentPage, totalPagesHint, logo);
    };

    drawBand(doc, eventoInfo, bandLabel, 1, totalPagesHint, logo);

    fases.forEach((fase) => {
        globalIdx++;

        const fecha = fechaLocalFase(fase);
        const cambiaDia = separarPorDia && fecha && fecha !== fechaActual;
        if (cambiaDia && fechaActual && !firstOnPage) {
            startNewPage();
        }
        let encabezadoDiaReciente = false;
        if (cambiaDia) {
            drawDayHeading(doc, fecha, currentY);
            currentY += DAY_HEAD_H;
            fechaActual = fecha;
            firstOnPage = false;
            encabezadoDiaReciente = true;
        } else if (separarPorDia && firstOnPage && fechaActual) {
            drawDayHeading(doc, fechaActual, currentY);
            currentY += DAY_HEAD_H;
            firstOnPage = false;
            encabezadoDiaReciente = true;
        }

        const rows = isResults ? buildResultRows(fase, { isMaraton }) : buildStartRows(fase);
        const head = isResults
            ? [['Pos.', 'Carril', 'Atleta / Tripulación', 'Club', 'Tiempo']]
            : [['#', 'Atleta / Tripulación', 'Club']];

        const blockH = estimateGridH(rows.length);
        const fitsOnOnePage = blockH <= PAGE_CONTENT_H;
        const remaining = BOTTOM_LIMIT - currentY;

        // Decisión ANTES de dibujar: la grilla entera entra o no
        if (!firstOnPage && fitsOnOnePage && remaining < blockH) {
            startNewPage();
            if (separarPorDia && fechaActual) {
                drawDayHeading(doc, fechaActual, currentY);
                currentY += DAY_HEAD_H;
                firstOnPage = false;
                encabezadoDiaReciente = true;
            }
        }
        // Tablas más altas que una hoja: no dejar un pedazo mínimo al final
        if (!firstOnPage && !fitsOnOnePage && remaining < PAGE_CONTENT_H * 0.45) {
            startNewPage();
            if (separarPorDia && fechaActual) {
                drawDayHeading(doc, fechaActual, currentY);
                currentY += DAY_HEAD_H;
                firstOnPage = false;
                encabezadoDiaReciente = true;
            }
        }

        if (!firstOnPage && !encabezadoDiaReciente) {
            drawSeparator(doc, currentY - GRID_GAP / 2);
        }
        firstOnPage = false;

        const timeStr = getTimeStr(fase);
        const pruebaInfo = fase._pdfSubtitleOverride != null
            ? fase._pdfSubtitleOverride
            : getPruebaInfo(fase);
        const fechaCorta = fechaCortaFase(fase);
        const line1 = fechaCorta && fechaCorta !== '--/--'
            ? `#${globalIdx}  ${fechaCorta}  ${timeStr} hs  —  ${fase.nombreFase}`
            : `#${globalIdx}  ${timeStr} hs  —  ${fase.nombreFase}`;

        const pageBefore = doc.internal.getNumberOfPages();
        // Si avoid mueve la tabla, deja hueco arriba para el título
        const tableMarginTop = fitsOnOnePage
            ? CONTENT_TOP + GRID_TITLE_H
            : CONTENT_TOP;

        let titleDrawn = false;

        autoTable(doc, {
            startY: currentY + GRID_TITLE_H,
            head,
            body: rows,
            ...tableStyles(isResults),
            margin: {
                left: TABLE_MARGIN,
                right: TABLE_MARGIN,
                top: tableMarginTop,
                bottom: FOOTER_H + 4,
            },
            pageBreak: fitsOnOnePage ? 'avoid' : 'auto',
            showHead: fitsOnOnePage ? 'firstPage' : 'everyPage',
            // Título en la misma página donde empieza la tabla (viaja si avoid salta)
            willDrawPage: (data) => {
                if (titleDrawn) return;
                const tableStartY = data.cursor?.y ?? currentY + GRID_TITLE_H;
                drawGridTitle(doc, line1, pruebaInfo, Math.max(CONTENT_TOP, tableStartY - GRID_TITLE_H));
                titleDrawn = true;
            },
        });

        // Si autoTable agregó páginas (tabla enorme o avoid), sincronizar banda/pie
        const pagesNow = doc.internal.getNumberOfPages();
        if (pagesNow > pageBefore) {
            doc.setPage(pageBefore);
            drawFooter(doc, eventoInfo);
            for (let p = pageBefore + 1; p <= pagesNow; p++) {
                doc.setPage(p);
                drawBand(doc, eventoInfo, bandLabel, p, Math.max(totalPagesHint, pagesNow), logo);
                if (p < pagesNow) drawFooter(doc, eventoInfo);
            }
            currentPage = pagesNow;
            doc.setPage(pagesNow);
        }

        currentY = doc.lastAutoTable.finalY + GRID_GAP;
    });

    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        drawBand(doc, eventoInfo, bandLabel, p, totalPages, logo);
        drawFooter(doc, eventoInfo);
    }
};


/** Expande fases Maratón a tablas por Categoría · Sexo · Bote cuando corresponde. */
const resolveFasesForResultsExport = (fases, options = {}) => {
    if (!options.isMaraton) return fases || [];
    let expanded = expandFasesMaratonByClasificacion(
        fases || [],
        options.pruebas || [],
        options.inscripcionEpMap || null
    );
    if (options.clasificacionKey) {
        expanded = expanded.filter(f => f._clasificacionKey === options.clasificacionKey);
    }
    return expanded;
};

// ─── Service ─────────────────────────────────────────────────────────────────
const PdfExportService = {

    /** Single fase — results format */
    exportFase: async (fase, eventoOrName, pruebaNombre, options = {}) => {
        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const fases = resolveFasesForResultsExport([fase], options);
        const subtitle = options.isMaraton && fases.length > 1
            ? 'Clasificaciones'
            : (fase.nombreFase || fases[0]?.nombreFase);
        renderStackedPages(doc, fases, eventoInfo, pruebaNombre, subtitle, 'results', logo, options);
        doc.save(`${eventoInfo.nombre}_${fase.nombreFase}_Resultados.pdf`.replace(/\s+/g, '_'));
    },

    /** Group of fases (e.g. all heats) — results format */
    exportGrupo: async (fases, eventoOrName, pruebaNombre, grupoLabel, options = {}) => {
        if (!fases?.length) return;
        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const fasesExport = resolveFasesForResultsExport(fases, options);
        renderStackedPages(doc, fasesExport, eventoInfo, pruebaNombre, grupoLabel, 'results', logo, options);
        doc.save(`${eventoInfo.nombre}_${grupoLabel}_Resultados.pdf`.replace(/\s+/g, '_'));
    },

    /** All fases of a prueba — results format */
    exportPrueba: async (fases, eventoOrName, pruebaNombre, options = {}) => {
        if (!fases?.length) return;
        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const fasesExport = resolveFasesForResultsExport(fases, options);
        renderStackedPages(doc, fasesExport, eventoInfo, pruebaNombre, 'Resultados Completos', 'results', logo, options);
        doc.save(`${eventoInfo.nombre}_${pruebaNombre}_Completo.pdf`.replace(/\s+/g, '_'));
    },

    /**
     * Grilla de largada Maratón — orden de sorteo (Nº 1…N) tras armar la largada.
     * inscriptos: filas enriquecidas de loadMaratonLargadaInscriptos (con numeroCompetidor).
     * options.subdivide: una tabla por Categoría · Sexo · Bote
     * options.clasificacionKey: exportar solo esa clasificación
     */
    exportMaratonLargadaStartList: async (inscriptos, eventoOrName, options = {}) => {
        const {
            largadaLabel = '',
            fechaHora = null,
            subdivide = false,
            clasificacionKey = null,
            categoriasLabel = '',
            pdfKind = null,
        } = options;

        const list = [...(inscriptos || [])]
            .filter(i => i.numeroCompetidor && String(i.numeroCompetidor).trim() !== '')
            .sort((a, b) => {
                const na = parseInt(a.numeroCompetidor, 10);
                const nb = parseInt(b.numeroCompetidor, 10);
                if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
                return String(a.numeroCompetidor).localeCompare(String(b.numeroCompetidor));
            });
        if (!list.length) return;

        const toResultado = (ins) => ({
            carril: ins.numeroCompetidor,
            participanteNombre: ins.participanteNombreCompleto || ins.participanteNombre || 'Atleta',
            tripulantes: (ins.tripulantes || []).map(t => ({
                participanteNombre: t.participanteNombreCompleto || t.participanteNombre,
                participanteNombreCompleto: t.participanteNombreCompleto,
            })),
            clubNombre: ins.clubNombre,
            clubSigla: ins.clubSigla,
        });

        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

        let fases;
        let docSubtitle = 'Maratón';
        let resolvedPdfKind = pdfKind || 'Grilla Completa';
        let resolvedCategorias = categoriasLabel;

        if (subdivide || clasificacionKey) {
            const groupsMap = new Map();
            for (const ins of list) {
                const key = ins.clasificacionKey || 'sin-clasificacion';
                const title = ins.clasificacionTitle || 'Sin clasificación';
                if (!groupsMap.has(key)) {
                    groupsMap.set(key, { key, title, items: [] });
                }
                groupsMap.get(key).items.push(ins);
            }

            let groups = [...groupsMap.values()];
            if (clasificacionKey) {
                groups = groups.filter(g => g.key === clasificacionKey);
            }
            if (!groups.length) return;

            fases = groups.map(g => ({
                nombreFase: g.title,
                fechaHoraProgramada: fechaHora,
                _pdfSubtitleOverride: largadaLabel,
                resultados: g.items.map(toResultado),
            }));

            if (clasificacionKey && groups.length === 1) {
                docSubtitle = groups[0].title;
                resolvedCategorias = stripCategoryAges(groups[0].title).replace(/\s*·\s*/g, ' ');
                resolvedPdfKind = pdfKind || 'Grilla Completa';
            } else {
                docSubtitle = 'Por clasificación';
                resolvedPdfKind = pdfKind || 'Grilla Completa por Categ';
            }
        } else {
            fases = [{
                nombreFase: 'Orden de largada',
                fechaHoraProgramada: fechaHora,
                _pdfSubtitleOverride: largadaLabel,
                resultados: list.map(toResultado),
            }];
            resolvedPdfKind = pdfKind || 'Grilla Completa';
        }

        renderStackedPages(doc, fases, eventoInfo, 'Grilla de Largada', docSubtitle, 'startList', logo);

        doc.save(buildMaratonStartListFilename(
            eventoInfo.nombre,
            resolvedCategorias,
            largadaLabel,
            resolvedPdfKind
        ));
    },

    /** Full event start list — 4 grids per page, 1 column */
    exportCronogramaCompleto: async (cronograma, eventoOrName) => {
        if (!cronograma?.length) return;
        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        renderStackedPages(doc, sortByFechaHoraProgramada(cronograma), eventoInfo, 'Start List', '', 'startList', logo, { separarPorDia: true });
        doc.save(`${eventoInfo.nombre}_StartList.pdf`.replace(/\s+/g, '_'));
    },

    /**
     * Programa provisorio (resumen del schedule).
     * @param {object} [options]
     * @param {boolean} [options.incluirInscriptos=true] — organización: con columna Ins.; clubes: sin ella
     * @param {'clubes'|'organizacion'} [options.audiencia]
     */
    exportProgramaInicial: async (items, eventoOrName, options = {}) => {
        if (!items?.length) return;
        const audiencia = options.audiencia
            || (options.incluirInscriptos === false ? 'clubes' : 'organizacion');
        const incluirInscriptos = options.incluirInscriptos ?? audiencia !== 'clubes';

        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const subtitle = incluirInscriptos
            ? 'Programa Provisorio · Organización'
            : 'Programa Provisorio · Clubes';
        drawBand(doc, eventoInfo, subtitle, 1, 1, logo);

        const rows = items.map((it, idx) => {
            const isF = it.tipo === 'fase';
            const raw = it.raw;
            const p   = isF ? (raw.etapa?.eventoPrueba?.prueba || raw.prueba?.prueba || raw.prueba) : raw.prueba;

            const catId  = p?.categoriaId || p?.categoria?.id;
            const botId  = p?.boteId      || p?.bote?.id;
            const distId = p?.distanciaId || p?.distancia?.id;
            const sexId  = p?.sexoId      || p?.sexo?.id;

            const catName  = CATEGORIA_NAMES[catId]  || p?.categoria?.nombre || '-';
            const botName  = BOTE_NAMES[botId]        || p?.bote?.nombre     || '-';
            const distName = DISTANCIA_NAMES[distId]  || (p?.distancia?.metros ? `${p.distancia.metros}m` : '-');
            const sexName  = SEXO_NAMES[sexId]        || p?.sexoNombre       || '-';

            const inscritos = isF
                ? (raw.resultados?.length || 0)
                : (raw.cantidadInscritos ?? raw.inscripciones?.length ?? raw.inscriptosCount ?? raw.prueba?.cantidadInscritos ?? 0);

            let timeStr = it.nuevaHora || '--:--';
            if (it.diaOffset > 0) timeStr += ` (Día ${it.diaOffset + 1})`;

            const base = [idx + 1, timeStr, catName, isF ? it.nombre : 'A Sortear', botName, distName, sexName];
            return incluirInscriptos ? [...base, inscritos] : base;
        });

        const head = incluirInscriptos
            ? [['#', 'Hora', 'Categoría', 'Fase', 'Bote', 'Dist.', 'Sexo', 'Ins.']]
            : [['#', 'Hora', 'Categoría', 'Fase', 'Bote', 'Dist.', 'Sexo']];

        const columnStyles = {
            0: { halign: 'center', cellWidth: 11 },
            1: { halign: 'center', cellWidth: 24, fontStyle: 'bold' },
            2: { cellWidth: incluirInscriptos ? 42 : 48 },
            3: { cellWidth: incluirInscriptos ? 28 : 32 },
            4: { halign: 'center', cellWidth: 16 },
            5: { halign: 'center', cellWidth: 18 },
            6: { halign: 'center', cellWidth: incluirInscriptos ? 22 : 28 },
            ...(incluirInscriptos ? { 7: { halign: 'center', cellWidth: 25 } } : {}),
        };

        autoTable(doc, {
            startY: BAND_H + MARGIN,
            head,
            body: rows,
            ...tableStyles(false),
            columnStyles,
            ...tableLayout(),
        });

        drawFooter(doc, eventoInfo);
        const suffix = incluirInscriptos ? 'Organizacion' : 'Clubes';
        doc.save(`${eventoInfo.nombre}_Programa_Provisorio_${suffix}.pdf`.replace(/\s+/g, '_'));
    },

    /**
     * Programa provisorio Maratón (largadas combinadas).
     * rows: salida de buildMaratonProgramaRows — sin columna de inscritos.
     */
    exportProgramaMaraton: async (rows, eventoOrName) => {
        if (!rows?.length) return;
        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

        const body = rows.map((row, idx) => [
            idx + 1,
            row.hora || '--:--',
            row.isGrupo ? `${row.catLabel} (combinada)` : (row.catLabel || '-'),
            row.botLabel || '-',
            row.distLabel || '-',
            row.sexLabel || '-',
        ]);

        autoTable(doc, {
            startY: BAND_H + MARGIN,
            head: [['#', 'Hora', 'Categoría', 'Bote', 'Dist.', 'Rama']],
            body,
            ...tableStyles(false),
            columnStyles: {
                0: { halign: 'center', cellWidth: 11 },
                1: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
                2: { cellWidth: 62 },
                3: { halign: 'center', cellWidth: 28 },
                4: { halign: 'center', cellWidth: 22 },
                5: { cellWidth: 40 },
            },
            ...tableLayout(),
        });

        const totalPages = doc.getNumberOfPages();
        for (let i = 1; i <= totalPages; i++) {
            doc.setPage(i);
            drawBand(doc, eventoInfo, 'Programa Provisorio · Maratón', i, totalPages, logo);
            drawFooter(doc, eventoInfo);
        }

        doc.save(`${eventoInfo.nombre}_Programa_Provisorio_Maraton.pdf`.replace(/\s+/g, '_'));
    },

    /** General Event Schedule overview (without start lists/competitors) */
    exportRegattaSchedule: async (cronograma, eventoOrName) => {
        if (!cronograma?.length) return;
        const logo = await getPdfLogo();
        const eventoInfo = normalizeEventoInfo(eventoOrName);
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        
        const rows = sortByFechaHoraProgramada(cronograma)
            .map((fase, idx) => {
                const p = fase.prueba?.prueba || fase.prueba || fase;
                const catId  = p?.categoriaId || p?.categoria?.id;
                const botId  = p?.boteId      || p?.bote?.id;
                const distId = p?.distanciaId || p?.distancia?.id;
                const sexId  = p?.sexoId      || p?.sexo?.id;

                const catName  = CATEGORIA_NAMES[catId]  || p?.categoria?.nombre || '-';
                const botName  = BOTE_NAMES[botId]        || p?.bote?.nombre     || '-';
                const distName = DISTANCIA_NAMES[distId]  || (p?.distancia?.metros ? `${p.distancia.metros}m` : '-');
                const sexName  = SEXO_NAMES[sexId]        || p?.sexoNombre       || '-';
                
                const timeStr = getTimeStr(fase);
                const faseName = fase.nombreFase || '-';
                const fechaStr = fechaCortaFase(fase);

                return [fechaStr, idx + 1, faseName, catName, botName, distName, sexName, timeStr];
            });

        autoTable(doc, {
            startY: BAND_H + MARGIN,
            head: [['Fecha', '#', 'Etapa / Fase', 'Categoría', 'Bote', 'Dist.', 'Sexo', 'Horario']],
            body: rows,
            ...tableStyles(false),
            columnStyles: {
                0: { halign: 'center', cellWidth: 16 },
                1: { halign: 'center', cellWidth: 10 },
                2: { cellWidth: 34 },
                3: { cellWidth: 46 },
                4: { halign: 'center', cellWidth: 14 },
                5: { halign: 'center', cellWidth: 18 },
                6: { halign: 'center', cellWidth: 24 },
                7: { halign: 'center', cellWidth: 24, fontStyle: 'bold' },
            },
            ...tableLayout(),
        });

        const totalPages = doc.getNumberOfPages();
        for (let i = 1; i <= totalPages; i++) {
            doc.setPage(i);
            drawBand(doc, eventoInfo, 'Regatta Schedule', i, totalPages, logo);
            drawFooter(doc, eventoInfo);
        }

        doc.save(`${eventoInfo.nombre}_Regatta_Schedule.pdf`.replace(/\s+/g, '_'));
    },

    /** Respaldo de tiempos capturados en cronometrista (sin depender del servidor). */
    async exportCronometristaRespaldo({ eventoNombre, faseNombre, faseId, resultados, capturedAt }) {
        const logo = await getPdfLogo();
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const eventoInfo = normalizeEventoInfo(eventoNombre || 'Evento');
        const subtitle = [faseNombre || `Fase ${faseId || ''}`, 'Respaldo cronometrista'].filter(Boolean).join(' · ');
        const stamp = capturedAt
            ? new Date(capturedAt).toLocaleString('es-AR')
            : new Date().toLocaleString('es-AR');

        drawBand(doc, eventoInfo, subtitle, 1, 1, logo);

        doc.setFontSize(9);
        doc.setTextColor(60, 60, 60);
        doc.text(`Generado: ${stamp}`, MARGIN, BAND_H + 8);
        doc.text('Documento de respaldo local. No reemplaza el envío oficial al servidor.', MARGIN, BAND_H + 14);

        const rows = (resultados || [])
            .filter(r => r.tiempoOficial)
            .sort((a, b) => (a.carril || 0) - (b.carril || 0))
            .map(r => [
                r.carril ?? '—',
                r.participanteNombre || '—',
                formatRaceTime(r.tiempoOficial) || r.tiempoOficial,
            ]);

        autoTable(doc, {
            startY: BAND_H + 20,
            head: [['Carril / Nº', 'Participante', 'Tiempo']],
            body: rows.length ? rows : [['—', 'Sin tiempos registrados en pantalla', '—']],
            ...tableStyles(false),
            columnStyles: {
                0: { halign: 'center', cellWidth: 28 },
                1: { cellWidth: 100 },
                2: { halign: 'center', cellWidth: 40, fontStyle: 'bold' },
            },
            ...tableLayout(),
        });

        drawFooter(doc, eventoInfo);
        const safeName = sanitizePdfFilePart(`${eventoInfo.nombre}_${faseNombre || 'fase'}_respaldo`);
        doc.save(`${safeName}.pdf`);
    },
};

export default PdfExportService;
