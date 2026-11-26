// Puno MusicLab · Autor: JYHH · 2026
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
import { useMusicLab } from '../store/useMusicLabStore';
import { soundEngine, TRACK_MELODIES } from '../audio/soundEngine';
import { ClassroomTab, ExerciseItem } from '../types/musiclab';

const PRACTICE_TRACKS = [
  { id: 'sikuri-taquile', title: 'Sikuri de Taquile — Melodía guía', meta: 'Zampoña · 72 BPM · 02:45' },
  { id: 'solo-arca', title: 'Solo pista Arca (para practicar Ira)', meta: 'Zampoña · 72 BPM · 02:45' },
  { id: 'huayno-charango', title: 'Rasgueo de huayño en La menor', meta: 'Charango · 84 BPM · 01:50' },
  { id: 'bombo-andino', title: 'Base rítmica de bombo andino', meta: 'Percusión · 90 BPM · 03:10' },
];

const SHEET_PIECES: Record<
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

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const ClassroomView: React.FC = () => {
  const {
    classroomTab,
    setClassroomTab,
    courses,
    lessons,
    recordings,
    exercises,
    selectedTrackId,
    addRecording,
    sendRecordingToTeacher,
    updateExerciseStatus,
    openCourseDetail,
    showToast,
  } = useMusicLab();

  // ---------------- REPRODUCTOR STATE ----------------
  const [activeTrackId, setActiveTrackId] = useState(selectedTrackId || 'sikuri-taquile');
  const [isPlayingTrack, setIsPlayingTrack] = useState(false);
  const [trackPosSec, setTrackPosSec] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [loopAB, setLoopAB] = useState(false);
  const [volume, setVolume] = useState(() => Math.round(soundEngine.getVolume() * 100));
  const trackStepRef = useRef(0);

  useEffect(() => {
    if (selectedTrackId) {
      setActiveTrackId(selectedTrackId);
      setTrackPosSec(0);
    }
  }, [selectedTrackId]);

  const currentTrackInfo = TRACK_MELODIES[activeTrackId] ?? TRACK_MELODIES['sikuri-taquile'];

  useEffect(() => {
    if (!isPlayingTrack) return;
    const stepMs = Math.round(((60 / currentTrackInfo.baseBpm) * 1000) / 2 / playbackSpeed);
    const id = window.setInterval(() => {
      const notes = currentTrackInfo.notes;
      const freq = notes[trackStepRef.current % notes.length];
      if (freq > 0) {
        soundEngine.playNote(freq, (stepMs / 1000) * 0.9, currentTrackInfo.timbre);
      }
      trackStepRef.current += 1;
      setTrackPosSec((prev) => {
        const next = prev + stepMs / 1000;
        if (loopAB && next >= 24) return 8;
        if (next >= currentTrackInfo.durationSec) {
          setIsPlayingTrack(false);
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [isPlayingTrack, activeTrackId, playbackSpeed, loopAB, currentTrackInfo]);

  // Stop audio when switching away from tab
  useEffect(() => {
    return () => {
      soundEngine.stopSequence();
    };
  }, []);

  // ---------------- METRONOMO STATE ----------------
  const [bpm, setBpm] = useState(72);
  const [metroRunning, setMetroRunning] = useState(false);
  const [timeSignature, setTimeSignature] = useState<'2/4' | '3/4' | '4/4' | '6/8'>('2/4');
  const [accentMode, setAccentMode] = useState<'first' | 'one-three' | 'none'>('first');
  const [currentBeat, setCurrentBeat] = useState(0);
  const tapTimesRef = useRef<number[]>([]);

  const beatsCount = useMemo(() => {
    if (timeSignature === '2/4') return 2;
    if (timeSignature === '3/4') return 3;
    if (timeSignature === '6/8') return 6;
    return 4;
  }, [timeSignature]);

  useEffect(() => {
    if (!metroRunning) {
      setCurrentBeat(0);
      return;
    }
    let beatIdx = 0;
    const trigger = () => {
      const isAcc =
        accentMode === 'first'
          ? beatIdx === 0
          : accentMode === 'one-three'
          ? beatIdx === 0 || (beatsCount >= 4 && beatIdx === 2)
          : false;
      soundEngine.playMetronomeClick(isAcc);
      setCurrentBeat(beatIdx + 1);
      beatIdx = (beatIdx + 1) % beatsCount;
    };
    trigger();
    const intervalMs = Math.round((60 / bpm) * 1000);
    const id = window.setInterval(trigger, intervalMs);
    return () => window.clearInterval(id);
  }, [metroRunning, bpm, beatsCount, accentMode]);

  const handleTapTempo = () => {
    const now = Date.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      const diffs = recent.slice(1).map((t, i) => t - recent[i]);
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const calcBpm = Math.max(40, Math.min(200, Math.round(60000 / avg)));
      setBpm(calcBpm);
    }
  };

  const tempoLabel =
    bpm < 66 ? 'Largo / Adagio' : bpm < 92 ? 'Andante (Sikuri)' : bpm < 120 ? 'Moderato (Huayño)' : 'Allegro';

  // ---------------- PARTITURAS STATE ----------------
  const [sheetKey, setSheetKey] = useState<'sikuri-taquile' | 'huayno-charango'>('sikuri-taquile');
  const [sheetZoom, setSheetZoom] = useState(100);
  const [sheetPage, setSheetPage] = useState(1);
  const [playingSheet, setPlayingSheet] = useState(false);
  const [activeMeasure, setActiveMeasure] = useState<number | null>(null);
  const [activeNoteIdx, setActiveNoteIdx] = useState<number | null>(null);

  const activeSheet = SHEET_PIECES[sheetKey];

  useEffect(() => {
    if (!playingSheet) {
      setActiveMeasure(null);
      setActiveNoteIdx(null);
      return;
    }
    const flatNotes = activeSheet.measures.flatMap((m) =>
      m.notes.map((n, idx) => ({ measureId: m.id, idx, freq: n.freq }))
    );
    let pointer = 0;
    const stepMs = Math.round(((60 / activeSheet.tempo) * 1000) / 2);
    const tick = () => {
      const item = flatNotes[pointer % flatNotes.length];
      setActiveMeasure(item.measureId);
      setActiveNoteIdx(item.idx);
      soundEngine.playNote(item.freq, (stepMs / 1000) * 0.9, sheetKey === 'huayno-charango' ? 'charango' : 'zampona');
      pointer += 1;
      if (pointer >= flatNotes.length) {
        window.setTimeout(() => setPlayingSheet(false), stepMs);
      }
    };
    tick();
    const id = window.setInterval(tick, stepMs);
    return () => window.clearInterval(id);
  }, [playingSheet, activeSheet, sheetKey]);

  // ---------------- GRABACION STATE ----------------
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(12);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [recordingTitle, setRecordingTitle] = useState('Toma 5 · Sikuri de Taquile');
  const [playingTakeId, setPlayingTakeId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
      setMicLevel(Math.floor(28 + Math.random() * 62));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const startRecording = async () => {
    setRecordedBlobUrl(null);
    setRecordSeconds(0);
    setIsRecording(true);
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micStreamRef.current = stream;
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
          const url = URL.createObjectURL(blob);
          setRecordedBlobUrl(url);
        };
        recorder.start();
        mediaRecorderRef.current = recorder;
      }
    } catch {
      showToast('Micrófono no detectado en el navegador; usando captura de estudio simulada.');
    }
  };

  const stopRecording = () => {
    setIsRecording(false);
    setMicLevel(10);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (!recordedBlobUrl) {
      showToast(`Grabación detenida (${formatTime(recordSeconds)}). Lista para guardar o enviar.`);
    }
  };

  const playCapturedTake = () => {
    if (recordedBlobUrl) {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
      const audio = new Audio(recordedBlobUrl);
      audioPreviewRef.current = audio;
      void audio.play();
    } else {
      soundEngine.playDemoForTimbre('zampona');
    }
  };

  const handleSaveTake = (status: 'Guardada' | 'Enviada al docente') => {
    if (recordSeconds === 0 && !recordedBlobUrl) {
      showToast('Graba una toma antes de guardar o enviar.');
      return;
    }
    addRecording({
      title: recordingTitle.trim() || `Toma · ${formatTime(recordSeconds)}`,
      status,
      duration: formatTime(Math.max(1, recordSeconds)),
      createdAt: 'Ahora mismo',
      audioUrl: recordedBlobUrl ?? undefined,
    });
    setRecordSeconds(0);
    setRecordedBlobUrl(null);
  };

  // ---------------- EJERCICIOS STATE ----------------
  const [exInstrumentFilter, setExInstrumentFilter] = useState('Todos');
  const [exLevelFilter, setExLevelFilter] = useState('Todos');

  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      if (exInstrumentFilter !== 'Todos' && ex.instrument !== exInstrumentFilter) return false;
      if (exLevelFilter !== 'Todos' && ex.level !== exLevelFilter) return false;
      return true;
    });
  }, [exercises, exInstrumentFilter, exLevelFilter]);

  const cycleExerciseStatus = (ex: ExerciseItem) => {
    const next: ExerciseItem['status'] =
      ex.status === 'Pendiente'
        ? 'En progreso'
        : ex.status === 'En progreso'
        ? 'Completado'
        : 'Pendiente';
    updateExerciseStatus(ex.id, next);
  };

  const tabs: Array<{ id: ClassroomTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'principal', label: 'Aula principal', icon: BookOpen },
    { id: 'reproductor', label: 'Reproductor', icon: Music },
    { id: 'metronomo', label: 'Metrónomo', icon: Timer },
    { id: 'partituras', label: 'Partituras', icon: FileMusic },
    { id: 'grabacion', label: 'Grabación', icon: Mic },
    { id: 'ejercicios', label: 'Ejercicios', icon: Dumbbell },
  ];

  const activeLesson = lessons.find((l) => l.id === 'lec-3') ?? lessons[0];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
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

      {/* 6-Tab Sub-Navigation */}
      <nav aria-label="Herramientas del aula" className="flex flex-wrap items-center gap-1.5 border-b border-outline pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = classroomTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setClassroomTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface hover:border-primary/60'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* TAB 1: AULA PRINCIPAL */}
      {classroomTab === 'principal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 flex flex-col gap-5">
            {/* Continuar lección */}
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
              <div className="flex flex-col gap-2">
                <span className="inline-flex w-fit px-2.5 py-0.5 rounded bg-primary-muted text-primary font-label text-[11px] font-semibold">
                  CONTINUAR LECCIÓN ACTUAL
                </span>
                <h3 className="font-display text-[22px] font-bold text-on-surface">
                  {activeLesson?.title ?? '2.1 Diálogo rítmico Ira y Arca'}
                </h3>
                <p className="font-body text-[13px] text-on-surface-muted max-w-xl">
                  {activeLesson?.description}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[12px] text-on-surface-muted">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    {activeLesson?.durationMin ?? 25} min
                  </span>
                  <span>·</span>
                  <span>{activeLesson?.moduleTitle}</span>
                </div>
              </div>
              <div className="flex flex-col gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setClassroomTab('partituras')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap"
                >
                  <FileMusic className="w-4 h-4" />
                  <span>Abrir partitura</span>
                </button>
                <button
                  type="button"
                  onClick={() => setClassroomTab('reproductor')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Escuchar audio guía</span>
                </button>
              </div>
            </article>

            {/* Mis cursos activos */}
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Mis cursos activos
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {courses
                  .filter((c) => c.status === 'Activo')
                  .slice(0, 4)
                  .map((course) => (
                    <div
                      key={course.id}
                      className="p-4 rounded bg-surface border border-outline-subtle flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-label font-semibold">
                          <span className="text-primary">{course.instrument}</span>
                          <span className="font-mono text-on-surface-muted tabular-nums">
                            {course.progress}%
                          </span>
                        </div>
                        <h4 className="font-headline text-[15px] font-bold text-on-surface mt-1">
                          {course.title}
                        </h4>
                        <p className="font-body text-[12px] text-on-surface-muted">
                          {course.teacher}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-subtle">
                        <div className="flex-1 h-1.5 bg-surface-panel rounded-full overflow-hidden">
                          <div className="h-full bg-primary" style={{ width: `${course.progress}%` }} />
                        </div>
                        <button
                          type="button"
                          onClick={() => openCourseDetail(course.id)}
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

          {/* Right 4 Cols */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            {/* 3-Stat Progress Summary */}
            <article className="bg-surface-panel border border-outline rounded-lg p-5 grid grid-cols-3 gap-3 text-center">
              <div className="p-2.5 rounded bg-surface border border-outline-subtle">
                <span className="font-headline text-[20px] font-bold text-primary tabular-nums block">
                  14
                </span>
                <span className="font-label text-[11px] text-on-surface-muted">Lecciones</span>
              </div>
              <div className="p-2.5 rounded bg-surface border border-outline-subtle">
                <span className="font-headline text-[20px] font-bold text-on-surface tabular-nums block">
                  {recordings.length}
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

            {/* Lecciones pendientes */}
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Lecciones pendientes
              </h3>
              <ul className="flex flex-col gap-2">
                {lessons
                  .filter((l) => !l.completed)
                  .map((l) => (
                    <li
                      key={l.id}
                      className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-label text-[12px] font-semibold text-on-surface truncate">
                          {l.title}
                        </p>
                        <span className="font-mono text-[11px] text-on-surface-muted">
                          {l.durationMin} min
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setClassroomTab('reproductor')}
                        className="p-1.5 rounded bg-surface-panel border border-outline text-primary hover:border-primary shrink-0"
                        aria-label="Practicar lección"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
              </ul>
            </article>

            {/* Últimas prácticas */}
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Últimas prácticas grabadas
                </h3>
                <button
                  type="button"
                  onClick={() => setClassroomTab('grabacion')}
                  className="font-label text-[11px] font-semibold text-primary hover:underline"
                >
                  Grabar nueva
                </button>
              </div>
              <ul className="divide-y divide-outline-subtle">
                {recordings.slice(0, 3).map((r) => (
                  <li key={r.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-label text-[12px] font-semibold text-on-surface truncate">
                        {r.title}
                      </p>
                      <span className="font-mono text-[11px] text-on-surface-muted">
                        {r.duration} · {r.createdAt}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[10px] font-semibold shrink-0 ${
                        r.status === 'Enviada al docente'
                          ? 'bg-success-muted text-success'
                          : 'bg-surface border border-outline text-on-surface-muted'
                      }`}
                    >
                      {r.status}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      )}

      {/* TAB 2: REPRODUCTOR MUSICAL */}
      {classroomTab === 'reproductor' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <article className="lg:col-span-8 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="font-label text-[11px] font-semibold text-primary uppercase tracking-wider">
                  PISTA ACTIVA EN ESTUDIO
                </span>
                <h3 className="font-display text-[22px] font-bold text-on-surface">
                  {PRACTICE_TRACKS.find((t) => t.id === activeTrackId)?.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLoopAB((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border font-label text-[12px] font-semibold transition-colors ${
                  loopAB
                    ? 'bg-primary-muted border-primary text-primary'
                    : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Repetir A–B {loopAB ? '(00:08–00:24)' : ''}</span>
              </button>
            </div>

            {/* Waveform Visualizer */}
            <div className="p-4 rounded bg-surface border border-outline-subtle flex flex-col gap-3">
              <div className="h-24 flex items-end gap-1">
                {Array.from({ length: 48 }).map((_, i) => {
                  const pct = (trackPosSec / currentTrackInfo.durationSec) * 48;
                  const passed = i <= pct;
                  const height = 22 + ((i * 19) % 70);
                  const inLoop = loopAB && i >= 4 && i <= 11;
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Saltar a posición ${i}`}
                      onClick={() => setTrackPosSec((i / 48) * currentTrackInfo.durationSec)}
                      className={`flex-1 rounded-t transition-all ${
                        passed
                          ? 'bg-primary'
                          : inLoop
                          ? 'bg-primary/40'
                          : 'bg-surface-elevated hover:bg-on-surface-subtle'
                      }`}
                      style={{ height: `${height}%` }}
                    />
                  );
                })}
              </div>
              <div className="flex items-center justify-between font-mono text-[12px] text-on-surface-muted tabular-nums">
                <span>{formatTime(trackPosSec)}</span>
                <span>{formatTime(currentTrackInfo.durationSec)}</span>
              </div>
            </div>

            {/* Transport & Speed Controls */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTrackPosSec((p) => Math.max(0, p - 5))}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] hover:border-primary"
                >
                  <RotateCcw className="w-4 h-4 inline mr-1" />
                  -5s
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlayingTrack((p) => !p)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
                >
                  {isPlayingTrack ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlayingTrack ? 'Pausar' : 'Reproducir'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTrackPosSec((p) => Math.min(currentTrackInfo.durationSec, p + 5))
                  }
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px] hover:border-primary"
                >
                  +5s
                  <RotateCw className="w-4 h-4 inline ml-1" />
                </button>
              </div>

              {/* Speed */}
              <div className="flex items-center gap-1 bg-surface border border-outline rounded p-1">
                {[0.5, 0.75, 1, 1.25].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setPlaybackSpeed(sp)}
                    className={`px-2.5 py-1 rounded-sm font-mono text-[12px] font-semibold ${
                      playbackSpeed === sp
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>

              {/* Volume */}
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-primary" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    soundEngine.setVolume(v / 100);
                  }}
                  aria-label="Volumen de reproducción"
                  className="w-24 accent-[#F5C518]"
                />
                <span className="font-mono text-[11px] text-on-surface-muted w-8 tabular-nums">
                  {volume}%
                </span>
              </div>
            </div>
          </article>

          {/* Playlist */}
          <article className="lg:col-span-4 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Audios de práctica
            </h3>
            <div className="flex flex-col gap-2">
              {PRACTICE_TRACKS.map((tr) => {
                const selected = tr.id === activeTrackId;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      setActiveTrackId(tr.id);
                      setTrackPosSec(0);
                      setIsPlayingTrack(true);
                    }}
                    className={`p-3 rounded border text-left transition-colors ${
                      selected
                        ? 'bg-primary-muted/60 border-primary'
                        : 'bg-surface border-outline-subtle hover:border-primary/50'
                    }`}
                  >
                    <p className="font-label text-[13px] font-semibold text-on-surface">
                      {tr.title}
                    </p>
                    <span className="font-mono text-[11px] text-on-surface-muted">{tr.meta}</span>
                  </button>
                );
              })}
            </div>
          </article>
        </div>
      )}

      {/* TAB 3: METRONOMO */}
      {classroomTab === 'metronomo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <article className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col items-center gap-6">
            <div className="flex items-center justify-between w-full">
              <span className="font-label text-[12px] font-semibold text-primary uppercase tracking-wider">
                {tempoLabel}
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted">
                Compás {timeSignature}
              </span>
            </div>

            {/* Visual Beat Circles */}
            <div className="flex flex-wrap items-center justify-center gap-3 py-2">
              {Array.from({ length: beatsCount }).map((_, idx) => {
                const beatNum = idx + 1;
                const isActive = metroRunning && currentBeat === beatNum;
                const isAccentBeat =
                  accentMode === 'first'
                    ? beatNum === 1
                    : accentMode === 'one-three'
                    ? beatNum === 1 || (beatsCount >= 4 && beatNum === 3)
                    : false;
                return (
                  <div
                    key={beatNum}
                    className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center transition-all ${
                      isActive
                        ? 'bg-primary border-primary text-on-primary scale-110 shadow-lg'
                        : isAccentBeat
                        ? 'bg-surface border-primary/60 text-primary'
                        : 'bg-surface border-outline text-on-surface-muted'
                    }`}
                  >
                    <span className="font-mono text-[16px] font-bold tabular-nums">{beatNum}</span>
                    {isAccentBeat && (
                      <span className="text-[9px] font-label font-semibold uppercase">Fuerte</span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* BPM Display & Slider */}
            <div className="flex flex-col items-center gap-3 w-full max-w-md">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setBpm((b) => Math.max(40, b - 1))}
                  className="w-10 h-10 rounded bg-surface border border-outline text-on-surface font-mono text-[18px] hover:border-primary"
                >
                  -
                </button>
                <div className="text-center w-32">
                  <span className="font-mono text-[44px] leading-none font-bold text-on-surface tabular-nums">
                    {bpm}
                  </span>
                  <span className="block font-label text-[11px] font-semibold text-on-surface-muted mt-1">
                    BPM
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setBpm((b) => Math.min(200, b + 1))}
                  className="w-10 h-10 rounded bg-surface border border-outline text-on-surface font-mono text-[18px] hover:border-primary"
                >
                  +
                </button>
              </div>

              <input
                type="range"
                min={40}
                max={200}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                aria-label="Tempo en BPM"
                className="w-full accent-[#F5C518]"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTapTempo}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary"
              >
                <Gauge className="w-4 h-4" />
                <span>Tap Tempo</span>
              </button>
              <button
                type="button"
                onClick={() => setMetroRunning((r) => !r)}
                className={`inline-flex items-center gap-2 px-6 py-2.5 rounded font-label text-[13px] font-semibold ${
                  metroRunning
                    ? 'bg-danger text-white'
                    : 'bg-primary text-on-primary hover:bg-primary-hover'
                }`}
              >
                {metroRunning ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{metroRunning ? 'Detener metrónomo' : 'Iniciar metrónomo'}</span>
              </button>
            </div>
          </article>

          {/* Config */}
          <article className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-5">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Configuración métrica
            </h3>

            <div className="flex flex-col gap-2">
              <label className="font-label text-[12px] font-semibold text-on-surface-muted">
                Compás musical
              </label>
              <div className="grid grid-cols-4 gap-2">
                {(['2/4', '3/4', '4/4', '6/8'] as const).map((sig) => (
                  <button
                    key={sig}
                    type="button"
                    onClick={() => setTimeSignature(sig)}
                    className={`py-2 rounded font-mono text-[13px] font-semibold border ${
                      timeSignature === sig
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface border-outline text-on-surface hover:border-primary'
                    }`}
                  >
                    {sig}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="font-label text-[12px] font-semibold text-on-surface-muted">
                Patrón de acento
              </label>
              <select
                value={accentMode}
                onChange={(e) => setAccentMode(e.target.value as 'first' | 'one-three' | 'none')}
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
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBpm(preset.val);
                      setTimeSignature(preset.sig);
                    }}
                    className="px-2.5 py-1 rounded bg-surface-panel border border-outline text-[11px] font-label text-on-surface hover:border-primary hover:text-primary"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </article>
        </div>
      )}

      {/* TAB 4: VISUALIZADOR DE PARTITURAS */}
      {classroomTab === 'partituras' && (
        <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-outline-subtle">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={sheetKey}
                onChange={(e) => {
                  setPlayingSheet(false);
                  setSheetKey(e.target.value as 'sikuri-taquile' | 'huayno-charango');
                }}
                aria-label="Seleccionar partitura"
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold focus:outline-none focus:border-primary"
              >
                <option value="sikuri-taquile">Sikuri de Taquile (Zampoña)</option>
                <option value="huayno-charango">Huayño en La menor (Charango)</option>
              </select>
              <span className="font-body text-[12px] text-on-surface-muted">
                {activeSheet.subtitle} · {activeSheet.timeSig} · {activeSheet.tempo} BPM
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 bg-surface border border-outline rounded px-2 py-1">
                <button
                  type="button"
                  onClick={() => setSheetZoom((z) => Math.max(75, z - 10))}
                  aria-label="Reducir zoom"
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="font-mono text-[12px] text-on-surface px-1 tabular-nums">
                  {sheetZoom}%
                </span>
                <button
                  type="button"
                  onClick={() => setSheetZoom((z) => Math.min(150, z + 10))}
                  aria-label="Aumentar zoom"
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              <div className="inline-flex items-center gap-1 bg-surface border border-outline rounded px-2 py-1">
                <button
                  type="button"
                  onClick={() => setSheetPage((p) => Math.max(1, p - 1))}
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-[12px] text-on-surface px-1 tabular-nums">
                  Página {sheetPage} / 3
                </span>
                <button
                  type="button"
                  onClick={() => setSheetPage((p) => Math.min(3, p + 1))}
                  className="p-1 text-on-surface-muted hover:text-primary"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPlayingSheet((p) => !p)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
              >
                {playingSheet ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{playingSheet ? 'Detener lectura' : 'Reproducir partitura'}</span>
              </button>
            </div>
          </header>

          {/* Interactive SVG Musical Staves */}
          <div className="overflow-x-auto bg-surface border border-outline-subtle rounded p-5">
            <div style={{ transform: `scale(${sheetZoom / 100})`, transformOrigin: 'top left' }}>
              <h4 className="font-display text-[20px] font-bold text-on-surface text-center mb-1">
                {activeSheet.title} — Página {sheetPage}
              </h4>
              <p className="font-mono text-[11px] text-on-surface-muted text-center mb-4">
                Haz clic en cualquier nota o compás para escuchar la afinación exacta
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeSheet.measures.map((m) => {
                  const highlighted = activeMeasure === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`rounded border p-3 transition-colors ${
                        highlighted
                          ? 'bg-[#3D2F00]/60 border-primary'
                          : 'bg-surface-panel border-outline-subtle'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-[11px] font-semibold text-primary tabular-nums">
                          Compás {m.id}
                        </span>
                        <span className="font-mono text-[11px] text-on-surface-muted">
                          {activeSheet.timeSig}
                        </span>
                      </div>
                      <svg viewBox="0 0 360 110" className="w-full h-auto">
                        {[32, 44, 56, 68, 80].map((lineY) => (
                          <line
                            key={lineY}
                            x1="12"
                            y1={lineY}
                            x2="348"
                            y2={lineY}
                            stroke="#444444"
                            strokeWidth="1"
                          />
                        ))}
                        <line x1="12" y1="32" x2="12" y2="80" stroke="#888888" strokeWidth="2" />
                        <line x1="348" y1="32" x2="348" y2="80" stroke="#888888" strokeWidth="2" />
                        <text x="20" y="64" fill="#F5C518" fontSize="22" fontFamily="serif">
                          𝄞
                        </text>

                        {m.notes.map((n, nIdx) => {
                          const x = 78 + nIdx * 68;
                          const isCurrentNote = highlighted && activeNoteIdx === nIdx;
                          return (
                            <g
                              key={`${m.id}-${nIdx}`}
                              onClick={() =>
                                soundEngine.playNote(
                                  n.freq,
                                  0.45,
                                  sheetKey === 'huayno-charango' ? 'charango' : 'zampona'
                                )
                              }
                              className="cursor-pointer"
                            >
                              <line
                                x1={x + 6}
                                y1={n.y}
                                x2={x + 6}
                                y2={n.y - 26}
                                stroke={isCurrentNote ? '#F5C518' : '#E5E5E5'}
                                strokeWidth="1.8"
                              />
                              <ellipse
                                cx={x}
                                cy={n.y}
                                rx="7"
                                ry="5"
                                fill={isCurrentNote ? '#F5C518' : '#FFFFFF'}
                              />
                              <text
                                x={x}
                                y="100"
                                textAnchor="middle"
                                fill={isCurrentNote ? '#F5C518' : '#AAAAAA'}
                                fontSize="10"
                                fontFamily="Source Code Pro, monospace"
                              >
                                {n.label} ({n.row})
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

      {/* TAB 5: GRABACION DE PRACTICAS */}
      {classroomTab === 'grabacion' && (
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
                {formatTime(recordSeconds)}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Título de la toma
              </label>
              <input
                type="text"
                value={recordingTitle}
                onChange={(e) => setRecordingTitle(e.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            {/* Live Audio Input Meter */}
            <div className="p-4 rounded bg-surface border border-outline-subtle flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-label text-on-surface-muted">
                <span>Nivel de entrada de audio</span>
                <span className="font-mono tabular-nums">{isRecording ? 'Grabando...' : 'Listo'}</span>
              </div>
              <div className="w-full h-3 bg-surface-panel rounded-full overflow-hidden border border-outline-subtle">
                <div
                  className={`h-full transition-all duration-150 ${
                    isRecording ? 'bg-primary' : 'bg-surface-elevated'
                  }`}
                  style={{ width: `${micLevel}%` }}
                />
              </div>
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
                >
                  <Mic className="w-4 h-4" />
                  <span>Comenzar grabación</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-danger text-white font-label text-[13px] font-semibold"
                >
                  <Square className="w-4 h-4" />
                  <span>Detener</span>
                </button>
              )}

              <button
                type="button"
                onClick={playCapturedTake}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary"
              >
                <Play className="w-4 h-4" />
                <span>Reproducir</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveTake('Guardada')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded bg-surface border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary"
              >
                <Save className="w-4 h-4" />
                <span>Guardar práctica</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveTake('Enviada al docente')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-success text-surface font-label text-[13px] font-semibold hover:opacity-90"
              >
                <Send className="w-4 h-4" />
                <span>Enviar al docente</span>
              </button>
            </div>
          </article>

          {/* Historial de grabaciones */}
          <article className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Historial de grabaciones ({recordings.length})
            </h3>

            <div className="flex flex-col gap-2.5">
              {recordings.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3.5 rounded bg-surface border border-outline-subtle flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-label text-[13px] font-semibold text-on-surface">
                        {rec.title}
                      </p>
                      <span className="font-mono text-[11px] text-on-surface-muted">
                        {rec.duration} · {rec.createdAt}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[10px] font-semibold shrink-0 ${
                        rec.status === 'Enviada al docente'
                          ? 'bg-success-muted text-success'
                          : 'bg-surface-panel border border-outline text-on-surface-muted'
                      }`}
                    >
                      {rec.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPlayingTakeId(rec.id);
                        if (rec.audioUrl) {
                          const a = new Audio(rec.audioUrl);
                          void a.play();
                        } else {
                          soundEngine.playDemoForTimbre('zampona');
                        }
                        window.setTimeout(() => setPlayingTakeId(null), 2400);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-panel border border-outline text-on-surface font-label text-[11px] font-semibold hover:border-primary hover:text-primary"
                    >
                      <Play className="w-3 h-3" />
                      <span>{playingTakeId === rec.id ? 'Reproduciendo...' : 'Escuchar'}</span>
                    </button>

                    {rec.status === 'Guardada' && (
                      <button
                        type="button"
                        onClick={() => sendRecordingToTeacher(rec.id)}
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

      {/* TAB 6: EJERCICIOS MUSICALES */}
      {classroomTab === 'ejercicios' && (
        <div className="flex flex-col gap-4">
          <div className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center gap-3">
            <select
              value={exInstrumentFilter}
              onChange={(e) => setExInstrumentFilter(e.target.value)}
              className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              <option value="Todos">Instrumento: Todos</option>
              <option value="Zampoña">Zampoña</option>
              <option value="Charango">Charango</option>
              <option value="Bombo">Bombo</option>
              <option value="Saxofón">Saxofón</option>
            </select>

            <select
              value={exLevelFilter}
              onChange={(e) => setExLevelFilter(e.target.value)}
              className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              <option value="Todos">Nivel: Todos</option>
              <option value="Básico">Básico</option>
              <option value="Intermedio">Intermedio</option>
              <option value="Avanzado">Avanzado</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredExercises.map((ex) => (
              <article
                key={ex.id}
                className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-[11px] font-semibold text-primary">
                      {ex.instrument} · {ex.level}
                    </span>
                    <button
                      type="button"
                      onClick={() => cycleExerciseStatus(ex)}
                      title="Cambiar estado del ejercicio"
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded font-label text-[11px] font-semibold ${
                        ex.status === 'Completado'
                          ? 'bg-success-muted text-success'
                          : ex.status === 'En progreso'
                          ? 'bg-primary-muted text-primary'
                          : 'bg-surface border border-outline text-on-surface-muted'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{ex.status}</span>
                    </button>
                  </div>
                  <h3 className="font-headline text-[16px] font-bold text-on-surface">
                    {ex.title}
                  </h3>
                  <p className="font-body text-[13px] text-on-surface-muted">{ex.description}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-outline-subtle">
                  <span className="font-mono text-[11px] text-on-surface-muted">{ex.material}</span>
                  <button
                    type="button"
                    onClick={() => setClassroomTab(ex.targetTab)}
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
