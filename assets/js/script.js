/* ═══════════════════════════════════════════
   Fun Facts – Shared Script (jQuery như PFP — ADR-019; hành vi theo thiết kế ADR-020)
   ═══════════════════════════════════════════ */

$(function () {

  var pages = window.FunFactsPages;

  // ── Tìm kiếm có gợi ý — combobox ARIA: từ 2 ký tự, chờ 200 ms, ↑/↓ chọn, Enter, Esc ──
  // Thuộc tính ARIA gắn bằng JS để không đụng markup header; lỗi AJAX → đóng hộp, không báo.
  (function () {
    var $input = $('#globalSearch');
    var $drop = $('#searchSuggest');
    if (!$input.length || !$drop.length) return;
    var listId = 'searchSuggestList';
    var timer = null, revision = 0, items = [], active = -1;

    $input.attr({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': listId });

    function close() {
      revision++;
      clearTimeout(timer);
      $drop.hide().empty();
      items = [];
      active = -1;
      $input.attr('aria-expanded', 'false').removeAttr('aria-activedescendant');
    }

    function setActive(i) {
      var $opts = $drop.find('[role="option"][data-url]').attr('aria-selected', 'false');
      active = i;
      var $o = $opts.eq(i).attr('aria-selected', 'true');
      $input.attr('aria-activedescendant', $o.attr('id'));
    }

    function render(list) {
      items = $.isArray(list) ? list.slice(0, 8) : [];
      active = -1;
      var $ul = $('<ul class="ff-suggest" role="listbox"></ul>').attr('id', listId);
      if (!items.length) {
        $('<li class="ff-suggest__empty" role="option" aria-disabled="true"></li>')
          .text('No matches — press Enter to search').appendTo($ul);
      }
      $.each(items, function (i, s) {
        $('<li class="ff-suggest__option" role="option" aria-selected="false"></li>')
          .attr({ id: listId + '-' + i, 'data-url': s.url }).text(s.name).appendTo($ul);
      });
      $drop.empty().append($ul).show();
      $input.attr('aria-expanded', 'true').removeAttr('aria-activedescendant');
    }

    $input.on('input', function () {
      var q = $.trim($input.val());
      clearTimeout(timer);
      var requested = ++revision;
      if (q.length < 2) { close(); return; }
      timer = setTimeout(function () {
        (pages.suggest ? pages.suggest() : pages.load()).then(function (data) {
          if (revision !== requested) return;
          var matches = pages.search(data, q);
          if (!matches.length && pages.smartRank) matches = pages.smartRank(data, q, {kind:'facts'}).rows;
          render(matches.slice(0, 8).map(function (fact) {
            return { name: fact.title, url: pages.factUrl(fact.slug) };
          }));
        }).catch(function () {
          if (revision === requested) close();
        });
      }, 200);
    });

    $input.on('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!items.length) return;
        e.preventDefault();
        var n = items.length;
        setActive(e.key === 'ArrowDown' ? (active + 1) % n : (active < 0 ? n - 1 : (active - 1 + n) % n));
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault();
        window.location.href = items[active].url;
      } else if (e.key === 'Escape') {
        close();
      }
      // Enter khi chưa chọn gợi ý: form GET /search?q= như thường
    });

    $drop.on('mousedown', '[role="option"][data-url]', function (e) {
      e.preventDefault();
      window.location.href = $(this).attr('data-url');
    });

    $(document).on('click', function (e) {
      if (!$(e.target).closest('.nav-search').length) close();
    });
  })();

  // ── Header iPad / mobile (thiết kế §13): nút tìm kiếm mở hàng tìm kiếm, nút menu mở menu xổ; mở cái này thì đóng cái kia, Esc đóng ──
  var $header = $('.ff-header');
  function setPanel(name, open) {
    var $btn = $('[data-ff-toggle="' + name + '"]').attr('aria-expanded', open ? 'true' : 'false');
    if (name === 'search') {
      $header.toggleClass('is-search-open', open);
      if (open) $('#globalSearch').trigger('focus');
    } else {
      $('#ffMenu').prop('hidden', !open);
      $btn.find('i').first().attr('class', 'ph-fill ' + (open ? 'ph-x' : 'ph-list'));
    }
  }
  $(document).on('click', '[data-ff-toggle]', function () {
    var name = $(this).attr('data-ff-toggle');
    var open = $(this).attr('aria-expanded') !== 'true';
    setPanel(name === 'search' ? 'menu' : 'search', false);
    setPanel(name, open);
  });
  $(document).on('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var $open = $('[data-ff-toggle][aria-expanded="true"]').filter(':visible').first();
    if (!$open.length) return;
    setPanel($open.attr('data-ff-toggle'), false);
    $open.trigger('focus');
  });

  // ═══ Dữ liệu người xem chỉ ở trình duyệt — ADR-013 (khoá ff_*) ═══
  var HISTORY_KEY = 'ff_history', SAVED_KEY = 'ff_saved', SCOPE_KEY = 'ff_scope';
  var HISTORY_MAX = 2000, DAY_MS = 86400000, HISTORY_TTL_MS = 30 * DAY_MS, UTC7_MS = 7 * 3600000;
  var DAILY_GOAL = 10, RECENT_MAX = 5, DISCOVERY_BATCH = 12;

  // Mọi truy cập bộ nhớ bọc try/catch — chế độ riêng tư / bị chặn → null
  function storage(name) {
    try { return window[name]; } catch (e) { return null; }
  }
  var local = storage('localStorage');
  var session = storage('sessionStorage');

  function readList(store, key) {
    if (!store) return null;
    try {
      var v = JSON.parse(store.getItem(key) || '[]');
      return $.isArray(v) ? v : [];
    } catch (e) { return e instanceof SyntaxError ? [] : null; }
  }

  function writeList(store, key, list) {
    if (!store) return false;
    try { store.setItem(key, JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  // ff_history = [{i: id, t: epoch ms, c: [slug hub], s: slug, n: tiêu đề, m: ảnh}] cũ → mới, bỏ mục quá 30 ngày mỗi lần đọc
  function readHistory() {
    var list = readList(local, HISTORY_KEY);
    if (list === null) return null;
    var cutoff = Date.now() - HISTORY_TTL_MS;
    return list.filter(function (h) { return h && typeof h.i === 'number' && typeof h.t === 'number' && h.t >= cutoff; });
  }

  // "Hôm nay" theo UTC+7 (A-009)
  function dayUtc7(t) { return Math.floor((t + UTC7_MS) / DAY_MS); }

  function ago(t) {
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'Just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + ' h ago';
    var d = Math.round(h / 24);
    return d === 1 ? '1 day ago' : d + ' days ago';
  }

  // Ảnh trong lịch sử chỉ nhận URL http(s) hoặc đường dẫn gốc của site
  function safeImg(src) { return /^(https?:)?\/\//i.test(src || '') || /^\/[^/]/.test(src || '') ? src : ''; }

  // Toast: một toast mỗi lúc, tự ẩn sau 2,5 s
  function showToast(msg) {
    $('.ff-toast').remove();
    var $t = $('<div class="ff-toast" role="status" aria-live="polite"></div>').text(msg).appendTo('body');
    setTimeout(function () { $t.remove(); }, 2500);
  }

  function idOf(el) { return parseInt($(el).closest('[data-ff-id]').attr('data-ff-id'), 10) || 0; }

  // Record the current fact in this browser's reading history.
  var $fact = $('[data-ff-fact]').first();
  var factId = $fact.length ? (parseInt($fact.attr('data-ff-id'), 10) || 0) : 0;
  var viewed = factId || document.querySelector('[data-ff-count], [data-ff-card], [data-ff-discoveries], [data-saved-grid], [data-ff-search-results]')
    ? readHistory() : null;

  if (factId) {
    var now = Date.now();
    if (viewed !== null) {
      viewed = viewed.filter(function (h) { return h.i !== factId; });
      viewed.push({
        i: factId, t: now,
        c: ($fact.attr('data-ff-cats') || '').split(',').filter(function (c) { return c; }),
        s: $fact.attr('data-ff-slug') || '', n: $fact.attr('data-ff-title') || '', m: $fact.attr('data-ff-thumb') || ''
      });
      if (viewed.length > HISTORY_MAX) viewed = viewed.slice(viewed.length - HISTORY_MAX);
      if (!writeList(local, HISTORY_KEY, viewed)) viewed = null;
    }
  }

  // Mục gần nhất trước, mỗi bài một lần; today = chỉ hôm nay
  function recent(max, today) {
    var out = [], ids = {}, d = dayUtc7(Date.now());
    for (var k = (viewed || []).length - 1; k >= 0 && out.length < max; k--) {
      var h = viewed[k];
      if (ids[h.i] || (today && dayUtc7(h.t) !== d)) continue;
      ids[h.i] = true;
      out.push(h);
    }
    return out;
  }

  function factImg(h, cls, w, hgt) {
    var img = $('<img alt="" loading="lazy" decoding="async" fetchpriority="low">')
      .attr({ width: w, height: hgt }).addClass(cls || '');
    var src = safeImg(h.m);
    if (src) {
      if (pages.adaptImage) pages.adaptImage(img[0], 'card', src);
      img.attr('src', src);
    }
    return img;
  }

  function renderDiscoveries(today) {
    var grid = document.querySelector('[data-ff-discoveries] [data-ff-discoveries-grid]');
    if (!grid) return;
    var section = grid.closest('[data-ff-discoveries]');
    var items = today.filter(function (h) { return h.s && h.n; });
    var shown = 0;
    var actions;

    function appendBatch() {
      var start = shown;
      var end = Math.min(start + DISCOVERY_BATCH, items.length);
      var fragment = document.createDocumentFragment();
      for (; shown < end; shown++) {
        var h = items[shown];
        var link = document.createElement('a');
        link.className = 'ff-card';
        link.href = pages.factUrl(h.s);
        var media = document.createElement('span');
        media.className = 'ff-card__media';
        media.append(factImg(h, '', 800, 450)[0]);
        var title = document.createElement('span');
        title.className = 'ff-card__title';
        title.textContent = h.n;
        link.append(media, title);
        fragment.append(link);
      }
      grid.append(fragment);
      if (actions && shown === items.length) actions.remove();
      if (start && grid.children[start]) grid.children[start].focus();
    }

    section.hidden = !items.length;
    if (!items.length) return;
    appendBatch();
    if (shown < items.length) {
      actions = $('<div class="ff-popular__actions"></div>').insertAfter(grid);
      $('<button type="button" class="ff-btn ff-btn--lg ff-btn--tint" data-ff-discoveries-more ' +
        'aria-label="Load more discoveries">Load more<i class="ph-fill ph-caret-down" aria-hidden="true"></i></button>')
        .on('click', appendBatch).appendTo(actions);
    }
  }

  // ── Đếm "hôm nay", thanh mục tiêu 10, danh sách gần đây, nhãn Read, "Your discoveries today" ──
  function renderHistory() {
    if (viewed === null) return;                      // bộ nhớ bị chặn → các bộ đếm giữ ẩn
    var today = recent(HISTORY_MAX, true);
    var n = today.length;
    $('[data-ff-count]').each(function () {
      $(this).find('[data-ff-count-n]').text(n);
      $(this).prop('hidden', false);
    });
    $('[data-ff-goal]').attr('aria-valuenow', Math.min(n, DAILY_GOAL))
      .find('.ff-streak__fill').css('width', Math.min(100, n / DAILY_GOAL * 100) + '%');

    var $recent = $('[data-ff-recent]').empty();
    if ($recent.length) $.each(recent(RECENT_MAX * 4, false).filter(function (h) { return h.s && h.n; }).slice(0, RECENT_MAX), function (_, h) {
      var $a = $('<a class="ff-mini"></a>').attr('href', pages.factUrl(h.s));
      $a.append(factImg(h, '', 56, 42));
      $('<span class="ff-mini__text"></span>')
        .append($('<span class="ff-mini__title"></span>').text(h.n))
        .append($('<span class="ff-mini__when"></span>').text(ago(h.t)))
        .appendTo($a);
      $('<li></li>').append($a).appendTo($recent);
    });

    renderDiscoveries(today);
    markRead();
  }

  function markRead() {
    if (!viewed) return;
    var ids = {};
    viewed.forEach(function (h) { ids[h.i] = true; });
    $('[data-ff-card]').each(function () {
      $(this).find('.ff-card__read').prop('hidden', !ids[parseInt($(this).attr('data-ff-card'), 10)]);
    });
  }

  // ── Phạm vi (sessionStorage.ff_scope): chip đang chọn / thẻ nổi bật đặt; trang fact dùng phạm vi đã lưu ──
  // Dạng "all" | slug | "<kids>:<slug>" (trang For Kids lọc thêm chuyên mục)
  var scope = $('.ff-chip[aria-current]').attr('data-ff-scope') || $('[data-ff-feature][data-ff-scope]').attr('data-ff-scope') || '';
  function saveScope(v) {
    scope = v;
    try { if (session) session.setItem(SCOPE_KEY, v); } catch (e) { }
  }
  if (scope) {
    saveScope(scope);
  } else {
    try { scope = (session && session.getItem(SCOPE_KEY)) || 'all'; } catch (e) { scope = 'all'; }
  }
  // A Kids Quiz answer can open an article in a fresh tab. Preserve its
  // explicitly selected Kids scope without changing the article canonical URL.
  if (factId) {
    var explicitKids = new URLSearchParams(window.location.search).get('kids');
    if (/^fun-facts-for-kids(?::(?:animals|science-nature|space|places|people-history|culture-life))?$/.test(explicitKids || '')) {
      saveScope(explicitKids);
    }
  }

  var $feature = $('[data-ff-feature][data-ff-id]').first();
  var chips = Array.from(document.querySelectorAll('.ff-chip[data-ff-inplace]'));
  var selectedChip = chips.find(function (chip) { return chip.hasAttribute('aria-current'); });
  var requestedScope = $feature.attr('data-ff-scope') || 'all';
  var revision = 0;
  var home = $feature.hasClass('ff-feature--home');
  var homeKey = 'ff_home_daily_v1';
  var homeDay = null, homeMode = null, midnightTimer;
  var $back;
  function utcDay() { return Math.floor(Date.now() / 86400000); }
  function homeState(day) {
    try {
      var state = JSON.parse(localStorage.getItem(homeKey));
      return state && state.day === day ? state : null;
    } catch (e) { return null; }
  }
  function setHomeMode(mode, day) {
    homeDay = day;
    homeMode = mode;
    var daily = mode === 'daily';
    var label = daily ? 'Fact of the Day' : 'Random Fun Fact';
    var $sticker = $feature.find('.ff-feature__sticker');
    $sticker.text(label);
    if (daily) {
      var date = new Date(day * 86400000);
      var dateLabel = date.toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
      $('<time>').attr('datetime', date.toISOString().slice(0, 10)).text(' · ' + dateLabel).appendTo($sticker);
    }
    $feature.attr('aria-label', label).attr('data-ff-home-mode', mode);
    $back.prop('hidden', daily);
    try {
      localStorage.setItem(homeKey, JSON.stringify({day: day, mode: mode, id: Number($feature.attr('data-ff-id'))}));
    } catch (e) {}
  }
  function showHome(day, restore) {
    clearTimeout(warmTimer);
    var request = ++revision;
    var state = restore ? homeState(day) : null;
    var id = state && state.mode === 'random' ? state.id : null;
    $feature.attr('aria-busy', 'true');
    pages.homeFact(day, id).then(function (result) {
      if (request !== revision) return;
      if (utcDay() !== day) { showHome(utcDay(), true); return; }
      if (!result.fact) return;
      var currentId = $feature.attr('data-ff-id');
      pages.fillFeature($feature[0], result.data, result.fact, 'all');
      if (String(result.fact.id) !== currentId) $feature.find('.ff-share-url').remove();
      setHomeMode(result.restored ? 'random' : 'daily', day);
      renderSaved();
    }).catch(function () {
      if (request === revision) showToast("Couldn't load the daily fact. Try again.");
    }).finally(function () {
      if (request === revision) $feature.removeAttr('aria-busy');
    });
  }
  function checkHomeDay() {
    var day = utcDay();
    if (homeDay !== day && $feature.attr('aria-busy') !== 'true') showHome(day, true);
    clearTimeout(midnightTimer);
    midnightTimer = setTimeout(checkHomeDay, (day + 1) * 86400000 - Date.now() + 50);
  }
  var kidsList = document.querySelector('.ff-chip[data-ff-inplace="hub"]')
    ? document.querySelector('section[aria-labelledby="ff-grid-title"]') : null;
  var originalKidsList;

  function filterKidsList(data, selection, prepared) {
    if (!kidsList) return;
    if (!originalKidsList) originalKidsList = kidsList;
    var replacement = originalKidsList;
    if (selection.includes(':')) {
      replacement = originalKidsList.cloneNode(true);
      var topic = selection.split(':')[1];
      var facts = prepared ? null : pages.scopedFacts(data, selection);
      var total = prepared ? prepared.total : facts.length;
      replacement.querySelector('#ff-grid-title').textContent = data.topics[topic] + ' facts for kids';
      replacement.querySelector('.ff-section__meta').textContent = total + (total === 1 ? ' fact' : ' facts');
      var grid = replacement.querySelector('.ff-grid');
      grid.replaceChildren();
      var pager = replacement.querySelector('.ff-pager');
      if (pager) pager.remove();
      // Keep the Kids intersection responsive even for hundreds of results.
      var more = document.createElement('button');
      more.type = 'button';
      more.className = 'ff-btn ff-btn--tint';
      var shown = 0, step = 12, meta = replacement.querySelector('.ff-section__meta');
      function appendKids(batch) {
        grid.append(...batch.map(function (fact) { return pages.card(data, fact); }));
        shown += batch.length;
        meta.textContent = shown.toLocaleString('en-US') + ' of ' + total.toLocaleString('en-US') + ' facts';
        more.hidden = shown >= total;
        if (more.hidden && document.activeElement === more) {
          var last = grid.lastElementChild?.querySelector('a[href]');
          if (last) last.focus();
        }
        markRead();
      }
      more.textContent = 'Load more';
      more.setAttribute('aria-label', 'Load more kids facts');
      more.addEventListener('click', async function () {
        if (more.disabled) return;
        more.disabled = true;
        try {
          var batch = prepared ? await prepared.more(shown, step) : facts.slice(shown, shown + step);
          if (kidsList === replacement) appendKids(batch);
        } catch { if (kidsList === replacement) showToast('Could not load more facts. Please try again.'); }
        finally { more.disabled = false; }
      });
      replacement.appendChild(more);
      appendKids(prepared ? prepared.first : facts.slice(0, step));
    }
    kidsList.replaceWith(replacement);
    kidsList = replacement;
  }

  function swapFeature(selection, updateUrl, initialDraw) {
    clearTimeout(warmTimer);
    var request = ++revision;
    requestedScope = selection;
    $feature.attr('aria-busy', 'true');
    var currentId = $feature.attr('data-ff-id');
    var drawDay = home ? utcDay() : null;
    // The Random page's static fallback is hidden during its initial draw.
    // A visible starting card counts when the reader requests another fact.
    var source = pages.featureData(selection, $feature.attr('data-ff-slug'), initialDraw ? null : currentId);
    source.then(function (result) {
      if (request !== revision) return;
      if (home && utcDay() !== drawDay) { showHome(utcDay(), true); return; }
      var data = result.data, fact = result.fact;
      if (!fact) {
        showToast('There are no facts in this selection.');
        return;
      }
      // A different tab may have drawn while a verified detail was loading.
      if (!pages.commitRandom(result.plan)) {
        swapFeature(selection, updateUrl, initialDraw);
        return;
      }
      pages.fillFeature($feature[0], data, fact, selection, !!updateUrl);
      if (String(fact.id) !== currentId) $feature.find('.ff-share-url').remove();
      var chip = chips.find(function (item) { return item.dataset.ffScope === selection; });
      if (chip && chip !== selectedChip) {
        if (selectedChip) selectedChip.removeAttribute('aria-current');
        chip.setAttribute('aria-current', 'true');
        selectedChip = chip;
        filterKidsList(data, selection, result.grid);
      }
      if (chip && updateUrl) {
        var url = new URL(window.location.href);
        var topic = new URL(chip.href).searchParams.get('topic');
        if (topic) url.searchParams.set('topic', topic);
        else url.searchParams.delete('topic');
        window.history.replaceState(null, '', url);
      }
      saveScope(selection);
      if (home) setHomeMode('random', drawDay);
      // Counters and reading history are unchanged when a preview changes.
      renderSaved();
      if (kidsList) markRead();
    }).catch(function () {
      if (request === revision) showToast("Couldn't load the fact index. Try again.");
    }).finally(function () {
      if (request === revision) {
        requestedScope = $feature.attr('data-ff-scope') || 'all';
        $feature.removeAttr('aria-busy');
        document.documentElement.classList.remove('ff-picking');
      }
    });
  }

  if ($feature.length) {
    // Match the keyboard order to the fixed Shuffle position next to the tags.
    var $title = $feature.find('.ff-feature__title').first();
    $feature.find('[data-ff-shuffle]').insertBefore($title);
    $title.attr('aria-live', 'polite');
    var topic = new URLSearchParams(window.location.search).get('topic');
    var initial = topic && chips.find(function (chip) {
      return new URL(chip.href).searchParams.get('topic') === topic;
    });
    // The generated card already matches the catalog. Only the dedicated
    // Random route and explicit filter deep links need an initial draw.
    if (home) {
      $back = $('<button type="button" data-ff-back-daily hidden><span>Back to</span> <span>Fact of the Day</span></button>');
      var $homeTags = $feature.find('.ff-tags').first();
      var $homeToolbar = $('<div class="ff-home-toolbar"></div>').insertBefore($homeTags);
      $homeTags.appendTo($homeToolbar);
      var $homeActions = $('<div class="ff-home-actions"></div>').appendTo($homeToolbar);
      $feature.find('[data-ff-shuffle]').appendTo($homeActions);
      $back.appendTo($homeActions);
      $back.on('click', function () {
        if ($feature.attr('aria-busy') !== 'true') showHome(utcDay(), false);
      });
      $feature.attr('data-ff-scope', 'all');
      saveScope('all');
      checkHomeDay();
      window.addEventListener('pageshow', function (event) {
        if (event.persisted) checkHomeDay();
      });
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) checkHomeDay();
      });
    } else if (initial || document.querySelector('[data-ff-inplace="random"]')) {
      // The HTML watchdog reveals the static JPEG at 4s if scripts fail.
      // Once data is in flight, allow the 4.5s index timeout and catalog
      // recovery to settle first. Still reveal the fallback if both stall.
      if (document.documentElement.classList.contains('ff-picking')) {
        $feature.attr('data-ff-initial', '');
        setTimeout(function () { $feature.removeAttr('data-ff-initial'); }, 8000);
      }
      swapFeature(initial ? initial.dataset.ffScope : requestedScope, false, document.documentElement.classList.contains('ff-picking'));
    } else {
      $feature.attr('data-ff-scope', requestedScope);
      saveScope(requestedScope);
    }
  }

  // Start the Random request before building the reading history grid.
  renderHistory();

  $(document).on('click', '[data-ff-shuffle]', function (event) {
    if (!$feature.length) return;
    event.preventDefault();
    if ($feature.attr('aria-busy') !== 'true') swapFeature(requestedScope, true);
  });

  $(document).on('click', '.ff-chip[data-ff-inplace]', function (event) {
    if (!$feature.length || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (this.dataset.ffScope !== requestedScope) swapFeature(this.dataset.ffScope, true);
  });

  // Unmodified Space on the page invokes the same controls as a click.
  document.addEventListener('keydown', function (event) {
    if (event.code !== 'Space' && event.key !== ' ') return;
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey ||
        event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector('dialog[open]') ||
        event.target.closest?.('input,textarea,select,button,a,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="textbox"],[role="combobox"],[role="slider"]')) return;
    var control = document.querySelector('[data-ff-feature] [data-ff-shuffle], [data-ff-next]');
    if (!control || !control.getClientRects().length || control.disabled) return;
    event.preventDefault();
    control.click();
  });

  // Warm the shared request on intent. A cold visit to an article, home
  // or topic page never needs to download a catalog just to display HTML.
  var connection = navigator.connection;
  var nextLink = document.querySelector('[data-ff-next]');
  if (!(connection && (connection.saveData || /2g/.test(connection.effectiveType)))) {
    var intent = '[data-ff-shuffle], [data-ff-next], [data-ff-inplace], .ff-popular__more';
    var warmTimer;
    function warmCatalog(node) {
      var target = node.hasAttribute('data-ff-next') ? scope :
        node.hasAttribute('data-ff-shuffle') ? requestedScope : node.dataset.ffScope;
      var kind = node.hasAttribute('data-ff-next') ? 'next' : node.classList.contains('ff-popular__more') ? 'more' : 'preview';
      (pages.warm ? pages.warm(target, kind, $feature.attr('data-ff-id')) : pages.load()).catch(function () {});
    }
    $(document).on('pointerdown focusin', intent, function () {
      clearTimeout(warmTimer);
      warmCatalog(this);
    });
    $(document).on('pointerenter', intent, function (event) {
      clearTimeout(warmTimer);
      if (event.originalEvent.pointerType === 'mouse') warmTimer = setTimeout(warmCatalog, 100, this);
    }).on('pointerleave', intent, function () { clearTimeout(warmTimer); });
    // Start on approach when the reader scrolls to the Next button.
    if (nextLink && 'IntersectionObserver' in window) {
      var nextObserver = new IntersectionObserver(function (entries) {
        if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
        nextObserver.disconnect();
        warmCatalog(nextLink);
      }, {rootMargin: '220px 0px'});
      nextObserver.observe(nextLink);
    }
  }

  // Request only public HTML. Let the browser handle navigation, expiration
  // and the back/forward cache. Never execute a speculative page's scripts.
  var stagedNext;
  (function () {
    if (document.querySelector('meta[name="robots"][content*="noarchive"]')) return;
    var hinted = new Set(), timer, nextTimer, idleTimer, away = false;
    var supports = document.createElement('link').relList;
    var nativeHint = supports.supports && supports.supports('prefetch');
    function allowed() {
      return !away && !document.hidden && !nextLink?.hasAttribute('aria-busy') &&
        navigator.onLine !== false && hinted.size < 3 &&
        !(connection && (connection.saveData || /[23]g/.test(connection.effectiveType)));
    }
    function hint(path) {
      if (!allowed() || hinted.has(path) || path === location.pathname ||
          !/^\/(?:[a-z0-9][a-z0-9_-]*\/(?:page\/[1-9][0-9]*\/)?)?$/.test(path)) return false;
      hinted.add(path);
      if (nativeHint) {
        var link = document.createElement('link');
        link.rel = 'prefetch';
        link.as = 'document';
        link.href = path;
        document.head.appendChild(link);
      } else {
        // Some WebKit versions have an HTTP cache but no link prefetch.
        fetch(path, {mode: 'same-origin', redirect: 'error', priority: 'low'})
          .then(function (response) { return response.arrayBuffer(); }).catch(function () {});
      }
      return true;
    }
    function queue(node, delay) {
      clearTimeout(timer);
      if (!allowed() || node.origin !== location.origin || node.search || node.hash ||
          node.hasAttribute('download') || node.target || node.matches('[data-ff-inplace],[data-ff-next],[data-ff-shuffle]')) return;
      var path = node.pathname;
      timer = setTimeout(function () {
        if (node.isConnected && node.pathname === path) hint(path);
      }, delay);
    }
    $(document).on('pointerenter focusin pointerdown', 'a[href]', function (event) {
      if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      var type = event.originalEvent && event.originalEvent.pointerType;
      if (event.type === 'pointerenter' && type !== 'mouse') return;
      if (event.type === 'focusin' && (!window.CSS?.supports('selector(:focus-visible)') || !this.matches(':focus-visible'))) return;
      if (event.type === 'pointerdown' && event.button !== 0) return;
      queue(this, event.type === 'pointerdown' ? (type === 'touch' ? 65 : 0) : 150);
    }).on('pointerleave focusout pointercancel click', 'a[href]', function () { clearTimeout(timer); });

    // The home page has one high-value mobile destination. Wait for the
    // current page to finish and skip this if another link was preferred.
    if (location.pathname === '/' && document.querySelector('a[href="/random-fun-facts/"]')) {
      function ready() {
        idleTimer = setTimeout(function () {
          if (!hinted.size) hint('/random-fun-facts/');
        }, 1400);
      }
      if (document.readyState === 'complete') ready();
      else window.addEventListener('load', ready, {once:true});
    }

    // Pick a scoped, unread destination only after Next stays in view.
    if (nextLink && pages.warm && pages.nextSlug && 'IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
        clearTimeout(nextTimer);
        if (entries[entries.length - 1].intersectionRatio < 0.5) return;
        nextTimer = setTimeout(function () {
          if (!allowed()) return;
          observer.disconnect();
          var savedScope = scope;
          pages.warm(savedScope, 'next').then(function () {
            if (!allowed()) return;
            return pages.nextSlug(savedScope, factId);
          }).then(function (result) {
            if (result && !nextLink.hasAttribute('aria-busy') && hint(pages.factUrl(result.slug))) {
              stagedNext = {result: result, scope: savedScope};
            }
          }).catch(function () {});
        }, 300);
      }, {threshold: 0.5});
      observer.observe(nextLink);
    }
    window.addEventListener('pagehide', function () {
      away = true;
      clearTimeout(timer);
      clearTimeout(idleTimer);
      clearTimeout(nextTimer);
      stagedNext = null;
    });
    window.addEventListener('pageshow', function () { away = false; });
  })();

  // Setting location does not end a slow navigation immediately. Keep the
  // guard until the page changes, or allow a retry if navigation was stopped.
  var nextUnlock;
  function unlockNext() {
    clearTimeout(nextUnlock);
    if (nextLink) nextLink.removeAttribute('aria-busy');
  }
  if (nextLink) window.addEventListener('pageshow', function (event) {
    if (event.persisted) unlockNext();
  });
  $(document).on('click', '[data-ff-next]', function (event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    var $link = $(this);
    if ($link.attr('aria-busy') === 'true') return;
    $link.attr('aria-busy', 'true');
    nextUnlock = setTimeout(unlockNext, 12000);
    var id = idOf(this);
    var prepared = stagedNext;
    stagedNext = null;
    function choose(result) {
      if (!result) {
        unlockNext();
        showToast('There are no facts in this selection.');
      } else if (!pages.commitRandom(result.plan)) {
        return pages.nextSlug(scope, id).then(choose);
      } else {
        window.location.href = pages.factUrl(result.slug) + (scope.startsWith('fun-facts-for-kids') ? '?kids=' + encodeURIComponent(scope) : '');
      }
    }
    var valid = prepared && prepared.scope === scope && pages.randomValid(prepared.result.plan);
    (valid ? Promise.resolve(prepared.result) : pages.nextSlug(scope, id)).then(choose).catch(function () {
      unlockNext();
      showToast("Couldn't load the fact index. Try again.");
    });
  });

  // Save state is local to this browser.
  function setSaved($b, on) {
    $b.attr('aria-pressed', on ? 'true' : 'false');
    $b.find('i').first().attr('class', (on ? 'ph-fill' : 'ph-duotone') + ' ph-heart');
    $b.find('span').first().text(on ? 'Saved' : 'Save');
  }

  function renderSaved() {
    var ids = new Set((readList(local, SAVED_KEY) || []).map(Number));
    $('[data-ff-save]').each(function () { setSaved($(this), ids.has(idOf(this))); });
  }

  function storeSaved(id, on) {
    var list = readList(local, SAVED_KEY);
    if (list === null) return false;
    list = list.filter(function (x) { return Number(x) !== id; });
    if (on) list.push(id);
    return writeList(local, SAVED_KEY, list);
  }

  renderSaved();

  $(document).on('click', '[data-ff-save]', function () {
    var $b = $(this);
    var id = idOf(this);
    if (!id) return;
    var on = $b.attr('aria-pressed') !== 'true';
    if (storeSaved(id, on)) renderSaved();
    else showToast("This browser couldn't save the fact.");
  });


  // Resolve IDs from the existing ff_saved list with the current catalog.
  var savedGrid = document.querySelector('[data-saved-grid]');
  var savedStatus = document.querySelector('[data-saved-status]');
  var savedEmpty = document.querySelector('[data-saved-empty]');
  var savedMore = document.querySelector('[data-saved-more]');
  var savedRetry = document.querySelector('[data-saved-retry]');
  var savedLimit = 24, savedRevision = 0;

  function renderSavedPage(focusIndex, focusCard) {
    if (!savedGrid) return;
    var revision = ++savedRevision;
    var stored = readList(local, SAVED_KEY);
    var ids = Array.from(new Set((stored || []).map(Number).reverse()));
    savedMore.hidden = savedRetry.hidden = true;
    savedEmpty.hidden = true;
    savedGrid.setAttribute('aria-busy', String(ids.length > 0));
    if (!ids.length) {
      savedGrid.replaceChildren();
      savedStatus.textContent = stored === null
        ? 'Allow browser storage to use Saved on this device.' : 'No saved facts yet.';
      savedEmpty.hidden = stored === null;
      if (typeof focusIndex === 'number' && !savedEmpty.hidden) savedEmpty.querySelector('a').focus();
      return;
    }
    if (!savedGrid.childElementCount) savedStatus.textContent = 'Loading saved facts…';
    (pages.savedData ? pages.savedData(ids, savedLimit) : pages.load()).then(function (data) {
      if (revision !== savedRevision) return;
      var byId = pages.byId ? pages.byId(data) : new Map(data.facts.map(function (fact) { return [fact.id, fact]; }));
      var facts = ids.map(function (id) { return byId.get(id); }).filter(Boolean);
      // Older cached data scripts and the full-catalog fallback return all
      // matching records; the bounded Saved path returns an explicit count.
      var total = Number.isSafeInteger(data.total) ? data.total : facts.length;
      var fragment = document.createDocumentFragment();
      facts.slice(0, savedLimit).forEach(function (fact) {
        var item = document.createElement('div');
        item.className = 'ff-saved-item';
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'ff-saved-remove';
        remove.dataset.removeSaved = String(fact.id);
        remove.setAttribute('aria-label', 'Remove ' + fact.title + ' from Saved');
        remove.textContent = 'Remove';
        item.append(pages.card(data, fact), remove);
        fragment.append(item);
      });
      savedGrid.replaceChildren(fragment);
      savedStatus.textContent = total ? total + (total === 1 ? ' saved fact' : ' saved facts') :
        'Your saved facts are no longer in the catalog.';
      savedMore.hidden = total <= savedLimit;
      savedEmpty.hidden = !!facts.length;
      markRead();
      if (typeof focusIndex === 'number') {
        var targets = savedGrid.querySelectorAll(focusCard ? 'a.ff-card' : '[data-remove-saved]');
        var next = targets[Math.min(focusIndex, targets.length - 1)];
        if (next) next.focus();
        else if (!savedEmpty.hidden) savedEmpty.querySelector('a').focus();
      }
    }).catch(function () {
      if (revision !== savedRevision) return;
      savedGrid.replaceChildren();
      savedStatus.textContent = "Couldn't load your saved facts.";
      savedRetry.hidden = false;
    }).finally(function () {
      if (revision === savedRevision) savedGrid.setAttribute('aria-busy', 'false');
    });
  }

  if (savedGrid) {
    savedGrid.addEventListener('click', function (event) {
      var button = event.target.closest('[data-remove-saved]');
      if (!button) return;
      var index = Array.from(savedGrid.querySelectorAll('[data-remove-saved]')).indexOf(button);
      if (storeSaved(Number(button.dataset.removeSaved), false)) renderSavedPage(index);
      else showToast("This browser couldn't remove the fact.");
    });
    savedMore.addEventListener('click', function () {
      var firstNew = savedGrid.children.length;
      savedLimit += 24;
      renderSavedPage(firstNew, true);
    });
    savedRetry.addEventListener('click', function () { renderSavedPage(); });
    renderSavedPage();
  }

  function syncBookmarks() { renderSaved(); renderSavedPage(); }
  window.addEventListener('pageshow', function (event) { if (event.persisted) syncBookmarks(); });
  window.addEventListener('storage', function (event) {
    if (event.key === SAVED_KEY || event.key === null) syncBookmarks();
  });

  // A single Share controller for the current fact, without network dependencies.
  // Native targets decide the final layout of the text and URL fields.
  var factShare = (function () {
    var dialog, active, opener, busy = false, fallbackModal = false;
    var targets = [
      ['Facebook', function (f) { return 'https://www.facebook.com/sharer/sharer.php?u=' + enc(f.url); }],
      ['X', function (f) { return 'https://twitter.com/intent/tweet?text=' + enc(f.title) + '&url=' + enc(f.url); }],
      ['WhatsApp', function (f) { return 'https://wa.me/?text=' + enc(f.text); }],
      ['Telegram', function (f) { return 'https://t.me/share/url?url=' + enc(f.url) + '&text=' + enc(f.title); }],
      ['Reddit', function (f) { return 'https://www.reddit.com/submit?url=' + enc(f.url) + '&title=' + enc(f.title); }],
      ['Email', function (f) { return 'mailto:?body=' + enc(f.text); }]
    ];
    function enc(value) { return encodeURIComponent(value); }

    function selected(button) {
      var $fact = $(button).closest('[data-ff-slug]');
      var slug = $fact.attr('data-ff-slug');
      if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug || '')) return null;
      var title = $fact.find('.ff-feature__title, .ff-article__title').first().text().trim();
      if (!title) title = $fact.attr('data-ff-title') || '';
      if (!title) return null;
      var url = 'https://xfunfacts.github.io' + pages.factUrl(slug);
      return { slug: slug, title: title, url: url, text: title + '\n' + url, $fact: $fact };
    }
    function stillCurrent(f) { return f.$fact.attr('data-ff-slug') === f.slug; }

    function copy(f, full, $actions) {
      var text = full ? f.text : f.url;
      $actions.find('.ff-share-url').remove();
      function manual() {
        if (!stillCurrent(f) || ($actions.closest('dialog').length && !active)) return;
        $actions.find('.ff-share-url').remove();
        var $box = $('<textarea class="ff-share-url" rows="2" readonly></textarea>')
          .attr('aria-label', full ? 'Fact title and link to copy' : 'Fact link to copy')
          .val(text).appendTo($actions).trigger('focus');
        $box[0].select();
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          if ($actions.closest('dialog').length) close();
          showToast(full ? 'Title and link copied!' : 'Link copied!');
        }, manual);
      } else manual();
    }

    function close() {
      if (!dialog || !active) return;
      active = null;
      if (fallbackModal) {
        dialog.removeAttribute('open');
        dialog.classList.remove('ff-share-dialog--fallback');
        fallbackModal = false;
      } else if (dialog.open) dialog.close();
      if (opener && opener.isConnected) opener.focus();
      opener = null;
    }
    function createDialog() {
      dialog = document.createElement('dialog');
      dialog.className = 'ff-share-dialog';
      dialog.setAttribute('aria-labelledby', 'ff-share-heading');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('role', 'dialog');
      dialog.innerHTML = '<div class="ff-share-panel"><div class="ff-share-header"><h2 id="ff-share-heading">Share this fact</h2>' +
        '<button type="button" class="ff-share-close" aria-label="Close share dialog">&times;</button></div>' +
        '<p class="ff-share-preview"><strong></strong><span></span></p><div class="ff-share-options"></div>' +
        '<div class="ff-share-copy"><button type="button" class="ff-btn ff-btn--tint" data-share-copy="link">Copy link</button>' +
        '<button type="button" class="ff-btn ff-btn--tint" data-share-copy="full">Copy title and link</button></div></div>';
      var options = dialog.querySelector('.ff-share-options');
      targets.forEach(function (target) {
        var link = document.createElement('a');
        link.className = 'ff-btn ff-btn--secondary';
        link.textContent = target[0];
        if (target[0] !== 'Email') { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
        options.appendChild(link);
      });
      dialog.querySelector('.ff-share-close').addEventListener('click', close);
      dialog.addEventListener('cancel', function (event) { event.preventDefault(); close(); });
      dialog.addEventListener('click', function (event) { if (event.target === dialog) close(); });
      dialog.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        // Keep keyboard focus in the fallback even where showModal is unavailable.
        if (event.key === 'Tab') {
          var buttons = dialog.querySelectorAll('button, a[href], textarea');
          var first = buttons[0], last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      });
      dialog.querySelectorAll('[data-share-copy]').forEach(function (button) {
        button.addEventListener('click', function () {
          if (active) copy(active, button.dataset.shareCopy === 'full', $(dialog.querySelector('.ff-share-copy')));
        });
      });
      document.body.appendChild(dialog);
    }
    function open(f, button) {
      if (!stillCurrent(f)) return;
      if (!dialog) createDialog();
      if (active) close();
      active = f; opener = button;
      dialog.querySelector('.ff-share-preview strong').textContent = f.title;
      dialog.querySelector('.ff-share-preview span').textContent = f.url;
      $(dialog).find('.ff-share-url').remove();
      dialog.querySelectorAll('.ff-share-options a').forEach(function (link, i) { link.href = targets[i][1](f); });
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else {
        fallbackModal = true;
        dialog.classList.add('ff-share-dialog--fallback');
        dialog.setAttribute('open', '');
      }
      dialog.querySelector('.ff-share-close').focus();
    }
    function share(f, button) {
      if (busy) return;
      // Keep URL as a separate field so link-aware native targets can build
      // their previews. The target controls how the two fields are formatted.
      var payload = { text: f.title, url: f.url };
      if (typeof navigator.share !== 'function') { open(f, button); return; }
      try {
        if (typeof navigator.canShare === 'function' && !navigator.canShare(payload)) { open(f, button); return; }
        busy = true;
        Promise.resolve(navigator.share(payload)).then(function () { busy = false; }, function (error) {
          busy = false;
          if (!error || error.name !== 'AbortError') open(f, button);
        });
      } catch (error) {
        busy = false;
        if (!error || error.name !== 'AbortError') open(f, button);
      }
    }
    return { selected: selected, copy: copy, share: share };
  }());

  $('[data-ff-share]').each(function () {
    if (!$(this).parent().find('[data-ff-copy]').length) {
      $('<button type="button" class="ff-btn ff-btn--tint" data-ff-copy aria-label="Copy fact link">' +
        '<i class="ph-fill ph-link" aria-hidden="true"></i><span>Copy</span></button>').insertBefore(this);
    }
    $(this).attr('aria-label', 'Share fact title and link');
  });

  $(document).on('click', '[data-ff-copy], [data-ff-share]', function () {
    var f = factShare.selected(this);
    if (!f) return;
    var $actions = $(this).parent();
    $actions.find('.ff-share-url').remove();
    if ($(this).is('[data-ff-share]')) factShare.share(f, this);
    else factShare.copy(f, false, $actions);
  });

  // ── Add unseen cards from the snapshot and reshuffle the displayed cards. ──
  function renumber($grid) {
    $grid.children('.ff-card').each(function (i) { $(this).find('.ff-card__num').text('#' + (i + 1)); });
  }

  $('[data-ff-reshuffle]').prop('hidden', false);
  $(document).on('click', '[data-ff-reshuffle]', function () {
    var $grid = $(this).closest('.ff-popular').find('.ff-grid');
    var cards = $grid.children('.ff-card').get();
    for (var i = cards.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = cards[i]; cards[i] = cards[j]; cards[j] = t;
    }
    $grid.append(cards);
    renumber($grid);
  });

  $(document).on('click', '.ff-popular__more', function () {
    var $btn = $(this);
    var $box = $btn.closest('.ff-popular');
    var $grid = $box.find('.ff-grid');
    var $status = $box.find('.ff-popular__status');
    if ($btn.attr('aria-busy') === 'true') return;

    $btn.prop('disabled', true).attr('aria-busy', 'true');
    $status.text('');

    var shown = new Set($grid.children('[data-ff-card]').map(function () {
      return Number(this.dataset.ffCard);
    }).get());
    (pages.moreData ? pages.moreData(shown) : pages.load()).then(function (data) {
      var remaining = data.facts.filter(function (fact) { return !shown.has(fact.id); });
      var count = Math.min(4, remaining.length);
      for (var i = 0; i < count; i++) {
        var index = Math.floor(Math.random() * remaining.length);
        $grid.append(pages.card(data, remaining.splice(index, 1)[0], true));
      }
      renumber($grid);
      markRead();
      $status.text(count ? count + ' more facts loaded' : 'All facts are shown.');
      if (!remaining.length && !data.hasMore) $btn.prop('hidden', true);
    }).catch(function () {
      $status.text("Couldn't load more facts. Try again.");
    }).finally(function () {
      $btn.prop('disabled', false).removeAttr('aria-busy');
    });
  });

  var $results = $('[data-ff-search-results]');
  if ($results.length && pages.smartSearchSession && typeof document !== 'undefined') {
    (function () {
      var params = new URLSearchParams(window.location.search);
      var $status = $('[data-ff-search-status]'), $more = $('[data-ff-search-more]');
      var $form = $('<form class="ff-search-panel" role="search" aria-label="Search facts and collections" method="get" action="/search/"></form>');
      var $query = $('<input type="search" name="q" maxlength="120" placeholder="Search facts and collections..." aria-label="Search query" autocomplete="off">')
        .val((params.get('q') || '').slice(0,120));
      var $searchRow = $('<div class="ff-search-panel__query"></div>').append($query,
        $('<button type="submit" class="ff-btn ff-btn--primary">Search</button>'));
      var $filters = $('<div class="ff-search-panel__filters"></div>');
      function select(name, label, choices) {
        var $label = $('<label class="ff-search-panel__field"></label>').append($('<span></span>').text(label));
        var $select = $('<select></select>').attr('name',name);
        choices.forEach(function (choice) { $select.append($('<option></option>').val(choice[0]).text(choice[1])); });
        var value = params.get(name) || choices[0][0];
        $select.val(choices.some(function (choice) { return choice[0] === value; }) ? value : choices[0][0]);
        $filters.append($label.append($select));
        return $select;
      }
      var $kind = select('type','Content', [['all','Facts & collections'],['facts','Facts only'],['collections','Collections only']]);
      var $topic = select('topic','Topic', [['','All topics'],['animals','Animals'],['science-nature','Science & Nature'],
        ['space','Space'],['places','Places'],['people-history','People & History'],['culture-life','Culture & Life']]);
      var $state = select('status','Reading status', [['all','All facts'],['read','Read'],['unread','Unread'],['saved','Saved']]);
      var $kids = $('<input type="checkbox" name="kids" value="1">').prop('checked',params.get('kids')==='1');
      var $reset = $('<button type="button" class="ff-search-panel__reset">Clear filters</button>');
      $filters.append($('<label class="ff-search-panel__kids"></label>').append($kids,$('<span>For kids</span>')),$reset);
      var $hint = $('<p class="ff-search-panel__hint">Reading status applies to facts only. Read history covers the last 30 days on this device.</p>');
      $form.append($searchRow,$filters,$hint);
      $status.before($form).addClass('ff-search-status');
      $more.addClass('ff-search-more');
      $('#globalSearch').val($query.val());
      var images = pages.searchCardImages ? pages.searchCardImages() : null;
      var generation=0, searchSession, pending=false, currentSaved=new Set(), currentQuery='';
      function updateState(fromKind) {
        if(fromKind && $kind.val()==='collections') $state.val('all');
        if($state.val()!=='all') $kind.val('facts');
        $state.prop('disabled',$kind.val()==='collections');
      }
      function start(writeUrl) {
        updateState(false);
        var revision=++generation;
        currentQuery=$query.val().trim().slice(0,120);
        $('#globalSearch').val(currentQuery);
        viewed=readHistory();
        var knownSaved=readList(local,SAVED_KEY);
        currentSaved=new Set((knownSaved||[]).map(Number));
        var options={kind:$kind.val(),topic:$topic.val(),status:$state.val(),kids:$kids.prop('checked'),fulltext:true,
          read:(viewed||[]).map(function (h) {return h.i;}),saved:[...currentSaved]};
        if(writeUrl) {
          var url=new URL(window.location.href), next=new URLSearchParams();
          if(currentQuery) next.set('q',currentQuery);
          if(options.kind!=='all') next.set('type',options.kind);
          if(options.topic) next.set('topic',options.topic);
          if(options.status!=='all') next.set('status',options.status);
          if(options.kids) next.set('kids','1');
          url.search=next.toString();
          window.history.replaceState(window.history.state,'',url);
        }
        if(images) images.reset();
        $results.empty().attr('aria-busy','false');
        $more.prop('hidden',true).prop('disabled',false).removeAttr('aria-busy');
        pending=false;
        searchSession=null;
        if((options.status==='read'||options.status==='unread') && viewed===null ||
            options.status==='saved' && knownSaved===null) {
          $status.text('Reading or saved history is unavailable in this browser. Choose another filter.');return;
        }
        if(!currentQuery && options.kind==='all' && !options.topic && options.status==='all' && !options.kids) {
          $status.text('Enter a search term or choose a filter.');return;
        }
        searchSession=pages.smartSearchSession(currentQuery,options);
        $status.text('Searching…');
        showMore(revision);
      }
      function showMore(revision) {
        if(pending||!searchSession||revision!==generation) return;
        pending=true;
        $results.attr('aria-busy','true');
        $more.prop('disabled',true).attr('aria-busy','true');
        searchSession.next().then(function (data) {
          if(revision!==generation) return;
          if(data.reset) { if(images) images.reset(); $results.empty(); }
          var cards=data.rows.map(function (row) {return pages.smartCard(data,row,images,currentSaved.has(row.id));});
          $results.append(cards);
          if(images) images.observe(cards);
          markRead();
          var queryLabel=currentQuery?' for "'+currentQuery+'"':'';
          $status.text((data.total ? data.total.toLocaleString('en-US')+' '+(data.total===1?'result':'results')+queryLabel
            +(data.corrected?' · Including similar spellings':'') : 'No results'+queryLabel+'. Try another search or clear filters.')
            +(data.partial?' Full-text search temporarily unavailable; showing title and description matches.':''));
          $more.text('Load more results').prop('hidden',!data.hasMore);
        }).catch(function () {
          if(revision!==generation) return;
          $status.text("Couldn't load results. Try again.");
          $more.text('Try again').prop('hidden',false);
        }).finally(function () {
          if(revision!==generation) return;
          pending=false;$results.attr('aria-busy','false');
          $more.prop('disabled',false).removeAttr('aria-busy');
        });
      }
      $form.on('submit',function(e){e.preventDefault();start(true);});
      $kind.on('change',function(){updateState(true);start(true);});
      $topic.add($state).add($kids).on('change',function(){start(true);});
      $reset.on('click',function(){$kind.val('all');$topic.val('');$state.val('all');$kids.prop('checked',false);start(true);});
      $more.on('click',function(){showMore(generation);});
      window.addEventListener('pageshow',function(e){if(e.persisted)start(false);});
      window.addEventListener('storage',function(e){if(e.key===HISTORY_KEY||e.key===SAVED_KEY)start(false);});
      start(false);
    }());
  } else if ($results.length) {
    var query = (new URLSearchParams(window.location.search).get('q') || '').trim();
    $('#globalSearch').val(query);
    $results.attr('aria-busy', String(!!query));
    if (query) {
      var $status = $('[data-ff-search-status]').text('Searching…');
      var $more = $('[data-ff-search-more]');
      var pending = false, legacyShown = 0;
      var images = pages.searchCardImages ? pages.searchCardImages() : null;
      // Keep working if an older cached data script is paired with this UI.
      var session = pages.searchSession ? pages.searchSession(query, {warmImages: true}) : {
        next: function () {
          return pages.load().then(function (data) {
            var results = pages.search(data, query);
            var facts = results.slice(legacyShown, legacyShown + 24);
            legacyShown += facts.length;
            return {topics: data.topics, facts: facts, total: results.length,
              hasMore: legacyShown < results.length, reset: false};
          });
        }
      };
      function showMore() {
        if (pending) return;
        pending = true;
        $results.attr('aria-busy', 'true');
        $more.prop('disabled', true).attr('aria-busy', 'true');
        session.next().then(function (data) {
          if (data.reset) {
            if (images) images.reset();
            $results.empty();
          }
          var cards = data.facts.map(function (fact) { return pages.card(data, fact, false, images); });
          $results.append(cards);
          if (images) images.observe(cards);
          $status.text(data.total ? data.total + ' results for “' + query + '”' :
            'No facts found for “' + query + '”.');
          $more.prop('hidden', !data.hasMore);
          markRead();
        }).catch(function () {
          $status.text("Couldn't load the fact index. Refresh the page to try again.");
        }).finally(function () {
          pending = false;
          $results.attr('aria-busy', 'false');
          $more.prop('disabled', false).removeAttr('aria-busy');
        });
      }
      $more.on('click', showMore);
      showMore();
    }
  }
});

/* B18: show Quiz in all existing site menus without loading the quiz engine. */
(function(){
  function init(){
    var navs=document.querySelectorAll('.ff-header .ff-nav, .ff-menu__nav');
    if(!navs.length)return;
    for(var i=0;i<navs.length;i++){
      var nav=navs[i];if(nav.querySelector('a[href="/quiz/"]'))continue;
      var mobile=nav.classList.contains('ff-menu__nav'),a=document.createElement('a');
      a.href='/quiz/';a.className=mobile?'ff-menu__link':'ff-nav__link';a.textContent='Quiz';
      if(location.pathname==='/quiz/')a.setAttribute('aria-current','page');
      if(mobile){var icon=document.createElement('i');icon.className='ph-fill ph-caret-right';icon.setAttribute('aria-hidden','true');a.appendChild(icon);}
      nav.insertBefore(a,nav.querySelector('a[href="/saved/"]'));
    }
    if(!document.querySelector('[data-ff-quiz-nav]')){
      var css=document.createElement('style');css.setAttribute('data-ff-quiz-nav','');
      css.textContent='@media(min-width:760px) and (max-width:1250px){.ff-header .ff-nav{display:none}.ff-header .ff-icon-btn--menu{display:grid}.ff-menu:not([hidden]){display:block!important}}';
      document.head.appendChild(css);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

/* Header brand: keep a single accessible home link across legacy routes. */
(function () {
  function updateHeaderBrand() {
    document.querySelectorAll('.ff-header a.ff-logo').forEach(function (logo) {
      var word = logo.querySelector('.ff-logo__word');
      if (word) word.textContent = 'xFunFacts';
      logo.setAttribute('aria-label', 'random fun facts');
      var image = logo.querySelector('img');
      if (image) image.setAttribute('alt', 'random fun facts');
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateHeaderBrand);
  } else {
    updateHeaderBrand();
  }
})();

/* Existing collection pages may have a lazy, full-size JPG cover. Prioritize
   just that one image and keep the verified original as a fallback. */
(function () {
  function priorityCollectionCover() {
    var img = document.querySelector('img.ff-collection-cover');
    if (!img) return;
    img.loading = 'eager';
    img.setAttribute('fetchpriority', 'high');
    var tried = false;
    function retryCover() {
      if (tried || img.hasAttribute('srcset') ||
          !window.FunFactsPages || !window.FunFactsPages.adaptImage) return;
      tried = true;
      window.FunFactsPages.adaptImage(img, 'feature');
    }
    img.addEventListener('error', retryCover);
    if (img.complete && !img.naturalWidth) retryCover();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', priorityCollectionCover);
  } else {
    priorityCollectionCover();
  }
})();

/* B28 daily navigation; no extra requests on other pages. */
(()=>{function dailyNav(){const href='/daily-challenge/';for(const nav of document.querySelectorAll('nav.ff-nav,nav.ff-menu__nav')){if(nav.querySelector('a[href="'+href+'"]'))continue;const a=document.createElement('a');a.href=href;a.className=nav.classList.contains('ff-menu__nav')?'ff-menu__link':'ff-nav__link';a.textContent='Daily Challenge';if(location.pathname===href)a.setAttribute('aria-current','page');const saved=nav.querySelector('a[href="/saved/"]');nav.insertBefore(a,saved||null)}if(!document.querySelector('style[data-b28-nav]')){const s=document.createElement('style');s.dataset.b28Nav='';s.textContent='@media(min-width:760px) and (max-width:1460px){.ff-header .ff-nav{display:none}.ff-header .ff-icon-btn--menu{display:grid}.ff-menu:not([hidden]){display:block!important}}';document.head.append(s)}if(location.pathname==='/quiz/'){const target=document.getElementById('quiz-panel');if(target){const add=()=>{if(target.querySelector('.quiz-result')&&!target.querySelector('[data-b28-result-link]')){const a=document.createElement('a');a.dataset.b28ResultLink='';a.href=href;a.className='ff-btn ff-btn--tint';a.textContent='Play Daily Challenge';target.append(a)}};new MutationObserver(add).observe(target,{childList:true,subtree:true});add()}}}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',dailyNav,{once:true});else dailyNav()})();


/* B31: local, account-free learning progress. No additional requests on fact pages. */
(()=>{
'use strict';
function createLearning(store,clock=()=>Date.now(),notify=()=>{}){
 const KEY='xff.learning.v1',DAY=86400000,MAX=100000, iso=t=>new Date(t).toISOString().slice(0,10), clone=v=>JSON.parse(JSON.stringify(v)), validId=n=>Number.isSafeInteger(n)&&n>0, nat=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
 const dayOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&iso(Date.parse(d+'T00:00:00Z'))===d&&d<=iso(clock());
 const qBlank=()=>({games:0,answered:0,correct:0,points:0,best:0});
 const fresh=()=>({v:1,reads:{},days:[],quiz:qBlank(),daily:{},observed:qBlank(),seenDaily:[],since:0});
 let memory=fresh(),warning='',blocked=false,volatileDirty=false;
 function read(key,fallback){try{if(!store)throw Error();const raw=store.getItem(key);return raw===null?fallback:JSON.parse(raw)}catch{warning='Some browser data is unavailable. Export a backup to keep your progress.';return fallback}}
 const qValid=q=>q&&Object.keys(qBlank()).every(k=>nat(q[k]))&&q.correct<=q.answered&&q.best<=q.points;
 const cleanQ=q=>Object.fromEntries(Object.keys(qBlank()).map(k=>[k,q[k]]));
 function validate(s){
  if(!s||s.v!==1||!s.reads||Array.isArray(s.reads)||typeof s.reads!=='object'||Object.keys(s.reads).length>MAX||!Array.isArray(s.days)||s.days.length>MAX||!qValid(s.quiz)||!s.daily||Array.isArray(s.daily)||typeof s.daily!=='object'||Object.keys(s.daily).length>MAX)throw Error('Invalid learning progress data');
  const result=fresh(),now=clock();
  for(const [k,t] of Object.entries(s.reads)){if(!/^[1-9]\d*$/.test(k)||!validId(Number(k))||!Number.isSafeInteger(t)||t<=0||t>now)throw Error('Invalid fact record');result.reads[k]=t}
  if(!s.days.every(dayOk))throw Error('Invalid learning day');result.days=[...new Set(s.days)].sort();result.quiz=cleanQ(s.quiz);
  for(const [d,n] of Object.entries(s.daily)){if(!dayOk(d)||!Number.isInteger(n)||n<0||n>10)throw Error('Invalid daily score');result.daily[d]=n}
  return result;
 }
 function load(){if(volatileDirty)return clone(memory);const raw=read(KEY,null);if(!raw)return clone(memory);try{const s=validate(raw);if(qValid(raw.observed))s.observed=cleanQ(raw.observed);if(Array.isArray(raw.seenDaily))s.seenDaily=raw.seenDaily.filter(dayOk).slice(0,MAX);if(Number.isSafeInteger(raw.since)&&raw.since>=0&&raw.since<=clock())s.since=raw.since;memory=s;blocked=false;return clone(s)}catch{warning='Existing progress could not be read. Import a valid backup or reset progress to recover it.';blocked=true;return clone(memory)}}
 function save(s,explicit=false){memory=clone(s);try{if(!store||blocked&&!explicit)throw Error();store.setItem(KEY,JSON.stringify(s));blocked=false;volatileDirty=false;warning='';}catch{volatileDirty=true;warning='Progress is available for this visit only because browser storage could not be saved.';}notify();return clone(s)}
 function legacyQuiz(){const r=read('xff.quiz.v1',{});const n=v=>nat(v)?v:0;const q={games:n(r?.games),answered:n(r?.answered),correct:n(r?.correct),points:n(r?.total),best:Math.max(0,...Object.values(r?.best||{}).slice(0,1000).map(n))};q.correct=Math.min(q.correct,q.answered);q.best=Math.min(q.best,q.points);return {q,records:Array.isArray(r?.records)?r.records.slice(0,100):[]}}
 function legacyDaily(){const r=read('xff.daily.v1',{});return Object.entries(r||{}).filter(([d,v])=>dayOk(d)&&v&&Number.isInteger(v.correct)&&v.correct>=0&&v.correct<=10).slice(0,MAX)}
 function savedIds(){const r=read('ff_saved',[]);return Array.isArray(r)?[...new Set(r.filter(v=>typeof v==='number'||typeof v==='string'&&/^[1-9]\d*$/.test(v)).map(Number).filter(validId))]:[]}
 function sync(fact,activity=false){
  const s=load(),before=JSON.stringify(s),now=clock(),days=new Set(s.days);let count=Object.keys(s.reads).length;
  function mark(t){if(Number.isSafeInteger(t)&&t>s.since&&t<=now&&days.size<MAX)days.add(iso(t))}
  function factMark(i,t){if(!validId(i)||!Number.isSafeInteger(t)||t<=s.since||t>now)return;if(!Object.prototype.hasOwnProperty.call(s.reads,i)){if(count>=MAX)return;count++}s.reads[i]=Math.max(s.reads[i]||0,t);mark(t)}
  const h=read('ff_history',[]);if(Array.isArray(h))for(const x of h.slice(-2000))if(x)factMark(x.i,x.t);
  if(validId(fact))factMark(fact,now);
  const {q,records}=legacyQuiz();for(const k of ['games','answered','correct','points'])s.quiz[k]=Math.min(1e9,s.quiz[k]+Math.max(0,q[k]-s.observed[k]));
  if(q.best>s.observed.best)s.quiz.best=Math.max(s.quiz.best,q.best);
  if(q.games>s.observed.games){for(const r of records.slice(0,Math.min(100,q.games-s.observed.games)))if(r&&nat(r.score)&&Number.isSafeInteger(r.at)&&r.at>s.since&&r.at<=now)s.quiz.best=Math.max(s.quiz.best,r.score)}
  s.quiz.correct=Math.min(s.quiz.correct,s.quiz.answered);s.quiz.best=Math.min(s.quiz.best,s.quiz.points);
  s.observed=q;for(const r of records)if(r)mark(r.at);
  const seen=new Set(s.seenDaily);for(const [d,v] of legacyDaily()){if(!seen.has(d)){if(seen.size>=MAX)break;s.daily[d]=v.correct;seen.add(d);const played=dayOk(v.played)?v.played:d;if(!s.since||played>=iso(s.since))days.add(played)}}
  s.seenDaily=[...seen].sort();if(activity)mark(now);s.days=[...days].sort();
  return before===JSON.stringify(s)?s:save(s);
 }
 function baseline(s){s.since=clock();s.observed=legacyQuiz().q;s.seenDaily=legacyDaily().map(x=>x[0]).sort();return s}
 function exportData(){const s=sync();return {format:'xfunfacts-learning',version:1,progress:validate(s),saved:savedIds()}}
 function validateBackup(data){if(!data||data.format!=='xfunfacts-learning'||data.version!==1||!Array.isArray(data.saved)||data.saved.length>MAX||!data.saved.every(validId))throw Error('Not a valid xFunFacts learning backup');return validate(data.progress)}
 function importData(data){const s=baseline(validateBackup(data));const merged=[...new Set([...savedIds(),...data.saved])];try{store.setItem('ff_saved',JSON.stringify(merged))}catch{throw Error('Browser storage is unavailable; backup was not imported')}return save(s,true)}
 function streak(s=sync()){const ds=s.days;let longest=0,run=0,prior=0;for(const d of ds){const t=Date.parse(d+'T00:00:00Z');run=t-prior===DAY?run+1:1;longest=Math.max(longest,run);prior=t}let current=0;const set=new Set(ds);let t=Date.parse(iso(clock())+'T00:00:00Z');if(!set.has(iso(t)))t-=DAY;while(set.has(iso(t))){current++;t-=DAY}return{current,longest}}
 return {KEY,sync:()=>sync(),recordFact:i=>sync(i),activity:()=>sync(null,true),savedIds,streak,exportData,validateBackup,importData,reset:()=>save(baseline(fresh()),true),warning:()=>warning};
}
let storage;try{storage=window.localStorage}catch{}
const api=createLearning(storage,()=>Date.now(),()=>window.dispatchEvent(new Event('xff-learning')));
window.FunFactsLearning=api;
const href='/my-progress/',slug=/^[a-z0-9][a-z0-9_-]*$/;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const link=(text,url,cls)=>{const a=node('a',text,cls);a.href=url;return a};
function measure(ids,reads){const n=ids.reduce((sum,id)=>sum+(Object.prototype.hasOwnProperty.call(reads,id)?1:0),0);return {read:n,total:ids.length,percent:ids.length?Math.round(n*100/ids.length):0}}
api.measure=measure;
function meter(m,label){const p=node('progress');p.max=m.total||1;p.value=m.read;p.setAttribute('aria-label',label);return p}
function mini(anchor,kind,key){
 const box=node('section',undefined,'ff-learning-mini');box.dataset.ffLearningMini=kind;
 const heading=node('h2',kind==='home'?'My Learning Progress':'Your learning progress');
 const status=node('p','Loading progress…','ff-learning-mini__summary');status.setAttribute('role','status');
 const bar=meter({total:1,read:0},'Facts explored');bar.hidden=true;
 const button=link('View My Progress',href,'ff-btn ff-btn--tint');
 box.append(heading,status,bar,button);anchor.after(box);
 let data=null,started=false;
 function paint(){if(!data)return;const state=api.sync(),ids=kind==='collection'?data.collections.find(c=>c.slug===key)?.members:kind==='topic'?data.facts.filter(f=>f.topics.includes(key)).map(f=>f.id):data.facts.map(f=>f.id);
 if(!ids||!ids.length){status.textContent='Progress is not available for this collection yet.';bar.hidden=true;return}
 const m=measure(ids,state.reads);status.textContent=m.read.toLocaleString()+' / '+m.total.toLocaleString()+' facts explored · '+m.percent+'%';bar.max=m.total;bar.value=m.read;bar.hidden=false;}
 function start(){if(started)return;started=true;const pages=window.FunFactsPages;if(!pages?.progressCatalog){status.textContent='Progress is temporarily unavailable.';return}
 pages.progressCatalog({collections:kind==='collection'}).then(d=>{data=d;paint()}).catch(()=>{status.textContent='Progress is temporarily unavailable. Open My Progress to retry.'})}
 if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();start()}},{rootMargin:'150px'});observer.observe(box)}else start();
 window.addEventListener('xff-learning',()=>queueMicrotask(paint));window.addEventListener('storage',e=>{if(e.key===api.KEY)paint()});
}
function init(){
 if(document.querySelector('meta[name="robots"][content*="noarchive"]'))return;
 for(const nav of document.querySelectorAll('nav.ff-nav,nav.ff-menu__nav')){
 if(nav.querySelector('a[href="'+href+'"]'))continue;const a=link('My Progress',href,nav.classList.contains('ff-menu__nav')?'ff-menu__link':'ff-nav__link');if(location.pathname===href)a.setAttribute('aria-current','page');const saved=nav.querySelector('a[href="/saved/"]');saved?saved.after(a):nav.append(a)}
 const fact=document.querySelector('[data-ff-fact][data-ff-id]');if(fact)api.recordFact(Number(fact.dataset.ffId));
 const path=location.pathname,segments=path.split('/').filter(Boolean),topics=['animals','science-nature','space','places','people-history','culture-life','fun-facts-for-kids'];
 if(path==='/'){const anchor=document.querySelector('.ff-home-collections');if(anchor)mini(anchor,'home')}
 else if(segments.length===1&&topics.includes(segments[0])){const anchor=document.querySelector('.ff-banner-wrap');if(anchor)mini(anchor,'topic',segments[0])}
 else if(segments[0]==='collections'&&segments[1]&&slug.test(segments[1])){const anchor=document.querySelector('.ff-collection-range');if(anchor)mini(anchor,'collection',segments[1])}
 else if(['/quiz/','/daily-challenge/','/saved/','/collections/'].includes(path)){
 const anchor=document.querySelector('.quiz-intro, .ff-pagehead__title');if(anchor){const a=link('View My Progress',href,'ff-learning-inline');if(anchor.classList.contains('quiz-intro'))anchor.append(a);else anchor.after(a)}}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
