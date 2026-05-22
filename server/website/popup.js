document.addEventListener('DOMContentLoaded', async () => {
  const scanAllBtn = document.getElementById('scanAllBtn');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const statusDiv = document.getElementById('status');
  const configStatusDiv = document.getElementById('configStatus');

  // Check if Space URL is configured
  try {
    const result = await chrome.storage.sync.get(['spaceUrl', 'apiKey']);

    if (!result.spaceUrl && !result.apiKey) {
      configStatusDiv.style.display = 'block';
      configStatusDiv.textContent = '⚠️ No Hugging Face Space configured. Please configure in settings.';
    } else if (result.spaceUrl) {
      configStatusDiv.style.display = 'block';
      configStatusDiv.style.background = '#d4edda';
      configStatusDiv.style.color = '#155724';
      configStatusDiv.textContent = '✅ Connected to Hugging Face Space';
    }
  } catch (error) {
    console.error('Error checking config:', error);
  }

  // Scan all images on current page
  scanAllBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    const result = await chrome.storage.sync.get(['spaceUrl', 'apiKey']);
    if (!result.spaceUrl && !result.apiKey) {
      showStatus('⚠️ Please configure your Hugging Face Space URL in settings first.', 'error');
      return;
    }

    try {
      chrome.tabs.sendMessage(tab.id, { type: 'scanPageImages' }, (response) => {
        if (chrome.runtime.lastError) {
          showStatus('Extension not loaded on this page. Refresh to enable.', 'error');
        } else {
          showStatus('✅ Scanning images... Check page for results.', 'success');
          setTimeout(() => {
            window.close();
          }, 1500);
        }
      });
    } catch (error) {
      showStatus('Error: ' + error.message, 'error');
    }
  });

  // Clear all cards and memory
  clearAllBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    try {
      chrome.tabs.sendMessage(tab.id, { type: 'clearAllCards' }, (response) => {
        if (chrome.runtime.lastError) {
          showStatus('Extension not loaded on this page. Refresh to enable.', 'error');
        } else {
          showStatus('✅ All cards cleared from page and memory!', 'success');
          setTimeout(() => {
            window.close();
          }, 1500);
        }
      });
    } catch (error) {
      showStatus('Error: ' + error.message, 'error');
    }
  });

  // Open settings page
  settingsBtn.addEventListener('click', () => {
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      chrome.tabs.create({
        url: chrome.runtime.getURL('options.html')
      });
    }
    window.close();
  });

  function showStatus(message, type) {
    statusDiv.textContent = message;
    statusDiv.className = 'status ' + type;
    setTimeout(() => {
      statusDiv.style.display = 'none';
    }, 3000);
  }
});