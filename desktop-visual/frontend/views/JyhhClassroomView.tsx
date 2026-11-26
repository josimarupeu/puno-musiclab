import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Repeat,
  Volume2,
  Mic,
  Square,
  Send,
  Save,
  BookOpen,
  Music,
  Timer,
  FileMusic,
  Dumbbell,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  ArrowRight,
  Gauge,
} from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { jyhhSoundEngine, JYHH_TRACK_MELODIES } from '../audio/JyhhSoundEngine';
import { JyhhClassroomTab, JyhhExerciseItem } from '../types/JyhhMusiclab';

const JYHH_PRACTICE_TRACKS = [
  { id: 'sikuri-taquile', title: 'Sikuri de Taquile — Melodía guía', meta: 'Zampoña · 72 BPM · 02:45' },
  { id: 'solo-arca', title: 'Solo pista Arca (para practicar Ira)', meta: 'Zampoña · 72 BPM · 02:45' },
  { id: 'huayno-charango', title: 'Rasgueo de huayño en La menor', meta: 'Charango · 84 BPM · 01:50' },
  { id: 'bombo-andino', title: 'Base rítmica de bombo andino', meta: 'Percusión · 90 BPM · 03:10' },
];

const JYHH_SHEET_PIECES: Record<
  string,
  {
    title: string;
    subtitle: string;
    tempo: number;
    timeSig: string;
    measures: Array<{
      id: number;
      notes: Array<{ label: string; y: number; freq: number; row: 'Ira' | 'Arca' }>;
    }>;
  }
> = {
  'sikuri-taquile': {
    title: 'Sikuri de Taquile',
    subtitle: 'Arreglo tradicional para Zampoña (Ira y Arca) · Puno',
    tempo: 72,
    timeSig: '2/4',
    measures: [
      {
        id: 1,
        notes: [
          { label: 'Mi', y: 74, freq: 329.63, row: 'Ira' },
          { label: 'Sol', y: 62, freq: 392.0, row: 'Arca' },
          { label: 'La', y: 56, freq: 440.0, row: 'Ira' },
          { label: 'Si', y: 50, freq: 493.88, row: 'Arca' },
        ],
      },
      {
        id: 2,
        notes: [
          { label: 'La', y: 56, freq: 440.0, row: 'Ira' },
          { label: 'Sol', y: 62, freq: 392.0, row: 'Arca' },
          { label: 'Mi', y: 74, freq: 329.63, row: 'Ira' },
          { label: 'Re', y: 80, freq: 293.66, row: 'Arca' },
        ],
      },
      {
        id: 3,
        notes: [
          { label: 'Mi', y: 74, freq: 329.63, row: 'Ira' },
          { label: 'La', y: 56, freq: 440.0, row: 'Arca' },
          { label: 'Si', y: 50, freq: 493.88, row: 'Ira' },
          { label: 'Re5', y: 38, freq: 587.33, row: 'Arca' },
        ],
      },
      {
        id: 4,
        notes: [
          { label: 'Si', y: 50, freq: 493.88, row: 'Ira' },
          { label: 'La', y: 56, freq: 440.0, row: 'Arca' },
          { label: 'Sol', y: 62, freq: 392.0, row: 'Ira' },
          { label: 'Mi', y: 74, freq: 329.63, row: 'Arca' },
        ],
      },
    ],
  },
  'huayno-charango': {
    title: 'Huayño en La menor',
    subtitle: 'Punteo tradicional para Charango · Estudiantina Puneña',
    tempo: 84,
    timeSig: '2/4',
    measures: [
      {
        id: 1,
        notes: [
          { label: 'La', y: 56, freq: 440.0, row: 'Ira' },
          { label: 'Do5', y: 44, freq: 523.25, row: 'Arca' },
          { label: 'Mi5', y: 32, freq: 659.25, row: 'Ira' },
          { label: 'Do5', y: 44, freq: 523.25, row: 'Arca' },
        ],
      },
      {
        id: 2,
        notes: [
          { label: 'La', y: 56, freq: 440.0, row: 'Ira' },
          { label: 'Sol', y: 62, freq: 392.0, row: 'Arca' },
          { label: 'Mi', y: 74, freq: 329.63, row: 'Ira' },
          { label: 'Sol', y: 62, freq: 392.0, row: 'Arca' },
        ],
      },
      {
        id: 3,
        notes: [
          { label: 'La', y: 56, freq: 440.0, row: 'Ira' },
          { label: 'Do5', y: 44, freq: 523.25, row: 'Arca' },
          { label: 'Re5', y: 38, freq: 587.33, row: 'Ira' },
          { label: 'Do5', y: 44, freq: 523.25, row: 'Arca' },
        ],
      },
      {
        id: 4,
        notes: [
          { label: 'La', y: 56, freq: 440.0, row: 'Ira' },
          { label: 'Sol', y: 62, freq: 392.0, row: 'Arca' },
          { label: 'La', y: 56, freq: 440.0, row: 'Ira' },
          { label: 'La', y: 56, freq: 440.0, row: 'Arca' },
        ],
      },
    ],
  },
};

function jyhhFormatTime(jyhhSec: number): string {
  const jyhhS = Math.max(0, Math.floor(jyhhSec));
  const jyhhM = Math.floor(jyhhS / 60);
  const jyhhRem = jyhhS % 60;
  return `${String(jyhhM).padStart(2, '0')}:${String(jyhhRem).padStart(2, '0')}`;
}

export const JyhhClassroomView: React.FC = () => {
  const {
    classroomTab: jyhhClassroomTab,
    setClassroomTab: jyhhSetClassroomTab,
    courses: jyhhCourses,
    lessons: jyhhLessons,
    recordings: jyhhRecordings,
    exercises: jyhhExercises,
    selectedTrackId: jyhhSelectedTrackId,
    addRecording: jyhhAddRecording,
    sendRecordingToTeacher: jyhhSendRecordingToTeacher,
    updateExerciseStatus: jyhhUpdateExerciseStatus,
    openCourseDetail: jyhhOpenCourseDetail,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();

  const [jyhhActiveTrackId, jyhhSetActiveTrackId] = useState(jyhhSelectedTrackId || 'sikuri-taquile');
  const [jyhhIsPlayingTrack, jyhhSetIsPlayingTrack] = useState(false);
  const [jyhhTrackPosSec, jyhhSetTrackPosSec] = useState(0);
  const [jyhhPlaybackSpeed, jyhhSetPlaybackSpeed] = useState(1);
  const [jyhhLoopAB, jyhhSetLoopAB] = useState(false);
  const [jyhhVolume, jyhhSetVolume] = useState(() => Math.round(jyhhSoundEngine.getVolume() * 100));
  const jyhhTrackStepRef = useRef(0);

  useEffect(() => {
    if (jyhhSelectedTrackId) {
      jyhhSetActiveTrackId(jyhhSelectedTrackId);
      jyhhSetTrackPosSec(0);
    }
  }, [jyhhSelectedTrackId]);

  const jyhhCurrentTrackInfo = JYHH_TRACK_MELODIES[jyhhActiveTrackId] ?? JYHH_TRACK_MELODIES['sikuri-taquile'];

  useEffect(() => {
    if (!jyhhIsPlayingTrack) return;
    const jyhhStepMs = Math.round(((60 / jyhhCurrentTrackInfo.baseBpm) * 1000) / 2 / jyhhPlaybackSpeed);
    const jyhhId = window.setInterval(() => {
      const jyhhNotes = jyhhCurrentTrackInfo.notes;
      const jyhhFreq = jyhhNotes[jyhhTrackStepRef.current % jyhhNotes.length];
      if (jyhhFreq > 0) {
        jyhhSoundEngine.playNote(jyhhFreq, (jyhhStepMs / 1000) * 0.9, jyhhCurrentTrackInfo.timbre);
      }
      jyhhTrackStepRef.current += 1;
      jyhhSetTrackPosSec((jyhhPrev) => {
        const jyhhNext = jyhhPrev + jyhhStepMs / 1000;
        if (jyhhLoopAB && jyhhNext >= 24) return 8;
        if (jyhhNext >= jyhhCurrentTrackInfo.durationSec) {
          jyhhSetIsPlayingTrack(false);
          return 0;
        }
        return jyhhNext;
      });
    }, jyhhStepMs);
    return () => window.clearInterval(jyhhId);
  }, [jyhhIsPlayingTrack, jyhhActiveTrackId, jyhhPlaybackSpeed, jyhhLoopAB, jyhhCurrentTrackInfo]);

  useEffect(() => {
    return () => {
      jyhhSoundEngine.stopSequence();
    };
  }, []);

  const [jyhhBpm, jyhhSetBpm] = useState(72);
  const [jyhhMetroRunning, jyhhSetMetroRunning] = useState(false);
  const [jyhhTimeSignature, jyhhSetTimeSignature] = useState<'2/4' | '3/4' | '4/4' | '6/8'>('2/4');
  const [jyhhAccentMode, jyhhSetAccentMode] = useState<'first' | 'one-three' | 'none'>('first');
  const [jyhhCurrentBeat, jyhhSetCurrentBeat] = useState(0);
  const jyhhTapTimesRef = useRef<number[]>([]);

  const jyhhBeatsCount = useMemo(() => {
    if (jyhhTimeSignature === '2/4') return 2;
    if (jyhhTimeSignature === '3/4') return 3;
    if (jyhhTimeSignature === '6/8') return 6;
    return 4;
  }, [jyhhTimeSignature]);

  useEffect(() => {
    if (!jyhhMetroRunning) {
      jyhhSetCurrentBeat(0);
      return;
    }
    let jyhhBeatIdx = 0;
    const jyhhTrigger = () => {
      const jyhhIsAcc =
        jyhhAccentMode === 'first'
          ? jyhhBeatIdx === 0
          : jyhhAccentMode === 'one-three'
          ? jyhhBeatIdx === 0 || (jyhhBeatsCount >= 4 && jyhhBeatIdx === 2)
          : false;
      jyhhSoundEngine.playMetronomeClick(jyhhIsAcc);
      jyhhSetCurrentBeat(jyhhBeatIdx + 1);
      jyhhBeatIdx = (jyhhBeatIdx + 1) % jyhhBeatsCount;
    };
    jyhhTrigger();
    const jyhhIntervalMs = Math.round((60 / jyhhBpm) * 1000);
    const jyhhId = window.setInterval(jyhhTrigger, jyhhIntervalMs);
    return () => window.clearInterval(jyhhId);
  }, [jyhhMetroRunning, jyhhBpm, jyhhBeatsCount, jyhhAccentMode]);

  const jyhhHandleTapTempo = () => {
    const jyhhNow = Date.now();
    const jyhhRecent = jyhhTapTimesRef.current.filter((jyhhT) => jyhhNow - jyhhT < 2500);
    jyhhRecent.push(jyhhNow);
    jyhhTapTimesRef.current = jyhhRecent;
    if (jyhhRecent.length >= 2) {
      const jyhhDiffs = jyhhRecent.slice(1).map((jyhhT, jyhhI) => jyhhT - jyhhRecent[jyhhI]);
      const jyhhAvg = jyhhDiffs.reduce((jyhhA, jyhhB) => jyhhA + jyhhB, 0) / jyhhDiffs.length;
      const jyhhCalcBpm = Math.max(40, Math.min(200, Math.round(60000 / jyhhAvg)));
      jyhhSetBpm(jyhhCalcBpm);
    }
  };

  const jyhhTempoLabel =
    jyhhBpm < 66 ? 'Largo / Adagio' : jyhhBpm < 92 ? 'Andante (Sikuri)' : jyhhBpm < 120 ? 'Moderato (Huayño)' : 'Allegro';

  const [jyhhSheetKey, jyhhSetSheetKey] = useState<'sikuri-taquile' | 'huayno-charango'>('sikuri-taquile');
  const [jyhhSheetZoom, jyhhSetSheetZoom] = useState(100);
  const [jyhhSheetPage, jyhhSetSheetPage] = useState(1);
  const [jyhhPlayingSheet, jyhhSetPlayingSheet] = useState(false);
  const [jyhhActiveMeasure, jyhhSetActiveMeasure] = useState<number | null>(null);
  const [jyhhActiveNoteIdx, jyhhSetActiveNoteIdx] = useState<number | null>(null);

  const jyhhActiveSheet = JYHH_SHEET_PIECES[jyhhSheetKey];

  useEffect(() => {
    if (!jyhhPlayingSheet) {
      jyhhSetActiveMeasure(null);
      jyhhSetActiveNoteIdx(null);
      return;
    }
    const jyhhFlatNotes = jyhhActiveSheet.measures.flatMap((jyhhM) =>
      jyhhM.notes.map((jyhhN, jyhhIdx) => ({ measureId: jyhhM.id, idx: jyhhIdx, freq: jyhhN.freq }))
    );
    let jyhhPointer = 0;
    const jyhhStepMs = Math.round(((60 / jyhhActiveSheet.tempo) * 1000) / 2);
    const jyhhTick = () => {
      const jyhhItem = jyhhFlatNotes[jyhhPointer % jyhhFlatNotes.length];
      jyhhSetActiveMeasure(jyhhItem.measureId);
      jyhhSetActiveNoteIdx(jyhhItem.idx);
      jyhhSoundEngine.playNote(jyhhItem.freq, (jyhhStepMs / 1000) * 0.9, jyhhSheetKey === 'huayno-charango' ? 'charango' : 'zampona');
      jyhhPointer += 1;
      if (jyhhPointer >= jyhhFlatNotes.length) {
        window.setTimeout(() => jyhhSetPlayingSheet(false), jyhhStepMs);
      }
    };
    jyhhTick();
    const jyhhId = window.setInterval(jyhhTick, jyhhStepMs);
    return () => window.clearInterval(jyhhId);
  }, [jyhhPlayingSheet, jyhhActiveSheet, jyhhSheetKey]);

  const [jyhhIsRecording, jyhhSetIsRecording] = useState(false);
  const [jyhhRecordSeconds, jyhhSetRecordSeconds] = useState(0);
  const [jyhhMicLevel, jyhhSetMicLevel] = useState(12);
  const [jyhhRecordedBlobUrl, jyhhSetRecordedBlobUrl] = useState<string | null>(null);
  const [jyhhRecordingTitle, jyhhSetRecordingTitle] = useState('Toma 5 · Sikuri de Taquile');
  const [jyhhPlayingTakeId, jyhhSetPlayingTakeId] = useState<string | null>(null);

  const jyhhMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const jyhhMicStreamRef = useRef<MediaStream | null>(null);
  const jyhhAudioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const jyhhChunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    if (!jyhhIsRecording) return;
    const jyhhTimer = window.setInterval(() => {
      jyhhSetRecordSeconds((jyhhS) => jyhhS + 1);
      jyhhSetMicLevel(Math.floor(28 + Math.random() * 62));
    }, 1000);
    return () => window.clearInterval(jyhhTimer);
  }, [jyhhIsRecording]);

  const jyhhStartRecording = async () => {
    jyhhSetRecordedBlobUrl(null);
    jyhhSetRecordSeconds(0);
    jyhhSetIsRecording(true);
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const jyhhStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        jyhhMicStreamRef.current = jyhhStream;
        const jyhhRecorder = new MediaRecorder(jyhhStream);
        jyhhChunksRef.current = [];
        jyhhRecorder.ondataavailable = (jyhhEv) => {
          if (jyhhEv.data.size > 0) jyhhChunksRef.current.push(jyhhEv.data);
        };
        jyhhRecorder.onstop = () => {
          const jyhhBlob = new Blob(jyhhChunksRef.current, { type: 'audio/webm' });
          const jyhhUrl = URL.createObjectURL(jyhhBlob);
          jyhhSetRecordedBlobUrl(jyhhUrl);
        };
        jyhhRecorder.start();
        jyhhMediaRecorderRef.current = jyhhRecorder;
      }
    } catch {
      jyhhShowToast('Micrófono no detectado en el navegador; usando captura de estudio simulada.');
    }
  };

  const jyhhStopRecording = () => {
    jyhhSetIsRecording(false);
    jyhhSetMicLevel(10);
    if (jyhhMediaRecorderRef.current && jyhhMediaRecorderRef.current.state !== 'inactive') {
      jyhhMediaRecorderRef.current.stop();
    }
    if (jyhhMicStreamRef.current) {
      jyhhMicStreamRef.current.getTracks().forEach((jyhhT) => jyhhT.stop());
      jyhhMicStreamRef.current = null;
    }
    if (!jyhhRecordedBlobUrl) {
      jyhhShowToast(`Grabación detenida (${jyhhFormatTime(jyhhRecordSeconds)}). Lista para guardar o enviar.`);
    }
  };

  const jyhhPlayCapturedTake = () => {
    if (jyhhRecordedBlobUrl) {
      if (jyhhAudioPreviewRef.current) {
        jyhhAudioPreviewRef.current.pause();
      }
      const jyhhAudio = new Audio(jyhhRecordedBlobUrl);
      jyhhAudioPreviewRef.current = jyhhAudio;
      void jyhhAudio.play();
    } else {
      jyhhSoundEngine.playDemoForTimbre('zampona');
    }
  };

  const jyhhHandleSaveTake = (jyhhStatus: 'Guardada' | 'Enviada al docente') => {
    if (jyhhRecordSeconds === 0 && !jyhhRecordedBlobUrl) {
      jyhhShowToast('Graba una toma antes de guardar o enviar.');
      return;
    }
    jyhhAddRecording({
      title: jyhhRecordingTitle.trim() || `Toma · ${jyhhFormatTime(jyhhRecordSeconds)}`,
      status: jyhhStatus,
      duration: jyhhFormatTime(Math.max(1, jyhhRecordSeconds)),
      createdAt: 'Ahora mismo',
      audioUrl: jyhhRecordedBlobUrl ?? undefined,
    });
    jyhhSetRecordSeconds(0);
    jyhhSetRecordedBlobUrl(null);
  };

  const [jyhhExInstrumentFilter, jyhhSetExInstrumentFilter] = useState('Todos');
  const [jyhhExLevelFilter, jyhhSetExLevelFilter] = useState('Todos');

  const jyhhFilteredExercises = useMemo(() => {
    return jyhhExercises.filter((jyhhEx) => {
      if (jyhhExInstrumentFilter !== 'Todos' && jyhhEx.instrument !== jyhhExInstrumentFilter) return false;
      if (jyhhExLevelFilter !== 'Todos' && jyhhEx.level !== jyhhExLevelFilter) return false;
      return true;
    });
  }, [jyhhExercises, jyhhExInstrumentFilter, jyhhExLevelFilter]);

  const jyhhCycleExerciseStatus = (jyhhEx: JyhhExerciseItem) => {
    const jyhhNext: JyhhExerciseItem['status'] =
      jyhhEx.status === 'Pendiente'
        ? 'En progreso'
        : jyhhEx.status === 'En progreso'
        ? 'Completado'
        : 'Pendiente';
    jyhhUpdateExerciseStatus(jyhhEx.id, jyhhNext);
  };

  const jyhhTabs: Array<{ id: JyhhClassroomTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'principal', label: 'Aula principal', icon: BookOpen },
    { id: 'reproductor', label: 'Reproductor', icon: Music },
    { id: 'metronomo', label: 'Metrónomo', icon: Timer },
    { id: 'partituras', label: 'Partituras', icon: FileMusic },
    { id: 'grabacion', label: 'Grabación', icon: Mic },
    { id: 'ejercicios', label: 'Ejercicios', icon: Dumbbell },
  ];

  const jyhhActiveLesson = jyhhLessons.find((jyhhL) => jyhhL.id === 'lec-3') ?? jyhhLessons[0];

  return (
    <div className="flex flex-col gap-5">
      
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Aula musical interactiva
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Espacio de práctica con reproductor A–B, metrónomo de precisión, partituras interactivas y grabadora.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded bg-surface-panel border border-outline font-mono text-[12px] text-primary tabular-nums">
            Zampoña básica · Ciclo 2026-II
          </span>
        </div>
      </section>

      
      <nav aria-label="Herramientas del aula" className="flex flex-wrap items-center gap-1.5 border-b border-outline pb-2">
        {jyhhTabs.map((jyhhTab) => {
          const JyhhIcon = jyhhTab.icon;
          const jyhhActive = jyhhClassroomTab === jyhhTab.id;
          return (
            <button
              key={jyhhTab.id}
              type="button"
              onClick={() => jyhhSetClassroomTab(jyhhTab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                jyhhActive
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface hover:border-primary/60'
              }`}
            >
              <JyhhIcon className="w-4 h-4" />
              <span>{jyhhTab.label}</span>
            </button>
          );
        })}
      </nav>

      
      {jyhhClassroomTab === 'principal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 flex flex-col gap-5">
            
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
              <div className="flex flex-col gap-2">
                <span className="inline-flex w-fit px-2.5 py-0.5 rounded bg-primary-muted text-primary font-label text-[11px] font-semibold">
                  CONTINUAR LECCIÓN ACTUAL
                </span>
                <h3 className="font-display text-[22px] font-bold text-on-surface">
                  {jyhhActiveLesson?.title ?? '2.1 Diálogo rítmico Ira y Arca'}
                </h3>
                <p className="font-body text-[13px] text-on-surface-muted max-w-xl">
                  {jyhhActiveLesson?.description}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[12px] text-on-surface-muted">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    {jyhhActiveLesson?.durationMin ?? 25} min
                  </span>
                  <span>·</span>
                  <span>{jyhhActiveLesson?.moduleTitle}</span>
                </div>
              </div>
              <div className="flex flex-col gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => jyhhSetClassroomTab('partituras')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap"
                >
                  <FileMusic className="w-4 h-4" />
                  <span>Abrir partitura</span>
                </button>
                <button
                  type="button"
                  onClick={() => jyhhSetClassroomTab('reproductor')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Escuchar audio guía</span>
                </button>
              </div>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Mis cursos activos
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {jyhhCourses
                  .filter((jyhhC) => jyhhC.status === 'Activo')
                  .slice(0, 4)
                  .map((jyhhCourse) => (
                    <div
                      key={jyhhCourse.id}
                      className="p-4 rounded bg-surface border border-outline-subtle flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-label font-semibold">
                          <span className="text-primary">{jyhhCourse.instrument}</span>
                          <span className="font-mono text-on-surface-muted tabular-nums">
                            {jyhhCourse.progress}%
                          </span>
                        </div>
                        <h4 className="font-headline text-[15px] font-bold text-on-surface mt-1">
                          {jyhhCourse.title}
                        </h4>
                        <p className="font-body text-[12px] text-on-surface-muted">
                          {jyhhCourse.teacher}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-subtle">
                        <div className="flex-1 h-1.5 bg-surface-panel rounded-full overflow-hidden">
                          <div className="h-full bg-primary" style={{ width: `${jyhhCourse.progress}%` }} />
                        </div>
                        <button
                          type="button"
                          onClick={() => jyhhOpenCourseDetail(jyhhCourse.id)}
                          className="font-label text-[11px] font-semibold text-primary hover:underline shrink-0"
                        >
                          Ver curso
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </article>
          </div>

          
          <div className="lg:col-span-4 flex flex-col gap-5">
            
            <article className="bg-surface-panel border border-outline rounded-lg p-5 grid grid-cols-3 gap-3 text-center">
              <div className="p-2.5 rounded bg-surface border border-outline-subtle">
                <span className="font-headline text-[20px] font-bold text-primary tabular-nums block">
                  14
                </span>
                <span className="font-label text-[11px] text-on-surface-muted">Lecciones</span>
              </div>
              <div className="p-2.5 rounded bg-surface border border-outline-subtle">
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums block">
                  {jyhhRecordings.length}
                </span>
                <span className="font-label text-[11px] text-on-surface-muted">Tomas</span>
              </div>
              <div className="p-2.5 rounded bg-surface border border-outline-subtle">
                <span className="font-headline text-[20px] font-bold text-success tabular-nums block">
                  18.5
                </span>
                <span className="font-label text-[11px] text-on-surface-muted">Promedio</span>
              </div>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Lecciones pendientes
              </h3>
              <ul className="flex flex-col gap-2">
                {jyhhLessons
                  .filter((jyhhL) => !jyhhL.completed)
                  .map((jyhhL) => (
                    <li
                      key={jyhhL.id}
                      className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-label text-[12px] font-semibold text-on-surface truncate">
                          {jyhhL.title}
                        </p>
                        <span className="font-mono text-[11px] text-on-surface-muted">
                          {jyhhL.durationMin} min
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => jyhhSetClassroomTab('reproductor')}
                        className="p-1.5 rounded bg-surface-panel border border-outline text-primary hover:border-primary shrink-0"
                        aria-label="Practicar lección"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
              </ul>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Últimas prácticas grabadas
                </h3>
                <button
                  type="button"
                  onClick={() => jyhhSetClassroomTab('grabacion')}
                  className="font-label text-[11px] font-semibold text-primary hover:underline"
                >
                  Grabar nueva
                </button>
              </div>
              <ul className="divide-y divide-outline-subtle">
                {jyhhRecordings.slice(0, 3).map((jyhhR) => (
                  <li key={jyhhR.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-label text-[12px] font-semibold text-on-surface truncate">
                        {jyhhR.title}
                      </p>
                      <span className="font-mono text-[11px] text-on-surface-muted">
                        {jyhhR.duration} · {jyhhR.createdAt}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[10px] font-semibold shrink-0 ${
                        jyhhR.status === 'Enviada al docente'
                          ? 'bg-success-muted text-success'
                          : 'bg-surface border border-outline text-on-surface-muted'
                      }`}
                    >
                      {jyhhR.status}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      )}

      
      {jyhhClassroomTab === 'reproductor' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <article className="lg:col-span-8 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="font-label text-[11px] font-semibold text-primary uppercase tracking-wider">
                  PISTA ACTIVA EN ESTUDIO
                </span>
                <h3 className="font-display text-[22px] font-bold text-on-surface">
                  {JYHH_PRACTICE_TRACKS.find((jyhhT) => jyhhT.id === jyhhActiveTrackId)?.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => jyhhSetLoopAB((jyhhV) => !jyhhV)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border font-label text-[12px] font-semibold transition-colors ${
                  jyhhLoopAB
                    ? 'bg-primary-muted border-primary text-primary'
                    : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Repetir A–B {jyhhLoopAB ? '(00:08–00:24)' : ''}</span>
              </button>
            </div>

            
            <div className="p-4 rounded bg-surface border border-outline-subtle flex flex-col gap-3">
              <div className="h-24 flex items-end gap-1">
                {Array.from({ length: 48 }).map((_, jyhhI) => {
                  const jyhhPct = (jyhhTrackPosSec / jyhhCurrentTrackInfo.durationSec) * 48;
                  const jyhhPassed = jyhhI <= jyhhPct;
                  const jyhhHeight = 22 + ((jyhhI * 19) % 70);
                  const jyhhInLoop = jyhhLoopAB && jyhhI >= 4 && jyhhI <= 11;
                  return (
                    <button
                      key={jyhhI}
                      type="button"
                      aria-label={`Saltar a posición ${jyhhI}`}
                      onClick={() => jyhhSetTrackPosSec((jyhhI / 48) * jyhhCurrentTrackInfo.durationSec)}
                      className={`flex-1 rounded-t transition-all ${
                        jyhhPassed
                          ? 'bg-primary'
                          : jyhhInLoop
                          ? 'bg-primary/40'
                          : 'bg-surface-elevated hover:bg-on-surface-subtle'
                      }`}
                      style={{ height: `${jyhhHeight}%` }}
                    />
                  );
                })}
              </div>
              <div className="flex items-center justify-between font-mono text-[12px] text-on-surface-muted tabular-nums">
                <span>{jyhhFormatTime(jyhhTrackPosSec)}</span>
                <span>{jyhhFormatTime(jyhhCurrentTrackInfo.durationSec)}</span>
              </div>
            </div>

            
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => jyhhSetTrackPosSec((jyhhP) => Math.max(0, jyhhP - 5))}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] hover:border-primary"
                >
                  <RotateCcw className="w-4 h-4 inline mr-1" />
                  -5s
                </button>
                <button
                  type="button"
                  onClick={() => jyhhSetIsPlayingTrack((jyhhP) => !jyhhP)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
                >
                  {jyhhIsPlayingTrack ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{jyhhIsPlayingTrack ? 'Pausar' : 'Reproducir'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    jyhhSetTrackPosSec((jyhhP) => Math.min(jyhhCurrentTrackInfo.durationSec, jyhhP + 5))
                  }
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] hover:border-primary"
                >
                  +5s
                  <RotateCw className="w-4 h-4 inline ml-1" />
                </button>
              </div>

              
              <div className="flex items-center gap-1 bg-surface border border-outline rounded p-1">
                {[0.5, 0.75, 1, 1.25].map((jyhhSp) => (
                  <button
                    key={jyhhSp}
                    type="button"
                    onClick={() => jyhhSetPlaybackSpeed(jyhhSp)}
                    className={`px-2.5 py-1 rounded-sm font-mono text-[12px] font-semibold ${
                      jyhhPlaybackSpeed === jyhhSp
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {jyhhSp}x
                  </button>
                ))}
              </div>

              
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-primary" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={jyhhVolume}
                  onChange={(jyhhE) => {
                    const jyhhV = Number(jyhhE.target.value);
                    jyhhSetVolume(jyhhV);
                    jyhhSoundEngine.setVolume(jyhhV / 100);
                  }}
                  aria-label="Volumen de reproducción"
                  className="w-24 accent-[#F5C518]"
                />
                <span className="font-mono text-[11px] text-on-surface-muted w-8 tabular-nums">
                  {jyhhVolume}%
                </span>
              </div>
            </div>
          </article>

          
          <article className="lg:col-span-4 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Audios de práctica
            </h3>
            <div className="flex flex-col gap-2">
              {JYHH_PRACTICE_TRACKS.map((jyhhTr) => {
                const jyhhSelected = jyhhTr.id === jyhhActiveTrackId;
                return (
                  <button
                    key={jyhhTr.id}
                    type="button"
                    onClick={() => {
                      jyhhSetActiveTrackId(jyhhTr.id);
                      jyhhSetTrackPosSec(0);
                      jyhhSetIsPlayingTrack(true);
                    }}
                    className={`p-3 rounded border text-left transition-colors ${
                      jyhhSelected
                        ? 'bg-primary-muted/60 border-primary'
                        : 'bg-surface border-outline-subtle hover:border-primary/50'
                    }`}
                  >
                    <p className="font-label text-[13px] font-semibold text-on-surface">
                      {jyhhTr.title}
                    </p>
                    <span className="font-mono text-[11px] text-on-surface-muted">{jyhhTr.meta}</span>
                  </button>
                );
              })}
            </div>
          </article>
        </div>
      )}

      
      {jyhhClassroomTab === 'metronomo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <article className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col items-center gap-6">
            <div className="flex items-center justify-between w-full">
              <span className="font-label text-[12px] font-semibold text-primary uppercase tracking-wider">
                {jyhhTempoLabel}
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted">
                Compás {jyhhTimeSignature}
              </span>
            </div>

            
            <div className="flex flex-wrap items-center justify-center gap-3 py-2">
              {Array.from({ length: jyhhBeatsCount }).map((_, jyhhIdx) => {
                const jyhhBeatNum = jyhhIdx + 1;
                const jyhhIsActive = jyhhMetroRunning && jyhhCurrentBeat === jyhhBeatNum;
                const jyhhIsAccentBeat =
                  jyhhAccentMode === 'first'
                    ? jyhhBeatNum === 1
                    : jyhhAccentMode === 'one-three'
                    ? jyhhBeatNum === 1 || (jyhhBeatsCount >= 4 && jyhhBeatNum === 3)
                    : false;
                return (
                  <div
                    key={jyhhBeatNum}
                    className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center transition-all ${
                      jyhhIsActive
                        ? 'bg-primary border-primary text-on-primary scale-110 shadow-lg'
                        : jyhhIsAccentBeat
                        ? 'bg-surface border-primary/60 text-primary'
                        : 'bg-surface border-outline text-on-surface-muted'
                    }`}
                  >
                    <span className="font-mono text-[16px] font-bold tabular-nums">{jyhhBeatNum}</span>
                    {jyhhIsAccentBeat && (
                      <span className="text-[9px] font-label font-semibold uppercase">Fuerte</span>
                    )}
                  </div>
                );
              })}
            </div>

            
            <div className="flex flex-col items-center gap-3 w-full max-w-md">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => jyhhSetBpm((jyhhB) => Math.max(40, jyhhB - 1))}
                  className="w-10 h-10 rounded bg-surface border border-outline text-on-surface font-mono text-[18px] hover:border-primary"
                >
                  -
                </button>
                <div className="text-center w-32">
                  <span className="font-mono text-[44px] leading-none font-bold text-on-surface tabular-nums">
                    {jyhhBpm}
                  </span>
                  <span className="block font-label text-[11px] font-semibold text-on-surface-muted mt-1">
                    BPM
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => jyhhSetBpm((jyhhB) => Math.min(200, jyhhB + 1))}
                  className="w-10 h-10 rounded bg-surface border border-outline text-on-surface font-mono text-[18px] hover:border-primary"
                >
                  +
                </button>
              </div>

              <input
                type="range"
                min={40}
                max={200}
                value={jyhhBpm}
                onChange={(jyhhE) => jyhhSetBpm(Number(jyhhE.target.value))}
                aria-label="Tempo en BPM"
                className="w-full accent-[#F5C518]"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={jyhhHandleTapTempo}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary"
              >
                <Gauge className="w-4 h-4" />
                <span>Tap Tempo</span>
              </button>
              <button
                type="button"
                onClick={() => jyhhSetMetroRunning((jyhhR) => !jyhhR)}
                className={`inline-flex items-center gap-2 px-6 py-2.5 rounded font-label text-[13px] font-semibold ${
                  jyhhMetroRunning
                    ? 'bg-danger text-white'
                    : 'bg-primary text-on-primary hover:bg-primary-hover'
                }`}
              >
                {jyhhMetroRunning ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{jyhhMetroRunning ? 'Detener metrónomo' : 'Iniciar metrónomo'}</span>
              </button>
            </div>
          </article>

          
          <article className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-5">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Configuración métrica
            </h3>

            <div className="flex flex-col gap-2">
              <label className="font-label text-[12px] font-semibold text-on-surface-muted">
                Compás musical
              </label>
              <div className="grid grid-cols-4 gap-2">
                {(['2/4', '3/4', '4/4', '6/8'] as const).map((jyhhSig) => (
                  <button
                    key={jyhhSig}
                    type="button"
                    onClick={() => jyhhSetTimeSignature(jyhhSig)}
                    className={`py-2 rounded font-mono text-[13px] font-semibold border ${
                      jyhhTimeSignature === jyhhSig
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface border-outline text-on-surface hover:border-primary'
                    }`}
                  >
                    {jyhhSig}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="font-label text-[12px] font-semibold text-on-surface-muted">
                Patrón de acento
              </label>
              <select
                value={jyhhAccentMode}
                onChange={(jyhhE) => jyhhSetAccentMode(jyhhE.target.value as 'first' | 'one-three' | 'none')}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              >
                <option value="first">Primer tiempo fuerte</option>
                <option value="one-three">Acento en tiempos 1 y 3</option>
                <option value="none">Pulso uniforme (sin acento)</option>
              </select>
            </div>

            <div className="p-3.5 rounded bg-surface border border-outline-subtle flex flex-col gap-2">
              <span className="font-label text-[11px] font-semibold text-primary uppercase">
                Referencias rápidas de Puno
              </span>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'Sikuri Taquile (72)', val: 72, sig: '2/4' as const },
                  { label: 'Huayño (84)', val: 84, sig: '2/4' as const },
                  { label: 'Morenada (92)', val: 92, sig: '2/4' as const },
                  { label: 'Diablada (116)', val: 116, sig: '2/4' as const },
                ].map((jyhhPreset) => (
                  <button
                    key={jyhhPreset.label}
                    type="button"
                    onClick={() => {
                      jyhhSetBpm(jyhhPreset.val);
                      jyhhSetTimeSignature(jyhhPreset.sig);
                    }}
                    className="px-2.5 py-1 rounded bg-surface-panel border border-outline text-[11px] font-label text-on-surface hover:border-primary hover:text-primary"
                  >
                    {jyhhPreset.label}
                  </button>
                ))}
              </div>
            </div>
          </article>
        </div>
      )}

      
      {jyhhClassroomTab === 'partituras' && (
        <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-outline-subtle">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={jyhhSheetKey}
                onChange={(jyhhE) => {
                  jyhhSetPlayingSheet(false);
                  jyhhSetSheetKey(jyhhE.target.value as 'sikuri-taquile' | 'huayno-charango');
                }}
                aria-label="Seleccionar partitura"
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold focus:outline-none focus:border-primary"
              >
                <option value="sikuri-taquile">Sikuri de Taquile (Zampoña)</option>
                <option value="huayno-charango">Huayño en La menor (Charango)</option>
              </select>
              <span className="font-body text-[12px] text-on-surface-muted">
                {jyhhActiveSheet.subtitle} · {jyhhActiveSheet.timeSig} · {jyhhActiveSheet.tempo} BPM
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 bg-surface border border-outline rounded px-2 py-1">
                <button
                  type="button"
                  onClick={() => jyhhSetSheetZoom((jyhhZ) => Math.max(75, jyhhZ - 10))}
                  aria-label="Reducir zoom"
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="font-mono text-[12px] text-on-surface px-1 tabular-nums">
                  {jyhhSheetZoom}%
                </span>
                <button
                  type="button"
                  onClick={() => jyhhSetSheetZoom((jyhhZ) => Math.min(150, jyhhZ + 10))}
                  aria-label="Aumentar zoom"
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              <div className="inline-flex items-center gap-1 bg-surface border border-outline rounded px-2 py-1">
                <button
                  type="button"
                  onClick={() => jyhhSetSheetPage((jyhhP) => Math.max(1, jyhhP - 1))}
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-[12px] text-on-surface px-1 tabular-nums">
                  Página {jyhhSheetPage} / 3
                </span>
                <button
                  type="button"
                  onClick={() => jyhhSetSheetPage((jyhhP) => Math.min(3, jyhhP + 1))}
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => jyhhSetPlayingSheet((jyhhP) => !jyhhP)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
              >
                {jyhhPlayingSheet ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{jyhhPlayingSheet ? 'Detener lectura' : 'Reproducir partitura'}</span>
              </button>
            </div>
          </header>

          
          <div className="overflow-x-auto bg-surface border border-outline-subtle rounded p-5">
            <div style={{ transform: `scale(${jyhhSheetZoom / 100})`, transformOrigin: 'top left' }}>
              <h4 className="font-display text-[20px] font-bold text-on-surface text-center mb-1">
                {jyhhActiveSheet.title} — Página {jyhhSheetPage}
              </h4>
              <p className="font-mono text-[11px] text-on-surface-muted text-center mb-4">
                Haz clic en cualquier nota o compás para escuchar la afinación exacta
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {jyhhActiveSheet.measures.map((jyhhM) => {
                  const jyhhHighlighted = jyhhActiveMeasure === jyhhM.id;
                  return (
                    <div
                      key={jyhhM.id}
                      className={`rounded border p-3 transition-colors ${
                        jyhhHighlighted
                          ? 'bg-[#3D2F00]/60 border-primary'
                          : 'bg-surface-panel border-outline-subtle'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-[11px] font-semibold text-primary tabular-nums">
                          Compás {jyhhM.id}
                        </span>
                        <span className="font-mono text-[11px] text-on-surface-muted">
                          {jyhhActiveSheet.timeSig}
                        </span>
                      </div>
                      <svg viewBox="0 0 360 110" className="w-full h-auto">
                        {[32, 44, 56, 68, 80].map((jyhhLineY) => (
                          <line
                            key={jyhhLineY}
                            x1="12"
                            y1={jyhhLineY}
                            x2="348"
                            y2={jyhhLineY}
                            stroke="#444444"
                            strokeWidth="1"
                          />
                        ))}
                        <line x1="12" y1="32" x2="12" y2="80" stroke="#888888" strokeWidth="2" />
                        <line x1="348" y1="32" x2="348" y2="80" stroke="#888888" strokeWidth="2" />
                        <text x="20" y="64" fill="#F5C518" fontSize="22" fontFamily="serif">
                          𝄞
                        </text>

                        {jyhhM.notes.map((jyhhN, jyhhNIdx) => {
                          const jyhhX = 78 + jyhhNIdx * 68;
                          const jyhhIsCurrentNote = jyhhHighlighted && jyhhActiveNoteIdx === jyhhNIdx;
                          return (
                            <g
                              key={`${jyhhM.id}-${jyhhNIdx}`}
                              onClick={() =>
                                jyhhSoundEngine.playNote(
                                  jyhhN.freq,
                                  0.45,
                                  jyhhSheetKey === 'huayno-charango' ? 'charango' : 'zampona'
                                )
                              }
                              className="cursor-pointer"
                            >
                              <line
                                x1={jyhhX + 6}
                                y1={jyhhN.y}
                                x2={jyhhX + 6}
                                y2={jyhhN.y - 26}
                                stroke={jyhhIsCurrentNote ? '#F5C518' : '#E5E5E5'}
                                strokeWidth="1.8"
                              />
                              <ellipse
                                cx={jyhhX}
                                cy={jyhhN.y}
                                rx="7"
                                ry="5"
                                fill={jyhhIsCurrentNote ? '#F5C518' : '#FFFFFF'}
                              />
                              <text
                                x={jyhhX}
                                y="100"
                                textAnchor="middle"
                                fill={jyhhIsCurrentNote ? '#F5C518' : '#AAAAAA'}
                                fontSize="10"
                                fontFamily="Source Code Pro, monospace"
                              >
                                {jyhhN.label} ({jyhhN.row})
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </article>
      )}

      
      {jyhhClassroomTab === 'grabacion' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <article className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-headline text-[18px] font-bold text-on-surface">
                  Estudio de grabación de prácticas
                </h3>
                <p className="font-body text-[12px] text-on-surface-muted">
                  Graba tu interpretación con micrófono y envíala directamente al docente para evaluación.
                </p>
              </div>
              <span className="font-mono text-[22px] font-bold text-primary tabular-nums">
                {jyhhFormatTime(jyhhRecordSeconds)}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Título de la toma
              </label>
              <input
                type="text"
                value={jyhhRecordingTitle}
                onChange={(jyhhE) => jyhhSetRecordingTitle(jyhhE.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            
            <div className="p-4 rounded bg-surface border border-outline-subtle flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-label text-on-surface-muted">
                <span>Nivel de entrada de audio</span>
                <span className="font-mono tabular-nums">{jyhhIsRecording ? 'Grabando...' : 'Listo'}</span>
              </div>
              <div className="w-full h-3 bg-surface-panel rounded-full overflow-hidden border border-outline-subtle">
                <div
                  className={`h-full transition-all duration-150 ${
                    jyhhIsRecording ? 'bg-primary' : 'bg-surface-elevated'
                  }`}
                  style={{ width: `${jyhhMicLevel}%` }}
                />
              </div>
            </div>

            
            <div className="flex flex-wrap items-center gap-2.5">
              {!jyhhIsRecording ? (
                <button
                  type="button"
                  onClick={jyhhStartRecording}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
                >
                  <Mic className="w-4 h-4" />
                  <span>Comenzar grabación</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={jyhhStopRecording}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-danger text-white font-label text-[13px] font-semibold"
                >
                  <Square className="w-4 h-4" />
                  <span>Detener</span>
                </button>
              )}

              <button
                type="button"
                onClick={jyhhPlayCapturedTake}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary"
              >
                <Play className="w-4 h-4" />
                <span>Reproducir</span>
              </button>

              <button
                type="button"
                onClick={() => jyhhHandleSaveTake('Guardada')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary"
              >
                <Save className="w-4 h-4" />
                <span>Guardar práctica</span>
              </button>

              <button
                type="button"
                onClick={() => jyhhHandleSaveTake('Enviada al docente')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-success text-surface font-label text-[13px] font-semibold hover:opacity-90"
              >
                <Send className="w-4 h-4" />
                <span>Enviar al docente</span>
              </button>
            </div>
          </article>

          
          <article className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Historial de grabaciones ({jyhhRecordings.length})
            </h3>

            <div className="flex flex-col gap-2.5">
              {jyhhRecordings.map((jyhhRec) => (
                <div
                  key={jyhhRec.id}
                  className="p-3.5 rounded bg-surface border border-outline-subtle flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-label text-[13px] font-semibold text-on-surface">
                        {jyhhRec.title}
                      </p>
                      <span className="font-mono text-[11px] text-on-surface-muted">
                        {jyhhRec.duration} · {jyhhRec.createdAt}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[10px] font-semibold shrink-0 ${
                        jyhhRec.status === 'Enviada al docente'
                          ? 'bg-success-muted text-success'
                          : 'bg-surface-panel border border-outline text-on-surface-muted'
                      }`}
                    >
                      {jyhhRec.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        jyhhSetPlayingTakeId(jyhhRec.id);
                        if (jyhhRec.audioUrl) {
                          const jyhhA = new Audio(jyhhRec.audioUrl);
                          void jyhhA.play();
                        } else {
                          jyhhSoundEngine.playDemoForTimbre('zampona');
                        }
                        window.setTimeout(() => jyhhSetPlayingTakeId(null), 2400);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-panel border border-outline text-on-surface font-label text-[11px] font-semibold hover:border-primary hover:text-primary"
                    >
                      <Play className="w-3 h-3" />
                      <span>{jyhhPlayingTakeId === jyhhRec.id ? 'Reproduciendo...' : 'Escuchar'}</span>
                    </button>

                    {jyhhRec.status === 'Guardada' && (
                      <button
                        type="button"
                        onClick={() => jyhhSendRecordingToTeacher(jyhhRec.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-on-primary font-label text-[11px] font-semibold hover:bg-primary-hover"
                      >
                        <Send className="w-3 h-3" />
                        <span>Enviar al docente</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </article>
        </div>
      )}

      
      {jyhhClassroomTab === 'ejercicios' && (
        <div className="flex flex-col gap-4">
          <div className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center gap-3">
            <select
              value={jyhhExInstrumentFilter}
              onChange={(jyhhE) => jyhhSetExInstrumentFilter(jyhhE.target.value)}
              className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              <option value="Todos">Instrumento: Todos</option>
              <option value="Zampoña">Zampoña</option>
              <option value="Charango">Charango</option>
              <option value="Bombo">Bombo</option>
              <option value="Saxofón">Saxofón</option>
            </select>

            <select
              value={jyhhExLevelFilter}
              onChange={(jyhhE) => jyhhSetExLevelFilter(jyhhE.target.value)}
              className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              <option value="Todos">Nivel: Todos</option>
              <option value="Básico">Básico</option>
              <option value="Intermedio">Intermedio</option>
              <option value="Avanzado">Avanzado</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {jyhhFilteredExercises.map((jyhhEx) => (
              <article
                key={jyhhEx.id}
                className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-[11px] font-semibold text-primary">
                      {jyhhEx.instrument} · {jyhhEx.level}
                    </span>
                    <button
                      type="button"
                      onClick={() => jyhhCycleExerciseStatus(jyhhEx)}
                      title="Cambiar estado del ejercicio"
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded font-label text-[11px] font-semibold ${
                        jyhhEx.status === 'Completado'
                          ? 'bg-success-muted text-success'
                          : jyhhEx.status === 'En progreso'
                          ? 'bg-primary-muted text-primary'
                          : 'bg-surface border border-outline text-on-surface-muted'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{jyhhEx.status}</span>
                    </button>
                  </div>
                  <h3 className="font-headline text-[16px] font-bold text-on-surface">
                    {jyhhEx.title}
                  </h3>
                  <p className="font-body text-[13px] text-on-surface-muted">{jyhhEx.description}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-outline-subtle">
                  <span className="font-mono text-[11px] text-on-surface-muted">{jyhhEx.material}</span>
                  <button
                    type="button"
                    onClick={() => jyhhSetClassroomTab(jyhhEx.targetTab)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Practicar</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
