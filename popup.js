document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const modeCards = document.querySelectorAll('.mode-card');
  const panels = document.querySelectorAll('.settings-panel');
  const statusText = document.getElementById('status-text');

  // Deep Work Elements
  const toggleDeepWork = document.getElementById('toggle-deep-work');
  const geminiKeyInput = document.getElementById('gemini-key');
  const deepWorkAutoScrollInput = document.getElementById('deep-work-autoscroll');
  const deepWorkScrollSpeedInput = document.getElementById('deep-work-scroll-speed');
  const deepWorkSpeedVal = document.getElementById('deep-work-speed-val');

  // Presenter Elements
  const togglePresenter = document.getElementById('toggle-presenter');
  const scrollSpeedInput = document.getElementById('scroll-speed');
  const speedVal = document.getElementById('speed-val');
  const mirrorTextInput = document.getElementById('mirror-text');

  // Defender Elements
  const toggleDefender = document.getElementById('toggle-defender');
  const dangerUrlsInput = document.getElementById('danger-urls');
  const scrollLimitInput = document.getElementById('scroll-limit');
  const limitVal = document.getElementById('limit-val');
  const defenderAutoScrollInput = document.getElementById('defender-autoscroll');
  const defenderScrollSpeedInput = document.getElementById('defender-scroll-speed');
  const defenderSpeedVal = document.getElementById('defender-speed-val');

  // Default config
  const DEFAULT_SETTINGS = {
    activeMode: 'deep-work',
    deepWorkEnabled: false,
    geminiKey: '',
    deepWorkAutoScroll: false,
    presenterEnabled: false,
    scrollSpeed: 15,
    mirrorText: false,
    defenderEnabled: false,
    dangerUrls: 'reddit.com, x.com, twitter.com, youtube.com, instagram.com, tiktok.com',
    scrollLimit: 5,
    defenderAutoScroll: false
  };

  let currentSettings = { ...DEFAULT_SETTINGS };

  // Load settings
  chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS), (result) => {
    // Merge defaults
    currentSettings = { ...DEFAULT_SETTINGS, ...result };
    
    // Apply UI states
    setActiveTab(currentSettings.activeMode);
    
    // Deep Work state
    toggleDeepWork.checked = currentSettings.deepWorkEnabled;
    geminiKeyInput.value = currentSettings.geminiKey || '';
    deepWorkAutoScrollInput.checked = currentSettings.deepWorkAutoScroll;
    deepWorkScrollSpeedInput.value = currentSettings.scrollSpeed;
    deepWorkSpeedVal.textContent = `${currentSettings.scrollSpeed} px/s`;

    // Presenter state
    togglePresenter.checked = currentSettings.presenterEnabled;
    scrollSpeedInput.value = currentSettings.scrollSpeed;
    speedVal.textContent = `${currentSettings.scrollSpeed} px/s`;
    mirrorTextInput.checked = currentSettings.mirrorText;

    // Defender state
    toggleDefender.checked = currentSettings.defenderEnabled;
    dangerUrlsInput.value = currentSettings.dangerUrls;
    scrollLimitInput.value = currentSettings.scrollLimit;
    limitVal.textContent = `${currentSettings.scrollLimit} viewports`;
    defenderAutoScrollInput.checked = currentSettings.defenderAutoScroll;
    defenderScrollSpeedInput.value = currentSettings.scrollSpeed;
    defenderSpeedVal.textContent = `${currentSettings.scrollSpeed} px/s`;
  });

  // Switch tabs
  modeCards.forEach(card => {
    card.addEventListener('click', () => {
      const mode = card.dataset.mode;
      setActiveTab(mode);
      saveSetting('activeMode', mode);
    });
  });

  function setActiveTab(mode) {
    modeCards.forEach(c => c.classList.remove('active'));
    panels.forEach(p => p.classList.remove('active'));

    const selectedCard = document.querySelector(`.mode-card[data-mode="${mode}"]`);
    const selectedPanel = document.getElementById(`panel-${mode}`);

    if (selectedCard) selectedCard.classList.add('active');
    if (selectedPanel) selectedPanel.classList.add('active');
  }

  // Event listeners for inputs - Saving states
  
  // Toggles (Mutex - Only one mode can be active at a time)
  toggleDeepWork.addEventListener('change', () => {
    const isChecked = toggleDeepWork.checked;
    if (isChecked) {
      // Turn off other modes
      togglePresenter.checked = false;
      toggleDefender.checked = false;
      
      chrome.storage.local.set({
        deepWorkEnabled: true,
        presenterEnabled: false,
        defenderEnabled: false
      }, notifyContentAndSave);
    } else {
      saveSetting('deepWorkEnabled', false);
    }
  });

  togglePresenter.addEventListener('change', () => {
    const isChecked = togglePresenter.checked;
    if (isChecked) {
      // Turn off other modes
      toggleDeepWork.checked = false;
      toggleDefender.checked = false;

      chrome.storage.local.set({
        deepWorkEnabled: false,
        presenterEnabled: true,
        defenderEnabled: false
      }, notifyContentAndSave);
    } else {
      saveSetting('presenterEnabled', false);
    }
  });

  toggleDefender.addEventListener('change', () => {
    const isChecked = toggleDefender.checked;
    if (isChecked) {
      // Turn off other modes
      toggleDeepWork.checked = false;
      togglePresenter.checked = false;

      chrome.storage.local.set({
        deepWorkEnabled: false,
        presenterEnabled: false,
        defenderEnabled: true
      }, notifyContentAndSave);
    } else {
      saveSetting('defenderEnabled', false);
    }
  });

  // Other controls
  geminiKeyInput.addEventListener('input', () => {
    saveSetting('geminiKey', geminiKeyInput.value.trim());
  });

  deepWorkAutoScrollInput.addEventListener('change', () => {
    saveSetting('deepWorkAutoScroll', deepWorkAutoScrollInput.checked);
  });

  deepWorkScrollSpeedInput.addEventListener('input', () => {
    const val = parseInt(deepWorkScrollSpeedInput.value, 10);
    deepWorkSpeedVal.textContent = `${val} px/s`;
    scrollSpeedInput.value = val;
    speedVal.textContent = `${val} px/s`;
    defenderScrollSpeedInput.value = val;
    defenderSpeedVal.textContent = `${val} px/s`;
    saveSetting('scrollSpeed', val);
  });

  scrollSpeedInput.addEventListener('input', () => {
    const val = parseInt(scrollSpeedInput.value, 10);
    speedVal.textContent = `${val} px/s`;
    deepWorkScrollSpeedInput.value = val;
    deepWorkSpeedVal.textContent = `${val} px/s`;
    defenderScrollSpeedInput.value = val;
    defenderSpeedVal.textContent = `${val} px/s`;
    saveSetting('scrollSpeed', val);
  });

  mirrorTextInput.addEventListener('change', () => {
    saveSetting('mirrorText', mirrorTextInput.checked);
  });

  dangerUrlsInput.addEventListener('input', () => {
    saveSetting('dangerUrls', dangerUrlsInput.value);
  });

  scrollLimitInput.addEventListener('input', () => {
    const val = parseInt(scrollLimitInput.value, 10);
    limitVal.textContent = `${val} viewports`;
    saveSetting('scrollLimit', val);
  });

  defenderAutoScrollInput.addEventListener('change', () => {
    saveSetting('defenderAutoScroll', defenderAutoScrollInput.checked);
  });

  defenderScrollSpeedInput.addEventListener('input', () => {
    const val = parseInt(defenderScrollSpeedInput.value, 10);
    defenderSpeedVal.textContent = `${val} px/s`;
    deepWorkScrollSpeedInput.value = val;
    deepWorkSpeedVal.textContent = `${val} px/s`;
    scrollSpeedInput.value = val;
    speedVal.textContent = `${val} px/s`;
    saveSetting('scrollSpeed', val);
  });

  // Save utility helper
  function saveSetting(key, value) {
    chrome.storage.local.set({ [key]: value }, notifyContentAndSave);
  }

  function notifyContentAndSave() {
    // Visual feedback
    statusText.textContent = 'Settings synced';
    statusText.classList.add('saved');
    setTimeout(() => {
      statusText.classList.remove('saved');
    }, 1500);

    // Send updated settings to active content script
    chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS), (settings) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]?.id) {
          chrome.tabs.sendMessage(tabs[0].id, {
            type: 'SETTINGS_CHANGED',
            settings: settings
          }).catch(err => {
            // Content script not loaded on this page, which is fine (e.g. chrome:// tabs)
            console.log('Tab messaging skipped:', err.message);
          });
        }
      });
    });
  }
});
