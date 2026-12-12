/*
 * VorldX Human Touch: small additions to Forgejo pages.
 *
 *  - file view:    Versions, and at an older version Compare with today's and
 *                  Restore this version
 *  - file history: a Compare link on every version, plus how going back works
 *  - navigation:   Admin console for Executive-Admins who are not site admins
 *
 * The PR conflict panel and Undo this change are rendered on the server
 * (templates/repo/pulls/trust.tmpl), so they work without JavaScript.
 *
 * This script only reads the page and adds links. Every action it links to is
 * a companion-service page that checks the user's access again on the server.
 * It never uses innerHTML with page data.
 */
(() => {
  'use strict';

  const script = document.currentScript;
  const signedIn = script?.dataset.signedIn === '1';
  const siteAdmin = script?.dataset.siteAdmin === '1';

  /** Split /owner/repo/src/commit/<sha>/<path> (any prefix) into its parts. */
  function parseCommitLink(href) {
    let url;
    try {
      url = new URL(href, window.location.origin);
    } catch {
      return null;
    }
    const m = url.pathname.match(/^\/([^/]+)\/([^/]+)\/src\/commit\/([0-9a-f]{7,64})\/(.+)$/i);
    if (!m) return null;
    const decode = (s) => s.split('/').map(decodeURIComponent).join('/');
    return {
      repo: `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`,
      sha: m[3],
      path: decode(m[4]),
    };
  }

  function companionUrl(route, params) {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) query.set(k, v);
    return `/vorldx/${route}?${query.toString()}`;
  }

  function button(label, href, { basic = true, mini = true } = {}) {
    const a = document.createElement('a');
    a.className = `ui${mini ? ' mini' : ''}${basic ? ' basic' : ''} button`;
    a.href = href;
    a.textContent = label;
    return a;
  }

  /* ---------- file view ---------- */

  function enhanceFileView() {
    const actions = document.querySelector('.file-header-right.file-actions');
    if (!actions || actions.dataset.vx) return;
    actions.dataset.vx = '1';

    // At an older version the URL itself is /src/commit/<sha>/<path>; on a
    // branch, Forgejo's Permalink button carries the commit and path.
    const here = parseCommitLink(window.location.pathname);
    const permalink = actions.querySelector('a[href*="/src/commit/"]');
    const file = here || (permalink && parseCommitLink(permalink.getAttribute('href')));
    if (!file) return;

    const group = actions.querySelector('.ui.buttons') || actions;
    group.append(
      button('Versions', companionUrl('versions', { repo: file.repo, path: file.path })),
    );

    if (here) {
      const bar = document.createElement('div');
      bar.className = 'vx-panel vx-version-bar';
      const text = document.createElement('p');
      text.textContent = 'You are looking at an older version of this file.';
      const row = document.createElement('div');
      row.className = 'vx-actions';
      const compare = { repo: file.repo, path: file.path, from: file.sha };
      row.append(
        button("Compare with today's", companionUrl('versions/compare', compare), { mini: false }),
        button(
          'Restore this version',
          companionUrl('versions/compare', { ...compare, restore: '1' }),
          {
            basic: false,
            mini: false,
          },
        ),
      );
      bar.append(text, row);
      const header = actions.closest('.file-header');
      header?.parentElement?.insertBefore(bar, header);
    }
  }

  /* ---------- file history ---------- */

  function historyPanel() {
    const panel = document.createElement('section');
    panel.className = 'vx-panel vx-history-help';
    const h = document.createElement('h3');
    h.textContent = 'Nothing is ever lost';
    const p = document.createElement('p');
    p.textContent =
      'Every merged change is a saved version. You can open, download or bring back any of them, including decks, PDFs and videos.';
    const list = document.createElement('ol');
    for (const line of [
      'One file: Compare, then Restore this version.',
      'A whole pull request: open the merged PR and click Undo this change.',
      'Everything: an admin restores a nightly backup.',
    ]) {
      const li = document.createElement('li');
      li.textContent = line;
      list.append(li);
    }
    const note = document.createElement('p');
    note.textContent =
      'Restoring is itself a pull request, so it is reviewed and can be undone too.';
    panel.append(h, p, list, note);
    return panel;
  }

  function enhanceHistory() {
    const table = document.querySelector('#commits-table');
    if (!table || table.dataset.vx) return;
    table.dataset.vx = '1';

    let file = null;
    for (const row of table.querySelectorAll('tbody.commit-list > tr')) {
      // Only a single file's history links each version to /src/commit/<sha>/<path>.
      const link = row.querySelector('a[href*="/src/commit/"]');
      const version = link && parseCommitLink(link.getAttribute('href'));
      if (!version) continue;
      file = version;
      const cell = link.closest('td') || row.lastElementChild;
      const compare = button(
        'Compare',
        companionUrl('versions/compare', {
          repo: version.repo,
          path: version.path,
          from: version.sha,
        }),
      );
      compare.classList.add('vx-compare');
      compare.setAttribute(
        'aria-label',
        `Compare version ${version.sha.slice(0, 10)} with today's`,
      );
      cell.append(compare);
    }

    if (file) {
      const header = document.querySelector('.commits-table');
      header?.parentElement?.insertBefore(historyPanel(), header);
    }
  }

  /* ---------- navigation ---------- */

  function revealAdminLink() {
    if (!signedIn || siteAdmin) return;
    // Set by the companion after sign-in for Executive-Admins. It only decides
    // whether to show the link; the console checks membership on every request.
    if (!/(?:^|;\s*)vx_exec=1(?:;|$)/.test(document.cookie)) return;
    const logs = document.querySelector('#navbar .vx-nav-logs');
    if (!logs || document.querySelector('#navbar .vx-nav-admin')) return;
    const a = document.createElement('a');
    a.className = 'item vx-nav-admin';
    a.href = '/admin/vorldx';
    a.textContent = 'Admin console';
    logs.after(a);
  }

  function run() {
    for (const step of [revealAdminLink, enhanceFileView, enhanceHistory]) {
      try {
        step();
      } catch (err) {
        console.warn('[vorldx]', step.name, err);
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
