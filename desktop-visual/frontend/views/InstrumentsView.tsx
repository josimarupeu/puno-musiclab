// Puno MusicLab · Autor: JYHH · 2026
import React, { useMemo, useState } from 'react';
import { Plus, Search, Edit3, Archive, RotateCcw, X } from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { Instrument } from '../types/musiclab';
import { MediaImage } from '../components/MediaImage';
import { useCan } from '../core/auth/session';

export const InstrumentsView: React.FC = () => {
  const {
    instruments,
    openInstrumentDetail,
    addInstrument,
    updateInstrument,
    toggleArchiveInstrument,
  } = useMusicLab();
  const can = useCan();

  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('todas');
  const [familyFilter, setFamilyFilter] = useState('todas');
  const [categoryFilter, setCategoryFilter] = useState('todas');
  const [activeTab, setActiveTab] = useState<'Todos' | 'Viento' | 'Percusión' | 'Cuerda' | 'Archivados'>('Todos');
  const [modalInstrument, setModalInstrument] = useState<Partial<Instrument> | null>(null);

  const visibleInstruments = useMemo(() => {
    return instruments.filter((inst) => {
      if (activeTab === 'Archivados') {
        if (!inst.archived) return false;
      } else {
        if (inst.archived) return false;
        if (activeTab !== 'Todos' && inst.family !== activeTab) return false;
      }

      if (query.trim() && !inst.name.toLowerCase().includes(query.trim().toLowerCase())) {
        return false;
      }
      if (regionFilter !== 'todas') {
        const reg = inst.region.toLowerCase();
        if (regionFilter === 'puno' && !reg.includes('puno')) return false;
        if (regionFilter === 'andes' && !reg.includes('altiplano') && !reg.includes('andes')) return false;
        if (regionFilter === 'universal' && !reg.includes('universal')) return false;
      }
      if (familyFilter !== 'todas' && inst.family.toLowerCase() !== familyFilter) {
        return false;
      }
      if (categoryFilter !== 'todas') {
        const cat = inst.category.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (cat !== categoryFilter) return false;
      }
      return true;
    });
  }, [instruments, activeTab, query, regionFilter, familyFilter, categoryFilter]);

  const counts = useMemo(() => {
    const active = instruments.filter((i) => !i.archived);
    return {
      Todos: active.length,
      Viento: active.filter((i) => i.family === 'Viento').length,
      Percusión: active.filter((i) => i.family === 'Percusión').length,
      Cuerda: active.filter((i) => i.family === 'Cuerda').length,
      Archivados: instruments.filter((i) => i.archived).length,
    };
  }, [instruments]);

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalInstrument || !modalInstrument.name?.trim()) return;

    if (modalInstrument.id) {
      updateInstrument(modalInstrument as Instrument);
    } else {
      addInstrument({
        name: modalInstrument.name.trim(),
        family: modalInstrument.family || 'Viento',
        region: modalInstrument.region || 'Puno, Perú',
        category: modalInstrument.category || 'Tradicional',
        tuning: modalInstrument.tuning || 'Afinación estándar',
        material: modalInstrument.material || 'Madera y caña natural',
        partsSummary: modalInstrument.partsSummary || 'Cuerpo principal',
        availableCount: Number(modalInstrument.availableCount ?? 5),
        history:
          modalInstrument.history ||
          'Instrumento incorporado al inventario pedagógico de Puno MusicLab.',
        parts: [{ name: 'Cuerpo principal', detail: 'Construcción artesanal o académica' }],
        techniques: [{ name: 'Técnica base', detail: 'Emisión limpia y articulación rítmica' }],
        care: modalInstrument.care || 'Guardar en estuche ventilado después de cada práctica.',
        timbre: modalInstrument.family === 'Cuerda' ? 'charango' : modalInstrument.family === 'Percusión' ? 'bombo' : 'zampona',
      });
    }
    setModalInstrument(null);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold text-on-surface">
            Biblioteca de instrumentos
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Explora y administra los instrumentos musicales del conservatorio.
          </p>
        </div>

        {can('instruments.manage') && (
          <button
            type="button"
            onClick={() =>
              setModalInstrument({
                name: '',
                family: 'Viento',
                region: 'Puno, Perú',
                category: 'Tradicional',
                tuning: 'Sol mayor',
                material: 'Caña natural',
                availableCount: 6,
              })
            }
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar instrumento</span>
          </button>
        )}
      </section>

      {/* Filters & Category Tabs */}
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          <div className="md:col-span-4 relative flex items-center bg-surface border border-outline rounded focus-within:border-primary">
            <Search className="w-4 h-4 text-on-surface-muted ml-3 pointer-events-none shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar por nombre"
              placeholder="Buscar instrumento por nombre..."
              className="w-full bg-transparent border-0 text-[13px] text-on-surface placeholder-on-surface-muted focus:outline-none py-1.5 px-2.5"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              aria-label="Filtrar por región"
              className="w-full bg-surface border border-outline rounded text-[13px] text-on-surface py-1.5 px-3 focus:border-primary focus:outline-none"
            >
              <option value="todas">Región: Todas</option>
              <option value="puno">Altiplano / Puno</option>
              <option value="andes">Andes del Sur</option>
              <option value="universal">Universal</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
              aria-label="Filtrar por familia instrumental"
              className="w-full bg-surface border border-outline rounded text-[13px] text-on-surface py-1.5 px-3 focus:border-primary focus:outline-none"
            >
              <option value="todas">Familia: Todas</option>
              <option value="viento">Viento</option>
              <option value="percusión">Percusión</option>
              <option value="cuerda">Cuerda</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoría"
              className="w-full bg-surface border border-outline rounded text-[13px] text-on-surface py-1.5 px-3 focus:border-primary focus:outline-none"
            >
              <option value="todas">Categoría: Todas</option>
              <option value="tradicional">Tradicional</option>
              <option value="academico">Académico</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-subtle">
          <div role="tablist" aria-label="Categorías de instrumentos" className="flex flex-wrap items-center gap-2">
            {(['Todos', 'Viento', 'Percusión', 'Cuerda', 'Archivados'] as const).map((tab) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated'
                  }`}
                >
                  {tab} ({counts[tab]})
                </button>
              );
            })}
          </div>
          <span className="font-label text-[11px] font-semibold text-on-surface-muted">
            {visibleInstruments.length} instrumentos mostrados
          </span>
        </div>
      </section>

      {/* Grid */}
      {visibleInstruments.length === 0 ? (
        <div className="bg-surface-panel border border-outline rounded-lg p-10 text-center flex flex-col items-center gap-3">
          <p className="font-body text-[14px] text-on-surface-muted">
            No se encontraron instrumentos con los filtros seleccionados.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setRegionFilter('todas');
              setFamilyFilter('todas');
              setCategoryFilter('todas');
              setActiveTab('Todos');
            }}
            className="px-4 py-2 rounded bg-surface-elevated border border-outline text-[13px] font-label font-semibold text-on-surface hover:border-primary"
          >
            Restablecer filtros
          </button>
        </div>
      ) : (
        <section aria-label="Catálogo de instrumentos" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {visibleInstruments.map((inst) => (
            <article
              key={inst.id}
              className="bg-surface-panel border border-outline rounded-lg overflow-hidden flex flex-col justify-between hover:border-primary transition-colors"
            >
              <div>
                <div className="relative h-36 bg-surface-subtle overflow-hidden">
                  <MediaImage
                    src={inst.image}
                    alt={inst.name}
                    fallbackTitle={inst.name}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-2 right-2 px-2 py-0.5 rounded font-label text-[11px] font-semibold ${
                      inst.category === 'Tradicional'
                        ? 'bg-primary-muted text-on-primary-muted'
                        : 'bg-surface-elevated border border-outline text-on-surface'
                    }`}
                  >
                    {inst.category}
                  </span>
                </div>
                <div className="p-3.5 flex flex-col gap-1">
                  <h3 className="font-headline text-[15px] font-bold text-on-surface">
                    {inst.name}
                  </h3>
                  <p className="font-body text-[13px] text-on-surface-muted">
                    {inst.family} · {inst.region}
                  </p>
                </div>
              </div>
              <footer className="px-3.5 pb-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openInstrumentDetail(inst.id)}
                  className="flex-1 inline-flex items-center justify-center px-3 py-1.5 rounded bg-surface-elevated border border-outline text-on-surface hover:border-primary hover:text-primary font-label text-[12px] font-semibold transition-colors whitespace-nowrap"
                >
                  Ver detalles
                </button>
                {can('instruments.manage') && (
                  <button
                    type="button"
                    onClick={() => setModalInstrument(inst)}
                    aria-label={`Editar ${inst.name}`}
                    className="w-8 h-8 rounded bg-surface border border-outline text-on-surface-muted hover:text-primary hover:border-primary flex items-center justify-center transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
                {can('instruments.manage') && (
                  <button
                    type="button"
                    onClick={() => toggleArchiveInstrument(inst.id)}
                    aria-label={inst.archived ? `Restaurar ${inst.name}` : `Archivar ${inst.name}`}
                    className="w-8 h-8 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:border-primary flex items-center justify-center transition-colors"
                  >
                    {inst.archived ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      <Archive className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </footer>
            </article>
          ))}
        </section>
      )}

      {/* Modal Create / Edit Instrument */}
      {modalInstrument && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modalInstrument.id ? 'Editar instrumento' : 'Registrar instrumento'}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveModal}
            className="w-full max-w-lg bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[18px] font-bold text-on-surface">
                {modalInstrument.id ? 'Editar instrumento' : 'Registrar nuevo instrumento'}
              </h3>
              <button
                type="button"
                onClick={() => setModalInstrument(null)}
                aria-label="Cerrar ventana"
                className="w-8 h-8 rounded flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Nombre del instrumento
                </label>
                <input
                  required
                  type="text"
                  value={modalInstrument.name ?? ''}
                  onChange={(e) =>
                    setModalInstrument({ ...modalInstrument, name: e.target.value })
                  }
                  placeholder="Ej. Siku Ch'uli"
                  className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Familia
                </label>
                <select
                  value={modalInstrument.family ?? 'Viento'}
                  onChange={(e) =>
                    setModalInstrument({
                      ...modalInstrument,
                      family: e.target.value as Instrument['family'],
                    })
                  }
                  className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="Viento">Viento</option>
                  <option value="Percusión">Percusión</option>
                  <option value="Cuerda">Cuerda</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Categoría
                </label>
                <select
                  value={modalInstrument.category ?? 'Tradicional'}
                  onChange={(e) =>
                    setModalInstrument({
                      ...modalInstrument,
                      category: e.target.value as Instrument['category'],
                    })
                  }
                  className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="Tradicional">Tradicional</option>
                  <option value="Académico">Académico</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Región / Origen
                </label>
                <input
                  type="text"
                  value={modalInstrument.region ?? ''}
                  onChange={(e) =>
                    setModalInstrument({ ...modalInstrument, region: e.target.value })
                  }
                  className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Cantidad disponible
                </label>
                <input
                  type="number"
                  min={0}
                  value={modalInstrument.availableCount ?? 5}
                  onChange={(e) =>
                    setModalInstrument({
                      ...modalInstrument,
                      availableCount: Number(e.target.value),
                    })
                  }
                  className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              <div className="col-span-2 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Material y afinación
                </label>
                <input
                  type="text"
                  value={modalInstrument.material ?? ''}
                  onChange={(e) =>
                    setModalInstrument({ ...modalInstrument, material: e.target.value })
                  }
                  className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline">
              <button
                type="button"
                onClick={() => setModalInstrument(null)}
                className="px-4 py-2 rounded bg-surface border border-outline text-[13px] font-label font-semibold text-on-surface-muted hover:text-on-surface"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-primary text-on-primary text-[13px] font-label font-semibold hover:bg-primary-hover"
              >
                Guardar instrumento
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
