// Puno MusicLab · Autor: JYHH · 2026
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileAudio,
  Video,
  FileMusic,
  FileText,
  Image as ImageIcon,
  Play,
  Pause,
  RotateCcw,
  Star,
  Search,
  CheckCircle2,
  FolderOpen,
  Upload,
  Plus,
  Trash2,
  Edit3,
  ArrowLeft,
  Save,
  HardDrive,
  Tag,
  Music2,
  X,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { MediaCollection, MediaResource } from '../types/musiclab';
import { soundEngine, TRACK_MELODIES } from '../audio/soundEngine';
import { useCan } from '../core/auth/session';

type MediaTab = 'panel' | 'explorador' | 'importar' | 'colecciones';

const CATEGORIES = [
  'Todas',
  'Audios musicales',
  'Videos educativos',
  'Partituras',
  'Fotografías',
  'Documentos PDF',
  'Material didáctico',
  'Grabaciones de estudiantes',
] as const;

interface QueuedImportFile {
  id: string;
  name: string;
  sizeLabel: string;
  type: MediaResource['type'];
  status: 'Listo' | 'Procesando';
}

const DEFAULT_SAMPLE_QUEUE: QueuedImportFile[] = [
  {
    id: 'q-1',
    name: 'Tarkada_Juli_Conjunto_2026.wav',
    sizeLabel: '14.6 MB · WAV',
    type: 'Audio',
    status: 'Listo',
  },
  {
    id: 'q-2',
    name: 'Partitura_Tarkada_Guia.pdf',
    sizeLabel: '1.2 MB · PDF',
    type: 'Partitura',
    status: 'Listo',
  },
  {
    id: 'q-3',
    name: 'Posicion_Manos_Tarka.jpg',
    sizeLabel: '2.8 MB · JPG',
    type: 'Imagen',
    status: 'Listo',
  },
];

function inferTypeFromFile(name: string): MediaResource['type'] {
  const lower = name.toLowerCase();
  if (lower.endsWith('.mp3') || lower.endsWith('.wav') || lower.endsWith('.ogg') || lower.endsWith('.m4a')) {
    return 'Audio';
  }
  if (lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.mov')) {
    return 'Video';
  }
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png') || lower.endsWith('.webp')) {
    return 'Imagen';
  }
  if (lower.includes('partitura') || lower.endsWith('.musicxml') || lower.endsWith('.xml')) {
    return 'Partitura';
  }
  return 'PDF';
}

function defaultCategoryForType(type: MediaResource['type']): string {
  switch (type) {
    case 'Audio':
      return 'Audios musicales';
    case 'Video':
      return 'Videos educativos';
    case 'Partitura':
      return 'Partituras';
    case 'Imagen':
      return 'Fotografías';
    default:
      return 'Documentos PDF';
  }
}

export const MediaLibraryView: React.FC = () => {
  const {
    media,
    collections,
    courses,
    openPlayerWithTrack,
    setClassroomTab,
    setRoute,
    addMediaResources,
    updateMediaResource,
    deleteMediaResource,
    toggleFavoriteMedia,
    addCollection,
    showToast,
  } = useMusicLab();
  const can = useCan();

  const [tab, setTab] = useState<MediaTab>('panel');
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('Todos');
  const [instrumentFilter, setInstrumentFilter] = useState<string>('Todos');
  const [courseFilter, setCourseFilter] = useState<string>('Todos');
  const [categoryFilter, setCategoryFilter] = useState<string>('Todas');

  // Detail state
  const selectedResource = useMemo(
    () => media.find((m) => m.id === selectedMediaId) ?? null,
    [media, selectedMediaId]
  );
  const [draftNotes, setDraftNotes] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');

  // Audio player state in detail view
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const playerIntervalRef = useRef<number | null>(null);
  const stepIdxRef = useRef(0);

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importQueue, setImportQueue] = useState<QueuedImportFile[]>(DEFAULT_SAMPLE_QUEUE);
  const [importCategory, setImportCategory] = useState<string>('Audios musicales');
  const [importInstrument, setImportInstrument] = useState<string>('Quena andina');
  const [importCourse, setImportCourse] = useState<string>('Cultura Musical');
  const [importLesson, setImportLesson] = useState<string>('Tarkada y carnavales de Chucuito');
  const [importTagsText, setImportTagsText] = useState<string>('Tarkada, Chucuito, Carnaval, 2026');
  const [importDescription, setImportDescription] = useState<string>(
    'Material recopilado para ensayo de tropas de tarkas y lectura rítmica básica.'
  );
  const [importOffline, setImportOffline] = useState<boolean>(true);

  // Collections modal/inline state
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newColTitle, setNewColTitle] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [newColCategory, setNewColCategory] = useState('Audios musicales');

  useEffect(() => {
    if (selectedResource) {
      setDraftNotes(selectedResource.teacherNotes ?? '');
      setDraftDescription(selectedResource.description ?? '');
      setDraftTags(selectedResource.tags ?? []);
      setElapsedSec(0);
      stopDetailAudio();
    }
    return () => {
      stopDetailAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMediaId]);

  const stopDetailAudio = () => {
    if (playerIntervalRef.current !== null) {
      window.clearInterval(playerIntervalRef.current);
      playerIntervalRef.current = null;
    }
    soundEngine.stopSequence();
    setIsPlayingAudio(false);
  };

  const toggleDetailAudio = () => {
    if (isPlayingAudio) {
      stopDetailAudio();
      return;
    }
    const trackKey =
      selectedResource?.trackId && TRACK_MELODIES[selectedResource.trackId]
        ? selectedResource.trackId
        : 'sikuri-taquile';
    const melody = TRACK_MELODIES[trackKey];
    setIsPlayingAudio(true);
    stepIdxRef.current = 0;

    const tick = () => {
      const freq = melody.notes[stepIdxRef.current % melody.notes.length];
      if (freq > 0) {
        soundEngine.playNote(freq, 0.34, melody.timbre);
      }
      stepIdxRef.current += 1;
      setElapsedSec((prev) => (prev + 1 > 165 ? 0 : prev + 1));
    };

    tick();
    playerIntervalRef.current = window.setInterval(tick, 420);
  };

  const rewind10Sec = () => {
    setElapsedSec((prev) => Math.max(0, prev - 10));
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const instrumentOptions = useMemo(() => {
    const set = new Set<string>(media.map((m) => m.instrument));
    return ['Todos', ...Array.from(set)];
  }, [media]);

  const courseOptions = useMemo(() => {
    const set = new Set<string>([
      ...courses.map((c) => c.title),
      ...media.map((m) => m.course),
    ]);
    return ['Todos', ...Array.from(set)];
  }, [courses, media]);

  const filteredMedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    return media.filter((m) => {
      if (typeFilter !== 'Todos' && m.type !== typeFilter) return false;
      if (instrumentFilter !== 'Todos' && m.instrument !== instrumentFilter) return false;
      if (courseFilter !== 'Todos' && m.course !== courseFilter) return false;
      if (categoryFilter !== 'Todas') {
        const cat = m.category ?? defaultCategoryForType(m.type);
        if (cat !== categoryFilter) return false;
      }
      if (q) {
        const hay = `${m.title} ${m.instrument} ${m.course} ${(m.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [media, search, typeFilter, instrumentFilter, courseFilter, categoryFilter]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Todas: media.length };
    for (const cat of CATEGORIES) {
      if (cat !== 'Todas') counts[cat] = 0;
    }
    media.forEach((m) => {
      const cat = m.category ?? defaultCategoryForType(m.type);
      counts[cat] = (counts[cat] ?? 0) + 1;
    });
    return counts;
  }, [media]);

  const typeCounts = useMemo(() => {
    return {
      Audio: media.filter((m) => m.type === 'Audio').length,
      Video: media.filter((m) => m.type === 'Video').length,
      Partitura: media.filter((m) => m.type === 'Partitura').length,
      Imagen: media.filter((m) => m.type === 'Imagen').length,
      PDF: media.filter((m) => m.type === 'PDF').length,
    };
  }, [media]);

  const favoriteMedia = useMemo(() => media.filter((m) => m.favorite), [media]);

  const iconFor = (type: MediaResource['type'], className = 'w-5 h-5 text-primary') => {
    switch (type) {
      case 'Audio':
        return <FileAudio className={className} />;
      case 'Video':
        return <Video className={className} />;
      case 'Partitura':
        return <FileMusic className={className} />;
      case 'Imagen':
        return <ImageIcon className={className} />;
      default:
        return <FileText className={className} />;
    }
  };

  const openInClassroom = (res: MediaResource) => {
    stopDetailAudio();
    if (res.type === 'Audio' && res.trackId) {
      openPlayerWithTrack(res.trackId);
      return;
    }
    if (res.type === 'Partitura') {
      setClassroomTab('partituras');
      setRoute('classroom');
      return;
    }
    setClassroomTab('reproductor');
    setRoute('classroom');
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: QueuedImportFile[] = Array.from(files).map((file, idx) => {
      const mb = Math.max(0.1, file.size / (1024 * 1024));
      const ext = file.name.split('.').pop()?.toUpperCase() || 'ARCHIVO';
      return {
        id: `q-${Date.now()}-${idx}`,
        name: file.name,
        sizeLabel: `${mb.toFixed(1)} MB · ${ext}`,
        type: inferTypeFromFile(file.name),
        status: 'Listo',
      };
    });
    setImportQueue((prev) => [...added, ...prev]);
    showToast(`${added.length} archivo(s) agregado(s) a la cola de importación.`);
  };

  const handleFinalizeImport = () => {
    if (importQueue.length === 0) {
      showToast('Agrega al menos un archivo antes de finalizar la importación.');
      return;
    }
    const tags = importTagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const newItems: Array<Omit<MediaResource, 'id'>> = importQueue.map((q) => ({
      title: q.name,
      type: q.type,
      category: importCategory,
      instrument: importInstrument,
      course: importCourse,
      lesson: importLesson,
      durationOrSize: q.sizeLabel,
      dateLabel: 'Hoy',
      offlineReady: importOffline,
      favorite: false,
      tags: tags.length > 0 ? tags : [importInstrument],
      description: importDescription,
      teacherNotes: 'Recurso importado localmente para uso en aula.',
      localPath: `C:\\PunoMusicLab\\Biblioteca\\Importados\\${q.name}`,
      trackId: q.type === 'Audio' ? 'sikuri-taquile' : undefined,
    }));

    addMediaResources(newItems);
    setImportQueue([]);
    setCategoryFilter('Todas');
    setTypeFilter('Todos');
    setTab('explorador');
  };

  const handleSaveDetailChanges = () => {
    if (!selectedResource) return;
    updateMediaResource({
      ...selectedResource,
      description: draftDescription,
      teacherNotes: draftNotes,
      tags: draftTags,
    });
  };

  const handleAddTag = () => {
    const clean = newTagInput.trim();
    if (!clean || draftTags.includes(clean)) {
      setNewTagInput('');
      return;
    }
    setDraftTags((prev) => [...prev, clean]);
    setNewTagInput('');
  };

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColTitle.trim()) return;
    addCollection({
      title: newColTitle.trim(),
      description:
        newColDesc.trim() || 'Carpeta local creada por el docente para organizar recursos.',
      fileCount: 0,
      categoryFilter: newColCategory,
    });
    setNewColTitle('');
    setNewColDesc('');
    setShowNewCollection(false);
  };

  const openCollectionFolder = (col: MediaCollection) => {
    setCategoryFilter(col.categoryFilter ?? 'Todas');
    setTypeFilter('Todos');
    setSelectedMediaId(null);
    setTab('explorador');
  };

  // ==================== DETAIL VIEW ====================
  if (selectedResource) {
    const waveformBars = [
      24, 48, 36, 62, 82, 54, 70, 90, 44, 66, 78, 52, 88, 60, 40, 74, 92, 64, 50, 84, 58, 42, 68,
      36,
    ];
    return (
      <div className="flex flex-col gap-5">
        <section className="flex flex-wrap items-center justify-between gap-3 bg-surface-panel border border-outline rounded-lg px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                stopDetailAudio();
                setSelectedMediaId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface font-label text-[12px] font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Explorador</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-label text-[11px] font-semibold text-primary uppercase">
                  {selectedResource.type} · {selectedResource.category ?? defaultCategoryForType(selectedResource.type)}
                </span>
                {selectedResource.offlineReady && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Disponible offline</span>
                  </span>
                )}
              </div>
              <h2 className="font-headline text-[20px] font-bold text-on-surface truncate">
                {selectedResource.title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleFavoriteMedia(selectedResource.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded border font-label text-[12px] font-semibold transition-colors ${
                selectedResource.favorite
                  ? 'bg-primary-muted border-primary text-primary'
                  : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${selectedResource.favorite ? 'fill-primary' : ''}`} />
              <span>{selectedResource.favorite ? 'Favorito' : 'Marcar favorito'}</span>
            </button>

            <button
              type="button"
              onClick={() => openInClassroom(selectedResource)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
            >
              <Music2 className="w-3.5 h-3.5 text-primary" />
              <span>Abrir en Aula de Música</span>
            </button>

            <button
              type="button"
              onClick={handleSaveDetailChanges}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar cambios</span>
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left column: Player / Preview + Description + Notes */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded bg-primary-muted flex items-center justify-center">
                    {iconFor(selectedResource.type, 'w-5 h-5 text-primary')}
                  </div>
                  <div>
                    <h3 className="font-headline text-[15px] font-bold text-on-surface">
                      {selectedResource.type === 'Audio'
                        ? 'Reproductor local integrado'
                        : `Vista previa de ${selectedResource.type.toLowerCase()}`}
                    </h3>
                    <p className="font-mono text-[11px] text-on-surface-muted">
                      {selectedResource.type === 'Audio'
                        ? '44.1 kHz · 320 kbps · Reproducción sin conexión'
                        : `${selectedResource.durationOrSize} · Archivo local verificado`}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[13px] font-bold text-primary">
                  {formatTimer(elapsedSec)} / 02:45
                </span>
              </div>

              {/* Waveform visual & playback controls */}
              <div className="bg-surface border border-outline-subtle rounded-lg p-4 flex flex-col gap-4">
                <div className="h-20 flex items-end justify-between gap-1.5 px-2">
                  {waveformBars.map((h, i) => {
                    const progressRatio = elapsedSec / 165;
                    const active = i / waveformBars.length <= progressRatio;
                    return (
                      <div
                        key={i}
                        className={`flex-1 rounded-sm transition-colors ${
                          active
                            ? 'bg-primary'
                            : isPlayingAudio && i % 3 === 0
                            ? 'bg-primary/60'
                            : 'bg-outline'
                        }`}
                        style={{ height: `${h}%` }}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleDetailAudio}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
                    >
                      {isPlayingAudio ? (
                        <>
                          <Pause className="w-4 h-4" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          <span>
                            {selectedResource.type === 'Audio' ? 'Reproducir pista' : 'Escuchar guía asociada'}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={rewind10Sec}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface font-mono text-[12px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>-10s</span>
                    </button>
                  </div>

                  <span className="font-body text-[12px] text-on-surface-muted">
                    Instrumento: <strong className="text-on-surface">{selectedResource.instrument}</strong>
                  </span>
                </div>
              </div>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Descripción del recurso
                </label>
                <textarea
                  rows={3}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Observaciones del docente
                </label>
                <textarea
                  rows={3}
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder="Añade notas pedagógicas, indicaciones de tempo o uso en evaluación..."
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>
            </article>
          </div>

          {/* Right column: Metadata & Tags */}
          <aside className="lg:col-span-4 flex flex-col gap-5">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface border-b border-outline-subtle pb-2.5">
                Información del archivo
              </h3>
              <dl className="flex flex-col gap-2.5 text-[12px]">
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Instrumento relacionado</dt>
                  <dd className="text-on-surface font-semibold mt-0.5">
                    {selectedResource.instrument}
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Curso vinculado</dt>
                  <dd className="text-on-surface font-semibold mt-0.5">{selectedResource.course}</dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Lección vinculada</dt>
                  <dd className="text-on-surface font-semibold mt-0.5">
                    {selectedResource.lesson ?? 'Material complementario'}
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Tamaño y fecha</dt>
                  <dd className="text-on-surface font-mono mt-0.5">
                    {selectedResource.durationOrSize} · {selectedResource.dateLabel ?? 'Reciente'}
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Ubicación en equipo</dt>
                  <dd className="text-primary font-mono text-[11px] break-all mt-0.5 bg-surface px-2.5 py-1.5 rounded border border-outline-subtle">
                    {selectedResource.localPath ??
                      `C:\\PunoMusicLab\\Biblioteca\\${selectedResource.title}`}
                  </dd>
                </div>
              </dl>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-primary" />
                <h3 className="font-headline text-[15px] font-bold text-on-surface">Etiquetas</h3>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {draftTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-on-surface font-label text-[11px]"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => setDraftTags((prev) => prev.filter((t) => t !== tag))}
                      className="text-on-surface-muted hover:text-error"
                      aria-label={`Quitar etiqueta ${tag}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex gap-2 mt-1">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="Nueva etiqueta..."
                  className="flex-1 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={handleAddTag}
                  className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
                >
                  Añadir
                </button>
              </div>
            </article>
          </aside>
        </div>
      </div>
    );
  }

  // ==================== MAIN SHELL + SUB-NAV ====================
  return (
    <div className="flex flex-col gap-5">
      {/* Header + Sub-nav Strip */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Biblioteca multimedia
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Repositorio local de pistas guía, partituras interactivas, videos educativos y colecciones por curso.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'importar' ? (
            <button
              type="button"
              onClick={handleFinalizeImport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Finalizar importación ({importQueue.length} archivos)</span>
            </button>
          ) : tab === 'colecciones' ? (
            can('media.manage') ? (
              <button
                type="button"
                onClick={() => setShowNewCollection((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva colección</span>
              </button>
            ) : null
          ) : (
            can('media.manage') ? (
              <button
                type="button"
                onClick={() => setTab('importar')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
              >
                <Upload className="w-4 h-4" />
                <span>Importar archivos</span>
              </button>
            ) : null
          )}
        </div>
      </section>

      {/* Sub-tabs */}
      <nav className="flex flex-wrap items-center gap-2 border-b border-outline pb-3">
        {(
          [
            { id: 'panel', label: 'Panel general' },
            { id: 'explorador', label: 'Explorador de recursos' },
            { id: 'importar', label: 'Importar archivos' },
            { id: 'colecciones', label: 'Colecciones' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors ${
              tab === item.id
                ? 'bg-primary text-on-primary'
                : 'bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* ==================== TAB 1: PANEL GENERAL ==================== */}
      {tab === 'panel' && (
        <div className="flex flex-col gap-5">
          {/* 5 File Type Cards + Storage Card */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(
              [
                { label: 'Audios', count: typeCounts.Audio, type: 'Audio', icon: FileAudio },
                { label: 'Videos', count: typeCounts.Video, type: 'Video', icon: Video },
                { label: 'Partituras', count: typeCounts.Partitura, type: 'Partitura', icon: FileMusic },
                { label: 'Imágenes', count: typeCounts.Imagen, type: 'Imagen', icon: ImageIcon },
                { label: 'Documentos', count: typeCounts.PDF, type: 'PDF', icon: FileText },
              ] as const
            ).map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.label}
                  type="button"
                  onClick={() => {
                    setTypeFilter(card.type);
                    setCategoryFilter('Todas');
                    setTab('explorador');
                  }}
                  className="bg-surface-panel border border-outline hover:border-primary rounded-lg p-4 text-left flex flex-col justify-between gap-2 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <Icon className="w-5 h-5 text-primary" />
                    <span className="font-mono text-[11px] text-on-surface-muted">Ver</span>
                  </div>
                  <div>
                    <p className="font-display text-[22px] font-bold text-on-surface leading-none">
                      {card.count}
                    </p>
                    <p className="font-label text-[12px] text-on-surface-muted mt-1">{card.label}</p>
                  </div>
                </button>
              );
            })}

            <div className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <HardDrive className="w-5 h-5 text-success" />
                <span className="font-mono text-[11px] text-success font-semibold">29%</span>
              </div>
              <div>
                <p className="font-label text-[12px] font-semibold text-on-surface">
                  18.4 / 64 GB
                </p>
                <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden mt-1.5">
                  <div className="h-full bg-primary w-[29%]" />
                </div>
                <p className="font-body text-[10px] text-on-surface-muted mt-1">
                  Disponible sin conexión
                </p>
              </div>
            </div>
          </section>

          {/* Search & Quick Filters */}
          <section className="bg-surface-panel border border-outline rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre, curso o etiqueta..."
                className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filtrar por tipo"
              className="md:col-span-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              <option value="Todos">Tipo: Todos</option>
              <option value="Audio">Audio</option>
              <option value="Video">Video</option>
              <option value="Partitura">Partitura</option>
              <option value="Imagen">Imagen</option>
              <option value="PDF">Documento PDF</option>
            </select>

            <select
              value={instrumentFilter}
              onChange={(e) => setInstrumentFilter(e.target.value)}
              aria-label="Filtrar por instrumento"
              className="md:col-span-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              {instrumentOptions.map((inst) => (
                <option key={inst} value={inst}>
                  {inst === 'Todos' ? 'Instrumento: Todos' : inst}
                </option>
              ))}
            </select>

            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              aria-label="Filtrar por curso"
              className="md:col-span-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c === 'Todos' ? 'Curso: Todos' : c}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoría"
              className="md:col-span-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'Todas' ? 'Categoría: Todas' : cat}
                </option>
              ))}
            </select>
          </section>

          {/* Recents + Favorites */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <article className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Archivos recientes
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('explorador')}
                  className="font-label text-[12px] font-semibold text-primary hover:text-primary-hover"
                >
                  Ver todos ({filteredMedia.length}) →
                </button>
              </div>

              <div className="flex flex-col divide-y divide-outline-subtle">
                {filteredMedia.slice(0, 6).map((res) => (
                  <div
                    key={res.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-surface-elevated/40 px-2 rounded transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedMediaId(res.id)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1"
                    >
                      <div className="w-9 h-9 rounded bg-primary-muted flex items-center justify-center shrink-0">
                        {iconFor(res.type, 'w-4 h-4 text-primary')}
                      </div>
                      <div className="min-w-0">
                        <p className="font-body text-[13px] font-semibold text-on-surface truncate">
                          {res.title}
                        </p>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {res.instrument} · {res.course} · {res.durationOrSize}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleFavoriteMedia(res.id)}
                        className="p-1.5 rounded text-on-surface-muted hover:text-primary"
                        aria-label="Alternar favorito"
                      >
                        <Star
                          className={`w-4 h-4 ${res.favorite ? 'text-primary fill-primary' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedMediaId(res.id)}
                        className="px-2.5 py-1 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[11px] font-semibold"
                      >
                        Detalle
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Archivos favoritos
                </h3>
                <span className="px-2 py-0.5 rounded bg-primary-muted text-on-primary-muted font-mono text-[11px] font-semibold">
                  {favoriteMedia.length} marcados
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {favoriteMedia.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => setSelectedMediaId(res.id)}
                    className="p-3 rounded bg-surface border border-outline-subtle hover:border-primary flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {iconFor(res.type, 'w-4 h-4 text-primary shrink-0')}
                      <div className="min-w-0">
                        <p className="font-body text-[13px] font-semibold text-on-surface truncate">
                          {res.title}
                        </p>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {res.course} · {res.dateLabel ?? 'Reciente'}
                        </p>
                      </div>
                    </div>
                    <Star className="w-4 h-4 text-primary fill-primary shrink-0" />
                  </button>
                ))}
                {favoriteMedia.length === 0 && (
                  <p className="text-[12px] text-on-surface-muted py-4 text-center">
                    Marca recursos con estrella para acceder rápidamente en clase.
                  </p>
                )}
              </div>
            </article>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: EXPLORADOR DE RECURSOS ==================== */}
      {tab === 'explorador' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Category Sidebar */}
          <aside className="lg:col-span-3 bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1.5">
            <h3 className="font-headline text-[13px] font-bold text-on-surface uppercase tracking-wider px-2 pb-2 border-b border-outline-subtle">
              Categorías
            </h3>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-2 rounded flex items-center justify-between font-label text-[12px] font-semibold transition-colors ${
                  categoryFilter === cat
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface hover:bg-surface'
                }`}
              >
                <span className="truncate">{cat}</span>
                <span
                  className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                    categoryFilter === cat ? 'bg-on-primary/15' : 'bg-surface'
                  }`}
                >
                  {categoryCounts[cat] ?? 0}
                </span>
              </button>
            ))}
          </aside>

          {/* Right Resource Table */}
          <section className="lg:col-span-9 flex flex-col gap-4">
            <div className="bg-surface-panel border border-outline rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar archivos en esta vista..."
                  className="w-full pl-9 pr-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['Todos', 'Audio', 'Video', 'Partitura', 'Imagen', 'PDF'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-2.5 py-1 rounded font-label text-[11px] font-semibold ${
                      typeFilter === t
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface border border-outline text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-outline bg-surface-elevated text-on-surface-muted font-label text-[11px] uppercase tracking-wider">
                      <th className="py-3 px-4">Recurso</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4">Instrumento / Curso</th>
                      <th className="py-3 px-4">Fecha / Tamaño</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle text-[13px]">
                    {filteredMedia.map((res) => (
                      <tr key={res.id} className="hover:bg-surface-elevated/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-start gap-2.5">
                            <div className="w-8 h-8 rounded bg-primary-muted flex items-center justify-center shrink-0 mt-0.5">
                              {iconFor(res.type, 'w-4 h-4 text-primary')}
                            </div>
                            <div>
                              <button
                                type="button"
                                onClick={() => setSelectedMediaId(res.id)}
                                className="font-semibold text-on-surface hover:text-primary text-left"
                              >
                                {res.title}
                              </button>
                              <div className="flex flex-wrap gap-1 mt-1">
                                {(res.tags ?? []).slice(0, 3).map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-1.5 py-0.5 rounded bg-surface border border-outline-subtle text-[10px] text-on-surface-muted font-label"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-label text-[12px] text-primary font-semibold">
                          {res.type}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-on-surface font-medium text-[12px]">{res.instrument}</p>
                          <p className="text-on-surface-muted text-[11px]">{res.course}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-on-surface-muted">
                          <p>{res.dateLabel ?? 'Reciente'}</p>
                          <p>{res.durationOrSize}</p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedMediaId(res.id)}
                              className="p-1.5 rounded bg-surface border border-outline text-primary hover:border-primary"
                              title="Abrir / Reproducir"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedMediaId(res.id)}
                              className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface"
                              title="Editar metadatos"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {can('media.manage') && (
                              <button
                                type="button"
                                onClick={() => deleteMediaResource(res.id)}
                                className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-error hover:border-error/50"
                                title="Eliminar"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredMedia.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-on-surface-muted text-[13px]">
                          No hay archivos que coincidan con los filtros actuales.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 3: IMPORTAR ARCHIVOS ==================== */}
      {tab === 'importar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Dropzone & Queue */}
          <section className="lg:col-span-7 flex flex-col gap-4">
            <div className="bg-surface-panel border-2 border-dashed border-outline hover:border-primary rounded-lg p-8 flex flex-col items-center justify-center text-center gap-3 transition-colors">
              <div className="w-12 h-12 rounded-full bg-primary-muted flex items-center justify-center">
                <Upload className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Seleccionar archivos locales desde tu equipo
                </h3>
                <p className="font-body text-[12px] text-on-surface-muted mt-1">
                  Compatible con MP3, WAV, OGG, MP4, PDF, MusicXML, JPG y PNG para trabajo sin conexión.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
              >
                Examinar equipo
              </button>
            </div>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Cola de importación ({importQueue.length})
                </h3>
                <span className="font-mono text-[11px] text-success font-semibold">
                  Verificación local: 100%
                </span>
              </div>

              <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden">
                <div
                  className="h-full bg-success transition-all"
                  style={{ width: importQueue.length > 0 ? '100%' : '0%' }}
                />
              </div>

              <div className="flex flex-col gap-2">
                {importQueue.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {iconFor(item.type, 'w-4 h-4 text-primary shrink-0')}
                      <div className="min-w-0">
                        <p className="font-body text-[13px] font-semibold text-on-surface truncate">
                          {item.name}
                        </p>
                        <p className="font-mono text-[11px] text-on-surface-muted">
                          {item.type} · {item.sizeLabel}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                        {item.status}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setImportQueue((prev) => prev.filter((f) => f.id !== item.id))
                        }
                        className="p-1 text-on-surface-muted hover:text-error"
                        aria-label="Quitar de la cola"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {importQueue.length === 0 && (
                  <p className="text-[12px] text-on-surface-muted text-center py-4">
                    No hay archivos pendientes. Selecciona archivos con "Examinar equipo".
                  </p>
                )}
              </div>
            </article>
          </section>

          {/* Right: Metadata Association */}
          <aside className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <h3 className="font-headline text-[16px] font-bold text-on-surface border-b border-outline-subtle pb-2.5">
              Asociar metadatos
            </h3>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Categoría de destino
              </label>
              <select
                value={importCategory}
                onChange={(e) => setImportCategory(e.target.value)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              >
                {CATEGORIES.filter((c) => c !== 'Todas').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Instrumento relacionado
              </label>
              <input
                type="text"
                value={importInstrument}
                onChange={(e) => setImportInstrument(e.target.value)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Curso vinculado
                </label>
                <input
                  type="text"
                  value={importCourse}
                  onChange={(e) => setImportCourse(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Lección vinculada
                </label>
                <input
                  type="text"
                  value={importLesson}
                  onChange={(e) => setImportLesson(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Etiquetas (separadas por coma)
              </label>
              <input
                type="text"
                value={importTagsText}
                onChange={(e) => setImportTagsText(e.target.value)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Descripción
              </label>
              <textarea
                rows={3}
                value={importDescription}
                onChange={(e) => setImportDescription(e.target.value)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              />
            </div>

            <label className="flex items-center gap-2 text-[12px] font-label text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={importOffline}
                onChange={(e) => setImportOffline(e.target.checked)}
                className="accent-primary"
              />
              <span>Mantener copia disponible sin conexión en este equipo</span>
            </label>

            <button
              type="button"
              onClick={handleFinalizeImport}
              className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
            >
              Finalizar importación ({importQueue.length} archivos)
            </button>
          </aside>
        </div>
      )}

      {/* ==================== TAB 4: COLECCIONES ==================== */}
      {tab === 'colecciones' && (
        <div className="flex flex-col gap-5">
          {showNewCollection && (
            <form
              onSubmit={handleCreateCollection}
              className="bg-surface-panel border border-primary/50 rounded-lg p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-4 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Nombre de la colección
                </label>
                <input
                  type="text"
                  required
                  value={newColTitle}
                  onChange={(e) => setNewColTitle(e.target.value)}
                  placeholder="Ej. Repertorio Pandilla Puneña"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
              <div className="md:col-span-4 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Descripción
                </label>
                <input
                  type="text"
                  value={newColDesc}
                  onChange={(e) => setNewColDesc(e.target.value)}
                  placeholder="Audios, partituras y notas del repertorio..."
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Categoría asociada
                </label>
                <select
                  value={newColCategory}
                  onChange={(e) => setNewColCategory(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                >
                  {CATEGORIES.filter((c) => c !== 'Todas').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2 px-3 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
                >
                  Crear
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewCollection(false)}
                  className="py-2 px-3 rounded bg-surface border border-outline text-on-surface-muted font-label text-[12px]"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {collections.map((col) => (
              <article
                key={col.id}
                className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4 hover:border-primary/60 transition-colors"
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded bg-primary-muted flex items-center justify-center">
                      <FolderOpen className="w-5 h-5 text-primary" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface-muted">
                      {col.fileCount} archivos
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-headline text-[16px] font-bold text-on-surface">
                        {col.title}
                      </h3>
                      {col.featured && (
                        <span className="px-2 py-0.5 rounded bg-primary-muted text-on-primary-muted font-label text-[10px] font-semibold">
                          Destacada
                        </span>
                      )}
                    </div>
                    <p className="font-body text-[12px] text-on-surface-muted mt-1 leading-relaxed">
                      {col.description}
                    </p>
                  </div>
                </div>

                <footer className="pt-3 border-t border-outline-subtle flex items-center justify-between gap-2">
                  <span className="font-label text-[11px] text-on-surface-muted">
                    {col.categoryFilter ?? 'Mixto'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        showToast(`Carpeta "${col.title}" lista para sincronización local.`)
                      }
                      className="px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface font-label text-[11px]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => openCollectionFolder(col)}
                      className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
                    >
                      Abrir carpeta
                    </button>
                  </div>
                </footer>
              </article>
            ))}
          </section>
        </div>
      )}
    </div>
  );
};
