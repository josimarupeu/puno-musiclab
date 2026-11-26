// Puno MusicLab · Autor: JYHH · 2026
import React, { useState } from 'react';
import {
  ArrowLeft,
  History,
  Layers,
  Activity,
  Wrench,
  FolderOpen,
  Play,
  Video,
  Archive,
  Plus,
  Edit3,
  ArrowRight,
  Volume2,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { soundEngine } from '../audio/soundEngine';
import { MediaImage } from '../components/MediaImage';
import { useCan } from '../core/auth/session';

export const InstrumentDetailView: React.FC = () => {
  const {
    instruments,
    selectedInstrumentId,
    courses,
    setRoute,
    openCourseDetail,
    openCourseEditor,
    toggleArchiveInstrument,
    openPlayerWithTrack,
    showToast,
  } = useMusicLab();
  const can = useCan();

  const [playingSample, setPlayingSample] = useState(false);

  const instrument =
    instruments.find((i) => i.id === selectedInstrumentId) ?? instruments[0];

  const linkedCourses = courses.filter(
    (c) =>
      c.instrument.toLowerCase().includes(instrument.name.split('/')[0].trim().toLowerCase()) ||
      instrument.name.toLowerCase().includes(c.instrument.split('/')[0].trim().toLowerCase())
  );

  const handlePlaySample = () => {
    if (playingSample) {
      soundEngine.stopSequence();
      setPlayingSample(false);
    } else {
      setPlayingSample(true);
      soundEngine.playDemoForTimbre(instrument.timbre);
      showToast(`Reproduciendo muestra sonora de ${instrument.name}`);
      window.setTimeout(() => setPlayingSample(false), 2600);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Contextual Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setRoute('instruments')}
          className="inline-flex items-center gap-2 text-on-surface-muted hover:text-primary transition-colors"
        >
          <ArrowLeft className="w-[18px] h-[18px]" />
          <span className="font-label text-[13px] font-semibold">Volver a Biblioteca</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePlaySample}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary hover:text-primary font-label text-[13px] font-semibold transition-colors"
          >
            <Volume2 className="w-4 h-4 text-primary" />
            <span>{playingSample ? 'Detener muestra' : 'Escuchar timbre'}</span>
          </button>
          {can('instruments.manage') && (
            <button
              type="button"
              onClick={() => setRoute('instruments')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary hover:text-primary font-label text-[13px] font-semibold transition-colors"
            >
              <Edit3 className="w-4 h-4" />
              <span>Editar en catálogo</span>
            </button>
          )}
          {can('instruments.manage') && (
            <button
              type="button"
              onClick={() => {
                toggleArchiveInstrument(instrument.id);
                setRoute('instruments');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface-muted hover:text-on-surface font-label text-[13px] font-semibold transition-colors"
            >
              <Archive className="w-4 h-4" />
              <span>{instrument.archived ? 'Restaurar' : 'Archivar'}</span>
            </button>
          )}
        </div>
      </section>

      {/* 12-Column Detail Layout */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 5 cols */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <article className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="h-52 bg-surface-subtle overflow-hidden">
              <MediaImage
                src={instrument.image}
                alt={instrument.name}
                fallbackTitle={instrument.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded bg-primary-muted text-on-primary-muted font-label text-[11px] font-semibold">
                  {instrument.category}
                </span>
                <span className="font-mono text-[12px] text-on-surface-muted">
                  {instrument.code}
                </span>
              </div>
              <h2 className="font-headline text-[22px] font-bold text-on-surface">
                {instrument.name}
              </h2>
              <p className="font-body text-[13px] text-on-surface-muted">
                {instrument.family} · {instrument.region}
              </p>
            </div>
          </article>

          <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-3">
            <h3 className="font-headline text-[15px] font-bold text-on-surface">
              Características
            </h3>
            <dl className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="bg-surface border border-outline-subtle rounded p-2.5">
                <dt className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Afinación
                </dt>
                <dd className="font-body text-[13px] text-on-surface">{instrument.tuning}</dd>
              </div>
              <div className="bg-surface border border-outline-subtle rounded p-2.5">
                <dt className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Material
                </dt>
                <dd className="font-body text-[13px] text-on-surface">{instrument.material}</dd>
              </div>
              <div className="bg-surface border border-outline-subtle rounded p-2.5">
                <dt className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Estructura
                </dt>
                <dd className="font-body text-[13px] text-on-surface">{instrument.partsSummary}</dd>
              </div>
              <div className="bg-surface border border-outline-subtle rounded p-2.5">
                <dt className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Inventario
                </dt>
                <dd className="font-body text-[13px] text-primary tabular-nums">
                  {instrument.availableCount} disponibles
                </dd>
              </div>
            </dl>
          </article>

          <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Cursos vinculados
              </h3>
              <button
                type="button"
                onClick={() => openCourseEditor()}
                className="inline-flex items-center gap-1 font-label text-[11px] font-semibold text-primary hover:text-primary-hover whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear curso</span>
              </button>
            </div>
            <ul className="flex flex-col gap-2">
              {linkedCourses.length > 0 ? (
                linkedCourses.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openCourseDetail(c.id)}
                      className="w-full p-2.5 rounded bg-surface border border-outline-subtle hover:border-primary flex items-center justify-between transition-colors"
                    >
                      <span className="font-body text-[13px] text-on-surface">{c.title}</span>
                      <span className="font-mono text-[12px] text-primary tabular-nums">
                        {c.studentsCount} alumnos
                      </span>
                    </button>
                  </li>
                ))
              ) : (
                <li className="p-2.5 rounded bg-surface border border-outline-subtle text-[13px] text-on-surface-muted">
                  Sin cursos asignados aún.
                </li>
              )}
            </ul>
            <button
              type="button"
              onClick={() => setRoute('courses')}
              className="pt-1 font-label text-[11px] font-semibold text-on-surface-muted hover:text-primary inline-flex items-center gap-1 self-start"
            >
              <span>Ver todos los cursos asociados</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </article>
        </div>

        {/* Right 7 cols */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <History className="w-[18px] h-[18px] text-primary" />
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Historia y origen
              </h3>
            </div>
            <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
              {instrument.history}
            </p>
          </article>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <Layers className="w-[18px] h-[18px] text-primary" />
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Partes del instrumento
                </h3>
              </div>
              <ul className="flex flex-col gap-1.5">
                {instrument.parts.map((p) => (
                  <li key={p.name} className="font-body text-[13px] text-on-surface-muted">
                    • <strong className="text-on-surface font-medium">{p.name}:</strong> {p.detail}
                  </li>
                ))}
              </ul>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <Activity className="w-[18px] h-[18px] text-primary" />
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Técnicas de interpretación
                </h3>
              </div>
              <ul className="flex flex-col gap-1.5">
                {instrument.techniques.map((t) => (
                  <li key={t.name} className="font-body text-[13px] text-on-surface-muted">
                    • <strong className="text-on-surface font-medium">{t.name}:</strong> {t.detail}
                  </li>
                ))}
              </ul>
            </article>
          </div>

          <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="w-[18px] h-[18px] text-primary" />
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Cuidados y mantenimiento
              </h3>
            </div>
            <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
              {instrument.care}
            </p>
          </article>

          <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-[18px] h-[18px] text-primary" />
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Audios y videos relacionados
                </h3>
              </div>
              <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                2 recursos
              </span>
            </div>

            <ul className="divide-y divide-outline-subtle border border-outline-subtle rounded bg-surface">
              <li className="p-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => openPlayerWithTrack('sikuri-taquile')}
                    aria-label="Reproducir audio en el Aula"
                    className="w-8 h-8 rounded bg-primary text-on-primary flex items-center justify-center shrink-0 hover:bg-primary-hover"
                  >
                    <Play className="w-4 h-4" />
                  </button>
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-[13px] font-semibold text-on-surface">
                      {instrument.name} — Muestra de afinación y práctica
                    </span>
                    <span className="font-label text-[11px] text-on-surface-muted">
                      Audio WAV · Abrir en Reproductor del Aula
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[12px] text-on-surface-muted shrink-0 tabular-nums">
                  02:45
                </span>
              </li>

              <li className="p-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setRoute('media')}
                    aria-label="Abrir en Biblioteca Multimedia"
                    className="w-8 h-8 rounded bg-surface-elevated border border-outline text-primary flex items-center justify-center shrink-0 hover:border-primary"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-[13px] font-semibold text-on-surface">
                      Técnica fundamental paso a paso
                    </span>
                    <span className="font-label text-[11px] text-on-surface-muted">
                      Video HD · Biblioteca Multimedia
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[12px] text-on-surface-muted shrink-0 tabular-nums">
                  06:18
                </span>
              </li>
            </ul>
          </article>
        </div>
      </section>
    </div>
  );
};
