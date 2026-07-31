/**
 * Panel de administración — sube imágenes/PDF directamente al repositorio de
 * GitHub usando la API REST (Contents API) desde el propio navegador.
 *
 * No hay servidor: la única "puerta" es el token personal de GitHub que
 * introduces cada vez. Sin ese token con permiso de escritura sobre TU
 * repositorio, nadie puede publicar nada, aunque encuentren esta página.
 *
 * El token se guarda solo en sessionStorage (se borra al cerrar la pestaña)
 * y nunca se escribe en ningún archivo del repositorio.
 */

const CFG_KEY = 'comicsite_gh_config';   // localStorage: owner, repo, branch (no sensible)
const TOKEN_KEY = 'comicsite_gh_token';  // sessionStorage: token (sensible, temporal)

function getConfig() {
  try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; }
  catch { return {}; }
}
function setConfig(cfg) { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); }
function getToken() { return sessionStorage.getItem(TOKEN_KEY) || ''; }
function setToken(t) { sessionStorage.setItem(TOKEN_KEY, t); }
function clearSession() { sessionStorage.removeItem(TOKEN_KEY); }

/* ---------------------------------------------------------------------- */
/* Cliente mínimo para la Contents API de GitHub                          */
/* ---------------------------------------------------------------------- */
async function ghApi(path, options = {}) {
  const { owner, repo } = getConfig();
  const token = getToken();
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      ...(options.headers || {})
    }
  });
  if (res.status === 401) throw new Error('Token inválido o vencido. Volvé a generarlo e iniciá sesión de nuevo.');
  if (res.status === 403) throw new Error('Sin permiso para escribir en el repositorio. Revisá que el token tenga acceso de "Contents: Read and write" sobre este repo.');
  if (res.status === 404 && options.method !== 'PUT') return null;
  return res;
}

async function getFileSha(path) {
  const { branch } = getConfig();
  const res = await ghApi(`contents/${encodeURIComponent(path)}?ref=${branch || 'main'}`);
  if (!res || res.status === 404) return null;
  if (!res.ok) throw new Error(`No se pudo leer ${path} (${res.status})`);
  const json = await res.json();
  return json.sha;
}

async function getJsonFile(path) {
  const { branch } = getConfig();
  const res = await ghApi(`contents/${encodeURIComponent(path)}?ref=${branch || 'main'}`);
  if (!res || res.status === 404) return { sha: null, data: null };
  if (!res.ok) throw new Error(`No se pudo leer ${path} (${res.status})`);
  const json = await res.json();
  const decoded = decodeURIComponent(escape(atob(json.content.replace(/\n/g, ''))));
  return { sha: json.sha, data: JSON.parse(decoded) };
}

async function putFile(path, base64Content, message, sha) {
  const { branch } = getConfig();
  const body = { message, content: base64Content, branch: branch || 'main' };
  if (sha) body.sha = sha;
  const res = await ghApi(`contents/${encodeURIComponent(path)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `No se pudo escribir ${path} (${res.status})`);
  }
  return res.json();
}

async function putJsonFile(path, dataObj, message, sha) {
  const text = JSON.stringify(dataObj, null, 2);
  const base64 = btoa(unescape(encodeURIComponent(text)));
  return putFile(path, base64, message, sha);
}

/* ---------------------------------------------------------------------- */
/* Helpers de archivos                                                    */
/* ---------------------------------------------------------------------- */
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function slugify(text) {
  return text
    .toString()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

function extOf(filename) {
  const m = filename.match(/\.([a-zA-Z0-9]+)$/);
  return m ? m[1].toLowerCase() : 'png';
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

/* ---------------------------------------------------------------------- */
/* Estado de sesión / UI                                                  */
/* ---------------------------------------------------------------------- */
function isLoggedIn() {
  const { owner, repo } = getConfig();
  return !!(owner && repo && getToken());
}

function setStatus(el, kind, message) {
  el.className = `admin-status show ${kind}`;
  el.textContent = message;
}

/* ---------------------------------------------------------------------- */
/* Subida de ilustración                                                  */
/* ---------------------------------------------------------------------- */
async function submitIllustration(form, statusEl) {
  const fileInput = form.querySelector('[name="illus-file"]');
  const title = form.querySelector('[name="illus-title"]').value.trim();
  const date = form.querySelector('[name="illus-date"]').value || todayISO();
  const desc = form.querySelector('[name="illus-desc"]').value.trim();
  const tags = form.querySelector('[name="illus-tags"]').value
    .split(',').map(t => t.trim()).filter(Boolean);

  if (!fileInput.files[0] || !title) {
    setStatus(statusEl, 'err', 'Necesitás al menos una imagen y un título.');
    return;
  }

  setStatus(statusEl, 'busy', 'Subiendo imagen…');
  try {
    const file = fileInput.files[0];
    const base64 = await fileToBase64(file);
    const filename = `${date}-${slugify(title)}.${extOf(file.name)}`;
    const path = `images/illustrations/${filename}`;

    await putFile(path, base64, `Agregar ilustración: ${title}`);

    setStatus(statusEl, 'busy', 'Actualizando el catálogo…');
    const { sha, data } = await getJsonFile('content/illustrations.json');
    const catalog = data || { items: [] };
    catalog.items.unshift({
      id: `illus-${date}-${slugify(title)}`,
      title, date, src: path, description: desc, tags
    });
    await putJsonFile('content/illustrations.json', catalog, `Catálogo: agregar "${title}"`, sha);

    setStatus(statusEl, 'ok', '¡Listo! Se publicó en el repositorio. GitHub Pages puede tardar ~1 minuto en actualizar el sitio.');
    form.reset();
  } catch (e) {
    console.error(e);
    setStatus(statusEl, 'err', e.message || 'Ocurrió un error al subir la ilustración.');
  }
}

/* ---------------------------------------------------------------------- */
/* Subida de páginas de cómic                                             */
/* ---------------------------------------------------------------------- */
async function submitComicPart(form, statusEl) {
  const isNewEpisode = form.querySelector('[name="ep-mode"]').value === 'new';
  const partTitle = form.querySelector('[name="part-title"]').value.trim() || 'Parte 1';
  const partDate = form.querySelector('[name="part-date"]').value || todayISO();
  const pagesInput = form.querySelector('[name="comic-pages"]');
  const pdfInput = form.querySelector('[name="comic-pdf"]');

  if (!pagesInput.files.length) {
    setStatus(statusEl, 'err', 'Elegí al menos una imagen de página.');
    return;
  }

  setStatus(statusEl, 'busy', 'Leyendo episodios existentes…');
  try {
    const { sha, data } = await getJsonFile('content/comic.json');
    const catalog = data || { episodes: [] };

    let episode;
    if (isNewEpisode) {
      const number = parseInt(form.querySelector('[name="ep-number"]').value, 10);
      const title = form.querySelector('[name="ep-title"]').value.trim();
      const summary = form.querySelector('[name="ep-summary"]').value.trim();
      const coverFile = form.querySelector('[name="ep-cover"]').files[0];
      if (!number || !title || !coverFile) {
        setStatus(statusEl, 'err', 'Para un episodio nuevo necesitás número, título y portada.');
        return;
      }
      const epId = `ep${String(number).padStart(2, '0')}`;
      setStatus(statusEl, 'busy', 'Subiendo portada del episodio…');
      const coverBase64 = await fileToBase64(coverFile);
      const coverPath = `images/comic/${epId}/cover.${extOf(coverFile.name)}`;
      await putFile(coverPath, coverBase64, `Nuevo episodio: portada de "${title}"`);
      episode = { id: epId, number, title, cover: coverPath, summary, parts: [] };
      catalog.episodes.push(episode);
    } else {
      const epId = form.querySelector('[name="ep-existing"]').value;
      episode = catalog.episodes.find(e => e.id === epId);
      if (!episode) { setStatus(statusEl, 'err', 'No se encontró el episodio seleccionado.'); return; }
    }

    const partIndex = episode.parts.length + 1;
    const partId = `${episode.id}-p${partIndex}`;

    setStatus(statusEl, 'busy', `Subiendo ${pagesInput.files.length} página(s)…`);
    const pages = [];
    for (let i = 0; i < pagesInput.files.length; i++) {
      const file = pagesInput.files[i];
      const base64 = await fileToBase64(file);
      const path = `images/comic/${episode.id}/p${partIndex}-page${String(i + 1).padStart(2, '0')}.${extOf(file.name)}`;
      await putFile(path, base64, `${episode.title} — ${partTitle}: página ${i + 1}`);
      pages.push({ src: path });
    }

    let pdfPath = null;
    if (pdfInput.files[0]) {
      setStatus(statusEl, 'busy', 'Subiendo PDF…');
      const pdfFile = pdfInput.files[0];
      const base64 = await fileToBase64(pdfFile);
      pdfPath = `images/comic/${episode.id}/${partId}.pdf`;
      await putFile(pdfPath, base64, `${episode.title} — ${partTitle}: PDF completo`);
    }

    episode.parts.unshift({ id: partId, title: partTitle, date: partDate, pdf: pdfPath, pages });

    setStatus(statusEl, 'busy', 'Actualizando el índice del cómic…');
    await putJsonFile('content/comic.json', catalog, `Cómic: agregar ${episode.title} — ${partTitle}`, sha);

    setStatus(statusEl, 'ok', '¡Listo! Se publicó en el repositorio. GitHub Pages puede tardar ~1 minuto en actualizar el sitio.');
    form.reset();
  } catch (e) {
    console.error(e);
    setStatus(statusEl, 'err', e.message || 'Ocurrió un error al subir el episodio.');
  }
}

/* ---------------------------------------------------------------------- */
/* Inicialización de la página admin.html                                 */
/* ---------------------------------------------------------------------- */
async function initAdminPage() {
  const lock = document.getElementById('admin-lock');
  const panels = document.getElementById('admin-panels');
  const loginForm = document.getElementById('login-form');
  const logoutBtn = document.getElementById('logout-btn');

  function refreshView() {
    if (isLoggedIn()) {
      lock.style.display = 'none';
      panels.style.display = 'block';
      populateEpisodeSelect();
    } else {
      lock.style.display = 'block';
      panels.style.display = 'none';
      const cfg = getConfig();
      if (loginForm) {
        loginForm.owner.value = cfg.owner || '';
        loginForm.repo.value = cfg.repo || '';
        loginForm.branch.value = cfg.branch || 'main';
      }
    }
  }

  if (loginForm) {
    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const owner = loginForm.owner.value.trim();
      const repo = loginForm.repo.value.trim();
      const branch = loginForm.branch.value.trim() || 'main';
      const token = loginForm.token.value.trim();
      if (!owner || !repo || !token) return;
      setConfig({ owner, repo, branch });
      setToken(token);
      refreshView();
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => { clearSession(); refreshView(); });
  }

  async function populateEpisodeSelect() {
    const select = document.getElementById('ep-existing');
    if (!select) return;
    select.innerHTML = `<option>Cargando…</option>`;
    try {
      const { data } = await getJsonFile('content/comic.json');
      const episodes = (data && data.episodes) || [];
      select.innerHTML = episodes.length
        ? episodes.sort((a, b) => b.number - a.number)
            .map(e => `<option value="${e.id}">Episodio ${e.number} — ${e.title}</option>`).join('')
        : `<option value="">No hay episodios todavía — creá uno nuevo</option>`;
    } catch (e) {
      select.innerHTML = `<option value="">No se pudo cargar (revisá el token)</option>`;
    }
  }

  const epModeSelect = document.getElementById('ep-mode');
  const newEpFields = document.getElementById('new-episode-fields');
  const existingEpFields = document.getElementById('existing-episode-fields');
  if (epModeSelect) {
    epModeSelect.addEventListener('change', () => {
      const isNew = epModeSelect.value === 'new';
      newEpFields.style.display = isNew ? 'block' : 'none';
      existingEpFields.style.display = isNew ? 'none' : 'block';
    });
  }

  const illusForm = document.getElementById('illustration-form');
  if (illusForm) {
    illusForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitIllustration(illusForm, document.getElementById('illus-status'));
    });
  }

  const comicForm = document.getElementById('comic-form');
  if (comicForm) {
    comicForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitComicPart(comicForm, document.getElementById('comic-status'));
    });
  }

  const partDateInput = document.querySelector('[name="part-date"]');
  if (partDateInput) partDateInput.value = todayISO();
  const illusDateInput = document.querySelector('[name="illus-date"]');
  if (illusDateInput) illusDateInput.value = todayISO();

  refreshView();
}

document.addEventListener('DOMContentLoaded', initAdminPage);
