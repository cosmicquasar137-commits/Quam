/**
 * Carousel3D — anillo giratorio en 3D ("mesa de luz") sin dependencias.
 * Uso:
 *   new Carousel3D(document.querySelector('#stage'), items, {
 *     onSelect: (item) => { ... }
 *   });
 * Cada item: { title, subtitle, image, href }
 */
class Carousel3D {
  constructor(stageEl, items, opts = {}) {
    this.stage = stageEl;
    this.items = items;
    this.opts = Object.assign({ autoplay: true, interval: 3800 }, opts);
    this.angle = 0;
    this.current = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this._build();
    this._bindEvents();
    if (this.opts.autoplay && !this.reducedMotion) this._startAutoplay();
    this._render();
  }

  _build() {
    this.stage.innerHTML = '';
    this.stage.classList.add('carousel-stage');

    const glow = document.createElement('div');
    glow.className = 'carousel-glow';
    this.stage.appendChild(glow);

    this.ring = document.createElement('div');
    this.ring.className = 'carousel-ring';
    this.stage.appendChild(this.ring);

    const n = this.items.length;
    const cardWidth = 260;
    this.radius = Math.round((cardWidth / 2) / Math.tan(Math.PI / n)) + 40;
    this.step = 360 / n;

    this.cardEls = this.items.map((item, i) => {
      const card = document.createElement('div');
      card.className = 'carousel-card';
      card.style.transform = `rotateY(${i * this.step}deg) translateZ(${this.radius}px)`;
      card.innerHTML = `
        <img src="${item.image}" alt="${item.title}" loading="lazy">
        <div class="card-label">${item.subtitle || ''}<strong>${item.title}</strong></div>
      `;
      card.addEventListener('click', () => this._handleCardClick(i, item));
      this.ring.appendChild(card);
      return card;
    });
  }

  _handleCardClick(i, item) {
    if (i === this.current) {
      if (item.href) window.location.href = item.href;
      else if (this.opts.onSelect) this.opts.onSelect(item);
    } else {
      this.goTo(i);
    }
  }

  _render() {
    this.ring.style.transform = `rotateY(${this.angle}deg)`;
    this.cardEls.forEach((el, i) => el.classList.toggle('is-front', i === this.current));
    if (this.dotsEl) {
      [...this.dotsEl.children].forEach((d, i) => d.classList.toggle('active', i === this.current));
    }
  }

  next() {
    this.current = (this.current + 1) % this.items.length;
    this.angle = -this.current * this.step;
    this._render();
  }

  prev() {
    this.current = (this.current - 1 + this.items.length) % this.items.length;
    this.angle = -this.current * this.step;
    this._render();
  }

  goTo(i) {
    this.current = i;
    this.angle = -this.current * this.step;
    this._render();
  }

  attachControls({ prevBtn, nextBtn, dotsEl }) {
    if (prevBtn) prevBtn.addEventListener('click', () => { this._pauseThenResume(); this.prev(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { this._pauseThenResume(); this.next(); });
    if (dotsEl) {
      this.dotsEl = dotsEl;
      dotsEl.innerHTML = '';
      this.items.forEach((_, i) => {
        const dot = document.createElement('button');
        dot.setAttribute('aria-label', `Ir al elemento ${i + 1}`);
        dot.addEventListener('click', () => { this._pauseThenResume(); this.goTo(i); });
        dotsEl.appendChild(dot);
      });
      this._render();
    }
  }

  _startAutoplay() {
    this._timer = setInterval(() => this.next(), this.opts.interval);
  }
  _stopAutoplay() { clearInterval(this._timer); }
  _pauseThenResume() {
    this._stopAutoplay();
    if (this.opts.autoplay && !this.reducedMotion) {
      clearTimeout(this._resumeTimer);
      this._resumeTimer = setTimeout(() => this._startAutoplay(), 6000);
    }
  }

  _bindEvents() {
    this.stage.addEventListener('mouseenter', () => this._stopAutoplay());
    this.stage.addEventListener('mouseleave', () => { if (this.opts.autoplay && !this.reducedMotion) this._startAutoplay(); });

    // arrastre / swipe
    let startX = 0, dragging = false, startAngle = 0;
    const onDown = (x) => { dragging = true; startX = x; startAngle = this.angle; this._stopAutoplay(); this.ring.style.transition = 'none'; };
    const onMove = (x) => {
      if (!dragging) return;
      const dx = x - startX;
      this.ring.style.transform = `rotateY(${startAngle + dx * 0.3}deg)`;
    };
    const onUp = (x) => {
      if (!dragging) return;
      dragging = false;
      this.ring.style.transition = '';
      const dx = x - startX;
      if (Math.abs(dx) > 40) { dx > 0 ? this.prev() : this.next(); }
      else this._render();
      this._pauseThenResume();
    };

    this.stage.addEventListener('pointerdown', (e) => onDown(e.clientX));
    window.addEventListener('pointermove', (e) => onMove(e.clientX));
    window.addEventListener('pointerup', (e) => onUp(e.clientX));

    // teclado
    this.stage.setAttribute('tabindex', '0');
    this.stage.setAttribute('role', 'region');
    this.stage.setAttribute('aria-label', 'Carrusel de trabajos recientes');
    this.stage.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { this._pauseThenResume(); this.next(); }
      if (e.key === 'ArrowLeft') { this._pauseThenResume(); this.prev(); }
    });
  }
}
