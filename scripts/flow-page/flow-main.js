// Vendored from ~/Desktop/afiliate/affilate/extension/content/flow-main.js (2026-11-09). Proven against the real Google Flow page.
// Run inside Playwright by scripts/lib/flow.mjs through a chrome.runtime shim; edit selectors here when Flow's UI changes.
// Chạy trong "thế giới" của chính trang Flow (world: MAIN) để thấy được những gì script của trang làm.
// Script trong tiện ích (isolated world) KHÔNG thấy được lời gọi của trang tới URL.createObjectURL hay thẻ <a>.click(),
// nên các "hook" trước đây đặt trong flow.js không bao giờ chạy. Ở đây ta chỉ ghi nhận các Blob video lớn mà trang tạo ra
// (thường là file mp4 ngay trước khi tải xuống) rồi chuyển cho script tiện ích qua window.postMessage.
(() => {
  if (window.__aaMainHook) return;
  window.__aaMainHook = true;
  const original = URL.createObjectURL;
  URL.createObjectURL = function (obj) {
    try {
      if (obj instanceof Blob && obj.size > 50_000 && (/^video\//i.test(obj.type) || obj.type === "" || obj.type === "application/octet-stream")) {
        window.postMessage({ __aa: "flow-blob", blob: obj, size: obj.size, type: obj.type }, "*");
      }
    } catch {
      /* không ảnh hưởng trang */
    }
    return original.apply(this, arguments);
  };
})();
