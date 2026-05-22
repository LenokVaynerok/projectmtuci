// content.js
class AltTextExtension {
  constructor() {
    this.altTexts = new Map();
    this.cards = new Map();
    this.processing = new Set();
    this.processedThisSession = new Set();
    this.closedCards = new Set();
    this.draggedCards = new Set();
    this.cardImageObservers = new Map();
    this.cardVisibilityObservers = new Map();
    this.initialized = false;
    this.init();
  }

  init() {
    console.log('🚀 AltTextExtension initialized');
    this.initialized = false;

    this.loadStoredAltTexts().then(() => {
      this.initialized = true;
      console.log('✅ Extension fully initialized');
    });

    this.setupMessageListener();
    this.observeImages();

    window.addEventListener('beforeunload', () => this.cleanupAllObservers());
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      try {
        if (message.type === 'altTextGenerated') {
          this.processing.delete(message.imageUrl);
          this.handleAltTextGenerated(message);
        } else if (message.type === 'scanPageImages') {
          this.scanPageImages();
          sendResponse({ status: 'started' });
        } else if (message.type === 'clearAllCards') {
          this.clearAllCards();
          sendResponse({ status: 'cleared' });
        } else if (message.type === 'error') {
          if (message.imageUrl) this.processing.delete(message.imageUrl);
          this.showError(message.message);
        }
      } catch (err) {
        console.error('💥 Message handler crashed:', err);
      }
      return true;
    });
  }

  // Check if image meets relevance criteria (size + interactive check)
  isRelevantImage(element) {
    if (element.tagName !== 'IMG') return true;

    const width = element.naturalWidth || element.clientWidth || 0;
    const height = element.naturalHeight || element.clientHeight || 0;

    if (width < 30 && height < 30) {
      // Keep if it's interactive/button-like
      const isInteractive = element.closest('button, a, [role="button"], [tabindex="0"]') ||
                            element.getAttribute('role') === 'button' ||
                            window.getComputedStyle(element).cursor === 'pointer' ||
                            element.onclick || element.getAttribute('onclick');
      return isInteractive;
    }
    return true;
  }

  async loadStoredAltTexts() {
    try {
      const key = this.getStorageKey();
      const result = await chrome.storage.local.get([key]);
      if (result[key]) {
        Object.entries(result[key]).forEach(([url, data]) => {
          this.altTexts.set(url, data.text);
        });
      }
      this.reattachCardsForKnownImages();
    } catch (error) {
      console.error('Failed to load stored alt texts:', error);
    }
  }

  reattachCardsForKnownImages() {
    if (!this.initialized) return;
    document.querySelectorAll('img').forEach(img => {
      if (this.altTexts.has(img.src) && this.isRelevantImage(img)) {
        const altText = this.altTexts.get(img.src);
        if (altText && altText.trim() !== '' && altText.toLowerCase() !== 'none') {
          this.createFloatingCard(img, altText);
        }
      }
    });
  }

  observeImages() {
    const observer = new MutationObserver(mutations => {
      if (!this.initialized) return;

      let added = false;
      mutations.forEach(m => { if (m.addedNodes.length) added = true; });

      if (added) {
        document.querySelectorAll('img').forEach(img => {
          const cleanSrc = img.src.split('?')[0];
          const cardId = this.getCardId(img);
          if (this.altTexts.has(img.src) &&
              !this.cards.has(img) &&
              !this.processedThisSession.has(cleanSrc) &&
              !this.closedCards.has(cardId) &&
              this.isRelevantImage(img)) {
            const altText = this.altTexts.get(img.src);
            if (altText && altText.trim() !== '' && altText.toLowerCase() !== 'none') {
              this.createFloatingCard(img, altText);
            }
          }
        });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  handleAltTextGenerated(message) {
    if (!this.initialized) return;

    if (!message.altText || message.altText.trim() === '' ||
        message.altText.toLowerCase() === 'none' || message.altText.toLowerCase() === 'null') {
      return;
    }

    const targetUrl = message.imageUrl.split('?')[0];
    this.processing.delete(message.imageUrl);
    this.processing.delete(targetUrl);

    let img = Array.from(document.querySelectorAll('img')).find(el =>
      el.src.split('?')[0] === targetUrl || targetUrl.includes(el.src.split('?')[0])
    );

    if (!img) {
      img = Array.from(document.querySelectorAll('img')).find(el => {
        const elNorm = el.src.split('?')[0];
        return elNorm.includes(targetUrl) || targetUrl.includes(elNorm);
      });
    }

    if (img && this.isRelevantImage(img)) {
      const cardId = this.getCardId(img);
      if (this.closedCards.has(cardId)) return;

      const oldCard = this.cards.get(img);
      if (oldCard) this.cleanupCardObservers(oldCard.id);

      this.updateImageAltText(img, message.altText);
      this.createFloatingCard(img, message.altText);
    }
  }

  handleBackgroundImageResult(imageUrl, altText) {
    if (!altText || altText.trim() === '' || altText.toLowerCase() === 'none') return;

    const el = Array.from(document.querySelectorAll('*')).find(e => {
      const bg = window.getComputedStyle(e).backgroundImage;
      return bg !== 'none' && (bg.includes(imageUrl) || imageUrl.includes(bg.replace(/url\(["']?|["']?\)/g, '')));
    });
    if (el) {
      const cardId = this.getCardId(el);
      if (!this.closedCards.has(cardId)) {
        this.altTexts.set(imageUrl, altText);
        this.createFloatingCard(el, altText);
        this.saveAltTexts();
      }
    }
  }

  getCardId(element) {
    if (element.src) return element.src.split('?')[0];
    const bg = this.extractBgUrl(element);
    return bg ? bg.split('?')[0] : `bg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  updateImageAltText(img, altText) {
    img.alt = altText;
    this.altTexts.set(img.src, altText);
    this.saveAltTexts();
  }

  createFloatingCard(imageElement, altText) {
    if (this.cards.has(imageElement)) this.cards.get(imageElement).remove();

    const cardId = this.getCardId(imageElement);
    if (this.closedCards.has(cardId)) return;

    const card = document.createElement('div');
    card.className = 'ai-alt-card';
    card.id = `alt-card-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    // Start hidden, will be shown by visibility observer
    card.style.cssText = `
      position: fixed;
      min-width: 250px;
      max-width: 350px;
      background: rgba(255, 255, 255, 0.98);
      border: 1px solid #ddd;
      border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.15);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
      z-index: 999999;
      display: block;
      visibility: hidden;
      opacity: 0;
      transition: opacity 0.3s, transform 0.3s;
    `;

    card.innerHTML = `
      <div class="card-header" style="
        display: flex; justify-content: space-between; align-items: center;
        padding: 10px 12px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        border-radius: 8px 8px 0 0; cursor: move; user-select: none; color: white;
      ">
        <span style="font-weight: 600; font-size: 14px; display: flex; align-items: center; gap: 6px;">
          🎨 AI Alt Text
          <span class="follow-indicator" style="font-size: 10px; background: rgba(255,255,255,0.3); padding: 2px 6px; border-radius: 10px; font-weight: 400;">📌 Following</span>
        </span>
        <div style="display: flex; gap: 6px;">
          <button class="minimize-btn" style="background: rgba(255,255,255,0.2); border: none; border-radius: 4px; width: 28px; height: 28px; cursor: pointer; color: white; font-size: 16px; display: flex; align-items: center; justify-content: center;">−</button>
          <button class="close-btn" style="background: rgba(255,255,255,0.2); border: none; border-radius: 4px; width: 28px; height: 28px; cursor: pointer; color: white; font-size: 18px; display: flex; align-items: center; justify-content: center;">&times;</button>
        </div>
      </div>
      <div class="card-content" style="padding: 12px;">
        <textarea class="alt-textarea" style="width: 100%; min-height: 80px; padding: 10px; border: 1px solid #e0e0e0; border-radius: 6px; resize: vertical; font-size: 13px; font-family: inherit; box-sizing: border-box; line-height: 1.5;">${altText}</textarea>
        <div class="card-actions" style="display: flex; gap: 8px; margin-top: 10px;">
          <button class="copy-btn" style="flex: 1; padding: 8px 12px; border: 1px solid #ddd; border-radius: 6px; background: #f8f9fa; cursor: pointer; font-size: 13px; font-weight: 500;"> Copy</button>
          <button class="edit-btn" style="flex: 1; padding: 8px 12px; border: 1px solid #667eea; border-radius: 6px; background: #667eea; color: white; cursor: pointer; font-size: 13px; font-weight: 500;">️ Save</button>
        </div>
      </div>
    `;

    const closeBtn = card.querySelector('.close-btn');
    const minimizeBtn = card.querySelector('.minimize-btn');
    const header = card.querySelector('.card-header');
    const copyBtn = card.querySelector('.copy-btn');
    const editBtn = card.querySelector('.edit-btn');
    const textarea = card.querySelector('.alt-textarea');
    const followIndicator = card.querySelector('.follow-indicator');

    closeBtn.onclick = () => {
      this.closedCards.add(cardId);
      this.cleanupCardObservers(card.id);
      card.remove();
      this.cards.delete(imageElement);
      this.showNotification('Card hidden. Refresh page to show again.');
    };

    minimizeBtn.onclick = () => {
      const content = card.querySelector('.card-content');
      if (content.style.display === 'none') {
        content.style.display = 'block';
        minimizeBtn.textContent = '−';
      } else {
        content.style.display = 'none';
        minimizeBtn.textContent = '+';
      }
    };

    this.makeDraggable(card, header, imageElement, followIndicator);

    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(textarea.value);
      copyBtn.textContent = '✅ Copied!';
      copyBtn.style.background = '#d4edda';
      setTimeout(() => {
        copyBtn.textContent = '📋 Copy';
        copyBtn.style.background = '#f8f9fa';
      }, 2000);
    };

    editBtn.onclick = () => {
      const newText = textarea.value;
      if (imageElement.tagName === 'IMG') imageElement.alt = newText;
      const key = imageElement.src || this.extractBgUrl(imageElement);
      if (key) {
        this.altTexts.set(key, newText);
        this.saveAltTexts();
      }
      editBtn.textContent = '✅ Saved!';
      editBtn.style.background = '#28a745';
      setTimeout(() => {
        editBtn.textContent = '✏️ Save';
        editBtn.style.background = '#667eea';
      }, 2000);
      this.showNotification('Alt text saved!');
    };

    document.body.appendChild(card);
    this.smartPositionCard(card, imageElement);
    this.setupCardFollowObserver(card, imageElement);
    this.setupVisibilityObserver(card, imageElement);

    this.cards.set(imageElement, card);
  }

  setupVisibilityObserver(card, imageElement) {
    const cardId = card.id;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (this.draggedCards.has(cardId)) return;
        const isVisible = entry.isIntersecting;
        card.style.visibility = isVisible ? 'visible' : 'hidden';
        card.style.opacity = isVisible ? '0.95' : '0';
      });
    }, { root: null, rootMargin: '0px', threshold: 0.1 });

    observer.observe(imageElement);

    // Immediate check to fix "never appears" bug
    requestAnimationFrame(() => {
      if (this.draggedCards.has(cardId)) return;
      const rect = imageElement.getBoundingClientRect();
      const isInViewport = rect.top < window.innerHeight && rect.bottom > 0 &&
                           rect.left < window.innerWidth && rect.right > 0;
      if (isInViewport) {
        card.style.visibility = 'visible';
        card.style.opacity = '0.95';
      }
    });

    if (!this.cardVisibilityObservers.has(cardId)) {
      this.cardVisibilityObservers.set(cardId, []);
    }
    this.cardVisibilityObservers.get(cardId).push(observer);
  }

  extractBgUrl(el) {
    const bg = window.getComputedStyle(el).backgroundImage;
    return bg !== 'none' ? bg.replace(/url\(["']?|["']?\)/g, '') : null;
  }

  smartPositionCard(card, imageElement) {
    const rect = imageElement.getBoundingClientRect();
    const cardWidth = 350;
    const cardHeight = 250;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const scrollTop = window.scrollY;
    const scrollLeft = window.scrollX;

    let top = rect.top + scrollTop - cardHeight - 15;
    let left = rect.left + scrollLeft;

    if (top < scrollTop) top = rect.bottom + scrollTop + 15;
    if (left < scrollLeft) left = scrollLeft + 10;
    if (left + cardWidth > scrollLeft + viewportWidth) left = scrollLeft + viewportWidth - cardWidth - 10;
    if (top < scrollTop + 10) top = scrollTop + 10;
    if (top + cardHeight > scrollTop + viewportHeight) top = scrollTop + viewportHeight - cardHeight - 10;

    card.style.left = `${Math.max(0, left)}px`;
    card.style.top = `${Math.max(0, top)}px`;
  }

  makeDraggable(card, handle, imageElement, followIndicator) {
    let isDragging = false;
    let startX, startY, initialLeft, initialTop;

    handle.addEventListener('mousedown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      isDragging = true;
      card.style.transition = 'none';
      const rect = card.getBoundingClientRect();
      startX = e.clientX; startY = e.clientY;
      initialLeft = rect.left; initialTop = rect.top;
      handle.style.cursor = 'grabbing';
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      let newLeft = initialLeft + (e.clientX - startX);
      let newTop = initialTop + (e.clientY - startY);
      const vpW = window.innerWidth, vpH = window.innerHeight;
      const cW = card.offsetWidth, cH = card.offsetHeight;
      newLeft = Math.max(0, Math.min(newLeft, vpW - cW - 10));
      newTop = Math.max(0, Math.min(newTop, vpH - cH - 10));
      card.style.left = `${newLeft}px`;
      card.style.top = `${newTop}px`;
    });

    document.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        card.style.transition = 'opacity 0.3s';
        handle.style.cursor = 'move';
        this.draggedCards.add(card.id);
        this.cleanupCardObservers(card.id);
        if (followIndicator) followIndicator.style.display = 'none';
        this.showNotification('Card pinned. Refresh page to reset.');
      }
    });
  }

  setupCardFollowObserver(card, imageElement) {
    const cardId = card.id;
    const updatePosition = () => {
      if (this.draggedCards.has(cardId)) return;
      this.smartPositionCard(card, imageElement);
    };

    const resizeObserver = new ResizeObserver(updatePosition);
    resizeObserver.observe(imageElement);

    const scrollHandler = () => requestAnimationFrame(updatePosition);
    const resizeHandler = () => requestAnimationFrame(updatePosition);

    window.addEventListener('scroll', scrollHandler, { passive: true });
    window.addEventListener('resize', resizeHandler, { passive: true });

    this.cardImageObservers.set(cardId, { resizeObserver, scrollHandler, resizeHandler });
  }

  cleanupCardObservers(cardId) {
    const imgObs = this.cardImageObservers.get(cardId);
    if (imgObs) {
      imgObs.resizeObserver.disconnect();
      window.removeEventListener('scroll', imgObs.scrollHandler);
      window.removeEventListener('resize', imgObs.resizeHandler);
      this.cardImageObservers.delete(cardId);
    }

    const visObs = this.cardVisibilityObservers.get(cardId);
    if (visObs) {
      visObs.forEach(o => o.disconnect());
      this.cardVisibilityObservers.delete(cardId);
    }
  }

  cleanupAllObservers() {
    this.cardImageObservers.forEach((o) => {
      o.resizeObserver.disconnect();
      window.removeEventListener('scroll', o.scrollHandler);
      window.removeEventListener('resize', o.resizeHandler);
    });
    this.cardImageObservers.clear();

    this.cardVisibilityObservers.forEach(arr => arr.forEach(o => o.disconnect()));
    this.cardVisibilityObservers.clear();
  }

  clearAllCards() {
    this.cards.forEach(card => card.remove());
    this.cards.clear();
    this.closedCards.clear();
    this.draggedCards.clear();
    this.processedThisSession.clear();
    this.processing.clear();
    chrome.storage.local.clear();
    this.cleanupAllObservers();
    console.log('✅ All cards and memory cleared');
  }

  scanPageImages() {
    if (!this.initialized) return;

    const urls = new Set();

    document.querySelectorAll('img').forEach(i => {
      if (!this.isRelevantImage(i)) return;
      const cleanSrc = i.src.split('?')[0];
      const cardId = this.getCardId(i);
      if (i.src && !this.altTexts.has(i.src) && !this.processing.has(cleanSrc) &&
          !this.processedThisSession.has(cleanSrc) && !this.closedCards.has(cardId)) {
        urls.add(i.src);
        this.processing.add(cleanSrc);
        this.processedThisSession.add(cleanSrc);
      }
    });

    document.querySelectorAll('*').forEach(el => {
      const bg = window.getComputedStyle(el).backgroundImage;
      if (bg !== 'none') {
        const url = bg.replace(/url\(["']?|["']?\)/g, '');
        const cleanUrl = url.split('?')[0];
        const cardId = this.getCardId(el);
        if (url && !this.altTexts.has(url) && !this.processing.has(cleanUrl) &&
            !this.processedThisSession.has(cleanUrl) && !this.closedCards.has(cardId)) {
          urls.add(url);
          this.processing.add(cleanUrl);
          this.processedThisSession.add(cleanUrl);
        }
      }
    });

    if (urls.size > 0) {
      this.showNotification(`Processing ${urls.size} image(s)...`);
      urls.forEach(u => chrome.runtime.sendMessage({ type: 'processImage', imageUrl: u }));
    } else {
      this.showNotification('No relevant images to process');
    }
  }

  async saveAltTexts() {
    try {
      const key = this.getStorageKey();
      const data = {};
      for (const [u, t] of this.altTexts) data[u] = { text: t, timestamp: Date.now() };
      await chrome.storage.local.set({ [key]: data });
      this.cleanupOldEntries();
    } catch (error) { console.error('Save failed:', error); }
  }

  async cleanupOldEntries() {
    try {
      const key = this.getStorageKey();
      const res = await chrome.storage.local.get([key]);
      if (!res[key]) return;
      const cut = Date.now() - (12 * 60 * 60 * 1000);
      const clean = {};
      for (const [u, d] of Object.entries(res[key])) if (d.timestamp > cut) clean[u] = d;
      await chrome.storage.local.set({ [key]: clean });
    } catch (error) { console.error('Cleanup failed:', error); }
  }

  getStorageKey() { return `altTexts:${window.location.hostname}${window.location.pathname}`; }

  showError(msg) { this.showNotification(msg, '#f44336'); }

  showNotification(msg, bg = '#4CAF50') {
    const n = document.createElement('div');
    n.style.cssText = `position:fixed;top:20px;right:20px;background:${bg};color:white;padding:12px 16px;border-radius:6px;z-index:1000000;font-family:sans-serif;font-size:13px;max-width:300px;box-shadow:0 4px 12px rgba(0,0,0,0.15);animation:slideIn 0.3s ease;`;
    n.textContent = msg;
    document.body.appendChild(n);
    if (!document.getElementById('alt-text-styles')) {
      const s = document.createElement('style');
      s.id = 'alt-text-styles';
      s.textContent = '@keyframes slideIn{from{transform:translateX(100%);opacity:0}to{transform:translateX(0);opacity:1}}';
      document.head.appendChild(s);
    }
    setTimeout(() => { n.style.opacity = '0'; n.style.transition = 'opacity 0.3s'; setTimeout(() => n.remove(), 300); }, 3000);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new AltTextExtension());
} else {
  new AltTextExtension();
}