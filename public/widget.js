(function () {
  'use strict';
  var script = document.currentScript;
  var rawWa = (script && script.getAttribute('data-wa')) || '';
  var digits = rawWa.replace(/\D/g, '');
  if (digits.indexOf('00') === 0) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.indexOf('05') === 0) {
    digits = '9' + digits;
  } else if (digits.length === 10 && digits.indexOf('5') === 0) {
    digits = '90' + digits;
  }
  var wa = digits.length >= 10 && digits.length <= 15 && digits.indexOf('0') !== 0
    ? digits
    : '';

  var business = ((script && script.getAttribute('data-business')) || '').trim();
  var customUrl = ((script && script.getAttribute('data-url')) || '').trim();
  var safeCustomUrl = /^https?:\/\//i.test(customUrl) ? customUrl : '';
  var label =
    (script && script.getAttribute('data-label')) ||
    (safeCustomUrl ? '7/24 Randevu Al' : 'WhatsApp Randevu');
  var text = business
    ? 'Merhaba ' + business + ', web sitenizden yazıyorum. Uygun randevu saatlerini öğrenebilir miyim?'
    : 'Merhaba, web sitenizden yazıyorum. Uygun randevu saatlerini öğrenebilir miyim?';
  var url =
    safeCustomUrl ||
    (wa ? 'https://wa.me/' + wa : 'https://wa.me/') +
      '?text=' +
      encodeURIComponent(text);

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
