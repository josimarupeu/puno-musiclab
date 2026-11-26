// Puno MusicLab · Autor: JYHH · 2026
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
import { useMusicLab } from '../store/useMusicLabStore';
import { AiSavedMaterial, ExerciseItem } from '../types/musiclab';
import { exportViaMain } from '../core/platform/exportFile';

type AiTab =
  | 'inicio'
  | 'clases'
  | 'ejercicios'
  | 'evaluaciones'
  | 'cultura'
  | 'historial'
  | 'configuracion';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

interface ConversationThread {
  id: string;
  title: string;
  instrument: string;
  updatedAt: string;
  messages: ChatMessage[];
}

const INITIAL_THREADS: ConversationThread[] = [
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

function extractJsonBlock(text: string): Record<string, string> | null {
  try {
    const fenced = text.match(/```json\s*([\s\S]*?)\s*```/i);
    const raw = fenced ? fenced[1] : text;
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') normalized[k] = v;
      else if (Array.isArray(v)) normalized[k] = v.map(String).join('\n');
    }
    return normalized;
  } catch {
    return null;
  }
}

export const AiAssistantView: React.FC = () => {
  const {
    courses,
    aiMaterials,
    saveAiMaterial,
    deleteAiMaterial,
    clearOldAiMaterials,
    saveLesson,
    openLessonEditor,
    addExercise,
    openCourseDetail,
    addAssessment,
    saveCultureEntry,
    setRoute,
    setAssessmentTab,
    showToast,
  } = useMusicLab();

  const [tab, setTab] = useState<AiTab>('inicio');

  // Global AI configuration
  const [tone, setTone] = useState<'Conservatorio / Técnico' | 'Didáctico escolar' | 'Práctico comunitario'>(
    'Conservatorio / Técnico'
  );
  const [gradingScale, setGradingScale] = useState('Vigesimal 0–20 (Perú)');
  const [regionFocus, setRegionFocus] = useState('Puno — Altiplano');
  const [aiMode, setAiMode] = useState<'institucional' | 'local'>('institucional');
  const [aiLanguage, setAiLanguage] = useState('Español (Perú)');
  const [aiDetailLevel, setAiDetailLevel] = useState('Equilibrado (Uso en aula)');
  const [requireTeacherReview, setRequireTeacherReview] = useState(true);
  const [showCulturalWarning, setShowCulturalWarning] = useState(true);
  const [autoSaveHistory, setAutoSaveHistory] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState<'Conectado' | 'Sin conexión' | 'Verificando'>('Conectado');
  const [latencyMs, setLatencyMs] = useState(240);
  const [lastCheckLabel, setLastCheckLabel] = useState('hace 2 min');

  // Shared API error / loading state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ==================== TAB 1: INICIO (CHAT) ====================
  const [threads, setThreads] = useState<ConversationThread[]>(INITIAL_THREADS);
  const [activeThreadId, setActiveThreadId] = useState<string>('thr-1');
  const [chatInput, setChatInput] = useState('');

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId]
  );

  const callAiEndpoint = async (
    message: string,
    history: ChatMessage[] = []
  ): Promise<string | null> => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: `Enfoque pedagógico: ${tone} · Escala: ${gradingScale} · Contexto regional: ${regionFocus}`,
          message,
          history: history.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const payload = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok || !payload.reply) {
        throw new Error(
          payload.error || 'No se pudo obtener respuesta del servicio de asistencia IA.'
        );
      }
      return payload.reply;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error de conexión con el servicio de asistencia pedagógica.';
      setErrorMsg(msg);
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleSendChat = async (overrideText?: string) => {
    const content = (overrideText ?? chatInput).trim();
    if (!content || loading) return;
    if (!overrideText) setChatInput('');

    const targetId = activeThread.id;
    const historyForApi = activeThread.messages.slice(1);

    setThreads((prev) =>
      prev.map((t) =>
        t.id === targetId
          ? {
              ...t,
              updatedAt: 'Ahora',
              messages: [...t.messages, { role: 'user', text: content }],
            }
          : t
      )
    );

    const reply = await callAiEndpoint(
      `[Instrumento principal: ${activeThread.instrument}]\n${content}`,
      historyForApi
    );
    if (reply) {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetId
            ? {
                ...t,
                updatedAt: 'Ahora',
                messages: [...t.messages, { role: 'model', text: reply }],
              }
            : t
        )
      );
    }
  };

  const handleNewThread = () => {
    const created: ConversationThread = {
      id: `thr-${Date.now()}`,
      title: `Nueva consulta ${threads.length + 1}`,
      instrument: 'Zampoña / Siku',
      updatedAt: 'Ahora',
      messages: [
        {
          role: 'model',
          text: 'Nueva sesión lista. Indica el instrumento, nivel y objetivo pedagógico para comenzar.',
        },
      ],
    };
    setThreads((prev) => [created, ...prev]);
    setActiveThreadId(created.id);
    setErrorMsg(null);
  };

  // ==================== TAB 2: GENERADOR DE CLASES ====================
  const [classCourseId, setClassCourseId] = useState(courses[0]?.id ?? 'cur-1');
  const [classCourseName, setClassCourseName] = useState('Zampoña básica');
  const [classInstrument, setClassInstrument] = useState('Zampoña / Siku');
  const [classLevel, setClassLevel] = useState('Básico');
  const [classDuration, setClassDuration] = useState('45 minutos');
  const [classTopic, setClassTopic] = useState('Técnica de trenzado Ira y Arca en 2/4');
  const [classObjectives, setClassObjectives] = useState(
    'Alternar frases de cuatro compases manteniendo el pulso constante a 72 BPM.'
  );
  const [classMaterialsInput, setClassMaterialsInput] = useState(
    'Sikus Malta afinados en Mi menor, bombo andino, metrónomo del Aula y pizarra.'
  );
  const [classActivityType, setClassActivityType] = useState('Práctica guiada en parejas');

  const [classProposalTitle, setClassProposalTitle] = useState(
    'Sesión: Diálogo rítmico Ira y Arca en Sikuri (45 min)'
  );
  const [classSecTitulo, setClassSecTitulo] = useState(
    'Objetivo general: Que el estudiante distinga y ejecute las entradas alternadas de Ira (tiempos fuertes) y Arca (contratiempos) en compás de 2/4.'
  );
  const [classSecIntro, setClassSecIntro] = useState(
    '10 min · Calentamiento respiratorio con apoyo diafragmático, postura erguida y audición breve de Sikuri de Taquile señalando la pregunta (Ira) y respuesta (Arca).'
  );
  const [classSecActividades, setClassSecActividades] = useState(
    '25 min · 1) Lectura palmeada a 60 BPM. 2) Trenzado de 3 notas (Mi-Sol-La) en parejas rotativas a 72 BPM. 3) Ensamble grupal completo con base de bombo andino.'
  );
  const [classSecMateriales, setClassSecMateriales] = useState(
    'Sikus Malta Ira/Arca, pista guía 72 BPM de la Biblioteca, partitura gráfica y lista de cotejo vigesimal (afinación, pulso, alternancia y postura).'
  );
  const [classSecRecomendaciones, setClassSecRecomendaciones] = useState(
    'Rotar los roles Ira y Arca cada 8 minutos para desarrollar escucha mutua. Evitar que los estudiantes soplen con fuerza excesiva para cuidar la emisión.'
  );

  const handleGenerateClass = async () => {
    const prompt = `Genera una planificación de clase musical para Puno MusicLab con estos parámetros:
- Curso: ${classCourseName}
- Instrumento: ${classInstrument}
- Nivel: ${classLevel}
- Duración: ${classDuration}
- Tema: ${classTopic}
- Objetivos: ${classObjectives}
- Materiales disponibles: ${classMaterialsInput}
- Tipo de actividad: ${classActivityType}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves exactas:
{"title": "...", "titulo": "...", "introduccion": "...", "actividades": "...", "materiales": "...", "recomendaciones": "..."}`;

    const reply = await callAiEndpoint(prompt);
    if (!reply) return;

    const json = extractJsonBlock(reply);
    if (json) {
      if (json.title) setClassProposalTitle(json.title);
      if (json.titulo) setClassSecTitulo(json.titulo);
      if (json.introduccion) setClassSecIntro(json.introduccion);
      if (json.actividades) setClassSecActividades(json.actividades);
      if (json.materiales) setClassSecMateriales(json.materiales);
      if (json.recomendaciones) setClassSecRecomendaciones(json.recomendaciones);
    } else {
      setClassProposalTitle(`Sesión: ${classTopic}`);
      setClassSecActividades(reply);
    }
    showToast('Propuesta de clase generada. Revisa y edita antes de convertir en lección.');
  };

  const handleSaveClassDraft = () => {
    saveAiMaterial({
      kind: 'Clase',
      title: classProposalTitle,
      instrument: classInstrument,
      level: classLevel,
      summary: `${classDuration} · ${classTopic}`,
      sections: {
        titulo: classSecTitulo,
        introduccion: classSecIntro,
        actividades: classSecActividades,
        materiales: classSecMateriales,
        recomendaciones: classSecRecomendaciones,
      },
    });
  };

  const handleConvertToLesson = () => {
    const newId = `lec-${Date.now()}`;
    const durationNum = parseInt(classDuration, 10) || 45;
    saveLesson({
      id: newId,
      courseId: classCourseId || 'cur-1',
      moduleTitle: `Módulo generado · ${classCourseName}`,
      title: classProposalTitle,
      description: classSecTitulo,
      educationalText: `${classSecIntro}\n\n${classSecActividades}\n\nRecomendaciones: ${classSecRecomendaciones}`,
      durationMin: durationNum,
      completed: false,
      exercises: [
        { id: `ex-${Date.now()}`, title: classTopic, tag: classActivityType },
      ],
      resources: [
        {
          id: `res-${Date.now()}`,
          type: 'pdf',
          label: 'Guía docente generada con Asistente IA',
          meta: classSecMateriales.slice(0, 60),
        },
      ],
      linkedEvaluation: `Evaluación formativa · ${classTopic} (20 pts)`,
    });
    openLessonEditor(newId);
  };

  // ==================== TAB 3: GENERADOR DE EJERCICIOS ====================
  const [exInstrument, setExInstrument] = useState<ExerciseItem['instrument']>('Charango');
  const [exLevel, setExLevel] = useState<ExerciseItem['level']>('Intermedio');
  const [exDifficulty, setExDifficulty] = useState('Progresiva (68 → 84 BPM)');
  const [exDuration, setExDuration] = useState('20 minutos');
  const [exTechnique, setExTechnique] = useState('Rasgueo y chasquido de huayño');
  const [exGoalInput, setExGoalInput] = useState(
    'Estabilizar el acento del chasquido en compás de 2/4 sin perder el pulso al cambiar de Lam a Sol7.'
  );
  const [exLinkCourseId, setExLinkCourseId] = useState(courses[1]?.id ?? 'cur-2');

  const [exTitle, setExTitle] = useState('Control de chasquido en La menor');
  const [exTiempo, setExTiempo] = useState('20 min · 68–84 BPM');
  const [exObjetivo, setExObjetivo] = useState(
    'Ejecutar ciclos continuos de rasgueo de huayño alternando Lam, Do y Sol7 con chasquido limpio y constante.'
  );
  const [exInstrucciones, setExInstrucciones] = useState(
    '1. Practicar con cuerdas apagadas a 68 BPM durante 4 minutos marcando el chasquido en el tiempo débil.\n2. Incorporar los acordes Lam y Do a 76 BPM en ciclos de 8 compases.\n3. Completar la secuencia Lam–Do–Sol7–Lam a 84 BPM y grabar 30 segundos en el Aula.'
  );
  const [exMaterial, setExMaterial] = useState(
    'Charango afinado (G-C-E-A-E), metrónomo del Aula de Música y diagrama de acordes.'
  );
  const [exCriterios, setExCriterios] = useState(
    'Nitidez del chasquido, uniformidad de muñeca, precisión rítmica respecto al metrónomo y cambio limpio entre acordes.'
  );

  const handleGenerateExercise = async () => {
    const prompt = `Diseña un ejercicio musical práctico para Puno MusicLab:
- Instrumento: ${exInstrument}
- Nivel: ${exLevel}
- Dificultad: ${exDifficulty}
- Duración: ${exDuration}
- Técnica: ${exTechnique}
- Objetivo del docente: ${exGoalInput}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves:
{"title": "...", "tiempo": "...", "objetivo": "...", "instrucciones": "...", "material": "...", "criterios": "..."}`;

    const reply = await callAiEndpoint(prompt);
    if (!reply) return;

    const json = extractJsonBlock(reply);
    if (json) {
      if (json.title) setExTitle(json.title);
      if (json.tiempo) setExTiempo(json.tiempo);
      if (json.objetivo) setExObjetivo(json.objetivo);
      if (json.instrucciones) setExInstrucciones(json.instrucciones);
      if (json.material) setExMaterial(json.material);
      if (json.criterios) setExCriterios(json.criterios);
    } else {
      setExTitle(`Ejercicio: ${exTechnique}`);
      setExInstrucciones(reply);
    }
    showToast('Ejercicio generado. Puedes editar los pasos antes de guardarlo.');
  };

  const handleSaveExercise = () => {
    addExercise({
      instrument: exInstrument,
      level: exLevel,
      status: 'Pendiente',
      title: exTitle,
      description: `${exObjetivo} (${exTiempo})`,
      material: exMaterial,
      targetTab: 'metronomo',
    });
    saveAiMaterial({
      kind: 'Ejercicio',
      title: exTitle,
      instrument: exInstrument,
      level: exLevel,
      summary: `${exTiempo} · ${exObjetivo}`,
      sections: {
        objetivo: exObjetivo,
        instrucciones: exInstrucciones,
        materiales: exMaterial,
        criterios: exCriterios,
      },
    });
  };

  // ==================== TAB 4: EVALUACIONES ====================
  const EVAL_CATEGORIES = [
    'Teoría musical',
    'Sobre instrumentos',
    'Reconocimiento auditivo',
    'Cultura musical',
    'Actividades prácticas',
    'Rúbricas de evaluación',
  ] as const;

  interface EvalDraftQuestion {
    id: string;
    prompt: string;
    meta: string;
    approved: boolean;
    editing?: boolean;
  }

  const [evalCategory, setEvalCategory] = useState<string>('Teoría musical');
  const [evalQuestionCount, setEvalQuestionCount] = useState<number>(5);
  const [evalLevel, setEvalLevel] = useState('Básico');
  const [evalCourse, setEvalCourse] = useState('Zampoña básica');
  const [evalInstrument, setEvalInstrument] = useState('Zampoña / Siku');
  const [evalTopic, setEvalTopic] = useState('Compás de 2/4 y estructura Ira–Arca');
  const [evalType, setEvalType] = useState<'Entrega de grabaciones' | 'Prácticas instrumentales' | 'Preguntas teóricas'>(
    'Preguntas teóricas'
  );
  const [evalTitle, setEvalTitle] = useState('Evaluación: Compás de 2/4 y estructura Ira–Arca');
  const [evalQuestions, setEvalQuestions] = useState<EvalDraftQuestion[]>([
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

  const approvedQuestionsCount = evalQuestions.filter((q) => q.approved).length;
  const pendingQuestionsCount = evalQuestions.length - approvedQuestionsCount;

  const handleGenerateEvaluation = async () => {
    if (aiMode === 'local') {
      showToast('Modo solo historial local activo. Cambia a servicio conectado en Configuración para generar nuevas preguntas.');
      return;
    }
    const prompt = `Elabora ${evalQuestionCount} preguntas o actividades de evaluación musical (${evalCategory}) en escala vigesimal (20 pts) para Puno MusicLab:
- Curso: ${evalCourse}
- Instrumento: ${evalInstrument}
- Nivel: ${evalLevel}
- Tema: ${evalTopic}
- Idioma: ${aiLanguage} · Detalle: ${aiDetailLevel}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves:
{"title": "...", "q1": "Pregunta 1 | Formato y respuesta/puntaje", "q2": "Pregunta 2 | Formato y respuesta/puntaje", "q3": "Pregunta 3 | Formato y respuesta/puntaje", "q4": "Pregunta 4 | Formato y respuesta/puntaje", "q5": "Pregunta 5 | Formato y respuesta/puntaje"}`;

    const reply = await callAiEndpoint(prompt);
    if (!reply) return;

    const json = extractJsonBlock(reply);
    if (json) {
      if (json.title) setEvalTitle(json.title);
      const parsed: EvalDraftQuestion[] = [];
      ['q1', 'q2', 'q3', 'q4', 'q5'].forEach((k, idx) => {
        if (json[k] && idx < Math.max(1, evalQuestionCount)) {
          const [qText, qMeta] = json[k].split('|').map((s) => s.trim());
          parsed.push({
            id: `evq-${Date.now()}-${idx}`,
            prompt: qText || `${idx + 1}. ${json[k]}`,
            meta: qMeta || `${evalCategory} · Criterio vigesimal: 4 pts`,
            approved: idx === 0,
          });
        }
      });
      if (parsed.length > 0) setEvalQuestions(parsed);
    } else {
      setEvalQuestions((prev) => [
        {
          id: `evq-${Date.now()}`,
          prompt: `1. ${reply.slice(0, 180)}`,
          meta: `${evalCategory} · Generado por IA`,
          approved: false,
        },
        ...prev.slice(1),
      ]);
    }
    showToast('Borrador de preguntas generado. Revisa y aprueba antes de crear la evaluación definitiva.');
  };

  const handlePublishEvaluation = () => {
    const approvedList = evalQuestions.filter((q) => q.approved);
    const chosen = approvedList.length > 0 ? approvedList : evalQuestions;
    const ptsPerQuestion = Math.max(1, Math.round(20 / Math.max(1, chosen.length)));

    addAssessment({
      title: evalTitle,
      course: evalCourse,
      instrument: evalInstrument,
      type: evalType,
      dueDate: 'Próxima semana',
      pendingCount: 12,
      totalCount: 12,
      status: 'Pendiente',
      maxScore: 20,
      objectives: `Categoría: ${evalCategory} · Nivel: ${evalLevel} · Tema: ${evalTopic}`,
      instructions: `Evaluación creada desde el Asistente IA con ${chosen.length} reactivos revisados por el docente.`,
      questions: chosen.map((q) => ({
        id: q.id,
        title: q.prompt,
        detail: q.meta,
        points: ptsPerQuestion,
      })),
    });
    if (autoSaveHistory) {
      saveAiMaterial({
        kind: 'Evaluación',
        title: evalTitle,
        instrument: evalInstrument,
        level: evalLevel,
        summary: `${chosen.length} preguntas aprobadas · ${evalCategory}`,
        teacherStatus: 'Convertida en evaluación',
      });
    }
    setAssessmentTab('panel');
    setRoute('assessments');
  };

  // ==================== TAB 5: CULTURA ====================
  const [cultAxis, setCultAxis] = useState('Comparación cultural de tradiciones');
  const [cultTradA, setCultTradA] = useState('Sikuris de Taquile');
  const [cultTradB, setCultTradB] = useState('Sikuris del Barrio Mañazo');
  const [cultFestival, setCultFestival] = useState('Festividad Virgen de la Candelaria (Puno)');
  const [cultQuestion, setCultQuestion] = useState(
    'Comparar la afinación, formación de tropas y función comunitaria entre los sikuris de Taquile y los conjuntos urbanos de Puno.'
  );
  const [cultEditing, setCultEditing] = useState(false);

  const [cultTitle, setCultTitle] = useState('Comparativa: Sikuris de Taquile vs. Sikuris del Barrio Mañazo');
  const [cultLocA, setCultLocA] = useState('Isla Taquile');
  const [cultInstA, setCultInstA] = useState(
    'Siku bipolar de caña chuki (ira y arka) acompañado de bombo taquileño de aro ancho.'
  );
  const [cultOrgA, setCultOrgA] = useState(
    'Tropa comunitaria vinculada al ciclo agrícola y autoridades tradicionales de la isla.'
  );
  const [cultCarA, setCultCarA] = useState(
    'Fraseo pausado, respiración colectiva y repertorio ligado a faenas y celebraciones locales.'
  );

  const [cultLocB, setCultLocB] = useState('Ciudad de Puno');
  const [cultInstB, setCultInstB] = useState(
    'Tropa numerosa de sikus en múltiples registros (sanka, malta, chuli) y sección rítmica de bombos y platillos.'
  );
  const [cultOrgB, setCultOrgB] = useState(
    'Conjunto institucional fundado en 1892 con presencia central en la Festividad de la Candelaria.'
  );
  const [cultCarB, setCultCarB] = useState(
    'Marchas procesionales, huayños vigorosos y pasacalles urbanos de gran proyección sonora.'
  );

  const [cultRowTuningA, setCultRowTuningA] = useState('Afinación comunitaria propia de la isla');
  const [cultRowTuningB, setCultRowTuningB] = useState('Estandarización por registros de tropa');
  const [cultRowFestA, setCultRowFestA] = useState('Fiestas comunales y ciclo agrícola');
  const [cultRowFestB, setCultRowFestB] = useState('Virgen de la Candelaria y pasacalles');
  const [cultRowPedA, setCultRowPedA] = useState('Escucha comunitaria y diálogo ira-arka');
  const [cultRowPedB, setCultRowPedB] = useState('Ensamble por registros y pulso de marcha');
  const [cultSources, setCultSources] = useState(
    'Archivo Regional de Puno · Inventario del Patrimonio Cultural Inmaterial (Ministerio de Cultura) · Entrevista con maestro sikuri local.'
  );

  const applyCulturalChip = (preset: string) => {
    if (preset === 'Diablada Puneña') {
      setCultTradA('Diablada Puneña');
      setCultTradB('Morenada de Puno');
      setCultFestival('Festividad Virgen de la Candelaria (Puno)');
      setCultQuestion('Comparar el rol de las bandas de bronce, marcha rítmica y simbolismo coreográfico en la Candelaria.');
    } else if (preset === 'Pinkillada') {
      setCultTradA('Pinkillada de Moho');
      setCultTradB('Pinkillada de Conima');
      setCultFestival('Carnavales del Altiplano (Chucuito / Juli)');
      setCultQuestion('Analizar el uso ritual del pinkillo durante la época de lluvias y siembra en la ribera norte del Titicaca.');
    } else if (preset === 'Kullawada') {
      setCultTradA('Kullawada puneña');
      setCultTradB('Llamerada tradicional');
      setCultFestival('Festividad Virgen de la Candelaria (Puno)');
      setCultQuestion('Comparar la iconografía textil del hilado y los acompañamientos de comparsa en Puno.');
    } else {
      setCultTradA('Tarkada de Juli');
      setCultTradB('Tarkada de Ilave');
      setCultFestival('Carnavales del Altiplano (Chucuito / Juli)');
      setCultQuestion('Comparar los registros de tarka (tara, malta, chuli) y su presencia en los carnavales aimaras.');
    }
  };

  const handleGenerateCulture = async () => {
    if (aiMode === 'local') {
      showToast('Modo solo historial local activo. Activa el servicio conectado en Configuración para nuevas consultas culturales.');
      return;
    }
    const prompt = `Elabora una ficha cultural comparativa educativa sobre música y danzas de Puno:
- Eje: ${cultAxis}
- Tradición A: ${cultTradA}
- Tradición B: ${cultTradB}
- Contexto festivo: ${cultFestival}
- Pregunta: ${cultQuestion}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves:
{"title": "...", "locA": "...", "instA": "...", "orgA": "...", "carA": "...", "locB": "...", "instB": "...", "orgB": "...", "carB": "...", "tuningA": "...", "tuningB": "...", "festA": "...", "festB": "...", "pedA": "...", "pedB": "...", "sources": "..."}`;

    const reply = await callAiEndpoint(prompt);
    if (!reply) return;

    const json = extractJsonBlock(reply);
    if (json) {
      if (json.title) setCultTitle(json.title);
      if (json.locA) setCultLocA(json.locA);
      if (json.instA) setCultInstA(json.instA);
      if (json.orgA) setCultOrgA(json.orgA);
      if (json.carA) setCultCarA(json.carA);
      if (json.locB) setCultLocB(json.locB);
      if (json.instB) setCultInstB(json.instB);
      if (json.orgB) setCultOrgB(json.orgB);
      if (json.carB) setCultCarB(json.carB);
      if (json.tuningA) setCultRowTuningA(json.tuningA);
      if (json.tuningB) setCultRowTuningB(json.tuningB);
      if (json.festA) setCultRowFestA(json.festA);
      if (json.festB) setCultRowFestB(json.festB);
      if (json.pedA) setCultRowPedA(json.pedA);
      if (json.pedB) setCultRowPedB(json.pedB);
      if (json.sources) setCultSources(json.sources);
    } else {
      setCultTitle(`Análisis cultural: ${cultTradA} vs. ${cultTradB}`);
      setCultCarA(reply.slice(0, 220));
    }
    showToast('Síntesis cultural generada. Verifica la información con cultores locales antes de publicar.');
  };

  const handlePublishCulture = () => {
    saveCultureEntry({
      title: cultTitle,
      region: 'Puno',
      province: cultLocA || 'Puno',
      district: cultLocB || 'Puno',
      category: 'Danza y Música',
      level: 'Intermedio',
      status: 'Publicado',
      summary: `${cultAxis} · ${cultFestival}`,
      details: `${cultTradA}: ${cultInstA} ${cultOrgA}\n\n${cultTradB}: ${cultInstB} ${cultOrgB}`,
      musicalTraits: `${cultTradA} (${cultRowTuningA}) vs. ${cultTradB} (${cultRowTuningB})`,
      sources: cultSources,
      instrumentsUsed: ['Zampoña / Siku', 'Bombo andino'],
      timbre: 'zampona',
    });
    if (autoSaveHistory) {
      saveAiMaterial({
        kind: 'Cultura',
        title: cultTitle,
        instrument: 'Cultura Musical · Puno',
        level: 'Intermedio',
        summary: `${cultTradA} vs. ${cultTradB} (${cultFestival})`,
        teacherStatus: 'Validado y guardado',
      });
    }
    setRoute('culture');
  };

  // ==================== TAB 6: HISTORIAL ====================
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'Todos' | AiSavedMaterial['kind']>('Todos');
  const [historyPeriod, setHistoryPeriod] = useState('Últimos 30 días');

  const historyCounts = useMemo(() => {
    const clases = aiMaterials.filter((m) => m.kind === 'Clase').length;
    const ejercicios = aiMaterials.filter((m) => m.kind === 'Ejercicio').length;
    const evaluaciones = aiMaterials.filter((m) => m.kind === 'Evaluación').length;
    const culturaChats =
      aiMaterials.filter((m) => m.kind === 'Cultura' || m.kind === 'Conversación').length +
      threads.length;
    return {
      total: aiMaterials.length + threads.length,
      clases,
      ejercicios,
      evaluaciones,
      culturaChats,
    };
  }, [aiMaterials, threads.length]);

  const filteredMaterials = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return aiMaterials.filter((item) => {
      const matchKind = historyFilter === 'Todos' || item.kind === historyFilter;
      const matchSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.instrument.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q);
      return matchKind && matchSearch;
    });
  }, [aiMaterials, historyFilter, historySearch]);

  const openMaterialInGenerator = (mat: AiSavedMaterial) => {
    if (mat.kind === 'Clase') {
      setClassProposalTitle(mat.title);
      setClassInstrument(mat.instrument);
      setClassLevel(mat.level);
      if (mat.sections?.titulo) setClassSecTitulo(mat.sections.titulo);
      if (mat.sections?.introduccion) setClassSecIntro(mat.sections.introduccion);
      if (mat.sections?.actividades) setClassSecActividades(mat.sections.actividades);
      if (mat.sections?.materiales) setClassSecMateriales(mat.sections.materiales);
      if (mat.sections?.recomendaciones) setClassSecRecomendaciones(mat.sections.recomendaciones);
      setTab('clases');
      return;
    }
    if (mat.kind === 'Ejercicio') {
      setExTitle(mat.title);
      if (mat.sections?.objetivo) setExObjetivo(mat.sections.objetivo);
      if (mat.sections?.instrucciones) setExInstrucciones(mat.sections.instrucciones);
      if (mat.sections?.materiales) setExMaterial(mat.sections.materiales);
      if (mat.sections?.criterios) setExCriterios(mat.sections.criterios);
      setTab('ejercicios');
      return;
    }
    if (mat.kind === 'Evaluación') {
      setEvalTitle(mat.title);
      setEvalTopic(mat.summary);
      setTab('evaluaciones');
      return;
    }
    if (mat.kind === 'Conversación') {
      setTab('inicio');
      return;
    }
    setCultTitle(mat.title);
    setTab('cultura');
  };

  const handleTestConnection = async () => {
    if (aiMode === 'local') {
      setConnectionStatus('Sin conexión');
      setLastCheckLabel('Modo local activo');
      showToast('Modo solo historial local activo. No se realizan consultas externas.');
      return;
    }
    setConnectionStatus('Verificando');
    const started = performance.now();
    const reply = await callAiEndpoint(
      'Responde únicamente con "OK" para comprobar disponibilidad del servicio pedagógico Puno MusicLab.'
    );
    const elapsed = Math.max(45, Math.round(performance.now() - started));
    setLatencyMs(elapsed);
    setLastCheckLabel('hace unos segundos');
    if (reply) {
      setConnectionStatus('Conectado');
      showToast(`Servicio pedagógico IA disponible (${elapsed} ms).`);
    } else {
      setConnectionStatus('Sin conexión');
    }
  };

  const handleExportAiHistory = () => {
    // Electron (etapa 3): el proceso principal genera el archivo solo con los borradores autorizados (sin
    // conversaciones), abre el diálogo y lo audita. Solo se anuncia éxito si el archivo se guardó.
    void exportViaMain('aiHistory').then((r) => {
      if (!r.handled) exportAiHistoryInBrowser();
      else if (r.saved) showToast(`Respaldo del historial IA exportado (${r.fileName}).`);
      else showToast(r.error ?? 'Exportación cancelada: no se guardó ningún archivo.');
    });
  };

  /** Modo navegador (desarrollo): descarga como antes. */
  const exportAiHistoryInBrowser = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      totalMaterials: aiMaterials.length,
      materials: aiMaterials,
      conversations: threads,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'puno-musiclab-historial-ia.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo del historial IA exportado en formato JSON.');
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header + Service Status */}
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
          <span className="w-2.5 h-2.5 rounded-full bg-success" />
          <span className="font-label text-[12px] font-semibold text-on-surface">
            Servicio IA: Conectado (Apoyo docente)
          </span>
        </div>
      </section>

      {/* 7-Tab Sub-nav */}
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
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setTab(item.id);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors ${
                tab === item.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Error Banner if API returns error */}
      {errorMsg && (
        <div className="p-4 rounded-lg bg-error/15 border border-error/40 flex items-start gap-3 text-[13px] text-error">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">No se pudo completar la consulta con el servicio IA</p>
            <p className="text-[12px] mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* ==================== TAB 1: INICIO ==================== */}
      {tab === 'inicio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Conversations Sidebar */}
          <aside className="lg:col-span-4 bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[14px] font-bold text-on-surface">
                Conversaciones
              </h3>
              <button
                type="button"
                onClick={handleNewThread}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-primary text-on-primary font-label text-[11px] font-bold hover:bg-primary-hover"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva conversación</span>
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {threads.map((thr) => (
                <button
                  key={thr.id}
                  type="button"
                  onClick={() => {
                    setActiveThreadId(thr.id);
                    setErrorMsg(null);
                  }}
                  className={`p-3 rounded border text-left transition-colors ${
                    thr.id === activeThread.id
                      ? 'bg-surface-elevated border-primary'
                      : 'bg-surface border-outline-subtle hover:border-outline'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-body text-[13px] font-semibold text-on-surface truncate">
                      {thr.title}
                    </span>
                    <span className="font-mono text-[10px] text-on-surface-muted shrink-0">
                      {thr.updatedAt}
                    </span>
                  </div>
                  <p className="font-label text-[11px] text-primary mt-1">{thr.instrument}</p>
                </button>
              ))}
            </div>
          </aside>

          {/* Right: Quick Cards + Active Chat */}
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
                  value={activeThread.instrument}
                  onChange={(e) => {
                    const val = e.target.value;
                    setThreads((prev) =>
                      prev.map((t) => (t.id === activeThread.id ? { ...t, instrument: val } : t))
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

              {/* 6 Quick Action Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      title: 'Crear una clase',
                      desc: 'Secuencia por tiempos y objetivos',
                      onClick: () => setTab('clases'),
                    },
                    {
                      title: 'Diseñar ejercicios musicales',
                      desc: 'Rutinas progresivas con BPM',
                      onClick: () => setTab('ejercicios'),
                    },
                    {
                      title: 'Preparar evaluaciones',
                      desc: 'Rúbricas en escala 0–20',
                      onClick: () => setTab('evaluaciones'),
                    },
                    {
                      title: 'Explicar instrumentos',
                      desc: 'Organología del catálogo',
                      onClick: () => setRoute('instruments'),
                    },
                    {
                      title: 'Crear planes de aprendizaje',
                      desc: 'Módulos semanales por nivel',
                      onClick: () => setTab('clases'),
                    },
                    {
                      title: 'Generar actividades culturales',
                      desc: 'Tradiciones y repertorio de Puno',
                      onClick: () => setTab('cultura'),
                    },
                  ] as const
                ).map((card) => (
                  <button
                    key={card.title}
                    type="button"
                    onClick={card.onClick}
                    className="p-3 rounded bg-surface border border-outline-subtle hover:border-primary text-left transition-colors flex flex-col gap-0.5"
                  >
                    <span className="font-label text-[12px] font-bold text-primary flex items-center justify-between">
                      <span>{card.title}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-body text-[11px] text-on-surface-muted">{card.desc}</span>
                  </button>
                ))}
              </div>
            </article>

            {/* Chat Box */}
            <article className="bg-surface-panel border border-outline rounded-lg flex flex-col h-[420px] overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3">
                {activeThread.messages.map((m, i) => (
                  <div
                    key={i}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-lg px-4 py-3 text-[13px] leading-relaxed whitespace-pre-line ${
                        m.role === 'user'
                          ? 'bg-primary text-on-primary font-medium'
                          : 'bg-surface border border-outline-subtle text-on-surface'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}

                {loading && (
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
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleSendChat(q)}
                    className="px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label text-on-surface-muted hover:text-primary hover:border-primary inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>{q}</span>
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendChat();
                }}
                className="p-3.5 bg-surface border-t border-outline flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Escribe una consulta sobre técnica, ejercicios o evaluación musical..."
                  className="flex-1 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={loading || !chatInput.trim()}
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

      {/* ==================== TAB 2: GENERADOR DE CLASES ==================== */}
      {tab === 'clases' && (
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
                onClick={handleSaveClassDraft}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar borrador</span>
              </button>
              <button
                type="button"
                onClick={handleConvertToLesson}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Convertir en lección</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Form */}
            <aside className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <h4 className="font-headline text-[15px] font-bold text-on-surface border-b border-outline-subtle pb-2">
                Solicitar planificación
              </h4>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Curso destino
                </label>
                <select
                  value={classCourseId}
                  onChange={(e) => {
                    const found = courses.find((c) => c.id === e.target.value);
                    setClassCourseId(e.target.value);
                    if (found) {
                      setClassCourseName(found.title);
                      setClassInstrument(found.instrument);
                      setClassLevel(found.level);
                    }
                  }}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.level})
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
                    value={classInstrument}
                    onChange={(e) => setClassInstrument(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Nivel / Duración
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={classLevel}
                      onChange={(e) => setClassLevel(e.target.value)}
                      className="px-2 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                    >
                      <option value="Básico">Básico</option>
                      <option value="Intermedio">Intermedio</option>
                      <option value="Avanzado">Avanzado</option>
                    </select>
                    <input
                      type="text"
                      value={classDuration}
                      onChange={(e) => setClassDuration(e.target.value)}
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
                  value={classTopic}
                  onChange={(e) => setClassTopic(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Objetivos de aprendizaje
                </label>
                <textarea
                  rows={2}
                  value={classObjectives}
                  onChange={(e) => setClassObjectives(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Materiales disponibles
                </label>
                <input
                  type="text"
                  value={classMaterialsInput}
                  onChange={(e) => setClassMaterialsInput(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Tipo de actividad
                </label>
                <input
                  type="text"
                  value={classActivityType}
                  onChange={(e) => setClassActivityType(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGenerateClass()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Generar propuesta de clase</span>
              </button>
            </aside>

            {/* Right Editable Proposal */}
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
                  value={classProposalTitle}
                  onChange={(e) => setClassProposalTitle(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-headline text-[14px] font-bold"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  1. Título y objetivos
                </label>
                <textarea
                  rows={2}
                  value={classSecTitulo}
                  onChange={(e) => setClassSecTitulo(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  2. Introducción
                </label>
                <textarea
                  rows={2}
                  value={classSecIntro}
                  onChange={(e) => setClassSecIntro(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  3. Actividades paso a paso
                </label>
                <textarea
                  rows={3}
                  value={classSecActividades}
                  onChange={(e) => setClassSecActividades(e.target.value)}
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
                    value={classSecMateriales}
                    onChange={(e) => setClassSecMateriales(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    5. Recomendaciones docentes
                  </label>
                  <textarea
                    rows={3}
                    value={classSecRecomendaciones}
                    onChange={(e) => setClassSecRecomendaciones(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: GENERADOR DE EJERCICIOS ==================== */}
      {tab === 'ejercicios' && (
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
                value={exLinkCourseId}
                onChange={(e) => setExLinkCourseId(e.target.value)}
                aria-label="Curso a vincular"
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    Curso: {c.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => openCourseDetail(exLinkCourseId)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
              >
                Vincular a un curso
              </button>
              <button
                type="button"
                onClick={handleSaveExercise}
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
                    value={exInstrument}
                    onChange={(e) => setExInstrument(e.target.value as ExerciseItem['instrument'])}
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
                    value={exLevel}
                    onChange={(e) => setExLevel(e.target.value as ExerciseItem['level'])}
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
                    value={exDifficulty}
                    onChange={(e) => setExDifficulty(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Duración
                  </label>
                  <input
                    type="text"
                    value={exDuration}
                    onChange={(e) => setExDuration(e.target.value)}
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
                  value={exTechnique}
                  onChange={(e) => setExTechnique(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Objetivo de aprendizaje
                </label>
                <textarea
                  rows={3}
                  value={exGoalInput}
                  onChange={(e) => setExGoalInput(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGenerateExercise()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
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
                    value={exTitle}
                    onChange={(e) => setExTitle(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-headline text-[14px] font-bold"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Tiempo y BPM
                  </label>
                  <input
                    type="text"
                    value={exTiempo}
                    onChange={(e) => setExTiempo(e.target.value)}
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
                  value={exObjetivo}
                  onChange={(e) => setExObjetivo(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Instrucciones paso a paso
                </label>
                <textarea
                  rows={4}
                  value={exInstrucciones}
                  onChange={(e) => setExInstrucciones(e.target.value)}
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
                    value={exMaterial}
                    onChange={(e) => setExMaterial(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Criterios de evaluación
                  </label>
                  <textarea
                    rows={3}
                    value={exCriterios}
                    onChange={(e) => setExCriterios(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: EVALUACIONES ==================== */}
      {tab === 'evaluaciones' && (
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
              onClick={handlePublishEvaluation}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Crear evaluación definitiva</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Parameters */}
            <aside className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <h4 className="font-headline text-[15px] font-bold text-on-surface border-b border-outline-subtle pb-2">
                Configurar propuesta
              </h4>

              <div className="grid grid-cols-2 gap-2">
                {EVAL_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setEvalCategory(cat)}
                    className={`p-2.5 rounded border font-label text-[12px] text-left transition-colors ${
                      evalCategory === cat
                        ? 'bg-primary-muted border-primary text-primary font-semibold'
                        : 'bg-surface-subtle border-outline text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {cat}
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
                    value={evalQuestionCount}
                    onChange={(e) => setEvalQuestionCount(Math.max(1, Math.min(10, Number(e.target.value) || 5)))}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline font-mono text-[13px] text-on-surface tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Nivel
                  </label>
                  <select
                    value={evalLevel}
                    onChange={(e) => setEvalLevel(e.target.value)}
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
                    value={evalInstrument}
                    onChange={(e) => setEvalInstrument(e.target.value)}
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
                    value={evalCourse}
                    onChange={(e) => setEvalCourse(e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-[12px] text-on-surface"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.title}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Modalidad
                  </label>
                  <select
                    value={evalType}
                    onChange={(e) =>
                      setEvalType(
                        e.target.value as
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
                  value={evalTopic}
                  onChange={(e) => setEvalTopic(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGenerateEvaluation()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Generar borrador de preguntas</span>
              </button>
            </aside>

            {/* Right Teacher Review & Approval */}
            <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
                <h4 className="font-headline text-[16px] font-bold text-on-surface">
                  Revisar, modificar y aprobar
                </h4>
                <span className="font-mono text-[12px] text-primary tabular-nums">
                  {approvedQuestionsCount} aprobadas · {pendingQuestionsCount} por revisar
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Título de la evaluación
                </label>
                <input
                  type="text"
                  value={evalTitle}
                  onChange={(e) => setEvalTitle(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-headline text-[14px] font-bold"
                />
              </div>

              <div className="flex flex-col gap-2.5">
                {evalQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="p-3.5 rounded bg-surface-subtle border border-outline flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        {q.editing ? (
                          <div className="flex flex-col gap-1.5">
                            <input
                              type="text"
                              value={q.prompt}
                              onChange={(e) =>
                                setEvalQuestions((prev) =>
                                  prev.map((item) =>
                                    item.id === q.id ? { ...item, prompt: e.target.value } : item
                                  )
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-surface border border-primary text-on-surface text-[13px]"
                            />
                            <input
                              type="text"
                              value={q.meta}
                              onChange={(e) =>
                                setEvalQuestions((prev) =>
                                  prev.map((item) =>
                                    item.id === q.id ? { ...item, meta: e.target.value } : item
                                  )
                                )
                              }
                              className="w-full px-2.5 py-1 rounded bg-surface border border-outline text-on-surface-muted text-[12px]"
                            />
                          </div>
                        ) : (
                          <>
                            <p className="font-label text-[13px] font-semibold text-on-surface">
                              {q.prompt}
                            </p>
                            <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                              {q.meta}
                            </p>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEvalQuestions((prev) =>
                              prev.map((item) =>
                                item.id === q.id ? { ...item, editing: !item.editing } : item
                              )
                            )
                          }
                          className="px-2.5 py-1 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface font-label text-[11px] font-semibold"
                        >
                          {q.editing ? 'Listo' : 'Editar'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEvalQuestions((prev) =>
                              prev.map((item) =>
                                item.id === q.id ? { ...item, approved: !item.approved } : item
                              )
                            )
                          }
                          className={`px-2.5 py-1 rounded font-label text-[11px] font-bold transition-colors ${
                            q.approved
                              ? 'bg-success text-on-success'
                              : 'bg-primary text-on-primary hover:bg-primary-hover'
                          }`}
                        >
                          {q.approved ? 'Aprobada' : 'Aprobar'}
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

      {/* ==================== TAB 5: CULTURA ==================== */}
      {tab === 'cultura' && (
        <div className="flex flex-col gap-4">
          {showCulturalWarning && (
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
            {/* Left Exploration Form */}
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
                  value={cultAxis}
                  onChange={(e) => setCultAxis(e.target.value)}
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
                    value={cultTradA}
                    onChange={(e) => setCultTradA(e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                    Tradición / Danza B
                  </label>
                  <input
                    type="text"
                    value={cultTradB}
                    onChange={(e) => setCultTradB(e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Contexto festivo o región
                </label>
                <select
                  value={cultFestival}
                  onChange={(e) => setCultFestival(e.target.value)}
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
                  value={cultQuestion}
                  onChange={(e) => setCultQuestion(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Consultas frecuentes sobre Puno
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {['Diablada Puneña', 'Pinkillada', 'Kullawada', 'Tarkada de Juli'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => applyCulturalChip(chip)}
                      className="px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label text-on-surface-muted hover:border-primary hover:text-on-surface"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGenerateCulture()}
                className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Consultar y comparar</span>
              </button>
            </aside>

            {/* Right Cultural Report */}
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
                  {cultEditing ? (
                    <input
                      type="text"
                      value={cultTitle}
                      onChange={(e) => setCultTitle(e.target.value)}
                      className="px-2.5 py-1 rounded bg-surface border border-primary text-on-surface font-headline text-[15px] font-bold w-full"
                    />
                  ) : (
                    <h3 className="font-headline text-[16px] font-bold text-on-surface">{cultTitle}</h3>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCultEditing((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{cultEditing ? 'Terminar edición' : 'Editar ficha'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePublishCulture}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Guardar en Cultura Musical</span>
                  </button>
                </div>
              </div>

              {/* Side-by-side comparison cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-surface border border-outline rounded-lg p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-label text-[14px] font-bold text-primary">{cultTradA}</h4>
                    <span className="font-mono text-[11px] text-on-surface-muted">{cultLocA}</span>
                  </div>
                  {cultEditing ? (
                    <div className="flex flex-col gap-2 text-[12px]">
                      <textarea
                        rows={2}
                        value={cultInstA}
                        onChange={(e) => setCultInstA(e.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={cultOrgA}
                        onChange={(e) => setCultOrgA(e.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={cultCarA}
                        onChange={(e) => setCultCarA(e.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-1.5 text-[12px] text-on-surface-muted leading-relaxed">
                      <li>
                        <strong className="text-on-surface">Instrumentación:</strong> {cultInstA}
                      </li>
                      <li>
                        <strong className="text-on-surface">Organización:</strong> {cultOrgA}
                      </li>
                      <li>
                        <strong className="text-on-surface">Carácter musical:</strong> {cultCarA}
                      </li>
                    </ul>
                  )}
                </div>

                <div className="bg-surface border border-outline rounded-lg p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-label text-[14px] font-bold text-primary">{cultTradB}</h4>
                    <span className="font-mono text-[11px] text-on-surface-muted">{cultLocB}</span>
                  </div>
                  {cultEditing ? (
                    <div className="flex flex-col gap-2 text-[12px]">
                      <textarea
                        rows={2}
                        value={cultInstB}
                        onChange={(e) => setCultInstB(e.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={cultOrgB}
                        onChange={(e) => setCultOrgB(e.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                      <textarea
                        rows={2}
                        value={cultCarB}
                        onChange={(e) => setCultCarB(e.target.value)}
                        className="px-2 py-1 rounded bg-surface-panel border border-outline text-on-surface"
                      />
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-1.5 text-[12px] text-on-surface-muted leading-relaxed">
                      <li>
                        <strong className="text-on-surface">Instrumentación:</strong> {cultInstB}
                      </li>
                      <li>
                        <strong className="text-on-surface">Organización:</strong> {cultOrgB}
                      </li>
                      <li>
                        <strong className="text-on-surface">Carácter musical:</strong> {cultCarB}
                      </li>
                    </ul>
                  )}
                </div>
              </div>

              {/* Key Dimensions Table */}
              <div className="bg-surface border border-outline rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-outline bg-surface-subtle">
                      <th className="py-2 px-3 font-label text-[11px] font-semibold text-on-surface-muted">
                        Criterio de análisis
                      </th>
                      <th className="py-2 px-3 font-label text-[11px] font-semibold text-on-surface-muted">
                        {cultTradA}
                      </th>
                      <th className="py-2 px-3 font-label text-[11px] font-semibold text-on-surface-muted">
                        {cultTradB}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline text-[12px]">
                    <tr>
                      <td className="py-2 px-3 font-label text-on-surface font-semibold">
                        Afinación predominante
                      </td>
                      <td className="py-2 px-3 text-on-surface-muted">{cultRowTuningA}</td>
                      <td className="py-2 px-3 text-on-surface-muted">{cultRowTuningB}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-label text-on-surface font-semibold">
                        Contexto festivo
                      </td>
                      <td className="py-2 px-3 text-on-surface-muted">{cultRowFestA}</td>
                      <td className="py-2 px-3 text-on-surface-muted">{cultRowFestB}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-label text-on-surface font-semibold">
                        Uso pedagógico sugerido
                      </td>
                      <td className="py-2 px-3 text-on-surface-muted">{cultRowPedA}</td>
                      <td className="py-2 px-3 text-on-surface-muted">{cultRowPedB}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="bg-surface border border-outline rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <span className="font-label text-[11px] font-semibold text-on-surface">
                    Fuentes de referencia sugeridas para verificación docente
                  </span>
                  <p className="font-body text-[12px] text-on-surface-muted">{cultSources}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('culture')}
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

      {/* ==================== TAB 6: HISTORIAL ==================== */}
      {tab === 'historial' && (
        <div className="flex flex-col gap-4">
          {/* 5 Summary Metrics */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <article className="bg-surface-panel border border-outline rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted block">
                  Total guardados
                </span>
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums">
                  {historyCounts.total}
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
                  {historyCounts.clases}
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
                  {historyCounts.ejercicios}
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
                  {historyCounts.evaluaciones}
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
                  {historyCounts.culturaChats}
                </span>
              </div>
              <MessageSquare className="w-6 h-6 text-on-surface-muted" />
            </article>
          </section>

          {/* Filter Toolbar */}
          <section className="bg-surface-panel border border-outline rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar por título, instrumento o tema..."
                aria-label="Buscar en historial IA"
                className="w-64 xl:w-80 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface text-[13px] focus:outline-none focus:border-primary"
              />
              <select
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value as 'Todos' | AiSavedMaterial['kind'])}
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
                value={historyPeriod}
                onChange={(e) => setHistoryPeriod(e.target.value)}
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
              Mostrando {filteredMaterials.length} de {aiMaterials.length} materiales
            </span>
          </section>

          {/* History Table */}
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
                {filteredMaterials.map((mat) => (
                  <tr key={mat.id} className="hover:bg-surface-elevated/40">
                    <td className="py-3 px-4">
                      <div className="font-label font-semibold text-on-surface">{mat.title}</div>
                      <div className="font-body text-[12px] text-on-surface-muted">{mat.summary}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-label text-[11px] font-semibold px-2 py-0.5 rounded ${
                          mat.kind === 'Clase'
                            ? 'bg-primary-muted text-primary'
                            : 'bg-surface text-on-surface border border-outline'
                        }`}
                      >
                        {mat.kind}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-on-surface-muted">
                      {mat.instrument} · {mat.level}
                    </td>
                    <td className="py-3 px-4 font-mono text-[12px] text-on-surface-muted tabular-nums">
                      {mat.createdAt}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-label text-[11px] font-semibold px-2 py-0.5 rounded bg-success/15 text-success">
                        {mat.teacherStatus ?? 'Guardado en curso'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Abrir en generador"
                          aria-label="Abrir material"
                          onClick={() => openMaterialInGenerator(mat)}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-on-surface"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Editar"
                          aria-label="Editar material"
                          onClick={() => openMaterialInGenerator(mat)}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-primary"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Guardar en curso"
                          aria-label="Guardar en curso"
                          onClick={() => {
                            openCourseDetail(courses[0]?.id ?? 'cur-1');
                            showToast(`Material "${mat.title}" vinculado al curso seleccionado.`);
                          }}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-primary"
                        >
                          <BookmarkPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Eliminar"
                          aria-label="Eliminar material"
                          onClick={() => deleteAiMaterial(mat.id)}
                          className="p-1.5 rounded hover:bg-surface text-on-surface-muted hover:text-error"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredMaterials.length === 0 && (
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

      {/* ==================== TAB 7: CONFIGURACIÓN ==================== */}
      {tab === 'configuracion' && (
        <div className="flex flex-col gap-4">
          {/* Offline & External AI Banner */}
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
            {/* Left: Service Status & Local History */}
            <section className="lg:col-span-6 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-outline-subtle pb-3">
                <h3 className="font-headline text-[15px] font-bold text-on-surface flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-primary" />
                  <span>Estado y conexión del servicio IA</span>
                </h3>
                <span
                  className={`font-label text-[11px] font-semibold px-2.5 py-0.5 rounded ${
                    connectionStatus === 'Conectado'
                      ? 'bg-success/15 text-success'
                      : connectionStatus === 'Verificando'
                      ? 'bg-primary-muted text-primary'
                      : 'bg-warning/15 text-warning'
                  }`}
                >
                  {connectionStatus}
                </span>
              </div>

              <div className="bg-surface border border-outline rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-[13px] font-semibold text-on-surface">
                    Servicio pedagógico conectado
                  </span>
                  <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                    Latencia: {latencyMs} ms · Última verificación: {lastCheckLabel}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleTestConnection()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-elevated border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Probar conexión</span>
                </button>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface-muted">
                  Modo de conexión
                </label>
                <select
                  value={aiMode}
                  onChange={(e) => {
                    const next = e.target.value as 'institucional' | 'local';
                    setAiMode(next);
                    setConnectionStatus(next === 'institucional' ? 'Conectado' : 'Sin conexión');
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
                      {aiMaterials.length} materiales y {threads.length} hilos locales
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportAiHistory}
                      className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
                    >
                      Exportar respaldo
                    </button>
                    <button
                      type="button"
                      onClick={clearOldAiMaterials}
                      className="px-3 py-1.5 rounded bg-surface border border-error/50 text-[12px] font-label font-semibold text-error hover:bg-error/15"
                    >
                      Limpiar antiguos
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Right: Pedagogical Generation Preferences */}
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
                    value={aiLanguage}
                    onChange={(e) => setAiLanguage(e.target.value)}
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
                    value={aiDetailLevel}
                    onChange={(e) => setAiDetailLevel(e.target.value)}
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
                    value={tone}
                    onChange={(e) =>
                      setTone(
                        e.target.value as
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
                    value={gradingScale}
                    onChange={(e) => setGradingScale(e.target.value)}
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
                  value={regionFocus}
                  onChange={(e) => setRegionFocus(e.target.value)}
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
                    checked={requireTeacherReview}
                    onChange={(e) => setRequireTeacherReview(e.target.checked)}
                    className="rounded border-outline bg-surface-panel text-primary"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer text-[12px] text-on-surface-muted">
                  <span>Mostrar aviso de validación cultural en consultas regionales de Puno</span>
                  <input
                    type="checkbox"
                    checked={showCulturalWarning}
                    onChange={(e) => setShowCulturalWarning(e.target.checked)}
                    className="rounded border-outline bg-surface-panel text-primary"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer text-[12px] text-on-surface-muted">
                  <span>Guardar automáticamente borradores en el historial local</span>
                  <input
                    type="checkbox"
                    checked={autoSaveHistory}
                    onChange={(e) => setAutoSaveHistory(e.target.checked)}
                    className="rounded border-outline bg-surface-panel text-primary"
                  />
                </label>
              </div>

              <div className="pt-2 border-t border-outline-subtle flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTone('Conservatorio / Técnico');
                    setGradingScale('Vigesimal 0–20 (Perú)');
                    setRegionFocus('Puno — Altiplano');
                    setAiLanguage('Español (Perú)');
                    setAiDetailLevel('Equilibrado (Uso en aula)');
                    setRequireTeacherReview(true);
                    setShowCulturalWarning(true);
                    setAutoSaveHistory(true);
                    showToast('Valores predeterminados del Asistente IA restablecidos.');
                  }}
                  className="px-4 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary"
                >
                  Restablecer valores
                </button>
                <button
                  type="button"
                  onClick={() => showToast('Preferencias del Asistente IA guardadas.')}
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
