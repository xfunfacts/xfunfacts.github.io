/* Public snapshot data and safe DOM rendering for xFunFacts Pages. */
(function () {
  'use strict';

  const slugPattern = /^[a-z0-9][a-z0-9_-]*$/;
  const normalize = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
  let loading;
  const normalizedTitles = new WeakMap();
  const pools = new WeakMap();
  const idMaps = new WeakMap();

  function byId(data) {
    if (!idMaps.has(data)) idMaps.set(data, new Map(data.facts.map(fact => [fact.id, fact])));
    return idMaps.get(data);
  }

  function load() {
    if (!loading) {
      loading = fetch('/facts-index.json').then(response => {
        if (!response.ok) throw new Error('Fact index unavailable');
        return response.json();
      }).then(data => {
        if (!data.topics || !Array.isArray(data.facts)) throw new Error('Invalid fact index');
        return {
          topics: data.topics,
          facts: data.facts.filter(fact => slugPattern.test(fact.slug))
        };
      }).catch(error => {
        loading = null;
        throw error;
      });
    }
    return loading;
  }

  // The CMS validates that sitemap.xml contains exactly the published articles.
  // Read its URLs for unfiltered navigation. Topic intersections, search and
  // bookmarks still use the authoritative catalog, shared once per document.
  const hasSitemap = !document.querySelector('meta[name="robots"][content*="noarchive"]');
  let links;
  function quickFetch(path) {
    // A stalled preview is recoverable through the regular catalog.
    return fetch(path, {redirect: 'error', signal: window.AbortSignal?.timeout?.(6000)});
  }
  function articleLinks() {
    if (!links) {
      links = quickFetch('/sitemap.xml').then(response => {
        if (!response.ok) throw new Error('Sitemap unavailable');
        return response.text();
      }).then(text => {
        const xml = new DOMParser().parseFromString(text, 'application/xml');
        const prefix = 'https://xfunfacts.github.io/';
        const slugs = [];
        for (const loc of xml.querySelectorAll('url > loc')) {
          const href = loc.textContent.trim();
          if (!href.startsWith(prefix) || !href.endsWith('/')) continue;
          const slug = href.slice(prefix.length, -1);
          if (slugPattern.test(slug)) slugs.push(slug);
        }
        if (slugs.length < 2 || xml.querySelector('parsererror')) throw new Error('Invalid sitemap');
        return slugs;
      }).catch(error => {
        links = null;
        throw error;
      });
    }
    return links;
  }

  function warm(scope) {
    return hasSitemap && scope === 'all' && !loading ? articleLinks() : load();
  }

  async function randomSlug(exclude, history) {
    const slugs = await articleLinks();
    const pool = slugs.filter(slug => slug !== exclude);
    const seen = new Set(history.map(item => item.s));
    const unread = seen.size ? pool.filter(slug => !seen.has(slug)) : pool;
    const choices = unread.length ? unread : pool;
    return choices[Math.floor(Math.random() * choices.length)];
  }

  async function nextSlug(scope, id, slug, history) {
    if (hasSitemap && scope === 'all' && !loading && history.every(item => item.s)) {
      try { return await randomSlug(slug, history); } catch { /* use catalog */ }
    }
    const fact = pick(await load(), scope, id, new Set(history.map(item => item.i)));
    return fact && fact.slug;
  }

  async function preview(slug) {
    const response = await quickFetch(factUrl(slug));
    if (!response.ok) throw new Error('Article unavailable');
    // Parse in an inert template. Never insert article markup or execute
    // its scripts. Only copy validated strings through the usual renderer.
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const root = template.content;
    const row = root.querySelector('article[data-ff-fact]').dataset;
    const topics = Object.create(null);
    for (const chip of document.querySelectorAll('[data-ff-inplace="random"], .ff-topic-chip')) {
      const key = chip.dataset.ffScope || chip.pathname.slice(1, -1);
      if (key !== 'all' && slugPattern.test(key)) topics[key] = chip.textContent.trim();
    }
    const tags = row.ffCats.split(',').filter(Boolean);
    const summary = root.querySelector('meta[name="description"]').content;
    const id = Number(row.ffId);
    if (!Number.isSafeInteger(id) || !id || slug !== row.ffSlug || !row.ffTitle || !summary
        || !tags.length || !tags.every(tag => topics[tag]) || !/^https?:\/\//i.test(row.ffThumb)) {
      throw new Error('Incomplete article preview');
    }
    return {topics, facts: [{id, slug, topics: tags, theme: tags[0], title: row.ffTitle,
      summary, image: row.ffThumb}]};
  }

  async function featureData(scope, current) {
    if (hasSitemap && scope === 'all' && !loading) {
      try { return await preview(await randomSlug(current, [])); } catch { /* use catalog */ }
    }
    return load();
  }

  function factUrl(slug) {
    return slugPattern.test(slug) ? '/' + slug + '/' : '/random-fun-facts/';
  }

  function search(data, query) {
    const term = normalize(query);
    if (!term) return [];
    const words = term.split(/\s+/);
    // Do not copy or normalize the whole catalog for shuffle, Next or Saved.
    const ranks = [[], [], []];
    for (const fact of data.facts) {
      if (!normalizedTitles.has(fact)) normalizedTitles.set(fact, normalize(fact.title));
      const title = normalizedTitles.get(fact);
      if (title.startsWith(term)) ranks[0].push(fact);
      else if (title.includes(term)) ranks[1].push(fact);
      else if (words.every(word => title.includes(word))) ranks[2].push(fact);
    }
    for (const rank of ranks) rank.sort((a, b) => a.title.localeCompare(b.title));
    return ranks.flat();
  }

  function scopedFacts(data, scope) {
    if (!scope || scope === 'all') return data.facts;
    if (!pools.has(data)) pools.set(data, new Map());
    const index = pools.get(data);
    if (!index.has(scope)) {
      const topics = scope.split(':').filter(topic => topic !== 'all');
      index.set(scope, data.facts.filter(fact => topics.every(topic => fact.topics.includes(topic))));
    }
    return index.get(scope);
  }

  function pick(data, scope, excluded, seen) {
    const pool = scopedFacts(data, scope);
    const id = Number(excluded);
    if (!pool.length) return;
    // Uniform selection without allocating filtered lists on each shuffle.
    const index = Math.floor(Math.random() * pool.length);
    const candidate = pool[index];
    if (candidate.id !== id && !seen?.has(candidate.id)) return candidate;
    const available = pool.filter(fact => fact.id !== id);
    const unread = seen?.size ? available.filter(fact => !seen.has(fact.id)) : [];
    const choices = unread.length ? unread : available;
    return choices[Math.floor(Math.random() * choices.length)];
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function tagList(data, fact, small) {
    const list = element('span', 'ff-tags');
    for (const topic of fact.topics) {
      if (!Object.hasOwn(data.topics, topic)) continue;
      const name = topic === 'fun-facts-for-kids' ? 'For Kids' : data.topics[topic];
      list.append(element('span', 'ff-tag cat-' + topic + (small ? ' ff-tag--sm' : ''), name));
    }
    return list;
  }

  function setImage(img, fact, decorative) {
    img.alt = decorative ? '' : fact.alt;
    try {
      const url = new URL(fact.image);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        img.src = url.href;
        return;
      }
    } catch (error) {
      // Older articles can have no thumbnail.
    }
    img.removeAttribute('src');
  }

  function fillFeature(feature, data, fact, scope) {
    const url = factUrl(fact.slug);
    for (const name of [...feature.classList]) {
      if (name.startsWith('cat-')) feature.classList.remove(name);
    }
    if (fact.theme) feature.classList.add('cat-' + fact.theme);
    feature.dataset.ffId = fact.id;
    feature.dataset.ffSlug = fact.slug;
    feature.dataset.ffScope = scope;
    for (const link of feature.querySelectorAll('.ff-feature__title a, a.ff-feature__media, .ff-btn--primary:not([data-ff-next])')) {
      link.href = url;
    }
    const title = feature.querySelector('.ff-feature__title a');
    if (title) title.textContent = fact.title;
    const desc = feature.querySelector('.ff-feature__desc');
    if (desc) desc.textContent = fact.summary;
    const tags = feature.querySelector('.ff-tags');
    if (tags) tags.replaceChildren(...tagList(data, fact, false).childNodes);
    const img = feature.querySelector('.ff-feature__media img');
    if (img) {
      img.fetchPriority = 'high';
      setImage(img, fact, true);
      img.loading = 'eager';
    }
    const note = feature.querySelector('.ff-feature__note > span');
    if (note) {
      const count = note.querySelector('[data-ff-count]');
      const names = scope.split(':').map(topic => data.topics[topic]).filter(Boolean);
      note.textContent = names.length ? 'Picking facts from ' + names.join(' and ') + '.' :
        'Every click picks a new fact from the whole collection.';
      if (count) note.append(count);
    }

  }

  function card(data, fact, ranked = false) {
    const link = element('a', 'ff-card' + (fact.theme ? ' cat-' + fact.theme : ''));
    link.href = factUrl(fact.slug);
    link.dataset.ffCard = fact.id;
    const media = element('span', 'ff-card__media');
    const image = element('img');
    image.width = 800;
    image.height = 450;
    image.loading = 'lazy';
    image.fetchPriority = 'low';
    image.decoding = 'async';
    setImage(image, fact, false);
    media.append(image);
    const meta = element('span', 'ff-card__meta');
    if (ranked) meta.append(element('span', 'ff-card__num'));
    const read = element('span', 'ff-card__read', 'Read');
    read.hidden = true;
    meta.append(read);
    link.append(media, meta, element('h3', 'ff-card__title', fact.title), tagList(data, fact, true));
    return link;
  }

  window.FunFactsPages = { load, warm, nextSlug, featureData, byId, factUrl, search, scopedFacts, pick, fillFeature, card };
}());
