// Content Script for Context-Aware Reading Assistant

let settings = {};
let sidebarElement = null;
let sidebarToggleBtn = null;
let presenterOverlay = null;
let defenderOverlay = null;
let scrollTrackingActive = false;
let prompterScrollInterval = null;
let prompterIsScrolling = false;
let footnoteCounter = 0;

let pageScrollerWidget = null;
let pageScrollInterval = null;
let pageIsScrolling = false;

// Initialize settings
chrome.storage.local.get([
  "activeMode",
  "deepWorkEnabled",
  "geminiKey",
  "deepWorkAutoScroll",
  "presenterEnabled",
  "scrollSpeed",
  "mirrorText",
  "defenderEnabled",
  "dangerUrls",
  "scrollLimit",
  "defenderAutoScroll"
], (result) => {
  settings = result;
  if (settings.scrollSpeed !== undefined) {
    settings.scrollSpeed = Number(settings.scrollSpeed) || 15;
  } else {
    settings.scrollSpeed = 15;
  }
  synchronizeState();
});

// Standard observer to listen to storage changes across popup and pages
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local') {
    for (const [key, { newValue }] of Object.entries(changes)) {
      settings[key] = newValue;
    }
    if (settings.scrollSpeed !== undefined) {
      settings.scrollSpeed = Number(settings.scrollSpeed) || 15;
    }
    synchronizeState();
  }
});

// Synchronize all features based on active settings
function synchronizeState() {
  // 1. Deep Work Mode
  if (settings.deepWorkEnabled) {
    initDeepWork();
  } else {
    cleanupDeepWork();
  }

  // 2. Presenter Mode
  if (settings.presenterEnabled) {
    initPresenter();
  } else {
    cleanupPresenter();
  }

  // 3. Defender Mode
  if (settings.defenderEnabled) {
    initDefender();
  } else {
    cleanupDefender();
  }

  // 4. Webpage Auto-Scroll (Shared between Deep Work and Defender)
  const autoScrollActive = (settings.deepWorkEnabled && settings.deepWorkAutoScroll) ||
                           (settings.defenderEnabled && settings.defenderAutoScroll);
  if (autoScrollActive) {
    initWebpageAutoScroller();
  } else {
    cleanupWebpageAutoScroller();
  }
}

// ----------------------------------------------------
// 1. Deep Work Mode Implementation
// ----------------------------------------------------
function initDeepWork() {
  if (document.querySelector('.focus-sidebar-toggle-btn')) return;

  const headers = Array.from(document.querySelectorAll('h1, h2, h3'));
  
  // Conditionally show TOC sidebar only if page has enough headers (>= 2)
  if (headers.length >= 2) {
    // Inject toggle tab
    sidebarToggleBtn = document.createElement('button');
    sidebarToggleBtn.className = 'focus-sidebar-toggle-btn';
    sidebarToggleBtn.innerHTML = '<span>TOC</span> ☰';
    document.body.appendChild(sidebarToggleBtn);

    // Inject Sidebar
    sidebarElement = document.createElement('div');
    sidebarElement.className = 'focus-sidebar';
    
    // Header
    const sidebarHeader = document.createElement('div');
    sidebarHeader.className = 'focus-sidebar-header';
    sidebarHeader.innerHTML = `
      <h2>SECTIONS MAP</h2>
      <button class="focus-sidebar-close">×</button>
    `;
    sidebarElement.appendChild(sidebarHeader);

    // Content container
    const sidebarContent = document.createElement('div');
    sidebarContent.className = 'focus-sidebar-content';
    
    // Add clickable header nodes
    headers.forEach((header, index) => {
      if (!header.id) {
        header.id = `focus-header-target-${index}`;
      }

      const link = document.createElement('a');
      link.className = `focus-toc-item focus-toc-${header.tagName.toLowerCase()}`;
      link.innerText = header.innerText.trim() || `Section ${index + 1}`;
      link.title = header.innerText.trim();
      
      link.addEventListener('click', (e) => {
        e.preventDefault();
        header.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Pulse header visual highlight
        header.style.transition = 'text-shadow 0.5s, transform 0.5s';
        header.style.textShadow = '0 0 10px rgba(139, 92, 246, 0.6)';
        setTimeout(() => {
          header.style.textShadow = 'none';
        }, 1200);
      });

      sidebarContent.appendChild(link);
    });
    sidebarElement.appendChild(sidebarContent);
    document.body.appendChild(sidebarElement);

    // Sidebar Slide Events
    sidebarToggleBtn.addEventListener('click', () => {
      sidebarElement.classList.add('open');
      sidebarToggleBtn.style.display = 'none';
    });

    sidebarHeader.querySelector('.focus-sidebar-close').addEventListener('click', () => {
      sidebarElement.classList.remove('open');
      sidebarToggleBtn.style.display = 'flex';
    });
  }

  // Inject AI trigger buttons next to long paragraphs
  const paras = Array.from(document.querySelectorAll('p'));
  paras.forEach(p => {
    const wordCount = p.innerText.trim().split(/\s+/).length;
    if (wordCount > 20 && !p.querySelector('.focus-para-ai-btn')) {
      const triggerBtn = document.createElement('span');
      triggerBtn.className = 'focus-para-ai-btn';
      triggerBtn.innerText = '✨ SUMMARY';
      
      triggerBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (triggerBtn.dataset.busy === 'true') return;

        triggerBtn.dataset.busy = 'true';
        triggerBtn.innerText = '⏳ THINKING...';

        try {
          const rawText = p.innerText.replace('✨ SUMMARY', '').trim();
          const { summary, highlight } = await requestAISummaryAndHighlight(rawText);

          // Highlight matching sentence inside paragraph
          if (highlight && rawText.includes(highlight)) {
            const highlightedHtml = p.innerHTML.replace(
              highlight,
              `<span class="focus-highlight">${highlight}</span>`
            );
            p.innerHTML = highlightedHtml;
          } else {
            const sentences = rawText.split(/[.!?]+/);
            if (sentences.length > 0) {
              const firstSentence = sentences[0].trim();
              if (firstSentence.length > 5 && rawText.includes(firstSentence)) {
                p.innerHTML = p.innerHTML.replace(
                  firstSentence,
                  `<span class="focus-highlight">${firstSentence}</span>`
                );
              }
            }
          }

          footnoteCounter++;
          
          // Remove previous footnote if present
          const existingFootnote = p.nextElementSibling;
          if (existingFootnote && existingFootnote.classList.contains('focus-footnote-block')) {
            existingFootnote.remove();
          }

          // Insert footnote superscript marker
          const markerSup = document.createElement('sup');
          markerSup.className = 'focus-footnote-marker';
          markerSup.style.color = 'var(--foc-purple)';
          markerSup.style.fontSize = '9px';
          markerSup.style.fontWeight = 'bold';
          markerSup.style.marginLeft = '3px';
          markerSup.innerText = `[${footnoteCounter}]`;
          p.appendChild(markerSup);

          // Build footnote block
          const footnoteBlock = document.createElement('div');
          footnoteBlock.className = 'focus-footnote-block';
          footnoteBlock.innerHTML = `
            <button class="focus-footnote-close">×</button>
            <strong>[${footnoteCounter}] AI INSIGHT:</strong> ${summary}
          `;

          // Close button trigger
          footnoteBlock.querySelector('.focus-footnote-close').addEventListener('click', () => {
            footnoteBlock.remove();
            markerSup.remove();
            p.innerHTML = p.innerHTML.replace(/<span class="focus-highlight">|<\/span>/g, '');
            restoreAIButton(p);
          });

          p.after(footnoteBlock);
          triggerBtn.remove();

        } catch (err) {
          console.error(err);
          triggerBtn.innerText = '❌ FAILED';
          setTimeout(() => {
            triggerBtn.innerText = '✨ SUMMARY';
            triggerBtn.dataset.busy = 'false';
          }, 2000);
        }
      });

      p.appendChild(triggerBtn);
    }
  });
}

function restoreAIButton(p) {
  if (p.querySelector('.focus-para-ai-btn')) return;
  const triggerBtn = document.createElement('span');
  triggerBtn.className = 'focus-para-ai-btn';
  triggerBtn.innerText = '✨ SUMMARY';
  
  triggerBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    initDeepWork();
  });
  p.appendChild(triggerBtn);
}

function cleanupDeepWork() {
  if (sidebarElement) sidebarElement.remove();
  if (sidebarToggleBtn) sidebarToggleBtn.remove();
  
  document.querySelectorAll('.focus-para-ai-btn').forEach(el => el.remove());
  document.querySelectorAll('.focus-footnote-block').forEach(el => el.remove());
  document.querySelectorAll('.focus-footnote-marker').forEach(el => el.remove());
  
  document.querySelectorAll('.focus-highlight').forEach(el => {
    const parent = el.parentNode;
    if (parent) {
      parent.replaceChild(document.createTextNode(el.innerText), el);
      parent.normalize();
    }
  });

  sidebarElement = null;
  sidebarToggleBtn = null;
}

// Request AI summary from Gemini
async function requestAISummaryAndHighlight(text) {
  if (!settings.geminiKey) {
    return new Promise((resolve) => {
      setTimeout(() => {
        const sentences = text.split(/(?<=[.!?])\s+/);
        const mainSentence = sentences[0] || text;
        resolve({
          summary: `This section highlights "${text.slice(0, 40)}..." emphasizing core details.`,
          highlight: mainSentence
        });
      }, 700);
    });
  }

  return new Promise((resolve) => {
    try {
      if (!chrome.runtime || !chrome.runtime.id) {
        throw new Error("Extension context invalidated.");
      }
      chrome.runtime.sendMessage({
        type: 'FETCH_GEMINI',
        text: text,
        key: settings.geminiKey
      }, (response) => {
        if (chrome.runtime.lastError) {
          console.warn("Runtime lastError:", chrome.runtime.lastError.message);
          const firstSentence = text.split(/[.!?]+/)[0] || text;
          resolve({
            summary: "AI reference insight generated (Refresh page to connect extension).",
            highlight: firstSentence.trim()
          });
          return;
        }
        if (response && response.success && response.data) {
          resolve({
            summary: response.data.summary || "Summary generated successfully.",
            highlight: response.data.highlight || ""
          });
        } else {
          console.error("Gemini API background routing error:", response?.error);
          const firstSentence = text.split(/[.!?]+/)[0] || text;
          resolve({
            summary: `AI reference insight generated. (${response?.error || "Invalid response format or key error."})`,
            highlight: firstSentence.trim()
          });
        }
      });
    } catch (err) {
      console.warn("Extension context invalidated. Fallback to local simulated summary.", err);
      const sentences = text.split(/(?<=[.!?])\s+/);
      const mainSentence = sentences[0] || text;
      resolve({
        summary: `This section highlights "${text.slice(0, 40)}..." (Please refresh the page to reload the extension)`,
        highlight: mainSentence
      });
    }
  });
}

// ----------------------------------------------------
// 2. Presenter Mode (Teleprompter)
// ----------------------------------------------------
function initPresenter() {
  if (presenterOverlay) {
    syncPresenterDynamics();
    return;
  }

  const elements = Array.from(document.querySelectorAll('p, h1, h2, h3'));
  const lines = elements
    .map(el => el.innerText.trim())
    .filter(text => text.split(/\s+/).length > 6 && !text.includes('✨ SUMMARY'));

  if (lines.length === 0) {
    lines.push("No readable paragraph text detected on this webpage for Presenter Mode.");
  }

  presenterOverlay = document.createElement('div');
  presenterOverlay.className = 'focus-presenter-overlay';
  
  presenterOverlay.innerHTML = `
    <div class="focus-presenter-guide-line"></div>
    
    <div class="focus-presenter-chamber" id="prompter-chamber">
      <div class="focus-presenter-content" id="prompter-text-body">
        ${lines.map(line => `<p style="margin-bottom: 50px;">${line}</p>`).join('')}
      </div>
    </div>

    <div class="focus-presenter-controller">
      <button class="focus-ctrl-btn" id="prompter-play-btn" title="Play/Pause">▶</button>
      <div class="focus-ctrl-slider-group">
        <span>Speed:</span>
        <input type="range" id="prompter-speed-slider" min="5" max="60" value="${settings.scrollSpeed}" class="focus-ctrl-slider">
      </div>
      <button class="focus-ctrl-btn" id="prompter-mirror-btn" title="Mirror Mode">🪞</button>
      <button class="focus-ctrl-btn" id="prompter-font-plus" title="Increase Font">+</button>
      <button class="focus-ctrl-btn" id="prompter-font-minus" title="Decrease Font">-</button>
      <button class="focus-ctrl-btn exit-btn" id="prompter-exit-btn" title="Exit Presenter">❌</button>
    </div>
  `;

  document.body.appendChild(presenterOverlay);
  document.body.style.overflow = 'hidden';

  const playBtn = presenterOverlay.querySelector('#prompter-play-btn');
  const speedSlider = presenterOverlay.querySelector('#prompter-speed-slider');
  const mirrorBtn = presenterOverlay.querySelector('#prompter-mirror-btn');
  const fontPlusBtn = presenterOverlay.querySelector('#prompter-font-plus');
  const fontMinusBtn = presenterOverlay.querySelector('#prompter-font-minus');
  const exitBtn = presenterOverlay.querySelector('#prompter-exit-btn');
  const textBody = presenterOverlay.querySelector('#prompter-text-body');
  const chamber = presenterOverlay.querySelector('#prompter-chamber');

  let currentFontSize = 36;

  playBtn.addEventListener('click', toggleScroller);
  
  speedSlider.addEventListener('input', () => {
    const val = parseInt(speedSlider.value, 10);
    settings.scrollSpeed = val;
    chrome.storage.local.set({ scrollSpeed: val });
    if (prompterIsScrolling) {
      stopPrompterScroll();
      startPrompterScroll();
    }
  });

  mirrorBtn.addEventListener('click', () => {
    const nextMirror = !settings.mirrorText;
    settings.mirrorText = nextMirror;
    chrome.storage.local.set({ mirrorText: nextMirror });
    syncPresenterDynamics();
  });

  fontPlusBtn.addEventListener('click', () => {
    currentFontSize = Math.min(currentFontSize + 4, 72);
    textBody.style.fontSize = `${currentFontSize}px`;
  });

  fontMinusBtn.addEventListener('click', () => {
    currentFontSize = Math.max(currentFontSize - 4, 20);
    textBody.style.fontSize = `${currentFontSize}px`;
  });

  exitBtn.addEventListener('click', () => {
    chrome.storage.local.set({ presenterEnabled: false });
  });

  syncPresenterDynamics();

  function toggleScroller() {
    if (prompterIsScrolling) {
      stopPrompterScroll();
      playBtn.innerText = '▶';
    } else {
      startPrompterScroll();
      playBtn.innerText = '⏸';
    }
  }

  let prompterAccumulatedScroll = 0;

  function startPrompterScroll() {
    prompterIsScrolling = true;
    const intervalMs = 20;
    prompterAccumulatedScroll = chamber.scrollTop;
    prompterScrollInterval = setInterval(() => {
      const speed = Number(settings.scrollSpeed) || 15;
      const pxPerFrame = speed * (intervalMs / 1000);
      prompterAccumulatedScroll += pxPerFrame;
      chamber.scrollTop = Math.floor(prompterAccumulatedScroll);

      if (chamber.scrollHeight - chamber.scrollTop <= chamber.clientHeight + 2) {
        stopPrompterScroll();
        playBtn.innerText = '▶';
      }
    }, intervalMs);
  }

  function stopPrompterScroll() {
    prompterIsScrolling = false;
    if (prompterScrollInterval) {
      clearInterval(prompterScrollInterval);
      prompterScrollInterval = null;
    }
  }
}

function syncPresenterDynamics() {
  if (!presenterOverlay) return;
  const textBody = presenterOverlay.querySelector('#prompter-text-body');
  const speedSlider = presenterOverlay.querySelector('#prompter-speed-slider');
  
  if (settings.mirrorText) {
    textBody.classList.add('focus-presenter-mirror');
  } else {
    textBody.classList.remove('focus-presenter-mirror');
  }

  if (speedSlider) {
    speedSlider.value = settings.scrollSpeed;
  }
}

function cleanupPresenter() {
  if (prompterScrollInterval) {
    clearInterval(prompterScrollInterval);
    prompterScrollInterval = null;
  }
  prompterIsScrolling = false;

  if (presenterOverlay) {
    presenterOverlay.remove();
    presenterOverlay = null;
    document.body.style.overflow = 'auto';
  }
}

// ----------------------------------------------------
// 3. Doom-Scroll Defender Mode
// ----------------------------------------------------
function initDefender() {
  if (scrollTrackingActive) return;

  const currentDomain = window.location.hostname.toLowerCase();
  const dangerDomains = settings.dangerUrls
    .split(',')
    .map(domain => domain.trim().toLowerCase())
    .filter(domain => domain.length > 0);

  const isDangerMatch = dangerDomains.some(domain => currentDomain.includes(domain));

  if (isDangerMatch) {
    window.addEventListener('scroll', handleDefenderScroll);
    scrollTrackingActive = true;
    console.log("Defender Mode scroll monitor active:", currentDomain);
  }
}

function handleDefenderScroll() {
  if (defenderOverlay) return;

  const scrollY = window.scrollY;
  const viewportHeight = window.innerHeight;
  const scrolledViewports = scrollY / viewportHeight;

  if (scrolledViewports >= settings.scrollLimit) {
    triggerDefenderLock();
  }
}

function triggerDefenderLock() {
  document.body.style.overflow = 'hidden';

  defenderOverlay = document.createElement('div');
  defenderOverlay.className = 'focus-defender-overlay';
  defenderOverlay.innerHTML = `
    <div class="focus-defender-card">
      <div class="focus-defender-icon">🌀</div>
      <h2>GRAVITY WELL ALERT</h2>
      <p>You have drifted down <strong>${settings.scrollLimit} viewports</strong> into the doom-scroll social vortex. Break the orbit now?</p>
      <div class="focus-defender-actions">
        <button class="focus-defender-btn rescue-btn" id="defender-rescue">Rescue Me (Reset Scroll)</button>
        <button class="focus-defender-btn close-btn" id="defender-close-tab">Close Tab</button>
      </div>
    </div>
  `;

  document.body.appendChild(defenderOverlay);

  defenderOverlay.querySelector('#defender-rescue').addEventListener('click', () => {
    cleanupDefenderOverlay();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  defenderOverlay.querySelector('#defender-close-tab').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'CLOSE_SELF' });
  });
}

function cleanupDefenderOverlay() {
  if (defenderOverlay) {
    defenderOverlay.remove();
    defenderOverlay = null;
    document.body.style.overflow = 'auto';
  }
}

function cleanupDefender() {
  cleanupDefenderOverlay();
  if (scrollTrackingActive) {
    window.removeEventListener('scroll', handleDefenderScroll);
    scrollTrackingActive = false;
  }
}

// ----------------------------------------------------
// 4. Webpage Auto-Scroller Engine
// ----------------------------------------------------
function initWebpageAutoScroller() {
  if (pageScrollerWidget) {
    const speedLbl = pageScrollerWidget.querySelector('.focus-scroller-speed-lbl');
    if (speedLbl) speedLbl.innerText = `${settings.scrollSpeed} px/s`;
    return;
  }

  pageScrollerWidget = document.createElement('div');
  pageScrollerWidget.className = 'focus-page-scroller-bar';
  pageScrollerWidget.innerHTML = `
    <span class="focus-scroller-title">AUTOSCROLL</span>
    <button class="focus-scroller-play-btn">▶</button>
    <button class="focus-scroller-minus-btn">−</button>
    <span class="focus-scroller-speed-lbl">${settings.scrollSpeed} px/s</span>
    <button class="focus-scroller-plus-btn">+</button>
  `;

  document.body.appendChild(pageScrollerWidget);

  const playBtn = pageScrollerWidget.querySelector('.focus-scroller-play-btn');
  playBtn.addEventListener('click', () => {
    if (pageIsScrolling) {
      stopPageScroll();
      playBtn.innerText = '▶';
    } else {
      startPageScroll();
      playBtn.innerText = '⏸';
    }
  });

  const minusBtn = pageScrollerWidget.querySelector('.focus-scroller-minus-btn');
  const plusBtn = pageScrollerWidget.querySelector('.focus-scroller-plus-btn');

  minusBtn.addEventListener('click', () => {
    let speed = Number(settings.scrollSpeed) || 15;
    speed = Math.max(5, speed - 5);
    chrome.storage.local.set({ scrollSpeed: speed });
  });

  plusBtn.addEventListener('click', () => {
    let speed = Number(settings.scrollSpeed) || 15;
    speed = Math.min(60, speed + 5);
    chrome.storage.local.set({ scrollSpeed: speed });
  });

  let accumulatedScroll = window.scrollY;

  function startPageScroll() {
    pageIsScrolling = true;
    const intervalMs = 20;
    accumulatedScroll = window.scrollY;
    pageScrollInterval = setInterval(() => {
      const speed = Number(settings.scrollSpeed) || 15;
      const pxPerFrame = speed * (intervalMs / 1000);
      accumulatedScroll += pxPerFrame;
      
      const currentScroll = window.scrollY;
      const targetScroll = Math.floor(accumulatedScroll);
      
      if (targetScroll > currentScroll) {
        window.scrollTo(0, targetScroll);
        // If we couldn't scroll further (e.g. hit bottom), sync the accumulator
        if (window.scrollY < targetScroll) {
          accumulatedScroll = window.scrollY;
        }
      }
      
      if ((window.innerHeight + window.scrollY) >= document.body.offsetHeight - 2) {
        stopPageScroll();
        playBtn.innerText = '▶';
      }
    }, intervalMs);
  }

  function stopPageScroll() {
    pageIsScrolling = false;
    if (pageScrollInterval) {
      clearInterval(pageScrollInterval);
      pageScrollInterval = null;
    }
  }
}

function cleanupWebpageAutoScroller() {
  if (pageScrollInterval) {
    clearInterval(pageScrollInterval);
    pageScrollInterval = null;
  }
  pageIsScrolling = false;
  if (pageScrollerWidget) {
    pageScrollerWidget.remove();
    pageScrollerWidget = null;
  }
}
