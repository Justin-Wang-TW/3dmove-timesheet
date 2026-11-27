/* Tailwind 設定（獨立成檔案，以符合 CSP：頁面不允許任何 inline script） */
if (window.tailwind) tailwind.config = {
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'Noto Sans TC', 'sans-serif'] },
      colors: {
        brand: { 50: '#f0f9ff', 100: '#e0f2fe', 500: '#0284c7', 600: '#0369a1', 700: '#075985', 800: '#0c4a6e' }
      }
    }
  }
};
