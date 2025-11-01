chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "GET_PAGE_TEXT") {
      sendResponse(document.body.innerText || "");
    }
  });
  