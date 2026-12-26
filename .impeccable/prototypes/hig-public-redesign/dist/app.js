(() => {
  "use strict";
  const main = document.getElementById("main");
  const appearance = document.getElementById("appearance-dialog");
  const filterDialog = document.getElementById("filter-dialog");
  const themeSelect = document.getElementById("theme-select");
  const motionSwitch = document.getElementById("motion-switch");
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const scrollPositions = new Map();
  const names = {
    ceremony: "CEREMONY",
    "youth-promise": "청춘서약",
    "million-noises": "난 네 편이야, 온 세상이 불협일지라도",
    "algorithm-blossom": "Algorithm’s Blossom",
    manito: "MANITO",
    "harmony-from-discord": "Harmony from Discord",
  };
  const kinds = {
    ceremony: "4th Mini Album",
    "youth-promise": "Digital Single",
    "million-noises": "3rd Mini Album",
    "algorithm-blossom": "2nd Mini Album",
    manito: "1st Mini Album",
    "harmony-from-discord": "1st Single Album",
  };
  const palettes = [
    {
      id: "blue",
      name: "바위게 블루",
      color: "#28647E",
      tint: "#E6F0F4",
      background: "#F5F7F8",
      description: "기존 바위게 컬러를 깊게 다듬어, 앨범 아트와 응원 구절을 또렷하게 보여줘요.",
    },
    {
      id: "pink",
      name: "팬덤 핑크",
      color: "#9B365F",
      tint: "#F9E6EE",
      background: "#FBF7F9",
      description: "멤버 핑크의 다정한 인상을 담고, 글자가 읽히도록 명도를 조정했어요.",
    },
    {
      id: "lime",
      name: "공연장 라임",
      color: "#4A621A",
      tint: "#E9F0D6",
      background: "#F7F8F2",
      description: "공연장의 에너지를 담은 라임이에요. 다크 모드에서 더 생기 있게 드러나요.",
    },
  ];
  let albums = [];
  let songs = [];
  let catalog;
  let currentRoute = "";
  let lastGuidesRoute = "#guides";
  let cueIndex = 0;
  let toastTimer;
  let preferences = { theme: "system", palette: "blue", reduced: false };
  try {
    preferences = {
      ...preferences,
      ...JSON.parse(localStorage.getItem("bwg-hig-preferences") || "{}"),
    };
  } catch {}
  if (!palettes.some((palette) => palette.id === preferences.palette)) preferences.palette = "blue";
  if (!["system", "light", "dark"].includes(preferences.theme)) preferences.theme = "system";

  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (character) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character],
    );
  const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
  const reduced = () => preferences.reduced || systemMotion.matches;
  const icons = () => window.lucide?.createIcons();
  const albumName = (album) => names[album.slug] || album.name;
  const modeName = (mode) => (mode === "FESTIVAL" ? "페스티벌" : "콘서트");
  const sourceName = (source) => (source === "OFFICIAL" ? "공식" : "팬덤");
  const date = (value) =>
    value
      ? new Intl.DateTimeFormat("ko-KR", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          timeZone: "Asia/Seoul",
        }).format(new Date(value))
      : "발매일 미등록";
  const year = (album) => (album.releaseDate ? new Date(album.releaseDate).getUTCFullYear() : "");
  const sourceTag = (source) =>
    `<span class="tag">${source === "OFFICIAL" ? icon("badge-check") : icon("users")}${sourceName(source)}</span>`;
  const external = (href, label) =>
    `<a class="text-button" href="${escape(href)}" target="_blank" rel="noopener noreferrer">${label} ${icon("arrow-up-right")}</a>`;

  function route() {
    const [path, query] = (location.hash.slice(1) || "home").split("?");
    return { path, params: new URLSearchParams(query || "") };
  }
  function guideFilters() {
    const { params } = route();
    return {
      q: params.get("q") || "",
      mode: params.get("mode") || "",
      source: params.get("source") || "",
      album: params.get("album") || "",
    };
  }
  function albumOptions(selected = "") {
    return `<option value="">모든 앨범</option>${albums.map((album) => `<option value="${escape(album.slug)}" ${selected === album.slug ? "selected" : ""}>${escape(albumName(album))}</option>`).join("")}`;
  }
  function savePreferences() {
    try {
      localStorage.setItem("bwg-hig-preferences", JSON.stringify(preferences));
    } catch {}
  }
  function contrast(hexA, hexB) {
    const luminance = (hex) => {
      let value = hex.trim().replace("#", "");
      if (value.length === 3)
        value = value
          .split("")
          .map((part) => part + part)
          .join("");
      const rgb = [0, 2, 4]
        .map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    };
    const a = luminance(hexA),
      b = luminance(hexB);
    return ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2);
  }
  function applyPreferences() {
    const root = document.documentElement;
    root.dataset.theme =
      preferences.theme === "system" ? (systemTheme.matches ? "dark" : "light") : preferences.theme;
    root.dataset.palette = preferences.palette;
    root.dataset.reduced = String(reduced());
    themeSelect.value = preferences.theme;
    motionSwitch.checked = Boolean(preferences.reduced);
    document
      .querySelectorAll("[data-palette-choice]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.paletteChoice === preferences.palette),
        ),
      );
    document.querySelectorAll("[data-apply-palette]").forEach((button) => {
      button.textContent =
        button.dataset.applyPalette === preferences.palette ? "선택됨" : "이 색으로 보기";
    });
    const styles = getComputedStyle(root);
    document.getElementById("contrast-note").textContent =
      `버튼 글자 대비 ${contrast(styles.getPropertyValue("--accent"), styles.getPropertyValue("--on-accent"))}:1 · WCAG AA 기준 4.5:1 이상`;
    document.querySelector('meta[name="theme-color"]').content = styles
      .getPropertyValue("--bg")
      .trim();
  }
  function toast(message) {
    clearTimeout(toastTimer);
    const element = document.getElementById("toast");
    element.textContent = message;
    element.hidden = false;
    toastTimer = setTimeout(() => {
      element.hidden = true;
    }, 2600);
  }
  function albumCard(album) {
    return `<a class="album-card" href="#album/${escape(album.slug)}" data-album-link="${escape(album.slug)}"><img src="${escape(album.image)}" alt="${escape(albumName(album))} 앨범 커버" width="400" height="400" loading="lazy" data-album-image="${escape(album.slug)}"><strong>${escape(albumName(album))}</strong><small>${year(album)} · ${album.songs.length}곡</small></a>`;
  }
  function songRow(song, index, numbered = false, filteredGuides = song.guides) {
    const selectedMode = guideFilters().mode;
    const matchingMode = filteredGuides.find(
      (guide) => !selectedMode || guide.mode === selectedMode,
    )?.mode;
    const href = `#song/${encodeURIComponent(song.slug)}${matchingMode ? `?mode=${matchingMode}` : ""}`;
    const sources = [...new Set(filteredGuides.map((guide) => guide.sourceType))];
    const labels = sources.length
      ? sources.map(sourceTag).join("")
      : '<span class="tag">준비 중</span>';
    return `<li><a class="track-row" href="${href}">${numbered ? `<span class="track-number">${String(index + 1).padStart(2, "0")}</span>` : `<img src="${escape(song.album.image)}" alt="" width="48" height="48" loading="lazy">`}<span class="track-main"><span class="track-title">${escape(song.title)} ${song.isTitle ? '<span class="tag">타이틀</span>' : ""}</span><span class="track-subtitle">${escape(albumName(song.album))}</span></span><span class="track-labels">${labels}</span>${icon("chevron-right")}</a></li>`;
  }
  function home() {
    const featured = albums[0];
    const picks = songs.filter((song) => song.isTitle && song.guides.length).slice(0, 4);
    return `<section class="hero" aria-labelledby="home-title"><div><h1 id="home-title">응원은 자유롭게.<br>조금 알면 더 재밌게.</h1><p>QWER의 곡을 찾고,<br>함께 외칠 부분을 미리 만나보세요.</p><div class="hero-actions"><a class="button primary" href="#guides">응원법 찾아보기 ${icon("arrow-right")}</a><button class="button secondary" type="button" data-action="albums">앨범 둘러보기</button></div></div><figure class="featured-album"><a class="featured-cover-link" href="#album/${featured.slug}" data-album-link="${featured.slug}"><img class="featured-cover" src="${featured.image}" alt="${escape(albumName(featured))} 앨범 커버" width="600" height="600" fetchpriority="high" data-album-image="${featured.slug}"></a><figcaption class="featured-meta"><strong>${escape(albumName(featured))}</strong><span>${kinds[featured.slug]} · ${year(featured)}</span></figcaption><a class="icon-button" href="#album/${featured.slug}" aria-label="${escape(albumName(featured))} 앨범 보기">${icon("arrow-up-right")}</a></figure></section>
      <section class="section" id="album-library" aria-labelledby="albums-title"><div class="section-heading"><div><h2 id="albums-title">앨범에서 찾아보기</h2><p>좋아하는 앨범부터, 한 곡씩.</p></div><span class="tag">${albums.length}개 앨범</span></div><div class="album-grid">${albums.map(albumCard).join("")}</div></section>
      <div class="home-lower"><section class="section" aria-labelledby="picks-title"><div class="section-heading"><h2 id="picks-title">함께 외쳐볼까요</h2><a class="text-button" href="#guides">전체 보기 ${icon("arrow-right")}</a></div><ul class="track-list">${picks.map((song, index) => songRow(song, index)).join("")}</ul></section><aside class="invitation"><h2>처음이어도,<br>같이 즐길 수 있어요.</h2><p>콘서트의 네임콜부터 페스티벌의 떼창까지. 편한 방식으로 응원에 함께해요.</p><a class="text-button" href="#more">어이어이바위게 알아보기 ${icon("arrow-right")}</a><div class="member-notes" aria-hidden="true"><span></span><span></span><span></span><span></span></div></aside></div>`;
  }
  function guides() {
    const filters = guideFilters();
    return `<div class="guides-layout"><header class="page-header"><h1>응원법</h1><p>함께 외칠 곡을 찾아보세요.</p></header><label class="search-field"><span class="sr-only">곡명이나 앨범명 검색</span>${icon("search")}<input id="guide-search" type="search" placeholder="곡명이나 앨범명으로 검색" value="${escape(filters.q)}" autocomplete="off"><button class="icon-button clear-search" type="button" data-action="clear-search" aria-label="검색어 지우기" ${!filters.q ? "hidden" : ""}>${icon("x")}</button></label><div class="filter-bar"><div class="segments" aria-label="공연 종류">${[
      ["", "전체"],
      ["CONCERT", "콘서트"],
      ["FESTIVAL", "페스티벌"],
    ]
      .map(
        ([mode, label]) =>
          `<button type="button" data-filter-mode="${mode}" aria-pressed="${filters.mode === mode}">${label}</button>`,
      )
      .join(
        "",
      )}</div><div class="inline-filters"><label><span class="sr-only">앨범</span><select id="album-filter">${albumOptions(filters.album)}</select></label><label><span class="sr-only">출처</span><select id="source-filter"><option value="">전체 출처</option><option value="OFFICIAL" ${filters.source === "OFFICIAL" ? "selected" : ""}>공식</option><option value="FANDOM" ${filters.source === "FANDOM" ? "selected" : ""}>팬덤</option></select></label></div><button type="button" class="mobile-filter-button" data-action="filters">${icon("list-filter")}필터<span id="filter-count"></span></button></div><div id="guide-results"></div></div>`;
  }
  function updateResults() {
    const container = document.getElementById("guide-results");
    if (!container) return;
    const filters = guideFilters();
    const query = filters.q.normalize("NFC").trim().toLocaleLowerCase("ko-KR");
    const results = songs.filter(
      (song) =>
        `${song.title} ${albumName(song.album)}`
          .normalize("NFC")
          .toLocaleLowerCase("ko-KR")
          .includes(query) &&
        (!filters.album || song.album.slug === filters.album) &&
        ((!filters.mode && !filters.source) ||
          song.guides.some(
            (guide) =>
              (!filters.mode || guide.mode === filters.mode) &&
              (!filters.source || guide.sourceType === filters.source),
          )),
    );
    const hasFilters = Object.values(filters).some(Boolean);
    container.innerHTML = `<div class="result-summary"><span role="status" aria-live="polite"><strong>${results.length}곡</strong>${filters.mode ? ` · ${modeName(filters.mode)}` : ""}</span>${hasFilters ? '<button type="button" class="text-button" data-action="reset-filters">조건 지우기</button>' : "<span>발매순</span>"}</div>${
      results.length
        ? `<ul class="track-list">${results
            .map((song, index) =>
              songRow(
                song,
                index,
                false,
                song.guides.filter(
                  (guide) =>
                    (!filters.mode || guide.mode === filters.mode) &&
                    (!filters.source || guide.sourceType === filters.source),
                ),
              ),
            )
            .join("")}</ul>`
        : '<div class="empty-state"><h2>찾는 곡이 없어요.</h2><p>다른 검색어를 입력하거나 조건을 바꿔보세요.</p><button class="button secondary" type="button" data-action="reset-filters">전체 응원법 보기</button></div>'
    }`;
    document
      .querySelectorAll("[data-filter-mode]")
      .forEach((button) =>
        button.setAttribute("aria-pressed", String(button.dataset.filterMode === filters.mode)),
      );
    const clear = document.querySelector(".clear-search");
    if (clear) clear.hidden = !filters.q;
    const count = document.getElementById("filter-count");
    if (count) count.textContent = [filters.album, filters.source].filter(Boolean).length || "";
    icons();
  }
  function setFilters(changes, reset = false) {
    const filters = reset
      ? { q: "", mode: "", source: "", album: "" }
      : { ...guideFilters(), ...changes };
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    const hash = `#guides${params.size ? "?" + params : ""}`;
    history.replaceState(null, "", hash);
    currentRoute = hash;
    lastGuidesRoute = hash;
    document.querySelectorAll('[data-nav="guides"],[data-search]').forEach((link) => {
      link.href = hash;
    });
    if (reset) {
      document.getElementById("guide-search").value = "";
      document.getElementById("album-filter").value = "";
      document.getElementById("source-filter").value = "";
    }
    updateResults();
  }
  function albumDetail(slug) {
    const album = albums.find((album) => album.slug === slug);
    if (!album) return notFound();
    const firstSong = songs.find((song) => song.album.slug === slug && song.guides.length);
    return `<a class="breadcrumb" href="#home">${icon("chevron-left")}앨범 둘러보기</a><div class="album-detail"><aside class="album-summary"><img class="album-detail-cover" src="${album.image}" alt="${escape(albumName(album))} 앨범 커버" width="600" height="600" style="view-transition-name:album-${escape(slug)}"><div><h1>${escape(albumName(album))}</h1><p>QWER · ${kinds[slug] || "Album"}<br>${date(album.releaseDate)} · ${album.songs.length}곡</p></div>${firstSong ? `<a class="button primary" href="#song/${firstSong.slug}">${icon("mic-vocal")}응원법 보기</a>` : ""}</aside><section class="album-tracks" aria-labelledby="tracks-title"><div class="section-heading"><h2 id="tracks-title">수록곡</h2><span class="tag">${album.songs.length}곡</span></div><ul class="track-list">${songs
      .filter((song) => song.album.slug === slug)
      .map((song, index) => songRow(song, index, true))
      .join(
        "",
      )}</ul><p class="guide-help">공식·팬덤 표시는 각 응원법의 출처를 나타내요.</p></section></div>`;
  }
  function songDetail(slug) {
    const song = songs.find((song) => song.slug === slug);
    if (!song) return notFound();
    const requestedMode = route().params.get("mode");
    const guide = song.guides.find((guide) => guide.mode === requestedMode) || song.guides[0];
    cueIndex = 0;
    return `<div class="song-topline"><a class="breadcrumb" href="#album/${song.album.slug}">${icon("chevron-left")}${escape(albumName(song.album))}</a><button type="button" class="button secondary" data-action="share">${icon("link")}링크 복사</button></div><div class="song-grid"><section aria-labelledby="song-title"><header class="song-info"><img src="${song.album.image}" alt="${escape(albumName(song.album))} 앨범 커버" width="150" height="150"><div><p>QWER · ${kinds[song.album.slug] || "Album"}</p><h1 id="song-title">${escape(song.title)}</h1><p>${escape(albumName(song.album))}</p></div></header><div class="video-frame" id="video-frame">${song.youtubeId ? `<button type="button" class="video-button" data-action="load-video" data-video-id="${escape(song.youtubeId)}" aria-label="${escape(song.title)} 기준 영상 재생"><img src="${song.album.image}" alt="" width="600" height="600"><span>${icon("play")}기준 영상 보기</span></button>` : '<div class="empty-state"><p>기준 영상이 등록되지 않았어요.</p></div>'}</div><p class="video-note">기준 영상으로 음악을 들으며 응원할 부분을 확인해요.</p><div class="song-links">${song.youtubeId ? external(`https://www.youtube.com/watch?v=${encodeURIComponent(song.youtubeId)}`, "YouTube에서 보기") : ""}${external(`https://www.oioibawige.com/songs/${encodeURIComponent(song.slug)}`, "현재 서비스에서 연습")}</div></section><section class="guide-panel" aria-label="응원법 안내">${guide ? `<div class="segments" aria-label="응원법 공연 종류">${["CONCERT", "FESTIVAL"].map((mode) => `<button type="button" data-song-mode="${mode}" aria-pressed="${guide.mode === mode}" ${song.guides.some((guide) => guide.mode === mode) ? "" : "disabled"}>${modeName(mode)}${song.guides.some((guide) => guide.mode === mode) ? "" : " · 준비 중"}</button>`).join("")}</div><div class="guide-source"><span class="tag">${guide.sourceType === "OFFICIAL" ? icon("badge-check") : icon("users")}${sourceName(guide.sourceType)}</span>${guide.sourceUrl ? external(guide.sourceUrl, "원본 보기") : ""}</div><p class="guide-explanation">${guide.mode === "FESTIVAL" ? "쉽게 따라 할 수 있는 네임콜과 떼창 위주로 즐겨요." : "네임콜부터 떼창까지, 응원법을 함께 즐겨요."}</p><div class="cue-preview"><small>응원 구간 강조 미리보기</small>${["쵸단! 마젠타!", "히나! 시연!", "Q! W! E! R!"].map((text, index) => `<button class="cue" type="button" data-cue="${index}" aria-current="${index === 0}">${text}</button>`).join("")}<p class="sample-label">화면 동작 확인용 예시 구절이에요.<br>실제 응원법과 타이밍은 원본에서 확인해 주세요.</p></div><div class="cue-navigation"><button type="button" class="icon-button" data-action="previous-cue" aria-label="이전 예시 구간">${icon("chevron-left")}</button><span id="cue-status" role="status" aria-live="polite">예시 구간 1 / 3</span><button type="button" class="icon-button" data-action="next-cue" aria-label="다음 예시 구간">${icon("chevron-right")}</button></div>${guide.guideVideoUrl && guide.guideVideoUrl !== guide.sourceUrl ? external(guide.guideVideoUrl, "응원법 영상 보기") : ""}` : '<div class="empty-state"><h2>응원법을 준비하고 있어요.</h2><p>공개된 응원법이 등록되면 함께 볼 수 있어요.</p></div>'}</section></div>`;
  }
  function menuRow(href, title, description, externalLink = false) {
    return `<a class="menu-row" href="${href}" ${externalLink ? 'target="_blank" rel="noopener noreferrer"' : ""}><span><strong>${title}</strong><small>${description}</small></span>${icon(externalLink ? "arrow-up-right" : "chevron-right")}</a>`;
  }
  function more() {
    return `<div class="more-layout"><header class="page-header"><h1>더보기</h1><p>우리의 응원이 더 즐거워지는 곳.</p></header><div class="about-copy"><p>응원은 자유롭게,<br><strong>조금 알면 더 재밌게.</strong></p><p>어이어이바위게는 QWER의 곡별 응원법을 소개해요. 팬들 사이에서 자연스럽게 생겨난 응원도 참고하며, 자기 방식으로 함께 즐겨 주세요.</p></div><div class="menu-group">${menuRow("https://www.oioibawige.com/more/notice", "공지사항", "현재 서비스의 소식을 확인해요.", true)}${menuRow("https://www.oioibawige.com/more/updates", "업데이트", "조금씩 더 편해지는 어이어이바위게.", true)}${menuRow("https://www.oioibawige.com/more/report", "제보·문의", "함께 나누고 싶은 의견이 있나요?", true)}${menuRow("https://www.oioibawige.com/more/policy", "이용 안내", "서비스 이용과 개인정보에 관한 안내.", true)}</div><section class="section"><h2>화면을 편하게</h2><div class="menu-group" style="margin-top:18px"><button class="menu-row" style="background:transparent;width:100%;text-align:left" type="button" data-action="appearance"><span><strong>화면과 색상</strong><small>강조색, 라이트·다크 모드, 모션을 바꿔요.</small></span>${icon("chevron-right")}</button>${menuRow("#design", "디자인 프리뷰 안내", "색상과 Apple HIG 적용 기준을 살펴봐요.")}${menuRow("motion.html", "모션 비교", "화면 전환·로딩·CTA·랜딩의 세 가지 방향.")}</div></section></div>`;
  }
  function design() {
    return `<header class="page-header"><h1>색상과 디자인</h1><p>콘텐츠는 선명하게, 조작은 익숙하게.</p></header><p class="design-intro">Apple Human Interface Guidelines의 위계·탐색·색상·접근성 원칙을 웹에 적용한 제안이에요. 아래 색은 Apple의 공식 색상표가 아닌, 어이어이바위게를 위한 팔레트입니다.</p><div class="design-palette-grid">${palettes.map((palette) => `<section class="design-palette"><div class="palette-bars" aria-hidden="true"><span style="background:${palette.background}"></span><span style="background:${palette.tint}"></span><span style="background:${palette.color}"></span></div><h2>${palette.name}</h2><p>${palette.description}</p><code>${palette.color}</code><br><button class="button secondary" type="button" data-apply-palette="${palette.id}">${preferences.palette === palette.id ? "선택됨" : "이 색으로 보기"}</button></section>`).join("")}</div><div class="design-principles"><section><h2>앨범이 먼저 보이도록</h2><p>배경과 탐색은 차분하게 두고, 실제 앨범 아트와 지금 읽을 응원 구절에 시선을 모아요. <a href="https://developer.apple.com/design/human-interface-guidelines/design-principles" target="_blank" rel="noopener noreferrer">HIG 디자인 원칙</a></p></section><section><h2>색마다 역할이 있어요</h2><p>배경·본문·행동·선택을 구분하고 라이트·다크에서 각각 조정했어요. 공식·팬덤과 선택 상태는 문구와 아이콘으로도 표시해요. <a href="https://developer.apple.com/design/human-interface-guidelines/color" target="_blank" rel="noopener noreferrer">HIG 색상</a></p></section><section><h2>눌렀을 때 짧게 응답해요</h2><p>버튼은 즉시 반응하고, 앨범 커버는 상세 화면으로 이어져요. 기기의 모션 감소 설정을 존중하며 확대와 이동을 줄여요. <a href="https://developer.apple.com/design/human-interface-guidelines/motion" target="_blank" rel="noopener noreferrer">HIG 모션</a></p></section><section><h2>익숙하게 찾고 돌아와요</h2><p>모바일 하단에는 세 가지 주요 목적지만 두었어요. 검색·공연 종류·필터는 주소에 남고, 목록으로 돌아오면 위치를 보존해요. <a href="https://developer.apple.com/design/human-interface-guidelines/accessibility" target="_blank" rel="noopener noreferrer">HIG 접근성</a></p></section></div><div class="preview-notice">디자인 검토용 프리뷰예요. 앨범·곡·출처 정보는 ${date(catalog.capturedAt)} 공개 서비스에서 읽은 스냅샷이며, 실시간 갱신되지는 않아요. 응원 구절 강조는 예시로 표시하고 실제 응원법·영상은 원본과 현재 서비스로 연결해요. 로그인·쓰기·운영 데이터 변경은 제공하지 않아요. 앨범 이미지 출처: <a href="https://www.oioibawige.com" target="_blank" rel="noopener noreferrer">현재 서비스</a>. 서체: Pretendard(SIL OFL), 아이콘: Lucide(ISC). <a href="assets/Pretendard-LICENSE.txt">서체 라이선스</a> · <a href="assets/Lucide-LICENSE.txt">아이콘 라이선스</a>.</div>`;
  }
  function notFound() {
    return '<div class="empty-state"><h1>찾는 화면이 없어요.</h1><p>앨범이나 곡을 다시 선택해 주세요.</p><a class="button primary" href="#home">앨범 둘러보기</a></div>';
  }
  function render() {
    if (!catalog) return;
    const { path } = route();
    const [page, slug] = path.split("/");
    const pages = { home, guides, more, design };
    const update = () => {
      main.innerHTML =
        page === "album"
          ? albumDetail(decodeURIComponent(slug || ""))
          : page === "song"
            ? songDetail(decodeURIComponent(slug || ""))
            : pages[page]
              ? pages[page]()
              : notFound();
      main.setAttribute("aria-busy", "false");
      const selectedNav =
        page === "album" ? "home" : page === "song" ? "guides" : page === "design" ? "more" : page;
      document.querySelectorAll("[data-nav]").forEach((link) => {
        if (link.dataset.nav === selectedNav) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      });
      icons();
      updateResults();
      applyPreferences();
      document.title = `${main.querySelector("h1")?.textContent || "어이어이바위게"} · 어이어이바위게`;
      window.scrollTo({
        top: scrollPositions.get(location.hash || "#home") || 0,
        behavior: "instant",
      });
      main.focus({ preventScroll: true });
    };
    if (document.startViewTransition && !reduced()) document.startViewTransition(update);
    else update();
    currentRoute = location.hash || "#home";
    if (page === "guides") lastGuidesRoute = currentRoute;
  }
  function updateCue(index) {
    const cues = [...document.querySelectorAll("[data-cue]")];
    if (!cues.length) return;
    cueIndex = (index + cues.length) % cues.length;
    cues.forEach((cue, index) => cue.setAttribute("aria-current", String(index === cueIndex)));
    document.getElementById("cue-status").textContent =
      `예시 구간 ${cueIndex + 1} / ${cues.length}`;
  }
  async function load() {
    try {
      const response = await fetch("catalog.json");
      if (!response.ok) throw new Error("catalog unavailable");
      const data = await response.json();
      if (!Array.isArray(data.albums) || !data.albums.length) throw new Error("catalog invalid");
      catalog = data;
      albums = data.albums;
      songs = albums.flatMap((album) =>
        album.songs.map((song) => ({
          ...song,
          album,
          guides: Array.isArray(song.guides) ? song.guides : [],
        })),
      );
      render();
    } catch {
      main.setAttribute("aria-busy", "false");
      main.innerHTML =
        '<div class="empty-state" role="alert"><h1>앨범을 불러오지 못했어요.</h1><p>연결을 확인하고 다시 시도해 주세요.</p><button class="button primary" type="button" data-action="retry">다시 시도</button></div>';
    }
  }
  document.addEventListener("click", async (event) => {
    const element = event.target.closest("button,a");
    if (!element) return;
    if (element.matches(".skip-link")) {
      event.preventDefault();
      main.focus();
      return;
    }
    const nav = element.dataset.nav;
    if (nav === "guides" && route().path !== "guides") element.href = lastGuidesRoute;
    if (element.matches('a[href^="#"]') && !element.matches(".skip-link")) {
      scrollPositions.set(currentRoute, window.scrollY);
      const albumSlug = element.dataset.albumLink;
      if (albumSlug) {
        main.querySelectorAll('[style*="view-transition-name"]').forEach((image) => {
          image.style.viewTransitionName = "";
        });
        const image = element.querySelector("img");
        if (image) image.style.viewTransitionName = `album-${albumSlug}`;
      }
    }
    if (element.hasAttribute("data-search"))
      setTimeout(() => document.getElementById("guide-search")?.focus(), 100);
    if (element.hasAttribute("data-close")) element.closest("dialog")?.close();
    if (element.dataset.paletteChoice || element.dataset.applyPalette) {
      preferences.palette = element.dataset.paletteChoice || element.dataset.applyPalette;
      applyPreferences();
      savePreferences();
      if (element.dataset.applyPalette)
        toast(
          `${palettes.find((palette) => palette.id === preferences.palette).name}를 적용했어요.`,
        );
    }
    if (element.hasAttribute("data-filter-mode")) setFilters({ mode: element.dataset.filterMode });
    if (element.hasAttribute("data-song-mode")) {
      const { path } = route();
      history.replaceState(null, "", `#${path}?mode=${element.dataset.songMode}`);
      currentRoute = location.hash;
      const template = document.createElement("template");
      template.innerHTML = songDetail(decodeURIComponent(path.split("/")[1]));
      main
        .querySelector(".guide-panel")
        .replaceWith(template.content.querySelector(".guide-panel"));
      icons();
      main.querySelector(`[data-song-mode="${element.dataset.songMode}"]`).focus();
    }
    if (element.hasAttribute("data-cue")) updateCue(Number(element.dataset.cue));
    switch (element.dataset.action) {
      case "appearance":
        applyPreferences();
        appearance.showModal();
        break;
      case "sample-cta":
        toast("누른 순간에 짧게 응답해요.");
        break;
      case "albums":
        document
          .getElementById("album-library")
          ?.scrollIntoView({ behavior: reduced() ? "instant" : "smooth", block: "start" });
        break;
      case "clear-search":
        document.getElementById("guide-search").value = "";
        setFilters({ q: "" });
        document.getElementById("guide-search").focus();
        break;
      case "reset-filters":
        setFilters({}, true);
        break;
      case "filters": {
        const filters = guideFilters();
        document.getElementById("sheet-album").innerHTML = albumOptions(filters.album);
        filterDialog.querySelector('[name="source"]').value = filters.source;
        filterDialog.showModal();
        break;
      }
      case "previous-cue":
        updateCue(cueIndex - 1);
        break;
      case "next-cue":
        updateCue(cueIndex + 1);
        break;
      case "share":
        try {
          await navigator.clipboard.writeText(location.href);
          toast("응원법 링크를 복사했어요.");
        } catch {
          toast("복사하지 못했어요. 주소창의 주소를 복사해 주세요.");
        }
        break;
      case "load-video": {
        const id = element.dataset.videoId;
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
        document.getElementById("video-frame").innerHTML =
          `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="기준 영상" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
        break;
      }
      case "retry":
        load();
        break;
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "guide-search") setFilters({ q: event.target.value });
  });
  document.addEventListener("change", (event) => {
    if (event.target.id === "album-filter") setFilters({ album: event.target.value });
    if (event.target.id === "source-filter") setFilters({ source: event.target.value });
  });
  document.getElementById("filter-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    setFilters({ album: data.get("album"), source: data.get("source") });
    document.getElementById("album-filter").value = data.get("album");
    document.getElementById("source-filter").value = data.get("source");
    filterDialog.close();
  });
  themeSelect.addEventListener("change", () => {
    preferences.theme = themeSelect.value;
    applyPreferences();
    savePreferences();
  });
  motionSwitch.addEventListener("change", () => {
    preferences.reduced = motionSwitch.checked;
    applyPreferences();
    savePreferences();
  });
  systemTheme.addEventListener("change", applyPreferences);
  systemMotion.addEventListener("change", applyPreferences);
  for (const dialog of [appearance, filterDialog])
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        const bounds = dialog.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          dialog.close();
      }
    });
  for (const dialog of [appearance, filterDialog])
    dialog.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const controls = [
        ...dialog.querySelectorAll(
          "button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled)",
        ),
      ].filter((control) => control.getClientRects().length);
      const first = controls[0],
        last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      location.hash = lastGuidesRoute;
      setTimeout(() => document.getElementById("guide-search")?.focus(), 100);
    }
  });
  window.addEventListener("hashchange", render);
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  applyPreferences();
  icons();
  load();
})();
