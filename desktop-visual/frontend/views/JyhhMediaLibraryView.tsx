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
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JyhhMediaCollection, JyhhMediaResource } from '../types/JyhhMusiclab';
import { jyhhSoundEngine, JYHH_TRACK_MELODIES } from '../audio/JyhhSoundEngine';
import { jyhhUseCan } from '../core/auth/JyhhSession';

type JyhhMediaTab = 'panel' | 'explorador' | 'importar' | 'colecciones';

const JYHH_CATEGORIES = [
  'Todas',
  'Audios musicales',
  'Videos educativos',
  'Partituras',
  'Fotografías',
  'Documentos PDF',
  'Material didáctico',
  'Grabaciones de estudiantes',
] as const;

interface JyhhQueuedImportFile {
  id: string;
  name: string;
  sizeLabel: string;
  type: JyhhMediaResource['type'];
  status: 'Listo' | 'Procesando';
}

const JYHH_DEFAULT_SAMPLE_QUEUE: JyhhQueuedImportFile[] = [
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

function jyhhInferTypeFromFile(jyhhName: string): JyhhMediaResource['type'] {
  const jyhhLower = jyhhName.toLowerCase();
  if (jyhhLower.endsWith('.mp3') || jyhhLower.endsWith('.wav') || jyhhLower.endsWith('.ogg') || jyhhLower.endsWith('.m4a')) {
    return 'Audio';
  }
  if (jyhhLower.endsWith('.mp4') || jyhhLower.endsWith('.webm') || jyhhLower.endsWith('.mov')) {
    return 'Video';
  }
  if (jyhhLower.endsWith('.jpg') || jyhhLower.endsWith('.jpeg') || jyhhLower.endsWith('.png') || jyhhLower.endsWith('.webp')) {
    return 'Imagen';
  }
  if (jyhhLower.includes('partitura') || jyhhLower.endsWith('.musicxml') || jyhhLower.endsWith('.xml')) {
    return 'Partitura';
  }
  return 'PDF';
}

function jyhhDefaultCategoryForType(jyhhType: JyhhMediaResource['type']): string {
  switch (jyhhType) {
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

export const JyhhMediaLibraryView: React.FC = () => {
  const {
    media: jyhhMedia,
    collections: jyhhCollections,
    courses: jyhhCourses,
    openPlayerWithTrack: jyhhOpenPlayerWithTrack,
    setClassroomTab: jyhhSetClassroomTab,
    setRoute: jyhhSetRoute,
    addMediaResources: jyhhAddMediaResources,
    updateMediaResource: jyhhUpdateMediaResource,
    deleteMediaResource: jyhhDeleteMediaResource,
    toggleFavoriteMedia: jyhhToggleFavoriteMedia,
    addCollection: jyhhAddCollection,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();
  const jyhhCan = jyhhUseCan();

  const [jyhhTab, jyhhSetTab] = useState<JyhhMediaTab>('panel');
  const [jyhhSelectedMediaId, jyhhSetSelectedMediaId] = useState<string | null>(null);

  const [jyhhSearch, jyhhSetSearch] = useState('');
  const [jyhhTypeFilter, jyhhSetTypeFilter] = useState<string>('Todos');
  const [jyhhInstrumentFilter, jyhhSetInstrumentFilter] = useState<string>('Todos');
  const [jyhhCourseFilter, jyhhSetCourseFilter] = useState<string>('Todos');
  const [jyhhCategoryFilter, jyhhSetCategoryFilter] = useState<string>('Todas');

  const jyhhSelectedResource = useMemo(
    () => jyhhMedia.find((jyhhM) => jyhhM.id === jyhhSelectedMediaId) ?? null,
    [jyhhMedia, jyhhSelectedMediaId]
  );
  const [jyhhDraftNotes, jyhhSetDraftNotes] = useState('');
  const [jyhhDraftDescription, jyhhSetDraftDescription] = useState('');
  const [jyhhDraftTags, jyhhSetDraftTags] = useState<string[]>([]);
  const [jyhhNewTagInput, jyhhSetNewTagInput] = useState('');

  const [jyhhIsPlayingAudio, jyhhSetIsPlayingAudio] = useState(false);
  const [jyhhElapsedSec, jyhhSetElapsedSec] = useState(0);
  const jyhhPlayerIntervalRef = useRef<number | null>(null);
  const jyhhStepIdxRef = useRef(0);

  const jyhhFileInputRef = useRef<HTMLInputElement | null>(null);
  const [jyhhImportQueue, jyhhSetImportQueue] = useState<JyhhQueuedImportFile[]>(JYHH_DEFAULT_SAMPLE_QUEUE);
  const [jyhhImportCategory, jyhhSetImportCategory] = useState<string>('Audios musicales');
  const [jyhhImportInstrument, jyhhSetImportInstrument] = useState<string>('Quena andina');
  const [jyhhImportCourse, jyhhSetImportCourse] = useState<string>('Cultura Musical');
  const [jyhhImportLesson, jyhhSetImportLesson] = useState<string>('Tarkada y carnavales de Chucuito');
  const [jyhhImportTagsText, jyhhSetImportTagsText] = useState<string>('Tarkada, Chucuito, Carnaval, 2026');
  const [jyhhImportDescription, jyhhSetImportDescription] = useState<string>(
    'Material recopilado para ensayo de tropas de tarkas y lectura rítmica básica.'
  );
  const [jyhhImportOffline, jyhhSetImportOffline] = useState<boolean>(true);

  const [jyhhShowNewCollection, jyhhSetShowNewCollection] = useState(false);
  const [jyhhNewColTitle, jyhhSetNewColTitle] = useState('');
  const [jyhhNewColDesc, jyhhSetNewColDesc] = useState('');
  const [jyhhNewColCategory, jyhhSetNewColCategory] = useState('Audios musicales');

  useEffect(() => {
    if (jyhhSelectedResource) {
      jyhhSetDraftNotes(jyhhSelectedResource.teacherNotes ?? '');
      jyhhSetDraftDescription(jyhhSelectedResource.description ?? '');
      jyhhSetDraftTags(jyhhSelectedResource.tags ?? []);
      jyhhSetElapsedSec(0);
      jyhhStopDetailAudio();
    }
    return () => {
      jyhhStopDetailAudio();
    };
  }, [jyhhSelectedMediaId]);

  const jyhhStopDetailAudio = () => {
    if (jyhhPlayerIntervalRef.current !== null) {
      window.clearInterval(jyhhPlayerIntervalRef.current);
      jyhhPlayerIntervalRef.current = null;
    }
    jyhhSoundEngine.stopSequence();
    jyhhSetIsPlayingAudio(false);
  };

  const jyhhToggleDetailAudio = () => {
    if (jyhhIsPlayingAudio) {
      jyhhStopDetailAudio();
      return;
    }
    const jyhhTrackKey =
      jyhhSelectedResource?.trackId && JYHH_TRACK_MELODIES[jyhhSelectedResource.trackId]
        ? jyhhSelectedResource.trackId
        : 'sikuri-taquile';
    const jyhhMelody = JYHH_TRACK_MELODIES[jyhhTrackKey];
    jyhhSetIsPlayingAudio(true);
    jyhhStepIdxRef.current = 0;

    const jyhhTick = () => {
      const jyhhFreq = jyhhMelody.notes[jyhhStepIdxRef.current % jyhhMelody.notes.length];
      if (jyhhFreq > 0) {
        jyhhSoundEngine.playNote(jyhhFreq, 0.34, jyhhMelody.timbre);
      }
      jyhhStepIdxRef.current += 1;
      jyhhSetElapsedSec((jyhhPrev) => (jyhhPrev + 1 > 165 ? 0 : jyhhPrev + 1));
    };

    jyhhTick();
    jyhhPlayerIntervalRef.current = window.setInterval(jyhhTick, 420);
  };

  const jyhhRewind10Sec = () => {
    jyhhSetElapsedSec((jyhhPrev) => Math.max(0, jyhhPrev - 10));
  };

  const jyhhFormatTimer = (jyhhSec: number) => {
    const jyhhMins = Math.floor(jyhhSec / 60);
    const jyhhRem = jyhhSec % 60;
    return `${String(jyhhMins).padStart(2, '0')}:${String(jyhhRem).padStart(2, '0')}`;
  };

  const jyhhInstrumentOptions = useMemo(() => {
    const jyhhSet = new Set<string>(jyhhMedia.map((jyhhM) => jyhhM.instrument));
    return ['Todos', ...Array.from(jyhhSet)];
  }, [jyhhMedia]);

  const jyhhCourseOptions = useMemo(() => {
    const jyhhSet = new Set<string>([
      ...jyhhCourses.map((jyhhC) => jyhhC.title),
      ...jyhhMedia.map((jyhhM) => jyhhM.course),
    ]);
    return ['Todos', ...Array.from(jyhhSet)];
  }, [jyhhCourses, jyhhMedia]);

  const jyhhFilteredMedia = useMemo(() => {
    const jyhhQ = jyhhSearch.trim().toLowerCase();
    return jyhhMedia.filter((jyhhM) => {
      if (jyhhTypeFilter !== 'Todos' && jyhhM.type !== jyhhTypeFilter) return false;
      if (jyhhInstrumentFilter !== 'Todos' && jyhhM.instrument !== jyhhInstrumentFilter) return false;
      if (jyhhCourseFilter !== 'Todos' && jyhhM.course !== jyhhCourseFilter) return false;
      if (jyhhCategoryFilter !== 'Todas') {
        const jyhhCat = jyhhM.category ?? jyhhDefaultCategoryForType(jyhhM.type);
        if (jyhhCat !== jyhhCategoryFilter) return false;
      }
      if (jyhhQ) {
        const jyhhHay = `${jyhhM.title} ${jyhhM.instrument} ${jyhhM.course} ${(jyhhM.tags ?? []).join(' ')}`.toLowerCase();
        if (!jyhhHay.includes(jyhhQ)) return false;
      }
      return true;
    });
  }, [jyhhMedia, jyhhSearch, jyhhTypeFilter, jyhhInstrumentFilter, jyhhCourseFilter, jyhhCategoryFilter]);

  const jyhhCategoryCounts = useMemo(() => {
    const jyhhCounts: Record<string, number> = { Todas: jyhhMedia.length };
    for (const jyhhCat of JYHH_CATEGORIES) {
      if (jyhhCat !== 'Todas') jyhhCounts[jyhhCat] = 0;
    }
    jyhhMedia.forEach((jyhhM) => {
      const jyhhCat = jyhhM.category ?? jyhhDefaultCategoryForType(jyhhM.type);
      jyhhCounts[jyhhCat] = (jyhhCounts[jyhhCat] ?? 0) + 1;
    });
    return jyhhCounts;
  }, [jyhhMedia]);

  const jyhhTypeCounts = useMemo(() => {
    return {
      Audio: jyhhMedia.filter((jyhhM) => jyhhM.type === 'Audio').length,
      Video: jyhhMedia.filter((jyhhM) => jyhhM.type === 'Video').length,
      Partitura: jyhhMedia.filter((jyhhM) => jyhhM.type === 'Partitura').length,
      Imagen: jyhhMedia.filter((jyhhM) => jyhhM.type === 'Imagen').length,
      PDF: jyhhMedia.filter((jyhhM) => jyhhM.type === 'PDF').length,
    };
  }, [jyhhMedia]);

  const jyhhFavoriteMedia = useMemo(() => jyhhMedia.filter((jyhhM) => jyhhM.favorite), [jyhhMedia]);

  const jyhhIconFor = (jyhhType: JyhhMediaResource['type'], jyhhClassName = 'w-5 h-5 text-primary') => {
    switch (jyhhType) {
      case 'Audio':
        return <FileAudio className={jyhhClassName} />;
      case 'Video':
        return <Video className={jyhhClassName} />;
      case 'Partitura':
        return <FileMusic className={jyhhClassName} />;
      case 'Imagen':
        return <ImageIcon className={jyhhClassName} />;
      default:
        return <FileText className={jyhhClassName} />;
    }
  };

  const jyhhOpenInClassroom = (jyhhRes: JyhhMediaResource) => {
    jyhhStopDetailAudio();
    if (jyhhRes.type === 'Audio' && jyhhRes.trackId) {
      jyhhOpenPlayerWithTrack(jyhhRes.trackId);
      return;
    }
    if (jyhhRes.type === 'Partitura') {
      jyhhSetClassroomTab('partituras');
      jyhhSetRoute('classroom');
      return;
    }
    jyhhSetClassroomTab('reproductor');
    jyhhSetRoute('classroom');
  };

  const jyhhHandleFilesSelected = (jyhhFiles: FileList | null) => {
    if (!jyhhFiles || jyhhFiles.length === 0) return;
    const jyhhAdded: JyhhQueuedImportFile[] = Array.from(jyhhFiles).map((jyhhFile, jyhhIdx) => {
      const jyhhMb = Math.max(0.1, jyhhFile.size / (1024 * 1024));
      const jyhhExt = jyhhFile.name.split('.').pop()?.toUpperCase() || 'ARCHIVO';
      return {
        id: `q-${Date.now()}-${jyhhIdx}`,
        name: jyhhFile.name,
        sizeLabel: `${jyhhMb.toFixed(1)} MB · ${jyhhExt}`,
        type: jyhhInferTypeFromFile(jyhhFile.name),
        status: 'Listo',
      };
    });
    jyhhSetImportQueue((jyhhPrev) => [...jyhhAdded, ...jyhhPrev]);
    jyhhShowToast(`${jyhhAdded.length} archivo(s) agregado(s) a la cola de importación.`);
  };

  const jyhhHandleFinalizeImport = () => {
    if (jyhhImportQueue.length === 0) {
      jyhhShowToast('Agrega al menos un archivo antes de finalizar la importación.');
      return;
    }
    const jyhhTags = jyhhImportTagsText
      .split(',')
      .map((jyhhT) => jyhhT.trim())
      .filter(Boolean);

    const jyhhNewItems: Array<Omit<JyhhMediaResource, 'id'>> = jyhhImportQueue.map((jyhhQ) => ({
      title: jyhhQ.name,
      type: jyhhQ.type,
      category: jyhhImportCategory,
      instrument: jyhhImportInstrument,
      course: jyhhImportCourse,
      lesson: jyhhImportLesson,
      durationOrSize: jyhhQ.sizeLabel,
      dateLabel: 'Hoy',
      offlineReady: jyhhImportOffline,
      favorite: false,
      tags: jyhhTags.length > 0 ? jyhhTags : [jyhhImportInstrument],
      description: jyhhImportDescription,
      teacherNotes: 'Recurso importado localmente para uso en aula.',
      localPath: `C:\\PunoMusicLab\\Biblioteca\\Importados\\${jyhhQ.name}`,
      trackId: jyhhQ.type === 'Audio' ? 'sikuri-taquile' : undefined,
    }));

    jyhhAddMediaResources(jyhhNewItems);
    jyhhSetImportQueue([]);
    jyhhSetCategoryFilter('Todas');
    jyhhSetTypeFilter('Todos');
    jyhhSetTab('explorador');
  };

  const jyhhHandleSaveDetailChanges = () => {
    if (!jyhhSelectedResource) return;
    jyhhUpdateMediaResource({
      ...jyhhSelectedResource,
      description: jyhhDraftDescription,
      teacherNotes: jyhhDraftNotes,
      tags: jyhhDraftTags,
    });
  };

  const jyhhHandleAddTag = () => {
    const jyhhClean = jyhhNewTagInput.trim();
    if (!jyhhClean || jyhhDraftTags.includes(jyhhClean)) {
      jyhhSetNewTagInput('');
      return;
    }
    jyhhSetDraftTags((jyhhPrev) => [...jyhhPrev, jyhhClean]);
    jyhhSetNewTagInput('');
  };

  const jyhhHandleCreateCollection = (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    if (!jyhhNewColTitle.trim()) return;
    jyhhAddCollection({
      title: jyhhNewColTitle.trim(),
      description:
        jyhhNewColDesc.trim() || 'Carpeta local creada por el docente para organizar recursos.',
      fileCount: 0,
      categoryFilter: jyhhNewColCategory,
    });
    jyhhSetNewColTitle('');
    jyhhSetNewColDesc('');
    jyhhSetShowNewCollection(false);
  };

  const jyhhOpenCollectionFolder = (jyhhCol: JyhhMediaCollection) => {
    jyhhSetCategoryFilter(jyhhCol.categoryFilter ?? 'Todas');
    jyhhSetTypeFilter('Todos');
    jyhhSetSelectedMediaId(null);
    jyhhSetTab('explorador');
  };

  if (jyhhSelectedResource) {
    const jyhhWaveformBars = [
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
                jyhhStopDetailAudio();
                jyhhSetSelectedMediaId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface font-label text-[12px] font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Explorador</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-label text-[11px] font-semibold text-primary uppercase">
                  {jyhhSelectedResource.type} · {jyhhSelectedResource.category ?? jyhhDefaultCategoryForType(jyhhSelectedResource.type)}
                </span>
                {jyhhSelectedResource.offlineReady && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Disponible offline</span>
                  </span>
                )}
              </div>
              <h2 className="font-headline text-[20px] font-bold text-on-surface truncate">
                {jyhhSelectedResource.title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jyhhToggleFavoriteMedia(jyhhSelectedResource.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded border font-label text-[12px] font-semibold transition-colors ${
                jyhhSelectedResource.favorite
                  ? 'bg-primary-muted border-primary text-primary'
                  : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${jyhhSelectedResource.favorite ? 'fill-primary' : ''}`} />
              <span>{jyhhSelectedResource.favorite ? 'Favorito' : 'Marcar favorito'}</span>
            </button>

            <button
              type="button"
              onClick={() => jyhhOpenInClassroom(jyhhSelectedResource)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
            >
              <Music2 className="w-3.5 h-3.5 text-primary" />
              <span>Abrir en Aula de Música</span>
            </button>

            <button
              type="button"
              onClick={jyhhHandleSaveDetailChanges}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar cambios</span>
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          
          <div className="lg:col-span-8 flex flex-col gap-5">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded bg-primary-muted flex items-center justify-center">
                    {jyhhIconFor(jyhhSelectedResource.type, 'w-5 h-5 text-primary')}
                  </div>
                  <div>
                    <h3 className="font-headline text-[15px] font-bold text-on-surface">
                      {jyhhSelectedResource.type === 'Audio'
                        ? 'Reproductor local integrado'
                        : `Vista previa de ${jyhhSelectedResource.type.toLowerCase()}`}
                    </h3>
                    <p className="font-mono text-[11px] text-on-surface-muted">
                      {jyhhSelectedResource.type === 'Audio'
                        ? '44.1 kHz · 320 kbps · Reproducción sin conexión'
                        : `${jyhhSelectedResource.durationOrSize} · Archivo local verificado`}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[13px] font-bold text-primary">
                  {jyhhFormatTimer(jyhhElapsedSec)} / 02:45
                </span>
              </div>

              
              <div className="bg-surface border border-outline-subtle rounded-lg p-4 flex flex-col gap-4">
                <div className="h-20 flex items-end justify-between gap-1.5 px-2">
                  {jyhhWaveformBars.map((jyhhH, jyhhI) => {
                    const jyhhProgressRatio = jyhhElapsedSec / 165;
                    const jyhhActive = jyhhI / jyhhWaveformBars.length <= jyhhProgressRatio;
                    return (
                      <div
                        key={jyhhI}
                        className={`flex-1 rounded-sm transition-colors ${
                          jyhhActive
                            ? 'bg-primary'
                            : jyhhIsPlayingAudio && jyhhI % 3 === 0
                            ? 'bg-primary/60'
                            : 'bg-outline'
                        }`}
                        style={{ height: `${jyhhH}%` }}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={jyhhToggleDetailAudio}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
                    >
                      {jyhhIsPlayingAudio ? (
                        <>
                          <Pause className="w-4 h-4" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          <span>
                            {jyhhSelectedResource.type === 'Audio' ? 'Reproducir pista' : 'Escuchar guía asociada'}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={jyhhRewind10Sec}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface font-mono text-[12px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>-10s</span>
                    </button>
                  </div>

                  <span className="font-body text-[12px] text-on-surface-muted">
                    Instrumento: <strong className="text-on-surface">{jyhhSelectedResource.instrument}</strong>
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
                  value={jyhhDraftDescription}
                  onChange={(jyhhE) => jyhhSetDraftDescription(jyhhE.target.value)}
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Observaciones del docente
                </label>
                <textarea
                  rows={3}
                  value={jyhhDraftNotes}
                  onChange={(jyhhE) => jyhhSetDraftNotes(jyhhE.target.value)}
                  placeholder="Añade notas pedagógicas, indicaciones de tempo o uso en evaluación..."
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>
            </article>
          </div>

          
          <aside className="lg:col-span-4 flex flex-col gap-5">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface border-b border-outline-subtle pb-2.5">
                Información del archivo
              </h3>
              <dl className="flex flex-col gap-2.5 text-[12px]">
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Instrumento relacionado</dt>
                  <dd className="text-on-surface font-semibold mt-0.5">
                    {jyhhSelectedResource.instrument}
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Curso vinculado</dt>
                  <dd className="text-on-surface font-semibold mt-0.5">{jyhhSelectedResource.course}</dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Lección vinculada</dt>
                  <dd className="text-on-surface font-semibold mt-0.5">
                    {jyhhSelectedResource.lesson ?? 'Material complementario'}
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Tamaño y fecha</dt>
                  <dd className="text-on-surface font-mono mt-0.5">
                    {jyhhSelectedResource.durationOrSize} · {jyhhSelectedResource.dateLabel ?? 'Reciente'}
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-on-surface-muted font-label">Ubicación en equipo</dt>
                  <dd className="text-primary font-mono text-[11px] break-all mt-0.5 bg-surface px-2.5 py-1.5 rounded border border-outline-subtle">
                    {jyhhSelectedResource.localPath ??
                      `C:\\PunoMusicLab\\Biblioteca\\${jyhhSelectedResource.title}`}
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
                {jyhhDraftTags.map((jyhhTag) => (
                  <span
                    key={jyhhTag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-on-surface font-label text-[11px]"
                  >
                    <span>{jyhhTag}</span>
                    <button
                      type="button"
                      onClick={() => jyhhSetDraftTags((jyhhPrev) => jyhhPrev.filter((jyhhT) => jyhhT !== jyhhTag))}
                      className="text-on-surface-muted hover:text-error"
                      aria-label={`Quitar etiqueta ${jyhhTag}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex gap-2 mt-1">
                <input
                  type="text"
                  value={jyhhNewTagInput}
                  onChange={(jyhhE) => jyhhSetNewTagInput(jyhhE.target.value)}
                  onKeyDown={(jyhhE) => {
                    if (jyhhE.key === 'Enter') {
                      jyhhE.preventDefault();
                      jyhhHandleAddTag();
                    }
                  }}
                  placeholder="Nueva etiqueta..."
                  className="flex-1 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={jyhhHandleAddTag}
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

  return (
    <div className="flex flex-col gap-5">
      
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
          {jyhhTab === 'importar' ? (
            <button
              type="button"
              onClick={jyhhHandleFinalizeImport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Finalizar importación ({jyhhImportQueue.length} archivos)</span>
            </button>
          ) : jyhhTab === 'colecciones' ? (
            jyhhCan('media.manage') ? (
              <button
                type="button"
                onClick={() => jyhhSetShowNewCollection((jyhhPrev) => !jyhhPrev)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva colección</span>
              </button>
            ) : null
          ) : (
            jyhhCan('media.manage') ? (
              <button
                type="button"
                onClick={() => jyhhSetTab('importar')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
              >
                <Upload className="w-4 h-4" />
                <span>Importar archivos</span>
              </button>
            ) : null
          )}
        </div>
      </section>

      
      <nav className="flex flex-wrap items-center gap-2 border-b border-outline pb-3">
        {(
          [
            { id: 'panel', label: 'Panel general' },
            { id: 'explorador', label: 'Explorador de recursos' },
            { id: 'importar', label: 'Importar archivos' },
            { id: 'colecciones', label: 'Colecciones' },
          ] as const
        ).map((jyhhItem) => (
          <button
            key={jyhhItem.id}
            type="button"
            onClick={() => jyhhSetTab(jyhhItem.id)}
            className={`px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors ${
              jyhhTab === jyhhItem.id
                ? 'bg-primary text-on-primary'
                : 'bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface'
            }`}
          >
            {jyhhItem.label}
          </button>
        ))}
      </nav>

      
      {jyhhTab === 'panel' && (
        <div className="flex flex-col gap-5">
          
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(
              [
                { label: 'Audios', count: jyhhTypeCounts.Audio, type: 'Audio', icon: FileAudio },
                { label: 'Videos', count: jyhhTypeCounts.Video, type: 'Video', icon: Video },
                { label: 'Partituras', count: jyhhTypeCounts.Partitura, type: 'Partitura', icon: FileMusic },
                { label: 'Imágenes', count: jyhhTypeCounts.Imagen, type: 'Imagen', icon: ImageIcon },
                { label: 'Documentos', count: jyhhTypeCounts.PDF, type: 'PDF', icon: FileText },
              ] as const
            ).map((jyhhCard) => {
              const JyhhIcon = jyhhCard.icon;
              return (
                <button
                  key={jyhhCard.label}
                  type="button"
                  onClick={() => {
                    jyhhSetTypeFilter(jyhhCard.type);
                    jyhhSetCategoryFilter('Todas');
                    jyhhSetTab('explorador');
                  }}
                  className="bg-surface-panel border border-outline hover:border-primary rounded-lg p-4 text-left flex flex-col justify-between gap-2 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <JyhhIcon className="w-5 h-5 text-primary" />
                    <span className="font-mono text-[11px] text-on-surface-muted">Ver</span>
                  </div>
                  <div>
                    <p className="font-display text-[22px] font-bold text-on-surface leading-none">
                      {jyhhCard.count}
                    </p>
                    <p className="font-label text-[12px] text-on-surface-muted mt-1">{jyhhCard.label}</p>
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

          
          <section className="bg-surface-panel border border-outline rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={jyhhSearch}
                onChange={(jyhhE) => jyhhSetSearch(jyhhE.target.value)}
                placeholder="Buscar por nombre, curso o etiqueta..."
                className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <select
              value={jyhhTypeFilter}
              onChange={(jyhhE) => jyhhSetTypeFilter(jyhhE.target.value)}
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
              value={jyhhInstrumentFilter}
              onChange={(jyhhE) => jyhhSetInstrumentFilter(jyhhE.target.value)}
              aria-label="Filtrar por instrumento"
              className="md:col-span-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              {jyhhInstrumentOptions.map((jyhhInst) => (
                <option key={jyhhInst} value={jyhhInst}>
                  {jyhhInst === 'Todos' ? 'Instrumento: Todos' : jyhhInst}
                </option>
              ))}
            </select>

            <select
              value={jyhhCourseFilter}
              onChange={(jyhhE) => jyhhSetCourseFilter(jyhhE.target.value)}
              aria-label="Filtrar por curso"
              className="md:col-span-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              {jyhhCourseOptions.map((jyhhC) => (
                <option key={jyhhC} value={jyhhC}>
                  {jyhhC === 'Todos' ? 'Curso: Todos' : jyhhC}
                </option>
              ))}
            </select>

            <select
              value={jyhhCategoryFilter}
              onChange={(jyhhE) => jyhhSetCategoryFilter(jyhhE.target.value)}
              aria-label="Filtrar por categoría"
              className="md:col-span-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              {JYHH_CATEGORIES.map((jyhhCat) => (
                <option key={jyhhCat} value={jyhhCat}>
                  {jyhhCat === 'Todas' ? 'Categoría: Todas' : jyhhCat}
                </option>
              ))}
            </select>
          </section>

          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <article className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Archivos recientes
                </h3>
                <button
                  type="button"
                  onClick={() => jyhhSetTab('explorador')}
                  className="font-label text-[12px] font-semibold text-primary hover:text-primary-hover"
                >
                  Ver todos ({jyhhFilteredMedia.length}) →
                </button>
              </div>

              <div className="flex flex-col divide-y divide-outline-subtle">
                {jyhhFilteredMedia.slice(0, 6).map((jyhhRes) => (
                  <div
                    key={jyhhRes.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-surface-elevated/40 px-2 rounded transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => jyhhSetSelectedMediaId(jyhhRes.id)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1"
                    >
                      <div className="w-9 h-9 rounded bg-primary-muted flex items-center justify-center shrink-0">
                        {jyhhIconFor(jyhhRes.type, 'w-4 h-4 text-primary')}
                      </div>
                      <div className="min-w-0">
                        <p className="font-body text-[13px] font-semibold text-on-surface truncate">
                          {jyhhRes.title}
                        </p>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {jyhhRes.instrument} · {jyhhRes.course} · {jyhhRes.durationOrSize}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => jyhhToggleFavoriteMedia(jyhhRes.id)}
                        className="p-1.5 rounded text-on-surface-muted hover:text-primary"
                        aria-label="Alternar favorito"
                      >
                        <Star
                          className={`w-4 h-4 ${jyhhRes.favorite ? 'text-primary fill-primary' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => jyhhSetSelectedMediaId(jyhhRes.id)}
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
                  {jyhhFavoriteMedia.length} marcados
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {jyhhFavoriteMedia.map((jyhhRes) => (
                  <button
                    key={jyhhRes.id}
                    type="button"
                    onClick={() => jyhhSetSelectedMediaId(jyhhRes.id)}
                    className="p-3 rounded bg-surface border border-outline-subtle hover:border-primary flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {jyhhIconFor(jyhhRes.type, 'w-4 h-4 text-primary shrink-0')}
                      <div className="min-w-0">
                        <p className="font-body text-[13px] font-semibold text-on-surface truncate">
                          {jyhhRes.title}
                        </p>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {jyhhRes.course} · {jyhhRes.dateLabel ?? 'Reciente'}
                        </p>
                      </div>
                    </div>
                    <Star className="w-4 h-4 text-primary fill-primary shrink-0" />
                  </button>
                ))}
                {jyhhFavoriteMedia.length === 0 && (
                  <p className="text-[12px] text-on-surface-muted py-4 text-center">
                    Marca recursos con estrella para acceder rápidamente en clase.
                  </p>
                )}
              </div>
            </article>
          </div>
        </div>
      )}

      
      {jyhhTab === 'explorador' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          
          <aside className="lg:col-span-3 bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1.5">
            <h3 className="font-headline text-[13px] font-bold text-on-surface uppercase tracking-wider px-2 pb-2 border-b border-outline-subtle">
              Categorías
            </h3>
            {JYHH_CATEGORIES.map((jyhhCat) => (
              <button
                key={jyhhCat}
                type="button"
                onClick={() => jyhhSetCategoryFilter(jyhhCat)}
                className={`px-3 py-2 rounded flex items-center justify-between font-label text-[12px] font-semibold transition-colors ${
                  jyhhCategoryFilter === jyhhCat
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface hover:bg-surface'
                }`}
              >
                <span className="truncate">{jyhhCat}</span>
                <span
                  className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                    jyhhCategoryFilter === jyhhCat ? 'bg-on-primary/15' : 'bg-surface'
                  }`}
                >
                  {jyhhCategoryCounts[jyhhCat] ?? 0}
                </span>
              </button>
            ))}
          </aside>

          
          <section className="lg:col-span-9 flex flex-col gap-4">
            <div className="bg-surface-panel border border-outline rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={jyhhSearch}
                  onChange={(jyhhE) => jyhhSetSearch(jyhhE.target.value)}
                  placeholder="Filtrar archivos en esta vista..."
                  className="w-full pl-9 pr-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['Todos', 'Audio', 'Video', 'Partitura', 'Imagen', 'PDF'] as const).map((jyhhT) => (
                  <button
                    key={jyhhT}
                    type="button"
                    onClick={() => jyhhSetTypeFilter(jyhhT)}
                    className={`px-2.5 py-1 rounded font-label text-[11px] font-semibold ${
                      jyhhTypeFilter === jyhhT
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface border border-outline text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {jyhhT}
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
                    {jyhhFilteredMedia.map((jyhhRes) => (
                      <tr key={jyhhRes.id} className="hover:bg-surface-elevated/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-start gap-2.5">
                            <div className="w-8 h-8 rounded bg-primary-muted flex items-center justify-center shrink-0 mt-0.5">
                              {jyhhIconFor(jyhhRes.type, 'w-4 h-4 text-primary')}
                            </div>
                            <div>
                              <button
                                type="button"
                                onClick={() => jyhhSetSelectedMediaId(jyhhRes.id)}
                                className="font-semibold text-on-surface hover:text-primary text-left"
                              >
                                {jyhhRes.title}
                              </button>
                              <div className="flex flex-wrap gap-1 mt-1">
                                {(jyhhRes.tags ?? []).slice(0, 3).map((jyhhTag) => (
                                  <span
                                    key={jyhhTag}
                                    className="px-1.5 py-0.5 rounded bg-surface border border-outline-subtle text-[10px] text-on-surface-muted font-label"
                                  >
                                    {jyhhTag}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-label text-[12px] text-primary font-semibold">
                          {jyhhRes.type}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-on-surface font-medium text-[12px]">{jyhhRes.instrument}</p>
                          <p className="text-on-surface-muted text-[11px]">{jyhhRes.course}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-on-surface-muted">
                          <p>{jyhhRes.dateLabel ?? 'Reciente'}</p>
                          <p>{jyhhRes.durationOrSize}</p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => jyhhSetSelectedMediaId(jyhhRes.id)}
                              className="p-1.5 rounded bg-surface border border-outline text-primary hover:border-primary"
                              title="Abrir / Reproducir"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => jyhhSetSelectedMediaId(jyhhRes.id)}
                              className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface"
                              title="Editar metadatos"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {jyhhCan('media.manage') && (
                              <button
                                type="button"
                                onClick={() => jyhhDeleteMediaResource(jyhhRes.id)}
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
                    {jyhhFilteredMedia.length === 0 && (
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

      
      {jyhhTab === 'importar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          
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
                ref={jyhhFileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(jyhhE) => jyhhHandleFilesSelected(jyhhE.target.files)}
              />
              <button
                type="button"
                onClick={() => jyhhFileInputRef.current?.click()}
                className="px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-bold hover:bg-primary-hover"
              >
                Examinar equipo
              </button>
            </div>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Cola de importación ({jyhhImportQueue.length})
                </h3>
                <span className="font-mono text-[11px] text-success font-semibold">
                  Verificación local: 100%
                </span>
              </div>

              <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden">
                <div
                  className="h-full bg-success transition-all"
                  style={{ width: jyhhImportQueue.length > 0 ? '100%' : '0%' }}
                />
              </div>

              <div className="flex flex-col gap-2">
                {jyhhImportQueue.map((jyhhItem) => (
                  <div
                    key={jyhhItem.id}
                    className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {jyhhIconFor(jyhhItem.type, 'w-4 h-4 text-primary shrink-0')}
                      <div className="min-w-0">
                        <p className="font-body text-[13px] font-semibold text-on-surface truncate">
                          {jyhhItem.name}
                        </p>
                        <p className="font-mono text-[11px] text-on-surface-muted">
                          {jyhhItem.type} · {jyhhItem.sizeLabel}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                        {jyhhItem.status}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          jyhhSetImportQueue((jyhhPrev) => jyhhPrev.filter((jyhhF) => jyhhF.id !== jyhhItem.id))
                        }
                        className="p-1 text-on-surface-muted hover:text-error"
                        aria-label="Quitar de la cola"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {jyhhImportQueue.length === 0 && (
                  <p className="text-[12px] text-on-surface-muted text-center py-4">
                    No hay archivos pendientes. Selecciona archivos con "Examinar equipo".
                  </p>
                )}
              </div>
            </article>
          </section>

          
          <aside className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <h3 className="font-headline text-[16px] font-bold text-on-surface border-b border-outline-subtle pb-2.5">
              Asociar metadatos
            </h3>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Categoría de destino
              </label>
              <select
                value={jyhhImportCategory}
                onChange={(jyhhE) => jyhhSetImportCategory(jyhhE.target.value)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              >
                {JYHH_CATEGORIES.filter((jyhhC) => jyhhC !== 'Todas').map((jyhhC) => (
                  <option key={jyhhC} value={jyhhC}>
                    {jyhhC}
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
                value={jyhhImportInstrument}
                onChange={(jyhhE) => jyhhSetImportInstrument(jyhhE.target.value)}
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
                  value={jyhhImportCourse}
                  onChange={(jyhhE) => jyhhSetImportCourse(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Lección vinculada
                </label>
                <input
                  type="text"
                  value={jyhhImportLesson}
                  onChange={(jyhhE) => jyhhSetImportLesson(jyhhE.target.value)}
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
                value={jyhhImportTagsText}
                onChange={(jyhhE) => jyhhSetImportTagsText(jyhhE.target.value)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Descripción
              </label>
              <textarea
                rows={3}
                value={jyhhImportDescription}
                onChange={(jyhhE) => jyhhSetImportDescription(jyhhE.target.value)}
                className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              />
            </div>

            <label className="flex items-center gap-2 text-[12px] font-label text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={jyhhImportOffline}
                onChange={(jyhhE) => jyhhSetImportOffline(jyhhE.target.checked)}
                className="accent-primary"
              />
              <span>Mantener copia disponible sin conexión en este equipo</span>
            </label>

            <button
              type="button"
              onClick={jyhhHandleFinalizeImport}
              className="w-full py-2.5 rounded bg-primary text-on-primary font-label text-[13px] font-bold hover:bg-primary-hover"
            >
              Finalizar importación ({jyhhImportQueue.length} archivos)
            </button>
          </aside>
        </div>
      )}

      
      {jyhhTab === 'colecciones' && (
        <div className="flex flex-col gap-5">
          {jyhhShowNewCollection && (
            <form
              onSubmit={jyhhHandleCreateCollection}
              className="bg-surface-panel border border-primary/50 rounded-lg p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-4 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Nombre de la colección
                </label>
                <input
                  type="text"
                  required
                  value={jyhhNewColTitle}
                  onChange={(jyhhE) => jyhhSetNewColTitle(jyhhE.target.value)}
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
                  value={jyhhNewColDesc}
                  onChange={(jyhhE) => jyhhSetNewColDesc(jyhhE.target.value)}
                  placeholder="Audios, partituras y notas del repertorio..."
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Categoría asociada
                </label>
                <select
                  value={jyhhNewColCategory}
                  onChange={(jyhhE) => jyhhSetNewColCategory(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[12px]"
                >
                  {JYHH_CATEGORIES.filter((jyhhC) => jyhhC !== 'Todas').map((jyhhC) => (
                    <option key={jyhhC} value={jyhhC}>
                      {jyhhC}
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
                  onClick={() => jyhhSetShowNewCollection(false)}
                  className="py-2 px-3 rounded bg-surface border border-outline text-on-surface-muted font-label text-[12px]"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {jyhhCollections.map((jyhhCol) => (
              <article
                key={jyhhCol.id}
                className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4 hover:border-primary/60 transition-colors"
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded bg-primary-muted flex items-center justify-center">
                      <FolderOpen className="w-5 h-5 text-primary" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface-muted">
                      {jyhhCol.fileCount} archivos
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-headline text-[16px] font-bold text-on-surface">
                        {jyhhCol.title}
                      </h3>
                      {jyhhCol.featured && (
                        <span className="px-2 py-0.5 rounded bg-primary-muted text-on-primary-muted font-label text-[10px] font-semibold">
                          Destacada
                        </span>
                      )}
                    </div>
                    <p className="font-body text-[12px] text-on-surface-muted mt-1 leading-relaxed">
                      {jyhhCol.description}
                    </p>
                  </div>
                </div>

                <footer className="pt-3 border-t border-outline-subtle flex items-center justify-between gap-2">
                  <span className="font-label text-[11px] text-on-surface-muted">
                    {jyhhCol.categoryFilter ?? 'Mixto'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        jyhhShowToast(`Carpeta "${jyhhCol.title}" lista para sincronización local.`)
                      }
                      className="px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface font-label text-[11px]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => jyhhOpenCollectionFolder(jyhhCol)}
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
