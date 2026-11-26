import React, { useMemo, useState } from 'react';
import {
  Send,
  Sparkles,
  Music,
  AlertCircle,
  Loader2,
  Plus,
  BookOpen,
  ClipboardCheck,
  Globe,
  Dumbbell,
  History,
  Settings,
  Save,
  ArrowUpRight,
  MessageSquare,
  ShieldAlert,
  Pencil,
  Trash2,
  BookmarkPlus,
  ExternalLink,
  RefreshCw,
  WifiOff,
  CheckCircle2,
  FolderArchive,
  SlidersHorizontal,
} from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JyhhAiSavedMaterial, JyhhExerciseItem } from '../types/JyhhMusiclab';
import { jyhhExportViaMain } from '../core/platform/JyhhExportFile';
import { jyhhDesktopBridge } from '../core/platform/JyhhDesktopBridge';

type JyhhAiTab =
  | 'inicio'
  | 'clases'
  | 'ejercicios'
  | 'evaluaciones'
  | 'cultura'
  | 'historial'
  | 'configuracion';

interface JyhhChatMessage {
  role: 'user' | 'model';
  text: string;
}

interface JyhhConversationThread {
  id: string;
  title: string;
  instrument: string;
  updatedAt: string;
  messages: JyhhChatMessage[];
}

const JYHH_INITIAL_THREADS: JyhhConversationThread[] = [
  {
    id: 'thr-1',
    title: 'Plan de clase Sikuri 2/4',
    instrument: 'Zampoña / Siku',
    updatedAt: 'Hoy · 06:40',
    messages: [
      {
        role: 'model',
        text: 'Bienvenido al Asistente Pedagógico de Puno MusicLab. Esta conversación está enfocada en la secuencia didáctica de Sikuri en 2/4 (técnica Ira y Arca). ¿Qué ajuste de tiempo o actividad deseas trabajar?',
      },
    ],
  },
  {
    id: 'thr-2',
    title: 'Ejercicios respiración zampoña',
    instrument: 'Zampoña / Siku',
    updatedAt: 'Ayer',
    messages: [
      {
        role: 'model',
        text: 'Podemos diseñar ejercicios de apoyo diafragmático y notas largas para evitar mareos en estudiantes iniciales de zampoña a 3,827 m s. n. m.',
      },
    ],
  },
  {
    id: 'thr-3',
    title: 'Rúbrica rasgueo charango',
    instrument: 'Charango',
    updatedAt: '21 Nov',
    messages: [
      {
        role: 'model',
        text: 'Lista para ajustar criterios de evaluación vigesimal (0–20) para chasquido y cambios de acorde en huayño puneño.',
      },
    ],
  },
  {
    id: 'thr-4',
    title: 'Guía cultural Ayarachis',
    instrument: 'Zampoña / Siku',
    updatedAt: '18 Nov',
    messages: [
      {
        role: 'model',
        text: 'Disponible para redactar actividades de escucha comparativa entre sikuris de Taquile y ayarachis ceremoniales de Paratía (Lampa).',
      },
    ],
  },
];

function jyhhExtractJsonBlock(jyhhText: string): Record<string, string> | null {
  try {
    const jyhhFenced = jyhhText.match(/```json\s*([\s\S]*?)\s*```/i);
    const jyhhRaw = jyhhFenced ? jyhhFenced[1] : jyhhText;
    const jyhhStart = jyhhRaw.indexOf('{');
    const jyhhEnd = jyhhRaw.lastIndexOf('}');
    if (jyhhStart === -1 || jyhhEnd === -1 || jyhhEnd <= jyhhStart) return null;
    const jyhhParsed = JSON.parse(jyhhRaw.slice(jyhhStart, jyhhEnd + 1)) as Record<string, unknown>;
    const jyhhNormalized: Record<string, string> = {};
    for (const [jyhhK, jyhhV] of Object.entries(jyhhParsed)) {
      if (typeof jyhhV === 'string') jyhhNormalized[jyhhK] = jyhhV;
      else if (Array.isArray(jyhhV)) jyhhNormalized[jyhhK] = jyhhV.map(String).join('\n');
    }
    return jyhhNormalized;
  } catch {
    return null;
  }
}

export const JyhhAiAssistantView: React.FC = () => {
  const {
    courses: jyhhCourses,
    aiMaterials: jyhhAiMaterials,
    saveAiMaterial: jyhhSaveAiMaterial,
    deleteAiMaterial: jyhhDeleteAiMaterial,
    clearOldAiMaterials: jyhhClearOldAiMaterials,
    saveLesson: jyhhSaveLesson,
    openLessonEditor: jyhhOpenLessonEditor,
    addExercise: jyhhAddExercise,
    openCourseDetail: jyhhOpenCourseDetail,
    addAssessment: jyhhAddAssessment,
    saveCultureEntry: jyhhSaveCultureEntry,
    setRoute: jyhhSetRoute,
    setAssessmentTab: jyhhSetAssessmentTab,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();

  const [jyhhTab, jyhhSetTab] = useState<JyhhAiTab>('inicio');

  const [jyhhTone, jyhhSetTone] = useState<'Conservatorio / Técnico' | 'Didáctico escolar' | 'Práctico comunitario'>(
    'Conservatorio / Técnico'
  );
  const [jyhhGradingScale, jyhhSetGradingScale] = useState('Vigesimal 0–20 (Perú)');
  const [jyhhRegionFocus, jyhhSetRegionFocus] = useState('Puno — Altiplano');
  const [jyhhAiMode, jyhhSetAiMode] = useState<'institucional' | 'local'>('institucional');
  const [jyhhAiLanguage, jyhhSetAiLanguage] = useState('Español (Perú)');
  const [jyhhAiDetailLevel, jyhhSetAiDetailLevel] = useState('Equilibrado (Uso en aula)');
  const [jyhhRequireTeacherReview, jyhhSetRequireTeacherReview] = useState(true);
  const [jyhhShowCulturalWarning, jyhhSetShowCulturalWarning] = useState(true);
  const [jyhhAutoSaveHistory, jyhhSetAutoSaveHistory] = useState(true);
  const jyhhIaEnEscritorio = jyhhDesktopBridge.isElectronRuntime();
  const [jyhhConnectionStatus, jyhhSetConnectionStatus] = useState<'Conectado' | 'Sin conexión' | 'Verificando'>(
    jyhhIaEnEscritorio ? 'Sin conexión' : 'Conectado'
  );
  const [jyhhLatencyMs, jyhhSetLatencyMs] = useState(240);
  const [jyhhLastCheckLabel, jyhhSetLastCheckLabel] = useState('hace 2 min');

  const [jyhhLoading, jyhhSetLoading] = useState(false);
  const [jyhhErrorMsg, jyhhSetErrorMsg] = useState<string | null>(null);

  const [jyhhThreads, jyhhSetThreads] = useState<JyhhConversationThread[]>(JYHH_INITIAL_THREADS);
  const [jyhhActiveThreadId, jyhhSetActiveThreadId] = useState<string>('thr-1');
  const [jyhhChatInput, jyhhSetChatInput] = useState('');

  const jyhhActiveThread = useMemo(
    () => jyhhThreads.find((jyhhT) => jyhhT.id === jyhhActiveThreadId) ?? jyhhThreads[0],
    [jyhhThreads, jyhhActiveThreadId]
  );

  const jyhhCallAiEndpoint = async (
    jyhhMessage: string,
    jyhhHistory: JyhhChatMessage[] = []
  ): Promise<string | null> => {
    jyhhSetErrorMsg(null);
    jyhhSetLoading(true);
    try {
      const jyhhResponse = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: `Enfoque pedagógico: ${jyhhTone} · Escala: ${jyhhGradingScale} · Contexto regional: ${jyhhRegionFocus}`,
          message: jyhhMessage,
          history: jyhhHistory.map((jyhhM) => ({ role: jyhhM.role, text: jyhhM.text })),
        }),
      });
      const jyhhPayload = (await jyhhResponse.json()) as { reply?: string; error?: string };
      if (!jyhhResponse.ok || !jyhhPayload.reply) {
        throw new Error(
          jyhhPayload.error || 'No se pudo obtener respuesta del servicio de asistencia IA.'
        );
      }
      return jyhhPayload.reply;
    } catch (jyhhErr) {
      const jyhhMsg =
        jyhhErr instanceof Error
          ? jyhhErr.message
          : 'Error de conexión con el servicio de asistencia pedagógica.';
      jyhhSetErrorMsg(jyhhMsg);
      return null;
    } finally {
      jyhhSetLoading(false);
    }
  };

  const jyhhHandleSendChat = async (jyhhOverrideText?: string) => {
    const jyhhContent = (jyhhOverrideText ?? jyhhChatInput).trim();
    if (!jyhhContent || jyhhLoading) return;
    if (!jyhhOverrideText) jyhhSetChatInput('');

    const jyhhTargetId = jyhhActiveThread.id;
    const jyhhHistoryForApi = jyhhActiveThread.messages.slice(1);

    jyhhSetThreads((jyhhPrev) =>
      jyhhPrev.map((jyhhT) =>
        jyhhT.id === jyhhTargetId
          ? {
              ...jyhhT,
              updatedAt: 'Ahora',
              messages: [...jyhhT.messages, { role: 'user', text: jyhhContent }],
            }
          : jyhhT
      )
    );

    const jyhhReply = await jyhhCallAiEndpoint(
      `[Instrumento principal: ${jyhhActiveThread.instrument}]\n${jyhhContent}`,
      jyhhHistoryForApi
    );
    if (jyhhReply) {
      jyhhSetThreads((jyhhPrev) =>
        jyhhPrev.map((jyhhT) =>
          jyhhT.id === jyhhTargetId
            ? {
                ...jyhhT,
                updatedAt: 'Ahora',
                messages: [...jyhhT.messages, { role: 'model', text: jyhhReply }],
              }
            : jyhhT
        )
      );
    }
  };

  const jyhhHandleNewThread = () => {
    const jyhhCreated: JyhhConversationThread = {
      id: `thr-${Date.now()}`,
      title: `Nueva consulta ${jyhhThreads.length + 1}`,
      instrument: 'Zampoña / Siku',
      updatedAt: 'Ahora',
      messages: [
        {
          role: 'model',
          text: 'Nueva sesión lista. Indica el instrumento, nivel y objetivo pedagógico para comenzar.',
        },
      ],
    };
    jyhhSetThreads((jyhhPrev) => [jyhhCreated, ...jyhhPrev]);
    jyhhSetActiveThreadId(jyhhCreated.id);
    jyhhSetErrorMsg(null);
  };

  const [jyhhClassCourseId, jyhhSetClassCourseId] = useState(jyhhCourses[0]?.id ?? 'cur-1');
  const [jyhhClassCourseName, jyhhSetClassCourseName] = useState('Zampoña básica');
  const [jyhhClassInstrument, jyhhSetClassInstrument] = useState('Zampoña / Siku');
  const [jyhhClassLevel, jyhhSetClassLevel] = useState('Básico');
  const [jyhhClassDuration, jyhhSetClassDuration] = useState('45 minutos');
  const [jyhhClassTopic, jyhhSetClassTopic] = useState('Técnica de trenzado Ira y Arca en 2/4');
  const [jyhhClassObjectives, jyhhSetClassObjectives] = useState(
    'Alternar frases de cuatro compases manteniendo el pulso constante a 72 BPM.'
  );
  const [jyhhClassMaterialsInput, jyhhSetClassMaterialsInput] = useState(
    'Sikus Malta afinados en Mi menor, bombo andino, metrónomo del Aula y pizarra.'
  );
  const [jyhhClassActivityType, jyhhSetClassActivityType] = useState('Práctica guiada en parejas');

  const [jyhhClassProposalTitle, jyhhSetClassProposalTitle] = useState(
    'Sesión: Diálogo rítmico Ira y Arca en Sikuri (45 min)'
  );
  const [jyhhClassSecTitulo, jyhhSetClassSecTitulo] = useState(
    'Objetivo general: Que el estudiante distinga y ejecute las entradas alternadas de Ira (tiempos fuertes) y Arca (contratiempos) en compás de 2/4.'
  );
  const [jyhhClassSecIntro, jyhhSetClassSecIntro] = useState(
    '10 min · Calentamiento respiratorio con apoyo diafragmático, postura erguida y audición breve de Sikuri de Taquile señalando la pregunta (Ira) y respuesta (Arca).'
  );
  const [jyhhClassSecActividades, jyhhSetClassSecActividades] = useState(
    '25 min · 1) Lectura palmeada a 60 BPM. 2) Trenzado de 3 notas (Mi-Sol-La) en parejas rotativas a 72 BPM. 3) Ensamble grupal completo con base de bombo andino.'
  );
  const [jyhhClassSecMateriales, jyhhSetClassSecMateriales] = useState(
    'Sikus Malta Ira/Arca, pista guía 72 BPM de la Biblioteca, partitura gráfica y lista de cotejo vigesimal (afinación, pulso, alternancia y postura).'
  );
  const [jyhhClassSecRecomendaciones, jyhhSetClassSecRecomendaciones] = useState(
    'Rotar los roles Ira y Arca cada 8 minutos para desarrollar escucha mutua. Evitar que los estudiantes soplen con fuerza excesiva para cuidar la emisión.'
  );

  const jyhhHandleGenerateClass = async () => {
    const jyhhPrompt = `Genera una planificación de clase musical para Puno MusicLab con estos parámetros:
- Curso: ${jyhhClassCourseName}
- Instrumento: ${jyhhClassInstrument}
- Nivel: ${jyhhClassLevel}
- Duración: ${jyhhClassDuration}
- Tema: ${jyhhClassTopic}
- Objetivos: ${jyhhClassObjectives}
- Materiales disponibles: ${jyhhClassMaterialsInput}
- Tipo de actividad: ${jyhhClassActivityType}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves exactas:
{"title": "...", "titulo": "...", "introduccion": "...", "actividades": "...", "materiales": "...", "recomendaciones": "..."}`;

    const jyhhReply = await jyhhCallAiEndpoint(jyhhPrompt);
    if (!jyhhReply) return;

    const jyhhJson = jyhhExtractJsonBlock(jyhhReply);
    if (jyhhJson) {
      if (jyhhJson.title) jyhhSetClassProposalTitle(jyhhJson.title);
      if (jyhhJson.titulo) jyhhSetClassSecTitulo(jyhhJson.titulo);
      if (jyhhJson.introduccion) jyhhSetClassSecIntro(jyhhJson.introduccion);
      if (jyhhJson.actividades) jyhhSetClassSecActividades(jyhhJson.actividades);
      if (jyhhJson.materiales) jyhhSetClassSecMateriales(jyhhJson.materiales);
      if (jyhhJson.recomendaciones) jyhhSetClassSecRecomendaciones(jyhhJson.recomendaciones);
    } else {
      jyhhSetClassProposalTitle(`Sesión: ${jyhhClassTopic}`);
      jyhhSetClassSecActividades(jyhhReply);
    }
    jyhhShowToast('Propuesta de clase generada. Revisa y edita antes de convertir en lección.');
  };

  const jyhhHandleSaveClassDraft = () => {
    jyhhSaveAiMaterial({
      kind: 'Clase',
      title: jyhhClassProposalTitle,
      instrument: jyhhClassInstrument,
      level: jyhhClassLevel,
      summary: `${jyhhClassDuration} · ${jyhhClassTopic}`,
      sections: {
        titulo: jyhhClassSecTitulo,
        introduccion: jyhhClassSecIntro,
        actividades: jyhhClassSecActividades,
        materiales: jyhhClassSecMateriales,
        recomendaciones: jyhhClassSecRecomendaciones,
      },
    });
  };

  const jyhhHandleConvertToLesson = () => {
    const jyhhNewId = `lec-${Date.now()}`;
    const jyhhDurationNum = parseInt(jyhhClassDuration, 10) || 45;
    jyhhSaveLesson({
      id: jyhhNewId,
      courseId: jyhhClassCourseId || 'cur-1',
      moduleTitle: `Módulo generado · ${jyhhClassCourseName}`,
      title: jyhhClassProposalTitle,
      description: jyhhClassSecTitulo,
      educationalText: `${jyhhClassSecIntro}\n\n${jyhhClassSecActividades}\n\nRecomendaciones: ${jyhhClassSecRecomendaciones}`,
      durationMin: jyhhDurationNum,
      completed: false,
      exercises: [
        { id: `ex-${Date.now()}`, title: jyhhClassTopic, tag: jyhhClassActivityType },
      ],
      resources: [
        {
          id: `res-${Date.now()}`,
          type: 'pdf',
          label: 'Guía docente generada con Asistente IA',
          meta: jyhhClassSecMateriales.slice(0, 60),
        },
      ],
      linkedEvaluation: `Evaluación formativa · ${jyhhClassTopic} (20 pts)`,
    });
    jyhhOpenLessonEditor(jyhhNewId);
  };

  const [jyhhExInstrument, jyhhSetExInstrument] = useState<JyhhExerciseItem['instrument']>('Charango');
  const [jyhhExLevel, jyhhSetExLevel] = useState<JyhhExerciseItem['level']>('Intermedio');
  const [jyhhExDifficulty, jyhhSetExDifficulty] = useState('Progresiva (68 → 84 BPM)');
  const [jyhhExDuration, jyhhSetExDuration] = useState('20 minutos');
  const [jyhhExTechnique, jyhhSetExTechnique] = useState('Rasgueo y chasquido de huayño');
  const [jyhhExGoalInput, jyhhSetExGoalInput] = useState(
    'Estabilizar el acento del chasquido en compás de 2/4 sin perder el pulso al cambiar de Lam a Sol7.'
  );
  const [jyhhExLinkCourseId, jyhhSetExLinkCourseId] = useState(jyhhCourses[1]?.id ?? 'cur-2');

  const [jyhhExTitle, jyhhSetExTitle] = useState('Control de chasquido en La menor');
  const [jyhhExTiempo, jyhhSetExTiempo] = useState('20 min · 68–84 BPM');
  const [jyhhExObjetivo, jyhhSetExObjetivo] = useState(
    'Ejecutar ciclos continuos de rasgueo de huayño alternando Lam, Do y Sol7 con chasquido limpio y constante.'
  );
  const [jyhhExInstrucciones, jyhhSetExInstrucciones] = useState(
    '1. Practicar con cuerdas apagadas a 68 BPM durante 4 minutos marcando el chasquido en el tiempo débil.\n2. Incorporar los acordes Lam y Do a 76 BPM en ciclos de 8 compases.\n3. Completar la secuencia Lam–Do–Sol7–Lam a 84 BPM y grabar 30 segundos en el Aula.'
  );
  const [jyhhExMaterial, jyhhSetExMaterial] = useState(
    'Charango afinado (G-C-E-A-E), metrónomo del Aula de Música y diagrama de acordes.'
  );
  const [jyhhExCriterios, jyhhSetExCriterios] = useState(
    'Nitidez del chasquido, uniformidad de muñeca, precisión rítmica respecto al metrónomo y cambio limpio entre acordes.'
  );

  const jyhhHandleGenerateExercise = async () => {
    const jyhhPrompt = `Diseña un ejercicio musical práctico para Puno MusicLab:
- Instrumento: ${jyhhExInstrument}
- Nivel: ${jyhhExLevel}
- Dificultad: ${jyhhExDifficulty}
- Duración: ${jyhhExDuration}
- Técnica: ${jyhhExTechnique}
- Objetivo del docente: ${jyhhExGoalInput}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves:
{"title": "...", "tiempo": "...", "objetivo": "...", "instrucciones": "...", "material": "...", "criterios": "..."}`;

    const jyhhReply = await jyhhCallAiEndpoint(jyhhPrompt);
    if (!jyhhReply) return;

    const jyhhJson = jyhhExtractJsonBlock(jyhhReply);
    if (jyhhJson) {
      if (jyhhJson.title) jyhhSetExTitle(jyhhJson.title);
      if (jyhhJson.tiempo) jyhhSetExTiempo(jyhhJson.tiempo);
      if (jyhhJson.objetivo) jyhhSetExObjetivo(jyhhJson.objetivo);
      if (jyhhJson.instrucciones) jyhhSetExInstrucciones(jyhhJson.instrucciones);
      if (jyhhJson.material) jyhhSetExMaterial(jyhhJson.material);
      if (jyhhJson.criterios) jyhhSetExCriterios(jyhhJson.criterios);
    } else {
      jyhhSetExTitle(`Ejercicio: ${jyhhExTechnique}`);
      jyhhSetExInstrucciones(jyhhReply);
    }
    jyhhShowToast('Ejercicio generado. Puedes editar los pasos antes de guardarlo.');
  };

  const jyhhHandleSaveExercise = () => {
    jyhhAddExercise({
      instrument: jyhhExInstrument,
      level: jyhhExLevel,
      status: 'Pendiente',
      title: jyhhExTitle,
      description: `${jyhhExObjetivo} (${jyhhExTiempo})`,
      material: jyhhExMaterial,
      targetTab: 'metronomo',
    });
    jyhhSaveAiMaterial({
      kind: 'Ejercicio',
      title: jyhhExTitle,
      instrument: jyhhExInstrument,
      level: jyhhExLevel,
      summary: `${jyhhExTiempo} · ${jyhhExObjetivo}`,
      sections: {
        objetivo: jyhhExObjetivo,
        instrucciones: jyhhExInstrucciones,
        materiales: jyhhExMaterial,
        criterios: jyhhExCriterios,
      },
    });
  };

  const JYHH_EVAL_CATEGORIES = [
    'Teoría musical',
    'Sobre instrumentos',
    'Reconocimiento auditivo',
    'Cultura musical',
    'Actividades prácticas',
    'Rúbricas de evaluación',
  ] as const;

  interface JyhhEvalDraftQuestion {
    id: string;
    prompt: string;
    meta: string;
    approved: boolean;
    editing?: boolean;
  }

  const [jyhhEvalCategory, jyhhSetEvalCategory] = useState<string>('Teoría musical');
  const [jyhhEvalQuestionCount, jyhhSetEvalQuestionCount] = useState<number>(5);
  const [jyhhEvalLevel, jyhhSetEvalLevel] = useState('Básico');
  const [jyhhEvalCourse, jyhhSetEvalCourse] = useState('Zampoña básica');
  const [jyhhEvalInstrument, jyhhSetEvalInstrument] = useState('Zampoña / Siku');
  const [jyhhEvalTopic, jyhhSetEvalTopic] = useState('Compás de 2/4 y estructura Ira–Arca');
  const [jyhhEvalType, jyhhSetEvalType] = useState<'Entrega de grabaciones' | 'Prácticas instrumentales' | 'Preguntas teóricas'>(
    'Preguntas teóricas'
  );
  const [jyhhEvalTitle, jyhhSetEvalTitle] = useState('Evaluación: Compás de 2/4 y estructura Ira–Arca');
  const [jyhhEvalQuestions, jyhhSetEvalQuestions] = useState<JyhhEvalDraftQuestion[]>([
    {
      id: 'evq-1',
      prompt: '1. ¿Cuántos tiempos tiene un compás de 2/4?',
      meta: 'Opción múltiple · Respuesta: Dos tiempos de negra',
      approved: true,
    },
    {
      id: 'evq-2',
      prompt: '2. Explica la función de la hilera Ira y la hilera Arca en el siku.',
      meta: 'Pregunta abierta · Criterio de rúbrica: 4 pts',
      approved: false,
    },
    {
      id: 'evq-3',
      prompt: '3. Escucha el fragmento y marca si corresponde a tempo de marcha o huayño.',
      meta: 'Ejercicio auditivo · Audio adjunto de biblioteca local',
      approved: false,
    },
    {
      id: 'evq-4',
      prompt: '4. Identifica qué hilera del siku malta inicia tradicionalmente la frase en 2/4.',
      meta: 'Opción múltiple · Respuesta: Hilera Ira (6 tubos)',
      approved: true,
    },
    {
      id: 'evq-5',
      prompt: '5. Ejecuta 8 compases alternando notas Mi–Sol–La a 72 BPM manteniendo el pulso.',
      meta: 'Actividad práctica · Criterio de rúbrica: 6 pts',
      approved: true,
    },
  ]);

  const jyhhApprovedQuestionsCount = jyhhEvalQuestions.filter((jyhhQ) => jyhhQ.approved).length;
  const jyhhPendingQuestionsCount = jyhhEvalQuestions.length - jyhhApprovedQuestionsCount;

  const jyhhHandleGenerateEvaluation = async () => {
    if (jyhhAiMode === 'local') {
      jyhhShowToast('Modo solo historial local activo. Cambia a servicio conectado en Configuración para generar nuevas preguntas.');
      return;
    }
    const jyhhPrompt = `Elabora ${jyhhEvalQuestionCount} preguntas o actividades de evaluación musical (${jyhhEvalCategory}) en escala vigesimal (20 pts) para Puno MusicLab:
- Curso: ${jyhhEvalCourse}
- Instrumento: ${jyhhEvalInstrument}
- Nivel: ${jyhhEvalLevel}
- Tema: ${jyhhEvalTopic}
- Idioma: ${jyhhAiLanguage} · Detalle: ${jyhhAiDetailLevel}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves:
{"title": "...", "q1": "Pregunta 1 | Formato y respuesta/puntaje", "q2": "Pregunta 2 | Formato y respuesta/puntaje", "q3": "Pregunta 3 | Formato y respuesta/puntaje", "q4": "Pregunta 4 | Formato y respuesta/puntaje", "q5": "Pregunta 5 | Formato y respuesta/puntaje"}`;

    const jyhhReply = await jyhhCallAiEndpoint(jyhhPrompt);
    if (!jyhhReply) return;

    const jyhhJson = jyhhExtractJsonBlock(jyhhReply);
    if (jyhhJson) {
      if (jyhhJson.title) jyhhSetEvalTitle(jyhhJson.title);
      const jyhhParsed: JyhhEvalDraftQuestion[] = [];
      ['q1', 'q2', 'q3', 'q4', 'q5'].forEach((jyhhK, jyhhIdx) => {
        if (jyhhJson[jyhhK] && jyhhIdx < Math.max(1, jyhhEvalQuestionCount)) {
          const [jyhhQText, jyhhQMeta] = jyhhJson[jyhhK].split('|').map((jyhhS) => jyhhS.trim());
          jyhhParsed.push({
            id: `evq-${Date.now()}-${jyhhIdx}`,
            prompt: jyhhQText || `${jyhhIdx + 1}. ${jyhhJson[jyhhK]}`,
            meta: jyhhQMeta || `${jyhhEvalCategory} · Criterio vigesimal: 4 pts`,
            approved: jyhhIdx === 0,
          });
        }
      });
      if (jyhhParsed.length > 0) jyhhSetEvalQuestions(jyhhParsed);
    } else {
      jyhhSetEvalQuestions((jyhhPrev) => [
        {
          id: `evq-${Date.now()}`,
          prompt: `1. ${jyhhReply.slice(0, 180)}`,
          meta: `${jyhhEvalCategory} · Generado por IA`,
          approved: false,
        },
        ...jyhhPrev.slice(1),
      ]);
    }
    jyhhShowToast('Borrador de preguntas generado. Revisa y aprueba antes de crear la evaluación definitiva.');
  };

  const jyhhHandlePublishEvaluation = () => {
    const jyhhApprovedList = jyhhEvalQuestions.filter((jyhhQ) => jyhhQ.approved);
    const jyhhChosen = jyhhApprovedList.length > 0 ? jyhhApprovedList : jyhhEvalQuestions;
    const jyhhPtsPerQuestion = Math.max(1, Math.round(20 / Math.max(1, jyhhChosen.length)));

    jyhhAddAssessment({
      title: jyhhEvalTitle,
      course: jyhhEvalCourse,
      instrument: jyhhEvalInstrument,
      type: jyhhEvalType,
      dueDate: 'Próxima semana',
      pendingCount: 12,
      totalCount: 12,
      status: 'Pendiente',
      maxScore: 20,
      objectives: `Categoría: ${jyhhEvalCategory} · Nivel: ${jyhhEvalLevel} · Tema: ${jyhhEvalTopic}`,
      instructions: `Evaluación creada desde el Asistente IA con ${jyhhChosen.length} reactivos revisados por el docente.`,
      questions: jyhhChosen.map((jyhhQ) => ({
        id: jyhhQ.id,
        title: jyhhQ.prompt,
        detail: jyhhQ.meta,
        points: jyhhPtsPerQuestion,
      })),
    });
    if (jyhhAutoSaveHistory) {
      jyhhSaveAiMaterial({
        kind: 'Evaluación',
        title: jyhhEvalTitle,
        instrument: jyhhEvalInstrument,
        level: jyhhEvalLevel,
        summary: `${jyhhChosen.length} preguntas aprobadas · ${jyhhEvalCategory}`,
        teacherStatus: 'Convertida en evaluación',
      });
    }
    jyhhSetAssessmentTab('panel');
    jyhhSetRoute('assessments');
  };

  const [jyhhCultAxis, jyhhSetCultAxis] = useState('Comparación cultural de tradiciones');
  const [jyhhCultTradA, jyhhSetCultTradA] = useState('Sikuris de Taquile');
  const [jyhhCultTradB, jyhhSetCultTradB] = useState('Sikuris del Barrio Mañazo');
  const [jyhhCultFestival, jyhhSetCultFestival] = useState('Festividad Virgen de la Candelaria (Puno)');
  const [jyhhCultQuestion, jyhhSetCultQuestion] = useState(
    'Comparar la afinación, formación de tropas y función comunitaria entre los sikuris de Taquile y los conjuntos urbanos de Puno.'
  );
  const [jyhhCultEditing, jyhhSetCultEditing] = useState(false);

  const [jyhhCultTitle, jyhhSetCultTitle] = useState('Comparativa: Sikuris de Taquile vs. Sikuris del Barrio Mañazo');
  const [jyhhCultLocA, jyhhSetCultLocA] = useState('Isla Taquile');
  const [jyhhCultInstA, jyhhSetCultInstA] = useState(
    'Siku bipolar de caña chuki (ira y arka) acompañado de bombo taquileño de aro ancho.'
  );
  const [jyhhCultOrgA, jyhhSetCultOrgA] = useState(
    'Tropa comunitaria vinculada al ciclo agrícola y autoridades tradicionales de la isla.'
  );
  const [jyhhCultCarA, jyhhSetCultCarA] = useState(
    'Fraseo pausado, respiración colectiva y repertorio ligado a faenas y celebraciones locales.'
  );

  const [jyhhCultLocB, jyhhSetCultLocB] = useState('Ciudad de Puno');
  const [jyhhCultInstB, jyhhSetCultInstB] = useState(
    'Tropa numerosa de sikus en múltiples registros (sanka, malta, chuli) y sección rítmica de bombos y platillos.'
  );
  const [jyhhCultOrgB, jyhhSetCultOrgB] = useState(
    'Conjunto institucional fundado en 1892 con presencia central en la Festividad de la Candelaria.'
  );
  const [jyhhCultCarB, jyhhSetCultCarB] = useState(
    'Marchas procesionales, huayños vigorosos y pasacalles urbanos de gran proyección sonora.'
  );

  const [jyhhCultRowTuningA, jyhhSetCultRowTuningA] = useState('Afinación comunitaria propia de la isla');
  const [jyhhCultRowTuningB, jyhhSetCultRowTuningB] = useState('Estandarización por registros de tropa');
  const [jyhhCultRowFestA, jyhhSetCultRowFestA] = useState('Fiestas comunales y ciclo agrícola');
  const [jyhhCultRowFestB, jyhhSetCultRowFestB] = useState('Virgen de la Candelaria y pasacalles');
  const [jyhhCultRowPedA, jyhhSetCultRowPedA] = useState('Escucha comunitaria y diálogo ira-arka');
  const [jyhhCultRowPedB, jyhhSetCultRowPedB] = useState('Ensamble por registros y pulso de marcha');
  const [jyhhCultSources, jyhhSetCultSources] = useState(
    'Archivo Regional de Puno · Inventario del Patrimonio Cultural Inmaterial (Ministerio de Cultura) · Entrevista con maestro sikuri local.'
  );

  const jyhhApplyCulturalChip = (jyhhPreset: string) => {
    if (jyhhPreset === 'Diablada Puneña') {
      jyhhSetCultTradA('Diablada Puneña');
      jyhhSetCultTradB('Morenada de Puno');
      jyhhSetCultFestival('Festividad Virgen de la Candelaria (Puno)');
      jyhhSetCultQuestion('Comparar el rol de las bandas de bronce, marcha rítmica y simbolismo coreográfico en la Candelaria.');
    } else if (jyhhPreset === 'Pinkillada') {
      jyhhSetCultTradA('Pinkillada de Moho');
      jyhhSetCultTradB('Pinkillada de Conima');
      jyhhSetCultFestival('Carnavales del Altiplano (Chucuito / Juli)');
      jyhhSetCultQuestion('Analizar el uso ritual del pinkillo durante la época de lluvias y siembra en la ribera norte del Titicaca.');
    } else if (jyhhPreset === 'Kullawada') {
      jyhhSetCultTradA('Kullawada puneña');
      jyhhSetCultTradB('Llamerada tradicional');
      jyhhSetCultFestival('Festividad Virgen de la Candelaria (Puno)');
      jyhhSetCultQuestion('Comparar la iconografía textil del hilado y los acompañamientos de comparsa en Puno.');
    } else {
      jyhhSetCultTradA('Tarkada de Juli');
      jyhhSetCultTradB('Tarkada de Ilave');
      jyhhSetCultFestival('Carnavales del Altiplano (Chucuito / Juli)');
      jyhhSetCultQuestion('Comparar los registros de tarka (tara, malta, chuli) y su presencia en los carnavales aimaras.');
    }
  };

  const jyhhHandleGenerateCulture = async () => {
    if (jyhhAiMode === 'local') {
      jyhhShowToast('Modo solo historial local activo. Activa el servicio conectado en Configuración para nuevas consultas culturales.');
      return;
    }
    const jyhhPrompt = `Elabora una ficha cultural comparativa educativa sobre música y danzas de Puno:
- Eje: ${jyhhCultAxis}
- Tradición A: ${jyhhCultTradA}
- Tradición B: ${jyhhCultTradB}
- Contexto festivo: ${jyhhCultFestival}
- Pregunta: ${jyhhCultQuestion}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves:
{"title": "...", "locA": "...", "instA": "...", "orgA": "...", "carA": "...", "locB": "...", "instB": "...", "orgB": "...", "carB": "...", "tuningA": "...", "tuningB": "...", "festA": "...", "festB": "...", "pedA": "...", "pedB": "...", "sources": "..."}`;

    const jyhhReply = await jyhhCallAiEndpoint(jyhhPrompt);
    if (!jyhhReply) return;

    const jyhhJson = jyhhExtractJsonBlock(jyhhReply);
    if (jyhhJson) {
      if (jyhhJson.title) jyhhSetCultTitle(jyhhJson.title);
      if (jyhhJson.locA) jyhhSetCultLocA(jyhhJson.locA);
      if (jyhhJson.instA) jyhhSetCultInstA(jyhhJson.instA);
      if (jyhhJson.orgA) jyhhSetCultOrgA(jyhhJson.orgA);
      if (jyhhJson.carA) jyhhSetCultCarA(jyhhJson.carA);
      if (jyhhJson.locB) jyhhSetCultLocB(jyhhJson.locB);
      if (jyhhJson.instB) jyhhSetCultInstB(jyhhJson.instB);
      if (jyhhJson.orgB) jyhhSetCultOrgB(jyhhJson.orgB);
      if (jyhhJson.carB) jyhhSetCultCarB(jyhhJson.carB);
      if (jyhhJson.tuningA) jyhhSetCultRowTuningA(jyhhJson.tuningA);
      if (jyhhJson.tuningB) jyhhSetCultRowTuningB(jyhhJson.tuningB);
      if (jyhhJson.festA) jyhhSetCultRowFestA(jyhhJson.festA);
      if (jyhhJson.festB) jyhhSetCultRowFestB(jyhhJson.festB);
      if (jyhhJson.pedA) jyhhSetCultRowPedA(jyhhJson.pedA);
      if (jyhhJson.pedB) jyhhSetCultRowPedB(jyhhJson.pedB);
      if (jyhhJson.sources) jyhhSetCultSources(jyhhJson.sources);
    } else {
      jyhhSetCultTitle(`Análisis cultural: ${jyhhCultTradA} vs. ${jyhhCultTradB}`);
      jyhhSetCultCarA(jyhhReply.slice(0, 220));
    }
    jyhhShowToast('Síntesis cultural generada. Verifica la información con cultores locales antes de publicar.');
  };

  const jyhhHandlePublishCulture = () => {
    jyhhSaveCultureEntry({
      title: jyhhCultTitle,
      region: 'Puno',
      province: jyhhCultLocA || 'Puno',
      district: jyhhCultLocB || 'Puno',
      category: 'Danza y Música',
      level: 'Intermedio',
      status: 'Publicado',
      summary: `${jyhhCultAxis} · ${jyhhCultFestival}`,
      details: `${jyhhCultTradA}: ${jyhhCultInstA} ${jyhhCultOrgA}\n\n${jyhhCultTradB}: ${jyhhCultInstB} ${jyhhCultOrgB}`,
      musicalTraits: `${jyhhCultTradA} (${jyhhCultRowTuningA}) vs. ${jyhhCultTradB} (${jyhhCultRowTuningB})`,
      sources: jyhhCultSources,
      instrumentsUsed: ['Zampoña / Siku', 'Bombo andino'],
      timbre: 'zampona',
    });
    if (jyhhAutoSaveHistory) {
      jyhhSaveAiMaterial({
        kind: 'Cultura',
        title: jyhhCultTitle,
        instrument: 'Cultura Musical · Puno',
        level: 'Intermedio',
        summary: `${jyhhCultTradA} vs. ${jyhhCultTradB} (${jyhhCultFestival})`,
        teacherStatus: 'Validado y guardado',
      });
    }
    jyhhSetRoute('culture');
  };

  const [jyhhHistorySearch, jyhhSetHistorySearch] = useState('');
  const [jyhhHistoryFilter, jyhhSetHistoryFilter] = useState<'Todos' | JyhhAiSavedMaterial['kind']>('Todos');
  const [jyhhHistoryPeriod, jyhhSetHistoryPeriod] = useState('Últimos 30 días');

  const jyhhHistoryCounts = useMemo(() => {
    const jyhhClases = jyhhAiMaterials.filter((jyhhM) => jyhhM.kind === 'Clase').length;
    const jyhhEjercicios = jyhhAiMaterials.filter((jyhhM) => jyhhM.kind === 'Ejercicio').length;
    const jyhhEvaluaciones = jyhhAiMaterials.filter((jyhhM) => jyhhM.kind === 'Evaluación').length;
    const jyhhCulturaChats =
      jyhhAiMaterials.filter((jyhhM) => jyhhM.kind === 'Cultura' || jyhhM.kind === 'Conversación').length +
      jyhhThreads.length;
    return {
      total: jyhhAiMaterials.length + jyhhThreads.length,
      clases: jyhhClases,
      ejercicios: jyhhEjercicios,
      evaluaciones: jyhhEvaluaciones,
      culturaChats: jyhhCulturaChats,
    };
  }, [jyhhAiMaterials, jyhhThreads.length]);

  const jyhhFilteredMaterials = useMemo(() => {
    const jyhhQ = jyhhHistorySearch.trim().toLowerCase();
    return jyhhAiMaterials.filter((jyhhItem) => {
      const jyhhMatchKind = jyhhHistoryFilter === 'Todos' || jyhhItem.kind === jyhhHistoryFilter;
      const jyhhMatchSearch =
        !jyhhQ ||
        jyhhItem.title.toLowerCase().includes(jyhhQ) ||
        jyhhItem.instrument.toLowerCase().includes(jyhhQ) ||
        jyhhItem.summary.toLowerCase().includes(jyhhQ);
      return jyhhMatchKind && jyhhMatchSearch;
    });
  }, [jyhhAiMaterials, jyhhHistoryFilter, jyhhHistorySearch]);

  const jyhhOpenMaterialInGenerator = (jyhhMat: JyhhAiSavedMaterial) => {
    if (jyhhMat.kind === 'Clase') {
      jyhhSetClassProposalTitle(jyhhMat.title);
      jyhhSetClassInstrument(jyhhMat.instrument);
      jyhhSetClassLevel(jyhhMat.level);
      if (jyhhMat.sections?.titulo) jyhhSetClassSecTitulo(jyhhMat.sections.titulo);
      if (jyhhMat.sections?.introduccion) jyhhSetClassSecIntro(jyhhMat.sections.introduccion);
      if (jyhhMat.sections?.actividades) jyhhSetClassSecActividades(jyhhMat.sections.actividades);
      if (jyhhMat.sections?.materiales) jyhhSetClassSecMateriales(jyhhMat.sections.materiales);
      if (jyhhMat.sections?.recomendaciones) jyhhSetClassSecRecomendaciones(jyhhMat.sections.recomendaciones);
      jyhhSetTab('clases');
      return;
    }
    if (jyhhMat.kind === 'Ejercicio') {
      jyhhSetExTitle(jyhhMat.title);
      if (jyhhMat.sections?.objetivo) jyhhSetExObjetivo(jyhhMat.sections.objetivo);
      if (jyhhMat.sections?.instrucciones) jyhhSetExInstrucciones(jyhhMat.sections.instrucciones);
      if (jyhhMat.sections?.materiales) jyhhSetExMaterial(jyhhMat.sections.materiales);
      if (jyhhMat.sections?.criterios) jyhhSetExCriterios(jyhhMat.sections.criterios);
      jyhhSetTab('ejercicios');
      return;
    }
    if (jyhhMat.kind === 'Evaluación') {
      jyhhSetEvalTitle(jyhhMat.title);
      jyhhSetEvalTopic(jyhhMat.summary);
      jyhhSetTab('evaluaciones');
      return;
    }
    if (jyhhMat.kind === 'Conversación') {
      jyhhSetTab('inicio');
      return;
    }
    jyhhSetCultTitle(jyhhMat.title);
    jyhhSetTab('cultura');
  };

  const jyhhHandleTestConnection = async () => {
    if (jyhhAiMode === 'local') {
      jyhhSetConnectionStatus('Sin conexión');
      jyhhSetLastCheckLabel('Modo local activo');
      jyhhShowToast('Modo solo historial local activo. No se realizan consultas externas.');
      return;
    }
    jyhhSetConnectionStatus('Verificando');
    const jyhhStarted = performance.now();
    const jyhhReply = await jyhhCallAiEndpoint(
      'Responde únicamente con "OK" para comprobar disponibilidad del servicio pedagógico Puno MusicLab.'
    );
    const jyhhElapsed = Math.max(45, Math.round(performance.now() - jyhhStarted));
    jyhhSetLatencyMs(jyhhElapsed);
    jyhhSetLastCheckLabel('hace unos segundos');
    if (jyhhReply) {
      jyhhSetConnectionStatus('Conectado');
      jyhhShowToast(`Servicio pedagógico IA disponible (${jyhhElapsed} ms).`);
    } else {
      jyhhSetConnectionStatus('Sin conexión');
    }
  };

  const jyhhHandleExportAiHistory = () => {
    void jyhhExportViaMain('aiHistory').then((jyhhR) => {
      if (!jyhhR.handled) jyhhExportAiHistoryInBrowser();
      else if (jyhhR.saved) jyhhShowToast(`Respaldo del historial IA exportado (${jyhhR.fileName}).`);
      else jyhhShowToast(jyhhR.error ?? 'Exportación cancelada: no se guardó ningún archivo.');
    });
  };

  const jyhhExportAiHistoryInBrowser = () => {
    const jyhhPayload = {
      exportedAt: new Date().toISOString(),
      totalMaterials: jyhhAiMaterials.length,
      materials: jyhhAiMaterials,
      conversations: jyhhThreads,
    };
    const jyhhBlob = new Blob([JSON.stringify(jyhhPayload, null, 2)], { type: 'application/json' });
    const jyhhUrl = URL.createObjectURL(jyhhBlob);
    const jyhhA = document.createElement('a');
    jyhhA.href = jyhhUrl;
    jyhhA.download = 'puno-musiclab-historial-ia.json';
    jyhhA.click();
    URL.revokeObjectURL(jyhhUrl);
    jyhhShowToast('Respaldo del historial IA exportado en formato JSON.');
  };

  return (
    <div className="flex flex-col gap-5">
      
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Asistente pedagógico IA
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Apoyo inteligente para planificación de sesiones, ejercicios instrumentales, rúbricas y contexto cultural puneño.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-surface-panel border border-outline">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              jyhhConnectionStatus === 'Conectado' ? 'bg-success' : jyhhConnectionStatus === 'Verificando' ? 'bg-primary' : 'bg-warning'
            }`}
          />
          <span className="font-label text-[12px] font-semibold text-on-surface">
            {jyhhConnectionStatus === 'Conectado'
              ? 'Servicio IA: Conectado (Apoyo docente)'
              : jyhhConnectionStatus === 'Verificando'
              ? 'Servicio IA: Verificando…'
              : jyhhIaEnEscritorio
              ? 'Servicio IA: No disponible en la versión de escritorio'
              : 'Servicio IA: Sin conexión'}
          </span>
        </div>
      </section>

      
      <nav className="flex flex-wrap items-center gap-2 border-b border-outline pb-3">
        {(
          [
            { id: 'inicio', label: 'Inicio', icon: Sparkles },
            { id: 'clases', label: 'Clases', icon: BookOpen },
            { id: 'ejercicios', label: 'Ejercicios', icon: Dumbbell },
            { id: 'evaluaciones', label: 'Evaluaciones', icon: ClipboardCheck },
            { id: 'cultura', label: 'Cultura', icon: Globe },
            { id: 'historial', label: 'Historial', icon: History },
            { id: 'configuracion', label: 'Configuración', icon: Settings },
          ] as const
        ).map((jyhhItem) => {
          const JyhhIcon = jyhhItem.icon;
          return (
            <button
              key={jyhhItem.id}
              type="button"
              onClick={() => {
                jyhhSetErrorMsg(null);
                jyhhSetTab(jyhhItem.id);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors ${
                jyhhTab === jyhhItem.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <JyhhIcon className="w-3.5 h-3.5" />
              <span>{jyhhItem.label}</span>
            </button>
          );
        })}
      </nav>

      
      {jyhhErrorMsg && (
        <div className="p-4 rounded-lg bg-error/15 border border-error/40 flex items-start gap-3 text-[13px] text-error">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">No se pudo completar la consulta con el servicio IA</p>
            <p className="text-[12px] mt-0.5">{jyhhErrorMsg}</p>
          </div>
        </div>
      )}

      
      {jyhhTab === 'inicio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          
          <aside className="lg:col-span-4 bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[14px] font-bold text-on-surface">
                Conversaciones
              </h3>
              <button
                type="button"
                onClick={jyhhHandleNewThread}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-primary text-on-primary font-label text-[11px] font-bold hover:bg-primary-hover"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva conversación</span>
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {jyhhThreads.map((jyhhThr) => (
                <button
                  key={jyhhThr.id}
                  type="button"
                  onClick={() => {
                    jyhhSetActiveThreadId(jyhhThr.id);
                    jyhhSetErrorMsg(null);
                  }}
                  className={`p-3 rounded border text-left transition-colors ${
                    jyhhThr.id === jyhhActiveThread.id
                      ? 'bg-surface-elevated border-primary'
                      : 'bg-surface border-outline-subtle hover:border-outline'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-body text-[13px] font-semibold text-on-surface truncate">
                      {jyhhThr.title}
                    </span>
                    <span className="font-mono text-[10px] text-on-surface-muted shrink-0">
                      {jyhhThr.updatedAt}
                    </span>
                  </div>
                  <p className="font-label text-[11px] text-primary mt-1">{jyhhThr.instrument}</p>
                </button>
              ))}
            </div>
          </aside>

          
          <section className="lg:col-span-8 flex flex-col gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline text-[16px] font-bold text-on-surface">
                    Asistente Pedagógico Puno MusicLab
                  </h3>
                  <p className="font-body text-[12px] text-on-surface-muted">
                    Las propuestas generadas requieren revisión y criterio del docente antes de aplicarse en aula.
                  </p>
                </div>
                <select
                  value={jyhhActiveThread.instrument}
                  onChange={(jyhhE) => {
                    const jyhhVal = jyhhE.target.value;
                    jyhhSetThreads((jyhhPrev) =>
                      jyhhPrev.map((jyhhT) => (jyhhT.id === jyhhActiveThread.id ? { ...jyhhT, instrument: jyhhVal } : jyhhT))
                    );
                  }}
                  aria-label="Instrumento de la conversación"
                  className="px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
                >
                  <option value="Zampoña / Siku">Zampoña / Siku</option>
                  <option value="Charango">Charango</option>
                  <option value="Bombo andino">Bombo andino</option>
                  <option value="Quena / Tarka">Quena / Tarka</option>
                  <option value="Saxofón">Saxofón</option>
                </select>
              </div>

              
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      title: 'Crear una clase',
                      desc: 'Secuencia por tiempos y objetivos',
                      onClick: () => jyhhSetTab('clases'),
                    },
                    {
                      title: 'Diseñar ejercicios musicales',
                      desc: 'Rutinas progresivas con BPM',
                      onClick: () => jyhhSetTab('ejercicios'),
                    },
                    {
                      title: 'Preparar evaluaciones',
                      desc: 'Rúbricas en escala 0–20',
                      onClick: () => jyhhSetTab('evaluaciones'),
                    },
                    {
                      title: 'Explicar instrumentos',
                      desc: 'Organología del catálogo',
                      onClick: () => jyhhSetRoute('instruments'),
                    },
                    {
                      title: 'Crear planes de aprendizaje',
                      desc: 'Módulos semanales por nivel',
                      onClick: () => jyhhSetTab('clases'),
                    },
                    {
                      title: 'Generar actividades culturales',
                      desc: 'Tradiciones y repertorio de Puno',
                      onClick: () => jyhhSetTab('cultura'),
                    },
                  ] as const
                ).map((jyhhCard) => (
                  <button
                    key={jyhhCard.title}
                    type="button"
                    onClick={jyhhCard.onClick}
                    className="p-3 rounded bg-surface border border-outline-subtle hover:border-primary text-left transition-colors flex flex-col gap-0.5"
                  >
                    <span className="font-label text-[12px] font-bold text-primary flex items-center justify-between">
                      <span>{jyhhCard.title}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-body text-[11px] text-on-surface-muted">{jyhhCard.desc}</span>
                  </button>
                ))}
              </div>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg flex flex-col h-[420px] overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3">
                {jyhhActiveThread.messages.map((jyhhM, jyhhI) => (
                  <div
                    key={jyhhI}
                    className={`flex ${jyhhM.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-lg px-4 py-3 text-[13px] leading-relaxed whitespace-pre-line ${
                        jyhhM.role === 'user'
                          ? 'bg-primary text-on-primary font-medium'
                          : 'bg-surface border border-outline-subtle text-on-surface'
                      }`}
                    >
                      {jyhhM.text}
                    </div>
                  </div>
                ))}

                {jyhhLoading && (
                  <div className="flex justify-start">
                    <div className="px-4 py-3 rounded-lg bg-surface border border-outline-subtle inline-flex items-center gap-2 text-[13px] text-primary">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Elaborando propuesta pedagógica...</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="px-4 py-2 bg-surface-elevated border-t border-outline-subtle flex flex-wrap gap-1.5">
                {[
                  'Propón calentamiento respiratorio para sikuris',
                  'Sugiere retroalimentación para tiempo irregular',
                  'Diferencia entre tarka y pinkillo',
                ].map((jyhhQ) => (
                  <button
                    key={jyhhQ}
                    type="button"
                    disabled={jyhhLoading}
                    onClick={() => void jyhhHandleSendChat(jyhhQ)}
                    className="px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label text-on-surface-muted hover:text-primary hover:border-primary inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>{jyhhQ}</span>
                  </button>
                ))}
              </div>

              <form
                onSubmit={(jyhhE) => {
                  jyhhE.preventDefault();
                  void jyhhHandleSendChat();
                }}
                className="p-3.5 bg-surface border-t border-outline flex items-center gap-2"
              >
                <input
                  type="text"
                  value={jyhhChatInput}
                  onChange={(jyhhE) => jyhhSetChatInput(jyhhE.target.value)}
                  placeholder="Escribe una consulta sobre técnica, ejercicios o evaluación musical..."
                  className="flex-1 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={jyhhLoading || !jyhhChatInput.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>Enviar</span>
                </button>
              </form>
            </article>
          </section>
        </div>
      )}

      
      {jyhhTab === 'clases' && (
        <div className="flex flex-col gap-4">
          <div className="bg-surface-panel border border-outline rounded-lg px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Generador de planes de clase
              </h3>
              <p className="font-body text-[12px] text-on-surface-muted">
                Configura parámetros y convierte la propuesta editada directamente en una lección de curso.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={jyhhHandleSaveClassDraft}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar borrador</span>
              </button>
              <button
                type="button"
                onClick={jyhhHandleConvertToLesson}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Convertir en lección</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            
            <aside className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <h4 className="font-headline text-[15px] font-bold text-on-surface border-b border-outline-subtle pb-2">
                Solicitar planificación
              </h4>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Curso destino
                </label>
                <select
                  value={jyhhClassCourseId}
                  onChange={(jyhhE) => {
                    const jyhhFound = jyhhCourses.find((jyhhC) => jyhhC.id === jyhhE.target.value);
                    jyhhSetClassCourseId(jyhhE.target.value);
                    if (jyhhFound) {
                      jyhhSetClassCourseName(jyhhFound.title);
                      jyhhSetClassInstrument(jyhhFound.instrument);
                      jyhhSetClassLevel(jyhhFound.level);
                    }
                  }}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  {jyhhCourses.map((jyhhC) => (
                    <option key={jyhhC.id} value={jyhhC.id}>
                      {jyhhC.title} ({jyhhC.level})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Instrumento
                  </label>
                  <input
                    type="text"
                    value={jyhhClassInstrument}
                    onChange={(jyhhE) => jyhhSetClassInstrument(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Nivel / Duración
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={jyhhClassLevel}
                      onChange={(jyhhE) => jyhhSetClassLevel(jyhhE.target.value)}
                      className="px-2 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                    >
                      <option value="Básico">Básico</option>
                      <option value="Intermedio">Intermedio</option>
                      <option value="Avanzado">Avanzado</option>
                    </select>
                    <input
                      type="text"
                      value={jyhhClassDuration}
                      onChange={(jyhhE) => jyhhSetClassDuration(jyhhE.target.value)}
                      className="px-2 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Tema de la clase
                </label>
                <input
                  type="text"
                  value={jyhhClassTopic}
                  onChange={(jyhhE) => jyhhSetClassTopic(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Objetivos de aprendizaje
                </label>
                <textarea
                  rows={2}
                  value={jyhhClassObjectives}
                  onChange={(jyhhE) => jyhhSetClassObjectives(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Materiales disponibles
                </label>
                <input
                  type="text"
                  value={jyhhClassMaterialsInput}
                  onChange={(jyhhE) => jyhhSetClassMaterialsInput(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Tipo de actividad
                </label>
                <input
                  type="text"
                  value={jyhhClassActivityType}
                  onChange={(jyhhE) => jyhhSetClassActivityType(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <button
                type="button"
                disabled={jyhhLoading}
                onClick={() => void jyhhHandleGenerateClass()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {jyhhLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Generar propuesta de clase</span>
              </button>
            </aside>

            
            <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
                <h4 className="font-headline text-[15px] font-bold text-on-surface">
                  Propuesta editable para el docente
                </h4>
                <span className="px-2.5 py-1 rounded bg-warning/15 text-warning font-label text-[11px] font-semibold">
                  Pendiente de revisión docente
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-primary">
                  Título de la sesión
                </label>
                <input
                  type="text"
                  value={jyhhClassProposalTitle}
                  onChange={(jyhhE) => jyhhSetClassProposalTitle(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-headline text-[14px] font-bold"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  1. Título y objetivos
                </label>
                <textarea
                  rows={2}
                  value={jyhhClassSecTitulo}
                  onChange={(jyhhE) => jyhhSetClassSecTitulo(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  2. Introducción
                </label>
                <textarea
                  rows={2}
                  value={jyhhClassSecIntro}
                  onChange={(jyhhE) => jyhhSetClassSecIntro(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  3. Actividades paso a paso
                </label>
                <textarea
                  rows={3}
                  value={jyhhClassSecActividades}
                  onChange={(jyhhE) => jyhhSetClassSecActividades(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    4. Materiales y evaluación
                  </label>
                  <textarea
                    rows={3}
                    value={jyhhClassSecMateriales}
                    onChange={(jyhhE) => jyhhSetClassSecMateriales(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    5. Recomendaciones docentes
                  </label>
                  <textarea
                    rows={3}
                    value={jyhhClassSecRecomendaciones}
                    onChange={(jyhhE) => jyhhSetClassSecRecomendaciones(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      
      {jyhhTab === 'ejercicios' && (
        <div className="flex flex-col gap-4">
          <div className="bg-surface-panel border border-outline rounded-lg px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Generador de ejercicios musicales
              </h3>
              <p className="font-body text-[12px] text-on-surface-muted">
                Crea rutinas de técnica instrumental y guárdalas en el banco de práctica del Aula.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={jyhhExLinkCourseId}
                onChange={(jyhhE) => jyhhSetExLinkCourseId(jyhhE.target.value)}
                aria-label="Curso a vincular"
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
              >
                {jyhhCourses.map((jyhhC) => (
                  <option key={jyhhC.id} value={jyhhC.id}>
                    Curso: {jyhhC.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => jyhhOpenCourseDetail(jyhhExLinkCourseId)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
              >
                Vincular a un curso
              </button>
              <button
                type="button"
                onClick={jyhhHandleSaveExercise}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar ejercicio</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <aside className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <h4 className="font-headline text-[15px] font-bold text-on-surface border-b border-outline-subtle pb-2">
                Parámetros del ejercicio
              </h4>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Instrumento
                  </label>
                  <select
                    value={jyhhExInstrument}
                    onChange={(jyhhE) => jyhhSetExInstrument(jyhhE.target.value as JyhhExerciseItem['instrument'])}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                  >
                    <option value="Zampoña">Zampoña</option>
                    <option value="Charango">Charango</option>
                    <option value="Bombo">Bombo</option>
                    <option value="Saxofón">Saxofón</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Nivel musical
                  </label>
                  <select
                    value={jyhhExLevel}
                    onChange={(jyhhE) => jyhhSetExLevel(jyhhE.target.value as JyhhExerciseItem['level'])}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                  >
                    <option value="Básico">Básico</option>
                    <option value="Intermedio">Intermedio</option>
                    <option value="Avanzado">Avanzado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Dificultad / Tempo
                  </label>
                  <input
                    type="text"
                    value={jyhhExDifficulty}
                    onChange={(jyhhE) => jyhhSetExDifficulty(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Duración
                  </label>
                  <input
                    type="text"
                    value={jyhhExDuration}
                    onChange={(jyhhE) => jyhhSetExDuration(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Técnica principal
                </label>
                <input
                  type="text"
                  value={jyhhExTechnique}
                  onChange={(jyhhE) => jyhhSetExTechnique(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Objetivo de aprendizaje
                </label>
                <textarea
                  rows={3}
                  value={jyhhExGoalInput}
                  onChange={(jyhhE) => jyhhSetExGoalInput(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <button
                type="button"
                disabled={jyhhLoading}
                onClick={() => void jyhhHandleGenerateExercise()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {jyhhLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
                <span>Generar ejercicio</span>
              </button>
            </aside>

            <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-primary">
                    Título del ejercicio
                  </label>
                  <input
                    type="text"
                    value={jyhhExTitle}
                    onChange={(jyhhE) => jyhhSetExTitle(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-headline text-[14px] font-bold"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Tiempo y BPM
                  </label>
                  <input
                    type="text"
                    value={jyhhExTiempo}
                    onChange={(jyhhE) => jyhhSetExTiempo(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Objetivo
                </label>
                <textarea
                  rows={2}
                  value={jyhhExObjetivo}
                  onChange={(jyhhE) => jyhhSetExObjetivo(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Instrucciones paso a paso
                </label>
                <textarea
                  rows={4}
                  value={jyhhExInstrucciones}
                  onChange={(jyhhE) => jyhhSetExInstrucciones(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Material necesario
                  </label>
                  <textarea
                    rows={3}
                    value={jyhhExMaterial}
                    onChange={(jyhhE) => jyhhSetExMaterial(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Criterios de evaluación
                  </label>
                  <textarea
                    rows={3}
                    value={jyhhExCriterios}
                    onChange={(jyhhE) => jyhhSetExCriterios(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      
      {jyhhTab === 'evaluaciones' && (
        <div className="flex flex-col gap-4">
          <div className="bg-surface-panel border border-outline rounded-lg px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Generador de evaluaciones y rúbricas
              </h3>
              <p className="font-body text-[12px] text-on-surface-muted">
                Selecciona una categoría, genera reactivos con IA y aprueba cada pregunta antes de publicar.
              </p>
            </div>
            <button
              type="button"
              onClick={jyhhHandlePublishEvaluation}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Crear evaluación definitiva</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            
            <aside className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <h4 className="font-headline text-[15px] font-bold text-on-surface border-b border-outline-subtle pb-2">
                Configurar propuesta
              </h4>

              <div className="grid grid-cols-2 gap-2">
                {JYHH_EVAL_CATEGORIES.map((jyhhCat) => (
                  <button
                    key={jyhhCat}
                    type="button"
                    onClick={() => jyhhSetEvalCategory(jyhhCat)}
                    className={`p-2.5 rounded border font-label text-[12px] text-left transition-colors ${
                      jyhhEvalCategory === jyhhCat
                        ? 'bg-primary-muted border-primary text-primary font-semibold'
                        : 'bg-surface-subtle border-outline text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {jyhhCat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Preguntas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={jyhhEvalQuestionCount}
                    onChange={(jyhhE) => jyhhSetEvalQuestionCount(Math.max(1, Math.min(10, Number(jyhhE.target.value) || 5)))}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline font-mono text-[13px] text-on-surface tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Nivel
                  </label>
                  <select
                    value={jyhhEvalLevel}
                    onChange={(jyhhE) => jyhhSetEvalLevel(jyhhE.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-[12px] text-on-surface"
                  >
                    <option value="Básico">Básico</option>
                    <option value="Intermedio">Intermedio</option>
                    <option value="Avanzado">Avanzado</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Instrumento
                  </label>
                  <select
                    value={jyhhEvalInstrument}
                    onChange={(jyhhE) => jyhhSetEvalInstrument(jyhhE.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-[12px] text-on-surface"
                  >
                    <option value="Zampoña / Siku">Zampoña / Siku</option>
                    <option value="Charango">Charango</option>
                    <option value="Quena">Quena</option>
                    <option value="Bombo andino">Bombo andino</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Curso destino
                  </label>
                  <select
                    value={jyhhEvalCourse}
                    onChange={(jyhhE) => jyhhSetEvalCourse(jyhhE.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-[12px] text-on-surface"
                  >
                    {jyhhCourses.map((jyhhC) => (
                      <option key={jyhhC.id} value={jyhhC.title}>
                        {jyhhC.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Modalidad
                  </label>
                  <select
                    value={jyhhEvalType}
                    onChange={(jyhhE) =>
                      jyhhSetEvalType(
                        jyhhE.target.value as
                          | 'Entrega de grabaciones'
                          | 'Prácticas instrumentales'
                          | 'Preguntas teóricas'
                      )
                    }
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-[12px] text-on-surface"
                  >
                    <option value="Preguntas teóricas">Preguntas teóricas</option>
                    <option value="Entrega de grabaciones">Entrega de grabaciones</option>
                    <option value="Prácticas instrumentales">Prácticas instrumentales</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Tema
                </label>
                <input
                  type="text"
                  value={jyhhEvalTopic}
                  onChange={(jyhhE) => jyhhSetEvalTopic(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <button
                type="button"
                disabled={jyhhLoading}
                onClick={() => void jyhhHandleGenerateEvaluation()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {jyhhLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Generar borrador de preguntas</span>
              </button>
            </aside>

            
            <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
                <h4 className="font-headline text-[16px] font-bold text-on-surface">
                  Revisar, modificar y aprobar
                </h4>
                <span className="font-mono text-[12px] text-primary tabular-nums">
                  {jyhhApprovedQuestionsCount} aprobadas · {jyhhPendingQuestionsCount} por revisar
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Título de la evaluación
                </label>
                <input
                  type="text"
                  value={jyhhEvalTitle}
                  onChange={(jyhhE) => jyhhSetEvalTitle(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-headline text-[14px] font-bold"
                />
              </div>

              <div className="flex flex-col gap-2.5">
                {jyhhEvalQuestions.map((jyhhQ) => (
                  <div
                    key={jyhhQ.id}
                    className="p-3.5 rounded bg-surface-subtle border border-outline flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        {jyhhQ.editing ? (
                          <div className="flex flex-col gap-1.5">
                            <input
                              type="text"
                              value={jyhhQ.prompt}
                              onChange={(jyhhE) =>
                                jyhhSetEvalQuestions((jyhhPrev) =>
                                  jyhhPrev.map((jyhhItem) =>
                                    jyhhItem.id === jyhhQ.id ? { ...jyhhItem, prompt: jyhhE.target.value } : jyhhItem
                                  )
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-surface border border-primary text-on-surface text-[13px]"
                            />
                            <input
                              type="text"
                              value={jyhhQ.meta}
                              onChange={(jyhhE) =>
                                jyhhSetEvalQuestions((jyhhPrev) =>
                                  jyhhPrev.map((jyhhItem) =>
                                    jyhhItem.id === jyhhQ.id ? { ...jyhhItem, meta: jyhhE.target.value } : jyhhItem
                                  )
                                )
                              }
                              className="w-full px-2.5 py-1 rounded bg-surface border border-outline text-on-surface-muted text-[12px]"
                            />
                          </div>
                        ) : (
                          <>
                            <p className="font-label text-[13px] font-semibold text-on-surface">
                              {jyhhQ.prompt}
                            </p>
                            <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                              {jyhhQ.meta}
                            </p>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            jyhhSetEvalQuestions((jyhhPrev) =>
                              jyhhPrev.map((jyhhItem) =>
                                jyhhItem.id === jyhhQ.id ? { ...jyhhItem, editing: !jyhhItem.editing } : jyhhItem
                              )
                            )
                          }
                          className="px-2.5 py-1 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface font-label text-[11px] font-semibold"
                        >
                          {jyhhQ.editing ? 'Listo' : 'Editar'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            jyhhSetEvalQuestions((jyhhPrev) =>
                              jyhhPrev.map((jyhhItem) =>
                                jyhhItem.id === jyhhQ.id ? { ...jyhhItem, approved: !jyhhItem.approved } : jyhhItem
                              )
                            )
                          }
                          className={`px-2.5 py-1 rounded font-label text-[11px] font-bold transition-colors ${
                            jyhhQ.approved
                              ? 'bg-success text-on-success'
                              : 'bg-primary text-on-primary hover:bg-primary-hover'
                          }`}
                        >
                          {jyhhQ.approved ? 'Aprobada' : 'Aprobar'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      
      {jyhhTab === 'cultura' && (
        <div className="flex flex-col gap-4">
          {jyhhShowCulturalWarning && (
            <div className="bg-warning/10 border border-warning/40 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <ShieldAlert className="w-5 h-5 text-warning shrink-0" />
                <p className="font-body text-[13px] text-on-surface">
                  <strong className="font-label text-warning">Validación cultural obligatoria:</strong>{' '}
                  La información sobre danzas, festividades y tradiciones generada por la IA es un borrador de apoyo y debe ser verificada por docentes locales, cultores o fuentes comunitarias antes de usarse en clase.
                </p>
              </div>
              <span className="font-label text-[11px] font-semibold text-warning px-2.5 py-1 rounded bg-surface-panel border border-warning/30 shrink-0">
                Revisar con cultores
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            
            <aside className="lg:col-span-4 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between border-b border-outline-subtle pb-2.5">
                <h3 className="font-headline text-[15px] font-bold text-on-surface flex items-center gap-2">
                  <Globe className="w-4 h-4 text-primary" />
                  <span>Consulta cultural</span>
                </h3>
                <span className="font-label text-[11px] font-semibold text-primary bg-primary-muted px-2 py-0.5 rounded-sm">
                  Patrimonio Puno
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Eje de investigación
                </label>
                <select
                  value={jyhhCultAxis}
                  onChange={(jyhhE) => jyhhSetCultAxis(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  <option value="Comparación cultural de tradiciones">Comparación cultural de tradiciones</option>
                  <option value="Danzas tradicionales de Puno">Danzas tradicionales de Puno</option>
                  <option value="Instrumentos y organología andina">Instrumentos y organología andina</option>
                  <option value="Festividades y calendario ritual">Festividades y calendario ritual</option>
                  <option value="Pregunta de investigación histórica">Pregunta de investigación histórica</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Tradición / Danza A
                  </label>
                  <input
                    type="text"
                    value={jyhhCultTradA}
                    onChange={(jyhhE) => jyhhSetCultTradA(jyhhE.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Tradición / Danza B
                  </label>
                  <input
                    type="text"
                    value={jyhhCultTradB}
                    onChange={(jyhhE) => jyhhSetCultTradB(jyhhE.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Contexto festivo o región
                </label>
                <select
                  value={jyhhCultFestival}
                  onChange={(jyhhE) => jyhhSetCultFestival(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  <option value="Festividad Virgen de la Candelaria (Puno)">Festividad Virgen de la Candelaria (Puno)</option>
                  <option value="Carnavales del Altiplano (Chucuito / Juli)">Carnavales del Altiplano (Chucuito / Juli)</option>
                  <option value="Fiesta de la Cruz (Lampa / Azángaro)">Fiesta de la Cruz (Lampa / Azángaro)</option>
                  <option value="Celebraciones de la Isla Taquile">Celebraciones de la Isla Taquile</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Pregunta de investigación
                </label>
                <textarea
                  rows={3}
                  value={jyhhCultQuestion}
                  onChange={(jyhhE) => jyhhSetCultQuestion(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Consultas frecuentes sobre Puno
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {['Diablada Puneña', 'Pinkillada', 'Kullawada', 'Tarkada de Juli'].map((jyhhChip) => (
                    <button
                      key={jyhhChip}
                      type="button"
                      onClick={() => jyhhApplyCulturalChip(jyhhChip)}
                      className="px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label text-on-surface-muted hover:border-primary hover:text-on-surface"
                    >
                      {jyhhChip}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={jyhhLoading}
                onClick={() => void jyhhHandleGenerateCulture()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {jyhhLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Consultar y comparar</span>
              </button>
            </aside>

            
            <section className="lg:col-span-8 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-subtle pb-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-label text-[11px] font-semibold px-2 py-0.5 rounded bg-warning/15 text-warning border border-warning/30">
                      Pendiente de validación local
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted">
                      Referencia: Puno / Altiplano
                    </span>
                  </div>
                  {jyhhCultEditing ? (
                    <input
                      type="text"
                      value={jyhhCultTitle}
                      onChange={(jyhhE) => jyhhSetCultTitle(jyhhE.target.value)}
                      className="px-2.5 py-1 rounded bg-surface border border-primary text-on-surface font-headline text-[15px] font-bold w-full"
                    />
                  ) : (
                    <h3 className="font-headline text-[16px] font-bold text-on-surface">{jyhhCultTitle}</h3>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => jyhhSetCultEditing((jyhhV) => !jyhhV)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{jyhhCultEditing ? 'Terminar edición' : 'Editar ficha'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={jyhhHandlePublishCulture}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Guardar en Cultura Musical</span>
                  </button>
                </div>
              </div>

              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-surface border border-outline rounded-lg p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-label text-[14px] font-bold text-primary">{jyhhCultTradA}</h4>
                    <span className="font-mono text-[11px] text-on-surface-muted">{jyhhCultLocA}</span>
                  </div>
                  {jyhhCultEditing ? (
                    <div className="flex flex-col gap-2 text-[12px]">
                      <textarea
                        rows={2}
                        value={jyhhCultInstA}
                        onChange={(jyhhE) => jyhhSetCultInstA(jyhhE.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={jyhhCultOrgA}
                        onChange={(jyhhE) => jyhhSetCultOrgA(jyhhE.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={jyhhCultCarA}
                        onChange={(jyhhE) => jyhhSetCultCarA(jyhhE.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-1.5 text-[12px] text-on-surface-muted leading-relaxed">
                      <li>
                        <strong className="text-on-surface">Instrumentación:</strong> {jyhhCultInstA}
                      </li>
                      <li>
                        <strong className="text-on-surface">Organización:</strong> {jyhhCultOrgA}
                      </li>
                      <li>
                        <strong className="text-on-surface">Carácter musical:</strong> {jyhhCultCarA}
                      </li>
                    </ul>
                  )}
                </div>

                <div className="bg-surface border border-outline rounded-lg p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-label text-[14px] font-bold text-primary">{jyhhCultTradB}</h4>
                    <span className="font-mono text-[11px] text-on-surface-muted">{jyhhCultLocB}</span>
                  </div>
                  {jyhhCultEditing ? (
                    <div className="flex flex-col gap-2 text-[12px]">
                      <textarea
                        rows={2}
                        value={jyhhCultInstB}
                        onChange={(jyhhE) => jyhhSetCultInstB(jyhhE.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={jyhhCultOrgB}
                        onChange={(jyhhE) => jyhhSetCultOrgB(jyhhE.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={jyhhCultCarB}
                        onChange={(jyhhE) => jyhhSetCultCarB(jyhhE.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-1.5 text-[12px] text-on-surface-muted leading-relaxed">
                      <li>
                        <strong className="text-on-surface">Instrumentación:</strong> {jyhhCultInstB}
                      </li>
                      <li>
                        <strong className="text-on-surface">Organización:</strong> {jyhhCultOrgB}
                      </li>
                      <li>
                        <strong className="text-on-surface">Carácter musical:</strong> {jyhhCultCarB}
                      </li>
                    </ul>
                  )}
                </div>
              </div>

              
              <div className="bg-surface border border-outline rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-outline bg-surface-subtle">
                      <th className="py-2 px-3 font-label text-[11px] font-semibold text-on-surface-muted">
                        Criterio de análisis
                      </th>
                      <th className="py-2 px-3 font-label text-[11px] font-semibold text-on-surface-muted">
                        {jyhhCultTradA}
                      </th>
                      <th className="py-2 px-3 font-label text-[11px] font-semibold text-on-surface-muted">
                        {jyhhCultTradB}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline text-[12px]">
                    <tr>
                      <td className="py-2 px-3 font-label text-on-surface font-semibold">
                        Afinación predominante
                      </td>
                      <td className="py-2 px-3 text-on-surface-muted">{jyhhCultRowTuningA}</td>
                      <td className="py-2 px-3 text-on-surface-muted">{jyhhCultRowTuningB}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-label text-on-surface font-semibold">
                        Contexto festivo
                      </td>
                      <td className="py-2 px-3 text-on-surface-muted">{jyhhCultRowFestA}</td>
                      <td className="py-2 px-3 text-on-surface-muted">{jyhhCultRowFestB}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-label text-on-surface font-semibold">
                        Uso pedagógico sugerido
                      </td>
                      <td className="py-2 px-3 text-on-surface-muted">{jyhhCultRowPedA}</td>
                      <td className="py-2 px-3 text-on-surface-muted">{jyhhCultRowPedB}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="bg-surface border border-outline rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <span className="font-label text-[11px] font-semibold text-on-surface">
                    Fuentes de referencia sugeridas para verificación docente
                  </span>
                  <p className="font-body text-[12px] text-on-surface-muted">{jyhhCultSources}</p>
                </div>
                <button
                  type="button"
                  onClick={() => jyhhSetRoute('culture')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-elevated border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Ir a Cultura Musical</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      
      {jyhhTab === 'historial' && (
        <div className="flex flex-col gap-4">
          
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <article className="bg-surface-panel border border-outline rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted block">
                  Total guardados
                </span>
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums">
                  {jyhhHistoryCounts.total}
                </span>
              </div>
              <FolderArchive className="w-6 h-6 text-primary" />
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted block">
                  Clases
                </span>
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums">
                  {jyhhHistoryCounts.clases}
                </span>
              </div>
              <BookOpen className="w-6 h-6 text-on-surface-muted" />
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted block">
                  Ejercicios
                </span>
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums">
                  {jyhhHistoryCounts.ejercicios}
                </span>
              </div>
              <Music className="w-6 h-6 text-on-surface-muted" />
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted block">
                  Evaluaciones
                </span>
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums">
                  {jyhhHistoryCounts.evaluaciones}
                </span>
              </div>
              <ClipboardCheck className="w-6 h-6 text-on-surface-muted" />
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted block">
                  Cultura y Chats
                </span>
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums">
                  {jyhhHistoryCounts.culturaChats}
                </span>
              </div>
              <MessageSquare className="w-6 h-6 text-on-surface-muted" />
            </article>
          </section>

          
          <section className="bg-surface-panel border border-outline rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <input
                type="search"
                value={jyhhHistorySearch}
                onChange={(jyhhE) => jyhhSetHistorySearch(jyhhE.target.value)}
                placeholder="Buscar por título, instrumento o tema..."
                aria-label="Buscar en historial IA"
                className="w-64 xl:w-80 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px] focus:outline-none focus:border-primary"
              />
              <select
                value={jyhhHistoryFilter}
                onChange={(jyhhE) => jyhhSetHistoryFilter(jyhhE.target.value as 'Todos' | JyhhAiSavedMaterial['kind'])}
                aria-label="Filtrar por categoría"
                className="px-3 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px]"
              >
                <option value="Todos">Todas las categorías</option>
                <option value="Clase">Clases generadas</option>
                <option value="Ejercicio">Ejercicios musicales</option>
                <option value="Evaluación">Evaluaciones propuestas</option>
                <option value="Cultura">Materiales culturales</option>
                <option value="Conversación">Conversaciones</option>
              </select>
              <select
                value={jyhhHistoryPeriod}
                onChange={(jyhhE) => jyhhSetHistoryPeriod(jyhhE.target.value)}
                aria-label="Filtrar por fecha"
                className="px-3 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px]"
              >
                <option value="Últimos 30 días">Últimos 30 días</option>
                <option value="Esta semana">Esta semana</option>
                <option value="Últimos 3 meses">Últimos 3 meses</option>
                <option value="Todo el historial">Todo el historial</option>
              </select>
            </div>
            <span className="font-body text-[12px] text-on-surface-muted tabular-nums">
              Mostrando {jyhhFilteredMaterials.length} de {jyhhAiMaterials.length} materiales
            </span>
          </section>

          
          <section className="bg-surface-panel border border-outline rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline bg-surface-subtle">
                  <th className="py-3 px-4 font-label text-[11px] font-semibold text-on-surface-muted">
                    Material o conversación
                  </th>
                  <th className="py-3 px-4 font-label text-[11px] font-semibold text-on-surface-muted">
                    Categoría
                  </th>
                  <th className="py-3 px-4 font-label text-[11px] font-semibold text-on-surface-muted">
                    Instrumento / Curso
                  </th>
                  <th className="py-3 px-4 font-label text-[11px] font-semibold text-on-surface-muted">
                    Fecha
                  </th>
                  <th className="py-3 px-4 font-label text-[11px] font-semibold text-on-surface-muted">
                    Estado docente
                  </th>
                  <th className="py-3 px-4 font-label text-[11px] font-semibold text-on-surface-muted text-right">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline text-[13px]">
                {jyhhFilteredMaterials.map((jyhhMat) => (
                  <tr key={jyhhMat.id} className="hover:bg-surface-elevated/40">
                    <td className="py-3 px-4">
                      <div className="font-label font-semibold text-on-surface">{jyhhMat.title}</div>
                      <div className="font-body text-[12px] text-on-surface-muted">{jyhhMat.summary}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-label text-[11px] font-semibold px-2 py-0.5 rounded ${
                          jyhhMat.kind === 'Clase'
                            ? 'bg-primary-muted text-primary'
                            : 'bg-surface text-on-surface border border-outline'
                        }`}
                      >
                        {jyhhMat.kind}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-on-surface-muted">
                      {jyhhMat.instrument} · {jyhhMat.level}
                    </td>
                    <td className="py-3 px-4 font-mono text-[12px] text-on-surface-muted tabular-nums">
                      {jyhhMat.createdAt}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-label text-[11px] font-semibold px-2 py-0.5 rounded bg-success/15 text-success">
                        {jyhhMat.teacherStatus ?? 'Guardado en curso'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Abrir en generador"
                          aria-label="Abrir material"
                          onClick={() => jyhhOpenMaterialInGenerator(jyhhMat)}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-on-surface"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Editar"
                          aria-label="Editar material"
                          onClick={() => jyhhOpenMaterialInGenerator(jyhhMat)}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-primary"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Guardar en curso"
                          aria-label="Guardar en curso"
                          onClick={() => {
                            jyhhOpenCourseDetail(jyhhCourses[0]?.id ?? 'cur-1');
                            jyhhShowToast(`Material "${jyhhMat.title}" vinculado al curso seleccionado.`);
                          }}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-primary"
                        >
                          <BookmarkPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Eliminar"
                          aria-label="Eliminar material"
                          onClick={() => jyhhDeleteAiMaterial(jyhhMat.id)}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-error"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {jyhhFilteredMaterials.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-on-surface-muted">
                      No hay materiales que coincidan con los filtros actuales.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      
      {jyhhTab === 'configuracion' && (
        <div className="flex flex-col gap-4">
          
          <section className="bg-surface-panel border border-primary/40 rounded-lg px-5 py-3.5 flex items-start gap-3">
            <WifiOff className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div>
              <h3 className="font-label text-[13px] font-bold text-on-surface">
                Funcionamiento sin conexión (Offline) y servicio externo de IA
              </h3>
              <p className="font-body text-[12px] text-on-surface-muted mt-0.5 leading-relaxed">
                La generación con IA requiere conexión para consultar el servicio pedagógico. Si trabajas sin conexión, todos los módulos principales de Puno MusicLab (Cursos, Aula de Música, Biblioteca Multimedia, Estudiantes y Evaluaciones) y tu historial guardado siguen funcionando localmente con normalidad.
              </p>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            
            <section className="lg:col-span-6 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-outline-subtle pb-3">
                <h3 className="font-headline text-[15px] font-bold text-on-surface flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-primary" />
                  <span>Estado y conexión del servicio IA</span>
                </h3>
                <span
                  className={`font-label text-[11px] font-semibold px-2.5 py-0.5 rounded ${
                    jyhhConnectionStatus === 'Conectado'
                      ? 'bg-success/15 text-success'
                      : jyhhConnectionStatus === 'Verificando'
                      ? 'bg-primary-muted text-primary'
                      : 'bg-warning/15 text-warning'
                  }`}
                >
                  {jyhhConnectionStatus}
                </span>
              </div>

              <div className="bg-surface border border-outline rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-[13px] font-semibold text-on-surface">
                    Servicio pedagógico conectado
                  </span>
                  <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                    Latencia: {jyhhLatencyMs} ms · Última verificación: {jyhhLastCheckLabel}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={jyhhLoading}
                  onClick={() => void jyhhHandleTestConnection()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-elevated border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${jyhhLoading ? 'animate-spin' : ''}`} />
                  <span>Probar conexión</span>
                </button>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface-muted">
                  Modo de conexión
                </label>
                <select
                  value={jyhhAiMode}
                  onChange={(jyhhE) => {
                    const jyhhNext = jyhhE.target.value as 'institucional' | 'local';
                    jyhhSetAiMode(jyhhNext);
                    jyhhSetConnectionStatus(jyhhNext === 'institucional' && !jyhhIaEnEscritorio ? 'Conectado' : 'Sin conexión');
                  }}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                >
                  <option value="institucional">
                    Servicio institucional Puno MusicLab (Recomendado)
                  </option>
                  <option value="local">Solo consulta de historial local (Sin conexión)</option>
                </select>
              </div>

              <div className="pt-3 border-t border-outline-subtle flex flex-col gap-2.5">
                <h4 className="font-label text-[13px] font-bold text-on-surface">
                  Gestión del historial local
                </h4>
                <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-outline rounded-lg p-3">
                  <div>
                    <span className="font-label text-[12px] font-semibold text-on-surface block">
                      Almacenamiento en equipo
                    </span>
                    <span className="font-body text-[12px] text-on-surface-muted tabular-nums">
                      {jyhhAiMaterials.length} materiales y {jyhhThreads.length} hilos locales
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={jyhhHandleExportAiHistory}
                      className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
                    >
                      Exportar respaldo
                    </button>
                    <button
                      type="button"
                      onClick={jyhhClearOldAiMaterials}
                      className="px-3 py-1.5 rounded bg-surface border border-error/50 text-[12px] font-label font-semibold text-error hover:bg-error/15"
                    >
                      Limpiar antiguos
                    </button>
                  </div>
                </div>
              </div>
            </section>

            
            <section className="lg:col-span-6 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-outline-subtle pb-3">
                <h3 className="font-headline text-[15px] font-bold text-on-surface flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-primary" />
                  <span>Preferencias de generación docente</span>
                </h3>
                <span className="font-label text-[11px] text-on-surface-muted">Solo apoyo pedagógico</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Idioma principal
                  </label>
                  <select
                    value={jyhhAiLanguage}
                    onChange={(jyhhE) => jyhhSetAiLanguage(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="Español (Perú)">Español (Perú)</option>
                    <option value="Español con glosario Quechua / Aimara">
                      Español con glosario Quechua / Aimara
                    </option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Nivel de detalle
                  </label>
                  <select
                    value={jyhhAiDetailLevel}
                    onChange={(jyhhE) => jyhhSetAiDetailLevel(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="Resumido (Esquema rápido)">Resumido (Esquema rápido)</option>
                    <option value="Equilibrado (Uso en aula)">Equilibrado (Uso en aula)</option>
                    <option value="Extenso (Guía detallada paso a paso)">
                      Extenso (Guía detallada paso a paso)
                    </option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Tono pedagógico
                  </label>
                  <select
                    value={jyhhTone}
                    onChange={(jyhhE) =>
                      jyhhSetTone(
                        jyhhE.target.value as
                          | 'Conservatorio / Técnico'
                          | 'Didáctico escolar'
                          | 'Práctico comunitario'
                      )
                    }
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="Conservatorio / Técnico">Conservatorio / Técnico</option>
                    <option value="Didáctico escolar">Didáctico escolar</option>
                    <option value="Práctico comunitario">Práctico comunitario</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Escala de calificación
                  </label>
                  <select
                    value={jyhhGradingScale}
                    onChange={(jyhhE) => jyhhSetGradingScale(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="Vigesimal 0–20 (Perú)">Vigesimal 0–20 (Perú)</option>
                    <option value="Literal AD / A / B / C (MINEDU)">
                      Literal AD / A / B / C (MINEDU)
                    </option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Enfoque regional y repertorio
                </label>
                <input
                  type="text"
                  value={jyhhRegionFocus}
                  onChange={(jyhhE) => jyhhSetRegionFocus(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-2.5 bg-surface border border-outline rounded-lg p-3.5">
                <span className="font-label text-[12px] font-semibold text-on-surface">
                  Controles de revisión docente
                </span>
                <label className="flex items-center justify-between gap-2 cursor-pointer text-[12px] text-on-surface-muted">
                  <span>Exigir revisión previa antes de guardar en Cursos o Evaluaciones</span>
                  <input
                    type="checkbox"
                    checked={jyhhRequireTeacherReview}
                    onChange={(jyhhE) => jyhhSetRequireTeacherReview(jyhhE.target.checked)}
                    className="rounded border-outline bg-surface-panel text-primary"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer text-[12px] text-on-surface-muted">
                  <span>Mostrar aviso de validación cultural en consultas regionales de Puno</span>
                  <input
                    type="checkbox"
                    checked={jyhhShowCulturalWarning}
                    onChange={(jyhhE) => jyhhSetShowCulturalWarning(jyhhE.target.checked)}
                    className="rounded border-outline bg-surface-panel text-primary"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer text-[12px] text-on-surface-muted">
                  <span>Guardar automáticamente borradores en el historial local</span>
                  <input
                    type="checkbox"
                    checked={jyhhAutoSaveHistory}
                    onChange={(jyhhE) => jyhhSetAutoSaveHistory(jyhhE.target.checked)}
                    className="rounded border-outline bg-surface-panel text-primary"
                  />
                </label>
              </div>

              <div className="pt-2 border-t border-outline-subtle flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    jyhhSetTone('Conservatorio / Técnico');
                    jyhhSetGradingScale('Vigesimal 0–20 (Perú)');
                    jyhhSetRegionFocus('Puno — Altiplano');
                    jyhhSetAiLanguage('Español (Perú)');
                    jyhhSetAiDetailLevel('Equilibrado (Uso en aula)');
                    jyhhSetRequireTeacherReview(true);
                    jyhhSetShowCulturalWarning(true);
                    jyhhSetAutoSaveHistory(true);
                    jyhhShowToast('Valores predeterminados del Asistente IA restablecidos.');
                  }}
                  className="px-4 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary"
                >
                  Restablecer valores
                </button>
                <button
                  type="button"
                  onClick={() => jyhhShowToast('Preferencias del Asistente IA guardadas.')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Guardar configuración</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
