// Puno MusicLab · Autor: JYHH · 2026
import React, { useMemo, useState } from 'react';
import {
  Search,
  Users,
  Sparkles,
  Music,
  BookOpen,
  ListMusic,
  Landmark,
  ArrowLeft,
  PlayCircle,
  Video,
  Headphones,
  FileMusic,
  ExternalLink,
  ChevronRight,
  ImagePlus,
  FileAudio,
  CheckCircle2,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { ASSETS } from '../data/seedData';
import { MediaImage } from '../components/MediaImage';
import { soundEngine } from '../audio/soundEngine';
import { CulturalEntry } from '../types/musiclab';

type CultureTab = 'inicio' | 'explorar' | 'repertorio' | 'gestion';

export const CultureView: React.FC = () => {
  const {
    culture,
    repertoire,
    instruments,
    courses,
    setRoute,
    setClassroomTab,
    openInstrumentDetail,
    openCourseDetail,
    openPlayerWithTrack,
    saveCultureEntry,
    showToast,
  } = useMusicLab();

  const [tab, setTab] = useState<CultureTab>('inicio');
  const [selectedCultureId, setSelectedCultureId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('Puno');
  const [provinceFilter, setProvinceFilter] = useState('Todas');
  const [districtFilter, setDistrictFilter] = useState('Todos');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [instrumentFilter, setInstrumentFilter] = useState('Todos');
  const [levelFilter, setLevelFilter] = useState('Todos');

  // Editorial form state (GestionContenidosCulturales.html)
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [formTitle, setFormTitle] = useState('Tarkada de Candarave y Juli');
  const [formRegion, setFormRegion] = useState('Puno');
  const [formProvince, setFormProvince] = useState('Chucuito · Juli');
  const [formCategory, setFormCategory] = useState<CulturalEntry['category']>('Danza y Música');
  const [formDetails, setFormDetails] = useState(
    'Interpretada en época de lluvias y carnavales con tropas de tarkas en distintas tallas (licu, mala y chuli). Cada comunidad define su propia afinación y repertorio estacional.'
  );
  const [formSources, setFormSources] = useState(
    'Validado por docentes del Conservatorio Regional de Puno y cultores de Juli. Registro de campo 2026.'
  );
  const [formInstruments, setFormInstruments] = useState<string[]>([
    'Quena andina',
    'Bombo andino',
  ]);
  const [formCourse, setFormCourse] = useState('Percusión tradicional puneña');
  const [formLesson, setFormLesson] = useState('Lección 1.3 · Patrones rítmicos de carnaval');
  const [attachedMediaLabel, setAttachedMediaLabel] = useState(
    '2 fotos · 1 audio MP3 · 1 partitura PDF adjunta'
  );

  const selectedEntry = useMemo(
    () => culture.find((c) => c.id === selectedCultureId) ?? culture[0],
    [culture, selectedCultureId]
  );

  const filteredCulture = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return culture.filter((entry) => {
      if (regionFilter !== 'Puno' && (entry.region ?? 'Puno') !== regionFilter) return false;
      if (provinceFilter !== 'Todas' && !entry.province.includes(provinceFilter)) return false;
      if (
        districtFilter !== 'Todos' &&
        !(entry.district ?? '').toLowerCase().includes(districtFilter.toLowerCase())
      ) {
        return false;
      }
      if (categoryFilter !== 'Todas' && entry.category !== categoryFilter) return false;
      if (
        instrumentFilter !== 'Todos' &&
        !entry.instrumentsUsed.some((i) => i.toLowerCase().includes(instrumentFilter.toLowerCase()))
      ) {
        return false;
      }
      if (levelFilter !== 'Todos' && (entry.level ?? 'Básico') !== levelFilter) return false;
      if (
        q &&
        !entry.title.toLowerCase().includes(q) &&
        !entry.province.toLowerCase().includes(q) &&
        !entry.summary.toLowerCase().includes(q) &&
        !(entry.district ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    culture,
    searchQuery,
    regionFilter,
    provinceFilter,
    districtFilter,
    categoryFilter,
    instrumentFilter,
    levelFilter,
  ]);

  const handlePlayTimbre = (id: string, timbre: 'zampona' | 'charango' | 'bombo') => {
    soundEngine.playDemoForTimbre(timbre);
    setPlayingId(id);
    window.setTimeout(() => {
      setPlayingId((cur) => (cur === id ? null : cur));
    }, 2400);
  };

  const openTraditionDetail = (id: string) => {
    setSelectedCultureId(id);
  };

  const startEditingTradition = (entry: CulturalEntry) => {
    setEditingId(entry.id);
    setFormTitle(entry.title);
    setFormRegion(entry.region ?? 'Puno');
    setFormProvince(entry.province);
    setFormCategory(entry.category);
    setFormDetails(entry.details);
    setFormSources(entry.sources ?? 'Conservatorio Regional de Puno · Archivo 2026.');
    setFormInstruments(entry.instrumentsUsed);
    setFormCourse(entry.linkedCourse ?? 'Ensamble de sikuris');
    setFormLesson(entry.linkedLesson ?? 'Lección 2.1 · Diálogo rítmico Ira y Arca');
    setSelectedCultureId(null);
    setTab('gestion');
  };

  const handlePublishCulture = (status: 'Publicado' | 'Borrador') => {
    if (!formTitle.trim()) {
      showToast('Ingresa el nombre de la tradición.');
      return;
    }
    saveCultureEntry({
      id: editingId,
      title: formTitle.trim(),
      region: formRegion,
      province: formProvince.trim() || 'Puno',
      district: formProvince.split('·')[1]?.trim() || 'Altiplano',
      category: formCategory,
      level: 'Básico',
      status,
      summary: formDetails.trim().slice(0, 140),
      details: formDetails.trim(),
      musicalTraits: 'Registro etnomusicológico validado por docentes y cultores de Puno.',
      sources: formSources.trim(),
      instrumentsUsed: formInstruments.length > 0 ? formInstruments : ['Zampoña / Siku'],
      timbre: formInstruments.some((i) => i.toLowerCase().includes('charango'))
        ? 'charango'
        : formInstruments.some((i) => i.toLowerCase().includes('bombo'))
        ? 'bombo'
        : 'zampona',
      image: ASSETS.punoCulture,
      linkedCourse: formCourse,
      linkedLesson: formLesson,
    });
    setEditingId(undefined);
    setTab('explorar');
  };

  // DETAIL VIEW (DetalleTradicion.html)
  if (selectedCultureId && selectedEntry) {
    return (
      <div className="flex flex-col gap-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-panel border border-outline rounded-lg px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedCultureId(null);
                setTab('explorar');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tradiciones</span>
            </button>
            <h2 className="font-headline text-[18px] font-bold text-on-surface">
              {selectedEntry.title}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-success text-on-success font-label text-[11px] font-semibold">
              Validado por cultores
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => startEditingTradition(selectedEntry)}
              className="px-3.5 py-1.5 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold whitespace-nowrap"
            >
              Editar ficha
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedCultureId(null);
                setTab('repertorio');
              }}
              className="px-3.5 py-1.5 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[12px] font-semibold whitespace-nowrap"
            >
              Ver repertorio
            </button>
          </div>
        </div>

        {/* Two Column Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
              <div className="h-48 bg-surface">
                <MediaImage
                  src={selectedEntry.image ?? ASSETS.punoCulture}
                  alt={selectedEntry.title}
                  fallbackLabel={selectedEntry.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-[12px] font-semibold text-primary">
                    Región {selectedEntry.region ?? 'Puno'} · {selectedEntry.province}
                    {selectedEntry.district ? ` (${selectedEntry.district})` : ''}
                  </span>
                  <span className="font-mono text-[12px] text-on-surface-muted">
                    Ficha {selectedEntry.code ?? 'CUL-PUN-003'}
                  </span>
                </div>
                <p className="font-body text-[13px] text-on-surface leading-relaxed">
                  {selectedEntry.summary}
                </p>
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="flex flex-col gap-1.5">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Historia y contexto cultural
                </h3>
                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {selectedEntry.details}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Características y ritmos
                </h3>
                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {selectedEntry.musicalTraits ??
                    'Compases binarios de 2/4 en marcha y huayño con diálogo instrumental comunitario.'}
                </p>
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Fuentes y validación comunitaria
              </h3>
              <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                {selectedEntry.sources ??
                  'Revisado por el Prof. Carlos Mamani y maestros cultores de Puno. Archivo Regional 2024–2026.'}
              </p>
            </section>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Instrumentos utilizados
              </h3>
              <div className="flex flex-wrap gap-2">
                {selectedEntry.instrumentsUsed.map((instName) => {
                  const matched = instruments.find((i) =>
                    i.name.toLowerCase().includes(instName.toLowerCase().split(' ')[0])
                  );
                  return (
                    <button
                      key={instName}
                      type="button"
                      onClick={() =>
                        matched ? openInstrumentDetail(matched.id) : setRoute('instruments')
                      }
                      className="px-3 py-1.5 rounded bg-surface-subtle border border-outline hover:border-primary font-label text-[12px] text-on-surface"
                    >
                      {instName}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Grabaciones de audio y video
                </h3>
                <button
                  type="button"
                  onClick={() => setRoute('media')}
                  className="font-label text-[12px] text-primary hover:underline whitespace-nowrap"
                >
                  Abrir en Biblioteca
                </button>
              </div>

              <div className="p-3 rounded bg-surface-subtle border border-outline flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <PlayCircle className="w-5 h-5 text-primary shrink-0" />
                  <div className="flex flex-col">
                    <span className="font-label text-[13px] font-semibold text-on-surface">
                      {selectedEntry.title} (Campo)
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                      Audio · 02:45
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePlayTimbre(selectedEntry.id, selectedEntry.timbre)}
                    className="font-label text-[12px] text-primary hover:underline"
                  >
                    {playingId === selectedEntry.id ? 'Sonando...' : 'Escuchar'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openPlayerWithTrack(
                        selectedEntry.timbre === 'charango'
                          ? 'huayno-charango'
                          : selectedEntry.timbre === 'bombo'
                          ? 'bombo-andino'
                          : 'sikuri-taquile'
                      )
                    }
                    className="font-label text-[12px] text-on-surface-muted hover:text-on-surface"
                  >
                    Aula
                  </button>
                </div>
              </div>

              <div className="p-3 rounded bg-surface-subtle border border-outline flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Video className="w-5 h-5 text-primary shrink-0" />
                  <div className="flex flex-col">
                    <span className="font-label text-[13px] font-semibold text-on-surface">
                      Técnica de ejecución en grupo
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                      Video · 04:12
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('media')}
                  className="font-label text-[12px] text-primary hover:underline"
                >
                  Ver recurso
                </button>
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2.5">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Repertorios y cursos vinculados
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedCultureId(null);
                  setTab('repertorio');
                }}
                className="p-2.5 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center justify-between text-left"
              >
                <span className="font-body text-[13px] text-on-surface">
                  Repertorio: {selectedEntry.title}
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-muted" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const matchedCourse = courses.find((c) =>
                    c.title.toLowerCase().includes((selectedEntry.linkedCourse ?? 'sikuri').toLowerCase().split(' ')[0])
                  );
                  if (matchedCourse) openCourseDetail(matchedCourse.id);
                  else setRoute('courses');
                }}
                className="p-2.5 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center justify-between text-left"
              >
                <span className="font-body text-[13px] text-on-surface">
                  Curso: {selectedEntry.linkedCourse ?? 'Ensamble de sikuris'}
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-muted" />
              </button>
              <button
                type="button"
                onClick={() => setRoute('lessons')}
                className="p-2.5 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center justify-between text-left"
              >
                <span className="font-body text-[13px] text-on-surface">
                  {selectedEntry.linkedLesson ?? 'Lección 2.2 · Diálogo rítmico Ira y Arca'}
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-muted" />
              </button>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Sub-navigation Strip + Region Badge / Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Navegación de Cultura Musical"
          className="flex flex-wrap items-center gap-1.5 bg-surface-panel border border-outline rounded-lg p-1.5"
        >
          {(
            [
              { id: 'inicio', label: 'Inicio' },
              { id: 'explorar', label: 'Explorar tradiciones' },
              { id: 'repertorio', label: 'Repertorio musical' },
              { id: 'gestion', label: 'Gestión de contenidos' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {tab === 'inicio' && (
          <div className="flex items-center gap-2 bg-surface-panel border border-outline rounded-lg px-3 py-2">
            <span className="font-label text-[11px] text-on-surface-muted">Región activa:</span>
            <span className="font-label text-[11px] font-semibold text-primary">
              Puno (Altiplano)
            </span>
            <span className="text-outline">|</span>
            <span className="font-body text-[12px] text-on-surface-muted hidden xl:inline">
              Estructura lista para Cusco, Ayacucho y más
            </span>
          </div>
        )}

        {tab === 'explorar' && (
          <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
            {filteredCulture.length} tradiciones de Puno
          </span>
        )}

        {tab === 'repertorio' && (
          <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
            {repertoire.length} piezas destacadas · 26 catalogadas
          </span>
        )}

        {tab === 'gestion' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePublishCulture('Borrador')}
              className="px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Guardar borrador
            </button>
            <button
              type="button"
              onClick={() => handlePublishCulture('Publicado')}
              className="px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Publicar contenido
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: INICIO (InicioCulturaMusical.html) */}
      {tab === 'inicio' && (
        <div className="flex flex-col gap-5">
          {/* Presentation Banner + Search */}
          <section className="bg-surface-panel border border-outline rounded-lg p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-7 flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex px-2.5 py-0.5 rounded bg-primary-muted text-primary font-label text-[11px] font-semibold">
                  Patrimonio Musical del Perú
                </span>
                <span className="font-label text-[11px] font-semibold text-success">
                  Validado por docentes y cultores locales
                </span>
              </div>
              <h2 className="font-headline text-[22px] font-bold text-on-surface">
                Biblioteca Educativa de Cultura Musical
              </h2>
              <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                Explora danzas, festividades, conjuntos, instrumentos y repertorios de Puno con
                contexto histórico respetuoso de cada comunidad.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setTab('explorar');
              }}
              className="lg:col-span-5 flex flex-col gap-2"
            >
              <label htmlFor="search-cultura" className="font-label text-[11px] text-on-surface-muted">
                Buscador de contenidos culturales
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 relative flex items-center bg-surface border border-outline rounded focus-within:border-primary">
                  <Search className="w-4 h-4 text-on-surface-muted ml-3 shrink-0" />
                  <input
                    id="search-cultura"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar danza, festividad, comunidad o pieza..."
                    className="w-full bg-transparent border-0 text-[13px] text-on-surface placeholder:text-on-surface-muted focus:outline-none py-2 px-2.5"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[13px] font-semibold whitespace-nowrap"
                >
                  Explorar
                </button>
              </div>
            </form>
          </section>

          {/* 6 Quick Access Categories */}
          <section
            aria-label="Accesos temáticos"
            className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4"
          >
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('Danza y Música');
                setTab('explorar');
              }}
              className="bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary flex flex-col gap-2 text-left"
            >
              <Users className="w-5 h-5 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Danzas tradicionales
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                14 registros
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCategoryFilter('Festividad');
                setTab('explorar');
              }}
              className="bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary flex flex-col gap-2 text-left"
            >
              <Sparkles className="w-5 h-5 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Festividades
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                8 registros
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCategoryFilter('Conjunto musical');
                setTab('explorar');
              }}
              className="bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary flex flex-col gap-2 text-left"
            >
              <Music className="w-5 h-5 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Conjuntos musicales
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                11 registros
              </span>
            </button>

            <button
              type="button"
              onClick={() => setRoute('instruments')}
              className="bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary flex flex-col gap-2 text-left"
            >
              <BookOpen className="w-5 h-5 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Instrumentos tradicionales
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                12 fichas
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('repertorio')}
              className="bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary flex flex-col gap-2 text-left"
            >
              <ListMusic className="w-5 h-5 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Repertorios musicales
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                26 piezas
              </span>
            </button>

            <button
              type="button"
              onClick={() => openTraditionDetail(culture[0]?.id ?? 'cul-1')}
              className="bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary flex flex-col gap-2 text-left"
            >
              <Landmark className="w-5 h-5 text-primary" />
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Historia y patrimonio
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                9 artículos
              </span>
            </button>
          </section>

          {/* Featured Puno Content */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-on-surface">
                Contenidos destacados de Puno
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('Todas');
                  setTab('explorar');
                }}
                className="font-label text-[12px] font-semibold text-primary hover:underline"
              >
                Ver catálogo completo
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[culture[0], culture[6] ?? culture[1], culture[3] ?? culture[2]]
                .filter(Boolean)
                .map((entry) => (
                  <article
                    key={entry.id}
                    className="bg-surface-panel border border-outline rounded-lg overflow-hidden flex flex-col"
                  >
                    <div className="h-36 bg-surface">
                      <MediaImage
                        src={entry.image ?? ASSETS.punoCulture}
                        alt={entry.title}
                        fallbackLabel={entry.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 flex flex-col gap-1.5 flex-1 justify-between">
                      <div className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-semibold text-primary">
                          {entry.category} · {entry.district ?? entry.province}
                        </span>
                        <h3 className="font-headline text-[15px] font-bold text-on-surface">
                          {entry.title}
                        </h3>
                        <p className="font-body text-[13px] text-on-surface-muted">
                          {entry.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openTraditionDetail(entry.id)}
                        className="inline-flex items-center gap-1 font-label text-[12px] font-semibold text-primary hover:underline pt-1 w-fit"
                      >
                        <span>Explorar ficha</span>
                      </button>
                    </div>
                  </article>
                ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: EXPLORAR TRADICIONES (ExplorarTradiciones.html) */}
      {tab === 'explorar' && (
        <div className="flex flex-col gap-4">
          <section
            aria-label="Filtros territoriales y culturales"
            className="bg-surface-panel border border-outline rounded-lg p-4 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5"
          >
            <select
              aria-label="Filtrar por región"
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Puno">Región: Puno</option>
              <option value="Cusco">Cusco (Próximamente)</option>
              <option value="Ayacucho">Ayacucho (Próximamente)</option>
            </select>
            <select
              aria-label="Filtrar por provincia"
              value={provinceFilter}
              onChange={(e) => setProvinceFilter(e.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Todas">Todas las provincias</option>
              <option value="Puno">Puno</option>
              <option value="Lampa">Lampa</option>
              <option value="Moho">Moho</option>
              <option value="Chucuito">Chucuito</option>
            </select>
            <select
              aria-label="Filtrar por distrito o comunidad"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Todos">Distrito / comunidad</option>
              <option value="Taquile">Taquile</option>
              <option value="Conima">Conima</option>
              <option value="Paratía">Paratía</option>
              <option value="Juli">Juli</option>
            </select>
            <select
              aria-label="Filtrar por tipo de manifestación"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Todas">Manifestación: Todas</option>
              <option value="Danza y Música">Danza y Música</option>
              <option value="Festividad">Festividad</option>
              <option value="Conjunto musical">Conjunto musical</option>
            </select>
            <select
              aria-label="Filtrar por instrumento"
              value={instrumentFilter}
              onChange={(e) => setInstrumentFilter(e.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Todos">Instrumento: Todos</option>
              <option value="Zampoña">Zampoña / Siku</option>
              <option value="Charango">Charango</option>
              <option value="Quena">Quena / Tarka / Pinkillo</option>
              <option value="Bombo">Bombo andino</option>
              <option value="Saxofón">Saxofón</option>
            </select>
            <select
              aria-label="Filtrar por nivel educativo"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Todos">Nivel: Todos</option>
              <option value="Básico">Básico</option>
              <option value="Intermedio">Intermedio</option>
              <option value="Avanzado">Avanzado</option>
            </select>
          </section>

          {filteredCulture.length === 0 ? (
            <div className="bg-surface-panel border border-outline rounded-lg p-8 text-center flex flex-col items-center gap-3">
              <p className="font-body text-[13px] text-on-surface-muted">
                No se encontraron tradiciones con los filtros seleccionados.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setRegionFilter('Puno');
                  setProvinceFilter('Todas');
                  setDistrictFilter('Todos');
                  setCategoryFilter('Todas');
                  setInstrumentFilter('Todos');
                  setLevelFilter('Todos');
                }}
                className="px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold"
              >
                Restablecer filtros
              </button>
            </div>
          ) : (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {filteredCulture.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => openTraditionDetail(entry.id)}
                  className="bg-surface-panel border border-outline rounded-lg overflow-hidden hover:border-primary flex flex-col text-left transition-colors"
                >
                  <div className="h-28 w-full bg-surface">
                    <MediaImage
                      src={entry.image ?? ASSETS.punoCulture}
                      alt={entry.title}
                      fallbackLabel={entry.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 flex flex-col gap-1">
                    <span className="font-label text-[11px] font-semibold text-primary">
                      {entry.category} · {entry.district ?? entry.province}
                    </span>
                    <h2 className="font-headline text-[15px] font-bold text-on-surface">
                      {entry.title}
                    </h2>
                    <span className="font-body text-[12px] text-on-surface-muted line-clamp-2">
                      {entry.summary}
                    </span>
                  </div>
                </button>
              ))}
            </section>
          )}
        </div>
      )}

      {/* TAB 3: REPERTORIO MUSICAL (RepertorioMusical.html) */}
      {tab === 'repertorio' && (
        <section
          aria-label="Biblioteca de repertorios y piezas musicales"
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
        >
          {repertoire.map((piece) => (
            <article
              key={piece.id}
              className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4 justify-between"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-[11px] font-semibold text-primary">
                    {piece.tradition}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded bg-surface-subtle border border-outline font-label text-[11px] font-semibold ${
                      piece.level === 'Intermedio' ? 'text-primary' : 'text-on-surface'
                    }`}
                  >
                    {piece.level}
                  </span>
                </div>

                <h2 className="font-headline text-[18px] font-bold text-on-surface">
                  {piece.title}
                </h2>

                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {piece.description}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {piece.formats.map((fmt) => (
                    <span
                      key={fmt}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-subtle border border-outline font-label text-[11px] text-on-surface"
                    >
                      {fmt.toLowerCase().includes('audio') ? (
                        <Headphones className="w-3.5 h-3.5 text-primary" />
                      ) : fmt.toLowerCase().includes('video') ? (
                        <Video className="w-3.5 h-3.5 text-primary" />
                      ) : (
                        <FileMusic className="w-3.5 h-3.5 text-primary" />
                      )}
                      <span>{fmt}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-outline flex flex-wrap items-center justify-between gap-2">
                <span className="font-body text-[12px] text-on-surface-muted">{piece.credit}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (piece.targetTab === 'reproductor' && piece.trackId) {
                      openPlayerWithTrack(piece.trackId);
                    } else {
                      setClassroomTab(piece.targetTab);
                      setRoute('classroom');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[12px] font-semibold whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir en Aula de Música</span>
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* TAB 4: GESTIÓN DE CONTENIDOS (GestionContenidosCulturales.html) */}
      {tab === 'gestion' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column */}
          <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-[18px] font-bold text-on-surface">
                {editingId ? 'Editar ficha cultural' : 'Registrar o editar tradición cultural'}
              </h2>
              <span className="px-2.5 py-0.5 rounded bg-warning text-on-warning font-label text-[11px] font-semibold">
                En revisión local
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="trad-nombre" className="font-label text-[13px] font-semibold text-on-surface">
                Nombre de la tradición
              </label>
              <input
                id="trad-nombre"
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="trad-region" className="font-label text-[13px] font-semibold text-on-surface">
                  Región
                </label>
                <select
                  id="trad-region"
                  value={formRegion}
                  onChange={(e) => setFormRegion(e.target.value)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="Puno">Puno</option>
                  <option value="Cusco">Cusco</option>
                  <option value="Ayacucho">Ayacucho</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="trad-provincia"
                  className="font-label text-[13px] font-semibold text-on-surface"
                >
                  Provincia / Localidad
                </label>
                <input
                  id="trad-provincia"
                  type="text"
                  value={formProvince}
                  onChange={(e) => setFormProvince(e.target.value)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="trad-tipo" className="font-label text-[13px] font-semibold text-on-surface">
                  Manifestación
                </label>
                <select
                  id="trad-tipo"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as CulturalEntry['category'])}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="Danza y Música">Danza y música</option>
                  <option value="Festividad">Festividad</option>
                  <option value="Conjunto musical">Conjunto musical</option>
                  <option value="Organología">Organología</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="trad-info" className="font-label text-[13px] font-semibold text-on-surface">
                Información cultural e historia (indicando variantes locales)
              </label>
              <textarea
                id="trad-info"
                rows={3}
                value={formDetails}
                onChange={(e) => setFormDetails(e.target.value)}
                className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="trad-fuentes" className="font-label text-[13px] font-semibold text-on-surface">
                Fuentes, referencias y validadores locales
              </label>
              <textarea
                id="trad-fuentes"
                rows={2}
                value={formSources}
                onChange={(e) => setFormSources(e.target.value)}
                className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>
          </section>

          {/* Right Column */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Fotografías, videos, audios y partituras
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAttachedMediaLabel('3 fotos · 1 video MP4 · 1 audio MP3 · 1 partitura PDF');
                    showToast('Fotografías vinculadas desde la Biblioteca Multimedia.');
                  }}
                  className="p-3 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center gap-2 text-on-surface font-label text-[12px]"
                >
                  <ImagePlus className="w-4 h-4 text-primary shrink-0" />
                  <span>Añadir fotos/video</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedMediaLabel('2 fotos · 2 audios WAV/MP3 · 1 partitura PDF');
                    showToast('Audio y partitura adjuntados al registro cultural.');
                  }}
                  className="p-3 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center gap-2 text-on-surface font-label text-[12px]"
                >
                  <FileAudio className="w-4 h-4 text-primary shrink-0" />
                  <span>Subir audio/partitura</span>
                </button>
              </div>
              <span className="font-mono text-[11px] text-on-surface-muted inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                <span>{attachedMediaLabel}</span>
              </span>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Instrumentos relacionados
              </h3>
              <div className="flex flex-wrap gap-2">
                {['Tarka', 'Zampoña / Siku', 'Charango', 'Quena andina', 'Bombo andino', 'Saxofón'].map(
                  (instLabel) => {
                    const active = formInstruments.includes(instLabel);
                    return (
                      <button
                        key={instLabel}
                        type="button"
                        onClick={() =>
                          setFormInstruments((prev) =>
                            prev.includes(instLabel)
                              ? prev.filter((i) => i !== instLabel)
                              : [...prev, instLabel]
                          )
                        }
                        className={`px-3 py-1 rounded border font-label text-[12px] font-semibold transition-colors ${
                          active
                            ? 'bg-primary-muted border-primary text-primary'
                            : 'bg-surface-subtle border-outline text-on-surface hover:border-primary/60'
                        }`}
                      >
                        {instLabel}
                      </button>
                    );
                  }
                )}
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Vincular con cursos y lecciones
              </h3>
              <select
                aria-label="Vincular curso"
                value={formCourse}
                onChange={(e) => setFormCourse(e.target.value)}
                className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.title}>
                    Curso: {c.title}
                  </option>
                ))}
              </select>
              <select
                aria-label="Vincular lección"
                value={formLesson}
                onChange={(e) => setFormLesson(e.target.value)}
                className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="Lección 1.3 · Patrones rítmicos de carnaval">
                  Lección 1.3 · Patrones rítmicos de carnaval
                </option>
                <option value="Lección 2.1 · Diálogo rítmico Ira y Arca">
                  Lección 2.1 · Diálogo rítmico Ira y Arca
                </option>
                <option value="Lección 3.1 · Ayarachi ceremonial">
                  Lección 3.1 · Ayarachi ceremonial
                </option>
              </select>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
