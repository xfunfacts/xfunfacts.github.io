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
      loading = fetch('/facts-index.json', refresh ? {cache: 'reload'} : {}).then(response => {
        if (!response.ok) throw new Error('Fact index unavailable');
        return response.json();
      }).then(data => {
        if (!data.topics || !Array.isArray(data.facts)) throw new Error('Invalid fact index');
        return {
          topics: data.topics,
          facts: data.facts.filter(fact => slugPattern.test(fact.slug)),
          ...(Array.isArray(data.collections) ? {collections: data.collections} : {})
        };
      }).catch(error => {
        loading = null;
        throw error;
      });
    }
    return loading;
  }

  // The full catalog stays authoritative for apps, preview builds and fallbacks.
  // The CMS generates the web indexes from those exact bytes in the same commit.
  const fast = !document.querySelector('meta[name="robots"][content*="noarchive"]');
  const indexes = new Map(), parts = new Map();
  let release, staged, idleTimer, imageProbe, refresh = false;
  const connection = navigator.connection;
  const economical = connection && (connection.saveData || /[23]g/.test(connection.effectiveType));

  async function get(path, cache = 'default') {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), 4500);
    try {
      const response = await fetch(path, {cache, redirect: 'error', signal: control.signal});
      if (!response.ok) throw new Error('Unavailable website data');
      return await response.arrayBuffer();
    } finally { clearTimeout(timer); }
  }
  const parse = bytes => JSON.parse(new TextDecoder().decode(bytes));

  function index(name) {
    if (!indexes.has(name)) {
      if (!release) release = get('/xfunfacts-release.json').then(parse);
      indexes.set(name, Promise.all([release, get('/assets/fast/' + name + '.json')])
        .then(([receipt, bytes]) => {
          const item = parse(bytes);
          if (item.v !== 1 || !item.topics || !Array.isArray(item.rows)
              || item.rows.length !== receipt.article_count || !/^[a-f0-9]{64}$/.test(item.catalog)
              || item.catalog !== receipt.catalog_sha256) {
            refresh = true;
            throw new Error('Different website release');
          }
          const names = Object.keys(item.topics);
          if (name === 'ids' && item.parts?.length !== 128) throw new Error('Invalid preview index');
          item.facts = item.rows.map(row => {
            const [id, slug, title] = row;
            if (!Number.isSafeInteger(id) || id <= 0 || (name !== 'ids' && !slugPattern.test(slug))) {
              throw new Error('Invalid fact identity');
            }
            if (name === 'search') {
              if (typeof title !== 'string') throw new Error('Missing title');
              return {id, slug, title};
            }
            if (name === 'smart-search') {
              const [, , , summary, alt, mask] = row;
              if (typeof title !== 'string' || typeof summary !== 'string' || typeof alt !== 'string'
                  || !Number.isInteger(mask) || mask < 1 || mask >= 2 ** names.length) {
                throw new Error('Invalid descriptive search row');
              }
              return {id, slug, title, summary, alt, topics: names.filter((_, i) => mask & (1 << i))};
            }
            const mask = row[name === 'ids' ? 1 : 2];
            if (!Number.isInteger(mask) || mask < 1 || mask >= 2 ** names.length) {
              throw new Error('Invalid topic mask');
            }
            return {id, slug: name === 'next' ? slug : undefined,
              topics: names.filter((_, i) => mask & (1 << i))};
          });
          if (name === 'smart-search') {
            if (!Array.isArray(item.collections)) throw new Error('Invalid collection search index');
            item.collections = item.collections.map(row => {
              const [slug, title, description, introduction, mask, coverId, count] = row;
              if (!slugPattern.test(slug) || [title, description, introduction].some(x => typeof x !== 'string')
                  || !Number.isInteger(mask) || mask < 0 || mask >= 2 ** names.length
                  || !Number.isSafeInteger(coverId) || coverId <= 0 || !Number.isInteger(count) || count <= 0) {
                throw new Error('Invalid collection search row');
              }
              return {slug, title, summary: description, alt: introduction, coverId, count,
                topics: names.filter((_, i) => mask & (1 << i)), kind: 'collection'};
            });
          }
          delete item.rows;
          return item;
        }));
    }
    return indexes.get(name);
  }

  // WebKit can fetch link preloads twice. Start one shared promise before
  // the remaining deferred scripts, only on the dedicated Random page.
  if (fast && document.querySelector('[data-ff-inplace="random"]')) {
    index('ids').catch(() => {}); // featureData handles the catalog fallback.
  }

  async function details(data, id, cache = parts) {
    const bucket = id % 128, hash = data.parts[bucket];
    if (!/^[0-9a-f]{16}$/.test(hash)) throw new Error('Bad preview version');
    const file = bucket.toString(16).padStart(2, '0');
    if (!cache.has(bucket)) {
      if (cache === parts && cache.size >= 16) cache.delete(cache.keys().next().value);
      // Reuse even an older HTTP cache entry only for a versioned bucket.
      // Always check the bytes against the current index before rendering.
      const policy = window.crypto?.subtle ? 'force-cache' : 'default';
      cache.set(bucket, get('/assets/fast/p/' + file + '.json?v=' + hash, policy).then(async bytes => {
        if (window.crypto?.subtle) {
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const actual = Array.from(digest.slice(0, 8), n => n.toString(16).padStart(2, '0')).join('');
          if (actual !== hash) { refresh = true; throw new Error('Preview changed'); }
        }
        return parse(bytes);
      }));
    }
    const fact = (await cache.get(bucket)).find(row => row.id === id);
    if (!fact || !slugPattern.test(fact.slug) || typeof fact.title !== 'string'
        || typeof fact.summary !== 'string' || !Array.isArray(fact.topics)
        || !/^https?:\/\//i.test(fact.image)) throw new Error('Invalid preview');
    return fact;
  }

  // Quiz requires only the current public identities, slugs and topic masks.
  // Keep the same release check and authoritative fallback as Next Random.
  function quizCatalog() {
    return !fast || loading ? load() : index('next').catch(load);
  }

  async function nextSlug(scope, id) {
    const data = !fast || loading ? await load() : await index('next').catch(load);
    const plan = randomPlan(data, scope, id);
    return plan && {slug: plan.fact.slug, plan};
  }

  function suggest() {
    return !fast || loading ? load() : index('search').catch(load);
  }

  function searchSession(query, options = {}) {
    query = String(query || '');
    // Search may show more than 16 buckets. Keep its verified promises with
    // this result set, without growing the shared Shuffle/Saved cache.
    const searchParts = new Map();
    const searchImages = new Map();
    let data, results, shown = 0, complete = false, pending, generation = 0;

    function warmImage(fact, rank, current) {
      if (options.warmImages !== true || rank >= 6 || current !== generation
          || typeof Image !== 'function' || document.hidden) return;
      // Use the same single WebP candidate as a rendered card. A speculative
      // failure never starts a JPEG fallback or delays the result transaction.
      const candidate = webp(imageSource(fact), 'card');
      if (!candidate || searchImages.has(candidate) || searchImages.size >= 6) return;
      try {
        const probe = new Image();
        probe.fetchPriority = 'high';
        probe.decoding = 'async';
        searchImages.set(candidate, probe);
        probe.src = candidate;
      } catch { /* Image warming is optional; verified data still renders. */ }
    }

    async function fullResults() {
      generation++;
      searchImages.clear();
      const full = await load();
      data = full;
      results = search(full, query);
      complete = true;
      searchParts.clear();
    }

    async function initialize() {
      if (results) return;
      if (!normalize(query)) {
        data = {topics: {}, facts: []};
        results = [];
        complete = true;
      } else if (!fast || loading) {
        await fullResults();
      } else {
        try {
          // Both indexes share the release promise. Starting them together
          // leaves only the selected detail buckets on the next network leg.
          const [titles, identities] = await Promise.all([index('search'), index('ids')]);
          data = identities;
          results = search(titles, query);
        } catch { await fullResults(); }
      }
    }

    function next() {
      if (pending) return pending;
      pending = (async () => {
        await initialize();
        const end = shown + 24;
        let facts, reset = false;
        if (complete) {
          facts = results.slice(shown, end);
        } else {
          try {
            const start = shown, current = generation;
            facts = await Promise.all(results.slice(shown, end).map(async (row, offset) => {
              if (!byId(data).has(row.id)) throw new Error('Missing search identity');
              const fact = await details(data, row.id, searchParts);
              if (fact.slug !== row.slug || fact.title !== row.title) {
                refresh = true;
                throw new Error('Different search result');
              }
              warmImage(fact, start + offset, current);
              return fact;
            }));
          } catch {
            await fullResults();
            // A new release can retire or reorder already shown results.
            // Replace the visible prefix instead of mixing two rankings.
            reset = shown > 0;
            facts = results.slice(reset ? 0 : shown, end);
          }
        }
        shown = Math.min(end, results.length);
        return {topics: data.topics, facts, total: results.length,
          hasMore: shown < results.length, reset};
      })().finally(() => { pending = null; });
      return pending;
    }

    return {next};
  }

  // Saved only needs the visible prefix, while the identity index can count
  // every still-published bookmark without downloading its detail record.
  // Bound the cache and number of bucket requests; larger batches use the
  // authoritative catalog just as before.
  const savedParts = new Map();
  let savedCatalog;
  async function savedData(ids, limit) {
    if (!fast || loading || (limit === undefined && ids.length > 8)) return load();
    try {
      const data = await index('ids');
      const valid = ids.filter(id => byId(data).has(id));
      const visible = valid.slice(0, limit);
      const buckets = new Set(visible.map(id => id % 128));
      if (buckets.size > 32) return load();
      if (savedCatalog !== data.catalog) {
        savedParts.clear();
        savedCatalog = data.catalog;
      }
      // Keep promises for the visible prefix (including Load more), but never
      // retain details for every bookmark in a long-lived tab.
      for (const key of savedParts.keys()) {
        if (!buckets.has(key)) savedParts.delete(key);
      }
      const facts = await Promise.all(visible.map(id => details(data, id, savedParts)));
      return {topics: data.topics, facts, total: valid.length};
    } catch { return load(); }
  }

  async function moreData(shown) {
    if (!fast || loading) return load();
    try {
      const data = await index('ids');
      const pool = data.facts.filter(fact => !shown.has(fact.id));
      const count = Math.min(4, pool.length);
      const requested = [];
      for (let i = 0; i < count; i++) {
        const [row] = pool.splice(Math.floor(Math.random() * pool.length), 1);
        requested.push(details(data, row.id));
      }
      return {topics: data.topics, facts: await Promise.all(requested), hasMore: pool.length > 0};
    } catch { return load(); }
  }

  // The For Kids intersection replaces its entire grid and requires full records.
  const needsGrid = scope => scope.includes(':') && document.querySelector('[data-ff-inplace="hub"]');
  function fullPreview(data, scope, id) {
    const plan = randomPlan(data, scope, id);
    return {data, fact: plan?.fact, plan};
  }

  async function preview(scope, id) {
    const data = await index('ids');
    const plan = randomPlan(data, scope, id);
    const fact = plan && await details(data, plan.fact.id);
    return {data: {topics: data.topics, facts: fact ? [fact] : []}, fact, plan};
  }

  function prepare(scope, id, currentImage) {
    if (staged && staged.scope === scope && staged.id === id) return staged.promise;
    const entry = {scope, id, promise: preview(scope, id)};
    staged = entry;
    entry.promise.then(data => {
      if (staged !== entry || !data.fact || document.hidden) return;
      const warmImage = () => {
        if (staged !== entry || document.hidden) return;
        const probe = new Image();
        probe.fetchPriority = 'low';
        imageProbe = probe;
        probe.src = webp(data.fact.image, 'feature') || data.fact.image;
      };
      // A small metadata request can overlap the current picture, but the
      // next picture must not compete with the one the reader is waiting for.
      if (currentImage && !currentImage.complete) {
        currentImage.addEventListener('load', warmImage, {once: true});
      } else warmImage();
    }).catch(() => { if (staged === entry) staged = null; });
    return entry.promise;
  }

  function warm(scope, kind, id) {
    if (!fast || loading) return load();
    if (kind === 'next') return index('next');
    if (kind === 'more') return index('ids');
    if (economical || !scope || needsGrid(scope)) return Promise.resolve();
    return prepare(scope, Number(id));
  }

  async function featureData(scope, current, id) {
    clearTimeout(idleTimer);
    const cached = staged;
    staged = null;
    if (imageProbe && !imageProbe.complete && cached?.scope !== scope) imageProbe.removeAttribute('src');
    imageProbe = null;
    id = Number(id);
    if (!fast || loading) return fullPreview(await load(), scope, id);
    if (needsGrid(scope)) {
      try {
        const data = await index('ids');
        const eligible = scopedFacts(data, scope);
        const plan = randomPlan(data, scope, id);
        const more = async (offset, step) => {
          const rows = eligible.slice(offset, offset + step);
          try { return await Promise.all(rows.map(row => details(data, row.id))); }
          catch {
            const full = await load(), lookup = byId(full);
            const batch = rows.map(row => lookup.get(row.id));
            if (batch.some(fact => !fact)) throw new Error('Kids catalog changed');
            return batch;
          }
        };
        const first = await more(0, 12);
        const fact = plan && (first.find(row => row.id === plan.fact.id) || await details(data, plan.fact.id));
        return {data, fact, plan, grid: {first, total: eligible.length, more}};
      } catch { return fullPreview(await load(), scope, id); }
    }
    try {
      if (cached && cached.scope === scope && cached.id === id) {
        const result = await cached.promise;
        if (!result.plan || randomValid(result.plan)) return result;
      }
      return await preview(scope, id);
    } catch { return fullPreview(await load(), scope, id); }
  }

  // B14 uses the same release-bound lightweight index and detail buckets,
  // without planning or committing a B12 draw.
  function dailyFact(data, day) {
    const pool = data.facts;
    if (!pool.length) return;
    const parity = ((day % 2) + 2) % 2;
    const eligible = pool.filter(f => f.id % 2 === parity);
    if (!eligible.length || !pool.some(f => f.id % 2 !== parity)) {
      const ordered = [...pool].sort((a, b) => a.id - b.id);
      return ordered[((day % ordered.length) + ordered.length) % ordered.length];
    }
    // Opposite ID parity on adjacent UTC days guarantees distinct picks.
    // A mixed hash ranks IDs without relying on catalog order.
    const score = id => {
      let x = Math.imul(id ^ Math.imul(day, 0x9e3779b1), 0x85ebca6b);
      x = Math.imul(x ^ (x >>> 16), 0xc2b2ae35);
      return (x ^ (x >>> 13)) >>> 0;
    };
    return eligible.reduce((best, f) => score(f.id) > score(best.id) ||
      (score(f.id) === score(best.id) && f.id < best.id) ? f : best);
  }

  async function homeFact(day, rememberedId) {
    function result(data) {
      const remembered = byId(data).get(rememberedId);
      return {data, fact: remembered || dailyFact(data, day), restored: !!remembered};
    }
    if (fast && !loading) {
      try {
        const data = await index('ids');
        const selected = result(data);
        if (!selected.fact) return selected;
        const fact = await details(data, selected.fact.id);
        return {data: {topics: data.topics, facts: [fact]}, fact, restored: selected.restored};
      } catch { /* Use the authoritative full catalog on a release mismatch. */ }
    }
    return result(await load());
  }

  function schedulePreview(feature, scope, img, interacted) {
    if (!fast || economical || loading || needsGrid(scope) ||
        (!interacted && !document.querySelector('[data-ff-inplace="random"]'))) return;
    const id = Number(feature.dataset.ffId);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!staged && !loading && !document.hidden && !feature.hasAttribute('aria-busy')
          && feature.dataset.ffScope === scope && Number(feature.dataset.ffId) === id) {
        prepare(scope, id, img).catch(() => {});
      }
    }, 80);
  }

  const origin = 'https://pub-82afb490cd114e2db1c2a5d223b8eab8.r2.dev/';
  function webp(src, kind) {
    if (!src || !src.startsWith(origin)) return '';
    const key = src.slice(origin.length);
    const legacy = /^images\/([0-9a-f]{64})\/[a-z0-9-]+\.jpg$/.exec(key);
    const cms = /^cms-production\/images\/([0-9a-f]{2})\/([0-9a-f]{64})\.jpg$/.exec(key);
    const digest = legacy?.[1] || (cms && cms[2].startsWith(cms[1]) && cms[2]);
    return digest ? origin + 'web/v1/' + digest + '/' + (kind === 'card' ? 512 : 1024) + '.webp' : '';
  }
  function original(img) {
    img.removeAttribute('data-ff-hot');
    img.removeAttribute('srcset');
    img.removeAttribute('data-ff-webp');
  }
  function adaptImage(img, kind, src = img.getAttribute('src')) {
    img.removeAttribute('data-ff-hot');
    const candidate = webp(src, kind);
    if (!candidate) { original(img); return; }
    img.dataset.ffWebp = '1';
    img.srcset = candidate + ' 1x';
  }
  // Only the static landing-page images have site-local copies. Recover
  // from a missing or corrupt copy via its R2 WebP, then the original JPEG.
  function recoverImage(img) {
    if (img.dataset.ffHot === '1') {
      const kind = img.closest('.ff-feature__media, .ff-article__frame') ? 'feature' : 'card';
      adaptImage(img, kind);
    } else {
      original(img);
    }
  }
  document.addEventListener('error', event => {
    const img = event.target;
    if (img?.tagName === 'IMG' && img.dataset.ffWebp === '1') recoverImage(img);
  }, true);
  for (const img of document.querySelectorAll('img[data-ff-webp="1"]')) {
    if (img.complete && !img.naturalWidth) recoverImage(img);
  }
  // The HTML selects static thumbnails before native lazy loading begins.
  // Never replace a JPEG that the browser has already started fetching.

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

  // B29: descriptive search is independent of the small header title index
  // and of Random/Saved/Quiz. Prepare a normalized index once per data object.
  const smartPrepared = new WeakMap();
  const stopWords = new Set(['a','an','the','of','to','in','on','is','are','was','were','and','for','about','with','do','does','what','why','how','can','fun','facts','xfunfacts']);
  const wordsOf = text => (normalize(String(text || '')).match(/[\p{L}\p{N}]+/gu) || []);
  function singular(word) {
    if (word.length > 4 && /ies$/.test(word)) return word.slice(0,-3)+'y';
    if (word.length > 4 && /(?:ches|shes|xes|sses|zzes)$/.test(word)) return word.slice(0,-2);
    if (word.length > 3 && /s$/.test(word) && !/(?:ss|us|is)$/.test(word)) return word.slice(0,-1);
    return word;
  }
  const synonyms = new Map();
  for (const group of [
    ['elephant','elefant'], ['octopus','octopi'], ['dinosaur','dino'], ['astronaut','cosmonaut'],
    ['earth','globe'], ['moon','lunar'], ['sun','solar'], ['ocean','sea'], ['volcano','volcanic'],
    ['earthquake','seismic'], ['aluminium','aluminum'], ['colour','color'], ['behaviour','behavior'],
    ['centre','center'], ['metre','meter'], ['kilometre','kilometer'], ['airplane','aeroplane'],
    ['butterfly','butterflies'], ['mouse','mice'], ['tooth','teeth'], ['foot','feet'],
    ['child','children','kids'], ['usa','america','american'], ['uk','britain','british'],
    ['t rex','tyrannosaurus'], ['hippo','hippopotamus'], ['rhino','rhinoceros'],
    ['croc','crocodile'], ['dolphin','dolphins'], ['jellyfish','jellyfishes'],
    ['car','automobile'], ['ancient','antiquity'], ['dinosaur','dinosaurs']
  ]) {
    const terms = [...new Set(group.filter(w=>!w.includes(' ')).map(singular))];
    for (const term of terms) synonyms.set(term, [...new Set([...(synonyms.get(term)||[]),...terms])]);
  }
  const KIDS = 'fun-facts-for-kids';
  function smartRows(data) {
    if (smartPrepared.has(data)) return smartPrepared.get(data);
    const identities = byId(data);
    const collectionRows = (data.collections || []).flatMap(row => {
      if (row.kind === 'collection') return [row];
      if (row.status && row.status !== 'published') return [];
      const members = (row.members || []).map(id=>identities.get(id)).filter(Boolean);
      if (!members.length || !slugPattern.test(row.slug)) return [];
      const topics = (row.categories || []).filter(t=>t !== KIDS);
      if (members.every(f=>f.topics.includes(KIDS))) topics.push(KIDS);
      return [{kind:'collection', slug:row.slug, title:String(row.title).replace(/^\d+(?=\s)/,members.length),
        summary:row.description, alt:row.introduction, topics, count:members.length,
        coverId:members.some(f=>f.id===row.cover_id) ? row.cover_id : members[0].id}];
    });
    const make = row => {
      const title = wordsOf(row.title).filter(w=>w!=='xfunfacts');
      const titleSet = new Set(title.map(singular));
      const content = new Set(wordsOf([row.summary,row.alt,...(row.topics||[]).map(t=>data.topics[t])].join(' '))
        .map(singular));
      return {row, title, titleSet, content};
    };
    const prepared = [...data.facts,...collectionRows].map(make);
    smartPrepared.set(data, prepared);
    return prepared;
  }
  function distanceOne(a,b) {
    if (Math.abs(a.length-b.length)>1 || a===b) return false;
    if (a.length===b.length) {
      const diff=[];
      for(let i=0;i<a.length;i++) if(a[i]!==b[i]) diff.push(i);
      return diff.length===1 || diff.length===2 && diff[1]===diff[0]+1
        && a[diff[0]]===b[diff[1]] && a[diff[1]]===b[diff[0]];
    }
    if(a.length>b.length) [a,b]=[b,a];
    let i=0;
    while(i<a.length && a[i]===b[i]) i++;
    return a.slice(i)===b.slice(i+1);
  }
  function queryTerms(query) {
    const raw=wordsOf(String(query).slice(0,120)), meaningful=raw.filter(w=>!stopWords.has(w));
    return [...new Set((meaningful.length?meaningful:raw).map(singular))].slice(0,12);
  }
  const textParts=new Map();
  let textManifest;
  function textBucket(word) {
    let hash=2166136261;
    for(const ch of word) hash=Math.imul(hash^ch.codePointAt(0),16777619);
    return (hash>>>0)%64;
  }
  async function digestHex(bytes) {
    if(!window.crypto?.subtle) return null;
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function loadTextManifest() {
    if(!release) release=get('/xfunfacts-release.json').then(parse);
    if(!textManifest) textManifest=Promise.all([release,get('/assets/fast/text/manifest.json','no-cache')])
      .then(async ([receipt,bytes])=>{
        const value=parse(bytes), hash=await digestHex(bytes);
        if(value.v!==1 || value.catalog!==receipt.catalog_sha256 || value.count!==receipt.article_count
            || !Array.isArray(value.parts) || value.parts.length!==64 || value.parts.some(h=>!/^[a-f0-9]{64}$/.test(h))
            || receipt.fulltext_sha256 && hash && hash!==receipt.fulltext_sha256) throw Error('Different full-text release');
        return value;
      }).catch(error=>{textManifest=null;throw error;});
    return textManifest;
  }
  async function fulltextMatches(data,query) {
    const terms=queryTerms(query);
    if(!terms.length) return new Map();
    const manifest=await loadTextManifest();
    if(data.catalog!==manifest.catalog || data.facts.length!==manifest.count) throw Error('Search catalog order is unverified');
    const variants=[...new Set(terms.flatMap(t=>[t,...(synonyms.get(t)||[])]))];
    const buckets=new Map();
    for(const term of variants) {
      const part=textBucket(term);
      if(!buckets.has(part)) {
        const hash=manifest.parts[part], key=part+':'+hash;
        if(!textParts.has(key)) {
          if(textParts.size>=24) textParts.delete(textParts.keys().next().value);
          textParts.set(key,get('/assets/fast/text/'+part.toString(16).padStart(2,'0')+'.json?v='+hash,
            window.crypto?.subtle?'force-cache':'default').then(async bytes=>{
              const actual=await digestHex(bytes);
              if(actual && actual!==hash) throw Error('Full-text shard changed');
              const item=parse(bytes);
              if(!item||Array.isArray(item)||typeof item!=='object') throw Error('Invalid full-text shard');
              return item;
            }).catch(error=>{textParts.delete(key);throw error;}));
        }
        buckets.set(part,textParts.get(key));
      }
    }
    const result=new Map();
    await Promise.all(variants.map(async term=>{
      const item=await buckets.get(textBucket(term));
      const ids=Object.hasOwn(item,term)?item[term]:[];
      if(!Array.isArray(ids)||ids.some((n,i)=>!Number.isInteger(n)||n<0||n>=manifest.count||i>0&&n<=ids[i-1]))
        throw Error('Invalid full-text postings');
      result.set(term,new Set(ids.map(n=>data.facts[n].id)));
    }));
    return result;
  }
  function smartRank(data, query, filters = {}, bodyMatches = new Map()) {
    const read = new Set(filters.read || []), saved = new Set(filters.saved || []);
    const eligible = smartRows(data).filter(({row}) => {
      const collection = row.kind==='collection', topics = row.topics || [];
      if (filters.kind==='facts' && collection || filters.kind==='collections' && !collection) return false;
      if (filters.topic && !topics.includes(filters.topic) || filters.kids && !topics.includes(KIDS)) return false;
      if (filters.status && filters.status!=='all') {
        if (collection) return false;
        if (filters.status==='read' && !read.has(row.id) || filters.status==='unread' && read.has(row.id)
            || filters.status==='saved' && !saved.has(row.id)) return false;
      }
      return true;
    });
    const raw = wordsOf(String(query).slice(0,120));
    const terms = queryTerms(query);
    const phrase = raw.filter(w=>w!=='xfunfacts').map(singular).join(' ');
    if (!terms.length) return {rows:eligible.map(x=>x.row), corrected:false};
    const rank = alternatives => {
      const hits=[];
      for (const item of eligible) {
        let score=item.row.kind==='collection'?0:2, match=true;
        for (const term of terms) {
          const variants=alternatives.get(term)||[];
          if(item.titleSet.has(term)) score+=16;
          else if(variants.some(v=>item.titleSet.has(v))) score+=11;
          else if(item.content.has(term)) score+=5;
          else if(variants.some(v=>item.content.has(v))) score+=3;
          else if(term.length>=3 && [...item.titleSet].some(w=>w.startsWith(term))) score+=7;
          else if(bodyMatches.get(term)?.has(item.row.id)) score+=2;
          else if(variants.some(v=>bodyMatches.get(v)?.has(item.row.id))) score+=1;
          else {match=false;break;}
        }
        if(!match) continue;
        const title=item.title.map(singular).join(' ');
        if(phrase && title===phrase) score+=85;
        else if(phrase && title.startsWith(phrase+' ')) score+=45;
        else if(phrase && (' '+title+' ').includes(' '+phrase+' ')) score+=28;
        else if(terms.length===1) {
          const first=singular(item.title[0]||'');
          if ((alternatives.get(terms[0])||[]).includes(first)) score+=35;
        }
        hits.push({row:item.row,score});
      }
      hits.sort((a,b)=>b.score-a.score || a.row.title.localeCompare(b.row.title) || a.row.slug.localeCompare(b.row.slug));
      return hits.map(x=>x.row);
    };
    const alternatives=new Map(terms.map(t=>[t,(synonyms.get(t)||[]).filter(w=>w!==t)]));
    const exact=rank(alternatives);
    if(exact.length) return {rows:exact,corrected:false};
    // Correct only when exact/synonym matching found nothing. Restrict
    // candidates to actual titles and one edit, never guess short words.
    const vocabulary=new Set(eligible.flatMap(x=>[...x.titleSet]));
    let changed=false;
    for(const term of terms) {
      if(term.length<4 || vocabulary.has(term)) continue;
      const choices=[...vocabulary].filter(w=>distanceOne(term,w)).sort().slice(0,5);
      if(choices.length) { alternatives.set(term,[...alternatives.get(term),...choices]);changed=true; }
    }
    const corrected=changed?rank(alternatives):[];
    return {rows:corrected,corrected:corrected.length>0};
  }

  function smartSearchSession(query, filters={}) {
    let data, result, shown=0, pending, full=false, partial=false;
    const cache=new Map();
    const hasFilter=filters.topic||filters.kids||filters.kind && filters.kind!=='all'||filters.status && filters.status!=='all';
    async function rank(source) {
      let matching=new Map();
      if(filters.fulltext===true && filters.kind!=='collections' && queryTerms(query).length) {
        try {matching=await fulltextMatches(source,query);partial=false;}
        catch {partial=true;}
      }
      return smartRank(source,query,filters,matching);
    }
    async function initialize(forceFull=false) {
      if (!query.trim() && !hasFilter) {data={topics:{},facts:[]};result={rows:[],corrected:false};full=true;return;}
      if(!forceFull && fast && !loading) {
        try {
          if(filters.fulltext===true && filters.kind!=='collections' && queryTerms(query).length)
            loadTextManifest().catch(()=>{});
          const [descriptive, identities]=await Promise.all([index('smart-search'),index('ids')]);
          if (descriptive.facts.some(f=>!byId(identities).has(f.id)) ||
              descriptive.collections.some(c=>!byId(identities).has(c.coverId))) throw new Error('Search identity changed');
          data=identities; result=await rank(descriptive);return;
        } catch { refresh=true; }
      }
      data=await load();full=true;cache.clear();result=await rank(data);
    }
    async function resolveRows(rows) {
      return Promise.all(rows.map(async row=>{
        const collection=row.kind==='collection';
        const fact=full?byId(data).get(collection?row.coverId:row.id):await details(data,collection?row.coverId:row.id,cache);
        if(!fact || !collection && (fact.slug!==row.slug || fact.title!==row.title)) throw Error('Search result changed');
        return collection?{...row,cover:fact}:fact;
      }));
    }
    return {next() {
      if(pending) return pending;
      pending=(async()=>{
        if(!result) await initialize();
        let end=shown+24, reset=false, rows;
        try {rows=await resolveRows(result.rows.slice(shown,end));}
        catch(error) {
          if(full) throw error;
          refresh=true;await initialize(true);
          reset=shown>0;rows=await resolveRows(result.rows.slice(reset?0:shown,end));
        }
        shown=Math.min(end,result.rows.length);
        return {topics:data.topics,rows,total:result.rows.length,corrected:result.corrected,partial,reset,hasMore:shown<result.rows.length};
      })().finally(()=>{pending=null;});
      return pending;
    }};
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

  // One shared cycle per normalized scope. Planning is read-only: warming
  // data or images, cancelled requests and abandoned prefetches never draw.
  const cyclePrefix = 'ff_random_cycle_v1:';
  const cycleMemory = new Map(), cycleVolatile = new Set();
  function scopeKey(scope) {
    return [...new Set(String(scope || 'all').split(':').filter(s => s && s !== 'all'))].sort().join(':') || 'all';
  }
  function readCycle(key) {
    if (cycleVolatile.has(key)) return cycleMemory.get(key) || null;
    try { return localStorage.getItem(key); }
    catch { return cycleMemory.get(key) || null; }
  }
  function randomPlan(data, scope, current) {
    const pool = scopedFacts(data, scopeKey(scope));
    if (!pool.length) return;
    const key = cyclePrefix + scopeKey(scope);
    const before = readCycle(key);
    let old;
    try { old = JSON.parse(before); } catch { /* damaged state starts over */ }
    const eligible = new Set(pool.map(f => f.id));
    const seen = new Set(Array.isArray(old?.seen) ? old.seen.filter(id => eligible.has(id)) : []);
    const id = Number(current), last = old?.last;
    if (eligible.has(id)) seen.add(id);
    // New/removed facts are reconciled against the current authoritative pool.
    let choices = pool.filter(f => !seen.has(f.id));
    if (!choices.length) {
      seen.clear();
      choices = pool.filter(f => f.id !== last && f.id !== id);
      if (!choices.length) choices = pool.filter(f => f.id !== last);
      if (!choices.length) choices = pool;
    }
    const fact = choices[Math.floor(Math.random() * choices.length)];
    seen.add(fact.id);
    return {key, before, fact, after: JSON.stringify({seen: [...seen], last: fact.id})};
  }
  function randomValid(plan) { return readCycle(plan.key) === plan.before; }
  function commitRandom(plan) {
    if (!plan || !randomValid(plan)) return false;
    cycleMemory.set(plan.key, plan.after);
    try { localStorage.setItem(plan.key, plan.after); cycleVolatile.delete(plan.key); }
    catch { cycleVolatile.add(plan.key); /* Storage unavailable; document-only progress. */ }
    return true;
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

  function imageSource(fact) {
    try {
      const url = new URL(fact.image);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.href;
      }
    } catch (error) {
      // Older articles can have no thumbnail.
    }
    return '';
  }

  function setImage(img, fact, decorative) {
    img.alt = decorative ? '' : fact.alt;
    const src = imageSource(fact);
    if (src) {
      adaptImage(img, decorative ? 'feature' : 'card', src);
      img.src = src;
      return;
    }
    original(img);
    img.removeAttribute('src');
  }

  function searchCardImages() {
    if (typeof IntersectionObserver !== 'function') return null;
    const pending = new Map();
    const visible = rect => rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0
      && rect.top < window.innerHeight && rect.left < window.innerWidth;
    let observer;

    function activate(img, high, nativeLoading = false) {
      const fact = pending.get(img);
      if (!fact) return;
      pending.delete(img);
      try { observer.unobserve(img); } catch { /* Loading must still proceed. */ }
      img.dataset.ffSearchImage = 'active';
      img.loading = nativeLoading ? 'lazy' : 'eager';
      img.fetchPriority = nativeLoading ? 'low' : high ? 'high' : 'auto';
      setImage(img, fact, false);
    }

    try {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) activate(entry.target, visible(entry.boundingClientRect));
        }
      }, {rootMargin: '240px 0px', threshold: 0});
    } catch { return null; }

    return {
      defer(img, fact) {
        img.alt = fact.alt;
        img.dataset.ffSearchImage = 'pending';
        pending.set(img, fact);
      },
      observe(cards) {
        // Read layout once after the whole ordered batch is attached. Visible
        // pictures start immediately; distant cards retain text and links only.
        const images = cards.flatMap(card => [...card.querySelectorAll('img[data-ff-search-image="pending"]')]);
        const bounds = images.map(img => img.getBoundingClientRect());
        images.forEach((img, i) => {
          if (visible(bounds[i])) activate(img, true);
          else {
            try { observer.observe(img); }
            catch { activate(img, false, true); }
          }
        });
      },
      reset() {
        pending.clear();
        try { observer.disconnect(); } catch { /* Stale callbacks have no pending image. */ }
      }
    };
  }

  function revealFeatureImage(event) {
    const img = event.currentTarget;
    if (!img.complete) return; // WebP recovery may already be loading a JPEG.
    img.parentElement?.removeAttribute('data-ff-pending');
    img.removeEventListener('load', revealFeatureImage);
    img.removeEventListener('error', revealFeatureImage);
  }

  function fillFeature(feature, data, fact, scope, interacted = false) {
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
      // Browsers can retain the previous bitmap while fetching the new URL.
      // Show a neutral frame instead of pairing it with an unrelated title.
      img.addEventListener('load', revealFeatureImage);
      img.addEventListener('error', revealFeatureImage);
      img.fetchPriority = 'high';
      setImage(img, fact, true);
      img.loading = 'eager';
      img.parentElement.toggleAttribute('data-ff-pending', !img.complete);
      schedulePreview(feature, scope, img, interacted);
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

  function card(data, fact, ranked = false, images = null) {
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
    if (images) images.defer(image, fact);
    else setImage(image, fact, false);
    media.append(image);
    const meta = element('span', 'ff-card__meta');
    if (ranked) meta.append(element('span', 'ff-card__num'));
    const read = element('span', 'ff-card__read', 'Read');
    read.hidden = true;
    meta.append(read);
    link.append(media, meta, element('h3', 'ff-card__title', fact.title), tagList(data, fact, true));
    return link;
  }

  function smartCard(data, row, images, saved) {
    if(row.kind!=='collection') {
      const link=card(data,row,false,images);
      link.classList.add('ff-search-card');
      const title=link.querySelector('.ff-card__title');
      title.before(element('span','ff-search-card__type',saved?'Fact · Saved':'Fact'));
      if(row.summary) title.after(element('p','ff-search-card__summary',row.summary.replace(/^\[xFunFacts\]\s*/i,'')));
      return link;
    }
    const link=element('a','ff-card ff-search-card ff-search-card--collection');
    link.href='/collections/'+row.slug+'/';
    const media=element('span','ff-card__media'), image=element('img');
    image.width=800;image.height=450;image.loading='lazy';image.decoding='async';
    if(images) images.defer(image,row.cover);else setImage(image,row.cover,false);
    media.append(image);
    link.append(media,element('span','ff-search-card__type','Collection · '+row.count+' facts'),
      element('h3','ff-card__title',row.title),element('p','ff-search-card__summary',row.summary),
      tagList(data,row,true));
    return link;
  }

  let progressCollections;
  async function progressCatalog({collections=false,links=false}={}) {
    if (!fast) {
      const data=await load(), map=byId(data);
      const cs=(data.collections||[]).filter(c=>c.status===undefined||c.status==='published').map(c=>({slug:c.slug,title:c.title,members:[...new Set(c.members.filter(i=>map.has(i)))]})).filter(c=>slugPattern.test(c.slug)&&c.members.length);
      return {...data,collections:collections?cs:[]};
    }
    const data=await index(links?'next':'ids');
    if(!collections)return {...data,collections:[]};
    if(!progressCollections)progressCollections=get('/assets/fast/progress.json').then(parse).catch(e=>{progressCollections=null;throw e});
    const item=await progressCollections, map=byId(data), seen=new Set();
    if(item.v!==1||item.catalog!==data.catalog||!Array.isArray(item.collections))throw new Error('Learning catalog differs from published release');
    const cs=item.collections.map(row=>{
      if(!Array.isArray(row)||row.length!==3)throw new Error('Invalid collection progress record');
      const [slug,title,members]=row;
      if(!slugPattern.test(slug)||seen.has(slug)||typeof title!=='string'||!Array.isArray(members)||!members.length||new Set(members).size!==members.length||members.some(i=>!map.has(i)))throw new Error('Invalid collection progress members');
      seen.add(slug);return {slug,title,members};
    });
    return {...data,collections:cs};
  }
  window.FunFactsPages = { progressCatalog, load, warm, suggest, searchSession, smartSearchSession, smartRank, smartCard, searchCardImages, savedData, moreData, adaptImage, nextSlug, quizCatalog, featureData, dailyFact, homeFact, byId, factUrl, search, scopedFacts, randomPlan, randomValid, commitRandom, fillFeature, card };
}());
