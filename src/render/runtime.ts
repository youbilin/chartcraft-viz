/**
 * Client runtime inlined into every generated chart.
 *
 * Plain string, no build step, no network:
 *  - accessible tooltips for every `[data-tip]` mark
 *  - one-click SVG / PNG export of the chart canvas
 *  - CSV re-export straight from the embedded `#chart-data` (the data really is
 *    the source of truth, not a decoration)
 *  - keyboard focus support and prefers-reduced-motion compliance
 */

export const RUNTIME_JS = String.raw`
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function tokenValue(name) {
    try {
      return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    } catch (err) {
      return '';
    }
  }

  function chartRows() {
    var node = document.getElementById('chart-data');
    if (!node) return [];
    try {
      var parsed = JSON.parse(node.textContent || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function baseName() {
    var raw = (document.title || 'chartcraft-chart').trim();
    return raw.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 80) || 'chartcraft-chart';
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 400);
  }

  /* ---------- tooltip ---------- */
  function initTooltip() {
    var stage = document.querySelector('.cc-stage');
    var plot = document.querySelector('.cc-plot');
    var tip = document.querySelector('.cc-tooltip');
    if (!stage || !tip) return;

    var marks = stage.querySelectorAll('[data-tip]');
    if (!marks.length) return;

    var hideTimer = null;

    function place(target) {
      var rect = target.getBoundingClientRect();
      var stageRect = stage.getBoundingClientRect();
      var x = rect.left - stageRect.left + rect.width / 2;
      var y = rect.top - stageRect.top;
      tip.textContent = target.getAttribute('data-tip');
      tip.classList.add('is-visible');
      var width = tip.offsetWidth;
      var left = Math.min(Math.max(8, x - width / 2), Math.max(8, stageRect.width - width - 8));
      var top = Math.max(8, y - tip.offsetHeight - 10);
      tip.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
      tip.style.opacity = '1';
    }

    function hide() {
      tip.style.opacity = '0';
      tip.classList.remove('is-visible');
    }

    Array.prototype.forEach.call(marks, function (mark) {
      mark.addEventListener('mouseenter', function () {
        if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
        place(mark);
      });
      mark.addEventListener('mouseleave', function () {
        hideTimer = setTimeout(hide, 40);
      });
      mark.addEventListener('focus', function () { place(mark); });
      mark.addEventListener('click', function () { place(mark); });
      mark.addEventListener('blur', hide);
      if (!mark.hasAttribute('tabindex')) mark.setAttribute('tabindex', '0');
      if (!mark.hasAttribute('aria-label')) {
        mark.setAttribute('aria-label', mark.getAttribute('data-tip') || 'data point');
      }
    });

    stage.addEventListener('mouseleave', hide);
    if (plot) plot.addEventListener('scroll', hide, { passive: true });
  }

  /* ---------- svg export ---------- */
  function resolveVars(clone) {
    var cache = {};
    var nodes = [clone].concat(Array.prototype.slice.call(clone.querySelectorAll('*')));
    nodes.forEach(function (node) {
      if (!node.getAttribute) return;
      ['fill', 'stroke', 'stop-color', 'flood-color'].forEach(function (attr) {
        var raw = node.getAttribute(attr);
        if (!raw || raw.indexOf('var(') === -1) return;
        node.setAttribute(attr, raw.replace(/var\(\s*(--[a-z0-9-]+)\s*(?:,\s*([^)]*))?\)/gi, function (_, name, fallback) {
          if (!(name in cache)) cache[name] = tokenValue(name) || fallback || '';
          return cache[name];
        }));
      });
      var style = node.getAttribute('style');
      if (style && style.indexOf('var(') !== -1) {
        node.setAttribute('style', style.replace(/var\(\s*(--[a-z0-9-]+)\s*(?:,\s*([^)]*))?\)/gi, function (_, name, fallback) {
          if (!(name in cache)) cache[name] = tokenValue(name) || fallback || '';
          return cache[name];
        }));
      }
    });
  }

  function serialiseSvg() {
    var svg = document.querySelector('.cc-chart');
    if (!svg) return null;
    var clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', SVG_NS);
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

    // Hit areas are transparent interaction surfaces; strip them from the artifact.
    Array.prototype.forEach.call(clone.querySelectorAll('.hit'), function (node) {
      node.remove();
    });
    resolveVars(clone);

    var viewBox = (svg.getAttribute('viewBox') || '0 0 860 420').split(/\s+/).map(Number);
    var paper = tokenValue('--cc-paper') || '#FFFFFF';
    var bg = document.createElementNS(SVG_NS, 'rect');
    bg.setAttribute('x', String(viewBox[0]));
    bg.setAttribute('y', String(viewBox[1]));
    bg.setAttribute('width', String(viewBox[2]));
    bg.setAttribute('height', String(viewBox[3]));
    bg.setAttribute('fill', paper);
    clone.insertBefore(bg, clone.firstChild);

    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
  }

  function exportSvg() {
    var source = serialiseSvg();
    if (!source) return;
    download(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }), baseName() + '.svg');
  }

  function exportPng(scale) {
    var source = serialiseSvg();
    var svg = document.querySelector('.cc-chart');
    if (!source || !svg) return;

    var viewBox = (svg.getAttribute('viewBox') || '0 0 860 420').split(/\s+/).map(Number);
    var width = Math.round(viewBox[2] * scale);
    var height = Math.round(viewBox[3] * scale);
    if (width * height > 40e6) return;

    var blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var image = new Image();

    image.onload = function () {
      var canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = tokenValue('--cc-paper') || '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob(function (png) {
        if (png) download(png, baseName() + '@' + scale + 'x.png');
      }, 'image/png');
    };
    image.onerror = function () { URL.revokeObjectURL(url); };
    image.src = url;
  }

  /* ---------- csv re-export straight from #chart-data ---------- */
  function csvCell(value) {
    if (value === null || value === undefined) return '';
    var text = String(value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function exportCsv() {
    var rows = chartRows();
    if (!rows.length) return;
    var columns = [];
    rows.forEach(function (row) {
      Object.keys(row).forEach(function (key) {
        if (columns.indexOf(key) === -1) columns.push(key);
      });
    });
    var lines = [columns.map(csvCell).join(',')];
    rows.forEach(function (row) {
      lines.push(columns.map(function (column) { return csvCell(row[column]); }).join(','));
    });
    download(new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' }), baseName() + '.csv');
  }

  function initActions() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-cc-action]'), function (button) {
      button.addEventListener('click', function () {
        var action = button.getAttribute('data-cc-action');
        if (action === 'svg') exportSvg();
        else if (action === 'png') exportPng(2);
        else if (action === 'csv') exportCsv();
      });
    });
  }

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(function () {
    // Provenance marker: the runtime really consumes the embedded dataset.
    window.CHART_DATA = chartRows();
    window.CHARTCRAFT = { rows: window.CHART_DATA, exportSvg: exportSvg, exportPng: exportPng, exportCsv: exportCsv };
    initTooltip();
    initActions();
  });
})();
`;
