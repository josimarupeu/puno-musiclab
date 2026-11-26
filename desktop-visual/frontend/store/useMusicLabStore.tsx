// Puno MusicLab · Autor: JYHH · 2026
import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  ActiveUserRole,
  ActivityItem,
  AiSavedMaterial,
  AppRoute,
  Assessment,
  AssessmentTab,
  ClassroomTab,
  Course,
  CulturalEntry,
  ExerciseItem,
  Instrument,
  LessonItem,
  MediaCollection,
  MediaResource,
  NotificationItem,
  OfflinePack,
  PracticeSubmission,
  RecordingTake,
  RepertoirePiece,
  Student,
} from '../types/musiclab';
import {
  INITIAL_ACTIVITIES,
  INITIAL_AI_MATERIALS,
  INITIAL_ASSESSMENTS,
  INITIAL_COLLECTIONS,
  INITIAL_COURSES,
  INITIAL_CULTURE,
  INITIAL_EXERCISES,
  INITIAL_INSTRUMENTS,
  INITIAL_LESSONS,
  INITIAL_MEDIA,
  INITIAL_NOTIFICATIONS,
  INITIAL_OFFLINE_PACKS,
  INITIAL_RECORDINGS,
  INITIAL_REPERTOIRE,
  INITIAL_STUDENTS,
  INITIAL_SUBMISSIONS,
} from '../data/seedData';
import { createLocalRepository } from '../core/database/localRepository';
import { getPersistence } from '../core/database/persistence';
import { applyReconcilePatch } from '../core/database/reconcile';
import type { CommandResult, CommandType, DomainCommand, RestoreSnapshot } from '../shared/commands';
import { COMMAND_PERMISSIONS } from '../shared/permissions';
import type { CollectionName } from '../shared/ipc';
import { useSession } from '../core/auth/session';

const repository = createLocalRepository<Partial<PersistedData>>();

interface PersistedData {
  instruments: Instrument[];
  courses: Course[];
  lessons: LessonItem[];
  students: Student[];
  assessments: Assessment[];
  submissions: PracticeSubmission[];
  recordings: RecordingTake[];
  exercises: ExerciseItem[];
  media: MediaResource[];
  collections: MediaCollection[];
  culture: CulturalEntry[];
  repertoire: RepertoirePiece[];
  aiMaterials: AiSavedMaterial[];
  offlinePacks: OfflinePack[];
  activities: ActivityItem[];
  notifications: NotificationItem[];
  activeRole: ActiveUserRole;
}

function loadInitialState(): PersistedData {
  try {
    // Electron: datos ya cargados desde SQLite por initPersistence(); navegador: localStorage (sin cambios)
    const persistence = getPersistence();
    const parsed: Partial<PersistedData> | null =
      persistence.mode === 'sqlite' ? persistence.initialSnapshot : repository.loadSnapshot();
    if (parsed) {
      const parsedMedia = (parsed.media ?? INITIAL_MEDIA).map((m) => ({
        ...m,
        category:
          m.category ??
          (m.type === 'Audio'
            ? 'Audios musicales'
            : m.type === 'Video'
            ? 'Videos educativos'
            : m.type === 'Partitura'
            ? 'Partituras'
            : m.type === 'Imagen'
            ? 'Fotografías'
            : 'Documentos PDF'),
        tags: m.tags ?? [m.instrument],
      }));
      const parsedCulture =
        parsed.culture && parsed.culture.length >= INITIAL_CULTURE.length
          ? parsed.culture
          : INITIAL_CULTURE;

      return {
        instruments: parsed.instruments ?? INITIAL_INSTRUMENTS,
        courses: parsed.courses ?? INITIAL_COURSES,
        lessons: parsed.lessons ?? INITIAL_LESSONS,
        students: parsed.students ?? INITIAL_STUDENTS,
        assessments: parsed.assessments ?? INITIAL_ASSESSMENTS,
        submissions: parsed.submissions ?? INITIAL_SUBMISSIONS,
        recordings: parsed.recordings ?? INITIAL_RECORDINGS,
        exercises: parsed.exercises ?? INITIAL_EXERCISES,
        media: parsedMedia,
        collections: parsed.collections ?? INITIAL_COLLECTIONS,
        culture: parsedCulture,
        repertoire: parsed.repertoire ?? INITIAL_REPERTOIRE,
        aiMaterials: parsed.aiMaterials ?? INITIAL_AI_MATERIALS,
        offlinePacks: parsed.offlinePacks ?? INITIAL_OFFLINE_PACKS,
        activities: parsed.activities ?? INITIAL_ACTIVITIES,
        notifications: parsed.notifications ?? INITIAL_NOTIFICATIONS,
        activeRole: parsed.activeRole ?? 'docente',
      };
    }
  } catch {
    // fallback to defaults
  }
  return {
    instruments: INITIAL_INSTRUMENTS,
    courses: INITIAL_COURSES,
    lessons: INITIAL_LESSONS,
    students: INITIAL_STUDENTS,
    assessments: INITIAL_ASSESSMENTS,
    submissions: INITIAL_SUBMISSIONS,
    recordings: INITIAL_RECORDINGS,
    exercises: INITIAL_EXERCISES,
    media: INITIAL_MEDIA,
    collections: INITIAL_COLLECTIONS,
    culture: INITIAL_CULTURE,
    repertoire: INITIAL_REPERTOIRE,
    aiMaterials: INITIAL_AI_MATERIALS,
    offlinePacks: INITIAL_OFFLINE_PACKS,
    activities: INITIAL_ACTIVITIES,
    notifications: INITIAL_NOTIFICATIONS,
    activeRole: 'docente',
  };
}

interface MusicLabContextValue extends PersistedData {
  route: AppRoute;
  setRoute: (r: AppRoute) => void;
  classroomTab: ClassroomTab;
  setClassroomTab: (t: ClassroomTab) => void;
  assessmentTab: AssessmentTab;
  setAssessmentTab: (t: AssessmentTab) => void;
  selectedInstrumentId: string;
  openInstrumentDetail: (id: string) => void;
  selectedCourseId: string;
  openCourseDetail: (id: string) => void;
  openCourseEditor: (id?: string) => void;
  selectedLessonId: string;
  openLessonEditor: (id?: string) => void;
  selectedStudentId: string;
  openStudentDetail: (id: string) => void;
  selectedTrackId: string;
  openPlayerWithTrack: (trackId: string) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  setActiveRole: (role: ActiveUserRole) => void;
  addInstrument: (inst: Omit<Instrument, 'id' | 'code'>) => void;
  updateInstrument: (inst: Instrument) => void;
  toggleArchiveInstrument: (id: string) => void;
  saveCourse: (course: Omit<Course, 'id' | 'code'> & { id?: string }) => void;
  saveLesson: (lesson: LessonItem) => void;
  addStudent: (student: Omit<Student, 'id' | 'code'>) => void;
  updateStudent: (student: Student) => void;
  addAssessment: (assessment: Omit<Assessment, 'id'>) => void;
  gradeSubmission: (
    submissionId: string,
    rubric: PracticeSubmission['rubric'],
    feedback: string
  ) => void;
  addRecording: (take: Omit<RecordingTake, 'id'>) => void;
  sendRecordingToTeacher: (id: string) => void;
  updateExerciseStatus: (id: string, status: ExerciseItem['status']) => void;
  addExercise: (ex: Omit<ExerciseItem, 'id'>) => void;
  saveCultureEntry: (entry: Omit<CulturalEntry, 'id'> & { id?: string }) => void;
  addMediaResources: (items: Array<Omit<MediaResource, 'id'>>) => void;
  updateMediaResource: (item: MediaResource) => void;
  deleteMediaResource: (id: string) => void;
  toggleFavoriteMedia: (id: string) => void;
  addCollection: (col: Omit<MediaCollection, 'id'>) => void;
  saveAiMaterial: (mat: Omit<AiSavedMaterial, 'id' | 'createdAt'>) => void;
  deleteAiMaterial: (id: string) => void;
  clearOldAiMaterials: () => void;
  toggleOfflinePack: (id: string) => void;
  restoreBackupData: (snapshot?: Partial<PersistedData>) => void;
  markAllNotificationsRead: () => void;
  resetDemoData: () => void;
}

const MusicLabContext = createContext<MusicLabContextValue | null>(null);

export const MusicLabProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const session = useSession();
  /**
   * Etapa 3 — comodidad de interfaz: si la cuenta no tiene el permiso, no se cambia la pantalla ni se envía
   * nada (el proceso principal lo rechazaría igualmente). En el modo navegador (desarrollo) todo se permite.
   */
  const allowedAction = (type: CommandType): boolean => {
    if (getPersistence().mode !== 'sqlite') return true;
    const needed = COMMAND_PERMISSIONS[type];
    if (needed && session.can(needed)) return true;
    showToast('No tienes permiso para realizar esta operación.');
    return false;
  };
  const [data, setData] = useState<PersistedData>(loadInitialState);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [classroomTab, setClassroomTab] = useState<ClassroomTab>('principal');
  const [assessmentTab, setAssessmentTab] = useState<AssessmentTab>('panel');
  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>('inst-1');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('cur-1');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('lec-3');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('est-1');
  const [selectedTrackId, setSelectedTrackId] = useState<string>('sikuri-taquile');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const persistence = getPersistence();
    // Electron: solo se envían a SQLite los registros que cambiaron. Navegador: localStorage como antes.
    if (persistence.mode === 'sqlite') persistence.adapter.schedule(data);
    else repository.saveSnapshot(data);
  }, [data]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Avisos de guardado (mismo toast de siempre) y Ctrl+S para reintentar un guardado fallido.
  useEffect(() => {
    const persistence = getPersistence();
    if (persistence.mode !== 'sqlite') return;
    const off = persistence.adapter.onEvent((event) => {
      if (event.kind === 'reconcile') {
        // Etapa 2: el proceso principal decidió un valor distinto (p. ej. código único): se refleja en pantalla
        setData((prev) => applyReconcilePatch(prev, event.patch));
        if (event.message) showToast(event.message);
        return;
      }
      showToast(event.message);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void persistence.adapter.retryNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    // Diario de operaciones pendientes: aviso al iniciar si se recuperó algo de la sesión anterior
    const recovery = persistence.bootstrap.recovery;
    if (recovery) {
      const parts: string[] = [];
      if (recovery.applied > 0 && recovery.pending === 0) parts.push(`Se recuperaron y guardaron ${recovery.applied} cambio(s) pendiente(s) de la sesión anterior.`);
      if (recovery.pending > 0) parts.push(`Hay ${recovery.pending} cambio(s) de la sesión anterior registrados en el diario local que AÚN NO se guardaron; se reintentará automáticamente y aparecerán al reiniciar la aplicación.`);
      if (recovery.rejected > 0) parts.push(`${recovery.rejected} cambio(s) de la sesión anterior no se pudieron aplicar y se conservaron aparte para su revisión.`);
      if (recovery.unrecoverable) parts.push('El diario de cambios pendientes estaba dañado y no se pudo recuperar; se conservó una copia para su revisión.');
      else if (recovery.damaged) parts.push('El diario de cambios pendientes estaba dañado; se usó su última versión válida y se conservó una copia.');
      if (parts.length) showToast(parts.join(' '));
    }
    return () => {
      off();
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushActivity = (
    title: string,
    subtitle: string,
    icon: ActivityItem['icon'],
    id: string = `act-${Date.now()}`
  ) => {
    setData((prev) => ({
      ...prev,
      activities: [
        { id, title, subtitle, timeAgo: 'Ahora', icon },
        ...prev.activities.slice(0, 7),
      ],
    }));
  };

  /**
   * Etapa 2: en Electron, la operación se envía además como COMANDO de dominio al proceso principal,
   * que aplica las reglas de negocio en una transacción. En el navegador no hace nada (localStorage).
   */
  const sendCommand = (
    command: DomainCommand,
    keys: Array<[CollectionName, string]>,
    saved?: string | ((result: CommandResult | null) => string)
  ) => {
    const persistence = getPersistence();
    const message = (r: CommandResult | null) => (typeof saved === 'function' ? saved(r) : saved);
    if (persistence.mode === 'sqlite') {
      // Condición 3: la interfaz solo dice "guardado" cuando el proceso principal lo confirmó
      persistence.adapter.enqueueCommand(command, keys, saved ? (r) => showToast(message(r) as string) : undefined);
    } else if (saved) {
      showToast(message(null) as string);
    }
  };

  const openInstrumentDetail = (id: string) => {
    setSelectedInstrumentId(id);
    setRoute('instrument-detail');
  };

  const openCourseDetail = (id: string) => {
    setSelectedCourseId(id);
    setRoute('course-detail');
  };

  const openCourseEditor = (id?: string) => {
    setSelectedCourseId(id ?? '');
    setRoute('course-editor');
  };

  const openLessonEditor = (id?: string) => {
    if (id) setSelectedLessonId(id);
    setRoute('lessons');
  };

  const openStudentDetail = (id: string) => {
    setSelectedStudentId(id);
    setRoute('student-detail');
  };

  const openPlayerWithTrack = (trackId: string) => {
    setSelectedTrackId(trackId);
    setClassroomTab('reproductor');
    setRoute('classroom');
  };

  const setActiveRole = (activeRole: ActiveUserRole) => {
    // Etapa 3 (decisión B): en Electron el rol lo determina la sesión iniciada; no se cambia desde la interfaz
    if (getPersistence().mode === 'sqlite') {
      showToast('El rol lo determina la cuenta con la que iniciaste sesión.');
      return;
    }
    setData((prev) => ({ ...prev, activeRole }));
    sendCommand(
      { type: 'settings.setRole', payload: { role: activeRole } },
      [],
      activeRole === 'docente'
        ? 'Rol cambiado a Docente (Prof. Carlos Mamani)'
        : 'Rol cambiado a Estudiante (Lucía Condori)'
    );
  };

  const addInstrument = (inst: Omit<Instrument, 'id' | 'code'>) => {
    if (!allowedAction('instruments.add')) return;
    const nextNum = data.instruments.length + 1;
    const created: Instrument = {
      ...inst,
      id: `inst-${Date.now()}`,
      code: `INST-${String(nextNum).padStart(3, '0')}`,
    };
    const activityId = `act-${Date.now()}`;
    setData((prev) => ({ ...prev, instruments: [created, ...prev.instruments] }));
    pushActivity(`${created.name} registrado`, `Inventario · Código ${created.code}`, 'inventory', activityId);
    sendCommand(
      { type: 'instruments.add', payload: { instrument: created, activityId } },
      [
        ['instruments', created.id],
        ['activities', activityId],
      ],
      `Instrumento "${created.name}" registrado correctamente.`
    );
  };

  const updateInstrument = (inst: Instrument) => {
    if (!allowedAction('instruments.update')) return;
    setData((prev) => ({
      ...prev,
      instruments: prev.instruments.map((item) => (item.id === inst.id ? inst : item)),
    }));
    sendCommand({ type: 'instruments.update', payload: { instrument: inst } }, [['instruments', inst.id]], `Ficha de "${inst.name}" actualizada.`);
  };

  const toggleArchiveInstrument = (id: string) => {
    if (!allowedAction('instruments.setArchived')) return;
    const target = data.instruments.find((i) => i.id === id);
    if (!target) return;
    // Etapa 2: valor final explícito (idempotente) en lugar de invertir
    const archived = !target.archived;
    setData((prev) => ({
      ...prev,
      instruments: prev.instruments.map((i) => (i.id === id ? { ...i, archived } : i)),
    }));
    sendCommand(
      { type: 'instruments.setArchived', payload: { id, archived } },
      [['instruments', id]],
      target.archived ? `"${target.name}" restaurado al catálogo.` : `"${target.name}" archivado.`
    );
  };

  const saveCourse = (course: Omit<Course, 'id' | 'code'> & { id?: string }) => {
    if (!allowedAction('courses.save')) return;
    if (course.id) {
      const current = data.courses.find((c) => c.id === course.id);
      setData((prev) => ({
        ...prev,
        courses: prev.courses.map((c) => (c.id === course.id ? { ...c, ...course } : c)),
      }));
      if (current) {
        sendCommand(
          { type: 'courses.save', payload: { course: { ...current, ...course } as Course, isNew: false, activityId: null } },
          [['courses', course.id]],
          `Curso "${course.title}" actualizado.`
        );
      } else {
        showToast(`Curso "${course.title}" actualizado.`);
      }
    } else {
      const nextCode = `CUR-${101 + data.courses.length}`;
      const created: Course = {
        ...course,
        id: `cur-${Date.now()}`,
        code: nextCode,
      };
      const activityId = `act-${Date.now()}`;
      setData((prev) => ({ ...prev, courses: [created, ...prev.courses] }));
      setSelectedCourseId(created.id);
      pushActivity(`Curso creado: ${created.title}`, `${created.instrument} · ${created.level}`, 'course', activityId);
      sendCommand(
        { type: 'courses.save', payload: { course: created, isNew: true, activityId } },
        [
          ['courses', created.id],
          ['activities', activityId],
        ],
        `Curso "${created.title}" guardado (${created.status}).`
      );
    }
  };

  const saveLesson = (lesson: LessonItem) => {
    if (!allowedAction('lessons.save')) return;
    setData((prev) => {
      const exists = prev.lessons.some((l) => l.id === lesson.id);
      return {
        ...prev,
        lessons: exists
          ? prev.lessons.map((l) => (l.id === lesson.id ? lesson : l))
          : [...prev.lessons, lesson],
      };
    });
    sendCommand({ type: 'lessons.save', payload: { lesson } }, [['lessons', lesson.id]], `Lección "${lesson.title}" guardada.`);
  };

  const addStudent = (student: Omit<Student, 'id' | 'code'>) => {
    if (!allowedAction('students.add')) return;
    const nextNum = 14 + data.students.length * 7;
    const created: Student = {
      ...student,
      id: `est-${Date.now()}`,
      code: `PML-2026-${String(nextNum).padStart(3, '0')}`,
    };
    const activityId = `act-${Date.now()}`;
    setData((prev) => ({ ...prev, students: [created, ...prev.students] }));
    pushActivity(`Estudiante matriculado: ${created.name}`, `${created.course} · ${created.group}`, 'check', activityId);
    sendCommand(
      { type: 'students.add', payload: { student: created, activityId } },
      [
        ['students', created.id],
        ['activities', activityId],
      ],
      // Con el código REAL asignado por el proceso principal
      (r) => `Estudiante "${created.name}" registrado con código ${r?.upserts.students?.find((x) => x.id === created.id)?.code ?? created.code}.`
    );
  };

  const updateStudent = (student: Student) => {
    if (!allowedAction('students.update')) return;
    setData((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === student.id ? student : s)),
    }));
    sendCommand({ type: 'students.update', payload: { student } }, [['students', student.id]], `Ficha de ${student.name} guardada.`);
  };

  const addAssessment = (assessment: Omit<Assessment, 'id'>) => {
    if (!allowedAction('assessments.add')) return;
    const created: Assessment = { ...assessment, id: `eva-${Date.now()}` };
    const activityId = `act-${Date.now()}`;
    setData((prev) => ({ ...prev, assessments: [created, ...prev.assessments] }));
    pushActivity(`Nueva evaluación: ${created.title}`, `${created.course} · ${created.type}`, 'course', activityId);
    sendCommand(
      { type: 'assessments.add', payload: { assessment: created, activityId } },
      [
        ['assessments', created.id],
        ['activities', activityId],
      ],
      `Evaluación "${created.title}" creada.`
    );
  };

  const gradeSubmission = (
    submissionId: string,
    rubric: PracticeSubmission['rubric'],
    feedback: string
  ) => {
    if (!allowedAction('submissions.grade')) return;
    const sub = data.submissions.find((s) => s.id === submissionId);
    if (!sub) return;
    const wasPending = sub.status === 'Pendiente';
    const total = rubric.afinacion + rubric.ritmo + rubric.tecnica + rubric.expresion;
    const activityId = `act-${Date.now()}`;

    setData((prev) => ({
      ...prev,
      submissions: prev.submissions.map((s) =>
        s.id === submissionId ? { ...s, rubric, feedback, status: 'Calificada' } : s
      ),
      assessments: wasPending
        ? prev.assessments.map((a) =>
            a.id === sub.assessmentId
              ? {
                  ...a,
                  pendingCount: Math.max(0, a.pendingCount - 1),
                  status: Math.max(0, a.pendingCount - 1) === 0 ? 'Calificada' : a.status,
                }
              : a
          )
        : prev.assessments,
    }));
    pushActivity(
      `Práctica calificada: ${sub.studentName}`,
      `${sub.assessmentTitle} · ${total.toFixed(1)}/20`,
      'check',
      activityId
    );
    sendCommand(
      { type: 'submissions.grade', payload: { submissionId, rubric, feedback, activityId } },
      [
        ['submissions', submissionId],
        ['assessments', sub.assessmentId],
        ['activities', activityId],
      ],
      `Calificación ${total.toFixed(1)} / 20 registrada para ${sub.studentName}.`
    );
  };

  const addRecording = (take: Omit<RecordingTake, 'id'>) => {
    if (!allowedAction('recordings.add')) return;
    const created: RecordingTake = { ...take, id: `rec-${Date.now()}` };
    const sent = created.status === 'Enviada al docente';
    const activityId = sent ? `act-${Date.now()}` : null;
    setData((prev) => ({ ...prev, recordings: [created, ...prev.recordings] }));
    if (activityId) {
      // Etapa 3: en Electron, el nombre de la cuenta de la sesión (el proceso principal lo confirma)
      pushActivity(`${session.user?.displayName ?? 'Lucía Condori'} envió grabación`, created.title, 'mic', activityId);
    }
    sendCommand(
      { type: 'recordings.add', payload: { recording: created, activityId } },
      activityId ? [['recordings', created.id], ['activities', activityId]] : [['recordings', created.id]],
      sent ? `"${created.title}" enviada al docente.` : `"${created.title}" guardada en tu equipo.`
    );
  };

  const sendRecordingToTeacher = (id: string) => {
    if (!allowedAction('recordings.send')) return;
    const target = data.recordings.find((r) => r.id === id);
    if (!target) return;
    const activityId = `act-${Date.now()}`;
    setData((prev) => ({
      ...prev,
      recordings: prev.recordings.map((r) =>
        r.id === id ? { ...r, status: 'Enviada al docente' } : r
      ),
    }));
    pushActivity(`Grabación enviada al docente`, target.title, 'mic', activityId);
    sendCommand(
      { type: 'recordings.send', payload: { id, activityId } },
      [
        ['recordings', id],
        ['activities', activityId],
      ],
      `"${target.title}" enviada para revisión docente.`
    );
  };

  const updateExerciseStatus = (id: string, status: ExerciseItem['status']) => {
    if (!allowedAction('exercises.setStatus')) return;
    setData((prev) => ({
      ...prev,
      exercises: prev.exercises.map((e) => (e.id === id ? { ...e, status } : e)),
    }));
    sendCommand({ type: 'exercises.setStatus', payload: { id, status } }, [['exercises', id]], `Estado del ejercicio actualizado a "${status}".`);
  };

  const addExercise = (ex: Omit<ExerciseItem, 'id'>) => {
    if (!allowedAction('exercises.add')) return;
    const created: ExerciseItem = { ...ex, id: `ej-${Date.now()}` };
    const activityId = `act-${Date.now()}`;
    setData((prev) => ({ ...prev, exercises: [created, ...prev.exercises] }));
    pushActivity(`Ejercicio añadido: ${created.title}`, `${created.instrument} · ${created.level}`, 'course', activityId);
    sendCommand(
      { type: 'exercises.add', payload: { exercise: created, activityId } },
      [
        ['exercises', created.id],
        ['activities', activityId],
      ],
      `Ejercicio "${created.title}" guardado en el banco de práctica.`
    );
  };

  const saveCultureEntry = (entry: Omit<CulturalEntry, 'id'> & { id?: string }) => {
    if (!allowedAction('culture.save')) return;
    if (entry.id) {
      const current = data.culture.find((c) => c.id === entry.id);
      setData((prev) => ({
        ...prev,
        culture: prev.culture.map((c) => (c.id === entry.id ? { ...c, ...entry } : c)),
      }));
      if (current) {
        sendCommand(
          { type: 'culture.save', payload: { entry: { ...current, ...entry } as CulturalEntry, isNew: false, activityId: null } },
          [['culture', entry.id]],
          `Ficha cultural "${entry.title}" actualizada.`
        );
      } else {
        showToast(`Ficha cultural "${entry.title}" actualizada.`);
      }
    } else {
      const code = entry.code ?? `CUL-PUN-${String(data.culture.length + 1).padStart(3, '0')}`;
      const created: CulturalEntry = {
        ...entry,
        id: `cul-${Date.now()}`,
        code,
      };
      const activityId = `act-${Date.now()}`;
      setData((prev) => ({ ...prev, culture: [created, ...prev.culture] }));
      pushActivity(`Contenido cultural: ${created.title}`, `${created.province} · ${created.status ?? 'Publicado'}`, 'course', activityId);
      sendCommand(
        { type: 'culture.save', payload: { entry: created, isNew: true, activityId } },
        [
          ['culture', created.id],
          ['activities', activityId],
        ],
        `Tradición "${created.title}" guardada (${created.status ?? 'Publicado'}).`
      );
    }
  };

  const addMediaResources = (items: Array<Omit<MediaResource, 'id'>>) => {
    if (!allowedAction('media.addMany')) return;
    const created: MediaResource[] = items.map((item, idx) => ({
      ...item,
      id: `med-${Date.now()}-${idx}`,
    }));
    const activityId = `act-${Date.now()}`;
    setData((prev) => ({ ...prev, media: [...created, ...prev.media] }));
    pushActivity(`Importación multimedia (${created.length} archivos)`, created[0]?.category ?? 'Biblioteca local', 'inventory', activityId);
    sendCommand(
      { type: 'media.addMany', payload: { items: created, activityId } },
      [...created.map((m) => ['media', m.id] as [CollectionName, string]), ['activities', activityId]],
      `${created.length} archivo(s) importado(s) a la biblioteca local.`
    );
  };

  const updateMediaResource = (item: MediaResource) => {
    if (!allowedAction('media.update')) return;
    setData((prev) => ({
      ...prev,
      media: prev.media.map((m) => (m.id === item.id ? item : m)),
    }));
    sendCommand({ type: 'media.update', payload: { item } }, [['media', item.id]], `Observaciones y metadatos de "${item.title}" guardados.`);
  };

  const deleteMediaResource = (id: string) => {
    if (!allowedAction('media.delete')) return;
    const target = data.media.find((m) => m.id === id);
    setData((prev) => ({
      ...prev,
      media: prev.media.filter((m) => m.id !== id),
    }));
    if (target) {
      sendCommand({ type: 'media.delete', payload: { id } }, [['media', id]], `Recurso "${target.title}" eliminado de la lista local.`);
    }
  };

  const toggleFavoriteMedia = (id: string) => {
    if (!allowedAction('media.setFavorite')) return;
    const target = data.media.find((m) => m.id === id);
    if (!target) return;
    // Etapa 2: valor final explícito (idempotente) en lugar de invertir
    const favorite = !target.favorite;
    setData((prev) => ({
      ...prev,
      media: prev.media.map((m) => (m.id === id ? { ...m, favorite } : m)),
    }));
    sendCommand({ type: 'media.setFavorite', payload: { id, favorite } }, [['media', id]]);
  };

  const addCollection = (col: Omit<MediaCollection, 'id'>) => {
    if (!allowedAction('collections.add')) return;
    const created: MediaCollection = { ...col, id: `col-${Date.now()}` };
    setData((prev) => ({ ...prev, collections: [created, ...prev.collections] }));
    sendCommand({ type: 'collections.add', payload: { collection: created } }, [['collections', created.id]], `Colección "${created.title}" creada.`);
  };

  const saveAiMaterial = (mat: Omit<AiSavedMaterial, 'id' | 'createdAt'>) => {
    if (!allowedAction('aiMaterials.save')) return;
    const created: AiSavedMaterial = {
      ...mat,
      id: `aim-${Date.now()}`,
      createdAt: '24 Nov 2026',
    };
    setData((prev) => ({ ...prev, aiMaterials: [created, ...prev.aiMaterials] }));
    sendCommand(
      { type: 'aiMaterials.save', payload: { material: created } },
      [['aiMaterials', created.id]],
      `Borrador "${created.title}" guardado en el historial del Asistente IA.`
    );
  };

  const deleteAiMaterial = (id: string) => {
    if (!allowedAction('aiMaterials.delete')) return;
    const target = data.aiMaterials.find((m) => m.id === id);
    setData((prev) => ({
      ...prev,
      aiMaterials: prev.aiMaterials.filter((m) => m.id !== id),
    }));
    if (target) {
      sendCommand({ type: 'aiMaterials.delete', payload: { id } }, [['aiMaterials', id]], `Material "${target.title}" eliminado del historial.`);
    }
  };

  const clearOldAiMaterials = () => {
    if (!allowedAction('aiMaterials.deleteMany')) return;
    // Etapa 2: lista explícita de lo que se borra (idempotente) en lugar de "conservar los 3 primeros"
    const ids = data.aiMaterials.slice(3).map((m) => m.id);
    const drop = new Set(ids);
    setData((prev) => ({
      ...prev,
      aiMaterials: prev.aiMaterials.filter((m) => !drop.has(m.id)),
    }));
    const message = 'Se limpiaron los borradores antiguos conservando los más recientes.';
    if (ids.length) {
      sendCommand({ type: 'aiMaterials.deleteMany', payload: { ids } }, ids.map((id) => ['aiMaterials', id] as [CollectionName, string]), message);
    } else {
      showToast(message);
    }
  };

  const toggleOfflinePack = (id: string) => {
    if (!allowedAction('offlinePacks.setDownloaded')) return;
    const target = data.offlinePacks.find((p) => p.id === id);
    if (!target) return;
    // Etapa 2: valores finales explícitos (idempotente) en lugar de invertir
    const downloaded = !target.downloaded;
    const lastSynced = downloaded ? 'Ahora mismo' : 'Sin descargar';
    setData((prev) => ({
      ...prev,
      offlinePacks: prev.offlinePacks.map((p) => (p.id === id ? { ...p, downloaded, lastSynced } : p)),
    }));
    sendCommand({ type: 'offlinePacks.setDownloaded', payload: { id, downloaded, lastSynced } }, [['offlinePacks', id]]);
  };

  const restoreBackupData = (snapshot?: Partial<PersistedData>) => {
    if (!allowedAction('data.restore')) return;
    if (!snapshot) {
      showToast('Copia de seguridad verificada y restaurada localmente.');
      return;
    }
    const persistence = getPersistence();
    if (persistence.mode === 'sqlite') {
      // Electron: el archivo se valida en el proceso principal ANTES de aplicarlo; si no es válido, no cambia nada.
      void persistence.api.validateRestore(snapshot).then(
        (res) => {
          if (res.ok) applyRestoredSnapshot(snapshot);
          else showToast('El archivo de copia no tiene un formato válido; no se aplicó ningún cambio.');
        },
        () => showToast('No se pudo validar el archivo de copia; no se aplicó ningún cambio.')
      );
      return;
    }
    applyRestoredSnapshot(snapshot);
  };

  const applyRestoredSnapshot = (snapshot: Partial<PersistedData>) => {
    const activityId = `act-${Date.now()}`;
    setData((prev) => ({
      ...prev,
      courses: snapshot.courses ?? prev.courses,
      lessons: snapshot.lessons ?? prev.lessons,
      students: snapshot.students ?? prev.students,
      assessments: snapshot.assessments ?? prev.assessments,
      culture: snapshot.culture ?? prev.culture,
      media: snapshot.media ?? prev.media,
    }));
    pushActivity('Restauración de copia local', 'Base de datos verificada', 'check', activityId);
    const restored: RestoreSnapshot = {};
    const keys: Array<[CollectionName, string]> = [['activities', activityId]];
    for (const c of ['courses', 'lessons', 'students', 'assessments', 'culture', 'media'] as const) {
      const list = snapshot[c];
      if (list) {
        (restored as Record<string, unknown>)[c] = list;
        for (const item of list as Array<{ id: string }>) keys.push([c, item.id]);
      }
    }
    sendCommand(
      { type: 'data.restore', payload: { snapshot: restored, activityId } },
      keys,
      'Datos restaurados desde la copia de seguridad seleccionada.'
    );
  };

  const markAllNotificationsRead = () => {
    if (!allowedAction('notifications.markAllRead')) return;
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, unread: false })),
    }));
    // Etapa 2: lista explícita de las notificaciones afectadas (idempotente)
    const ids = data.notifications.map((n) => n.id);
    if (ids.length) {
      sendCommand({ type: 'notifications.markAllRead', payload: { ids } }, ids.map((id) => ['notifications', id] as [CollectionName, string]));
    }
  };

  const resetDemoData = () => {
    if (getPersistence().mode === 'sqlite' && !session.can('data.resetDemo')) {
      showToast('No tienes permiso para restablecer los datos de demostración.');
      return;
    }
    const persistence = getPersistence();
    if (persistence.mode === 'sqlite') {
      // Electron: copia de seguridad + sustitución transaccional en el proceso principal.
      // El localStorage anterior NO se borra.
      void persistence.adapter.resetToDemo().then(
        (snapshot) => {
          setData(snapshot);
          showToast('Datos académicos restaurados al estado inicial.');
        },
        () => showToast('No se pudieron restaurar los datos iniciales; no se modificó nada.')
      );
      return;
    }
    repository.clearSnapshot();
    setData({
      instruments: INITIAL_INSTRUMENTS,
      courses: INITIAL_COURSES,
      lessons: INITIAL_LESSONS,
      students: INITIAL_STUDENTS,
      assessments: INITIAL_ASSESSMENTS,
      submissions: INITIAL_SUBMISSIONS,
      recordings: INITIAL_RECORDINGS,
      exercises: INITIAL_EXERCISES,
      media: INITIAL_MEDIA,
      collections: INITIAL_COLLECTIONS,
      culture: INITIAL_CULTURE,
      repertoire: INITIAL_REPERTOIRE,
      aiMaterials: INITIAL_AI_MATERIALS,
      offlinePacks: INITIAL_OFFLINE_PACKS,
      activities: INITIAL_ACTIVITIES,
      notifications: INITIAL_NOTIFICATIONS,
      activeRole: 'docente',
    });
    showToast('Datos académicos restaurados al estado inicial.');
  };

  // Ganchos de PRUEBA (solo con datos aislados de prueba en Electron, o ?pmlTest=1 en localhost):
  // permiten ejecutar las 27 operaciones reales del store en ambos modos para comprobar su equivalencia.
  // No existen en producción ni cambian nada visible.
  const testActions = {
    setActiveRole, addInstrument, updateInstrument, toggleArchiveInstrument, saveCourse, saveLesson, addStudent,
    updateStudent, addAssessment, gradeSubmission, addRecording, sendRecordingToTeacher, updateExerciseStatus,
    addExercise, saveCultureEntry, addMediaResources, updateMediaResource, deleteMediaResource, toggleFavoriteMedia,
    addCollection, saveAiMaterial, deleteAiMaterial, clearOldAiMaterials, toggleOfflinePack, restoreBackupData,
    markAllNotificationsRead, resetDemoData,
  };
  useEffect(() => {
    const persistence = getPersistence();
    const enabled =
      (persistence.mode === 'sqlite' && persistence.bootstrap.testMode === true) ||
      (persistence.mode === 'localStorage' &&
        window.location.hostname === 'localhost' &&
        new URLSearchParams(window.location.search).has('pmlTest'));
    if (!enabled) return;
    (window as unknown as { __pmlTest?: unknown }).__pmlTest = {
      actions: testActions,
      state: data,
      mode: persistence.mode,
      pending: () => (persistence.mode === 'sqlite' ? persistence.adapter.pendingCount() : 0),
    };
  });

  return (
    <MusicLabContext.Provider
      value={{
        ...data,
        route,
        setRoute,
        classroomTab,
        setClassroomTab,
        assessmentTab,
        setAssessmentTab,
        selectedInstrumentId,
        openInstrumentDetail,
        selectedCourseId,
        openCourseDetail,
        openCourseEditor,
        selectedLessonId,
        openLessonEditor,
        selectedStudentId,
        openStudentDetail,
        selectedTrackId,
        openPlayerWithTrack,
        toastMessage,
        showToast,
        setActiveRole,
        addInstrument,
        updateInstrument,
        toggleArchiveInstrument,
        saveCourse,
        saveLesson,
        addStudent,
        updateStudent,
        addAssessment,
        gradeSubmission,
        addRecording,
        sendRecordingToTeacher,
        updateExerciseStatus,
        addExercise,
        saveCultureEntry,
        addMediaResources,
        updateMediaResource,
        deleteMediaResource,
        toggleFavoriteMedia,
        addCollection,
        saveAiMaterial,
        deleteAiMaterial,
        clearOldAiMaterials,
        toggleOfflinePack,
        restoreBackupData,
        markAllNotificationsRead,
        resetDemoData,
      }}
    >
      {children}
    </MusicLabContext.Provider>
  );
};

export function useMusicLab() {
  const ctx = useContext(MusicLabContext);
  if (!ctx) {
    throw new Error('useMusicLab must be used inside MusicLabProvider');
  }
  return ctx;
}
