/* ==========================================================================
   Carga de datos
   ========================================================================== */
async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`No se pudo cargar ${path}`);
  return res.json();
}

async function loadComicData() {
  try { return await loadJSON('content/comic.json'); }
  catch (e) { console.error(e); return { episodes: [] }; }
}

async function loadIllustrationsData() {
  try { return await loadJSON('content/illustrations.json'); }
  catch (e) { console.error(e); return { items: [] }; }
}

/* Combina episodios (última parte de cada uno) + ilustraciones, ordenados por fecha desc */
function buildRecentItems(comicData, illusData, limit = 8) {
  const fromComic = (comicData.episodes || []).flatMap(ep =>
    (ep.parts || []).map(part => ({
      title: `Ep. ${ep.number} — ${part.title}`,
      subtitle: ep.title,
      date: part.date,
      image: (part.pages && part.pages[0]) ? part.pages[0].src : ep.cover,
      href: `comic.html#${ep.id}`
    }))
  );
  const fromIllus = (illusData.items || []).map(it => ({
    title: it.title,
    subtitle: 'Ilustración',
    date: it.date,
    image: it.src,
    href: `illustrations.html#${it.id}`
  }));
  return [...fromComic, ...fromIllus]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, limit);
}

/* ==========================================================================
   Página: comic.html
   ========================================================================== */
async function renderComicPage() {
  const root = document.getElementById('episodes-root');
  if (!root) return;
  const data = await loadComicData();
  const episodes = [...(data.episodes || [])].sort((a, b) => b.number - a.number);

  if (!episodes.length) {
    root.innerHTML = `<div class="empty-state"><p>Todavía no hay episodios publicados. Vuelve pronto.</p></div>`;
    return;
  }

  root.innerHTML = episodes.map((ep, idx) => {
    const parts = [...(ep.parts || [])].sort((a, b) => new Date(b.date) - new Date(a.date));
    return `
    <article class="episode" id="${ep.id}" data-idx="${idx}">
      <button class="episode-head" aria-expanded="false">
        <span class="ep-cover"><img src="${ep.cover}" alt="Portada ${ep.title}"></span>
        <span>
          <span class="ep-num">Episodio ${ep.number}</span>
          <h3>${ep.title}</h3>
          <p>${ep.summary || ''}</p>
        </span>
        <span class="ep-chevron" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 5l5 5 5-5" stroke="#3A3350" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </span>
      </button>
      <div class="episode-body">
        ${parts.map(part => `
          <div class="part" data-part-id="${part.id}">
            <div class="part-head">
              <h4>${part.title}</h4>
              <span class="part-date">${formatDateEs(part.date)}</span>
            </div>
            <div class="filmstrip">
              ${(part.pages || []).map((p, pi) => `
                <div class="page-thumb" data-src="${p.src}" data-idx="${pi}">
                  <img src="${p.src}" alt="${ep.title} — ${part.title} — página ${pi + 1}" loading="lazy">
                </div>
              `).join('')}
            </div>
            ${part.pdf ? `<a class="pdf-link" href="${part.pdf}" target="_blank" rel="noopener">Ver PDF completo de esta parte →</a>` : ''}
          </div>
        `).join('')}
      </div>
    </article>`;
  }).join('');

  // acordeón
  root.querySelectorAll('.episode-head').forEach(head => {
    head.addEventListener('click', () => {
      const ep = head.closest('.episode');
      const isOpen = ep.classList.toggle('open');
      head.setAttribute('aria-expanded', isOpen);
    });
  });

  // abrir el episodio indicado por el hash de la URL (llegado desde el carrusel)
  const hashId = location.hash.replace('#', '');
  const target = hashId ? document.getElementById(hashId) : episodes.length ? document.getElementById(episodes[0].id) : null;
  if (target) {
    target.classList.add('open');
    target.querySelector('.episode-head').setAttribute('aria-expanded', 'true');
    if (hashId) setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  }

  // lightbox por parte (navega entre páginas de esa parte)
  root.querySelectorAll('.part').forEach(part => {
    const thumbs = [...part.querySelectorAll('.page-thumb')];
    const partTitle = part.querySelector('h4').textContent;
    thumbs.forEach((thumb, i) => {
      thumb.addEventListener('click', () => {
        openLightbox({
          images: thumbs.map(t => t.dataset.src),
          index: i,
          title: partTitle,
          date: part.querySelector('.part-date').textContent
        });
      });
    });
  });
}

/* ==========================================================================
   Página: illustrations.html
   ========================================================================== */
async function renderIllustrationsPage() {
  const root = document.getElementById('illus-root');
  const railRoot = document.getElementById('filter-rail');
  if (!root) return;
  const data = await loadIllustrationsData();
  const items = [...(data.items || [])].sort((a, b) => new Date(b.date) - new Date(a.date));

  const allTags = [...new Set(items.flatMap(i => i.tags || []))];
  if (railRoot) {
    railRoot.innerHTML = [`<button class="filter-chip active" data-tag="">Todas</button>`]
      .concat(allTags.map(t => `<button class="filter-chip" data-tag="${t}">${t}</button>`)).join('');
  }

  function draw(filterTag) {
    const filtered = filterTag ? items.filter(i => (i.tags || []).includes(filterTag)) : items;
    if (!filtered.length) {
      root.innerHTML = `<div class="empty-state"><p>No hay ilustraciones con ese filtro todavía.</p></div>`;
      return;
    }
    root.innerHTML = filtered.map(it => `
      <article class="illus-card" id="${it.id}" data-src="${it.src}">
        <div class="thumb"><img src="${it.src}" alt="${it.title}" loading="lazy"></div>
        <div class="meta">
          <span class="date">${formatDateEs(it.date)}</span>
          <h4>${it.title}</h4>
          <p>${it.description || ''}</p>
        </div>
      </article>`).join('');

    root.querySelectorAll('.illus-card').forEach(card => {
      const item = items.find(i => i.id === card.id);
      card.addEventListener('click', () => {
        openLightbox({
          images: [item.src],
          index: 0,
          title: item.title,
          date: formatDateEs(item.date),
          description: item.description
        });
      });
    });
  }

  draw('');

  if (railRoot) {
    railRoot.addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip) return;
      railRoot.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      draw(chip.dataset.tag);
    });
  }

  const hashId = location.hash.replace('#', '');
  if (hashId) setTimeout(() => document.getElementById(hashId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
}

/* ==========================================================================
   Lightbox compartido
   ========================================================================== */
let lightboxState = { images: [], index: 0 };

function ensureLightbox() {
  let lb = document.querySelector('.lightbox');
  if (lb) return lb;
  lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `
    <div class="lightbox-inner">
      <div class="lightbox-img-wrap">
        <button class="lightbox-close" aria-label="Cerrar">✕</button>
        <button class="lightbox-step prev" aria-label="Anterior">‹</button>
        <img src="" alt="">
        <button class="lightbox-step next" aria-label="Siguiente">›</button>
      </div>
      <div class="lightbox-info">
        <span class="date"></span>
        <h3></h3>
        <p></p>
      </div>
    </div>`;
  document.body.appendChild(lb);

  lb.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
  lb.addEventListener('click', (e) => { if (e.target === lb) closeLightbox(); });
  lb.querySelector('.prev').addEventListener('click', () => stepLightbox(-1));
  lb.querySelector('.next').addEventListener('click', () => stepLightbox(1));
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('is-open')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') stepLightbox(-1);
    if (e.key === 'ArrowRight') stepLightbox(1);
  });
  return lb;
}

function openLightbox({ images, index, title, date, description }) {
  const lb = ensureLightbox();
  lightboxState = { images, index };
  lb.querySelector('h3').textContent = title || '';
  lb.querySelector('.date').textContent = date || '';
  lb.querySelector('.lightbox-info p').textContent = description || '';
  const steps = lb.querySelectorAll('.lightbox-step');
  steps.forEach(s => s.style.display = images.length > 1 ? 'flex' : 'none');
  updateLightboxImage();
  lb.classList.add('is-open');
  document.body.style.overflow = 'hidden';
}

function updateLightboxImage() {
  const lb = document.querySelector('.lightbox');
  lb.querySelector('img').src = lightboxState.images[lightboxState.index];
}

function stepLightbox(dir) {
  const n = lightboxState.images.length;
  lightboxState.index = (lightboxState.index + dir + n) % n;
  updateLightboxImage();
}

function closeLightbox() {
  const lb = document.querySelector('.lightbox');
  if (lb) lb.classList.remove('is-open');
  document.body.style.overflow = '';
}
