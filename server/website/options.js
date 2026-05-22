document.addEventListener('DOMContentLoaded', async () => {
  const spaceUrlInput = document.getElementById('spaceUrl');
  const apiKeyInput = document.getElementById('apiKey');
  const apiServiceInput = document.getElementById('apiService');
  const saveButton = document.getElementById('save');
  const clearButton = document.getElementById('clear');
  const statusDiv = document.getElementById('status');

  // Load saved settings
  try {
    const result = await chrome.storage.sync.get(['spaceUrl', 'apiKey', 'apiService']);
    if (result.spaceUrl) spaceUrlInput.value = result.spaceUrl;
    if (result.apiKey) apiKeyInput.value = result.apiKey;
    if (result.apiService) apiServiceInput.value = result.apiService;
  } catch (error) {
    showStatus('Error loading settings: ' + error.message, 'error');
  }

  // Save settings
  saveButton.addEventListener('click', async () => {
    const spaceUrl = spaceUrlInput.value.trim();
    const apiKey = apiKeyInput.value.trim();
    const apiService = apiServiceInput.value;

    // Validation: at least one method must be configured
    if (!spaceUrl && !apiKey) {
      showStatus('⚠️ Please enter either a Space URL or an API key.', 'error');
      return;
    }

    try {
      await chrome.storage.sync.set({ spaceUrl, apiKey, apiService });
      showStatus('✅ Settings saved successfully!', 'success');
    } catch (error) {
      showStatus('Error saving: ' + error.message, 'error');
    }
  });

  // Clear settings
  clearButton.addEventListener('click', async () => {
    try {
      await chrome.storage.sync.remove(['spaceUrl', 'apiKey', 'apiService']);
      spaceUrlInput.value = '';
      apiKeyInput.value = '';
      showStatus('🗑️ Settings cleared!', 'success');
    } catch (error) {
      showStatus('Error clearing: ' + error.message, 'error');
    }
  });

  function showStatus(message, type) {
    statusDiv.textContent = message;
    statusDiv.className = 'status ' + type;
    setTimeout(() => { statusDiv.style.display = 'none'; }, 3000);
  }
});