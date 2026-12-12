(function () {
  try {
    var pref = localStorage.getItem('session-helper-theme');
    var sysDark =
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = pref === 'dark' || (pref !== 'light' && sysDark);
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  } catch {
    // Ignore restricted storage contexts
  }
})();
