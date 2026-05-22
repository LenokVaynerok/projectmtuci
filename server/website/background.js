// background.js
let spaceUrl = '';
let apiKey = '';
let apiService = '';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'generateAltText',
    title: 'Generate Alt Text with AI',
    contexts: ['image']
  });
});

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync') {
    if (changes.spaceUrl) spaceUrl = changes.spaceUrl.newValue || '';
    if (changes.apiKey) apiKey = changes.apiKey.newValue || '';
    if (changes.apiService) apiService = changes.apiService.newValue || '';
  }
});

chrome.storage.sync.get(['spaceUrl', 'apiKey', 'apiService']).then((res) => {
  spaceUrl = res.spaceUrl || '';
  apiKey = res.apiKey || '';
  apiService = res.apiService || 'together';
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'generateAltText') {
    processImageForAltText(info.srcUrl, tab.id);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'processImage' && sender.tab) {
    processImageForAltText(message.imageUrl, sender.tab.id);
    return true;
  }
  return false;
});

async function processImageForAltText(imageUrl, tabId) {
  // Check configuration: need EITHER spaceUrl OR apiKey
  if (!spaceUrl && !apiKey) {
    sendMessageSafe(tabId, {
      type: 'error',
      message: '⚙️ Please configure either a Hugging Face Space URL or an API key in extension options.'
    });
    return;
  }

  try {
    const response = await fetch(imageUrl);
    const blob = await response.blob();

    if (blob.size > 10 * 1024 * 1024) {
      throw new Error('Image too large (>10MB). Try a smaller image.');
    }

    const base64 = await blobToBase64(blob);

    // Route to appropriate handler
    if (spaceUrl) {
      await sendToPythonServer(base64, tabId, imageUrl, 'space');
    } else {
      await sendToPythonServer(base64, tabId, imageUrl, 'api');
    }
  } catch (error) {
    console.error('Background error:', error);
    sendMessageSafe(tabId, { type: 'error', message: `Failed: ${error.message}` });
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function sendToPythonServer(base64Image, tabId, imageUrl, mode) {
  const payload = {
    image_base64: base64Image,
    mode: mode
  };

  if (mode === 'space' && spaceUrl) {
    payload.space_url = spaceUrl;
  }

  // Create abort controller for timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 70000); // 70 second timeout

  try {
    const response = await fetch('http://localhost:5000/generate_alt_text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Server ${response.status}: ${text.substring(0, 200)}`);
    }

    const data = await response.json();
    if (data.error) throw new Error(data.error);

    sendMessageSafe(tabId, {
      type: 'altTextGenerated',
      imageUrl,
      altText: data.alt_text || 'Could not generate description'
    });
  } catch (error) {
  clearTimeout(timeoutId);

  let userMessage = error.message;

  // Friendly messages for common issues
  if (error.message.includes('timed out') || error.message.includes('Timeout')) {
    userMessage = '⏰ The AI Space is waking up from sleep. Please wait ~60 seconds and try again.';
  } else if (error.message.includes('loading') || error.message.includes('503')) {
    userMessage = '⏳ The model is still loading. Please wait 30 seconds and try again.';
  } else if (error.message.includes('Connection refused')) {
    userMessage = '🔌 Could not connect to local server. Make sure `python server.py` is running.';
  }

  sendMessageSafe(tabId, {
    type: 'error',
    message: userMessage
  });
}
}

function sendMessageSafe(tabId, msg) {
  chrome.tabs.sendMessage(tabId, msg).catch(() => {});
}