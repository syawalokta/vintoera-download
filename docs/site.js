// Reads Vintoera's releases straight from GitHub, so the site follows every new release by itself.
(() => {
  const REPO = 'syawalokta/vintoera-download';
  const API = `https://api.github.com/repos/${REPO}/releases?per_page=20`;
  const FALLBACK = `https://github.com/${REPO}/releases/latest/download/Vintoera.apk`;
  const CACHE_KEY = 'vintoera-releases';

  const pickApk = rel => rel.assets.find(a => a.name === 'Vintoera.apk') || rel.assets.find(a => a.name.endsWith('.apk'));
  const mb = bytes => (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB';
  const date = iso => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** Small Markdown subset for release notes: headings, lists, bold, italic, links, paragraphs. */
  function markdown(md) {
    const inline = t => esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
    const out = []; let list = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of String(md || '').replace(/\r/g, '').split('\n')) {
      const line = raw.trim();
      let m;
      if (!line) { close(); continue; }
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { close(); const lv = Math.min(3, m[1].length + 1); out.push(`<h${lv}>${inline(m[2])}</h${lv}>`); continue; }
      if ((m = line.match(/^[-*]\s+(.*)$/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
      if ((m = line.match(/^\d+[.)]\s+(.*)$/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
      close(); out.push(`<p>${inline(line)}</p>`);
    }
    close();
    return out.join('');
  }

  async function releases() {
    // Reuse a recent copy for 10 minutes: GitHub allows 60 unauthenticated calls per hour per visitor.
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (c && Date.now() - c.at < 600000) return c.data;
    } catch (e) {}
    const res = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error('GitHub ' + res.status);
    const data = (await res.json()).filter(r => !r.draft && !r.prerelease && pickApk(r));
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch (e) {}
    return data;
  }

  window.Vintoera = { REPO, FALLBACK, pickApk, mb, date, esc, markdown, releases };

  // Every element with data-latest="..." gets that field of the newest release.
  document.addEventListener('DOMContentLoaded', () => {
    const fill = latest => {
      const apk = latest && pickApk(latest);
      document.querySelectorAll('[data-download]').forEach(a => { a.href = apk ? apk.browser_download_url : FALLBACK; });
      document.querySelectorAll('[data-latest]').forEach(el => {
        const k = el.dataset.latest;
        const v = !latest ? '' : k === 'version' ? latest.tag_name.replace(/^v/, '') : k === 'size' ? mb(apk.size) : k === 'date' ? date(latest.published_at) : '';
        if (v) el.textContent = v; else if (!latest) el.textContent = el.dataset.fallback || '';
        el.classList.remove('skeleton');
      });
    };
    releases().then(list => {
      fill(list[0]);
      const total = list.reduce((n, r) => n + r.assets.reduce((m, a) => m + (a.name.endsWith('.apk') ? a.download_count : 0), 0), 0);
      document.querySelectorAll('[data-downloads]').forEach(el => { el.textContent = total.toLocaleString('id-ID'); el.classList.remove('skeleton'); });
      document.dispatchEvent(new CustomEvent('vintoera:releases', { detail: list }));
    }).catch(() => {
      fill(null);
      document.querySelectorAll('[data-downloads]').forEach(el => { el.closest('[data-hide-if-unknown]')?.setAttribute('hidden', ''); });
      document.dispatchEvent(new CustomEvent('vintoera:releases', { detail: null }));
    });
  });
})();
