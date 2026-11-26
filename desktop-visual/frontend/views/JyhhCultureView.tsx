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
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JYHH_ASSETS } from '../data/JyhhSeedData';
import { JyhhMediaImage } from '../components/JyhhMediaImage';
import { jyhhSoundEngine } from '../audio/JyhhSoundEngine';
import { JyhhCulturalEntry } from '../types/JyhhMusiclab';

type JyhhCultureTab = 'inicio' | 'explorar' | 'repertorio' | 'gestion';

export const JyhhCultureView: React.FC = () => {
  const {
    culture: jyhhCulture,
    repertoire: jyhhRepertoire,
    instruments: jyhhInstruments,
    courses: jyhhCourses,
    setRoute: jyhhSetRoute,
    setClassroomTab: jyhhSetClassroomTab,
    openInstrumentDetail: jyhhOpenInstrumentDetail,
    openCourseDetail: jyhhOpenCourseDetail,
    openPlayerWithTrack: jyhhOpenPlayerWithTrack,
    saveCultureEntry: jyhhSaveCultureEntry,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();

  const [jyhhTab, jyhhSetTab] = useState<JyhhCultureTab>('inicio');
  const [jyhhSelectedCultureId, jyhhSetSelectedCultureId] = useState<string | null>(null);
  const [jyhhPlayingId, jyhhSetPlayingId] = useState<string | null>(null);

  const [jyhhSearchQuery, jyhhSetSearchQuery] = useState('');
  const [jyhhRegionFilter, jyhhSetRegionFilter] = useState('Puno');
  const [jyhhProvinceFilter, jyhhSetProvinceFilter] = useState('Todas');
  const [jyhhDistrictFilter, jyhhSetDistrictFilter] = useState('Todos');
  const [jyhhCategoryFilter, jyhhSetCategoryFilter] = useState('Todas');
  const [jyhhInstrumentFilter, jyhhSetInstrumentFilter] = useState('Todos');
  const [jyhhLevelFilter, jyhhSetLevelFilter] = useState('Todos');

  const [jyhhEditingId, jyhhSetEditingId] = useState<string | undefined>(undefined);
  const [jyhhFormTitle, jyhhSetFormTitle] = useState('Tarkada de Candarave y Juli');
  const [jyhhFormRegion, jyhhSetFormRegion] = useState('Puno');
  const [jyhhFormProvince, jyhhSetFormProvince] = useState('Chucuito · Juli');
  const [jyhhFormCategory, jyhhSetFormCategory] = useState<JyhhCulturalEntry['category']>('Danza y Música');
  const [jyhhFormDetails, jyhhSetFormDetails] = useState(
    'Interpretada en época de lluvias y carnavales con tropas de tarkas en distintas tallas (licu, mala y chuli). Cada comunidad define su propia afinación y repertorio estacional.'
  );
  const [jyhhFormSources, jyhhSetFormSources] = useState(
    'Validado por docentes del Conservatorio Regional de Puno y cultores de Juli. Registro de campo 2026.'
  );
  const [jyhhFormInstruments, jyhhSetFormInstruments] = useState<string[]>([
    'Quena andina',
    'Bombo andino',
  ]);
  const [jyhhFormCourse, jyhhSetFormCourse] = useState('Percusión tradicional puneña');
  const [jyhhFormLesson, jyhhSetFormLesson] = useState('Lección 1.3 · Patrones rítmicos de carnaval');
  const [jyhhAttachedMediaLabel, jyhhSetAttachedMediaLabel] = useState(
    '2 fotos · 1 audio MP3 · 1 partitura PDF adjunta'
  );

  const jyhhSelectedEntry = useMemo(
    () => jyhhCulture.find((jyhhC) => jyhhC.id === jyhhSelectedCultureId) ?? jyhhCulture[0],
    [jyhhCulture, jyhhSelectedCultureId]
  );

  const jyhhFilteredCulture = useMemo(() => {
    const jyhhQ = jyhhSearchQuery.trim().toLowerCase();
    return jyhhCulture.filter((jyhhEntry) => {
      if (jyhhRegionFilter !== 'Puno' && (jyhhEntry.region ?? 'Puno') !== jyhhRegionFilter) return false;
      if (jyhhProvinceFilter !== 'Todas' && !jyhhEntry.province.includes(jyhhProvinceFilter)) return false;
      if (
        jyhhDistrictFilter !== 'Todos' &&
        !(jyhhEntry.district ?? '').toLowerCase().includes(jyhhDistrictFilter.toLowerCase())
      ) {
        return false;
      }
      if (jyhhCategoryFilter !== 'Todas' && jyhhEntry.category !== jyhhCategoryFilter) return false;
      if (
        jyhhInstrumentFilter !== 'Todos' &&
        !jyhhEntry.instrumentsUsed.some((jyhhI) => jyhhI.toLowerCase().includes(jyhhInstrumentFilter.toLowerCase()))
      ) {
        return false;
      }
      if (jyhhLevelFilter !== 'Todos' && (jyhhEntry.level ?? 'Básico') !== jyhhLevelFilter) return false;
      if (
        jyhhQ &&
        !jyhhEntry.title.toLowerCase().includes(jyhhQ) &&
        !jyhhEntry.province.toLowerCase().includes(jyhhQ) &&
        !jyhhEntry.summary.toLowerCase().includes(jyhhQ) &&
        !(jyhhEntry.district ?? '').toLowerCase().includes(jyhhQ)
      ) {
        return false;
      }
      return true;
    });
  }, [
    jyhhCulture,
    jyhhSearchQuery,
    jyhhRegionFilter,
    jyhhProvinceFilter,
    jyhhDistrictFilter,
    jyhhCategoryFilter,
    jyhhInstrumentFilter,
    jyhhLevelFilter,
  ]);

  const jyhhHandlePlayTimbre = (jyhhId: string, jyhhTimbre: 'zampona' | 'charango' | 'bombo') => {
    jyhhSoundEngine.playDemoForTimbre(jyhhTimbre);
    jyhhSetPlayingId(jyhhId);
    window.setTimeout(() => {
      jyhhSetPlayingId((jyhhCur) => (jyhhCur === jyhhId ? null : jyhhCur));
    }, 2400);
  };

  const jyhhOpenTraditionDetail = (jyhhId: string) => {
    jyhhSetSelectedCultureId(jyhhId);
  };

  const jyhhStartEditingTradition = (jyhhEntry: JyhhCulturalEntry) => {
    jyhhSetEditingId(jyhhEntry.id);
    jyhhSetFormTitle(jyhhEntry.title);
    jyhhSetFormRegion(jyhhEntry.region ?? 'Puno');
    jyhhSetFormProvince(jyhhEntry.province);
    jyhhSetFormCategory(jyhhEntry.category);
    jyhhSetFormDetails(jyhhEntry.details);
    jyhhSetFormSources(jyhhEntry.sources ?? 'Conservatorio Regional de Puno · Archivo 2026.');
    jyhhSetFormInstruments(jyhhEntry.instrumentsUsed);
    jyhhSetFormCourse(jyhhEntry.linkedCourse ?? 'Ensamble de sikuris');
    jyhhSetFormLesson(jyhhEntry.linkedLesson ?? 'Lección 2.1 · Diálogo rítmico Ira y Arca');
    jyhhSetSelectedCultureId(null);
    jyhhSetTab('gestion');
  };

  const jyhhHandlePublishCulture = (jyhhStatus: 'Publicado' | 'Borrador') => {
    if (!jyhhFormTitle.trim()) {
      jyhhShowToast('Ingresa el nombre de la tradición.');
      return;
    }
    jyhhSaveCultureEntry({
      id: jyhhEditingId,
      title: jyhhFormTitle.trim(),
      region: jyhhFormRegion,
      province: jyhhFormProvince.trim() || 'Puno',
      district: jyhhFormProvince.split('·')[1]?.trim() || 'Altiplano',
      category: jyhhFormCategory,
      level: 'Básico',
      status: jyhhStatus,
      summary: jyhhFormDetails.trim().slice(0, 140),
      details: jyhhFormDetails.trim(),
      musicalTraits: 'Registro etnomusicológico validado por docentes y cultores de Puno.',
      sources: jyhhFormSources.trim(),
      instrumentsUsed: jyhhFormInstruments.length > 0 ? jyhhFormInstruments : ['Zampoña / Siku'],
      timbre: jyhhFormInstruments.some((jyhhI) => jyhhI.toLowerCase().includes('charango'))
        ? 'charango'
        : jyhhFormInstruments.some((jyhhI) => jyhhI.toLowerCase().includes('bombo'))
        ? 'bombo'
        : 'zampona',
      image: JYHH_ASSETS.punoCulture,
      linkedCourse: jyhhFormCourse,
      linkedLesson: jyhhFormLesson,
    });
    jyhhSetEditingId(undefined);
    jyhhSetTab('explorar');
  };

  if (jyhhSelectedCultureId && jyhhSelectedEntry) {
    return (
      <div className="flex flex-col gap-5">
        { }
        <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-panel border border-outline rounded-lg px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                jyhhSetSelectedCultureId(null);
                jyhhSetTab('explorar');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tradiciones</span>
            </button>
            <h2 className="font-headline text-[18px] font-bold text-on-surface">
              {jyhhSelectedEntry.title}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-success text-on-success font-label text-[11px] font-semibold">
              Validado por cultores
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => jyhhStartEditingTradition(jyhhSelectedEntry)}
              className="px-3.5 py-1.5 rounded bg-surface border border-outline text-on-surface hover:border-primary font-label text-[12px] font-semibold whitespace-nowrap"
            >
              Editar ficha
            </button>
            <button
              type="button"
              onClick={() => {
                jyhhSetSelectedCultureId(null);
                jyhhSetTab('repertorio');
              }}
              className="px-3.5 py-1.5 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[12px] font-semibold whitespace-nowrap"
            >
              Ver repertorio
            </button>
          </div>
        </div>

        { }
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          { }
          <div className="lg:col-span-7 flex flex-col gap-4">
            <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
              <div className="h-48 bg-surface">
                <JyhhMediaImage
                  src={jyhhSelectedEntry.image ?? JYHH_ASSETS.punoCulture}
                  alt={jyhhSelectedEntry.title}
                  fallbackLabel={jyhhSelectedEntry.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-[12px] font-semibold text-primary">
                    Región {jyhhSelectedEntry.region ?? 'Puno'} · {jyhhSelectedEntry.province}
                    {jyhhSelectedEntry.district ? ` (${jyhhSelectedEntry.district})` : ''}
                  </span>
                  <span className="font-mono text-[12px] text-on-surface-muted">
                    Ficha {jyhhSelectedEntry.code ?? 'CUL-PUN-003'}
                  </span>
                </div>
                <p className="font-body text-[13px] text-on-surface leading-relaxed">
                  {jyhhSelectedEntry.summary}
                </p>
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="flex flex-col gap-1.5">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Historia y contexto cultural
                </h3>
                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {jyhhSelectedEntry.details}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Características y ritmos
                </h3>
                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {jyhhSelectedEntry.musicalTraits ??
                    'Compases binarios de 2/4 en marcha y huayño con diálogo instrumental comunitario.'}
                </p>
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Fuentes y validación comunitaria
              </h3>
              <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                {jyhhSelectedEntry.sources ??
                  'Revisado por el Prof. Carlos Mamani y maestros cultores de Puno. Archivo Regional 2024–2026.'}
              </p>
            </section>
          </div>

          { }
          <div className="lg:col-span-5 flex flex-col gap-4">
            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Instrumentos utilizados
              </h3>
              <div className="flex flex-wrap gap-2">
                {jyhhSelectedEntry.instrumentsUsed.map((jyhhInstName) => {
                  const jyhhMatched = jyhhInstruments.find((jyhhI) =>
                    jyhhI.name.toLowerCase().includes(jyhhInstName.toLowerCase().split(' ')[0])
                  );
                  return (
                    <button
                      key={jyhhInstName}
                      type="button"
                      onClick={() =>
                        jyhhMatched ? jyhhOpenInstrumentDetail(jyhhMatched.id) : jyhhSetRoute('instruments')
                      }
                      className="px-3 py-1.5 rounded bg-surface-subtle border border-outline hover:border-primary font-label text-[12px] text-on-surface"
                    >
                      {jyhhInstName}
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
                  onClick={() => jyhhSetRoute('media')}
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
                      {jyhhSelectedEntry.title} (Campo)
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                      Audio · 02:45
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => jyhhHandlePlayTimbre(jyhhSelectedEntry.id, jyhhSelectedEntry.timbre)}
                    className="font-label text-[12px] text-primary hover:underline"
                  >
                    {jyhhPlayingId === jyhhSelectedEntry.id ? 'Sonando...' : 'Escuchar'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      jyhhOpenPlayerWithTrack(
                        jyhhSelectedEntry.timbre === 'charango'
                          ? 'huayno-charango'
                          : jyhhSelectedEntry.timbre === 'bombo'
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
                  onClick={() => jyhhSetRoute('media')}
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
                  jyhhSetSelectedCultureId(null);
                  jyhhSetTab('repertorio');
                }}
                className="p-2.5 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center justify-between text-left"
              >
                <span className="font-body text-[13px] text-on-surface">
                  Repertorio: {jyhhSelectedEntry.title}
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-muted" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const jyhhMatchedCourse = jyhhCourses.find((jyhhC) =>
                    jyhhC.title.toLowerCase().includes((jyhhSelectedEntry.linkedCourse ?? 'sikuri').toLowerCase().split(' ')[0])
                  );
                  if (jyhhMatchedCourse) jyhhOpenCourseDetail(jyhhMatchedCourse.id);
                  else jyhhSetRoute('courses');
                }}
                className="p-2.5 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center justify-between text-left"
              >
                <span className="font-body text-[13px] text-on-surface">
                  Curso: {jyhhSelectedEntry.linkedCourse ?? 'Ensamble de sikuris'}
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-muted" />
              </button>
              <button
                type="button"
                onClick={() => jyhhSetRoute('lessons')}
                className="p-2.5 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center justify-between text-left"
              >
                <span className="font-body text-[13px] text-on-surface">
                  {jyhhSelectedEntry.linkedLesson ?? 'Lección 2.2 · Diálogo rítmico Ira y Arca'}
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
      { }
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
          ).map((jyhhItem) => (
            <button
              key={jyhhItem.id}
              type="button"
              onClick={() => jyhhSetTab(jyhhItem.id)}
              className={`px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                jyhhTab === jyhhItem.id
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated'
              }`}
            >
              {jyhhItem.label}
            </button>
          ))}
        </nav>

        {jyhhTab === 'inicio' && (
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

        {jyhhTab === 'explorar' && (
          <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
            {jyhhFilteredCulture.length} tradiciones de Puno
          </span>
        )}

        {jyhhTab === 'repertorio' && (
          <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
            {jyhhRepertoire.length} piezas destacadas · 26 catalogadas
          </span>
        )}

        {jyhhTab === 'gestion' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => jyhhHandlePublishCulture('Borrador')}
              className="px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Guardar borrador
            </button>
            <button
              type="button"
              onClick={() => jyhhHandlePublishCulture('Publicado')}
              className="px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Publicar contenido
            </button>
          </div>
        )}
      </div>

      { }
      {jyhhTab === 'inicio' && (
        <div className="flex flex-col gap-5">
          { }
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
              onSubmit={(jyhhE) => {
                jyhhE.preventDefault();
                jyhhSetTab('explorar');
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
                    value={jyhhSearchQuery}
                    onChange={(jyhhE) => jyhhSetSearchQuery(jyhhE.target.value)}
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

          { }
          <section
            aria-label="Accesos temáticos"
            className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4"
          >
            <button
              type="button"
              onClick={() => {
                jyhhSetCategoryFilter('Danza y Música');
                jyhhSetTab('explorar');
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
                jyhhSetCategoryFilter('Festividad');
                jyhhSetTab('explorar');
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
                jyhhSetCategoryFilter('Conjunto musical');
                jyhhSetTab('explorar');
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
              onClick={() => jyhhSetRoute('instruments')}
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
              onClick={() => jyhhSetTab('repertorio')}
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
              onClick={() => jyhhOpenTraditionDetail(jyhhCulture[0]?.id ?? 'cul-1')}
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

          { }
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-on-surface">
                Contenidos destacados de Puno
              </h2>
              <button
                type="button"
                onClick={() => {
                  jyhhSetCategoryFilter('Todas');
                  jyhhSetTab('explorar');
                }}
                className="font-label text-[12px] font-semibold text-primary hover:underline"
              >
                Ver catálogo completo
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[jyhhCulture[0], jyhhCulture[6] ?? jyhhCulture[1], jyhhCulture[3] ?? jyhhCulture[2]]
                .filter(Boolean)
                .map((jyhhEntry) => (
                  <article
                    key={jyhhEntry.id}
                    className="bg-surface-panel border border-outline rounded-lg overflow-hidden flex flex-col"
                  >
                    <div className="h-36 bg-surface">
                      <JyhhMediaImage
                        src={jyhhEntry.image ?? JYHH_ASSETS.punoCulture}
                        alt={jyhhEntry.title}
                        fallbackLabel={jyhhEntry.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 flex flex-col gap-1.5 flex-1 justify-between">
                      <div className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-semibold text-primary">
                          {jyhhEntry.category} · {jyhhEntry.district ?? jyhhEntry.province}
                        </span>
                        <h3 className="font-headline text-[15px] font-bold text-on-surface">
                          {jyhhEntry.title}
                        </h3>
                        <p className="font-body text-[13px] text-on-surface-muted">
                          {jyhhEntry.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => jyhhOpenTraditionDetail(jyhhEntry.id)}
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

      { }
      {jyhhTab === 'explorar' && (
        <div className="flex flex-col gap-4">
          <section
            aria-label="Filtros territoriales y culturales"
            className="bg-surface-panel border border-outline rounded-lg p-4 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5"
          >
            <select
              aria-label="Filtrar por región"
              value={jyhhRegionFilter}
              onChange={(jyhhE) => jyhhSetRegionFilter(jyhhE.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Puno">Región: Puno</option>
              <option value="Cusco">Cusco (Próximamente)</option>
              <option value="Ayacucho">Ayacucho (Próximamente)</option>
            </select>
            <select
              aria-label="Filtrar por provincia"
              value={jyhhProvinceFilter}
              onChange={(jyhhE) => jyhhSetProvinceFilter(jyhhE.target.value)}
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
              value={jyhhDistrictFilter}
              onChange={(jyhhE) => jyhhSetDistrictFilter(jyhhE.target.value)}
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
              value={jyhhCategoryFilter}
              onChange={(jyhhE) => jyhhSetCategoryFilter(jyhhE.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Todas">Manifestación: Todas</option>
              <option value="Danza y Música">Danza y Música</option>
              <option value="Festividad">Festividad</option>
              <option value="Conjunto musical">Conjunto musical</option>
            </select>
            <select
              aria-label="Filtrar por instrumento"
              value={jyhhInstrumentFilter}
              onChange={(jyhhE) => jyhhSetInstrumentFilter(jyhhE.target.value)}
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
              value={jyhhLevelFilter}
              onChange={(jyhhE) => jyhhSetLevelFilter(jyhhE.target.value)}
              className="bg-surface border border-outline rounded text-[13px] text-on-surface py-2 px-2.5 focus:border-primary focus:outline-none"
            >
              <option value="Todos">Nivel: Todos</option>
              <option value="Básico">Básico</option>
              <option value="Intermedio">Intermedio</option>
              <option value="Avanzado">Avanzado</option>
            </select>
          </section>

          {jyhhFilteredCulture.length === 0 ? (
            <div className="bg-surface-panel border border-outline rounded-lg p-8 text-center flex flex-col items-center gap-3">
              <p className="font-body text-[13px] text-on-surface-muted">
                No se encontraron tradiciones con los filtros seleccionados.
              </p>
              <button
                type="button"
                onClick={() => {
                  jyhhSetSearchQuery('');
                  jyhhSetRegionFilter('Puno');
                  jyhhSetProvinceFilter('Todas');
                  jyhhSetDistrictFilter('Todos');
                  jyhhSetCategoryFilter('Todas');
                  jyhhSetInstrumentFilter('Todos');
                  jyhhSetLevelFilter('Todos');
                }}
                className="px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold"
              >
                Restablecer filtros
              </button>
            </div>
          ) : (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {jyhhFilteredCulture.map((jyhhEntry) => (
                <button
                  key={jyhhEntry.id}
                  type="button"
                  onClick={() => jyhhOpenTraditionDetail(jyhhEntry.id)}
                  className="bg-surface-panel border border-outline rounded-lg overflow-hidden hover:border-primary flex flex-col text-left transition-colors"
                >
                  <div className="h-28 w-full bg-surface">
                    <JyhhMediaImage
                      src={jyhhEntry.image ?? JYHH_ASSETS.punoCulture}
                      alt={jyhhEntry.title}
                      fallbackLabel={jyhhEntry.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 flex flex-col gap-1">
                    <span className="font-label text-[11px] font-semibold text-primary">
                      {jyhhEntry.category} · {jyhhEntry.district ?? jyhhEntry.province}
                    </span>
                    <h2 className="font-headline text-[15px] font-bold text-on-surface">
                      {jyhhEntry.title}
                    </h2>
                    <span className="font-body text-[12px] text-on-surface-muted line-clamp-2">
                      {jyhhEntry.summary}
                    </span>
                  </div>
                </button>
              ))}
            </section>
          )}
        </div>
      )}

      { }
      {jyhhTab === 'repertorio' && (
        <section
          aria-label="Biblioteca de repertorios y piezas musicales"
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
        >
          {jyhhRepertoire.map((jyhhPiece) => (
            <article
              key={jyhhPiece.id}
              className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4 justify-between"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-[11px] font-semibold text-primary">
                    {jyhhPiece.tradition}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded bg-surface-subtle border border-outline font-label text-[11px] font-semibold ${
                      jyhhPiece.level === 'Intermedio' ? 'text-primary' : 'text-on-surface'
                    }`}
                  >
                    {jyhhPiece.level}
                  </span>
                </div>

                <h2 className="font-headline text-[18px] font-bold text-on-surface">
                  {jyhhPiece.title}
                </h2>

                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {jyhhPiece.description}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {jyhhPiece.formats.map((jyhhFmt) => (
                    <span
                      key={jyhhFmt}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-subtle border border-outline font-label text-[11px] text-on-surface"
                    >
                      {jyhhFmt.toLowerCase().includes('audio') ? (
                        <Headphones className="w-3.5 h-3.5 text-primary" />
                      ) : jyhhFmt.toLowerCase().includes('video') ? (
                        <Video className="w-3.5 h-3.5 text-primary" />
                      ) : (
                        <FileMusic className="w-3.5 h-3.5 text-primary" />
                      )}
                      <span>{jyhhFmt}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-outline flex flex-wrap items-center justify-between gap-2">
                <span className="font-body text-[12px] text-on-surface-muted">{jyhhPiece.credit}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (jyhhPiece.targetTab === 'reproductor' && jyhhPiece.trackId) {
                      jyhhOpenPlayerWithTrack(jyhhPiece.trackId);
                    } else {
                      jyhhSetClassroomTab(jyhhPiece.targetTab);
                      jyhhSetRoute('classroom');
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

      { }
      {jyhhTab === 'gestion' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          { }
          <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-[18px] font-bold text-on-surface">
                {jyhhEditingId ? 'Editar ficha cultural' : 'Registrar o editar tradición cultural'}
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
                value={jyhhFormTitle}
                onChange={(jyhhE) => jyhhSetFormTitle(jyhhE.target.value)}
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
                  value={jyhhFormRegion}
                  onChange={(jyhhE) => jyhhSetFormRegion(jyhhE.target.value)}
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
                  value={jyhhFormProvince}
                  onChange={(jyhhE) => jyhhSetFormProvince(jyhhE.target.value)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="trad-tipo" className="font-label text-[13px] font-semibold text-on-surface">
                  Manifestación
                </label>
                <select
                  id="trad-tipo"
                  value={jyhhFormCategory}
                  onChange={(jyhhE) => jyhhSetFormCategory(jyhhE.target.value as JyhhCulturalEntry['category'])}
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
                value={jyhhFormDetails}
                onChange={(jyhhE) => jyhhSetFormDetails(jyhhE.target.value)}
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
                value={jyhhFormSources}
                onChange={(jyhhE) => jyhhSetFormSources(jyhhE.target.value)}
                className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>
          </section>

          { }
          <div className="lg:col-span-5 flex flex-col gap-4">
            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Fotografías, videos, audios y partituras
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    jyhhSetAttachedMediaLabel('3 fotos · 1 video MP4 · 1 audio MP3 · 1 partitura PDF');
                    jyhhShowToast('Fotografías vinculadas desde la Biblioteca Multimedia.');
                  }}
                  className="p-3 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center gap-2 text-on-surface font-label text-[12px]"
                >
                  <ImagePlus className="w-4 h-4 text-primary shrink-0" />
                  <span>Añadir fotos/video</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    jyhhSetAttachedMediaLabel('2 fotos · 2 audios WAV/MP3 · 1 partitura PDF');
                    jyhhShowToast('Audio y partitura adjuntados al registro cultural.');
                  }}
                  className="p-3 rounded bg-surface-subtle border border-outline hover:border-primary flex items-center gap-2 text-on-surface font-label text-[12px]"
                >
                  <FileAudio className="w-4 h-4 text-primary shrink-0" />
                  <span>Subir audio/partitura</span>
                </button>
              </div>
              <span className="font-mono text-[11px] text-on-surface-muted inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                <span>{jyhhAttachedMediaLabel}</span>
              </span>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Instrumentos relacionados
              </h3>
              <div className="flex flex-wrap gap-2">
                {['Tarka', 'Zampoña / Siku', 'Charango', 'Quena andina', 'Bombo andino', 'Saxofón'].map(
                  (jyhhInstLabel) => {
                    const jyhhActive = jyhhFormInstruments.includes(jyhhInstLabel);
                    return (
                      <button
                        key={jyhhInstLabel}
                        type="button"
                        onClick={() =>
                          jyhhSetFormInstruments((jyhhPrev) =>
                            jyhhPrev.includes(jyhhInstLabel)
                              ? jyhhPrev.filter((jyhhI) => jyhhI !== jyhhInstLabel)
                              : [...jyhhPrev, jyhhInstLabel]
                          )
                        }
                        className={`px-3 py-1 rounded border font-label text-[12px] font-semibold transition-colors ${
                          jyhhActive
                            ? 'bg-primary-muted border-primary text-primary'
                            : 'bg-surface-subtle border-outline text-on-surface hover:border-primary/60'
                        }`}
                      >
                        {jyhhInstLabel}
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
                value={jyhhFormCourse}
                onChange={(jyhhE) => jyhhSetFormCourse(jyhhE.target.value)}
                className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              >
                {jyhhCourses.map((jyhhC) => (
                  <option key={jyhhC.id} value={jyhhC.title}>
                    Curso: {jyhhC.title}
                  </option>
                ))}
              </select>
              <select
                aria-label="Vincular lección"
                value={jyhhFormLesson}
                onChange={(jyhhE) => jyhhSetFormLesson(jyhhE.target.value)}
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
