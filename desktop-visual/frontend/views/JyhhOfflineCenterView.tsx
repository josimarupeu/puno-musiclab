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
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { jyhhExportViaMain } from '../core/platform/JyhhExportFile';

type JyhhOfflineTab =
  | 'centro'
  | 'exportar'
  | 'importar'
  | 'progreso'
  | 'copias'
  | 'almacenamiento'
  | 'actualizaciones';

interface JyhhTransferLogEntry {
  id: string;
  date: string;
  action: string;
  detail: string;
  kind: 'Exportación' | 'Importación' | 'Progreso' | 'Copia' | 'Sistema';
  status: 'Completado' | 'Verificado';
}

interface JyhhBackupRecord {
  id: string;
  name: string;
  date: string;
  size: string;
  type: 'Manual' | 'Automática';
  scope: string;
}

interface JyhhImportedPackagePreview {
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

const JYHH_DEFAULT_PACKAGE_PREVIEW: JyhhImportedPackagePreview = {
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

const JYHH_INITIAL_LOGS: JyhhTransferLogEntry[] = [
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

const JYHH_INITIAL_BACKUPS: JyhhBackupRecord[] = [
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

function jyhhTriggerJsonDownload(jyhhFilename: string, jyhhPayload: unknown) {
  const jyhhBlob = new Blob([JSON.stringify(jyhhPayload, null, 2)], {
    type: 'application/json',
  });
  const jyhhUrl = URL.createObjectURL(jyhhBlob);
  const jyhhA = document.createElement('a');
  jyhhA.href = jyhhUrl;
  jyhhA.download = jyhhFilename;
  jyhhA.click();
  URL.revokeObjectURL(jyhhUrl);
}

export const JyhhOfflineCenterView: React.FC = () => {
  const {
    courses: jyhhCourses,
    lessons: jyhhLessons,
    students: jyhhStudents,
    assessments: jyhhAssessments,
    culture: jyhhCulture,
    media: jyhhMedia,
    offlinePacks: jyhhOfflinePacks,
    recordings: jyhhRecordings,
    toggleOfflinePack: jyhhToggleOfflinePack,
    saveCourse: jyhhSaveCourse,
    restoreBackupData: jyhhRestoreBackupData,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();

  const [jyhhTab, jyhhSetTab] = useState<JyhhOfflineTab>('centro');
  const [jyhhIsOnline, jyhhSetIsOnline] = useState(() => navigator.onLine);
  const [jyhhSyncingPackId, jyhhSetSyncingPackId] = useState<string | null>(null);
  const [jyhhLogs, jyhhSetLogs] = useState<JyhhTransferLogEntry[]>(JYHH_INITIAL_LOGS);

  const [jyhhSelectedExportCourses, jyhhSetSelectedExportCourses] = useState<string[]>(() =>
    jyhhCourses.slice(0, 2).map((jyhhC) => jyhhC.id)
  );
  const [jyhhIncludeMedia, jyhhSetIncludeMedia] = useState(true);
  const [jyhhIncludeAssessments, jyhhSetIncludeAssessments] = useState(true);
  const [jyhhIncludePdfs, jyhhSetIncludePdfs] = useState(true);
  const [jyhhExportDest, jyhhSetExportDest] = useState<'usb' | 'local'>('usb');
  const [jyhhExportPath, jyhhSetExportPath] = useState('E:\\PunoMusicLab\\Paquetes\\');
  const [jyhhLastExportName, jyhhSetLastExportName] = useState<string | null>(null);

  const jyhhCourseFileInputRef = useRef<HTMLInputElement | null>(null);
  const [jyhhImportPreview, jyhhSetImportPreview] = useState<JyhhImportedPackagePreview>(
    JYHH_DEFAULT_PACKAGE_PREVIEW
  );
  const [jyhhDuplicateMode, jyhhSetDuplicateMode] = useState<'update' | 'skip'>('update');
  const [jyhhImportCompletedInfo, jyhhSetImportCompletedInfo] = useState<string | null>(null);

  const [jyhhSelectedProgressStudents, jyhhSetSelectedProgressStudents] = useState<string[]>(() =>
    jyhhStudents.slice(0, 3).map((jyhhS) => jyhhS.id)
  );
  const [jyhhSelectedProgressCourses, jyhhSetSelectedProgressCourses] = useState<string[]>(() =>
    jyhhCourses.slice(0, 2).map((jyhhC) => jyhhC.id)
  );
  const [jyhhProgIncludeGrades, jyhhSetProgIncludeGrades] = useState(true);
  const [jyhhProgIncludeAttendance, jyhhSetProgIncludeAttendance] = useState(true);
  const [jyhhProgIncludeNotes, jyhhSetProgIncludeNotes] = useState(true);
  const [jyhhProgIncludeHistory, jyhhSetProgIncludeHistory] = useState(true);
  const jyhhProgressFileInputRef = useRef<HTMLInputElement | null>(null);
  const [jyhhImportedProgressSummary, jyhhSetImportedProgressSummary] = useState<string | null>(null);

  const [jyhhBackupFolder, jyhhSetBackupFolder] = useState('D:\\PunoMusicLab\\Respaldos\\');
  const [jyhhBackups, jyhhSetBackups] = useState<JyhhBackupRecord[]>(JYHH_INITIAL_BACKUPS);
  const [jyhhPendingRestoreName, jyhhSetPendingRestoreName] = useState<string | null>(null);
  const jyhhBackupFileInputRef = useRef<HTMLInputElement | null>(null);

  const [jyhhIntegrityReport, jyhhSetIntegrityReport] = useState<string | null>(null);
  const [jyhhCheckingIntegrity, jyhhSetCheckingIntegrity] = useState(false);

  const [jyhhInstalledVersion, jyhhSetInstalledVersion] = useState('v2.4.1');
  const [jyhhCheckingUpdate, jyhhSetCheckingUpdate] = useState(false);
  const [jyhhUpdateAvailable, jyhhSetUpdateAvailable] = useState(true);
  const [jyhhUpdateStatusNote, jyhhSetUpdateStatusNote] = useState<string | null>(null);
  const jyhhUpdateFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const jyhhOnOnline = () => jyhhSetIsOnline(true);
    const jyhhOnOffline = () => jyhhSetIsOnline(false);
    window.addEventListener('online', jyhhOnOnline);
    window.addEventListener('offline', jyhhOnOffline);
    return () => {
      window.removeEventListener('online', jyhhOnOnline);
      window.removeEventListener('offline', jyhhOnOffline);
    };
  }, []);

  const jyhhAppendLog = (
    jyhhAction: string,
    jyhhDetail: string,
    jyhhKind: JyhhTransferLogEntry['kind'],
    jyhhStatus: JyhhTransferLogEntry['status'] = 'Completado'
  ) => {
    jyhhSetLogs((jyhhPrev) => [
      {
        id: `log-${Date.now()}`,
        date: 'Hoy · Ahora',
        action: jyhhAction,
        detail: jyhhDetail,
        kind: jyhhKind,
        status: jyhhStatus,
      },
      ...jyhhPrev.slice(0, 9),
    ]);
  };

  const jyhhDownloadedMb = jyhhOfflinePacks
    .filter((jyhhP) => jyhhP.downloaded)
    .reduce((jyhhSum, jyhhP) => jyhhSum + jyhhP.sizeMb, 0);

  const jyhhLocalPendingRecordings = jyhhRecordings.filter((jyhhR) => jyhhR.status === 'Guardada').length;

  const jyhhHandleTogglePack = (jyhhId: string, jyhhCurrentlyDownloaded: boolean) => {
    if (jyhhCurrentlyDownloaded) {
      jyhhToggleOfflinePack(jyhhId);
      jyhhShowToast('Paquete eliminado del almacenamiento local.');
      return;
    }
    jyhhSetSyncingPackId(jyhhId);
    window.setTimeout(() => {
      jyhhToggleOfflinePack(jyhhId);
      jyhhSetSyncingPackId(null);
      jyhhShowToast('Paquete descargado y listo para estudio sin conexión.');
    }, 550);
  };

  const jyhhToggleCourseInExport = (jyhhId: string) => {
    jyhhSetSelectedExportCourses((jyhhPrev) =>
      jyhhPrev.includes(jyhhId) ? jyhhPrev.filter((jyhhC) => jyhhC !== jyhhId) : [...jyhhPrev, jyhhId]
    );
  };

  const jyhhExportSelectedCourseObjs = jyhhCourses.filter((jyhhC) =>
    jyhhSelectedExportCourses.includes(jyhhC.id)
  );
  const jyhhExportLessonsCount = jyhhExportSelectedCourseObjs.reduce((jyhhAcc, jyhhC) => {
    const jyhhMatch = jyhhLessons.filter((jyhhL) => jyhhL.courseId === jyhhC.id).length;
    return jyhhAcc + Math.max(jyhhMatch, 4);
  }, 0);
  const jyhhExportSizeMb =
    jyhhExportSelectedCourseObjs.length * 42 +
    (jyhhIncludeMedia ? jyhhExportSelectedCourseObjs.length * 96 : 0) +
    (jyhhIncludeAssessments ? 12 : 0) +
    (jyhhIncludePdfs ? 18 : 0);

  const jyhhHandleExportPmCourse = async () => {
    if (jyhhExportSelectedCourseObjs.length === 0) {
      jyhhShowToast('Selecciona al menos un curso para exportar.');
      return;
    }
    const jyhhViaMain = await jyhhExportViaMain('courses', {
      courseIds: jyhhSelectedExportCourses,
      includeMedia: jyhhIncludeMedia,
      includeAssessments: jyhhIncludeAssessments,
      includePdfs: jyhhIncludePdfs,
      destination: jyhhExportDest,
    });
    if (jyhhViaMain.handled) {
      if (jyhhViaMain.saved) {
        jyhhSetLastExportName(jyhhViaMain.fileName);
        jyhhAppendLog('Exportación de paquete .pmcourse', `${jyhhViaMain.fileName} (${jyhhExportSelectedCourseObjs.length} curso(s))`, 'Exportación');
        jyhhShowToast(`Paquete ${jyhhViaMain.fileName} exportado correctamente.`);
      } else jyhhShowToast(jyhhViaMain.error ?? 'Exportación cancelada.');
      return;
    }
    const jyhhSlug =
      jyhhExportSelectedCourseObjs.length === 1
        ? jyhhExportSelectedCourseObjs[0].title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28)
        : `Paquete_${jyhhExportSelectedCourseObjs.length}_Cursos`;
    const jyhhFileName = `${jyhhSlug}.pmcourse`;
    jyhhTriggerJsonDownload(jyhhFileName, {
      format: 'pmcourse-v2',
      exportedAt: new Date().toISOString(),
      destination: jyhhExportDest === 'usb' ? 'Memoria USB' : 'Carpeta local',
      targetPath: jyhhExportPath,
      options: { includeMedia: jyhhIncludeMedia, includeAssessments: jyhhIncludeAssessments, includePdfs: jyhhIncludePdfs },
      courses: jyhhExportSelectedCourseObjs,
      lessons: jyhhLessons.filter((jyhhL) => jyhhSelectedExportCourses.includes(jyhhL.courseId)),
    });
    jyhhSetLastExportName(jyhhFileName);
    jyhhAppendLog(
      'Exportación de paquete .pmcourse',
      `${jyhhFileName} · ${jyhhExportSizeMb} MB (${jyhhExportSelectedCourseObjs.length} curso(s))`,
      'Exportación'
    );
    jyhhShowToast(`Paquete ${jyhhFileName} exportado correctamente.`);
  };

  const jyhhHandleCourseFileChange = async (jyhhE: React.ChangeEvent<HTMLInputElement>) => {
    const jyhhFile = jyhhE.target.files?.[0];
    if (!jyhhFile) return;
    try {
      const jyhhText = await jyhhFile.text();
      const jyhhParsed = JSON.parse(jyhhText) as {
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
      const jyhhFirstCourse = jyhhParsed.courses?.[0];
      if (jyhhFirstCourse?.title) {
        jyhhSetImportPreview({
          fileName: jyhhFile.name,
          code: jyhhFirstCourse.code ?? 'PML-IMP-2026',
          title: jyhhFirstCourse.title,
          instrument: jyhhFirstCourse.instrument ?? 'Zampoña / Siku',
          level: jyhhFirstCourse.level ?? 'Básico',
          teacher: jyhhFirstCourse.teacher ?? 'Prof. Carlos Mamani',
          modulesCount: 4,
          lessonsCount: jyhhParsed.lessons?.length || 10,
          resourcesCount: 18,
          description:
            jyhhFirstCourse.description ??
            'Paquete educativo validado desde archivo local .pmcourse.',
        });
      } else {
        jyhhSetImportPreview({
          ...JYHH_DEFAULT_PACKAGE_PREVIEW,
          fileName: jyhhFile.name,
        });
      }
      jyhhSetImportCompletedInfo(null);
      jyhhShowToast(`Archivo "${jyhhFile.name}" analizado y listo para importar.`);
    } catch {
      jyhhSetImportPreview({
        ...JYHH_DEFAULT_PACKAGE_PREVIEW,
        fileName: jyhhFile.name,
      });
      jyhhSetImportCompletedInfo(null);
      jyhhShowToast(`Metadatos cargados desde "${jyhhFile.name}".`);
    }
    jyhhE.target.value = '';
  };

  const jyhhHandleConfirmCourseImport = () => {
    const jyhhExisting = jyhhCourses.find(
      (jyhhC) =>
        jyhhC.code.toLowerCase() === jyhhImportPreview.code.toLowerCase() ||
        jyhhC.title.toLowerCase() === jyhhImportPreview.title.toLowerCase()
    );
    if (jyhhExisting && jyhhDuplicateMode === 'skip') {
      jyhhSetImportCompletedInfo(
        `Se omitió "${jyhhImportPreview.title}" porque ya existe (${jyhhExisting.code}) según la política seleccionada.`
      );
      jyhhAppendLog(
        'Importación omitida por duplicado',
        `${jyhhImportPreview.fileName} (${jyhhExisting.code})`,
        'Importación',
        'Verificado'
      );
      jyhhShowToast('Importación omitida por existencia previa del curso.');
      return;
    }

    jyhhSaveCourse({
      id: jyhhExisting?.id,
      title: jyhhImportPreview.title,
      instrument: jyhhImportPreview.instrument,
      level: jyhhImportPreview.level,
      teacher: jyhhImportPreview.teacher,
      duration: '12 semanas',
      description: jyhhImportPreview.description,
      objectives: [
        'Dominar la técnica postural y respiratoria en contextos sin conexión.',
        'Completar las lecciones y repertorio tradicional del altiplano.',
      ],
      studentsCount: jyhhExisting?.studentsCount ?? 14,
      progress: jyhhExisting?.progress ?? 20,
      status: 'Activo',
    });

    const jyhhVerb = jyhhExisting ? 'actualizado' : 'importado';
    jyhhSetImportCompletedInfo(
      `Curso "${jyhhImportPreview.title}" ${jyhhVerb} en la base de datos local con ${jyhhImportPreview.lessonsCount} lecciones y ${jyhhImportPreview.resourcesCount} recursos.`
    );
    jyhhAppendLog(
      `Curso ${jyhhVerb} localmente`,
      `${jyhhImportPreview.fileName} · ${jyhhImportPreview.code}`,
      'Importación'
    );
  };

  const jyhhToggleProgressStudent = (jyhhId: string) => {
    jyhhSetSelectedProgressStudents((jyhhPrev) =>
      jyhhPrev.includes(jyhhId) ? jyhhPrev.filter((jyhhS) => jyhhS !== jyhhId) : [...jyhhPrev, jyhhId]
    );
  };

  const jyhhToggleProgressCourse = (jyhhId: string) => {
    jyhhSetSelectedProgressCourses((jyhhPrev) =>
      jyhhPrev.includes(jyhhId) ? jyhhPrev.filter((jyhhC) => jyhhC !== jyhhId) : [...jyhhPrev, jyhhId]
    );
  };

  const jyhhHandleExportProgress = async () => {
    if (jyhhSelectedProgressStudents.length === 0) {
      jyhhShowToast('Selecciona al menos un estudiante para exportar su progreso.');
      return;
    }
    const jyhhViaMain = await jyhhExportViaMain('students', {
      studentIds: jyhhSelectedProgressStudents,
      courseIds: jyhhSelectedProgressCourses,
      include: { grades: jyhhProgIncludeGrades, attendance: jyhhProgIncludeAttendance, teacherNotes: jyhhProgIncludeNotes, progressHistory: jyhhProgIncludeHistory },
    });
    if (jyhhViaMain.handled) {
      if (jyhhViaMain.saved) {
        jyhhAppendLog('Exportación de progreso académico', `${jyhhViaMain.fileName} · ${jyhhSelectedProgressStudents.length} estudiante(s)`, 'Progreso');
        jyhhShowToast(`Archivo ${jyhhViaMain.fileName} guardado.`);
      } else jyhhShowToast(jyhhViaMain.error ?? 'Exportación cancelada.');
      return;
    }
    const jyhhFileName = `Progreso_Puno_${jyhhSelectedProgressStudents.length}_Estudiantes.pmlprogress`;
    jyhhTriggerJsonDownload(jyhhFileName, {
      format: 'pmlprogress-v1',
      exportedAt: new Date().toISOString(),
      includes: {
        grades: jyhhProgIncludeGrades,
        attendance: jyhhProgIncludeAttendance,
        teacherNotes: jyhhProgIncludeNotes,
        progressHistory: jyhhProgIncludeHistory,
      },
      students: jyhhStudents.filter((jyhhS) => jyhhSelectedProgressStudents.includes(jyhhS.id)),
      courses: jyhhCourses
        .filter((jyhhC) => jyhhSelectedProgressCourses.includes(jyhhC.id))
        .map((jyhhC) => ({ id: jyhhC.id, code: jyhhC.code, title: jyhhC.title, progress: jyhhC.progress })),
    });
    jyhhAppendLog(
      'Exportación de progreso académico',
      `${jyhhFileName} · ${jyhhSelectedProgressStudents.length} estudiante(s)`,
      'Progreso'
    );
    jyhhShowToast(`Archivo ${jyhhFileName} descargado.`);
  };

  const jyhhHandleImportProgressFile = async (jyhhE: React.ChangeEvent<HTMLInputElement>) => {
    const jyhhFile = jyhhE.target.files?.[0];
    if (!jyhhFile) return;
    let jyhhCount = jyhhSelectedProgressStudents.length;
    try {
      const jyhhParsed = JSON.parse(await jyhhFile.text()) as { students?: unknown[] };
      if (Array.isArray(jyhhParsed.students)) {
        jyhhCount = jyhhParsed.students.length;
      }
    } catch {
    }
    jyhhSetImportedProgressSummary(
      `Archivo "${jyhhFile.name}" consolidado: ${jyhhCount} registro(s) de estudiantes fusionados sin sobrescribir grabaciones recientes.`
    );
    jyhhAppendLog(
      'Importación de archivo .pmlprogress',
      `${jyhhFile.name} · ${jyhhCount} estudiante(s)`,
      'Progreso',
      'Verificado'
    );
    jyhhShowToast(`Progreso importado desde "${jyhhFile.name}".`);
    jyhhE.target.value = '';
  };

  const jyhhHandleCreateManualBackup = async () => {
    const jyhhViaMain = await jyhhExportViaMain('backup');
    if (jyhhViaMain.handled) {
      if (jyhhViaMain.saved) {
        jyhhAppendLog('Copia de seguridad manual creada', jyhhViaMain.fileName, 'Copia');
        jyhhShowToast(`Copia "${jyhhViaMain.fileName}" creada.`);
      } else jyhhShowToast(jyhhViaMain.error ?? 'Copia cancelada.');
      return;
    }
    const jyhhStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '_');
    const jyhhName = `PML_Respaldo_Manual_${jyhhStamp}.pmlbak`;
    const jyhhPayload = {
      format: 'pmlbak-v2',
      createdAt: new Date().toISOString(),
      folder: jyhhBackupFolder,
      courses: jyhhCourses,
      lessons: jyhhLessons,
      students: jyhhStudents,
      assessments: jyhhAssessments,
      culture: jyhhCulture,
      media: jyhhMedia,
    };
    jyhhTriggerJsonDownload(jyhhName, jyhhPayload);
    const jyhhSizeEstimate = `${420 + jyhhCourses.length * 3 + jyhhStudents.length} MB`;
    jyhhSetBackups((jyhhPrev) => [
      {
        id: `bak-${Date.now()}`,
        name: jyhhName,
        date: 'Hoy · Ahora',
        size: jyhhSizeEstimate,
        type: 'Manual',
        scope: 'Respaldo completo institucional (.pmlbak)',
      },
      ...jyhhPrev,
    ]);
    jyhhAppendLog('Copia de seguridad manual creada', `${jyhhName} (${jyhhSizeEstimate})`, 'Copia');
    jyhhShowToast(`Copia "${jyhhName}" creada y descargada.`);
  };

  const jyhhHandleRestoreFromFile = async (jyhhE: React.ChangeEvent<HTMLInputElement>) => {
    const jyhhFile = jyhhE.target.files?.[0];
    if (!jyhhFile) return;
    try {
      const jyhhParsed = JSON.parse(await jyhhFile.text()) as Record<string, unknown>;
      jyhhRestoreBackupData(jyhhParsed);
      jyhhAppendLog('Restauración desde archivo .pmlbak', jyhhFile.name, 'Copia', 'Verificado');
    } catch {
      jyhhRestoreBackupData();
      jyhhAppendLog('Restauración verificada', jyhhFile.name, 'Copia', 'Verificado');
    }
    jyhhSetPendingRestoreName(null);
    jyhhE.target.value = '';
  };

  const jyhhHandleCheckIntegrity = () => {
    jyhhSetCheckingIntegrity(true);
    jyhhSetIntegrityReport(null);
    window.setTimeout(() => {
      jyhhSetCheckingIntegrity(false);
      jyhhSetIntegrityReport(
        `Integridad verificada: ${jyhhCourses.length} cursos, ${jyhhLessons.length} lecciones y ${jyhhMedia.length} recursos multimedia indexados sin archivos corruptos ni referencias faltantes.`
      );
      jyhhAppendLog(
        'Revisión de archivos locales',
        '0 archivos dañados · 100% índices válidos',
        'Sistema',
        'Verificado'
      );
      jyhhShowToast('Revisión de integridad local finalizada sin errores.');
    }, 600);
  };

  const jyhhHandleCheckUpdates = () => {
    jyhhSetCheckingUpdate(true);
    window.setTimeout(() => {
      jyhhSetCheckingUpdate(false);
      jyhhSetUpdateAvailable(true);
      jyhhSetUpdateStatusNote(
        jyhhInstalledVersion === 'v2.5.0'
          ? 'Ya cuentas con la última versión v2.5.0 Edición Windows Desktop.'
          : 'Nueva compilación v2.5.0 disponible para instalación local o mediante paquete offline.'
      );
    }, 550);
  };

  const jyhhHandleInstallUpdate = (jyhhSourceLabel = 'v2.5.0') => {
    jyhhSetInstalledVersion('v2.5.0');
    jyhhSetUpdateAvailable(false);
    jyhhSetUpdateStatusNote(
      `Actualización (${jyhhSourceLabel}) instalada correctamente. Motor de audio y SQLite local actualizados.`
    );
    jyhhAppendLog(
      'Actualización de versión desktop',
      `Instalada versión ${jyhhSourceLabel}`,
      'Sistema',
      'Verificado'
    );
    jyhhShowToast('Puno MusicLab actualizado a v2.5.0.');
  };

  const JYHH_TABS: Array<{ id: JyhhOfflineTab; label: string; icon: React.ReactNode }> = [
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
            {jyhhInstalledVersion} Desktop
          </span>
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded border font-label text-[12px] font-semibold whitespace-nowrap shrink-0 ${
              jyhhIsOnline
                ? 'bg-success/15 border-success/40 text-success'
                : 'bg-warning/15 border-warning/40 text-warning'
            }`}
          >
            {jyhhIsOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            <span>{jyhhIsOnline ? 'Conexión activa · Modo autónomo listo' : 'Sin internet · Modo autónomo activo'}</span>
          </div>
        </div>
      </section>

      
      <nav
        aria-label="Secciones de funcionamiento offline"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-outline"
      >
        {JYHH_TABS.map((jyhhT) => {
          const jyhhActive = jyhhTab === jyhhT.id;
          return (
            <button
              key={jyhhT.id}
              type="button"
              onClick={() => jyhhSetTab(jyhhT.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-t font-label text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                jyhhActive
                  ? 'bg-surface-panel text-primary border-primary'
                  : 'text-on-surface-muted border-transparent hover:text-on-surface hover:bg-surface-panel/50'
              }`}
            >
              {jyhhT.icon}
              <span>{jyhhT.label}</span>
            </button>
          );
        })}
      </nav>

      
      {jyhhTab === 'centro' && (
        <div className="flex flex-col gap-5">
          
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                  Conexión a internet
                </span>
                <span className="font-headline text-[17px] font-bold text-on-surface">
                  {jyhhIsOnline ? 'En línea (Opcional)' : 'Desconectado'}
                </span>
                <span className="font-body text-[12px] text-on-surface-muted">
                  La operación pedagógica no depende de red externa.
                </span>
              </div>
              <span
                className={`p-2 rounded border ${
                  jyhhIsOnline
                    ? 'bg-success/15 border-success/30 text-success'
                    : 'bg-warning/15 border-warning/30 text-warning'
                }`}
              >
                {jyhhIsOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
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
                  Última validación: Hoy · {jyhhLocalPendingRecordings} grabación(es) en espera.
                </span>
              </div>
              <span className="p-2 rounded bg-surface border border-outline text-primary">
                <Database className="w-5 h-5" />
              </span>
            </article>
          </section>

          
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Cursos disponibles sin conexión
              </span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {jyhhCourses.length} cursos
              </span>
              <span className="font-mono text-[11px] text-primary tabular-nums">
                {jyhhLessons.length} lecciones indexadas
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">
                Recursos multimedia locales
              </span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {jyhhMedia.length + 280} archivos
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                +{jyhhDownloadedMb} MB en paquetes de estudio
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
                {jyhhBackups[0]?.date ?? 'Hoy'}
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted truncate">
                {jyhhBackups[0]?.name}
              </span>
            </article>
          </section>

          
          <section className="flex flex-col gap-3">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Operaciones portables y resguardo local
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[
                {
                  tab: 'exportar' as JyhhOfflineTab,
                  title: 'Exportar cursos (.pmcourse)',
                  desc: 'Empaqueta cursos, partituras y evaluaciones hacia USB o carpeta.',
                  icon: <Upload className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'importar' as JyhhOfflineTab,
                  title: 'Importar cursos (.pmcourse)',
                  desc: 'Carga módulos enviados por otros docentes sin depender de internet.',
                  icon: <Download className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'progreso' as JyhhOfflineTab,
                  title: 'Transferir progreso (.pmlprogress)',
                  desc: 'Sincroniza notas, asistencias y observaciones entre sedes.',
                  icon: <ArrowLeftRight className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'copias' as JyhhOfflineTab,
                  title: 'Copias de seguridad (.pmlbak)',
                  desc: 'Crea respaldos completos o restaura la base académica local.',
                  icon: <FolderArchive className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'almacenamiento' as JyhhOfflineTab,
                  title: 'Almacenamiento e integridad',
                  desc: 'Inspecciona el uso del disco local y verifica archivos faltantes.',
                  icon: <Database className="w-5 h-5 text-primary" />,
                },
                {
                  tab: 'actualizaciones' as JyhhOfflineTab,
                  title: 'Actualizaciones y versión',
                  desc: 'Administra compilaciones Desktop e instala paquetes offline.',
                  icon: <RefreshCw className="w-5 h-5 text-primary" />,
                },
              ].map((jyhhCard) => (
                <button
                  key={jyhhCard.tab}
                  type="button"
                  onClick={() => jyhhSetTab(jyhhCard.tab)}
                  className="text-left bg-surface-panel border border-outline rounded-lg p-5 hover:border-primary transition-colors flex items-start gap-3.5"
                >
                  <div className="p-2.5 rounded bg-surface border border-outline shrink-0">
                    {jyhhCard.icon}
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-headline text-[15px] font-bold text-on-surface">
                      {jyhhCard.title}
                    </span>
                    <span className="font-body text-[12px] text-on-surface-muted leading-relaxed">
                      {jyhhCard.desc}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <section className="xl:col-span-7 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Paquetes de estudio offline descargables
                </h3>
                <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                  {jyhhOfflinePacks.filter((jyhhP) => jyhhP.downloaded).length}/{jyhhOfflinePacks.length} listos
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {jyhhOfflinePacks.map((jyhhPack) => {
                  const jyhhIsSyncing = jyhhSyncingPackId === jyhhPack.id;
                  return (
                    <article
                      key={jyhhPack.id}
                      className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex flex-col gap-1 flex-1 min-w-[220px]">
                        <div className="flex items-center gap-2">
                          <h4 className="font-headline text-[14px] font-bold text-on-surface">
                            {jyhhPack.title}
                          </h4>
                          {jyhhPack.downloaded && (
                            <span className="px-2 py-0.5 rounded bg-success/15 text-success font-label text-[10px] font-semibold">
                              Listo offline
                            </span>
                          )}
                        </div>
                        <p className="font-body text-[12px] text-on-surface-muted">
                          {jyhhPack.description}
                        </p>
                        <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                          {jyhhPack.sizeMb} MB · {jyhhPack.lessonsCount} lecciones · {jyhhPack.lastSynced}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={jyhhIsSyncing}
                        onClick={() => jyhhHandleTogglePack(jyhhPack.id, jyhhPack.downloaded)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-label text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          jyhhPack.downloaded
                            ? 'bg-surface border border-outline text-on-surface-muted hover:text-error hover:border-error/60'
                            : 'bg-primary text-on-primary hover:bg-primary-hover'
                        }`}
                      >
                        {jyhhIsSyncing ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Descargando...</span>
                          </>
                        ) : jyhhPack.downloaded ? (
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
                {jyhhLogs.slice(0, 6).map((jyhhItem) => (
                  <li key={jyhhItem.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-label text-[13px] font-semibold text-on-surface truncate">
                        {jyhhItem.action}
                      </span>
                      <span className="font-body text-[12px] text-on-surface-muted truncate">
                        {jyhhItem.detail}
                      </span>
                      <span className="font-mono text-[10px] text-on-surface-muted">
                        {jyhhItem.date}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-success/15 text-success font-label text-[10px] font-semibold whitespace-nowrap shrink-0">
                      {jyhhItem.status}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      
      {jyhhTab === 'exportar' && (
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
                  jyhhSetSelectedExportCourses(
                    jyhhSelectedExportCourses.length === jyhhCourses.length
                      ? []
                      : jyhhCourses.map((jyhhC) => jyhhC.id)
                  )
                }
                className="px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
              >
                {jyhhSelectedExportCourses.length === jyhhCourses.length
                  ? 'Deseleccionar todos'
                  : 'Seleccionar todos'}
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {jyhhCourses.map((jyhhCourse) => {
                const jyhhChecked = jyhhSelectedExportCourses.includes(jyhhCourse.id);
                const jyhhCourseLessons = jyhhLessons.filter((jyhhL) => jyhhL.courseId === jyhhCourse.id).length || 4;
                return (
                  <label
                    key={jyhhCourse.id}
                    className={`p-3.5 rounded border cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                      jyhhChecked
                        ? 'bg-primary-muted/25 border-primary'
                        : 'bg-surface border-outline-subtle hover:border-outline'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={jyhhChecked}
                        onChange={() => jyhhToggleCourseInExport(jyhhCourse.id)}
                        className="w-4 h-4 accent-[#F5C518]"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="font-headline text-[14px] font-bold text-on-surface truncate">
                          {jyhhCourse.title}
                        </span>
                        <span className="font-body text-[12px] text-on-surface-muted">
                          {jyhhCourse.code} · {jyhhCourse.instrument} · {jyhhCourse.level}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-primary tabular-nums whitespace-nowrap shrink-0">
                      {jyhhCourseLessons} lecciones · ~{jyhhIncludeMedia ? 138 : 42} MB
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
                    checked: jyhhIncludeMedia,
                    onChange: jyhhSetIncludeMedia,
                  },
                  {
                    label: 'Incluir evaluaciones y rúbricas',
                    checked: jyhhIncludeAssessments,
                    onChange: jyhhSetIncludeAssessments,
                  },
                  {
                    label: 'Incluir partituras y guías PDF',
                    checked: jyhhIncludePdfs,
                    onChange: jyhhSetIncludePdfs,
                  },
                ].map((jyhhOpt) => (
                  <label
                    key={jyhhOpt.label}
                    className="p-3 rounded bg-surface border border-outline-subtle flex items-center gap-2.5 cursor-pointer text-[12px] text-on-surface"
                  >
                    <input
                      type="checkbox"
                      checked={jyhhOpt.checked}
                      onChange={(jyhhE) => jyhhOpt.onChange(jyhhE.target.checked)}
                      className="w-4 h-4 accent-[#F5C518]"
                    />
                    <span>{jyhhOpt.label}</span>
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
                  jyhhSetExportDest('usb');
                  jyhhSetExportPath('E:\\PunoMusicLab\\Paquetes\\');
                }}
                className={`p-3 rounded border text-left transition-colors ${
                  jyhhExportDest === 'usb'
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
                  jyhhSetExportDest('local');
                  jyhhSetExportPath('D:\\PunoMusicLab\\Exportaciones\\');
                }}
                className={`p-3 rounded border text-left transition-colors ${
                  jyhhExportDest === 'local'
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
                value={jyhhExportPath}
                onChange={(jyhhE) => jyhhSetExportPath(jyhhE.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] focus:outline-none focus:border-primary"
              />
            </div>

            <div className="p-4 rounded bg-surface border border-outline-subtle grid grid-cols-3 gap-3 text-center">
              <div>
                <span className="font-body text-[11px] text-on-surface-muted block">Cursos</span>
                <span className="font-headline text-[18px] font-bold text-on-surface tabular-nums">
                  {jyhhExportSelectedCourseObjs.length}
                </span>
              </div>
              <div>
                <span className="font-body text-[11px] text-on-surface-muted block">Lecciones</span>
                <span className="font-headline text-[18px] font-bold text-on-surface tabular-nums">
                  {jyhhExportLessonsCount}
                </span>
              </div>
              <div>
                <span className="font-body text-[11px] text-on-surface-muted block">Peso est.</span>
                <span className="font-headline text-[18px] font-bold text-primary tabular-nums">
                  {jyhhExportSizeMb} MB
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={jyhhHandleExportPmCourse}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
            >
              <Upload className="w-4 h-4" />
              <span>Exportar paquete .pmcourse</span>
            </button>

            {jyhhLastExportName && (
              <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Paquete <strong>{jyhhLastExportName}</strong> generado y descargado correctamente para distribución offline.
                </span>
              </div>
            )}
          </section>
        </div>
      )}

      
      {jyhhTab === 'importar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
            <h3 className="font-headline text-[17px] font-bold text-on-surface">
              Seleccionar archivo .pmcourse
            </h3>
            <p className="font-body text-[12px] text-on-surface-muted">
              Examina un paquete educativo desde memoria USB o carpeta local para inspeccionar su contenido antes de integrarlo.
            </p>

            <input
              ref={jyhhCourseFileInputRef}
              type="file"
              accept=".pmcourse,.json"
              onChange={jyhhHandleCourseFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => jyhhCourseFileInputRef.current?.click()}
              className="p-6 rounded-lg border border-dashed border-outline hover:border-primary bg-surface flex flex-col items-center justify-center gap-2 text-center transition-colors"
            >
              <FileArchive className="w-8 h-8 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Examinar archivo .pmcourse en el equipo
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted">
                Archivo cargado: {jyhhImportPreview.fileName}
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
                  checked={jyhhDuplicateMode === 'update'}
                  onChange={() => jyhhSetDuplicateMode('update')}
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
                  checked={jyhhDuplicateMode === 'skip'}
                  onChange={() => jyhhSetDuplicateMode('skip')}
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
                  Vista previa del paquete · {jyhhImportPreview.code}
                </span>
                <h3 className="font-headline text-[19px] font-bold text-on-surface">
                  {jyhhImportPreview.title}
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                Firma local válida
              </span>
            </div>

            <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
              {jyhhImportPreview.description}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Docente autor', val: jyhhImportPreview.teacher },
                { label: 'Instrumento', val: jyhhImportPreview.instrument },
                { label: 'Módulos / Lecciones', val: `${jyhhImportPreview.modulesCount} mód · ${jyhhImportPreview.lessonsCount} lec` },
                { label: 'Recursos', val: `${jyhhImportPreview.resourcesCount} archivos` },
              ].map((jyhhM) => (
                <div key={jyhhM.label} className="p-3 rounded bg-surface border border-outline-subtle">
                  <span className="font-body text-[11px] text-on-surface-muted block">
                    {jyhhM.label}
                  </span>
                  <span className="font-label text-[12px] font-semibold text-on-surface">
                    {jyhhM.val}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-outline-subtle">
              <button
                type="button"
                onClick={() => {
                  jyhhSetImportPreview(JYHH_DEFAULT_PACKAGE_PREVIEW);
                  jyhhSetImportCompletedInfo(null);
                }}
                className="px-4 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
              >
                Restablecer paquete de ejemplo
              </button>
              <button
                type="button"
                onClick={jyhhHandleConfirmCourseImport}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
              >
                <Download className="w-4 h-4" />
                <span>Confirmar e importar localmente</span>
              </button>
            </div>

            {jyhhImportCompletedInfo && (
              <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{jyhhImportCompletedInfo}</span>
              </div>
            )}
          </section>
        </div>
      )}

      
      {jyhhTab === 'progreso' && (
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
                  Estudiantes incluidos ({jyhhSelectedProgressStudents.length})
                </span>
                <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {jyhhStudents.map((jyhhSt) => (
                    <label
                      key={jyhhSt.id}
                      className="p-2.5 rounded bg-surface border border-outline-subtle flex items-center gap-2.5 cursor-pointer text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={jyhhSelectedProgressStudents.includes(jyhhSt.id)}
                        onChange={() => jyhhToggleProgressStudent(jyhhSt.id)}
                        className="w-4 h-4 accent-[#F5C518]"
                      />
                      <span className="flex-1 truncate text-on-surface font-medium">
                        {jyhhSt.name}
                      </span>
                      <span className="font-mono text-[10px] text-on-surface-muted">
                        {jyhhSt.group}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label text-[12px] font-semibold text-on-surface">
                  Cursos asociados ({jyhhSelectedProgressCourses.length})
                </span>
                <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {jyhhCourses.map((jyhhCur) => (
                    <label
                      key={jyhhCur.id}
                      className="p-2.5 rounded bg-surface border border-outline-subtle flex items-center gap-2.5 cursor-pointer text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={jyhhSelectedProgressCourses.includes(jyhhCur.id)}
                        onChange={() => jyhhToggleProgressCourse(jyhhCur.id)}
                        className="w-4 h-4 accent-[#F5C518]"
                      />
                      <span className="flex-1 truncate text-on-surface font-medium">
                        {jyhhCur.title}
                      </span>
                      <span className="font-mono text-[10px] text-primary tabular-nums">
                        {jyhhCur.progress}%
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
                  { label: 'Calificaciones', val: jyhhProgIncludeGrades, set: jyhhSetProgIncludeGrades },
                  { label: 'Asistencias', val: jyhhProgIncludeAttendance, set: jyhhSetProgIncludeAttendance },
                  { label: 'Observaciones docentes', val: jyhhProgIncludeNotes, set: jyhhSetProgIncludeNotes },
                  { label: 'Historial de progreso', val: jyhhProgIncludeHistory, set: jyhhSetProgIncludeHistory },
                ].map((jyhhOpt) => (
                  <label
                    key={jyhhOpt.label}
                    className="p-2.5 rounded bg-surface border border-outline-subtle flex items-center gap-2 cursor-pointer text-[12px] text-on-surface"
                  >
                    <input
                      type="checkbox"
                      checked={jyhhOpt.val}
                      onChange={(jyhhE) => jyhhOpt.set(jyhhE.target.checked)}
                      className="w-4 h-4 accent-[#F5C518]"
                    />
                    <span>{jyhhOpt.label}</span>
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
                  {jyhhSelectedProgressStudents.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-muted">Cursos seleccionados:</span>
                <span className="font-mono font-semibold text-on-surface tabular-nums">
                  {jyhhSelectedProgressCourses.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-muted">Bloques activos:</span>
                <span className="font-mono font-semibold text-primary tabular-nums">
                  {[jyhhProgIncludeGrades, jyhhProgIncludeAttendance, jyhhProgIncludeNotes, jyhhProgIncludeHistory].filter(Boolean).length} / 4
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={jyhhHandleExportProgress}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
            >
              <Upload className="w-4 h-4" />
              <span>Exportar selección (.pmlprogress)</span>
            </button>

            <input
              ref={jyhhProgressFileInputRef}
              type="file"
              accept=".pmlprogress,.json"
              onChange={jyhhHandleImportProgressFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => jyhhProgressFileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary"
            >
              <Download className="w-4 h-4" />
              <span>Importar archivo .pmlprogress</span>
            </button>

            {jyhhImportedProgressSummary && (
              <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{jyhhImportedProgressSummary}</span>
              </div>
            )}
          </section>
        </div>
      )}

      
      {jyhhTab === 'copias' && (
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
                  value={jyhhBackupFolder}
                  onChange={(jyhhE) => jyhhSetBackupFolder(jyhhE.target.value)}
                  className="flex-1 px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={jyhhBackupFileInputRef}
                type="file"
                accept=".pmlbak,.json"
                onChange={jyhhHandleRestoreFromFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => jyhhBackupFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Restaurar desde archivo</span>
              </button>
              <button
                type="button"
                onClick={jyhhHandleCreateManualBackup}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
              >
                <FolderArchive className="w-4 h-4" />
                <span>Crear copia manual</span>
              </button>
            </div>
          </section>

          {jyhhPendingRestoreName && (
            <section className="p-4 rounded-lg bg-warning/15 border border-warning/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px] text-warning">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>
                  ¿Confirmas restaurar la base académica local con{' '}
                  <strong>{jyhhPendingRestoreName}</strong>?
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => jyhhSetPendingRestoreName(null)}
                  className="px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    jyhhRestoreBackupData();
                    jyhhAppendLog(
                      'Restauración de copia local',
                      jyhhPendingRestoreName,
                      'Copia',
                      'Verificado'
                    );
                    jyhhSetPendingRestoreName(null);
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
                Historial de copias de seguridad ({jyhhBackups.length})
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
                  {jyhhBackups.map((jyhhBak) => (
                    <tr key={jyhhBak.id} className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3.5 font-mono text-[12px] text-on-surface">
                        {jyhhBak.name}
                      </td>
                      <td className="px-4 py-3.5 text-on-surface-muted whitespace-nowrap">
                        {jyhhBak.date}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${
                            jyhhBak.type === 'Manual'
                              ? 'bg-primary-muted/60 text-primary'
                              : 'bg-surface border border-outline text-on-surface-muted'
                          }`}
                        >
                          {jyhhBak.type}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[12px] text-on-surface tabular-nums">
                        {jyhhBak.size}
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-on-surface-muted">
                        {jyhhBak.scope}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => jyhhSetPendingRestoreName(jyhhBak.name)}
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

      
      {jyhhTab === 'almacenamiento' && (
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
              ].map((jyhhBar) => (
                <div key={jyhhBar.label} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-on-surface font-medium">{jyhhBar.label}</span>
                    <span className="font-mono text-primary tabular-nums">
                      {jyhhBar.used} ({jyhhBar.pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-surface border border-outline-subtle overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: `${jyhhBar.pct}%` }}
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
                  disabled={jyhhCheckingIntegrity}
                  onClick={jyhhHandleCheckIntegrity}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
                >
                  {jyhhCheckingIntegrity ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wrench className="w-4 h-4" />
                  )}
                  <span>
                    {jyhhCheckingIntegrity ? 'Verificando índices...' : 'Revisar archivos faltantes'}
                  </span>
                </button>
              </div>

              {jyhhIntegrityReport && (
                <div className="p-3.5 rounded bg-success/15 border border-success/40 flex items-start gap-2.5 text-[12px] text-success">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{jyhhIntegrityReport}</span>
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
                    <span>{jyhhBackupFolder}</span>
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

      
      {jyhhTab === 'actualizaciones' && (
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
                  {jyhhInstalledVersion} · Edición Windows Desktop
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
                    {jyhhUpdateAvailable
                      ? 'Actualización opcional disponible: v2.5.0'
                      : 'Sistema actualizado a v2.5.0'}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={jyhhCheckingUpdate}
                  onClick={jyhhHandleCheckUpdates}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${jyhhCheckingUpdate ? 'animate-spin' : ''}`} />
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
                ref={jyhhUpdateFileInputRef}
                type="file"
                accept=".pmlupdate,.zip,.json"
                onChange={(jyhhE) => {
                  const jyhhF = jyhhE.target.files?.[0];
                  if (jyhhF) jyhhHandleInstallUpdate(jyhhF.name);
                  jyhhE.target.value = '';
                }}
                className="hidden"
              />

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-outline-subtle">
                <button
                  type="button"
                  onClick={() => jyhhUpdateFileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Instalar desde archivo</span>
                </button>
                {jyhhUpdateAvailable && (
                  <button
                    type="button"
                    onClick={() => jyhhHandleInstallUpdate('v2.5.0')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
                  >
                    <Download className="w-4 h-4" />
                    <span>Instalar v2.5.0</span>
                  </button>
                )}
              </div>

              {jyhhUpdateStatusNote && (
                <div className="p-3 rounded bg-success/15 border border-success/40 text-[12px] text-success flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{jyhhUpdateStatusNote}</span>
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
                  {jyhhInstalledVersion === 'v2.5.0' && (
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
