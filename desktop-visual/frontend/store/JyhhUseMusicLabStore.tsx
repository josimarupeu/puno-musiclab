import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  JyhhActiveUserRole,
  JyhhActivityItem,
  JyhhAiSavedMaterial,
  JyhhAppRoute,
  JyhhAssessment,
  JyhhAssessmentTab,
  JyhhClassroomTab,
  JyhhCourse,
  JyhhCulturalEntry,
  JyhhExerciseItem,
  JyhhInstrument,
  JyhhLessonItem,
  JyhhMediaCollection,
  JyhhMediaResource,
  JyhhNotificationItem,
  JyhhOfflinePack,
  JyhhPracticeSubmission,
  JyhhRecordingTake,
  JyhhRepertoirePiece,
  JyhhStudent,
} from '../types/JyhhMusiclab';
import {
  JYHH_INITIAL_ACTIVITIES,
  JYHH_INITIAL_AI_MATERIALS,
  JYHH_INITIAL_ASSESSMENTS,
  JYHH_INITIAL_COLLECTIONS,
  JYHH_INITIAL_COURSES,
  JYHH_INITIAL_CULTURE,
  JYHH_INITIAL_EXERCISES,
  JYHH_INITIAL_INSTRUMENTS,
  JYHH_INITIAL_LESSONS,
  JYHH_INITIAL_MEDIA,
  JYHH_INITIAL_NOTIFICATIONS,
  JYHH_INITIAL_OFFLINE_PACKS,
  JYHH_INITIAL_RECORDINGS,
  JYHH_INITIAL_REPERTOIRE,
  JYHH_INITIAL_STUDENTS,
  JYHH_INITIAL_SUBMISSIONS,
} from '../data/JyhhSeedData';
import { jyhhCreateLocalRepository } from '../core/database/JyhhLocalRepository';
import { jyhhGetPersistence } from '../core/database/JyhhPersistence';
import { jyhhApplyReconcilePatch } from '../core/database/JyhhReconcile';
import type { JyhhCommandResult, JyhhCommandType, JyhhDomainCommand, JyhhRestoreSnapshot } from '../shared/JyhhCommands';
import { JYHH_COMMAND_PERMISSIONS } from '../shared/JyhhPermissions';
import type { JyhhCollectionName } from '../shared/JyhhIpc';
import { jyhhUseSession } from '../core/auth/JyhhSession';

const jyhhRepository = jyhhCreateLocalRepository<Partial<JyhhPersistedData>>();

interface JyhhPersistedData {
  instruments: JyhhInstrument[];
  courses: JyhhCourse[];
  lessons: JyhhLessonItem[];
  students: JyhhStudent[];
  assessments: JyhhAssessment[];
  submissions: JyhhPracticeSubmission[];
  recordings: JyhhRecordingTake[];
  exercises: JyhhExerciseItem[];
  media: JyhhMediaResource[];
  collections: JyhhMediaCollection[];
  culture: JyhhCulturalEntry[];
  repertoire: JyhhRepertoirePiece[];
  aiMaterials: JyhhAiSavedMaterial[];
  offlinePacks: JyhhOfflinePack[];
  activities: JyhhActivityItem[];
  notifications: JyhhNotificationItem[];
  activeRole: JyhhActiveUserRole;
}

function jyhhLoadInitialState(): JyhhPersistedData {
  try {
    const jyhhPersistence = jyhhGetPersistence();
    const jyhhParsed: Partial<JyhhPersistedData> | null =
      jyhhPersistence.mode === 'sqlite' ? jyhhPersistence.initialSnapshot : jyhhRepository.loadSnapshot();
    if (jyhhParsed) {
      const jyhhParsedMedia = (jyhhParsed.media ?? JYHH_INITIAL_MEDIA).map((jyhhM) => ({
        ...jyhhM,
        category:
          jyhhM.category ??
          (jyhhM.type === 'Audio'
            ? 'Audios musicales'
            : jyhhM.type === 'Video'
            ? 'Videos educativos'
            : jyhhM.type === 'Partitura'
            ? 'Partituras'
            : jyhhM.type === 'Imagen'
            ? 'Fotografías'
            : 'Documentos PDF'),
        tags: jyhhM.tags ?? [jyhhM.instrument],
      }));
      const jyhhParsedCulture =
        jyhhParsed.culture && jyhhParsed.culture.length >= JYHH_INITIAL_CULTURE.length
          ? jyhhParsed.culture
          : JYHH_INITIAL_CULTURE;

      return {
        instruments: jyhhParsed.instruments ?? JYHH_INITIAL_INSTRUMENTS,
        courses: jyhhParsed.courses ?? JYHH_INITIAL_COURSES,
        lessons: jyhhParsed.lessons ?? JYHH_INITIAL_LESSONS,
        students: jyhhParsed.students ?? JYHH_INITIAL_STUDENTS,
        assessments: jyhhParsed.assessments ?? JYHH_INITIAL_ASSESSMENTS,
        submissions: jyhhParsed.submissions ?? JYHH_INITIAL_SUBMISSIONS,
        recordings: jyhhParsed.recordings ?? JYHH_INITIAL_RECORDINGS,
        exercises: jyhhParsed.exercises ?? JYHH_INITIAL_EXERCISES,
        media: jyhhParsedMedia,
        collections: jyhhParsed.collections ?? JYHH_INITIAL_COLLECTIONS,
        culture: jyhhParsedCulture,
        repertoire: jyhhParsed.repertoire ?? JYHH_INITIAL_REPERTOIRE,
        aiMaterials: jyhhParsed.aiMaterials ?? JYHH_INITIAL_AI_MATERIALS,
        offlinePacks: jyhhParsed.offlinePacks ?? JYHH_INITIAL_OFFLINE_PACKS,
        activities: jyhhParsed.activities ?? JYHH_INITIAL_ACTIVITIES,
        notifications: jyhhParsed.notifications ?? JYHH_INITIAL_NOTIFICATIONS,
        activeRole: jyhhParsed.activeRole ?? 'docente',
      };
    }
  } catch {
  }
  return {
    instruments: JYHH_INITIAL_INSTRUMENTS,
    courses: JYHH_INITIAL_COURSES,
    lessons: JYHH_INITIAL_LESSONS,
    students: JYHH_INITIAL_STUDENTS,
    assessments: JYHH_INITIAL_ASSESSMENTS,
    submissions: JYHH_INITIAL_SUBMISSIONS,
    recordings: JYHH_INITIAL_RECORDINGS,
    exercises: JYHH_INITIAL_EXERCISES,
    media: JYHH_INITIAL_MEDIA,
    collections: JYHH_INITIAL_COLLECTIONS,
    culture: JYHH_INITIAL_CULTURE,
    repertoire: JYHH_INITIAL_REPERTOIRE,
    aiMaterials: JYHH_INITIAL_AI_MATERIALS,
    offlinePacks: JYHH_INITIAL_OFFLINE_PACKS,
    activities: JYHH_INITIAL_ACTIVITIES,
    notifications: JYHH_INITIAL_NOTIFICATIONS,
    activeRole: 'docente',
  };
}

interface JyhhMusicLabContextValue extends JyhhPersistedData {
  route: JyhhAppRoute;
  setRoute: (r: JyhhAppRoute) => void;
  classroomTab: JyhhClassroomTab;
  setClassroomTab: (t: JyhhClassroomTab) => void;
  assessmentTab: JyhhAssessmentTab;
  setAssessmentTab: (t: JyhhAssessmentTab) => void;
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
  setActiveRole: (role: JyhhActiveUserRole) => void;
  addInstrument: (inst: Omit<JyhhInstrument, 'id' | 'code'>) => void;
  updateInstrument: (inst: JyhhInstrument) => void;
  toggleArchiveInstrument: (id: string) => void;
  saveCourse: (course: Omit<JyhhCourse, 'id' | 'code'> & { id?: string }) => void;
  saveLesson: (lesson: JyhhLessonItem) => void;
  addStudent: (student: Omit<JyhhStudent, 'id' | 'code'>) => void;
  updateStudent: (student: JyhhStudent) => void;
  addAssessment: (assessment: Omit<JyhhAssessment, 'id'>) => void;
  gradeSubmission: (
    submissionId: string,
    rubric: JyhhPracticeSubmission['rubric'],
    feedback: string
  ) => void;
  addRecording: (take: Omit<JyhhRecordingTake, 'id'>) => void;
  sendRecordingToTeacher: (id: string) => void;
  updateExerciseStatus: (id: string, status: JyhhExerciseItem['status']) => void;
  addExercise: (ex: Omit<JyhhExerciseItem, 'id'>) => void;
  saveCultureEntry: (entry: Omit<JyhhCulturalEntry, 'id'> & { id?: string }) => void;
  addMediaResources: (items: Array<Omit<JyhhMediaResource, 'id'>>) => void;
  updateMediaResource: (item: JyhhMediaResource) => void;
  deleteMediaResource: (id: string) => void;
  toggleFavoriteMedia: (id: string) => void;
  addCollection: (col: Omit<JyhhMediaCollection, 'id'>) => void;
  saveAiMaterial: (mat: Omit<JyhhAiSavedMaterial, 'id' | 'createdAt'>) => void;
  deleteAiMaterial: (id: string) => void;
  clearOldAiMaterials: () => void;
  toggleOfflinePack: (id: string) => void;
  restoreBackupData: (snapshot?: Partial<JyhhPersistedData>) => void;
  markAllNotificationsRead: () => void;
  resetDemoData: () => void;
}

const JyhhMusicLabContext = createContext<JyhhMusicLabContextValue | null>(null);

export const JyhhMusicLabProvider: React.FC<{ children: React.ReactNode }> = ({ children: jyhhChildren }) => {
  const jyhhSession = jyhhUseSession();
  const jyhhAllowedAction = (jyhhType: JyhhCommandType): boolean => {
    if (jyhhGetPersistence().mode !== 'sqlite') return true;
    const jyhhNeeded = JYHH_COMMAND_PERMISSIONS[jyhhType];
    if (jyhhNeeded && jyhhSession.can(jyhhNeeded)) return true;
    jyhhShowToast('No tienes permiso para realizar esta operación.');
    return false;
  };
  const [jyhhData, jyhhSetData] = useState<JyhhPersistedData>(jyhhLoadInitialState);
  const [jyhhRoute, jyhhSetRoute] = useState<JyhhAppRoute>('dashboard');
  const [jyhhClassroomTab, jyhhSetClassroomTab] = useState<JyhhClassroomTab>('principal');
  const [jyhhAssessmentTab, jyhhSetAssessmentTab] = useState<JyhhAssessmentTab>('panel');
  const [jyhhSelectedInstrumentId, jyhhSetSelectedInstrumentId] = useState<string>('inst-1');
  const [jyhhSelectedCourseId, jyhhSetSelectedCourseId] = useState<string>('cur-1');
  const [jyhhSelectedLessonId, jyhhSetSelectedLessonId] = useState<string>('lec-3');
  const [jyhhSelectedStudentId, jyhhSetSelectedStudentId] = useState<string>('est-1');
  const [jyhhSelectedTrackId, jyhhSetSelectedTrackId] = useState<string>('sikuri-taquile');
  const [jyhhToastMessage, jyhhSetToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const jyhhPersistence = jyhhGetPersistence();
    if (jyhhPersistence.mode === 'sqlite') jyhhPersistence.adapter.schedule(jyhhData);
    else jyhhRepository.saveSnapshot(jyhhData);
  }, [jyhhData]);

  const jyhhShowToast = (jyhhMsg: string) => {
    jyhhSetToastMessage(jyhhMsg);
    window.setTimeout(() => {
      jyhhSetToastMessage((jyhhPrev) => (jyhhPrev === jyhhMsg ? null : jyhhPrev));
    }, 3200);
  };

  useEffect(() => {
    const jyhhPersistence = jyhhGetPersistence();
    if (jyhhPersistence.mode !== 'sqlite') return;
    const jyhhOff = jyhhPersistence.adapter.onEvent((jyhhEvent) => {
      if (jyhhEvent.kind === 'reconcile') {
        jyhhSetData((jyhhPrev) => jyhhApplyReconcilePatch(jyhhPrev, jyhhEvent.patch));
        if (jyhhEvent.message) jyhhShowToast(jyhhEvent.message);
        return;
      }
      jyhhShowToast(jyhhEvent.message);
    });
    const jyhhOnKeyDown = (jyhhE: KeyboardEvent) => {
      if ((jyhhE.ctrlKey || jyhhE.metaKey) && jyhhE.key.toLowerCase() === 's') {
        jyhhE.preventDefault();
        void jyhhPersistence.adapter.retryNow();
      }
    };
    window.addEventListener('keydown', jyhhOnKeyDown);
    const jyhhRecovery = jyhhPersistence.bootstrap.recovery;
    if (jyhhRecovery) {
      const jyhhParts: string[] = [];
      if (jyhhRecovery.applied > 0 && jyhhRecovery.pending === 0) jyhhParts.push(`Se recuperaron y guardaron ${jyhhRecovery.applied} cambio(s) pendiente(s) de la sesión anterior.`);
      if (jyhhRecovery.pending > 0) jyhhParts.push(`Hay ${jyhhRecovery.pending} cambio(s) de la sesión anterior registrados en el diario local que AÚN NO se guardaron; se reintentará automáticamente y aparecerán al reiniciar la aplicación.`);
      if (jyhhRecovery.rejected > 0) jyhhParts.push(`${jyhhRecovery.rejected} cambio(s) de la sesión anterior no se pudieron aplicar y se conservaron aparte para su revisión.`);
      if (jyhhRecovery.unrecoverable) jyhhParts.push('El diario de cambios pendientes estaba dañado y no se pudo recuperar; se conservó una copia para su revisión.');
      else if (jyhhRecovery.damaged) jyhhParts.push('El diario de cambios pendientes estaba dañado; se usó su última versión válida y se conservó una copia.');
      if (jyhhParts.length) jyhhShowToast(jyhhParts.join(' '));
    }
    return () => {
      jyhhOff();
      window.removeEventListener('keydown', jyhhOnKeyDown);
    };
  }, []);

  const jyhhPushActivity = (
    jyhhTitle: string,
    jyhhSubtitle: string,
    jyhhIcon: JyhhActivityItem['icon'],
    jyhhId: string = `act-${Date.now()}`
  ) => {
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      activities: [
        { id: jyhhId, title: jyhhTitle, subtitle: jyhhSubtitle, timeAgo: 'Ahora', icon: jyhhIcon },
        ...jyhhPrev.activities.slice(0, 7),
      ],
    }));
  };

  const jyhhSendCommand = (
    jyhhCommand: JyhhDomainCommand,
    jyhhKeys: Array<[JyhhCollectionName, string]>,
    jyhhSaved?: string | ((result: JyhhCommandResult | null) => string)
  ) => {
    const jyhhPersistence = jyhhGetPersistence();
    const jyhhMessage = (jyhhR: JyhhCommandResult | null) => (typeof jyhhSaved === 'function' ? jyhhSaved(jyhhR) : jyhhSaved);
    if (jyhhPersistence.mode === 'sqlite') {
      jyhhPersistence.adapter.enqueueCommand(jyhhCommand, jyhhKeys, jyhhSaved ? (jyhhR) => jyhhShowToast(jyhhMessage(jyhhR) as string) : undefined);
    } else if (jyhhSaved) {
      jyhhShowToast(jyhhMessage(null) as string);
    }
  };

  const jyhhOpenInstrumentDetail = (jyhhId: string) => {
    jyhhSetSelectedInstrumentId(jyhhId);
    jyhhSetRoute('instrument-detail');
  };

  const jyhhOpenCourseDetail = (jyhhId: string) => {
    jyhhSetSelectedCourseId(jyhhId);
    jyhhSetRoute('course-detail');
  };

  const jyhhOpenCourseEditor = (jyhhId?: string) => {
    jyhhSetSelectedCourseId(jyhhId ?? '');
    jyhhSetRoute('course-editor');
  };

  const jyhhOpenLessonEditor = (jyhhId?: string) => {
    if (jyhhId) jyhhSetSelectedLessonId(jyhhId);
    jyhhSetRoute('lessons');
  };

  const jyhhOpenStudentDetail = (jyhhId: string) => {
    jyhhSetSelectedStudentId(jyhhId);
    jyhhSetRoute('student-detail');
  };

  const jyhhOpenPlayerWithTrack = (jyhhTrackId: string) => {
    jyhhSetSelectedTrackId(jyhhTrackId);
    jyhhSetClassroomTab('reproductor');
    jyhhSetRoute('classroom');
  };

  const jyhhSetActiveRole = (jyhhActiveRole: JyhhActiveUserRole) => {
    if (jyhhGetPersistence().mode === 'sqlite') {
      jyhhShowToast('El rol lo determina la cuenta con la que iniciaste sesión.');
      return;
    }
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, activeRole: jyhhActiveRole }));
    jyhhSendCommand(
      { type: 'settings.setRole', payload: { role: jyhhActiveRole } },
      [],
      jyhhActiveRole === 'docente'
        ? 'Rol cambiado a Docente (Prof. Carlos Mamani)'
        : 'Rol cambiado a Estudiante (Lucía Condori)'
    );
  };

  const jyhhAddInstrument = (jyhhInst: Omit<JyhhInstrument, 'id' | 'code'>) => {
    if (!jyhhAllowedAction('instruments.add')) return;
    const jyhhNextNum = jyhhData.instruments.length + 1;
    const jyhhCreated: JyhhInstrument = {
      ...jyhhInst,
      id: `inst-${Date.now()}`,
      code: `INST-${String(jyhhNextNum).padStart(3, '0')}`,
    };
    const jyhhActivityId = `act-${Date.now()}`;
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, instruments: [jyhhCreated, ...jyhhPrev.instruments] }));
    jyhhPushActivity(`${jyhhCreated.name} registrado`, `Inventario · Código ${jyhhCreated.code}`, 'inventory', jyhhActivityId);
    jyhhSendCommand(
      { type: 'instruments.add', payload: { instrument: jyhhCreated, activityId: jyhhActivityId } },
      [
        ['instruments', jyhhCreated.id],
        ['activities', jyhhActivityId],
      ],
      `Instrumento "${jyhhCreated.name}" registrado correctamente.`
    );
  };

  const jyhhUpdateInstrument = (jyhhInst: JyhhInstrument) => {
    if (!jyhhAllowedAction('instruments.update')) return;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      instruments: jyhhPrev.instruments.map((jyhhItem) => (jyhhItem.id === jyhhInst.id ? jyhhInst : jyhhItem)),
    }));
    jyhhSendCommand({ type: 'instruments.update', payload: { instrument: jyhhInst } }, [['instruments', jyhhInst.id]], `Ficha de "${jyhhInst.name}" actualizada.`);
  };

  const jyhhToggleArchiveInstrument = (jyhhId: string) => {
    if (!jyhhAllowedAction('instruments.setArchived')) return;
    const jyhhTarget = jyhhData.instruments.find((jyhhI) => jyhhI.id === jyhhId);
    if (!jyhhTarget) return;
    const jyhhArchived = !jyhhTarget.archived;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      instruments: jyhhPrev.instruments.map((jyhhI) => (jyhhI.id === jyhhId ? { ...jyhhI, archived: jyhhArchived } : jyhhI)),
    }));
    jyhhSendCommand(
      { type: 'instruments.setArchived', payload: { id: jyhhId, archived: jyhhArchived } },
      [['instruments', jyhhId]],
      jyhhTarget.archived ? `"${jyhhTarget.name}" restaurado al catálogo.` : `"${jyhhTarget.name}" archivado.`
    );
  };

  const jyhhSaveCourse = (jyhhCourse: Omit<JyhhCourse, 'id' | 'code'> & { id?: string }) => {
    if (!jyhhAllowedAction('courses.save')) return;
    if (jyhhCourse.id) {
      const jyhhCurrent = jyhhData.courses.find((jyhhC) => jyhhC.id === jyhhCourse.id);
      jyhhSetData((jyhhPrev) => ({
        ...jyhhPrev,
        courses: jyhhPrev.courses.map((jyhhC) => (jyhhC.id === jyhhCourse.id ? { ...jyhhC, ...jyhhCourse } : jyhhC)),
      }));
      if (jyhhCurrent) {
        jyhhSendCommand(
          { type: 'courses.save', payload: { course: { ...jyhhCurrent, ...jyhhCourse } as JyhhCourse, isNew: false, activityId: null } },
          [['courses', jyhhCourse.id]],
          `Curso "${jyhhCourse.title}" actualizado.`
        );
      } else {
        jyhhShowToast(`Curso "${jyhhCourse.title}" actualizado.`);
      }
    } else {
      const jyhhNextCode = `CUR-${101 + jyhhData.courses.length}`;
      const jyhhCreated: JyhhCourse = {
        ...jyhhCourse,
        id: `cur-${Date.now()}`,
        code: jyhhNextCode,
      };
      const jyhhActivityId = `act-${Date.now()}`;
      jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, courses: [jyhhCreated, ...jyhhPrev.courses] }));
      jyhhSetSelectedCourseId(jyhhCreated.id);
      jyhhPushActivity(`Curso creado: ${jyhhCreated.title}`, `${jyhhCreated.instrument} · ${jyhhCreated.level}`, 'course', jyhhActivityId);
      jyhhSendCommand(
        { type: 'courses.save', payload: { course: jyhhCreated, isNew: true, activityId: jyhhActivityId } },
        [
          ['courses', jyhhCreated.id],
          ['activities', jyhhActivityId],
        ],
        `Curso "${jyhhCreated.title}" guardado (${jyhhCreated.status}).`
      );
    }
  };

  const jyhhSaveLesson = (jyhhLesson: JyhhLessonItem) => {
    if (!jyhhAllowedAction('lessons.save')) return;
    jyhhSetData((jyhhPrev) => {
      const jyhhExists = jyhhPrev.lessons.some((jyhhL) => jyhhL.id === jyhhLesson.id);
      return {
        ...jyhhPrev,
        lessons: jyhhExists
          ? jyhhPrev.lessons.map((jyhhL) => (jyhhL.id === jyhhLesson.id ? jyhhLesson : jyhhL))
          : [...jyhhPrev.lessons, jyhhLesson],
      };
    });
    jyhhSendCommand({ type: 'lessons.save', payload: { lesson: jyhhLesson } }, [['lessons', jyhhLesson.id]], `Lección "${jyhhLesson.title}" guardada.`);
  };

  const jyhhAddStudent = (jyhhStudent: Omit<JyhhStudent, 'id' | 'code'>) => {
    if (!jyhhAllowedAction('students.add')) return;
    const jyhhNextNum = 14 + jyhhData.students.length * 7;
    const jyhhCreated: JyhhStudent = {
      ...jyhhStudent,
      id: `est-${Date.now()}`,
      code: `PML-2026-${String(jyhhNextNum).padStart(3, '0')}`,
    };
    const jyhhActivityId = `act-${Date.now()}`;
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, students: [jyhhCreated, ...jyhhPrev.students] }));
    jyhhPushActivity(`Estudiante matriculado: ${jyhhCreated.name}`, `${jyhhCreated.course} · ${jyhhCreated.group}`, 'check', jyhhActivityId);
    jyhhSendCommand(
      { type: 'students.add', payload: { student: jyhhCreated, activityId: jyhhActivityId } },
      [
        ['students', jyhhCreated.id],
        ['activities', jyhhActivityId],
      ],
      (jyhhR) => `Estudiante "${jyhhCreated.name}" registrado con código ${jyhhR?.upserts.students?.find((jyhhX) => jyhhX.id === jyhhCreated.id)?.code ?? jyhhCreated.code}.`
    );
  };

  const jyhhUpdateStudent = (jyhhStudent: JyhhStudent) => {
    if (!jyhhAllowedAction('students.update')) return;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      students: jyhhPrev.students.map((jyhhS) => (jyhhS.id === jyhhStudent.id ? jyhhStudent : jyhhS)),
    }));
    jyhhSendCommand({ type: 'students.update', payload: { student: jyhhStudent } }, [['students', jyhhStudent.id]], `Ficha de ${jyhhStudent.name} guardada.`);
  };

  const jyhhAddAssessment = (jyhhAssessment: Omit<JyhhAssessment, 'id'>) => {
    if (!jyhhAllowedAction('assessments.add')) return;
    const jyhhCreated: JyhhAssessment = { ...jyhhAssessment, id: `eva-${Date.now()}` };
    const jyhhActivityId = `act-${Date.now()}`;
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, assessments: [jyhhCreated, ...jyhhPrev.assessments] }));
    jyhhPushActivity(`Nueva evaluación: ${jyhhCreated.title}`, `${jyhhCreated.course} · ${jyhhCreated.type}`, 'course', jyhhActivityId);
    jyhhSendCommand(
      { type: 'assessments.add', payload: { assessment: jyhhCreated, activityId: jyhhActivityId } },
      [
        ['assessments', jyhhCreated.id],
        ['activities', jyhhActivityId],
      ],
      `Evaluación "${jyhhCreated.title}" creada.`
    );
  };

  const jyhhGradeSubmission = (
    jyhhSubmissionId: string,
    jyhhRubric: JyhhPracticeSubmission['rubric'],
    jyhhFeedback: string
  ) => {
    if (!jyhhAllowedAction('submissions.grade')) return;
    const jyhhSub = jyhhData.submissions.find((jyhhS) => jyhhS.id === jyhhSubmissionId);
    if (!jyhhSub) return;
    const jyhhWasPending = jyhhSub.status === 'Pendiente';
    const jyhhTotal = jyhhRubric.afinacion + jyhhRubric.ritmo + jyhhRubric.tecnica + jyhhRubric.expresion;
    const jyhhActivityId = `act-${Date.now()}`;

    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      submissions: jyhhPrev.submissions.map((jyhhS) =>
        jyhhS.id === jyhhSubmissionId ? { ...jyhhS, rubric: jyhhRubric, feedback: jyhhFeedback, status: 'Calificada' } : jyhhS
      ),
      assessments: jyhhWasPending
        ? jyhhPrev.assessments.map((jyhhA) =>
            jyhhA.id === jyhhSub.assessmentId
              ? {
                  ...jyhhA,
                  pendingCount: Math.max(0, jyhhA.pendingCount - 1),
                  status: Math.max(0, jyhhA.pendingCount - 1) === 0 ? 'Calificada' : jyhhA.status,
                }
              : jyhhA
          )
        : jyhhPrev.assessments,
    }));
    jyhhPushActivity(
      `Práctica calificada: ${jyhhSub.studentName}`,
      `${jyhhSub.assessmentTitle} · ${jyhhTotal.toFixed(1)}/20`,
      'check',
      jyhhActivityId
    );
    jyhhSendCommand(
      { type: 'submissions.grade', payload: { submissionId: jyhhSubmissionId, rubric: jyhhRubric, feedback: jyhhFeedback, activityId: jyhhActivityId } },
      [
        ['submissions', jyhhSubmissionId],
        ['assessments', jyhhSub.assessmentId],
        ['activities', jyhhActivityId],
      ],
      `Calificación ${jyhhTotal.toFixed(1)} / 20 registrada para ${jyhhSub.studentName}.`
    );
  };

  const jyhhAddRecording = (jyhhTake: Omit<JyhhRecordingTake, 'id'>) => {
    if (!jyhhAllowedAction('recordings.add')) return;
    const jyhhCreated: JyhhRecordingTake = { ...jyhhTake, id: `rec-${Date.now()}` };
    const jyhhSent = jyhhCreated.status === 'Enviada al docente';
    const jyhhActivityId = jyhhSent ? `act-${Date.now()}` : null;
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, recordings: [jyhhCreated, ...jyhhPrev.recordings] }));
    if (jyhhActivityId) {
      jyhhPushActivity(`${jyhhSession.user?.displayName ?? 'Lucía Condori'} envió grabación`, jyhhCreated.title, 'mic', jyhhActivityId);
    }
    jyhhSendCommand(
      { type: 'recordings.add', payload: { recording: jyhhCreated, activityId: jyhhActivityId } },
      jyhhActivityId ? [['recordings', jyhhCreated.id], ['activities', jyhhActivityId]] : [['recordings', jyhhCreated.id]],
      jyhhSent ? `"${jyhhCreated.title}" enviada al docente.` : `"${jyhhCreated.title}" guardada en tu equipo.`
    );
  };

  const jyhhSendRecordingToTeacher = (jyhhId: string) => {
    if (!jyhhAllowedAction('recordings.send')) return;
    const jyhhTarget = jyhhData.recordings.find((jyhhR) => jyhhR.id === jyhhId);
    if (!jyhhTarget) return;
    const jyhhActivityId = `act-${Date.now()}`;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      recordings: jyhhPrev.recordings.map((jyhhR) =>
        jyhhR.id === jyhhId ? { ...jyhhR, status: 'Enviada al docente' } : jyhhR
      ),
    }));
    jyhhPushActivity(`Grabación enviada al docente`, jyhhTarget.title, 'mic', jyhhActivityId);
    jyhhSendCommand(
      { type: 'recordings.send', payload: { id: jyhhId, activityId: jyhhActivityId } },
      [
        ['recordings', jyhhId],
        ['activities', jyhhActivityId],
      ],
      `"${jyhhTarget.title}" enviada para revisión docente.`
    );
  };

  const jyhhUpdateExerciseStatus = (jyhhId: string, jyhhStatus: JyhhExerciseItem['status']) => {
    if (!jyhhAllowedAction('exercises.setStatus')) return;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      exercises: jyhhPrev.exercises.map((jyhhE) => (jyhhE.id === jyhhId ? { ...jyhhE, status: jyhhStatus } : jyhhE)),
    }));
    jyhhSendCommand({ type: 'exercises.setStatus', payload: { id: jyhhId, status: jyhhStatus } }, [['exercises', jyhhId]], `Estado del ejercicio actualizado a "${jyhhStatus}".`);
  };

  const jyhhAddExercise = (jyhhEx: Omit<JyhhExerciseItem, 'id'>) => {
    if (!jyhhAllowedAction('exercises.add')) return;
    const jyhhCreated: JyhhExerciseItem = { ...jyhhEx, id: `ej-${Date.now()}` };
    const jyhhActivityId = `act-${Date.now()}`;
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, exercises: [jyhhCreated, ...jyhhPrev.exercises] }));
    jyhhPushActivity(`Ejercicio añadido: ${jyhhCreated.title}`, `${jyhhCreated.instrument} · ${jyhhCreated.level}`, 'course', jyhhActivityId);
    jyhhSendCommand(
      { type: 'exercises.add', payload: { exercise: jyhhCreated, activityId: jyhhActivityId } },
      [
        ['exercises', jyhhCreated.id],
        ['activities', jyhhActivityId],
      ],
      `Ejercicio "${jyhhCreated.title}" guardado en el banco de práctica.`
    );
  };

  const jyhhSaveCultureEntry = (jyhhEntry: Omit<JyhhCulturalEntry, 'id'> & { id?: string }) => {
    if (!jyhhAllowedAction('culture.save')) return;
    if (jyhhEntry.id) {
      const jyhhCurrent = jyhhData.culture.find((jyhhC) => jyhhC.id === jyhhEntry.id);
      jyhhSetData((jyhhPrev) => ({
        ...jyhhPrev,
        culture: jyhhPrev.culture.map((jyhhC) => (jyhhC.id === jyhhEntry.id ? { ...jyhhC, ...jyhhEntry } : jyhhC)),
      }));
      if (jyhhCurrent) {
        jyhhSendCommand(
          { type: 'culture.save', payload: { entry: { ...jyhhCurrent, ...jyhhEntry } as JyhhCulturalEntry, isNew: false, activityId: null } },
          [['culture', jyhhEntry.id]],
          `Ficha cultural "${jyhhEntry.title}" actualizada.`
        );
      } else {
        jyhhShowToast(`Ficha cultural "${jyhhEntry.title}" actualizada.`);
      }
    } else {
      const jyhhCode = jyhhEntry.code ?? `CUL-PUN-${String(jyhhData.culture.length + 1).padStart(3, '0')}`;
      const jyhhCreated: JyhhCulturalEntry = {
        ...jyhhEntry,
        id: `cul-${Date.now()}`,
        code: jyhhCode,
      };
      const jyhhActivityId = `act-${Date.now()}`;
      jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, culture: [jyhhCreated, ...jyhhPrev.culture] }));
      jyhhPushActivity(`Contenido cultural: ${jyhhCreated.title}`, `${jyhhCreated.province} · ${jyhhCreated.status ?? 'Publicado'}`, 'course', jyhhActivityId);
      jyhhSendCommand(
        { type: 'culture.save', payload: { entry: jyhhCreated, isNew: true, activityId: jyhhActivityId } },
        [
          ['culture', jyhhCreated.id],
          ['activities', jyhhActivityId],
        ],
        `Tradición "${jyhhCreated.title}" guardada (${jyhhCreated.status ?? 'Publicado'}).`
      );
    }
  };

  const jyhhAddMediaResources = (jyhhItems: Array<Omit<JyhhMediaResource, 'id'>>) => {
    if (!jyhhAllowedAction('media.addMany')) return;
    const jyhhCreated: JyhhMediaResource[] = jyhhItems.map((jyhhItem, jyhhIdx) => ({
      ...jyhhItem,
      id: `med-${Date.now()}-${jyhhIdx}`,
    }));
    const jyhhActivityId = `act-${Date.now()}`;
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, media: [...jyhhCreated, ...jyhhPrev.media] }));
    jyhhPushActivity(`Importación multimedia (${jyhhCreated.length} archivos)`, jyhhCreated[0]?.category ?? 'Biblioteca local', 'inventory', jyhhActivityId);
    jyhhSendCommand(
      { type: 'media.addMany', payload: { items: jyhhCreated, activityId: jyhhActivityId } },
      [...jyhhCreated.map((jyhhM) => ['media', jyhhM.id] as [JyhhCollectionName, string]), ['activities', jyhhActivityId]],
      `${jyhhCreated.length} archivo(s) importado(s) a la biblioteca local.`
    );
  };

  const jyhhUpdateMediaResource = (jyhhItem: JyhhMediaResource) => {
    if (!jyhhAllowedAction('media.update')) return;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      media: jyhhPrev.media.map((jyhhM) => (jyhhM.id === jyhhItem.id ? jyhhItem : jyhhM)),
    }));
    jyhhSendCommand({ type: 'media.update', payload: { item: jyhhItem } }, [['media', jyhhItem.id]], `Observaciones y metadatos de "${jyhhItem.title}" guardados.`);
  };

  const jyhhDeleteMediaResource = (jyhhId: string) => {
    if (!jyhhAllowedAction('media.delete')) return;
    const jyhhTarget = jyhhData.media.find((jyhhM) => jyhhM.id === jyhhId);
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      media: jyhhPrev.media.filter((jyhhM) => jyhhM.id !== jyhhId),
    }));
    if (jyhhTarget) {
      jyhhSendCommand({ type: 'media.delete', payload: { id: jyhhId } }, [['media', jyhhId]], `Recurso "${jyhhTarget.title}" eliminado de la lista local.`);
    }
  };

  const jyhhToggleFavoriteMedia = (jyhhId: string) => {
    if (!jyhhAllowedAction('media.setFavorite')) return;
    const jyhhTarget = jyhhData.media.find((jyhhM) => jyhhM.id === jyhhId);
    if (!jyhhTarget) return;
    const jyhhFavorite = !jyhhTarget.favorite;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      media: jyhhPrev.media.map((jyhhM) => (jyhhM.id === jyhhId ? { ...jyhhM, favorite: jyhhFavorite } : jyhhM)),
    }));
    jyhhSendCommand({ type: 'media.setFavorite', payload: { id: jyhhId, favorite: jyhhFavorite } }, [['media', jyhhId]]);
  };

  const jyhhAddCollection = (jyhhCol: Omit<JyhhMediaCollection, 'id'>) => {
    if (!jyhhAllowedAction('collections.add')) return;
    const jyhhCreated: JyhhMediaCollection = { ...jyhhCol, id: `col-${Date.now()}` };
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, collections: [jyhhCreated, ...jyhhPrev.collections] }));
    jyhhSendCommand({ type: 'collections.add', payload: { collection: jyhhCreated } }, [['collections', jyhhCreated.id]], `Colección "${jyhhCreated.title}" creada.`);
  };

  const jyhhSaveAiMaterial = (jyhhMat: Omit<JyhhAiSavedMaterial, 'id' | 'createdAt'>) => {
    if (!jyhhAllowedAction('aiMaterials.save')) return;
    const jyhhCreated: JyhhAiSavedMaterial = {
      ...jyhhMat,
      id: `aim-${Date.now()}`,
      createdAt: '24 Nov 2026',
    };
    jyhhSetData((jyhhPrev) => ({ ...jyhhPrev, aiMaterials: [jyhhCreated, ...jyhhPrev.aiMaterials] }));
    jyhhSendCommand(
      { type: 'aiMaterials.save', payload: { material: jyhhCreated } },
      [['aiMaterials', jyhhCreated.id]],
      `Borrador "${jyhhCreated.title}" guardado en el historial del Asistente IA.`
    );
  };

  const jyhhDeleteAiMaterial = (jyhhId: string) => {
    if (!jyhhAllowedAction('aiMaterials.delete')) return;
    const jyhhTarget = jyhhData.aiMaterials.find((jyhhM) => jyhhM.id === jyhhId);
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      aiMaterials: jyhhPrev.aiMaterials.filter((jyhhM) => jyhhM.id !== jyhhId),
    }));
    if (jyhhTarget) {
      jyhhSendCommand({ type: 'aiMaterials.delete', payload: { id: jyhhId } }, [['aiMaterials', jyhhId]], `Material "${jyhhTarget.title}" eliminado del historial.`);
    }
  };

  const jyhhClearOldAiMaterials = () => {
    if (!jyhhAllowedAction('aiMaterials.deleteMany')) return;
    const jyhhIds = jyhhData.aiMaterials.slice(3).map((jyhhM) => jyhhM.id);
    const jyhhDrop = new Set(jyhhIds);
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      aiMaterials: jyhhPrev.aiMaterials.filter((jyhhM) => !jyhhDrop.has(jyhhM.id)),
    }));
    const jyhhMessage = 'Se limpiaron los borradores antiguos conservando los más recientes.';
    if (jyhhIds.length) {
      jyhhSendCommand({ type: 'aiMaterials.deleteMany', payload: { ids: jyhhIds } }, jyhhIds.map((jyhhId) => ['aiMaterials', jyhhId] as [JyhhCollectionName, string]), jyhhMessage);
    } else {
      jyhhShowToast(jyhhMessage);
    }
  };

  const jyhhToggleOfflinePack = (jyhhId: string) => {
    if (!jyhhAllowedAction('offlinePacks.setDownloaded')) return;
    const jyhhTarget = jyhhData.offlinePacks.find((jyhhP) => jyhhP.id === jyhhId);
    if (!jyhhTarget) return;
    const jyhhDownloaded = !jyhhTarget.downloaded;
    const jyhhLastSynced = jyhhDownloaded ? 'Ahora mismo' : 'Sin descargar';
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      offlinePacks: jyhhPrev.offlinePacks.map((jyhhP) => (jyhhP.id === jyhhId ? { ...jyhhP, downloaded: jyhhDownloaded, lastSynced: jyhhLastSynced } : jyhhP)),
    }));
    jyhhSendCommand({ type: 'offlinePacks.setDownloaded', payload: { id: jyhhId, downloaded: jyhhDownloaded, lastSynced: jyhhLastSynced } }, [['offlinePacks', jyhhId]]);
  };

  const jyhhRestoreBackupData = (jyhhSnapshot?: Partial<JyhhPersistedData>) => {
    if (!jyhhAllowedAction('data.restore')) return;
    if (!jyhhSnapshot) {
      jyhhShowToast('Copia de seguridad verificada y restaurada localmente.');
      return;
    }
    const jyhhPersistence = jyhhGetPersistence();
    if (jyhhPersistence.mode === 'sqlite') {
      void jyhhPersistence.api.validateRestore(jyhhSnapshot).then(
        (jyhhRes) => {
          if (jyhhRes.ok) jyhhApplyRestoredSnapshot(jyhhSnapshot);
          else jyhhShowToast('El archivo de copia no tiene un formato válido; no se aplicó ningún cambio.');
        },
        () => jyhhShowToast('No se pudo validar el archivo de copia; no se aplicó ningún cambio.')
      );
      return;
    }
    jyhhApplyRestoredSnapshot(jyhhSnapshot);
  };

  const jyhhApplyRestoredSnapshot = (jyhhSnapshot: Partial<JyhhPersistedData>) => {
    const jyhhActivityId = `act-${Date.now()}`;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      courses: jyhhSnapshot.courses ?? jyhhPrev.courses,
      lessons: jyhhSnapshot.lessons ?? jyhhPrev.lessons,
      students: jyhhSnapshot.students ?? jyhhPrev.students,
      assessments: jyhhSnapshot.assessments ?? jyhhPrev.assessments,
      culture: jyhhSnapshot.culture ?? jyhhPrev.culture,
      media: jyhhSnapshot.media ?? jyhhPrev.media,
    }));
    jyhhPushActivity('Restauración de copia local', 'Base de datos verificada', 'check', jyhhActivityId);
    const jyhhRestored: JyhhRestoreSnapshot = {};
    const jyhhKeys: Array<[JyhhCollectionName, string]> = [['activities', jyhhActivityId]];
    for (const jyhhC of ['courses', 'lessons', 'students', 'assessments', 'culture', 'media'] as const) {
      const jyhhList = jyhhSnapshot[jyhhC];
      if (jyhhList) {
        (jyhhRestored as Record<string, unknown>)[jyhhC] = jyhhList;
        for (const jyhhItem of jyhhList as Array<{ id: string }>) jyhhKeys.push([jyhhC, jyhhItem.id]);
      }
    }
    jyhhSendCommand(
      { type: 'data.restore', payload: { snapshot: jyhhRestored, activityId: jyhhActivityId } },
      jyhhKeys,
      'Datos restaurados desde la copia de seguridad seleccionada.'
    );
  };

  const jyhhMarkAllNotificationsRead = () => {
    if (!jyhhAllowedAction('notifications.markAllRead')) return;
    jyhhSetData((jyhhPrev) => ({
      ...jyhhPrev,
      notifications: jyhhPrev.notifications.map((jyhhN) => ({ ...jyhhN, unread: false })),
    }));
    const jyhhIds = jyhhData.notifications.map((jyhhN) => jyhhN.id);
    if (jyhhIds.length) {
      jyhhSendCommand({ type: 'notifications.markAllRead', payload: { ids: jyhhIds } }, jyhhIds.map((jyhhId) => ['notifications', jyhhId] as [JyhhCollectionName, string]));
    }
  };

  const jyhhResetDemoData = () => {
    if (jyhhGetPersistence().mode === 'sqlite' && !jyhhSession.can('data.resetDemo')) {
      jyhhShowToast('No tienes permiso para restablecer los datos de demostración.');
      return;
    }
    const jyhhPersistence = jyhhGetPersistence();
    if (jyhhPersistence.mode === 'sqlite') {
      void jyhhPersistence.adapter.resetToDemo().then(
        (jyhhSnapshot) => {
          jyhhSetData(jyhhSnapshot);
          jyhhShowToast('Datos académicos restaurados al estado inicial.');
        },
        () => jyhhShowToast('No se pudieron restaurar los datos iniciales; no se modificó nada.')
      );
      return;
    }
    jyhhRepository.clearSnapshot();
    jyhhSetData({
      instruments: JYHH_INITIAL_INSTRUMENTS,
      courses: JYHH_INITIAL_COURSES,
      lessons: JYHH_INITIAL_LESSONS,
      students: JYHH_INITIAL_STUDENTS,
      assessments: JYHH_INITIAL_ASSESSMENTS,
      submissions: JYHH_INITIAL_SUBMISSIONS,
      recordings: JYHH_INITIAL_RECORDINGS,
      exercises: JYHH_INITIAL_EXERCISES,
      media: JYHH_INITIAL_MEDIA,
      collections: JYHH_INITIAL_COLLECTIONS,
      culture: JYHH_INITIAL_CULTURE,
      repertoire: JYHH_INITIAL_REPERTOIRE,
      aiMaterials: JYHH_INITIAL_AI_MATERIALS,
      offlinePacks: JYHH_INITIAL_OFFLINE_PACKS,
      activities: JYHH_INITIAL_ACTIVITIES,
      notifications: JYHH_INITIAL_NOTIFICATIONS,
      activeRole: 'docente',
    });
    jyhhShowToast('Datos académicos restaurados al estado inicial.');
  };

  const jyhhTestActions = {
    setActiveRole: jyhhSetActiveRole, addInstrument: jyhhAddInstrument, updateInstrument: jyhhUpdateInstrument, toggleArchiveInstrument: jyhhToggleArchiveInstrument, saveCourse: jyhhSaveCourse, saveLesson: jyhhSaveLesson, addStudent: jyhhAddStudent,
    updateStudent: jyhhUpdateStudent, addAssessment: jyhhAddAssessment, gradeSubmission: jyhhGradeSubmission, addRecording: jyhhAddRecording, sendRecordingToTeacher: jyhhSendRecordingToTeacher, updateExerciseStatus: jyhhUpdateExerciseStatus,
    addExercise: jyhhAddExercise, saveCultureEntry: jyhhSaveCultureEntry, addMediaResources: jyhhAddMediaResources, updateMediaResource: jyhhUpdateMediaResource, deleteMediaResource: jyhhDeleteMediaResource, toggleFavoriteMedia: jyhhToggleFavoriteMedia,
    addCollection: jyhhAddCollection, saveAiMaterial: jyhhSaveAiMaterial, deleteAiMaterial: jyhhDeleteAiMaterial, clearOldAiMaterials: jyhhClearOldAiMaterials, toggleOfflinePack: jyhhToggleOfflinePack, restoreBackupData: jyhhRestoreBackupData,
    markAllNotificationsRead: jyhhMarkAllNotificationsRead, resetDemoData: jyhhResetDemoData,
  };
  useEffect(() => {
    const jyhhPersistence = jyhhGetPersistence();
    const jyhhEnabled =
      (jyhhPersistence.mode === 'sqlite' && jyhhPersistence.bootstrap.testMode === true) ||
      (jyhhPersistence.mode === 'localStorage' &&
        window.location.hostname === 'localhost' &&
        new URLSearchParams(window.location.search).has('pmlTest'));
    if (!jyhhEnabled) return;
    (window as unknown as { __pmlTest?: unknown }).__pmlTest = {
      actions: jyhhTestActions,
      state: jyhhData,
      mode: jyhhPersistence.mode,
      pending: () => (jyhhPersistence.mode === 'sqlite' ? jyhhPersistence.adapter.pendingCount() : 0),
    };
  });

  return (
    <JyhhMusicLabContext.Provider
      value={{
        ...jyhhData,
        route: jyhhRoute,
        setRoute: jyhhSetRoute,
        classroomTab: jyhhClassroomTab,
        setClassroomTab: jyhhSetClassroomTab,
        assessmentTab: jyhhAssessmentTab,
        setAssessmentTab: jyhhSetAssessmentTab,
        selectedInstrumentId: jyhhSelectedInstrumentId,
        openInstrumentDetail: jyhhOpenInstrumentDetail,
        selectedCourseId: jyhhSelectedCourseId,
        openCourseDetail: jyhhOpenCourseDetail,
        openCourseEditor: jyhhOpenCourseEditor,
        selectedLessonId: jyhhSelectedLessonId,
        openLessonEditor: jyhhOpenLessonEditor,
        selectedStudentId: jyhhSelectedStudentId,
        openStudentDetail: jyhhOpenStudentDetail,
        selectedTrackId: jyhhSelectedTrackId,
        openPlayerWithTrack: jyhhOpenPlayerWithTrack,
        toastMessage: jyhhToastMessage,
        showToast: jyhhShowToast,
        setActiveRole: jyhhSetActiveRole,
        addInstrument: jyhhAddInstrument,
        updateInstrument: jyhhUpdateInstrument,
        toggleArchiveInstrument: jyhhToggleArchiveInstrument,
        saveCourse: jyhhSaveCourse,
        saveLesson: jyhhSaveLesson,
        addStudent: jyhhAddStudent,
        updateStudent: jyhhUpdateStudent,
        addAssessment: jyhhAddAssessment,
        gradeSubmission: jyhhGradeSubmission,
        addRecording: jyhhAddRecording,
        sendRecordingToTeacher: jyhhSendRecordingToTeacher,
        updateExerciseStatus: jyhhUpdateExerciseStatus,
        addExercise: jyhhAddExercise,
        saveCultureEntry: jyhhSaveCultureEntry,
        addMediaResources: jyhhAddMediaResources,
        updateMediaResource: jyhhUpdateMediaResource,
        deleteMediaResource: jyhhDeleteMediaResource,
        toggleFavoriteMedia: jyhhToggleFavoriteMedia,
        addCollection: jyhhAddCollection,
        saveAiMaterial: jyhhSaveAiMaterial,
        deleteAiMaterial: jyhhDeleteAiMaterial,
        clearOldAiMaterials: jyhhClearOldAiMaterials,
        toggleOfflinePack: jyhhToggleOfflinePack,
        restoreBackupData: jyhhRestoreBackupData,
        markAllNotificationsRead: jyhhMarkAllNotificationsRead,
        resetDemoData: jyhhResetDemoData,
      }}
    >
      {jyhhChildren}
    </JyhhMusicLabContext.Provider>
  );
};

export function jyhhUseMusicLab() {
  const jyhhCtx = useContext(JyhhMusicLabContext);
  if (!jyhhCtx) {
    throw new Error('useMusicLab must be used inside MusicLabProvider');
  }
  return jyhhCtx;
}
