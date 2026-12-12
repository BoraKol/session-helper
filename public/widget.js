(function () {
  'use strict';
  var script = document.currentScript;
  var wa = ((script && script.getAttribute('data-wa')) || '905321004500').replace(/\D/g, '');
  var intent = (script && script.getAttribute('data-intent')) || 'ONLINE_ON_GORUSME';
  var label = (script && script.getAttribute('data-label')) || 'WhatsApp Randevu';
  var text =
    '[INTENT:' +
    intent +
    '] Merhaba, web sitenizden yazıyorum. Uygun randevu saatlerini öğrenebilir miyim?';
  var url = 'https://wa.me/' + wa + '?text=' + encodeURIComponent(text);

  var btn = document.createElement('a');
  btn.href = url;
  btn.target = '_blank';
  btn.rel = 'noopener noreferrer';
  btn.textContent = label;
  btn.setAttribute('aria-label', label);
  btn.style.cssText =
    'position:fixed;right:20px;bottom:20px;z-index:99999;background:#10B981;color:#fff;' +
    'font-family:system-ui,-apple-system,sans-serif;font-size:13px;font-weight:600;' +
    'padding:12px 18px;border-radius:9999px;text-decoration:none;' +
    'box-shadow:0 10px 25px rgba(15,23,42,0.18);transition:transform 150ms ease;';

  btn.addEventListener('mouseenter', function () {
    btn.style.transform = 'translateY(-2px)';
  });
  btn.addEventListener('mouseleave', function () {
    btn.style.transform = 'translateY(0)';
  });

  if (document.body) {
    document.body.appendChild(btn);
  } else {
    document.addEventListener('DOMContentLoaded', function () {
      document.body.appendChild(btn);
    });
  }
})();
