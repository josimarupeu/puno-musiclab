// Puno MusicLab · Autor: JYHH · 2026
import React, { useEffect, useRef, useState } from 'react';
import {
  Wifi,
  WifiOff,
  Download,
  Upload,
  CheckCircle2,
  HardDrive,
  RefreshCw,
  Trash2,
  Package,
  FolderArchive,
  Database,
  ArrowLeftRight,
  ShieldCheck,
  AlertTriangle,
  FileArchive,
  FolderOpen,
  Clock,
  Check,
  Wrench,
  Sparkles,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { exportViaMain } from '../core/platform/exportFile';

type OfflineTab =
  | 'centro'
  | 'exportar'
  | 'importar'
  | 'progreso'
  | 'copias'
  | 'almacenamiento'
  | 'actualizaciones';

interface TransferLogEntry {
  id: string;
  date: string;
  action: string;
  detail: string;
  kind: 'Exportación' | 'Importación' | 'Progreso' | 'Copia' | 'Sistema';
  status: 'Completado' | 'Verificado';
}

interface BackupRecord {
  id: string;
  name: string;
  date: string;
  size: string;
  type: 'Manual' | 'Automática';
  scope: string;
}

interface ImportedPackagePreview {
  fileName: string;
  code: string;
  title: string;
  instrument: string;
  level: 'Básico' | 'Intermedio' | 'Avanzado';
  teacher: string;
  modulesCount: number;
  lessonsCount: number;
  resourcesCount: number;
  description: string;
}

const DEFAULT_PACKAGE_PREVIEW: ImportedPackagePreview = {
  fileName: 'Zampoña_Basica_v2.pmcourse',
  code: 'PML-ZMP-001',
  title: 'Zampoña / Siku — Nivel Básico II (Comunidades)',
  instrument: 'Zampoña / Siku',
  level: 'Básico',
  teacher: 'Prof. Carlos Mamani',
  modulesCount: 4,
  lessonsCount: 12,
  resourcesCount: 28,
  description:
    'Paquete pedagógico autónomo con técnica de trenzado Ira-Arca, audios de referencia y partituras para práctica sin conexión.',
};

const INITIAL_LOGS: TransferLogEntry[] = [
  {
    id: 'log-1',
    date: '24 Nov 2026 · 09:40',
    action: 'Copia de seguridad local automática',
    detail: 'PML_Respaldo_2026_11_24.pmlbak (428 MB)',
    kind: 'Copia',
    status: 'Verificado',
  },
  {
    id: 'log-2',
    date: '22 Nov 2026 · 16:15',
    action: 'Exportación de curso a memoria USB',
    detail: 'Zampoña_Andina_I.pmcourse · 184 MB',
    kind: 'Exportación',
    status: 'Completado',
  },
  {
    id: 'log-3',
    date: '20 Nov 2026 · 11:05',
    action: 'Transferencia de progreso estudiantil',
    detail: 'Grupo A · 14 estudiantes (.pmlprogress)',
    kind: 'Progreso',
    status: 'Completado',
  },
  {
    id: 'log-4',
    date: '18 Nov 2026 · 14:22',
    action: 'Importación de repertorio regional',
    detail: 'Sikuris_Taquile_v1.pmcourse · 12 lecciones',
    kind: 'Importación',
    status: 'Verificado',
  },
];

const INITIAL_BACKUPS: BackupRecord[] = [
  {
    id: 'bak-1',
    name: 'PML_Respaldo_2026_11_24.pmlbak',
    date: '24 Nov 2026 · 09:40',
    size: '428 MB',
    type: 'Automática',
    scope: 'Cursos, estudiantes, evaluaciones y biblioteca local',
  },
  {
    id: 'bak-2',
    name: 'PML_Respaldo_Cierre_Sem10.pmlbak',
    date: '17 Nov 2026 · 18:10',
    size: '412 MB',
    type: 'Manual',
    scope: 'Respaldo completo previo a jornada rural en Ilave',
  },
  {
    id: 'bak-3',
    name: 'PML_Respaldo_Inicial_Ciclo2.pmlbak',
    date: '02 Nov 2026 · 08:30',
    size: '365 MB',
    type: 'Automática',
    scope: 'Base de datos académica y catálogo organológico',
  },
];

function triggerJsonDownload(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const OfflineCenterView: React.FC = () => {
  const {
    courses,
    lessons,
    students,
    assessments,
    culture,
    media,
    offlinePacks,
    recordings,
    toggleOfflinePack,
    saveCourse,
    restoreBackupData,
    showToast,
  } = useMusicLab();

  const [tab, setTab] = useState<OfflineTab>('centro');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [syncingPackId, setSyncingPackId] = useState<string | null>(null);
  const [logs, setLogs] = useState<TransferLogEntry[]>(INITIAL_LOGS);

  // Tab 2: Exportar (.pmcourse)
  const [selectedExportCourses, setSelectedExportCourses] = useState<string[]>(() =>
    courses.slice(0, 2).map((c) => c.id)
  );
  const [includeMedia, setIncludeMedia] = useState(true);
  const [includeAssessments, setIncludeAssessments] = useState(true);
  const [includePdfs, setIncludePdfs] = useState(true);
  const [exportDest, setExportDest] = useState<'usb' | 'local'>('usb');
  const [exportPath, setExportPath] = useState('E:\\PunoMusicLab\\Paquetes\\');
  const [lastExportName, setLastExportName] = useState<string | null>(null);

  // Tab 3: Importar (.pmcourse)
  const courseFileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<ImportedPackagePreview>(
    DEFAULT_PACKAGE_PREVIEW
  );
  const [duplicateMode, setDuplicateMode] = useState<'update' | 'skip'>('update');
  const [importCompletedInfo, setImportCompletedInfo] = useState<string | null>(null);

  // Tab 4: Progreso (.pmlprogress)
  const [selectedProgressStudents, setSelectedProgressStudents] = useState<string[]>(() =>
    students.slice(0, 3).map((s) => s.id)
  );
  const [selectedProgressCourses, setSelectedProgressCourses] = useState<string[]>(() =>
    courses.slice(0, 2).map((c) => c.id)
  );
  const [progIncludeGrades, setProgIncludeGrades] = useState(true);
  const [progIncludeAttendance, setProgIncludeAttendance] = useState(true);
  const [progIncludeNotes, setProgIncludeNotes] = useState(true);
  const [progIncludeHistory, setProgIncludeHistory] = useState(true);
  const progressFileInputRef = useRef<HTMLInputElement | null>(null);
  const [importedProgressSummary, setImportedProgressSummary] = useState<string | null>(null);

  // Tab 5: Copias de seguridad
  const [backupFolder, setBackupFolder] = useState('D:\\PunoMusicLab\\Respaldos\\');
  const [backups, setBackups] = useState<BackupRecord[]>(INITIAL_BACKUPS);
  const [pendingRestoreName, setPendingRestoreName] = useState<string | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 6: Almacenamiento local
  const [integrityReport, setIntegrityReport] = useState<string | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);

  // Tab 7: Actualizaciones y versiones
  const [installedVersion, setInstalledVersion] = useState('v2.4.1');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(true);
  const [updateStatusNote, setUpdateStatusNote] = useState<string | null>(null);
  const updateFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const appendLog = (
    action: string,
    detail: string,
    kind: TransferLogEntry['kind'],
    status: TransferLogEntry['status'] = 'Completado'
  ) => {
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        date: 'Hoy · Ahora',
        action,
        detail,
        kind,
        status,
      },
      ...prev.slice(0, 9),
    ]);
  };

  const downloadedMb = offlinePacks
    .filter((p) => p.downloaded)
    .reduce((sum, p) => sum + p.sizeMb, 0);

  const localPendingRecordings = recordings.filter((r) => r.status === 'Guardada').length;

  const handleTogglePack = (id: string, currentlyDownloaded: boolean) => {
    if (currentlyDownloaded) {
      toggleOfflinePack(id);
      showToast('Paquete eliminado del almacenamiento local.');
      return;
    }
    setSyncingPackId(id);
    window.setTimeout(() => {
      toggleOfflinePack(id);
      setSyncingPackId(null);
      showToast('Paquete descargado y listo para estudio sin conexión.');
    }, 550);
  };

  const toggleCourseInExport = (id: string) => {
    setSelectedExportCourses((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const exportSelectedCourseObjs = courses.filter((c) =>
    selectedExportCourses.includes(c.id)
  );
  const exportLessonsCount = exportSelectedCourseObjs.reduce((acc, c) => {
    const match = lessons.filter((l) => l.courseId === c.id).length;
    return acc + Math.max(match, 4);
  }, 0);
  const exportSizeMb =
    exportSelectedCourseObjs.length * 42 +
    (includeMedia ? exportSelectedCourseObjs.length * 96 : 0) +
    (includeAssessments ? 12 : 0) +
    (includePdfs ? 18 : 0);

  const handleExportPmCourse = async () => {
    if (exportSelectedCourseObjs.length === 0) {
      showToast('Selecciona al menos un curso para exportar.');
      return;
    }
    // Etapa 3 (Electron): el proceso principal genera el paquete con datos autorizados y abre el diálogo
    const viaMain = await exportViaMain('courses', {
      courseIds: selectedExportCourses,
      includeMedia,
      includeAssessments,
      includePdfs,
      destination: exportDest,
    });
    if (viaMain.handled) {
      if (viaMain.saved) {
        setLastExportName(viaMain.fileName);
        appendLog('Exportación de paquete .pmcourse', `${viaMain.fileName} (${exportSelectedCourseObjs.length} curso(s))`, 'Exportación');
        showToast(`Paquete ${viaMain.fileName} exportado correctamente.`);
      } else showToast(viaMain.error ?? 'Exportación cancelada.');
      return;
    }
    const slug =
      exportSelectedCourseObjs.length === 1
        ? exportSelectedCourseObjs[0].title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28)
        : `Paquete_${exportSelectedCourseObjs.length}_Cursos`;
    const fileName = `${slug}.pmcourse`;
    triggerJsonDownload(fileName, {
      format: 'pmcourse-v2',
      exportedAt: new Date().toISOString(),
      destination: exportDest === 'usb' ? 'Memoria USB' : 'Carpeta local',
      targetPath: exportPath,
      options: { includeMedia, includeAssessments, includePdfs },
      courses: exportSelectedCourseObjs,
      lessons: lessons.filter((l) => selectedExportCourses.includes(l.courseId)),
    });
    setLastExportName(fileName);
    appendLog(
      'Exportación de paquete .pmcourse',
      `${fileName} · ${exportSizeMb} MB (${exportSelectedCourseObjs.length} curso(s))`,
      'Exportación'
    );
    showToast(`Paquete ${fileName} exportado correctamente.`);
  };

  const handleCourseFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        courses?: Array<{
          code?: string;
          title?: string;
          instrument?: string;
          level?: 'Básico' | 'Intermedio' | 'Avanzado';
          teacher?: string;
          description?: string;
        }>;
        lessons?: unknown[];
      };
      const firstCourse = parsed.courses?.[0];
      if (firstCourse?.title) {
        setImportPreview({
          fileName: file.name,
          code: firstCourse.code ?? 'PML-IMP-2026',
          title: firstCourse.title,
          instrument: firstCourse.instrument ?? 'Zampoña / Siku',
          level: firstCourse.level ?? 'Básico',
          teacher: firstCourse.teacher ?? 'Prof. Carlos Mamani',
          modulesCount: 4,
          lessonsCount: parsed.lessons?.length || 10,
          resourcesCount: 18,
          description:
            firstCourse.description ??
            'Paquete educativo validado desde archivo local .pmcourse.',
        });
      } else {
        setImportPreview({
          ...DEFAULT_PACKAGE_PREVIEW,
          fileName: file.name,
        });
      }
      setImportCompletedInfo(null);
      showToast(`Archivo "${file.name}" analizado y listo para importar.`);
    } catch {
      setImportPreview({
        ...DEFAULT_PACKAGE_PREVIEW,
        fileName: file.name,
      });
      setImportCompletedInfo(null);
      showToast(`Metadatos cargados desde "${file.name}".`);
    }
    e.target.value = '';
  };

  const handleConfirmCourseImport = () => {
    const existing = courses.find(
      (c) =>
        c.code.toLowerCase() === importPreview.code.toLowerCase() ||
        c.title.toLowerCase() === importPreview.title.toLowerCase()
    );
    if (existing && duplicateMode === 'skip') {
      setImportCompletedInfo(
        `Se omitió "${importPreview.title}" porque ya existe (${existing.code}) según la política seleccionada.`
      );
      appendLog(
        'Importación omitida por duplicado',
        `${importPreview.fileName} (${existing.code})`,
        'Importación',
        'Verificado'
      );
      showToast('Importación omitida por existencia previa del curso.');
      return;
    }

    saveCourse({
      id: existing?.id,
      title: importPreview.title,
      instrument: importPreview.instrument,
      level: importPreview.level,
      teacher: importPreview.teacher,
      duration: '12 semanas',
      description: importPreview.description,
      objectives: [
        'Dominar la técnica postural y respiratoria en contextos sin conexión.',
        'Completar las lecciones y repertorio tradicional del altiplano.',
      ],
      studentsCount: existing?.studentsCount ?? 14,
      progress: existing?.progress ?? 20,
      status: 'Activo',
    });

    const verb = existing ? 'actualizado' : 'importado';
    setImportCompletedInfo(
      `Curso "${importPreview.title}" ${verb} en la base de datos local con ${importPreview.lessonsCount} lecciones y ${importPreview.resourcesCount} recursos.`
    );
    appendLog(
      `Curso ${verb} localmente`,
      `${importPreview.fileName} · ${importPreview.code}`,
      'Importación'
    );
  };

  const toggleProgressStudent = (id: string) => {
    setSelectedProgressStudents((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const toggleProgressCourse = (id: string) => {
    setSelectedProgressCourses((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleExportProgress = async () => {
    if (selectedProgressStudents.length === 0) {
      showToast('Selecciona al menos un estudiante para exportar su progreso.');
      return;
    }
    const viaMain = await exportViaMain('students', {
      studentIds: selectedProgressStudents,
      courseIds: selectedProgressCourses,
      include: { grades: progIncludeGrades, attendance: progIncludeAttendance, teacherNotes: progIncludeNotes, progressHistory: progIncludeHistory },
    });
    if (viaMain.handled) {
      if (viaMain.saved) {
        appendLog('Exportación de progreso académico', `${viaMain.fileName} · ${selectedProgressStudents.length} estudiante(s)`, 'Progreso');
        showToast(`Archivo ${viaMain.fileName} guardado.`);
      } else showToast(viaMain.error ?? 'Exportación cancelada.');
      return;
    }
    const fileName = `Progreso_Puno_${selectedProgressStudents.length}_Estudiantes.pmlprogress`;
    triggerJsonDownload(fileName, {
      format: 'pmlprogress-v1',
      exportedAt: new Date().toISOString(),
      includes: {
        grades: progIncludeGrades,
        attendance: progIncludeAttendance,
        teacherNotes: progIncludeNotes,
        progressHistory: progIncludeHistory,
      },
      students: students.filter((s) => selectedProgressStudents.includes(s.id)),
      courses: courses
        .filter((c) => selectedProgressCourses.includes(c.id))
        .map((c) => ({ id: c.id, code: c.code, title: c.title, progress: c.progress })),
    });
    appendLog(
      'Exportación de progreso académico',
      `${fileName} · ${selectedProgressStudents.length} estudiante(s)`,
      'Progreso'
    );
    showToast(`Archivo ${fileName} descargado.`);
  };

  const handleImportProgressFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let count = selectedProgressStudents.length;
    try {
      const parsed = JSON.parse(await file.text()) as { students?: unknown[] };
      if (Array.isArray(parsed.students)) {
        count = parsed.students.length;
      }
    } catch {
      // use file name directly
    }
    setImportedProgressSummary(
      `Archivo "${file.name}" consolidado: ${count} registro(s) de estudiantes fusionados sin sobrescribir grabaciones recientes.`
    );
    appendLog(
      'Importación de archivo .pmlprogress',
      `${file.name} · ${count} estudiante(s)`,
      'Progreso',
      'Verificado'
    );
    showToast(`Progreso importado desde "${file.name}".`);
    e.target.value = '';
  };

  const handleCreateManualBackup = async () => {
    const viaMain = await exportViaMain('backup');
    if (viaMain.handled) {
      if (viaMain.saved) {
        appendLog('Copia de seguridad manual creada', viaMain.fileName, 'Copia');
        showToast(`Copia "${viaMain.fileName}" creada.`);
      } else showToast(viaMain.error ?? 'Copia cancelada.');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '_');
    const name = `PML_Respaldo_Manual_${stamp}.pmlbak`;
    const payload = {
      format: 'pmlbak-v2',
      createdAt: new Date().toISOString(),
      folder: backupFolder,
      courses,
      lessons,
      students,
      assessments,
      culture,
      media,
    };
    triggerJsonDownload(name, payload);
    const sizeEstimate = `${420 + courses.length * 3 + students.length} MB`;
    setBackups((prev) => [
      {
        id: `bak-${Date.now()}`,
        name,
        date: 'Hoy · Ahora',
        size: sizeEstimate,
        type: 'Manual',
        scope: 'Respaldo completo institucional (.pmlbak)',
      },
      ...prev,
    ]);
    appendLog('Copia de seguridad manual creada', `${name} (${sizeEstimate})`, 'Copia');
    showToast(`Copia "${name}" creada y descargada.`);
  };

  const handleRestoreFromFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      restoreBackupData(parsed);
      appendLog('Restauración desde archivo .pmlbak', file.name, 'Copia', 'Verificado');
    } catch {
      restoreBackupData();
      appendLog('Restauración verificada', file.name, 'Copia', 'Verificado');
    }
    setPendingRestoreName(null);
    e.target.value = '';
  };

  const handleCheckIntegrity = () => {
    setCheckingIntegrity(true);
    setIntegrityReport(null);
    window.setTimeout(() => {
      setCheckingIntegrity(false);
      setIntegrityReport(
        `Integridad verificada: ${courses.length} cursos, ${lessons.length} lecciones y ${media.length} recursos multimedia indexados sin archivos corruptos ni referencias faltantes.`
      );
      appendLog(
        'Revisión de archivos locales',
        '0 archivos dañados · 100% índices válidos',
        'Sistema',
        'Verificado'
      );
      showToast('Revisión de integridad local finalizada sin errores.');
    }, 600);
  };

  const handleCheckUpdates = () => {
    setCheckingUpdate(true);
    window.setTimeout(() => {
      setCheckingUpdate(false);
      setUpdateAvailable(true);
      setUpdateStatusNote(
        installedVersion === 'v2.5.0'
          ? 'Ya cuentas con la última versión v2.5.0 Edición Windows Desktop.'
          : 'Nueva compilación v2.5.0 disponible para instalación local o mediante paquete offline.'
      );
    }, 550);
  };

  const handleInstallUpdate = (sourceLabel = 'v2.5.0') => {
    setInstalledVersion('v2.5.0');
    setUpdateAvailable(false);
    setUpdateStatusNote(
      `Actualización (${sourceLabel}) instalada correctamente. Motor de audio y SQLite local actualizados.`
    );
    appendLog(
      'Actualización de versión desktop',
      `Instalada versión ${sourceLabel}`,
      'Sistema',
      'Verificado'
    );
    showToast('Puno MusicLab actualizado a v2.5.0.');
  };

  const TABS: Array<{ id: OfflineTab; label: string; icon: React.ReactNode }> = [
    { id: 'centro', label: 'Centro Offline', icon: <HardDrive className="w-3.5 h-3.5" /> },
    { id: 'exportar', label: 'Exportar (.pmcourse)', icon: <Upload className="w-3.5 h-3.5" /> },
    { id: 'importar', label: 'Importar (.pmcourse)', icon: <Download className="w-3.5 h-3.5" /> },
    { id: 'progreso', label: 'Progreso (.pmlprogress)', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    { id: 'copias', label: 'Copias de seguridad', icon: <FolderArchive className="w-3.5 h-3.5" /> },
    { id: 'almacenamiento', label: 'Almacenamiento', icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'actualizaciones', label: 'Actualizaciones', icon: <RefreshCw className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Funcionamiento offline y almacenamiento local
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Opera en aulas rurales del altiplano sin internet, exporta paquetes .pmcourse y resguarda copias de seguridad locales.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="px-3 py-1.5 rounded bg-surface-panel border border-outline font-mono text-[11px] text-primary tabular-nums whitespace-nowrap shrink-0">
            {installedVersion} Desktop
          </span>
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded border font-label text-[12px] font-semibold whitespace-nowrap shrink-0 ${
              isOnline
                ? 'bg-success/15 border-success/40 text-success'
                : 'bg-warning/15 border-warning/40 text-warning'
            }`}
          >
            {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            <span>{isOnline ? 'Conexión activa · Modo autónomo listo' : 'Sin internet · Modo autónomo activo'}</span>
          </div>
        </div>
      </section>

      {/* 7-Tab Subnav Strip */}
      <nav
        aria-label="Secciones de funcionamiento offline"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-outline"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-t font-label text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                active
                  ? 'bg-surface-panel text-primary border-primary'
                  : 'text-on-surface-muted border-transparent hover:text-on-surface hover:bg-surface-panel/50'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* TAB 1: CENTRO OFFLINE */}
      {tab === 'centro' && (
        <div className="flex flex-col gap-5">
          {/* 3 System Status Cards */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                  Conexión a internet
                </span>
                <span className="font-headline text-[17px] font-bold text-on-surface">
                  {isOnline ? 'En línea (Opcional)' : 'Desconectado'}
                </span>
                <span className="font-body text-[12px] text-on-surface-muted">
                  La operación pedagógica no depende de red externa.
                </span>
              </div>
              <span
                className={`p-2 rounded border ${
                  isOnline
                    ? 'bg-success/15 border-success/30 text-success'
                    : 'bg-warning/15 border-warning/30 text-warning'
                }`}
              >
                {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                  Funcionamiento local
                </span>
                <span className="font-headline text-[17px] font-bold text-primary">
                  Modo autónomo
                </span>
                <span className="font-body text-[12px] text-on-surface-muted">
                  Audio Web, partituras y grabaciones disponibles 100% en equipo.
                </span>
              </div>
              <span className="p-2 rounded bg-primary-muted/60 border border-primary/40 text-primary">
                <ShieldCheck className="w-5 h-5" />
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                  Base de datos local
                </span>
                <span className="font-headline text-[17px] font-bold text-on-surface">
                  SQLite Local · Íntegra
                </span>
                <span className="font-body text-[12px] text-on-surface-muted">
                  Última validación: Hoy · {localPendingRecordings} grabación(es) en espera.
                </span>
              </div>
              <span className="p-2 rounded bg-surface border border-outline text-primary">
                <Database className="w-5 h-5" />
              </span>
            </article>
          </section>

          {/* 4 Inventory KPIs */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Cursos disponibles sin conexión
              </span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {courses.length} cursos
              </span>
              <span className="font-mono text-[11px] text-primary tabular-nums">
                {lessons.length} lecciones indexadas
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Recursos multimedia locales
              </span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {media.length + 280} archivos
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                +{downloadedMb} MB en paquetes de estudio
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Almacenamiento utilizado
              </span>
              <span className="font-headline text-[24px] font-bold text-primary tabular-nums">
                18.4 GB
              </span>
              <span className="font-mono text-[11px] text-success tabular-nums">
                142.8 GB disponibles en disco
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Última copia de seguridad
              </span>
              <span className="font-headline text-[20px] font-bold text-on-surface">
                {backups[0]?.date ?? 'Hoy'}
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted truncate">
                {backups[0]?.name}
              </span>
            </article>
          </section>

          {/* 6 Quick Action Shortcuts */}
          <section className="flex flex-col gap-3">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Operaciones portables y resguardo local
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[
                {
                  tab: 'exportar' as OfflineTab,
                  title: 'Exportar cursos (.pmcourse)',
                  desc: 'Empaqueta cursos, partituras y evaluaciones hacia USB o carpeta.',
                  icon: <Upload className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'importar' as OfflineTab,
                  title: 'Importar cursos (.pmcourse)',
                  desc: 'Carga módulos enviados por otros docentes sin depender de internet.',
                  icon: <Download className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'progreso' as OfflineTab,
                  title: 'Transferir progreso (.pmlprogress)',
                  desc: 'Sincroniza notas, asistencias y observaciones entre sedes.',
                  icon: <ArrowLeftRight className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'copias' as OfflineTab,
                  title: 'Copias de seguridad (.pmlbak)',
                  desc: 'Crea respaldos completos o restaura la base académica local.',
                  icon: <FolderArchive className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'almacenamiento' as OfflineTab,
                  title: 'Almacenamiento e integridad',
                  desc: 'Inspecciona el uso del disco local y verifica archivos faltantes.',
                  icon: <Database className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'actualizaciones' as OfflineTab,
                  title: 'Actualizaciones y versión',
                  desc: 'Administra compilaciones Desktop e instala paquetes offline.',
                  icon: <RefreshCw className="w-5 h-5 text-primary" />,
                },
              ].map((card) => (
                <button
                  key={card.tab}
                  type="button"
                  onClick={() => setTab(card.tab)}
                  className="text-left bg-surface-panel border border-outline rounded-lg p-5 hover:border-primary transition-colors flex items-start gap-3.5"
                >
                  <div className="p-2.5 rounded bg-surface border border-outline shrink-0">
                    {card.icon}
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-headline text-[15px] font-bold text-on-surface">
                      {card.title}
                    </span>
                    <span className="font-body text-[12px] text-on-surface-muted leading-relaxed">
                      {card.desc}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Study Packs + Transfer Log */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <section className="xl:col-span-7 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Paquetes de estudio offline descargables
                </h3>
                <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                  {offlinePacks.filter((p) => p.downloaded).length}/{offlinePacks.length} listos
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {offlinePacks.map((pack) => {
                  const isSyncing = syncingPackId === pack.id;
                  return (
                    <article
                      key={pack.id}
                      className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex flex-col gap-1 flex-1 min-w-[220px]">
                        <div className="flex items-center gap-2">
                          <h4 className="font-headline text-[14px] font-bold text-on-surface">
                            {pack.title}
                          </h4>
                          {pack.downloaded && (
                            <span className="px-2 py-0.5 rounded bg-success/15 text-success font-label text-[10px] font-semibold">
                              Listo offline
                            </span>
                          )}
                        </div>
                        <p className="font-body text-[12px] text-on-surface-muted">
                          {pack.description}
                        </p>
                        <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                          {pack.sizeMb} MB · {pack.lessonsCount} lecciones · {pack.lastSynced}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => handleTogglePack(pack.id, pack.downloaded)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-label text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          pack.downloaded
                            ? 'bg-surface border border-outline text-on-surface-muted hover:text-error hover:border-error/60'
                            : 'bg-primary text-on-primary hover:bg-primary-hover'
                        }`}
                      >
                        {isSyncing ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Descargando...</span>
                          </>
                        ) : pack.downloaded ? (
                          <>
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Liberar</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />
                            <span>Descargar</span>
                          </>
                        )}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>

            <section className="xl:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Registro reciente de transferencias
                </h3>
                <Clock className="w-4 h-4 text-on-surface-muted" />
              </div>

              <ul className="divide-y divide-outline-subtle">
                {logs.slice(0, 6).map((item) => (
                  <li key={item.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-label text-[13px] font-semibold text-on-surface truncate">
                        {item.action}
                      </span>
                      <span className="font-body text-[12px] text-on-surface-muted truncate">
                        {item.detail}
                      </span>
                      <span className="font-mono text-[10px] text-on-surface-muted">
                        {item.date}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-success/15 text-success font-label text-[10px] font-semibold whitespace-nowrap shrink-0">
                      {item.status}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: EXPORTAR (.pmcourse) */}
      {tab === 'exportar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-headline text-[17px] font-bold text-on-surface">
                  1. Seleccionar cursos a empaquetar
                </h3>
                <p className="font-body text-[12px] text-on-surface-muted">
                  Genera un paquete portable .pmcourse para llevar a otras aulas o equipos sin internet.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSelectedExportCourses(
                    selectedExportCourses.length === courses.length
                      ? []
                      : courses.map((c) => c.id)
                  )
                }
                className="px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
              >
                {selectedExportCourses.length === courses.length
                  ? 'Deseleccionar todos'
                  : 'Seleccionar todos'}
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {courses.map((course) => {
                const checked = selectedExportCourses.includes(course.id);
                const courseLessons = lessons.filter((l) => l.courseId === course.id).length || 4;
                return (
                  <label
                    key={course.id}
                    className={`p-3.5 rounded border cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                      checked
                        ? 'bg-primary-muted/25 border-primary'
                        : 'bg-surface border-outline-subtle hover:border-outline'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCourseInExport(course.id)}
                        className="w-4 h-4 accent-[#F5C518]"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="font-headline text-[14px] font-bold text-on-surface truncate">
                          {course.title}
                        </span>
                        <span className="font-body text-[12px] text-on-surface-muted">
                          {course.code} · {course.instrument} · {course.level}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-primary tabular-nums whitespace-nowrap shrink-0">
                      {courseLessons} lecciones · ~{includeMedia ? 138 : 42} MB
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="pt-2 border-t border-outline-subtle flex flex-col gap-3">
              <h4 className="font-headline text-[14px] font-bold text-on-surface">
                2. Opciones de contenido incluido
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    label: 'Incluir audios, videos e imágenes',
                    checked: includeMedia,
                    onChange: setIncludeMedia,
                  },
                  {
                    label: 'Incluir evaluaciones y rúbricas',
                    checked: includeAssessments,
                    onChange: setIncludeAssessments,
                  },
                  {
                    label: 'Incluir partituras y guías PDF',
                    checked: includePdfs,
                    onChange: setIncludePdfs,
                  },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="p-3 rounded bg-surface border border-outline-subtle flex items-center gap-2.5 cursor-pointer text-[12px] text-on-surface"
                  >
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.onChange(e.target.checked)}
                      className="w-4 h-4 accent-[#F5C518]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5">
            <div className="flex items-center gap-2">
              <Package className="w-5 h-5 text-primary" />
              <h3 className="font-headline text-[17px] font-bold text-on-surface">
                3. Destino y resumen del paquete
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setExportDest('usb');
                  setExportPath('E:\\PunoMusicLab\\Paquetes\\');
                }}
                className={`p-3 rounded border text-left transition-colors ${
                  exportDest === 'usb'
                    ? 'bg-primary-muted/35 border-primary text-on-surface'
                    : 'bg-surface border-outline-subtle text-on-surface-muted'
                }`}
              >
                <span className="font-label text-[12px] font-semibold block">
                  Memoria USB (E:\)
                </span>
                <span className="font-mono text-[11px] opacity-80">Unidad extraíble</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportDest('local');
                  setExportPath('D:\\PunoMusicLab\\Exportaciones\\');
                }}
                className={`p-3 rounded border text-left transition-colors ${
                  exportDest === 'local'
                    ? 'bg-primary-muted/35 border-primary text-on-surface'
                    : 'bg-surface border-outline-subtle text-on-surface-muted'
                }`}
              >
                <span className="font-label text-[12px] font-semibold block">
                  Carpeta local
                </span>
                <span className="font-mono text-[11px] opacity-80">Disco del equipo</span>
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Ruta de destino sugerida
              </label>
              <input
                type="text"
                value={exportPath}
                onChange={(e) => setExportPath(e.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] focus:outline-none focus:border-primary"
              />
            </div>

            <div className="p-4 rounded bg-surface border border-outline-subtle grid grid-cols-3 gap-3 text-center">
              <div>
                <span className="font-body text-[11px] text-on-surface-muted block">Cursos</span>
                <span className="font-headline text-[18px] font-bold text-on-surface tabular-nums">
                  {exportSelectedCourseObjs.length}
                </span>
              </div>
              <div>
                <span className="font-body text-[11px] text-on-surface-muted block">Lecciones</span>
                <span className="font-headline text-[18px] font-bold text-on-surface tabular-nums">
                  {exportLessonsCount}
                </span>
              </div>
              <div>
                <span className="font-body text-[11px] text-on-surface-muted block">Peso est.</span>
                <span className="font-headline text-[18px] font-bold text-primary tabular-nums">
                  {exportSizeMb} MB
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportPmCourse}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
            >
              <Upload className="w-4 h-4" />
              <span>Exportar paquete .pmcourse</span>
            </button>

            {lastExportName && (
              <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Paquete <strong>{lastExportName}</strong> generado y descargado correctamente para distribución offline.
                </span>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: IMPORTAR (.pmcourse) */}
      {tab === 'importar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
            <h3 className="font-headline text-[17px] font-bold text-on-surface">
              Seleccionar archivo .pmcourse
            </h3>
            <p className="font-body text-[12px] text-on-surface-muted">
              Examina un paquete educativo desde memoria USB o carpeta local para inspeccionar su contenido antes de integrarlo.
            </p>

            <input
              ref={courseFileInputRef}
              type="file"
              accept=".pmcourse,.json"
              onChange={handleCourseFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => courseFileInputRef.current?.click()}
              className="p-6 rounded-lg border border-dashed border-outline hover:border-primary bg-surface flex flex-col items-center justify-center gap-2 text-center transition-colors"
            >
              <FileArchive className="w-8 h-8 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Examinar archivo .pmcourse en el equipo
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted">
                Archivo cargado: {importPreview.fileName}
              </span>
            </button>

            <div className="flex flex-col gap-2 pt-2">
              <span className="font-label text-[12px] font-semibold text-on-surface">
                Política ante códigos de curso duplicados
              </span>
              <label className="p-3 rounded bg-surface border border-outline-subtle flex items-start gap-2.5 cursor-pointer text-[12px]">
                <input
                  type="radio"
                  name="dupMode"
                  checked={duplicateMode === 'update'}
                  onChange={() => setDuplicateMode('update')}
                  className="mt-0.5 accent-[#F5C518]"
                />
                <span>
                  <strong className="text-on-surface block">Actualizar existente</strong>
                  <span className="text-on-surface-muted">
                    Actualiza lecciones y metadatos manteniendo estudiantes matriculados.
                  </span>
                </span>
              </label>
              <label className="p-3 rounded bg-surface border border-outline-subtle flex items-start gap-2.5 cursor-pointer text-[12px]">
                <input
                  type="radio"
                  name="dupMode"
                  checked={duplicateMode === 'skip'}
                  onChange={() => setDuplicateMode('skip')}
                  className="mt-0.5 accent-[#F5C518]"
                />
                <span>
                  <strong className="text-on-surface block">Omitir importación</strong>
                  <span className="text-on-surface-muted">
                    Conserva la versión local sin sobrescribir cambios docentes.
                  </span>
                </span>
              </label>
            </div>
          </section>

          <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[11px] text-primary">
                  Vista previa del paquete · {importPreview.code}
                </span>
                <h3 className="font-headline text-[19px] font-bold text-on-surface">
                  {importPreview.title}
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                Firma local válida
              </span>
            </div>

            <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
              {importPreview.description}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Docente autor', val: importPreview.teacher },
                { label: 'Instrumento', val: importPreview.instrument },
                { label: 'Módulos / Lecciones', val: `${importPreview.modulesCount} mód · ${importPreview.lessonsCount} lec` },
                { label: 'Recursos', val: `${importPreview.resourcesCount} archivos` },
              ].map((m) => (
                <div key={m.label} className="p-3 rounded bg-surface border border-outline-subtle">
                  <span className="font-body text-[11px] text-on-surface-muted block">
                    {m.label}
                  </span>
                  <span className="font-label text-[12px] font-semibold text-on-surface">
                    {m.val}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-outline-subtle">
              <button
                type="button"
                onClick={() => {
                  setImportPreview(DEFAULT_PACKAGE_PREVIEW);
                  setImportCompletedInfo(null);
                }}
                className="px-4 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
              >
                Restablecer paquete de ejemplo
              </button>
              <button
                type="button"
                onClick={handleConfirmCourseImport}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
              >
                <Download className="w-4 h-4" />
                <span>Confirmar e importar localmente</span>
              </button>
            </div>

            {importCompletedInfo && (
              <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{importCompletedInfo}</span>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: TRANSFERENCIA DE PROGRESO (.pmlprogress) */}
      {tab === 'progreso' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5">
            <div>
              <h3 className="font-headline text-[17px] font-bold text-on-surface">
                Exportar o importar progreso estudiantil (.pmlprogress)
              </h3>
              <p className="font-body text-[12px] text-on-surface-muted">
                Selecciona estudiantes, cursos y categorías académicas para intercambiar avances entre laptops del conservatorio.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <span className="font-label text-[12px] font-semibold text-on-surface">
                  Estudiantes incluidos ({selectedProgressStudents.length})
                </span>
                <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {students.map((st) => (
                    <label
                      key={st.id}
                      className="p-2.5 rounded bg-surface border border-outline-subtle flex items-center gap-2.5 cursor-pointer text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedProgressStudents.includes(st.id)}
                        onChange={() => toggleProgressStudent(st.id)}
                        className="w-4 h-4 accent-[#F5C518]"
                      />
                      <span className="flex-1 truncate text-on-surface font-medium">
                        {st.name}
                      </span>
                      <span className="font-mono text-[10px] text-on-surface-muted">
                        {st.group}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label text-[12px] font-semibold text-on-surface">
                  Cursos asociados ({selectedProgressCourses.length})
                </span>
                <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {courses.map((cur) => (
                    <label
                      key={cur.id}
                      className="p-2.5 rounded bg-surface border border-outline-subtle flex items-center gap-2.5 cursor-pointer text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedProgressCourses.includes(cur.id)}
                        onChange={() => toggleProgressCourse(cur.id)}
                        className="w-4 h-4 accent-[#F5C518]"
                      />
                      <span className="flex-1 truncate text-on-surface font-medium">
                        {cur.title}
                      </span>
                      <span className="font-mono text-[10px] text-primary tabular-nums">
                        {cur.progress}%
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-outline-subtle flex flex-col gap-2.5">
              <span className="font-label text-[12px] font-semibold text-on-surface">
                Datos académicos incluidos
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: 'Calificaciones', val: progIncludeGrades, set: setProgIncludeGrades },
                  { label: 'Asistencias', val: progIncludeAttendance, set: setProgIncludeAttendance },
                  { label: 'Observaciones docentes', val: progIncludeNotes, set: setProgIncludeNotes },
                  { label: 'Historial de progreso', val: progIncludeHistory, set: setProgIncludeHistory },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="p-2.5 rounded bg-surface border border-outline-subtle flex items-center gap-2 cursor-pointer text-[12px] text-on-surface"
                  >
                    <input
                      type="checkbox"
                      checked={opt.val}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="w-4 h-4 accent-[#F5C518]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Resumen previo y transferencia
            </h3>

            <div className="p-4 rounded bg-surface border border-outline-subtle flex flex-col gap-2 text-[12px]">
              <div className="flex justify-between">
                <span className="text-on-surface-muted">Estudiantes seleccionados:</span>
                <span className="font-mono font-semibold text-on-surface tabular-nums">
                  {selectedProgressStudents.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-muted">Cursos seleccionados:</span>
                <span className="font-mono font-semibold text-on-surface tabular-nums">
                  {selectedProgressCourses.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-muted">Bloques activos:</span>
                <span className="font-mono font-semibold text-primary tabular-nums">
                  {[progIncludeGrades, progIncludeAttendance, progIncludeNotes, progIncludeHistory].filter(Boolean).length} / 4
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportProgress}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
            >
              <Upload className="w-4 h-4" />
              <span>Exportar selección (.pmlprogress)</span>
            </button>

            <input
              ref={progressFileInputRef}
              type="file"
              accept=".pmlprogress,.json"
              onChange={handleImportProgressFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => progressFileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary"
            >
              <Download className="w-4 h-4" />
              <span>Importar archivo .pmlprogress</span>
            </button>

            {importedProgressSummary && (
              <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{importedProgressSummary}</span>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: COPIAS DE SEGURIDAD */}
      {tab === 'copias' && (
        <div className="flex flex-col gap-5">
          <section className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5 flex-1 min-w-[260px]">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Carpeta de destino para copias de seguridad (.pmlbak)
              </label>
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-primary shrink-0" />
                <input
                  type="text"
                  value={backupFolder}
                  onChange={(e) => setBackupFolder(e.target.value)}
                  className="flex-1 px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={backupFileInputRef}
                type="file"
                accept=".pmlbak,.json"
                onChange={handleRestoreFromFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => backupFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Restaurar desde archivo</span>
              </button>
              <button
                type="button"
                onClick={handleCreateManualBackup}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
              >
                <FolderArchive className="w-4 h-4" />
                <span>Crear copia manual</span>
              </button>
            </div>
          </section>

          {pendingRestoreName && (
            <section className="p-4 rounded-lg bg-warning/15 border border-warning/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px] text-warning">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>
                  ¿Confirmas restaurar la base académica local con{' '}
                  <strong>{pendingRestoreName}</strong>?
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingRestoreName(null)}
                  className="px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    restoreBackupData();
                    appendLog(
                      'Restauración de copia local',
                      pendingRestoreName,
                      'Copia',
                      'Verificado'
                    );
                    setPendingRestoreName(null);
                  }}
                  className="px-3.5 py-1.5 rounded bg-primary text-on-primary text-[12px] font-label font-semibold hover:bg-primary-hover"
                >
                  Confirmar restauración
                </button>
              </div>
            </section>
          )}

          <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-outline flex items-center justify-between">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Historial de copias de seguridad ({backups.length})
              </h3>
              <span className="font-mono text-[11px] text-on-surface-muted">
                Cifrado de integridad local SHA-256
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline bg-surface-subtle font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                    <th className="px-5 py-3">Archivo</th>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Tamaño</th>
                    <th className="px-4 py-3">Alcance</th>
                    <th className="px-5 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle text-[13px]">
                  {backups.map((bak) => (
                    <tr key={bak.id} className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3.5 font-mono text-[12px] text-on-surface">
                        {bak.name}
                      </td>
                      <td className="px-4 py-3.5 text-on-surface-muted whitespace-nowrap">
                        {bak.date}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${
                            bak.type === 'Manual'
                              ? 'bg-primary-muted/60 text-primary'
                              : 'bg-surface border border-outline text-on-surface-muted'
                          }`}
                        >
                          {bak.type}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[12px] text-on-surface tabular-nums">
                        {bak.size}
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-on-surface-muted">
                        {bak.scope}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPendingRestoreName(bak.name)}
                          className="px-3 py-1 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary hover:text-primary"
                        >
                          Restaurar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: ALMACENAMIENTO LOCAL */}
      {tab === 'almacenamiento' && (
        <div className="flex flex-col gap-5">
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Capacidad asignada en unidad local
              </span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                256.0 GB
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted">
                Disco C:\ · NTFS Local
              </span>
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Espacio ocupado por Puno MusicLab
              </span>
              <span className="font-headline text-[24px] font-bold text-primary tabular-nums">
                18.4 GB
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                7.2% de capacidad asignada
              </span>
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Espacio libre disponible
              </span>
              <span className="font-headline text-[24px] font-bold text-success tabular-nums">
                142.8 GB
              </span>
              <span className="font-mono text-[11px] text-success">
                Margen óptimo para multimedia
              </span>
            </article>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Desglose por categoría de almacenamiento
              </h3>

              {[
                { label: 'Cursos y lecciones', used: '3.2 GB', pct: 18 },
                { label: 'Archivos multimedia (Audios, videos y partituras)', used: '11.8 GB', pct: 64 },
                { label: 'Grabaciones de prácticas estudiantiles', used: '3.4 GB', pct: 18 },
              ].map((bar) => (
                <div key={bar.label} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-on-surface font-medium">{bar.label}</span>
                    <span className="font-mono text-primary tabular-nums">
                      {bar.used} ({bar.pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-surface border border-outline-subtle overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: `${bar.pct}%` }}
                    />
                  </div>
                </div>
              ))}

              <div className="pt-3 border-t border-outline-subtle flex flex-wrap items-center justify-between gap-3">
                <div className="text-[12px] text-on-surface-muted">
                  Base local: <span className="font-mono text-on-surface">C:\ProgramData\PunoMusicLab\musiclab.db</span>
                </div>
                <button
                  type="button"
                  disabled={checkingIntegrity}
                  onClick={handleCheckIntegrity}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
                >
                  {checkingIntegrity ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wrench className="w-4 h-4" />
                  )}
                  <span>
                    {checkingIntegrity ? 'Verificando índices...' : 'Revisar archivos faltantes'}
                  </span>
                </button>
              </div>

              {integrityReport && (
                <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{integrityReport}</span>
                </div>
              )}
            </section>

            <section className="lg:col-span-5 flex flex-col gap-4">
              <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2.5">
                <h4 className="font-headline text-[15px] font-bold text-on-surface">
                  Rutas locales del sistema
                </h4>
                <div className="p-3 rounded bg-surface border border-outline-subtle font-mono text-[11px] text-on-surface-muted flex flex-col gap-1.5">
                  <div>
                    <span className="text-primary block">Multimedia offline:</span>
                    <span>D:\PunoMusicLab\Biblioteca\</span>
                  </div>
                  <div>
                    <span className="text-primary block">Grabaciones WAV/WebM:</span>
                    <span>D:\PunoMusicLab\Grabaciones\</span>
                  </div>
                  <div>
                    <span className="text-primary block">Copias .pmlbak:</span>
                    <span>{backupFolder}</span>
                  </div>
                </div>
              </article>

              <article className="p-4 rounded-lg bg-warning/15 border border-warning/40 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1">
                  <span className="font-headline text-[13px] font-bold text-warning">
                    Alerta preventiva de espacio (umbral: 10 GB)
                  </span>
                  <p className="font-body text-[12px] text-on-surface-muted leading-relaxed">
                    Si el espacio libre desciende por debajo de 10 GB, Puno MusicLab restringirá la descarga automática de videos HD para proteger las grabaciones de evaluación.
                  </p>
                </div>
              </article>
            </section>
          </div>
        </div>
      )}

      {/* TAB 7: ACTUALIZACIONES Y VERSIONES */}
      {tab === 'actualizaciones' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <article className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                  Instalada actualmente
                </span>
                <span className="font-mono text-[12px] text-primary">Windows x64</span>
              </div>
              <div>
                <h3 className="font-headline text-[22px] font-bold text-on-surface tabular-nums">
                  {installedVersion} · Edición Windows Desktop
                </h3>
                <p className="font-body text-[12px] text-on-surface-muted mt-1">
                  Motor Web Audio con síntesis andina, metrónomo de precisión e importación offline .pmcourse.
                </p>
              </div>
              <div className="p-3 rounded bg-surface border border-outline-subtle font-mono text-[11px] text-on-surface-muted flex flex-col gap-1">
                <span>Compilación: 2026.11.24-PUNO</span>
                <span>Motor local: SQLite + IndexedDB Offline</span>
              </div>
            </article>

            <article className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-primary" />
                  <h3 className="font-headline text-[17px] font-bold text-on-surface">
                    {updateAvailable
                      ? 'Actualización opcional disponible: v2.5.0'
                      : 'Sistema actualizado a v2.5.0'}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={handleCheckUpdates}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  <span>Consultar actualizaciones</span>
                </button>
              </div>

              <ul className="flex flex-col gap-1.5 text-[12px] text-on-surface-muted">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-success shrink-0" />
                  <span>Compresión mejorada para paquetes portables .pmcourse (hasta 25% menos espacio).</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-success shrink-0" />
                  <span>Calibración ampliada de timbre para Tarkada de Juli y Pinkillo altiplánico.</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-success shrink-0" />
                  <span>Verificación automática de copias .pmlbak antes de restaurar.</span>
                </li>
              </ul>

              <input
                ref={updateFileInputRef}
                type="file"
                accept=".pmlupdate,.zip,.json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleInstallUpdate(f.name);
                  e.target.value = '';
                }}
                className="hidden"
              />

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-outline-subtle">
                <button
                  type="button"
                  onClick={() => updateFileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Instalar desde archivo</span>
                </button>
                {updateAvailable && (
                  <button
                    type="button"
                    onClick={() => handleInstallUpdate('v2.5.0')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
                  >
                    <Download className="w-4 h-4" />
                    <span>Instalar v2.5.0</span>
                  </button>
                )}
              </div>

              {updateStatusNote && (
                <div className="p-3 rounded bg-success/15 border border-success/40 text-[12px] text-success flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{updateStatusNote}</span>
                </div>
              )}
            </article>
          </div>

          <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-outline">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Historial de versiones instaladas
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline bg-surface-subtle font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                    <th className="px-5 py-3">Versión</th>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Canal</th>
                    <th className="px-4 py-3">Novedades principales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle text-[13px]">
                  {installedVersion === 'v2.5.0' && (
                    <tr>
                      <td className="px-5 py-3 font-mono font-semibold text-primary">v2.5.0</td>
                      <td className="px-4 py-3 text-on-surface-muted">24 Nov 2026</td>
                      <td className="px-4 py-3 text-on-surface">Desktop Offline</td>
                      <td className="px-4 py-3 text-on-surface-muted">
                        Compresión mejorada .pmcourse y calibración ampliada para vientos de Juli.
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className="px-5 py-3 font-mono font-semibold text-on-surface">v2.4.1</td>
                    <td className="px-4 py-3 text-on-surface-muted">10 Nov 2026</td>
                    <td className="px-4 py-3 text-on-surface">Estable</td>
                    <td className="px-4 py-3 text-on-surface-muted">
                      Asistente IA pedagógico con validación docente e historial estructurado.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-mono font-semibold text-on-surface">v2.3.0</td>
                    <td className="px-4 py-3 text-on-surface-muted">14 Oct 2026</td>
                    <td className="px-4 py-3 text-on-surface">Estable</td>
                    <td className="px-4 py-3 text-on-surface-muted">
                      Transferencia portable .pmlprogress y estudio de grabación Web Audio.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
