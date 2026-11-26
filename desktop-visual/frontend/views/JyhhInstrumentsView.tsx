import React, { useMemo, useState } from 'react';
import { Plus, Search, Edit3, Archive, RotateCcw, X } from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JyhhInstrument } from '../types/JyhhMusiclab';
import { JyhhMediaImage } from '../components/JyhhMediaImage';
import { jyhhUseCan } from '../core/auth/JyhhSession';

export const JyhhInstrumentsView: React.FC = () => {
  const {
    instruments: jyhhInstruments,
    openInstrumentDetail: jyhhOpenInstrumentDetail,
    addInstrument: jyhhAddInstrument,
    updateInstrument: jyhhUpdateInstrument,
    toggleArchiveInstrument: jyhhToggleArchiveInstrument,
  } = jyhhUseMusicLab();
  const jyhhCan = jyhhUseCan();

  const [jyhhQuery, jyhhSetQuery] = useState('');
  const [jyhhRegionFilter, jyhhSetRegionFilter] = useState('todas');
  const [jyhhFamilyFilter, jyhhSetFamilyFilter] = useState('todas');
  const [jyhhCategoryFilter, jyhhSetCategoryFilter] = useState('todas');
  const [jyhhActiveTab, jyhhSetActiveTab] = useState<'Todos' | 'Viento' | 'Percusión' | 'Cuerda' | 'Archivados'>('Todos');
  const [jyhhModalInstrument, jyhhSetModalInstrument] = useState<Partial<JyhhInstrument> | null>(null);

  const jyhhVisibleInstruments = useMemo(() => {
    return jyhhInstruments.filter((jyhhInst) => {
      if (jyhhActiveTab === 'Archivados') {
        if (!jyhhInst.archived) return false;
      } else {
        if (jyhhInst.archived) return false;
        if (jyhhActiveTab !== 'Todos' && jyhhInst.family !== jyhhActiveTab) return false;
      }

      if (jyhhQuery.trim() && !jyhhInst.name.toLowerCase().includes(jyhhQuery.trim().toLowerCase())) {
        return false;
      }
      if (jyhhRegionFilter !== 'todas') {
        const jyhhReg = jyhhInst.region.toLowerCase();
        if (jyhhRegionFilter === 'puno' && !jyhhReg.includes('puno')) return false;
        if (jyhhRegionFilter === 'andes' && !jyhhReg.includes('altiplano') && !jyhhReg.includes('andes')) return false;
        if (jyhhRegionFilter === 'universal' && !jyhhReg.includes('universal')) return false;
      }
      if (jyhhFamilyFilter !== 'todas' && jyhhInst.family.toLowerCase() !== jyhhFamilyFilter) {
        return false;
      }
      if (jyhhCategoryFilter !== 'todas') {
        const jyhhCat = jyhhInst.category.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (jyhhCat !== jyhhCategoryFilter) return false;
      }
      return true;
    });
  }, [jyhhInstruments, jyhhActiveTab, jyhhQuery, jyhhRegionFilter, jyhhFamilyFilter, jyhhCategoryFilter]);

  const jyhhCounts = useMemo(() => {
    const jyhhActive = jyhhInstruments.filter((jyhhI) => !jyhhI.archived);
    return {
      Todos: jyhhActive.length,
      Viento: jyhhActive.filter((jyhhI) => jyhhI.family === 'Viento').length,
      Percusión: jyhhActive.filter((jyhhI) => jyhhI.family === 'Percusión').length,
      Cuerda: jyhhActive.filter((jyhhI) => jyhhI.family === 'Cuerda').length,
      Archivados: jyhhInstruments.filter((jyhhI) => jyhhI.archived).length,
    };
  }, [jyhhInstruments]);

  const jyhhHandleSaveModal = (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    if (!jyhhModalInstrument || !jyhhModalInstrument.name?.trim()) return;

    if (jyhhModalInstrument.id) {
      jyhhUpdateInstrument(jyhhModalInstrument as JyhhInstrument);
    } else {
      jyhhAddInstrument({
        name: jyhhModalInstrument.name.trim(),
        family: jyhhModalInstrument.family || 'Viento',
        region: jyhhModalInstrument.region || 'Puno, Perú',
        category: jyhhModalInstrument.category || 'Tradicional',
        tuning: jyhhModalInstrument.tuning || 'Afinación estándar',
        material: jyhhModalInstrument.material || 'Madera y caña natural',
        partsSummary: jyhhModalInstrument.partsSummary || 'Cuerpo principal',
        availableCount: Number(jyhhModalInstrument.availableCount ?? 5),
        history:
          jyhhModalInstrument.history ||
          'Instrumento incorporado al inventario pedagógico de Puno MusicLab.',
        parts: [{ name: 'Cuerpo principal', detail: 'Construcción artesanal o académica' }],
        techniques: [{ name: 'Técnica base', detail: 'Emisión limpia y articulación rítmica' }],
        care: jyhhModalInstrument.care || 'Guardar en estuche ventilado después de cada práctica.',
        timbre: jyhhModalInstrument.family === 'Cuerda' ? 'charango' : jyhhModalInstrument.family === 'Percusión' ? 'bombo' : 'zampona',
      });
    }
    jyhhSetModalInstrument(null);
  };

  return (
    <div className="flex flex-col gap-5">
      { }
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold text-on-surface">
            Biblioteca de instrumentos
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Explora y administra los instrumentos musicales del conservatorio.
          </p>
        </div>

        {jyhhCan('instruments.manage') && (
          <button
            type="button"
            onClick={() =>
              jyhhSetModalInstrument({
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

      { }
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          <div className="md:col-span-4 relative flex items-center bg-surface border border-outline rounded focus-within:border-primary">
            <Search className="w-4 h-4 text-on-surface-muted ml-3 pointer-events-none shrink-0" />
            <input
              type="search"
              value={jyhhQuery}
              onChange={(jyhhE) => jyhhSetQuery(jyhhE.target.value)}
              aria-label="Buscar por nombre"
              placeholder="Buscar instrumento por nombre..."
              className="w-full bg-transparent border-0 text-[13px] text-on-surface placeholder-on-surface-muted focus:outline-none py-1.5 px-2.5"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={jyhhRegionFilter}
              onChange={(jyhhE) => jyhhSetRegionFilter(jyhhE.target.value)}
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
              value={jyhhFamilyFilter}
              onChange={(jyhhE) => jyhhSetFamilyFilter(jyhhE.target.value)}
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
              value={jyhhCategoryFilter}
              onChange={(jyhhE) => jyhhSetCategoryFilter(jyhhE.target.value)}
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
            {(['Todos', 'Viento', 'Percusión', 'Cuerda', 'Archivados'] as const).map((jyhhTab) => {
              const jyhhActive = jyhhActiveTab === jyhhTab;
              return (
                <button
                  key={jyhhTab}
                  type="button"
                  role="tab"
                  aria-selected={jyhhActive}
                  onClick={() => jyhhSetActiveTab(jyhhTab)}
                  className={`px-3 py-1.5 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    jyhhActive
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated'
                  }`}
                >
                  {jyhhTab} ({jyhhCounts[jyhhTab]})
                </button>
              );
            })}
          </div>
          <span className="font-label text-[11px] font-semibold text-on-surface-muted">
            {jyhhVisibleInstruments.length} instrumentos mostrados
          </span>
        </div>
      </section>

      { }
      {jyhhVisibleInstruments.length === 0 ? (
        <div className="bg-surface-panel border border-outline rounded-lg p-10 text-center flex flex-col items-center gap-3">
          <p className="font-body text-[14px] text-on-surface-muted">
            No se encontraron instrumentos con los filtros seleccionados.
          </p>
          <button
            type="button"
            onClick={() => {
              jyhhSetQuery('');
              jyhhSetRegionFilter('todas');
              jyhhSetFamilyFilter('todas');
              jyhhSetCategoryFilter('todas');
              jyhhSetActiveTab('Todos');
            }}
            className="px-4 py-2 rounded bg-surface-elevated border border-outline text-[13px] font-label font-semibold text-on-surface hover:border-primary"
          >
            Restablecer filtros
          </button>
        </div>
      ) : (
        <section aria-label="Catálogo de instrumentos" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {jyhhVisibleInstruments.map((jyhhInst) => (
            <article
              key={jyhhInst.id}
              className="bg-surface-panel border border-outline rounded-lg overflow-hidden flex flex-col justify-between hover:border-primary transition-colors"
            >
              <div>
                <div className="relative h-36 bg-surface-subtle overflow-hidden">
                  <JyhhMediaImage
                    src={jyhhInst.image}
                    alt={jyhhInst.name}
                    fallbackTitle={jyhhInst.name}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-2 right-2 px-2 py-0.5 rounded font-label text-[11px] font-semibold ${
                      jyhhInst.category === 'Tradicional'
                        ? 'bg-primary-muted text-on-primary-muted'
                        : 'bg-surface-elevated border border-outline text-on-surface'
                    }`}
                  >
                    {jyhhInst.category}
                  </span>
                </div>
                <div className="p-3.5 flex flex-col gap-1">
                  <h3 className="font-headline text-[15px] font-bold text-on-surface">
                    {jyhhInst.name}
                  </h3>
                  <p className="font-body text-[13px] text-on-surface-muted">
                    {jyhhInst.family} · {jyhhInst.region}
                  </p>
                </div>
              </div>
              <footer className="px-3.5 pb-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => jyhhOpenInstrumentDetail(jyhhInst.id)}
                  className="flex-1 inline-flex items-center justify-center px-3 py-1.5 rounded bg-surface-elevated border border-outline text-on-surface hover:border-primary hover:text-primary font-label text-[12px] font-semibold transition-colors whitespace-nowrap"
                >
                  Ver detalles
                </button>
                {jyhhCan('instruments.manage') && (
                  <button
                    type="button"
                    onClick={() => jyhhSetModalInstrument(jyhhInst)}
                    aria-label={`Editar ${jyhhInst.name}`}
                    className="w-8 h-8 rounded bg-surface border border-outline text-on-surface-muted hover:text-primary hover:border-primary flex items-center justify-center transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
                {jyhhCan('instruments.manage') && (
                  <button
                    type="button"
                    onClick={() => jyhhToggleArchiveInstrument(jyhhInst.id)}
                    aria-label={jyhhInst.archived ? `Restaurar ${jyhhInst.name}` : `Archivar ${jyhhInst.name}`}
                    className="w-8 h-8 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:border-primary flex items-center justify-center transition-colors"
                  >
                    {jyhhInst.archived ? (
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

      { }
      {jyhhModalInstrument && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={jyhhModalInstrument.id ? 'Editar instrumento' : 'Registrar instrumento'}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={jyhhHandleSaveModal}
            className="w-full max-w-lg bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[18px] font-bold text-on-surface">
                {jyhhModalInstrument.id ? 'Editar instrumento' : 'Registrar nuevo instrumento'}
              </h3>
              <button
                type="button"
                onClick={() => jyhhSetModalInstrument(null)}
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
                  value={jyhhModalInstrument.name ?? ''}
                  onChange={(jyhhE) =>
                    jyhhSetModalInstrument({ ...jyhhModalInstrument, name: jyhhE.target.value })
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
                  value={jyhhModalInstrument.family ?? 'Viento'}
                  onChange={(jyhhE) =>
                    jyhhSetModalInstrument({
                      ...jyhhModalInstrument,
                      family: jyhhE.target.value as JyhhInstrument['family'],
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
                  value={jyhhModalInstrument.category ?? 'Tradicional'}
                  onChange={(jyhhE) =>
                    jyhhSetModalInstrument({
                      ...jyhhModalInstrument,
                      category: jyhhE.target.value as JyhhInstrument['category'],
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
                  value={jyhhModalInstrument.region ?? ''}
                  onChange={(jyhhE) =>
                    jyhhSetModalInstrument({ ...jyhhModalInstrument, region: jyhhE.target.value })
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
                  value={jyhhModalInstrument.availableCount ?? 5}
                  onChange={(jyhhE) =>
                    jyhhSetModalInstrument({
                      ...jyhhModalInstrument,
                      availableCount: Number(jyhhE.target.value),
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
                  value={jyhhModalInstrument.material ?? ''}
                  onChange={(jyhhE) =>
                    jyhhSetModalInstrument({ ...jyhhModalInstrument, material: jyhhE.target.value })
                  }
                  className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline">
              <button
                type="button"
                onClick={() => jyhhSetModalInstrument(null)}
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
