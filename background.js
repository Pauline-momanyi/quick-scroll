// Setup defaults on installation
chrome.runtime.onInstalled.addListener(() => {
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
    const defaults = {};
    if (result.activeMode === undefined) defaults.activeMode = "deep-work";
    if (result.deepWorkEnabled === undefined) defaults.deepWorkEnabled = false;
    if (result.geminiKey === undefined) defaults.geminiKey = "";
    if (result.deepWorkAutoScroll === undefined) defaults.deepWorkAutoScroll = false;
    if (result.presenterEnabled === undefined) defaults.presenterEnabled = false;
    if (result.scrollSpeed === undefined) defaults.scrollSpeed = 15;
    if (result.mirrorText === undefined) defaults.mirrorText = false;
    if (result.defenderEnabled === undefined) defaults.defenderEnabled = false;
    if (result.dangerUrls === undefined) defaults.dangerUrls = "reddit.com, x.com, twitter.com, youtube.com, instagram.com, tiktok.com";
    if (result.scrollLimit === undefined) defaults.scrollLimit = 5;
    if (result.defenderAutoScroll === undefined) defaults.defenderAutoScroll = false;

    if (Object.keys(defaults).length > 0) {
      chrome.storage.local.set(defaults);
    }
  });
  console.log("Focus Reading Assistant Background service worker initialized.");
});

// Listener to handle self tab destruction and API fetching requests
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'CLOSE_SELF' && sender.tab?.id) {
    chrome.tabs.remove(sender.tab.id);
    return;
  }

  if (message.type === 'FETCH_GEMINI') {
    const { text, key } = message;
    const url = `https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${key}`;
    const requestBody = {
      contents: [{
        parts: [{
          text: `Analyze the following paragraph. Perform two tasks:
1. Summarize it in a single concise sentence (under 18 words) suitable for a footnote reference display.
2. Identify the single most important sentence from the original paragraph that should be highlighted. Return the exact matching text of that sentence from the paragraph.

Return your response strictly in the following JSON format:
{
  "summary": "Concise sentence summarizing the paragraph.",
  "highlight": "The exact sentence from the original paragraph to highlight."
}

Paragraph text to analyze:
"${text}"`
        }]
      }],
      generationConfig: {
        responseMimeType: "application/json",
        maxOutputTokens: 150,
        temperature: 0.2
      }
    };

    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    })
    .then(response => response.json())
    .then(data => {
      if (data.candidates && data.candidates[0]?.content?.parts[0]?.text) {
        try {
          let replyText = data.candidates[0].content.parts[0].text.trim();
          // Strip potential markdown code block wrappers
          if (replyText.startsWith("```")) {
            replyText = replyText.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
          }
          const parsed = JSON.parse(replyText);
          sendResponse({ success: true, data: parsed });
        } catch (e) {
          console.error("JSON parsing failed for reply text:", data.candidates[0].content.parts[0].text);
          sendResponse({ success: false, error: "JSON parsing error: " + e.message });
        }
      } else {
        console.error("Gemini API error response:", data);
        const errMsg = data.error?.message || "Invalid response format or key error.";
        sendResponse({ success: false, error: errMsg });
      }
    })
    .catch(error => {
      console.error("Background fetch error:", error);
      sendResponse({ success: false, error: error.message });
    });

    return true; // Keep response channel open for async fetch
  }
});
