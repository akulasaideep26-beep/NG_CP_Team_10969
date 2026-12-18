// MediTrack – Cinematic Scroll-Driven Landing Page & Intro Video Transition

import { LANGUAGES } from './translations.js';

function applyLandingTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('meditrack_theme', theme);
}

function applyLandingLang(lang) {
  document.documentElement.setAttribute('lang', lang);
  localStorage.setItem('meditrack_lang', lang);
}

function setupHeroPhoneDemo() {
  const btn = document.getElementById('heroMarkTakenMockBtn');
  if (!btn) return;
  let marked = false;
  btn.addEventListener('click', () => {
    marked = !marked;
    btn.innerHTML = marked
      ? '<span>Dose Completed</span><span class="cta-tick-circle">✓</span>'
      : '<span>Mark as Taken</span><span class="cta-tick-circle">✓</span>';
    btn.style.background = marked ? '#10B981' : '#5599C6';
    const sub = document.getElementById('heroFloatStatusSub');
    if (sub) sub.textContent = marked ? 'Metformin • Marked just now' : 'Vitamin D • 8:04 AM';
  });
}

function setupSectionNavHighlight() {
  const navLinks = document.querySelectorAll('[data-nav-section]');
  const sections = ['home', 'features', 'family-care', 'how-it-works']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if (!sections.length || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          navLinks.forEach((a) => {
            a.classList.toggle('is-active', a.getAttribute('data-nav-section') === id);
          });
        }
      });
    },
    { rootMargin: '-35% 0px -50% 0px' }
  );

  sections.forEach((sec) => observer.observe(sec));
}

function initScrollAnimations() {
  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  if (!gsap || !ScrollTrigger) return;

  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return;

  gsap.registerPlugin(ScrollTrigger);
  const mm = gsap.matchMedia();

  // Desktop / Laptop: distinct transitions per section matching reference storyboard
  mm.add('(min-width: 769px)', () => {
    gsap.from('.gs-hero-el', {
      y: 24,
      opacity: 0,
      duration: 0.65,
      stagger: 0.08,
      ease: 'power2.out',
      clearProps: 'transform,opacity'
    });

    gsap.from('.gs-hero-phone', {
      y: 34,
      rotation: -5,
      opacity: 0,
      duration: 0.85,
      delay: 0.12,
      ease: 'power3.out',
      clearProps: 'transform,opacity'
    });

    gsap.to('.gs-float-badge', {
      y: -7,
      duration: 2.8,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
      stagger: 0.6
    });

    gsap.utils.toArray('.gs-fade-up').forEach((el) => {
      gsap.from(el, {
        y: 26,
        opacity: 0,
        duration: 0.65,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: el, start: 'top 85%', once: true }
      });
    });

    // Section 2 transition: 01 Gentle reminders & 02 See steady progress
    gsap.from('.gs-slide-left', {
      x: -36,
      opacity: 0,
      duration: 0.7,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '#features', start: 'top 76%', once: true }
    });
    gsap.from('.gs-slide-right', {
      x: 36,
      opacity: 0,
      duration: 0.7,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '#features', start: 'top 76%', once: true }
    });

    // Section 3 transition: Family phone & copy reveal
    gsap.from('.gs-family-left', {
      y: 30,
      opacity: 0,
      duration: 0.65,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '#family-care', start: 'top 78%', once: true }
    });
    gsap.from('.gs-family-right', {
      y: 30,
      opacity: 0,
      duration: 0.65,
      delay: 0.15,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '#family-care', start: 'top 78%', once: true }
    });

    // Section 4 transition: 3 bento cards stagger
    gsap.from('.gs-how-card', {
      y: 26,
      opacity: 0,
      duration: 0.55,
      stagger: 0.12,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '.ref-bento-3col', start: 'top 82%', once: true }
    });

    // Section 5 transition: Blue Brand Card + rising phone peek
    gsap.from('.gs-brand-card', {
      scale: 0.96,
      y: 24,
      opacity: 0,
      duration: 0.65,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '.final-blue-card', start: 'top 85%', once: true }
    });
    gsap.from('.gs-brand-phone', {
      y: 44,
      opacity: 0,
      duration: 0.75,
      delay: 0.14,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '.final-blue-card', start: 'top 85%', once: true }
    });
  });

  // Lightweight Mobile behavior
  mm.add('(max-width: 768px)', () => {
    gsap.from('.gs-hero-el, .gs-hero-phone', {
      opacity: 0,
      duration: 0.45,
      stagger: 0.05,
      ease: 'power1.out',
      clearProps: 'opacity'
    });
  });
}

function initLanding() {
  const savedTheme = localStorage.getItem('meditrack_theme') || 'soft-lavender';
  const savedLang = localStorage.getItem('meditrack_lang') || 'en';
  applyLandingTheme(savedTheme);
  applyLandingLang(savedLang);

  const langSel = document.getElementById('landingLangSelect');
  if (langSel) {
    langSel.innerHTML = LANGUAGES.map(
      (l) => `<option value="${l.code}" ${l.code === savedLang ? 'selected' : ''}>${l.label}</option>`
    ).join('');
    langSel.addEventListener('change', (e) => applyLandingLang(e.target.value));
  }

  const themeBtn = document.getElementById('landingThemeBtn');
  const themeMenu = document.getElementById('landingThemeMenu');
  themeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    themeMenu?.classList.toggle('hidden');
  });
  document.addEventListener('click', () => themeMenu?.classList.add('hidden'));

  document.querySelectorAll('[data-landing-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyLandingTheme(btn.getAttribute('data-landing-theme'));
    });
  });

  const mobileBtn = document.getElementById('mobileMenuBtn');
  const mobileDrawer = document.getElementById('mobileNavDrawer');
  mobileBtn?.addEventListener('click', () => {
    const isHidden = mobileDrawer?.classList.toggle('hidden');
    mobileBtn.setAttribute('aria-expanded', isHidden ? 'false' : 'true');
  });
  mobileDrawer?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      mobileDrawer.classList.add('hidden');
      mobileBtn?.setAttribute('aria-expanded', 'false');
    });
  });

  setupHeroPhoneDemo();
  setupSectionNavHighlight();
  setupIntroVideoTransition();
  initScrollAnimations();
  if (window.lucide) window.lucide.createIcons();
}

const INTRO_VIDEO_SRC = '/assets/videos/meditrack-intro.mp4';
let activeIntroOverlay = null;

function cleanupIntroOverlay() {
  document.documentElement.classList.remove('intro-video-active');
  document.body.classList.remove('intro-video-active');
  if (activeIntroOverlay) {
    const vid = activeIntroOverlay.querySelector('video');
    if (vid) {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
    }
    activeIntroOverlay.remove();
    activeIntroOverlay = null;
  }
}

function buildTargetRegistrationUrl(anchor) {
  try {
    const targetUrl = new URL(anchor.getAttribute('href') || '/index.html?tab=register', window.location.origin);
    const currentParams = new URLSearchParams(window.location.search);
    currentParams.forEach((value, key) => {
      if (!targetUrl.searchParams.has(key)) {
        targetUrl.searchParams.set(key, value);
      }
    });
    if (!targetUrl.searchParams.has('tab')) {
      targetUrl.searchParams.set('tab', 'register');
    }
    return `${targetUrl.pathname}${targetUrl.search}`;
  } catch {
    return '/index.html?tab=register';
  }
}

function showIntroVideoFallback(overlay, videoEl, targetUrl, messageText) {
  if (videoEl) {
    videoEl.pause();
    videoEl.classList.add('hidden');
  }
  let card = overlay.querySelector('.intro-video-fallback');
  if (!card) {
    card = document.createElement('div');
    card.className = 'intro-video-fallback';
    overlay.appendChild(card);
  }
  card.innerHTML = `
    <h3>Unable to Play Introduction Video</h3>
    <p id="introFallbackMsg"></p>
    <div class="intro-video-fallback-actions">
      <button type="button" class="btn btn-primary btn-sm" id="introRetryBtn">Retry</button>
      <a href="${targetUrl}" class="btn btn-secondary btn-sm" id="introContinueBtn">Continue</a>
    </div>
  `;
  const msgEl = card.querySelector('#introFallbackMsg');
  if (msgEl) msgEl.textContent = messageText || 'Video playback could not start automatically. Please retry or continue to registration.';

  card.querySelector('#introRetryBtn')?.addEventListener('click', () => {
    card.remove();
    startVideoPlayback(overlay, targetUrl);
  });
  card.querySelector('#introContinueBtn')?.addEventListener('click', (e) => {
    e.preventDefault();
    cleanupIntroOverlay();
    window.location.href = targetUrl;
  });
}

function startVideoPlayback(overlay, targetUrl) {
  const existingVideo = overlay.querySelector('video');
  if (existingVideo) existingVideo.remove();

  const video = document.createElement('video');
  video.className = 'intro-video-player';
  video.src = INTRO_VIDEO_SRC;
  video.preload = 'auto';
  video.controls = false;
  video.loop = false;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.disablePictureInPicture = true;

  let finished = false;
  const handleError = (reason) => {
    if (finished) return;
    finished = true;
    showIntroVideoFallback(overlay, video, targetUrl, reason);
  };

  video.addEventListener(
    'ended',
    () => {
      if (finished) return;
      finished = true;
      cleanupIntroOverlay();
      window.location.href = targetUrl;
    },
    { once: true }
  );

  video.addEventListener(
    'error',
    () => {
      handleError('The introduction video failed to load. Please retry or continue to registration.');
    },
    { once: true }
  );

  overlay.appendChild(video);

  try {
    video.currentTime = 0;
  } catch {
    video.addEventListener(
      'loadedmetadata',
      () => {
        try {
          video.currentTime = 0;
        } catch {
          // Ignore seek errors before ready
        }
      },
      { once: true }
    );
  }

  const playPromise = video.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch((err) => {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Browser playback permission is required before continuing. Click Retry to play the video or Continue to proceed.'
          : 'Unable to play the introduction video right now. Click Retry to try again or Continue to registration.';
      handleError(msg);
    });
  }
}

function setupIntroVideoTransition() {
  const triggers = document.querySelectorAll('[data-intro-start]');
  if (!triggers.length) return;

  window.addEventListener('pageshow', cleanupIntroOverlay);

  triggers.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (activeIntroOverlay) return;

      const targetUrl = buildTargetRegistrationUrl(btn);
      const overlay = document.createElement('div');
      overlay.id = 'introVideoOverlay';
      overlay.className = 'intro-video-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'MediTrack Care Introduction Video');

      document.documentElement.classList.add('intro-video-active');
      document.body.classList.add('intro-video-active');
      document.body.appendChild(overlay);
      activeIntroOverlay = overlay;

      startVideoPlayback(overlay, targetUrl);
    });
  });
}

initLanding();
